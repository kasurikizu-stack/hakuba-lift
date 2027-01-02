// 白馬バレーのリフト・コース状況ページを作る。build_site.py で自動生成したファイル
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { ids, fileName, makeRelief } from "./relief.mjs";
import { makePicture } from "./picture.mjs";
import { makeWind } from "./wind.mjs";
// 地図のデータ(map/名前1.json, 名前2.json …)
const mapData = (name, n) => Object.assign({}, ...Array.from({ length: n }, (_, i) => JSON.parse(readFileSync(new URL(`map/${name}${i + 1}.json`, import.meta.url), "utf8"))));
const mem = {};
const FileManager = { local: () => ({ documentsDirectory: () => "", joinPath: (a, b) => b, fileExists: f => f in mem, readString: f => mem[f], writeString: (f, t) => { mem[f] = t; } }) };
class Request {
  constructor(url) { this.url = url; this.timeoutInterval = 15; }
  async loadString() {
    const r = await fetch(this.url, { signal: AbortSignal.timeout(this.timeoutInterval * 1000), headers: { "User-Agent": "hakuba-lift-page/1.0 (unofficial status page)" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  }
}
// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: snowflake;

// 白馬リフト2 - 白馬バレーのリフト・コース状況(iPhoneのScriptable用)
// データ元: 各スキー場の公式サイトと HAKUBA VALLEY 公式サイト https://www.hakubavalley.com/weather/
const RESORTS = [["jiigatake", "爺ガ岳"], ["kashimayari", "鹿島槍"], ["sanosaka", "さのさか"], ["goryu", "五竜"], ["hakuba47", "Hakuba47"], ["happo", "八方尾根"], ["iwatake", "岩岳"], ["tsugaike", "栂池"], ["norikura", "白馬乗鞍"], ["cortina", "コルチナ"]];
const pageUrl = id => `https://www.hakubavalley.com/weather/detail_${id}/`;
const fm = FileManager.local();
const savePath = fm.joinPath(fm.documentsDirectory(), "hakuba_lifts_last.json");

// ---- 解析 ----
function clean(s) {
  return s.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}
function parsePage(html) {
  const lifts = [], snow = [];
  for (const t of html.match(/<table[\s\S]*?<\/table>/gi) || []) {
    const rows = (t.match(/<tr[\s>][\s\S]*?<\/tr>/gi) || []).map(r =>
      [...r.matchAll(/<(td|th)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(m => clean(m[2])));
    if (!rows.length) continue;
    const head = rows[0];
    if (head[0] === "リフト名") {
      for (const [name, status = "", note = ""] of rows.slice(1))
        if (name) lifts.push({ name, status, note });
    } else if (head.length >= 7 && head[1] === "天気") {
      for (const [area = "", weather = "", temp = "", depth = "", today = "", total = "", quality = ""] of rows.slice(1))
        snow.push({ area, weather, temp, depth, today, total, quality });
    }
  }
  if (!lifts.length) throw new Error("リフトの表が見つかりません");
  const m = html.match(/id="y-updateDateLift[^>]*>\s*(\d{4}\/\d\d\/\d\d \d\d:\d\d)/);
  // 公式の絵地図と、運行中のリフトに重ねる線の画像
  const pics = [...new Set(html.match(/https:\/\/www\.hakubavalley\.com\/[^"'\s]*\/detail\/\d+\/(?:map_\d+\.png|lift_[^"'\s]*\.gif)/g) || [])];
  return { updated: m ? m[1] : "", lifts, snow, map: pics.find(u => /map_\d+\.png$/.test(u)) || "", lines: pics.filter(u => /\.gif$/.test(u)) };
}

// ---- コース状況(各スキー場の公式サイト)----
const sym = s => /sankaku/.test(s) ? "unknown" : /一部|[△▲]/i.test(s) ? "part" : /[◯○〇●]|営業中|滑走可|^open$|maru/i.test(s) ? "open" : /[×✕✖xX]|close|batsu|休|不可/i.test(s) ? "closed" : "unknown";
const jst = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 16).replace(/-/g, "/").replace("T", " ");
const between = (s, a, b) => { const i = s.indexOf(a); if (i < 0) return ""; const j = s.indexOf(b, i); return s.slice(i, j < 0 ? undefined : j); };
function stamp(s) {
  const m = s.match(/(\d{4})[年.\/-](\d{1,2})[月.\/-](\d{1,2})日?\s*(AM|PM)?\s*(\d{1,2}):(\d\d)/);
  if (!m) return "";
  const h = +m[5] + (m[4] === "PM" && +m[5] < 12 ? 12 : 0), p = n => String(n).padStart(2, "0");
  const now = jst(Date.now()), year = +m[1] === now.slice(0, 4) - 1 && `${p(m[2])}/${p(m[3])}` === now.slice(5, 10) ? now.slice(0, 4) : m[1];
  return `${year}/${p(m[2])}/${p(m[3])} ${p(h)}:${m[6]}`;
}
// 見出しが「コース名」の表を読む
function courseTables(html) {
  const list = [];
  for (const t of html.match(/<table[\s\S]*?<\/table>/gi) || []) {
    const rows = (t.match(/<tr[\s>][\s\S]*?<\/tr>/gi) || []).map(r =>
      [...r.matchAll(/<(td|th)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(m => m[2]));
    if (!rows.length || clean(rows[0][0] || "") !== "コース名") continue;
    const noteAt = rows[0].findIndex(c => /^(備考|詳細説明)$/.test(clean(c)));
    for (const r of rows.slice(1)) {
      const name = clean(r[0] || "");
      if (!name || r.length < 2) continue;
      const img = r[1].match(/sign_\w+/);
      list.push({ name, state: sym(clean(r[1]) || (img ? img[0] : "")), note: noteAt > 0 ? clean(r[noteAt] || "") : "" });
    }
  }
  return list;
}
// 五竜公式の1ページに、五竜(とおみ・いいもり)とHakuba47の表が続けて載っている
const GORYU = "https://www.hakubagoryu.jp/ski/gelande/";
const goryuPart = (h, id) => id === "goryu" ? between(h, 'id="toomi"', 'id="hakuba47"') : between(h, 'id="hakuba47"', "PAGE TOP");
// 区域ごとに更新時刻があるので、いちばん古いものを使う
const oldest = h => [...h.matchAll(/c-status-table__update[^>]*>([^<]*)/g)].map(m => stamp(m[1])).filter(Boolean).sort()[0] || "";
const goryuCourses = id => ({ url: GORYU + "lift-and-gondola-status/", extra: GORYU + "slope-conditions/", coursePage: GORYU + "slope-conditions/", parse: (h, slope) => {
  const t = goryuPart(slope, id);
  // 「*」付きの細かい区間と、早朝・ナイターの行は、同じコースの重複なので省く
  const list = courseTables(t).filter(c => !/^[*＊]|早朝|ナイター/.test(c.name)).map(c => Object.assign(c, { name: c.name.replace(/（ルート.*?）/, "") }));
  return { updated: oldest(t), list };
} });
const COURSES = {
  goryu: goryuCourses("goryu"),
  hakuba47: goryuCourses("hakuba47"),
  jiigatake: { url: "https://jiigatake.com/gelande/", parse: h => {
    const list = between(h, "m-slope-status__group--course", "m-access").split(/<li\s/).slice(1).map(x => {
      const f = k => { const m = x.match(new RegExp(`m-operation-card__${k}"[^>]*>([\\s\\S]*?)</p>`)); return m ? clean(m[1]) : ""; };
      return { name: f("name"), state: sym(f("status")), note: f("note") };
    });
    return { updated: stamp(clean(h)), list };
  } },
  kashimayari: { url: "https://www.kashimayari.net/snow/fields/", parse: h => {
    const s = between(h, 'id="course"', "リフト名");  // 後ろに続くリフトの表は含めない
    const list = [...s.matchAll(/table-course">([\s\S]*?)<\/div>\s*<div class="[^"]*table-status">([\s\S]*?)<\/div>/g)]
      .map(m => ({ name: clean(m[1]), state: sym(clean(m[2])), note: "" })).filter(c => c.name !== "コース名");
    return { updated: stamp(between(s, "update-time", "</div>")), list };
  } },
  sanosaka: { url: "https://sanosaka.jp/", parse: h => ({ updated: "", list: courseTables(h) }) },
  happo: { url: "https://gelandemap.com/api/public/external/yukiyama?skiarea=229", page: "https://www.happo-one.jp/gelande/lift/", parse: t => {
    const j = JSON.parse(t), last = o => Math.max(...Object.values(o || {}).map(x => Date.parse(x.updateDate) || 0));
    const list = Object.values(j.courses || {}).map(c => ({
      name: c.name, note: c.comment || "",
      state: c.status === "OPEN" ? "open" : /PART/.test(c.status) ? "part" : /CLOSED|SUSPENDED/.test(c.status) ? "closed" : "unknown" }));
    return { updated: list.length ? jst(last(j.courses)) : "", liftUpdated: j.lifts ? jst(last(j.lifts)) : "", list };
  } },
  iwatake: { url: "https://iwatake-mountain-resort.com/winter/course_lift", parse: h => ({
    updated: stamp(between(h, "course_update_data", "</span>")), list: courseTables(h) }) },
  tsugaike: { url: "https://my.getslopes.com/b1c4c0d2-3bb1-7b0a-73fe-33d86e833874/interactive_map",
    extra: "https://my.getslopes.com/api/v2/resorts/live?resort=b1c4c0d2-3bb1-7b0a-73fe-33d86e833874",
    page: "https://www.tsugaike.gr.jp/snow/slopes/", parse: (h, live) => {
      const at = h.match(/data-page="([^"]*)"/);
      const nav = JSON.parse(clean2(at[1])).props.navData;
      const codes = (live.match(/^r(\d+)$/m) || [])[1], t = (live.match(/^t(\d+)$/m) || [])[1];
      const runs = Object.values(nav).filter(x => x.dataType === "runs");
      if (!codes || codes.length !== runs.length) throw new Error("コースの数が合いません");
      const groups = new Map();  // 同じ名前の区間は1コースにまとめる
      for (const r of runs.sort((a, b) => a.index - b.index)) {
        const name = (r.properties.name_ja || r.properties.name).trim().replace(/^\d+\s+/, "");
        if (name === "Connector") continue;
        groups.set(name, (groups.get(name) || "") + codes[r.index]);
      }
      const list = [...groups].map(([name, c]) => {
        const open = /^[156]+$/.test(c), some = /[15678]/.test(c);
        return { name, state: open ? "open" : some ? "part" : /^[04]+$/.test(c) ? "closed" : "unknown", note: open && /^6+$/.test(c) ? "圧雪" : "" };
      });
      return { updated: t ? jst(t * 1000) : "", list };
    } },
  norikura: { url: "https://www.hakunori.com/", parse: h => ({ updated: "", list: courseTables(h) }) },
};
// ---- リフト状況を各スキー場の公式サイトから読む ----
// 白馬バレー公式は反映が遅れることがあるので、読めるところは各スキー場の表示を優先する
const mark = s => /batsu/.test(s) ? "運休中" : /maru/.test(s) ? "運行中" : /sankaku/.test(s) ? "△" : /^[◯○〇]/.test(s) ? "運行中" : /^[×✕✖]/.test(s) ? "運休中" : s === "停止中" ? "運休中" : s;
function liftTables(html, triangle) {
  const list = [];
  for (const t of html.match(/<table[\s\S]*?<\/table>/gi) || []) {
    const rows = (t.match(/<tr[\s>][\s\S]*?<\/tr>/gi) || []).map(r => [...r.matchAll(/<(td|th)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(m => m[2]));
    if (!rows.length || clean(rows[0][0] || "") !== "リフト名") continue;
    const at = rows[0].findIndex(c => /状況/.test(clean(c))), memo = rows[0].findIndex(c => /^(備考|詳細説明|コメント)$/.test(clean(c)));
    if (at > 0) for (const r of rows.slice(1)) {
      if (r.length <= at || !clean(r[0])) continue;
      const s = mark(clean(r[at]) || (r[at].match(/sign_\w+/) || [""])[0]);
      list.push({ name: clean(r[0]), status: s === "△" && triangle ? triangle : s, note: memo > 0 ? clean(r[memo] || "").replace(/^[-–]$/, "") : "" });
    }
  }
  return list;
}
// リフトの表が空だったときに読み直すページ(書いていない所は同じページ)
const SECOND = { norikura: "https://www.hakunori.com/guide/" };
// リフトだけ読めるところ
const LIFT_ONLY = { cortina: "https://www.nori-cor.com/" };
const LIFTS = {
  cortina: h => ({ updated: stamp(between(h, "p-rift-map__observed-time", "</p>")), list: liftTables(h).filter(l => /コルチナ/.test(l.name)).map(l => /営業終了/.test(l.status) ? Object.assign(l, { status: "営業時間外" }) : l) }),
  goryu: h => ({ updated: oldest(goryuPart(h, "goryu")), list: liftTables(goryuPart(h, "goryu")) }),
  hakuba47: h => ({ updated: oldest(goryuPart(h, "hakuba47")), list: liftTables(goryuPart(h, "hakuba47")) }),
  jiigatake: h => ({ updated: stamp(clean(between(h, "<body", "m-slope-status__group--lift"))), list: between(h, "m-slope-status__group--lift", "m-slope-status__group--course").split(/<li\s/).slice(1).map(x => {
    const f = k => { const m = x.match(new RegExp(`m-operation-card__${k}"[^>]*>([\\s\\S]*?)</p>`)); return m ? clean(m[1]) : ""; };
    return { name: f("name"), status: mark(f("status")), note: f("note") };
  }) }),
  kashimayari: h => {
    const s = between(h, 'id="lift"', "</article>");
    return { updated: stamp(between(s, "update-time", "</div>")), list: [...s.matchAll(/table-course">([^<]*リフト)<\/div>[\s\S]*?table-status_\d+">([^<]*)<\/div>\s*<div class="[^"]*table-status">([^<]*)</g)]
      .map(m => ({ name: clean(m[1]), status: mark(clean(m[2])), note: hourRange(m[3]) ? "" : clean(m[3]) })) };
  },
  sanosaka: h => ({ updated: "", list: liftTables(h) }),
  // 八方は「その日の営業内容」を前日の夕方か当日の朝に出す
  happo: t => {
    const all = Object.values(JSON.parse(t).lifts || {}), last = Math.max(0, ...all.map(l => Date.parse(l.updateDate) || 0));
    return { updated: last ? jst(last) : "", list: all.map(l => ({ name: l.name, note: l.comment || "",
      status: l.status === "OPERATING" ? "運行中" : /TEMPORARILY/.test(l.status) ? "一時停止中" : /SUSPENDED|CLOSED|STOP/.test(l.status) ? "運休中" : l.status || "" })) };
  },
  iwatake: h => ({ updated: stamp(between(h, "lift_update_data", "</span>")), list: liftTables(h, "準備中") }),
  tsugaike: (h, live) => {
    const nav = Object.values(JSON.parse(clean2(h.match(/data-page="([^"]*)"/)[1])).props.navData).filter(x => x.dataType === "lifts");
    const codes = (live.match(/^l(\d+)$/m) || [])[1], t = (live.match(/^t(\d+)$/m) || [])[1];
    if (!codes || codes.length !== nav.length) throw new Error("リフトの数が合いません");
    return { updated: t ? jst(t * 1000) : "", list: nav.map(x => ({ name: x.properties.name_ja || x.properties.name,
      status: ({ 0: "運休中", 1: "運行中", 2: "一時停止中", 3: "準備中", 4: "運休中", 5: "運行中" })[codes[x.index]] || "不明", note: codes[x.index] === "3" ? "運行開始予定" : "" })) };
  },
  norikura: h => ({ updated: "", list: liftTables(h, "準備中") }),
};
// 同じリフトの名前の書き方の違いをそろえる
const sameName = t => t.normalize("NFKC").replace(/\((?!早朝|ナイター).*?\)|\s|リフト|チェア|ちびっこ/g, "").replace(/^栂第/, "つが第");
function useOwn(x, own) {  // 読み取りに失敗しても、白馬バレー公式の内容はそのまま残す
  try { mergeOwn(x, own); } catch (e) { console.log(`${x.id} リフト: ${e}`); }
}
function mergeOwn(x, own, ms = Date.now()) {
  if (!own || !x.lifts || !x.lifts.length) return;
  const map = new Map(own.list.filter(l => l.name).map(l => [sameName(l.name), l])), t = jst(ms), now = clock(t.slice(11, 13), t.slice(14, 16));
  const pairs = x.lifts.map(l => map.get(sameName(l.name)));
  if (pairs.filter(Boolean).length < x.lifts.length / 2) return console.log(`${x.id}: リフト名が合いません`);
  // 営業時間外に全部「運休」と出るサイトがある。そのときは「営業時間外」と区別できる白馬バレー公式を使う
  if ((now < 420 || now > 1035) && !own.list.some(l => l.status === "運行中" || l.status === "営業時間外")) return;
  // 同じ日ならスキー場の公式を優先。スキー場の更新が前の日で止まっているときだけ、日付の新しい白馬バレー公式を使う
  if (own.updated && x.updated && own.updated.slice(0, 10) < x.updated.slice(0, 10)) return;
  const group = s => /^(run|slow)$/.test(liftKind(s)) ? "run" : liftKind(s) === "stop" ? "stop" : "";
  const today = x.updated && x.updated.slice(0, 10) === t.slice(0, 10), at = x.updated ? x.updated.slice(11) : "";
  x.lifts = x.lifts.map((l, i) => {
    const o = pairs[i], was = l.raw === undefined ? l.status : l.raw;
    if (!o || !o.status) return Object.assign({}, l, { from: "hv" });
    const a = group(o.status), b = group(was), differ = today && a && b && a !== b ? `白馬バレー公式(${at})は「${was}」` : "";
    // スキー場が「運行中」でも、同じ日でもっと新しい白馬バレー公式が運休や悪天候での停止と言うなら、どちらか決めずに要確認にする(全スキー場共通)
    const halted = b === "stop" || /待機|見合わせ/.test(was) || /見合わせ|待機|強風|悪天候/.test(l.note || "");
    const odd = a === "run" && b !== "run" && halted && today && own.updated && own.updated < x.updated ? `白馬バレー公式(${at})は「${was}${l.note ? " " + l.note : ""}」` : "";
    return { name: l.name, status: o.status, odd, note: [o.note || (a === b ? l.note : ""), odd || differ].filter(Boolean).join(" / ") };
  });
  x.own = true;
  x.seen = !own.updated;  // 更新時刻の表示がないサイトは、確認した時刻を出す
  x.updated = own.updated || t;
}
const when = x => x.updated.slice(11) + (x.seen ? "確認" : "更新") + (x.own ? "" : "(白馬バレー公式)");

// 自動で読み取れないところは、公式ページへのリンクだけ出す
// 下のボタンの行き先: 各スキー場が運行状況を出している場所
const STATUS = [
  ["爺ガ岳", "https://jiigatake.com/gelande/"],
  ["鹿島槍", "https://www.kashimayari.net/snow/fields/"],
  ["さのさか", "https://sanosaka.jp/#:~:text=リフト運行情報"],
  ["五竜", "https://www.hakubagoryu.jp/ski/gelande/lift-and-gondola-status/"],
  ["Hakuba47", "https://www.hakubagoryu.jp/ski/gelande/lift-and-gondola-status/#hakuba47"],
  ["八方尾根", "https://www.happo-one.jp/gelande/lift/"],
  ["岩岳", "https://iwatake-mountain-resort.com/winter/course_lift#type_lift"],
  ["栂池", "https://my.getslopes.com/b1c4c0d2-3bb1-7b0a-73fe-33d86e833874/interactive_map"],
  ["白馬乗鞍", "https://www.hakunori.com/guide/#gelande_info"],
  ["コルチナ", "https://www.nori-cor.com/#page-gelande:~:text=白馬コルチナスキー場のリフト運行状況"],
];
const COURSE_LINK = { tsugaike: "https://www.tsugaike.gr.jp/snow/slopes/", cortina: "https://www.hgp.co.jp/cortina/ski/live/" };
const clean2 = s => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

async function loadText(url) {
  const req = new Request(url);
  req.timeoutInterval = 15;
  return await req.loadString();
}
const recent = {};
function loadOnce(url) {
  if (!recent[url] || Date.now() - recent[url].at > 2e4) recent[url] = { at: Date.now(), text: loadText(url) };
  return recent[url].text;
}
async function liftOnly(id) {
  if (!LIFT_ONLY[id]) return null;
  try { const h = await loadOnce(LIFT_ONLY[id]); return Object.assign(LIFTS[id](h), { hours: hourTables(h) }); } catch (e) { console.log(`${id} リフト: ${e}`); return null; }
}
async function fetchCourses(id, prev) {
  const c = COURSES[id];
  if (!c) return null;
  let own = null;
  try {
    const [main, extra] = await Promise.all([loadOnce(c.url), c.extra ? loadOnce(c.extra).catch(() => "") : ""]);
    try { own = LIFTS[id](main, extra); } catch (e) { console.log(`${id} リフト: ${e}`); }
    if (own && !own.list.length) {
      const first = `${main.length}字 ` + (main.match(/<table[\s\S]*?<\/table>/gi) || []).map(t => clean(t).slice(0, 24)).join(" | ");
      try { const again = await new Request(SECOND[id] || c.url).loadString(), o = LIFTS[id](again, extra); if (o.list.length) own = o; } catch (e) { console.log(`${id} 読み直し: ${e}`); }
      own.retry = `${own.list.length ? "読み直して取得" : "読み直しても空"}(1回目: ${first})`;
    }
    const got = c.parse(main, extra);
    got.hours = {};
    try { if (HOURS[id]) got.hours = HOURS[id](main); } catch (e) { console.log(`${id} 営業時間: ${e}`); }
    if (!got.list.length) throw new Error("コースの一覧が見つかりません");
    return Object.assign({ error: "" }, got, { own });
  } catch (e) {
    console.log(`${id} コース: ${e}`);
    return Object.assign({ updated: "", list: [] }, prev, { error: "コース情報を取得できませんでした", own });
  }
}

// ---- 取得(失敗したスキー場は前回の内容を残す)----
function loadSaved() {
  try { return JSON.parse(fm.readString(savePath)); } catch (e) { return null; }
}
async function fetchAll(prev, onProgress) {
  const old = {};
  for (const r of prev ? prev.resorts : []) old[r.id] = r;
  let ok = 0;
  const resorts = await Promise.all(RESORTS.map(async ([id, name]) => {
    const waiting = fetchCourses(id, old[id] && old[id].courses), only = liftOnly(id);
    const base = { id, name, url: pageUrl(id), error: "" };
    try {
      const req = new Request(pageUrl(id));
      req.timeoutInterval = 15;
      const got = parsePage(await req.loadString());
      base.courses = await waiting;
      ok++;
      if (onProgress) onProgress(ok);
      Object.assign(base, got);
      const o = await only;
      base.hours = o ? o.hours : {};
      useOwn(base, o || (base.courses && base.courses.own));
      return base;
    } catch (e) {
      console.log(`${id}: ${e}`);
      base.courses = await waiting;
      const x = Object.assign({ updated: "", lifts: [], snow: [] }, old[id], base, { error: "取得できませんでした", own: false });
      const o = await only;
      x.hours = o ? o.hours : {};
      useOwn(x, o || (base.courses && base.courses.own));  // 白馬バレー公式だけ開けないときも、スキー場の公式で更新する
      if (x.own) { ok++; x.error = ""; x.snow = []; }
      return x;
    }
  }));
  if (!ok && prev) return Object.assign({}, prev, { offline: true });
  const fetched = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/-/g, "/").replace("T", " ");
  const data = { fetched, resorts, offline: !ok };
  if (ok) try { fm.writeString(savePath, JSON.stringify(data)); } catch (e) { console.log(e); }
  return data;
}

// ---- 地図(公式の絵地図 + 運行中の線 + コースの番号)----
// 黄色の丸は、白地でも見えるように茶色の縁と濃い数字にする
const rim = c => c.state === "part" ? "#8f7600" : "#ffffff";
const numColor = c => c.state === "part" ? "#3a2f00" : "#ffffff";
const BADGE = { open: "#0b8f3c", part: "#ffd400", closed: "#9aa5ab", unknown: "#9aa5ab" };  // やっているコースは緑

// ---- 「運行中」のまま残った表示を見つける ----
// 公式は閉まったあとも「運行中」のままのことがあり、更新時刻だけでは分からない。
// リフトごとの営業時間と今の時刻を比べ、合わないものは「要確認」に変えて運行数から外す。
const liftKey = t => t.normalize("NFKC").replace(/\s/g, "").replace(/リフト$/, "");
const clock = (h, m) => +h * 60 + +m;
function hourRange(t) {
  const m = t.normalize("NFKC").match(/(\d{1,2}):(\d\d)\s*[~〜\-–―]\s*(\d{1,2}):(\d\d)/);
  return m ? [clock(m[1], m[2]), clock(m[3], m[4])] : null;
}
// 営業時間の列があるリフトの表を読む(さのさか、岩岳、乗鞍)
function hourTables(html) {
  const out = {};
  for (const t of html.match(/<table[\s\S]*?<\/table>/gi) || []) {
    const rows = (t.match(/<tr[\s>][\s\S]*?<\/tr>/gi) || []).map(r => [...r.matchAll(/<(td|th)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map(m => clean(m[2])));
    const at = rows.length && rows[0][0] === "リフト名" ? rows[0].findIndex(c => /営業時間|運行時間|開始・終了/.test(c)) : -1;
    if (at > 0) for (const r of rows.slice(1)) { const h = hourRange(r[at] || ""); if (h) out[liftKey(r[0])] = h; }
  }
  return out;
}
const HOURS = {
  jiigatake: h => Object.fromEntries(h.split(/<li\s/).map(x => [(x.match(/m-operation-card__name"[^>]*>([\s\S]*?)<\/p>/) || [])[1], (x.match(/m-operation-card__note"[^>]*>([\s\S]*?)<\/p>/) || [])[1]])
    .filter(v => v[0] && v[1] && hourRange(clean(v[1]))).map(v => [liftKey(clean(v[0])), hourRange(clean(v[1]))])),
  kashimayari: h => Object.fromEntries([...h.matchAll(/table-course">([^<]*リフト)<\/div>[\s\S]*?table-status">([^<]*)<\/div>/g)].filter(m => hourRange(m[2])).map(m => [liftKey(m[1]), hourRange(m[2])])),
  happo: t => Object.fromEntries(Object.values(JSON.parse(t).lifts || {}).map(l => [liftKey(l.name), hourRange(`${l.startTime}-${l.endTime}`)]).filter(v => v[1])),
  goryu: hourTables, hakuba47: hourTables, sanosaka: hourTables, iwatake: hourTables, norikura: hourTables,
};
const hm = n => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
function judge(d, ms = Date.now()) {
  if (!d) return;
  const t = jst(ms), today = t.slice(0, 10), now = clock(t.slice(11, 13), t.slice(14, 16));
  for (const x of d.resorts) for (const l of x.lifts) {
    if (l.raw === undefined) l.raw = l.status;
    l.status = l.raw;
    l.why = "";
    // 「待機調査中」や、準備中で備考に「見合わせ」とあるものは、営業予定ではなく一時停止として扱う
    if (/待機|見合わせ/.test(l.raw) || (/準備|△|営業時間外/.test(l.raw) && /見合わせ|待機|強風|悪天候/.test(l.note || ""))) { l.status = "一時停止中"; continue; }
    if (!/^(運行中|営業中)$|減速/.test(l.raw)) continue;
    const own = ((x.courses && x.courses.hours) || x.hours || {})[liftKey(l.name)];
    // 営業時間の10分前から、下り線を見込んで終了30分後までは「運行中」を信じる
    const [from, to, label] = /ナイター/.test(l.name) ? [clock(15, 30), clock(22, 0), "ナイターの時間外"]
      : /早朝/.test(l.name) ? [clock(5, 0), clock(9, 0), "早朝営業の時間外"]
      : own ? [own[0] - 10, own[1] + 30, `営業時間 ${hm(own[0])}〜${hm(own[1])} の外`]
      : [clock(7, 0), clock(17, 15), "日中の営業時間外。ナイターの可能性あり"];
    // スキー場の公式で営業時間まで分かるリフトは、時間の外なら「営業時間外」と言い切れる
    if (x.own && l.from !== "hv" && own && (now < from || now > to)) { l.status = "営業時間外"; l.why = `営業時間 ${hm(own[0])}〜${hm(own[1])}`; continue; }
    if (now < from || now > to) l.why = label;
    else if (l.odd) l.why = l.odd;
    else if (x.updated && x.updated.slice(0, 10) !== today) l.why = `公式の更新が${x.updated.slice(5, 10)}のまま`;
    if (l.why) l.status = "要確認";
  }
}
const doubts = x => x.lifts.filter(l => l.status === "要確認");
const DOUBT = "#7a4fb0";
// Xに渡す文面。詳しい内容と「非公式」の注意書きは画像の中にある

// ---- 共有用の画像(自作の略図)----
const INK = { bg: "#edf2f4", card: "#ffffff", text: "#15262f", sub: "#546771", forest: "#3f7470", idle: "#4a565e", post: "#24343c", warn: "#8a5300" };
const LIFT_COLOR = { run: "#f26a00", slow: "#d6247f", other: "#d9a400" };
const liftKind = t => t === "要確認" ? "doubt" : /^(運行中|営業中)$/.test(t) ? "run" : t === "営業時間外" ? "off" : /運休|休止|中止|停止/.test(t) ? "stop" : /減速/.test(t) ? "slow" : "other";

// ゴンドラとロープウェイは、地図にも名前にも印を付ける
const isGondola = name => /ゴンドラ|テレキャビン|ロープウェイ/.test(name);
const TAG = { run: "#c94f00", slow: "#b81d6c", plan: "#1a4fb0", stop: "#4a565e" };
const tagColor = l => { const k = liftKind(l.status); return k === "doubt" ? "#6b3fa0" : TAG[k === "run" || k === "slow" ? k : isPlan(l) ? "plan" : "stop"]; };
function shortLift(name) {
  return name.replace(/(ペア|クワッド|クワット|フォー|トリプル|トリプルチェア)リフト/, "$1").replace("LAND ROVER ", "");
}
// 共有画像に載せるリフトを、運行中と営業予定に分ける。運休中は「〇日から運行予定」とあるものだけ予定に入れる
function sortLifts(lifts) {
  const now = [], plan = [], doubt = [];
  for (const l of [...lifts].sort((a, b) => isGondola(b.name) - isGondola(a.name))) {
    const k = liftKind(l.status), name = (/テレキャビン/.test(l.name) ? "【ゴンドラ】" : "") + shortLift(l.name);
    if (k === "run") now.push(name);
    else if (k === "slow") now.push(name + "(減速)");
    else if (k === "doubt") doubt.push(name);
    else if (k === "off" || /準備/.test(l.status)) plan.push(name);
    else if (k === "stop") {
      if (!/(運行|営業)(開始)?予定/.test(l.note)) continue;
      const m = l.note.match(/(\d+月\d+日|\d+\/\d+)/);
      plan.push(`${name}(${m ? m[1] + "から" : "予定"})`);
    } else plan.push(`${name}(${l.status || "状況不明"})`);
  }
  return { now, plan, doubt };
}
const isPlan = l => { const k = liftKind(l.status); return k === "off" || k === "other" || (k === "stop" && /(運行|営業)(開始)?予定/.test(l.note)); };
const PLAN = "#1f62d6", PLAN_TEXT = "#1a4fb0", GO = "#0b7a35";

// 地図に書くリフト名。ゴンドラは分かるように頭に付ける
function mapName(name) {
  if (/アダム/.test(name)) return "ゴンドラ「アダム」";
  if (/テレキャビン/.test(name)) return "ゴンドラ テレキャビン";
  return shortLift(name).replace("ゴンドラリフト", "ゴンドラ").normalize("NFKC").replace(/\(.*\)/, "");
}
// 名前どうしやコースの番号と重なりにくい場所を、候補の中から選ぶ
function placeLabels(items, marks, box, size) {
  const hit = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const placed = [], h = size * 1.45;
  for (const it of items) {
    const w = ([...it.t].reduce((n, ch) => n + (ch.charCodeAt(0) < 256 ? 0.62 : 1), 0) + 0.7) * size, [x1, y1, x2, y2] = it.at;
    let best = null;
    for (const t of [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95]) for (const sx of [0, 1, -1, 1.5, -1.5]) for (const sy of [0, 1, -1, 2, -2, 3, -3]) {
      const px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t;
      const x0 = Math.min(Math.max(px - w / 2 + sx * (w / 2 + 16), box[0] + 4), box[2] - w - 4), y0 = Math.min(Math.max(py - h / 2 + sy * (h + 3), box[1] + 4), box[3] - h - 4);
      const r = [x0, y0, x0 + w, y0 + h];
      const far = Math.hypot(Math.max(x0 - px, 0, px - x0 - w), Math.max(y0 - py, 0, py - y0 - h));
      const cost = placed.reduce((n, p) => n + hit(r, p.r) * 20, 0) + marks.reduce((n, m) => n + hit(r, m) * 12, 0) + far * 9 + (sx === 0 && sy === 0 ? 120 : 0) + Math.abs(t - 0.5) * 60;
      if (!best || cost < best.cost) best = { cost, r, px, py };
    }
    placed.push({ ...it, ...best });
  }
  return placed;
}

// ---- 共有する地図の形(実際の位置。山頂側を上にして、横を広めに伸ばしてある)----
// コースとリフトの位置: © OpenStreetMap contributors (ODbL) https://www.openstreetmap.org/copyright
const GLINE = mapData("gline", 1);
const GSPOT = {"jiigatake":{"ラビットコース":[238,333],"雷鳥コース":[357,223],"かもしかコース":[641,518],"ポルルコース":[270,506],"林間（スノードッグラン）コース":[238,751],"エコーゲレンデ":[348,746],"キッズパーク":[522,846]},"kashimayari":{"コース1：遠見グランドビューA":[550,197],"コース1：遠見グランドビューB・C":[567,261],"コース2：黒沢ゲレンデ":[395,383],"鹿島槍林道コース":[402,248],"コース5-A":[260,392],"コース5-B":[294,378],"コース5-C":[227,348],"一本ブナダウンヒルコース":[733,491],"コース7：丸山ゲレンデ":[494,319],"丸山バイパス A":[605,317],"中綱スーパー林道コース":[706,395]},"sanosaka":{"パラダイスダウンヒル":[476,521],"パラダイス":[428,302],"カービングゲレンデ":[834,632],"レイクダウン":[179,238],"レイクビュー":[56,453],"ニューパラダイス":[466,209],"カルメン":[186,353],"レイクダウンアクセス":[240,332],"パラダイスアクセス":[354,201],"貸切ポールバーン":[874,627]},"iwatake":{"Iwatake Back Bowl":[724,125],"サウス / Five Side":[403,231],"ノースゲレンデ":[722,202],"イーストゲレンデ":[624,209],"Hikage / 沢":[477,310],"サニーバレーコース":[256,427],"山麓エリア(かもしか・こめつが)":[167,542],"ホワイトリボンコース":[487,473]},"tsugaike":{"ハンの木ゲレンデ":[189,582],"丸山ゲレンデ":[342,904],"林道コース":[396,706],"鐘の鳴る丘第2ゲレンデ":[277,855],"鐘の鳴る丘ゲレンデ":[336,1047],"からまつゲレンデ":[568,982],"親の原ゲレンデ":[617,994],"チャンピオンゲレンデ":[711,826],"栂の森ゲレンデ":[440,333],"白樺ゲレンデ":[520,780],"馬の背コース":[449,534],"TG Parks":[236,396],"TG Parks (First Half)":[179,719],"キッズパーク":[438,1085],"TSUGAPOW DBD パウダーエリア":[455,444]},"goryu_hakuba47":{},"norikura_cortina":{"はくのりファミリーコース":[136,498],"カモシカコース":[206,461],"ハイウェイコース":[152,386],"スネークコース":[175,443],"エキスパートコース":[168,470],"若栗中央ゲレンデ":[215,421],"ラビットコース":[258,450],"若栗林間コース":[298,447],"里見中央ゲレンデ":[470,519],"里見尾根コース":[401,418],"モーグルコース":[220,398],"ちびっこ広場":[264,520],"スカイビューコース":[488,342]},"happo":{"リーゼングラートコース":[457,141],"黒菱オフピステ “裏黒・URAKURO”":[558,279],"リーゼンスラロームコース":[178,605],"セントラルコース":[304,622],"パノラマコース":[389,440],"スカイラインコース":[585,351],"北尾根コース":[714,597],"兎平ゲレンデ":[373,298],"黒菱ゲレンデ":[488,243],"名木山ゲレンデ":[170,769],"白樺ゲレンデ":[321,727],"咲花ゲレンデ":[586,747],"うさぎ平バニーエリア":[337,350]}};
const GH = {"jiigatake":959,"kashimayari":717,"sanosaka":797,"iwatake":692,"tsugaike":1174,"goryu_hakuba47":824,"norikura_cortina":605,"happo":827};  // 幅は940
const TRACK = mapData("track", 1);  // コースの中心線
const rings = id => TRACK[id].split("/").map(t => t.split(" ").map(Number));
// コースの範囲の輪郭。国土地理院「全国最新写真(シームレス)」から、木のない部分を読み取って加工
const AREA = mapData("area", 2);
const areas = id => AREA[id].split("/").map(t => {
  const r = t.split(" ").map(Number), o = [], n = r.length;  // 角を丸める
  for (let i = 0; i < n; i += 2) { const a = r[i], b = r[i + 1], c = r[(i + 2) % n], d = r[(i + 3) % n]; o.push(a * 0.75 + c * 0.25, b * 0.75 + d * 0.25, a * 0.25 + c * 0.75, b * 0.25 + d * 0.75); }
  return o;
});
const TRAIL = "#b9d0dd";  // コースの色
// 山の陰影(幅314の小さな画像を引き伸ばして使う)と稜線(横20ごとの高さ)。国土地理院の標高タイルから計算し、斜め上から見た形に直してある
// 細かい陰影を作るときの、地図ごとの位置合わせ。z=粗い標高(m)
// 国土地理院の標高(1mごと。無い所は5m、10m)を読み、山の陰影を細かく描く。画面には出さないWebViewの中で動かす
const pictures = {};  // 地図の背景画像のファイル名
const RIDGE = {"jiigatake":[-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40],"kashimayari":[8,6,6,8,9,6,-1,-8,-14,-20,-24,-25,-24,-27,-31,-35,-39,-40,-40,-39,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-37,-34,-34,-31],"sanosaka":[2,-3,-9,-13,-16,-17,-19,-20,-23,-26,-29,-33,-36,-37,-37,-38,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40],"iwatake":[-27,-24,-19,-14,-9,-12,-18,-21,-18,-12,-7,-4,-4,-5,-7,-8,-8,-7,-7,-6,-4,-3,-2,0,2,5,6,7,7,7,8,8,9,7,2,-2,-5,-7,-9,-12,-15,-18,-21,-24,-29,-34,-38,-38],"tsugaike":[-40,-40,-40,-40,-40,-40,-38,-38,-39,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40,-40],"goryu_hakuba47":[50,52,55,56,55,49,42,35,31,26,21,16,11,6,1,-4,-7,-7,-5,-1,3,7,9,7,8,11,17,23,27,30,34,36,38,40,42,46,50,56,61,63,63,64,68,75,82,85,84,84],"norikura_cortina":[33,38,43,43,41,37,34,32,31,28,25,22,19,16,15,18,22,25,24,22,20,23,26,29,34,40,45,49,52,55,59,62,64,66,67,69,70,70,70,72,76,80,82,85,85,85,86,86],"happo":[15,12,11,10,8,5,3,3,1,-2,-4,-4,-7,-10,-13,-18,-21,-25,-30,-34,-38,-40,-40,-40,-40,-40,-40,-40,-40,-40,-38,-35,-30,-26,-23,-18,-12,-6,-1,4,8,12,17,22,27,32,35,38]};
const SKY = "#f7f9fa", RIM = "#97a8ae";  // 稜線の上と、コースのまわりの細い影
const CASE_W = 6, TRAIL_W = 3;  // 線の両側に必ず残す白と、線の太さ
// 折れ線をなめらかにする
function smooth(p) {
  const P = [], r = [];
  for (let i = 0; i < p.length; i += 2) P.push([p[i], p[i + 1]]);
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[Math.max(i - 1, 0)], b = P[i], c = P[i + 1], d = P[Math.min(i + 2, P.length - 1)];
    const n = Math.max(1, Math.min(6, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 12)));
    for (let s = 0; s < n; s++) {
      const t = s / n, f = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      r.push(f(0), f(1));
    }
  }
  return [...r, ...P[P.length - 1]];
}

const JOIN = [["goryu", "hakuba47", "五竜・Hakuba47"], ["norikura", "cortina", "白馬乗鞍・コルチナ"]];
function joined(resorts) {
  return resorts.flatMap(x => {
    const j = JOIN.find(v => v[0] === x.id || v[1] === x.id);
    if (!j) return [x];
    if (x.id === j[1]) return [];
    const parts = [x, resorts.find(v => v.id === j[1])];
    // コースの番号は、コース状況を読み取れるほうのスキー場のもの
    return [{ id: `${j[0]}_${j[1]}`, name: j[2], parts, lifts: parts.flatMap(v => v.lifts), courses: (parts.find(v => v.courses) || {}).courses }];
  });
}
// 図形と文字を描く道具
// 立体の地図を1枚描く。k=倍率、fs=リフト名の文字の大きさ(画素)、course=コースの丸も描くか


// ---- 共有用のHTMLファイル ----
// 受け取った側のiPhoneではJavaScriptが動かないので、地図も名前も最初から全部書き込んでおく。
// パソコンなどJavaScriptが動く環境では、経過時間の表示と絞り込みが加わる。
const escHtml = t => String(t).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
function svgMap(x) {
  const L = GLINE[x.id], S = GSPOT[x.id], seg = Object.values(L), e = escHtml;
  const top = 0, h = GH[x.id];
  const live = c => c.state === "open" || c.state === "part";
  const drawn = Object.entries(L).map(([name, q]) => {
    const l = x.lifts.find(v => v.name.startsWith(name + "（") && liftKind(v.status) === "run") || x.lifts.find(v => v.name === name);
    if (!l) return null;
    const kd = liftKind(l.status), on = kd === "run" || kd === "slow";
    return { name, q, l, on, c: on ? LIFT_COLOR[kd] : isPlan(l) ? PLAN : liftKind(l.status) === "doubt" ? DOUBT : INK.idle, w: on ? 6 : isPlan(l) ? 5 : 3 };
  }).filter(Boolean).sort((a, b) => a.on - b.on || isPlan(a.l) - isPlan(b.l));
  const courses = (x.courses ? x.courses.list : []).map((c, i) => ({ c, i, q: S[c.name] })).filter(v => v.q).sort((a, b) => live(a.c) - live(b.c));
  // 点は整数に丸め、前の点からの差で書いて、ファイルを小さくする
  const shape = g => {
    let px = Math.round(g[0]), py = Math.round(g[1]), t = `M${px} ${py}l`;
    for (let i = 2; i < g.length; i += 2) { const a = Math.round(g[i]), b = Math.round(g[i + 1]); t += `${i > 2 ? " " : ""}${a - px} ${b - py}`; px = a; py = b; }
    return t + "z";
  };
const track = rings(x.id).map(v => shape(smooth(v)).slice(0, -1)).join(""), land = areas(x.id).map(shape).join("");
  const band = (c, w) => `<path stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${track}"/>`;
  let o = `${pictures[x.id] ? `<image href="${pictures[x.id]}" width="940" height="${h}" preserveAspectRatio="none"/>` : ""}<path fill="${SKY}" d="M0 0L${RIDGE[x.id].map((y, i) => `${Math.min(i * 20, 940)} ${Math.max(y, 0)}`).join("L")}L940 0z"/>`
    + `<path stroke="${RIM}" stroke-width="4" stroke-linejoin="round" d="${land}"/>` + band(RIM, CASE_W + 3) + `<path fill="#fff" d="${land}"/>` + band("#fff", CASE_W) + band(TRAIL, TRAIL_W);
  for (const { q, w } of drawn) o += `<path d="M${q[0]} ${q[1]}L${q[2]} ${q[3]}" stroke="#fff" stroke-width="${w + 5}" stroke-linecap="round"/>`;
  for (const { q, c, w } of drawn) o += `<path d="M${q[0]} ${q[1]}L${q[2]} ${q[3]}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/><g fill="${INK.post}"><circle cx="${q[0]}" cy="${q[1]}" r="5"/><circle cx="${q[2]}" cy="${q[3]}" r="5"/></g>`;
  for (const { c, i, q } of courses) o += live(c)
    ? `<circle cx="${q[0]}" cy="${q[1]}" r="20" fill="${BADGE[c.state]}" stroke="${rim(c)}" stroke-width="3"/><text x="${q[0]}" y="${q[1] + 8}" font-size="23" fill="${numColor(c)}">${i + 1}</text>`
    : `<circle cx="${q[0]}" cy="${q[1]}" r="10" fill="${BADGE[c.state]}" stroke="#fff" stroke-width="2"/>`;
  const fs = 23, marks = courses.filter(v => live(v.c)).map(({ q }) => [q[0] - 22, q[1] - 22, q[0] + 22, q[1] + 22]);
  const items = [...drawn].reverse().sort((a, b) => isGondola(b.name) - isGondola(a.name)).map(v => ({ t: mapName(v.name), at: v.q, v }));
  const labels = placeLabels(items, marks, [0, top, 940, top + h], fs);
  for (const { r, px, py } of labels) {
    const nx = Math.min(Math.max(px, r[0]), r[2]), ny = Math.min(Math.max(py, r[1]), r[3]);
    if (Math.hypot(nx - px, ny - py) > 3) o += `<path d="M${px} ${py}L${nx} ${ny}" stroke="${INK.post}" stroke-width="2"/>`;
  }
  for (const { t, r, v } of labels) {
    const c = tagColor(v.l), w = r[2] - r[0], hh = r[3] - r[1];
    o += `<rect x="${r[0] + 1.5}" y="${r[1] + 1.5}" width="${w - 3}" height="${hh - 3}" fill="${v.on ? c : "#fff"}" stroke="${v.on ? c : v.c}" stroke-width="3"/><text x="${r[0] + w / 2}" y="${r[1] + hh / 2 + fs * 0.36}" font-size="${fs}" fill="${v.on ? "#fff" : c}" textLength="${Math.round(w - fs * 0.7)}" lengthAdjust="spacingAndGlyphs">${e(t)}</text>`;
  }
  o = o.replace(/\b\d+\.\d{2,}/g, n => (+n).toFixed(1));
  return `<svg viewBox="0 ${Math.round(top)} 940 ${Math.round(h)}" role="img" aria-label="${e(x.name)}の略図" fill="none" text-anchor="middle" font-weight="700">${o}</svg>`;
}
function shareHtml(d) {
  const e = escHtml, all = d.resorts.flatMap(x => x.lifts), hour = +d.fetched.slice(11, 13), today = jst(Date.now()).slice(0, 10);
  const night = hour >= 17 || hour < 7;
  const block = (label, cls, items) => items.length ? `<h3 class="${cls}">${e(label)}</h3><p>${items.map((t, i) => `<span>${e(t)}${i < items.length - 1 ? "、" : ""}</span>`).join("")}</p>` : "";
  const part = (x, X) => {
    const { now, plan, doubt } = sortLifts(x.lifts), co = x.courses, s = x.snow[0] || {}, old = x.updated && x.updated.slice(0, 10) !== today;
    const list = co ? co.list : [], ok = c => c.state === "open" || c.state === "part";
    const name = (c, i) => (GSPOT[X.id][c.name] && ok(c) ? `${i + 1}.` : "") + c.name.replace(/^コース\d：/, "") + (c.state === "part" ? "(一部)" : "") + (c.note ? ` ※${c.note}` : "");
    const rest = x.lifts.filter(l => liftKind(l.status) === "stop" && !isPlan(l)).map(l => shortLift(l.name) + (l.note ? `(${l.note})` : ""));
    const shut = list.map((c, i) => ok(c) ? "" : name(c, i) + (c.state === "unknown" ? "(未定)" : "")).filter(Boolean);
    const info = [s.depth && `積雪${s.depth}cm`, s.today && !old && `今日+${s.today}cm`, s.temp && `${s.weather} ${s.temp}℃`].filter(Boolean).join("  ");
    const st = x.error ? x.error + (x.updated ? `(${x.updated.slice(5)}の内容)` : "") : old ? `今日の更新なし(最終 ${x.updated.slice(5)})` : x.updated ? when(x) : "";
    const go = list.map((c, i) => ok(c) ? name(c, i) : "").filter(Boolean);
    const count = `<small>運行中 <b>${now.length}</b> / 予定 ${plan.length}</small>`, facts = `<div class="info"><span>${e(info)}</span><span class="${x.error || old ? "warn" : ""}">${e(st)}</span></div>`;
    const body = ""
      + block(`運行中のリフト ${now.length}基`, "run", now) + block(`営業予定のリフト ${plan.length}基`, "plan", plan) + block(`要確認のリフト ${doubt.length}基(公式は「運行中」のまま)`, "doubt", doubt)
      + (!co ? `<h3>コース</h3><p>自動で読み取れないため、<a href="${e(COURSE_LINK[x.id])}">公式ページ</a>で確認してください</p>` : !list.length ? `<h3>コース</h3><p>情報を取得できませんでした</p>` : go.length ? block(`オープン中のコース ${go.length}本${co.error ? "(前回の内容)" : co.updated && co.updated.slice(0, 10) !== today ? `(${co.updated.slice(5, 10)}の情報)` : ""}`, "go", go) : `<h3>コース</h3><p>オープン中のコースなし</p>`)
      + (x.id === "norikura" && (hour >= 16 || hour < 8) ? `<p class="warn">※営業終了後、公式の表示は多くが×になります</p>` : "")
      + (rest.length + shut.length ? `<details><summary>運休・クローズを見る</summary>${block("運休中のリフト", "", rest)}${block("クローズ・未定のコース", "", shut)}</details>` : "")
      + `<p class="src"><a href="${e(x.url)}">今の状況を公式ページで見る</a></p>`;
    return { run: now.length, plan: plan.length, count, facts, body };
  };
  const cards = joined(d.resorts).map(X => {
    const ps = (X.parts || [X]).map(x => part(x, X)), sum = k => ps.reduce((n, p) => n + p[k], 0);
    return `<section id="r-${X.id}" data-name="${e(X.name)}"><h2>${e(X.name)}<small>運行中 <b>${sum("run")}</b> / 予定 ${sum("plan")}</small></h2>${X.parts ? "" : ps[0].facts}${svgMap(X)}`
      + ps.map((p, i) => (X.parts ? `<h2 class="part">${e(X.parts[i].name)}${p.count}</h2>${p.facts}` : "") + `<div class="body">${p.body}</div>`).join("") + "</section>";
  }).join("\n");
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="600"><title>白馬バレー リフト・コース状況(非公式)</title>
<style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#edf2f4;color:#15262f;font:16px/1.6 "Hiragino Sans","Noto Sans JP","Yu Gothic UI",sans-serif;-webkit-text-size-adjust:100%}
main{max-width:924px;margin:auto;padding:16px 12px 40px}h1{font-size:19px;line-height:1.3;margin:0}
h1 small{font-size:13px;font-weight:500;color:#546771}.time{font-size:15px;color:#546771;margin:2px 0 10px}.time b{font-size:18px;color:#c94f00}.old{display:inline-block;background:#fff0d2;color:#6b4000;border-radius:8px;padding:4px 10px;font-size:14px;margin:0 0 10px}
.one{display:block;max-width:900px;margin:0 auto}.one img{display:block;width:100%;height:auto;aspect-ratio:auto 3/4.07}.hint{font-size:13px;color:#546771;text-align:center;margin:8px 0 2px}
nav{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:12px 0 20px}nav a{background:#fff;border-radius:22px;min-height:44px;line-height:44px;padding:0 16px;color:inherit;text-decoration:none;font-size:15px}nav small{color:#7b8c95}
.bar{display:flex;justify-content:space-between;margin:0 0 4px}.bar a{min-height:44px;line-height:44px;text-decoration:none;font-size:16px}
.detail header,.detail .one,.detail .hint,.detail nav{display:none}.detail .grid{display:block;max-width:760px;margin:0 auto}.detail .bar{max-width:760px;margin:0 auto 4px}
@media(max-width:600px){.one{margin:0 -12px}}
.key{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;color:#546771;margin:18px 0 0;padding:0;list-style:none}.key i{display:inline-block;width:24px;height:6px;border-radius:3px;margin-right:5px;vertical-align:middle}.key i.c{height:4px;border-radius:2px}.key i.d{width:13px;height:13px;border-radius:50%}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:14px;align-items:start}
section{background:#fff;border-radius:12px;overflow:hidden;min-width:0}h2{display:flex;justify-content:space-between;align-items:baseline;margin:0;padding:11px 14px 0;font-size:20px}h2 small{font-size:14px;font-weight:500;color:#546771}h2 b{font-size:20px;color:#c94f00}
h2.part{font-size:18px;border-top:1px solid #dbe4e8;margin-top:2px}svg+h2.part{border:0}.info{display:flex;justify-content:space-between;flex-wrap:wrap;gap:0 10px;padding:0 14px 8px;font-size:13px;color:#546771}svg{display:block;width:100%;height:auto;background:#cfd8d9}
.body{padding:4px 14px 12px}h3{font-size:14px;margin:10px 0 0;color:#546771}.run{color:#c94f00}.plan{color:#1a4fb0}.doubt{color:#6b3fa0}.go{color:#0b7a35}.warn{color:#8a5300}
p{margin:0;overflow-wrap:anywhere}p span{display:inline-block}details{margin-top:10px;color:#546771;font-size:15px}summary{cursor:pointer;padding:6px 0}.src{margin-top:8px;font-size:14px}a{color:#1d5f8a}
footer{font-size:13px;color:#546771;margin-top:18px}
.sw{display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#d5dee1;border-radius:10px;padding:4px}.sw a{min-height:44px;line-height:44px;border-radius:7px;text-align:center;font-weight:700;font-size:16px;color:#43545c;text-decoration:none}.sw a[aria-current]{background:#fff;color:#15262f}header{margin-bottom:12px}
[hidden]{display:none!important}
</style></head><body><main>
<header><h1>白馬バレー リフト<small> 非公式</small></h1>
<p class="time">${e(d.fetched.slice(5))} 時点 ・ 運行中 <b>${running(all)}</b> / ${all.length}基</p>
<div class="sw" role="navigation" aria-label="表示の切り替え"><a href="./" aria-current="page">運行状況</a><a href="wind.html">風リスク</a></div></header>
<p class="old" id="age" hidden></p>
<!--PICTURE-->
<nav aria-label="各スキー場の公式の運行状況">${STATUS.map(([n, u]) => `<a href="${e(u)}">${n}<small> ↗</small></a>`).join("")}</nav>
<div class="bar" hidden><a href="#">‹ 一覧</a><a id="next" href="#"></a></div>
<div class="grid">
${cards}
</div>
<ul class="key"><li><i style="background:${LIFT_COLOR.run}"></i>運行中</li><li><i style="background:${PLAN}"></i>営業予定</li><li><i style="background:${DOUBT}"></i>要確認</li><li><i style="background:${INK.idle}"></i>運休</li><li><i class="c" style="background:${TRAIL};box-shadow:0 0 0 4px #fff"></i>コース</li><li><i class="d" style="background:${BADGE.open}"></i>オープン</li><li><i class="d" style="background:${BADGE.part};box-shadow:0 0 0 1px #8f7600"></i>一部オープン</li><li><i class="d" style="background:${BADGE.closed}"></i>クローズ・未定</li></ul>
<footer>日中は10分ほどおきに自動で更新します(遅れることがあります)。「営業予定」は、公式サイトで「営業時間外」「準備中」などと出ているリフトです。翌日の運行を保証するものではありません。「要確認」は、公式で「運行中」でも、更新が古い・時間外・公式どうしで違うリフトです。公式サイトの情報を自動で読み取った非公式の略図です。強風などで急に止まることがあるので、最新の状況は現地の案内と<a href="https://www.hakubavalley.com/weather/">公式サイト</a>で確認してください。<br>地図: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>(ODbL) / コースの幅と標高: <a href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院「全国最新写真(シームレス)」「標高タイル」</a>を加工して作成。範囲は目安で、滑走できる範囲を示すものではありません。</footer>
</main><script>
(function(){
  var at=Date.parse(${JSON.stringify(d.fetched.replace(/\//g, "-").replace(" ", "T") + ":00+09:00")}),p=document.getElementById("age"),bar=document.querySelector(".bar"),next=document.getElementById("next"),S=[].slice.call(document.querySelectorAll("section")),top=0;
  function tick(){var m=Math.round((Date.now()-at)/6e4);p.hidden=m<60;p.textContent=(m<1440?Math.floor(m/60)+"時間前":Math.floor(m/1440)+"日前")+"の情報です"}
  function show(first){
    var id=location.hash.slice(1),i=S.map(function(s){return s.id.slice(2)}).indexOf(id),was=document.body.className;
    if(i>=0&&was!=="detail")top=window.pageYOffset;
    document.body.className=i>=0?"detail":"home";bar.hidden=i<0;
    S.forEach(function(s,k){s.hidden=k!==i});
    if(i>=0){var n=S[(i+1)%S.length];next.href="#"+n.id.slice(2);next.textContent="次: "+n.dataset.name+" ›";window.scrollTo(0,0)}else if(!first)window.scrollTo(0,top);
  }
  tick();setInterval(tick,6e4);show(true);window.addEventListener("hashchange",function(){show(false)});
})();
<\/script></body></html>`;
}

const kind = s => s === "要確認" ? "doubt" : /^(運行中|営業中)$/.test(s) ? "run" : s === "営業時間外" ? "off" : /運休|休止|中止|停止/.test(s) ? "stop" : "other";
const running = lifts => lifts.filter(x => kind(x.status) === "run").length;

delete COURSES.tsugaike;
delete LIFTS.tsugaike;
// 前回の内容(取れなかったスキー場に使う)
let prev = null;
if (process.env.PAGE_URL) try { const r = await fetch(process.env.PAGE_URL.replace(/\/?$/, "/") + "data.json"); if (r.ok) prev = await r.json(); } catch (e) { console.log(`前回の内容なし: ${e}`); }
const d = await fetchAll(prev);
if (d.offline || !d.resorts.some(x => x.lifts.length)) { console.log("どこからも取れなかったので、ページは前のまま残します"); process.exit(1); }
// ---- リフトの状態の記録(月ごとの CSV)。状態か理由が変わったときだけ1行足す ----
// 列: 時刻, スキー場, 出どころ(o=スキー場公式, h=表示に使った元の状態), リフト, 状態, 理由, 公式の更新時刻
// 出どころが run の行は「この時刻に確かめた」印。理由には、取れなかったスキー場が入る
const logCell = v => `"${String(v ?? "").replace(/\s+/g, " ").trim().replace(/"/g, '""')}"`;
const logKey = line => { const c = [...line.matchAll(/"((?:[^"]|"")*)"/g)].map(m => m[1]); return { key: c.slice(1, 4).join("|"), value: c.slice(4, 6).join("|") }; };
function addLog(old, d) {
  const lines = old.split("\n").filter(Boolean), last = {};
  for (const l of lines) { const { key, value } = logKey(l); last[key] = value; }
  const put = (...c) => { const l = [d.fetched, ...c].map(logCell).join(","), { key, value } = logKey(l); if (last[key] !== value) { last[key] = value; lines.push(l); } };
  for (const x of d.resorts) {
    if (x.error) continue;
    for (const l of x.lifts) put(x.id, "h", l.name, l.status, l.note, x.updated);
    const own = x.courses && x.courses.own;  // コースが読めない回でも、リフトは今回読んだもの
    if (own) for (const l of own.list) put(x.id, "o", l.name, l.status, l.note, own.updated);
  }
  lines.push([d.fetched, "", "run", "", "", d.resorts.filter(x => x.error).map(x => x.id).join(" "), ""].map(logCell).join(","));
  return lines.join("\n") + "\n";
}
// 公開中の記録を読む。まだ無ければ null。通信の失敗は3回まで試し、だめなら throw
async function readOld(name) {
  let why = "";
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(r => setTimeout(r, 4000));
    try {
      const r = await fetch(process.env.PAGE_URL.replace(/\/?$/, "/") + name + "?" + Date.now(), { cache: "no-store" });
      if (r.ok) return await r.text();
      why = String(r.status);
    } catch (e) { why = String(e); }
  }
  if (why === "404") return null;
  throw new Error(`${name} ${why}`);
}
// ---- 風の予報の記録(月ごとの CSV)。約3時間おきに、4日先までを残す ----
// 列: 取った時刻, 地点(0=大町 1=白馬), 種類(gust は地上の突風、ほかは800hPaの風), 予報の日, 8〜16時の風速m/s, 8〜16時の風向(度)
async function addForecast(out, now) {
  const name = `fc-${now.slice(0, 7).replace("/", "-")}.csv`, old = out[name] || "", ms = t => Date.parse(t.replace(/\//g, "-").replace(" ", "T") + ":00+09:00");
  const last = old.trim().split("\n").pop().slice(0, 16);
  if (last && ms(now) - ms(last) < 170 * 6e4) return;
  const MODELS = ["jma", "gfs", "icon"], H = [8, 9, 10, 11, 12, 13, 14, 15, 16];
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=36.58,36.698&longitude=137.81,137.812&models=${MODELS.map(m => m + "_seamless")}&hourly=wind_speed_800hPa,wind_direction_800hPa,wind_gusts_10m&wind_speed_unit=ms&timezone=Asia%2FTokyo&forecast_days=4`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(String(r.status));
  const rows = [];
  for (const [area, p] of (await r.json()).entries()) {
    const T = p.hourly.time, pick = (key, day, n) => H.map(h => { const v = (p.hourly[key] || [])[T.indexOf(`${day}T${String(h).padStart(2, "0")}:00`)]; return v == null ? "" : (+v).toFixed(n); });
    for (const day of new Set(T.map(t => t.slice(0, 10)))) for (const m of MODELS) for (const [kind, sp, dr] of [[m, "wind_speed_800hPa", "wind_direction_800hPa"], [m + "_gust", "wind_gusts_10m", ""]]) {
      const v = pick(`${sp}_${m}_seamless`, day, 1);
      if (v.some(Boolean)) rows.push([now, area, kind, day, v.join(" "), dr ? pick(`${dr}_${m}_seamless`, day, 0).join(" ") : ""].join(","));
    }
  }
  if (!rows.length) throw new Error("中身が空");
  out[name] = old + rows.join("\n") + "\n";
}
async function makeLog(d) {
  const name = `log-${d.fetched.slice(0, 7).replace("/", "-")}.csv`, out = {};
  const index = process.env.PAGE_URL ? await readOld("log.json") : null, names = index ? JSON.parse(index).files : [];
  for (const n of names) { const t = await readOld(n); if (t === null) throw new Error(`${n} が見つからない`); out[n] = t; }
  out[name] = addLog(out[name] || "", d);
  try { await addForecast(out, d.fetched); } catch (e) { console.log(`風の予報の記録: 今回は見送り ${e}`); }
  return { ...out, "log.json": JSON.stringify({ updated: d.fetched, files: Object.keys(out).sort() }) };
}
let logs;
try { logs = await makeLog(d); } catch (e) { console.log(`これまでの記録を読めないので、消さないようにページは前のまま残します: ${e}`); process.exit(1); }

judge(d);
mkdirSync("public", { recursive: true });
for (const [n, t] of Object.entries(logs)) writeFileSync("public/" + n, t);
console.log(`記録: ${Object.entries(logs).map(([n, t]) => `${n} ${t.length}字`).join(", ")}`);
// 背景は前に作ったものがあれば使い、無ければ作る。作れなくてもページは出す
for (const id of ids) {
  const name = fileName(id);
  try {
    let r = null;  // 公開した直後は一時的に読めないことがあるので、間をおいて3回まで試す
    for (let n = 0; n < 3 && process.env.PAGE_URL && !(r && r.ok); n++) {
      if (n) await new Promise(f => setTimeout(f, 5000));
      r = await fetch(`${process.env.PAGE_URL.replace(/\/?$/, "/")}${name}?${Date.now()}`, { signal: AbortSignal.timeout(20000) }).catch(e => { console.log(`${name}: ${e}`); return null; });
    }
    const png = r && r.ok ? Buffer.from(await r.arrayBuffer()) : await makeRelief(id);
    if (!png) { console.log(`${id} 起伏: 標高が足りません`); continue; }
    writeFileSync("public/" + name, png);
    pictures[id] = name;
    console.log(`${id} 起伏: ${r && r.ok ? "前回のもの" : "作成"} ${Math.round(png.length / 1024)}KB`);
  } catch (e) { console.log(`${id} 起伏: ${e}`); }
}
// 全部を1枚にした画像。作れなくてもページは出す
let picture = "";
try { if (makePicture(d, { BADGE, CASE_W, DOUBT, GH, GLINE, GO, GSPOT, INK, LIFT_COLOR, PLAN, PLAN_TEXT, RIDGE, RIM, SKY, TRAIL, TRAIL_W, areas, d, isGondola, isPlan, joined, jst, liftKind, mapName, mark, numColor, pictures, placeLabels, rim, rings, running, smooth, sortLifts, tagColor, when })) picture = `all.jpg?${d.fetched.replace(/\D/g, "")}`; } catch (e) { console.log(`1枚の画像: ${e}`); }
console.log(`1枚の画像: ${picture || "なし"}`);
writeFileSync("public/index.html", shareHtml(d).replace("<!--PICTURE-->", picture ? `<a class="one" href="${picture}"><img src="${picture}" alt="全スキー場のリフトとコースの状況を1枚にまとめた画像"></a><p class="hint">画像は押すと拡大、ボタンは公式の運行状況へ</p>` : ""));
writeFileSync("public/data.json", mem[savePath]);
// 風リスクのページ。作れなくても、ほかのページは出す
try { writeFileSync("public/wind.html", makeWind({ CASE_W, GH, GLINE, INK, RIDGE, RIM, SKY, TRAIL, TRAIL_W, areas, escHtml, isGondola, mapName, pictures, placeLabels, rings, smooth })); console.log("風リスク: 作成"); } catch (e) { console.log(`風リスク: ${e}`); }
for (const x of d.resorts) console.log([x.name, x.own ? "スキー場公式" : "白馬バレー公式", x.updated, `運行中${running(x.lifts)}/${x.lifts.length}`, x.courses ? `コース${x.courses.list.length}${x.courses.error ? " " + x.courses.error : ""}` : "コースなし", x.error].join(" | "));
