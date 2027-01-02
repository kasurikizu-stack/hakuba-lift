// 国土地理院の標高タイル(1mごと。無い所は5m、10m)から、山の陰影の画像を作る
import { readFileSync } from "node:fs";
import { inflateSync, deflateSync, crc32 } from "node:zlib";

// 標高タイル(8ビットのRGBかRGBA)を読む
export function decode(buf) {
  let at = 8, w = 0, h = 0, n = 0;
  const parts = [];
  while (at < buf.length) {
    const size = buf.readUInt32BE(at), type = buf.toString("latin1", at + 4, at + 8), body = buf.subarray(at + 8, at + 8 + size);
    if (type === "IHDR") {
      w = body.readUInt32BE(0); h = body.readUInt32BE(4); n = { 2: 3, 6: 4 }[body[9]];
      if (body[8] !== 8 || !n || body[12]) throw new Error("読めない形のPNG");
    } else if (type === "IDAT") parts.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), row = w * n, out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= n ? out[y * row + x - n] : 0, b = y ? out[(y - 1) * row + x] : 0, c = x >= n && y ? out[(y - 1) * row + x - n] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
    }
  }
  return { w, h, n, data: out };
}
// 色数を絞ったPNGにする
export function encode(w, h, index, colors) {
  const chunk = (type, body) => {
    const t = Buffer.concat([Buffer.from(type, "latin1"), body]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(body.length); crc.writeUInt32BE(crc32(t));
    return Buffer.concat([len, t, crc]);
  };
  const head = Buffer.alloc(13), raw = Buffer.alloc((w + 1) * h);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 3;
  for (let y = 0; y < h; y++) Buffer.from(index.buffer, y * w, w).copy(raw, y * (w + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("PLTE", Buffer.from(colors.flat())), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
const FINE = JSON.parse(readFileSync(new URL("map/fine1.json", import.meta.url), "utf8"));
export const ids = Object.keys(FINE);
export const fileName = id => `relief-${id}-${FINE[id].v}.png`;
const END = Date.now() + 240000;  // 全体が長引いて、ページの更新が止まらないように
export async function makeRelief(id) {
  const p = FINE[id], W = 628, S = W / 940, Y0 = p.Y0, SRC = [["dem1a_png", 15], ["dem5a_png", 15], ["dem_png", 14]], Z = p.z.split(" ").map(Number);
  const load = async url => {  // 一時的な失敗なら3回まで読み直す。404はデータの無い所
    for (let n = 1; n <= 3 && Date.now() < END; n++) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (r.ok) return decode(Buffer.from(await r.arrayBuffer()));
        if (r.status === 404) return null;
        console.log(`${url}: ${r.status}`);
      } catch (e) { console.log(`${url}: ${e}`); }
      await new Promise(f => setTimeout(f, n * 1000));
    }
    return null;
  };
  const px = (x, y) => [p.mi[0] * (x - p.o[0]) + p.mi[1] * (y - p.o[1]), p.mi[2] * (x - p.o[0]) + p.mi[3] * (y - p.o[1])];
  const h = Math.round((p.h + 20 - Y0) * S), need = new Set(), tile = {};
  for (let r = 0; r <= h + 8; r += 8) for (let c = 0; c <= W + 8; c += 8) {
    const q = px(c / S, r / S + Y0);
    for (const u of [-12, 12]) for (const v of [-12, 12]) need.add(Math.floor((q[0] + u) / 256) + "/" + Math.floor((q[1] + v) / 256));
  }
  const one = async t => {
    const [x, y] = t.split("/").map(Number), H = new Float32Array(65536).fill(NaN);
    let left = 65536;
    for (const [name, z] of SRC) {
      const d = 15 - z, f = 1 << d, im = await load(`https://cyberjapandata.gsi.go.jp/xyz/${name}/${z}/${x >> d}/${y >> d}.png`);
      if (!im) continue;
      const D = im.data, ox = (x % f) * 256 / f, oy = (y % f) * 256 / f;
      for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
        const q = j * 256 + i;
        if (H[q] === H[q]) continue;
        const k = ((oy + (j >> d)) * 256 + ox + (i >> d)) * im.n, v = D[k] * 65536 + D[k + 1] * 256 + D[k + 2];
        if (v === 8388608 || (im.n === 4 && D[k + 3] === 0)) continue;  // データの無い点
        H[q] = (v < 8388608 ? v : v - 16777216) * .01; left--;
      }
      if (left <= 0) break;
    }
    tile[t] = H;
  };
  const list = [...need];
  for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(one));
  const at = (a, b) => { const x = Math.floor(a / 256), y = Math.floor(b / 256), T = tile[x + "/" + y]; return T ? T[(b - y * 256) * 256 + a - x * 256] : NaN; };
  const el = (X, Y) => {
    const q = px(X, Y), a = q[0] - .5, b = q[1] - .5, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const rough = (X, Y) => {  // 線やコースと同じ、粗い標高(位置を合わせるため)
    const n = p.n[0], a = Math.max(0, Math.min(n - 1.001, (X - p.x0) / p.s)), b = Math.max(0, Math.min(p.n[1] - 1.001, (Y - p.y0) / p.s));
    const i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, g = (r, c) => Z[r * n + c];
    return (g(j, i) * (1 - u) + g(j, i + 1) * u) * (1 - v) + (g(j + 1, i) * (1 - u) + g(j + 1, i + 1) * u) * v;
  };
  const G = new Float32Array((h + 1) * (W + 1));
  let miss = 0;
  for (let r = 0; r <= h; r++) for (let c = 0; c <= W; c++) {
    let v = el(c / S, r / S + Y0);
    if (v !== v) { v = rough(c / S, r / S + Y0); miss++; }
    G[r * (W + 1) + c] = v;
  }
  if (miss > G.length * .03) return null;  // 読めない所が多いときは使わない
  const R = Math.round(p.hh * S), out = new Float32Array(R * W).fill(-1);
  for (let c = 0; c < W; c++) {
    let prev = null, f = 0;
    for (let r = 0; r < h; r++) {
      const q = r * (W + 1) + c, X = c / S, Y = r / S + Y0;
      const gx = (G[q + 1] - G[q]) * S * p.sx, gy = (G[q + W + 1] - G[q]) * S * p.sy;
      const s = Math.max(0, Math.min(1, ((.62 * gx + .25 * gy + .74) / Math.sqrt(gx * gx + gy * gy + 1) - .15) / .85));
      const y = Math.floor((Y * p.cy - (rough(X, Y) - p.base) * p.F - p.top) * S);
      for (let t = Math.max(0, Math.min(prev === null ? y : prev, y)); t <= y && t < R; t++) out[t * W + c] = s;
      prev = y;
    }
    while (f < R - 1 && out[f * W + c] < 0) f++;
    for (let t = 0; t < f; t++) out[t * W + c] = out[f * W + c];
    for (let t = 1; t < R; t++) if (out[t * W + c] < 0) out[t * W + c] = out[(t - 1) * W + c];
  }
  const N = 31, A = [176, 187, 188], B = [220, 226, 226], index = new Uint8Array(R * W);
  for (let i = 0; i < index.length; i++) index[i] = Math.round(out[i] * N);
  return encode(W, R, index, Array.from({ length: N + 1 }, (_, i) => A.map((a, e) => Math.round(a + (B[e] - a) * i / N))));
}
