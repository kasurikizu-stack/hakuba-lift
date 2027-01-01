// 全スキー場を1枚にまとめた画像(all.jpg)を作る。アプリの共有画像と同じ並べ方
import { writeFileSync, rmSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";

// アプリ(Scriptable)の描画命令を、SVGに置きかえる
const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const r1 = n => Math.round(n * 10) / 10;
class Size { constructor(w, h) { this.width = w; this.height = h; } }
class Point { constructor(x, y) { this.x = x; this.y = y; } }
class Rect { constructor(x, y, w, h) { this.x = x; this.y = y; this.w = w; this.h = h; } }
class Path {
  constructor() { this.d = ""; }
  move(p) { this.d += `M${r1(p.x)} ${r1(p.y)}`; }
  addLine(p) { this.d += `L${r1(p.x)} ${r1(p.y)}`; }
  closeSubpath() { this.d += "z"; }
}
class Color { constructor(hex) { this.hex = hex; } }
const Font = { systemFont: n => ({ n, w: 400 }), boldSystemFont: n => ({ n, w: 700 }) };
const Data = { fromBase64String: t => t }, Image = { fromData: t => t };
class DrawContext {
  constructor() { this.o = []; this.anchor = "start"; }
  setFillColor(c) { this.f = c.hex; }
  setStrokeColor(c) { this.s = c.hex; }
  setLineWidth(w) { this.lw = w; }
  setFont(f) { this.font = f; }
  setTextColor(c) { this.t = c.hex; }
  setTextAlignedLeft() { this.anchor = "start"; }
  setTextAlignedCenter() { this.anchor = "middle"; }
  setTextAlignedRight() { this.anchor = "end"; }
  addPath(p) { this.p = p; }
  fillPath() { this.o.push(`<path d="${this.p.d}" fill="${this.f}"/>`); }
  strokePath() { this.o.push(`<path d="${this.p.d}" fill="none" stroke="${this.s}" stroke-width="${r1(this.lw)}"/>`); }
  fillRect(r) { this.o.push(`<rect x="${r1(r.x)}" y="${r1(r.y)}" width="${r1(r.w)}" height="${r1(r.h)}" fill="${this.f}"/>`); }
  fillEllipse(r) { this.o.push(`<ellipse cx="${r1(r.x + r.w / 2)}" cy="${r1(r.y + r.h / 2)}" rx="${r1(r.w / 2)}" ry="${r1(r.h / 2)}" fill="${this.f}"/>`); }
  drawImageInRect(file, r) { if (file) this.o.push(`<image href="${file}" x="${r1(r.x)}" y="${r1(r.y)}" width="${r1(r.w)}" height="${r1(r.h)}" preserveAspectRatio="none"/>`); }
  drawTextInRect(t, r) {
    const x = this.anchor === "start" ? r.x : this.anchor === "end" ? r.x + r.w : r.x + r.w / 2;
    this.o.push(`<text x="${r1(x)}" y="${r1(r.y + this.font.n * 1.03)}" font-size="${r1(this.font.n)}" font-weight="${this.font.w}" fill="${this.t}" text-anchor="${this.anchor}">${esc(t)}</text>`);
  }
  getImage() { return { w: this.size.width, h: Math.round(this.size.height), svg: this.o.join("") }; }
}
const has = font => { try { return execFileSync("fc-list", [":lang=ja"], { encoding: "utf8" }).includes(font); } catch (e) { return false; } };
// 画像を public/all.jpg に書く。できたら true
export function makePicture(data, needs) {
  const { BADGE, CASE_W, DOUBT, GH, GLINE, GO, GSPOT, INK, LIFT_COLOR, PLAN, PLAN_TEXT, RIDGE, RIM, SKY, TRAIL, TRAIL_W, areas, d, isGondola, isPlan, joined, jst, liftKind, mapName, mark, numColor, pictures, placeLabels, rim, rings, running, smooth, sortLifts, tagColor, when } = needs;
  const relief = id => pictures[id];
function brush(ctx) {
  const fill = (c, x, y, w, h) => { ctx.setFillColor(new Color(c)); ctx.fillRect(new Rect(x, y, w, h)); };
  const dot = (c, x, y, r) => { ctx.setFillColor(new Color(c)); ctx.fillEllipse(new Rect(x - r, y - r, r * 2, r * 2)); };
  const stroke = (c, w, x1, y1, x2, y2) => {
    const p = new Path();
    p.move(new Point(x1, y1)); p.addLine(new Point(x2, y2));
    ctx.addPath(p); ctx.setStrokeColor(new Color(c)); ctx.setLineWidth(w); ctx.strokePath();
    dot(c, x1, y1, w / 2); dot(c, x2, y2, w / 2);  // 線の端を丸くする
  };
  const write = (t, sz, c, x, y, w, o = {}) => {
    ctx.setFont(o.bold ? Font.boldSystemFont(sz) : Font.systemFont(sz));
    ctx.setTextColor(new Color(c));
    if (o.right) ctx.setTextAlignedRight(); else if (o.center) ctx.setTextAlignedCenter(); else ctx.setTextAlignedLeft();
    ctx.drawTextInRect(t, new Rect(x, y, w, sz * 1.4));
  };
  return { fill, dot, stroke, write };
}
function paintMap(ctx, x, ox, my, k, fs, course) {
  const { fill, dot, stroke, write } = brush(ctx);
  const mw = 940 * k, mh = GH[x.id] * k, oy = my, u = fs / 20;  // u=丸や線の大きさの倍率
  ctx.drawImageInRect(Image.fromData(Data.fromBase64String(relief(x.id))), new Rect(ox, my, mw, mh));
  const sky = new Path(), top = RIDGE[x.id];
  sky.move(new Point(ox, my));
  top.forEach((y, i) => sky.addLine(new Point(ox + Math.min(i * 20, 940) * k, my + Math.max(y, 0) * k)));
  sky.addLine(new Point(ox + mw, my));
  sky.closeSubpath();
  ctx.addPath(sky); ctx.setFillColor(new Color(SKY)); ctx.fillPath();
  const land = new Path();
  for (const g of areas(x.id)) {
    const pt = i => new Point(ox + g[i] * k, Math.min(Math.max(oy + g[i + 1] * k, my), my + mh));
    land.move(pt(0));
    for (let i = 2; i < g.length; i += 2) land.addLine(pt(i));
    land.closeSubpath();
  }
      const tracks = rings(x.id).map(smooth), lim = (v, a, b) => Math.min(Math.max(v, a), b);
  const band = (c, w) => { for (const g of tracks) {
    const r = w * k / 2, X = v => lim(ox + v * k, ox + r, ox + mw - r), Y = v => lim(oy + v * k, my + r, my + mh - r), p = new Path();
    // 1区間ずつ切り離して引く(つなげると、急な曲がり角がとがって飛び出す)
    for (let i = 2; i < g.length; i += 2) { p.move(new Point(X(g[i - 2]), Y(g[i - 1]))); p.addLine(new Point(X(g[i]), Y(g[i + 1]))); }
    ctx.addPath(p); ctx.setStrokeColor(new Color(c)); ctx.setLineWidth(w * k); ctx.strokePath();
    for (let i = 0; i < g.length; i += 2) dot(c, X(g[i]), Y(g[i + 1]), r);  // 端と曲がり角を丸くする
  } };
  ctx.addPath(land); ctx.setStrokeColor(new Color(RIM)); ctx.setLineWidth(4 * k); ctx.strokePath();
  band(RIM, CASE_W + 3);
  ctx.addPath(land); ctx.setFillColor(new Color("#ffffff")); ctx.fillPath();
  band("#ffffff", CASE_W);
  band(TRAIL, TRAIL_W);
  const L = GLINE[x.id], S = GSPOT[x.id], at = q => [ox + q[0] * k, oy + q[1] * k, ox + q[2] * k, oy + q[3] * k];
  const drawn = Object.entries(L).map(([name, q]) => {
    const l = x.lifts.find(v => v.name.startsWith(name + "（") && liftKind(v.status) === "run") || x.lifts.find(v => v.name === name);
    if (!l) return null;
    const kd = liftKind(l.status), on = kd === "run" || kd === "slow";
    return { q, c: on ? LIFT_COLOR[kd] : isPlan(l) ? PLAN : liftKind(l.status) === "doubt" ? DOUBT : INK.idle, w: (on ? 6 : isPlan(l) ? 5 : 3) * u, l, on, name };
  }).filter(Boolean).sort((a, b) => a.on - b.on || isPlan(a.l) - isPlan(b.l));
  for (const v of drawn) stroke("#ffffff", v.w + 5 * u, ...at(v.q));
  for (const v of drawn) { const a = at(v.q); stroke(v.c, v.w, ...a); dot(INK.post, a[0], a[1], 5 * u); dot(INK.post, a[2], a[3], 5 * u); }
  const live = c => c.state === "open" || c.state === "part";
  (course && x.courses ? x.courses.list : []).map((c, i) => ({ c, i, q: S[c.name] })).filter(v => v.q).sort((a, b) => live(a.c) - live(b.c)).forEach(({ c, i, q }) => {
    const r = (live(c) ? 19 : 11) * u, cx = ox + q[0] * k, cy = oy + q[1] * k;
    dot(rim(c), cx, cy, r + 3 * u); dot(BADGE[c.state], cx, cy, r);
    if (live(c)) write(String(i + 1), 22 * u, numColor(c), cx - r, cy - 15 * u, r * 2, { bold: true, center: true });
  });
  const marks = (course && x.courses ? x.courses.list : []).filter(c => S[c.name] && live(c)).map(c => { const q = S[c.name], cx = ox + q[0] * k, cy = oy + q[1] * k; return [cx - 22 * u, cy - 22 * u, cx + 22 * u, cy + 22 * u]; });
  const items = [...drawn].reverse().sort((a, b) => isGondola(b.name) - isGondola(a.name)).map(v => ({ t: mapName(v.name), at: at(v.q), v }));
  const size = 20 * u, labels = placeLabels(items, marks, [ox, my, ox + mw, my + mh], size);
  for (const { r, px, py } of labels) {  // 線と名前を細い線で結ぶ
    const nx = Math.min(Math.max(px, r[0]), r[2]), ny = Math.min(Math.max(py, r[1]), r[3]);
    if (Math.hypot(nx - px, ny - py) > 3 * u) stroke(INK.post, 2 * u, px, py, nx, ny);
  }
  for (const { t, r, v } of labels) {
    const c = tagColor(v.l), w = r[2] - r[0], hh = r[3] - r[1];
    fill(v.on ? c : v.c, r[0], r[1], w, hh);  // 運行中は塗りつぶし、それ以外は線と同じ色の枠
    if (!v.on) fill("#ffffff", r[0] + 3 * u, r[1] + 3 * u, w - 6 * u, hh - 6 * u);
    write(t, size, v.on ? "#ffffff" : c, r[0], r[1] + 2 * u, w, { bold: true, center: true });
  }
}
function drawShare(d) {
  // 3列に並べた1枚の画像。正方形に近いほど、送ったときに縮小されても文字が残る
  const cols = 3, gap = 24, mw = 1040, W = gap + cols * (mw + gap), k = mw / 940, head = 62, size = 25, line = 36;
  const tw = mw - 40, WIDE = "norikura_cortina", fw = mw * 2 + gap, wmw = 1560, side = fw - wmw - 32;  // WIDE=2列ぶんに広げる地図、wmw=その地図の幅、side=横の文字の幅
  const wide = t => [...t].reduce((n, ch) => n + (ch.charCodeAt(0) < 256 ? 0.62 : 1), 0) * size;
  const wrap = (items, tw) => {
    const out = [];
    let cur = "";
    for (const t of items) {
      if (cur && wide(cur + "、" + t + "、") > tw) { out.push(cur + "、"); cur = t; } else cur += (cur ? "、" : "") + t;
    }
    if (cur) out.push(cur);
    return out;
  };
  const hour = +d.fetched.slice(11, 13), today = jst(Date.now()).slice(0, 10);
  const tiles = joined(d.resorts).map(X => {
    const big = X.id === WIDE;
    const parts = (X.parts || [X]).map(x => {
    const { now, plan, doubt } = sortLifts(x.lifts), co = x.courses, rows = [];
    const add = (label, items, color) => {
      if (!items.length) return;
      rows.push({ t: label, c: color, bold: true });
      for (const t of wrap(items, big ? side : tw)) rows.push({ t, c: INK.text });
      rows.push({ gap: 7 });
    };
    add(`運行中のリフト ${now.length}基`, now, "#c94f00");
    add(`営業予定のリフト ${plan.length}基`, plan, PLAN_TEXT);
    add(`要確認のリフト ${doubt.length}基${big ? "" : "(公式は「運行中」のまま)"}`, doubt, "#6b3fa0");
    if (!now.length && !plan.length && !doubt.length) add("リフト", [x.lifts.length ? "運行中・営業予定なし" : "情報を取得できませんでした"], INK.sub);
    const go = (co ? co.list : []).map((c, i) => ({ c, i })).filter(v => v.c.state === "open" || v.c.state === "part");
    const mark = v => (GSPOT[X.id][v.c.name] ? `${v.i + 1}.` : "") + v.c.name.replace(/^コース\d：/, "") + (v.c.state === "part" ? "(一部)" : "");
    const later = (co ? co.list : []).filter(c => c.state !== "open" && c.state !== "part" && /予定/.test(c.note));
    if (!co) add("コース", ["公式ページで確認してください"], INK.sub);
    else if (!co.list.length) add("コース", ["情報を取得できませんでした"], INK.warn);
    else {
      add(`オープン中のコース ${go.length}本${co.error ? "(前回の内容)" : co.updated && co.updated.slice(0, 10) !== today ? `(${co.updated.slice(5, 10)}の情報)` : ""}`, go.map(mark), GO);
      add("オープン予定のコース", later.map(c => `${c.name}(${c.note})`), PLAN_TEXT);
      if (x.id === "norikura" && (hour >= 16 || hour < 8)) rows.push({ t: "※営業終了後、公式の表示は多くが×になります", c: INK.warn, small: true });
      else if (!go.length && !later.length) add("コース", ["オープン中のコースなし"], INK.sub);
    }
    const s = x.snow[0] || {}, old = x.updated && x.updated.slice(0, 10) !== today, info = [];
    if (s.depth) info.push(`積雪${s.depth}cm`);
    if (s.today && !old) info.push(`今日+${s.today}cm`);
    if (s.temp) info.push(`${s.weather} ${s.temp}℃`);
    const st = x.error ? x.error + (x.updated ? `(${x.updated.slice(5)}の内容)` : "") : old ? `今日の更新なし(最終 ${x.updated.slice(5)})` : x.updated ? when(x) : "";
    return { name: x.name, rows, info: info.join("  "), st, bad: !!(x.error || old) };
    });
    // つなげた地図では、スキー場ごとに見出しを付けて並べる
    const x = X, one = parts[0], rows = X.parts ? parts.flatMap((p, i) => [...(i ? [{ gap: 14 }] : []), ...(big ? [{ t: `■ ${p.name}  ${p.st}`, c: p.bad ? INK.warn : INK.text, bold: true }, { t: p.info, c: INK.text }] : [{ t: `■ ${p.name}  ${p.info}  ${p.st}`, c: p.bad ? INK.warn : INK.text, bold: true }]), ...p.rows]) : one.rows;
    const mh = GH[x.id] * (big ? wmw / 940 : k);
    const th = rows.reduce((n, r) => n + (r.gap || line), 0) + 12;
    return { x, rows, info: X.parts ? "" : one.info, st: X.parts ? "" : one.st, bad: one.bad, mh, big, h: big ? head + Math.max(mh, th + 12) : head + mh + 12 + th };
  });
  // どの列に置くかを全通り試し、画像がいちばん低くなる並べ方を選ぶ。同じくらいなら南から北の順に近い方
  let colOf = [], bestCost = Infinity, bestH = 0, wideAt = 0;
  const wideH = tiles.filter(t => t.big).reduce((n, t) => n + t.h + gap, 0);
  tiles.sort((a, b) => a.big - b.big);  // 広い地図は、ほかを並べたあと下に置く
  const N = tiles.filter(t => !t.big).length;
  for (let code = 0; code < cols ** N; code++) {
    const hs = [0, 0, 0], at = [];
    let swaps = 0;
    for (let n = 0, c = code; n < N; n++, c = Math.floor(c / cols)) { at.push(c % cols); hs[c % cols] += tiles[n].h + gap; if (n && at[n] < at[n - 1]) swaps++; }
    for (let w = 0; w < (wideH ? 2 : 1); w++) {
      const m = Math.max(...hs, wideH ? Math.max(hs[w], hs[w + 1]) + wideH : 0), cost = m + swaps * 40;
      if (cost < bestCost) { bestCost = cost; bestH = m; colOf = at; wideAt = w; }
    }
  }
  const top = 270, HH = Math.round(top + bestH + 140);
  const ctx = new DrawContext();
  ctx.size = new Size(W, HH);
  ctx.respectScreenScale = false;
  ctx.opaque = true;
  const { fill, dot, stroke, write } = brush(ctx);
  fill(INK.bg, 0, 0, W, HH);
  const all = d.resorts.flatMap(x => x.lifts);
  write("白馬バレー リフト・コース状況", 76, INK.text, gap, 24, 1500, { bold: true });
  write(`運行中 ${running(all)}/${all.length}基`, 76, LIFT_COLOR.run, W - gap - 1000, 24, 1000, { bold: true, right: true });
  write(`${d.fetched} 時点${hour >= 17 || hour < 7 ? "(営業時間外)" : ""}`, 46, INK.warn, gap, 136, 1700, { bold: true });
  let lx = gap + 8;
  for (const [c, t, w] of [[LIFT_COLOR.run, "運行中", 130], [PLAN, "営業予定", 170], [INK.idle, "運休", 90], [DOUBT, "要確認", 130]]) { stroke(c, 8, lx, 228, lx + 56, 228); write(t, 38, INK.sub, lx + 74, 202, w); lx += w + 110; }
  stroke("#ffffff", 30, lx + 6, 228, lx + 56, 228); stroke(TRAIL, 8, lx + 6, 228, lx + 56, 228); write("コース", 38, INK.sub, lx + 80, 202, 120); lx += 236;
  for (const [st, t, w] of [["open", "オープン", 160], ["part", "一部オープン", 240], ["closed", "クローズ・未定", 280]]) { if (st === "part") dot("#8f7600", lx + 18, 228, 20); dot(BADGE[st], lx + 18, 228, 17); write(t, 38, INK.sub, lx + 48, 202, w); lx += w + 80; }

  const ys = [top, top, top];
  for (const [n, { x, rows, info, st, bad, mh, h, big }] of tiles.entries()) {
    const col = big ? wideAt : colOf[n], y = big ? Math.max(ys[col], ys[col + 1]) : ys[col], ox = gap + col * (mw + gap), tx = ox + 16 + (big ? wmw : 0), my = y + head;  // my=地図の上端
    fill(INK.card, ox, y, big ? fw : mw, h);
    write(x.name, 32, INK.text, ox + 14, y + 10, x.parts ? 600 : 200, { bold: true });
    write(info, 25, INK.text, ox + 210, y + 16, 440);
    write(st, 23, bad ? INK.warn : INK.sub, ox + mw - 414, y + 17, 400, { right: true });
    paintMap(ctx, x, ox, my, big ? wmw / 940 : k, big ? 24 : 22, true);
    let ty = big ? my : my + mh + 12;
    for (const r of rows) {
      if (r.gap) { ty += r.gap; continue; }
      write(r.t, r.small ? 19 : size, r.c, tx, ty, (big ? side : tw) + 24, { bold: r.bold });
      ty += line;
    }
    ys[col] += h + gap;
  }
  write("「営業予定」は、公式サイトで「営業時間外」「準備中」などと出ているリフトです。翌日の運行を保証するものではありません。「要確認」は、公式で「運行中」でも、更新が古い・時間外・公式どうしで違うリフトです。", 30, INK.sub, gap, HH - 136, W - gap * 2);
  write("各スキー場と白馬バレーの公式サイトの情報を自動で読み取った非公式の地図です。強風などで急に止まることがあるので、最新の状況は現地の案内と公式サイトで確認してください。", 30, INK.sub, gap, HH - 92, W - gap * 2);
  write("地図: © OpenStreetMap contributors(ODbL) / コースの幅と標高: 国土地理院「全国最新写真(シームレス)」「標高タイル」を加工して作成。範囲は目安で、滑走できる範囲を示すものではありません。", 30, INK.sub, gap, HH - 48, W - gap * 2);
  return ctx.getImage();
}

  const { w, h, svg } = drawShare(data);
  if (!has("Noto")) execFileSync("sudo", ["apt-get", "install", "-y", "-qq", "fonts-noto-cjk"], { stdio: "ignore", timeout: 180000 });
  const page = "public/all.html", out = "public/all.jpg";
  writeFileSync(page, `<!DOCTYPE html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}svg{display:block;font-family:"Noto Sans CJK JP","Noto Sans JP",sans-serif}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${svg}</svg></html>`);
  try {
    execFileSync("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${w},${h}`, `--screenshot=${process.cwd()}/${out}`, `file://${process.cwd()}/${page}`], { stdio: "ignore", timeout: 90000 });
  } finally { rmSync(page, { force: true }); }
  return existsSync(out) && statSync(out).size > 100000;
}
