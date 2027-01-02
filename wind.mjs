// 風リスクの一覧ページ(wind.html)を作る。地図の形は make.mjs と同じものを使う。
// 風の予報(Open-Meteo)と実際の運休(log-年-月.csv)は、ページを開いたときに読む
import { readFileSync } from "node:fs";
const read = n => readFileSync(new URL(n, import.meta.url), "utf8");
const TITLE = { jiigatake: "爺ガ岳", kashimayari: "鹿島槍", sanosaka: "さのさか", goryu_hakuba47: "五竜・47", happo: "八方尾根", iwatake: "岩岳", tsugaike: "栂池", norikura_cortina: "乗鞍・コルチナ" };
const COLS = [["happo", "goryu_hakuba47", "jiigatake", "iwatake"], ["tsugaike", "norikura_cortina", "sanosaka", "kashimayari"]];

export function makeWind({ CASE_W, GH, GLINE, INK, RIDGE, RIM, SKY, TRAIL, TRAIL_W, areas, escHtml, isGondola, mapName, pictures, placeLabels, rings, smooth }) {
const e=escHtml, out={};
for(const id of Object.keys(GLINE)){
  const h=GH[id], L=GLINE[id];
  const shape=g=>{let px=Math.round(g[0]),py=Math.round(g[1]),t=`M${px} ${py}l`;for(let i=2;i<g.length;i+=2){const a=Math.round(g[i]),b=Math.round(g[i+1]);t+=`${i>2?" ":""}${a-px} ${b-py}`;px=a;py=b}return t+"z"};
  const land=areas(id).map(shape).join(""),track=rings(id).map(v=>shape(smooth(v)).slice(0,-1)).join("");
  const band=(c,w)=>`<path stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${track}"/>`;
  let o=(pictures[id]?`<image href="${pictures[id]}" width="940" height="${h}" preserveAspectRatio="none" onerror="this.remove()"/>`:"")+`<path fill="${SKY}" d="M0 0L${RIDGE[id].map((y,i)=>`${Math.min(i*20,940)} ${Math.max(y,0)}`).join("L")}L940 0z"/>`
   +`<path stroke="${RIM}" stroke-width="4" stroke-linejoin="round" d="${land}"/>`+band(RIM,CASE_W+3)+`<path fill="#fff" d="${land}"/>`+band("#fff",CASE_W)+band(TRAIL,TRAIL_W);
  const names=Object.keys(L).filter(n=>!/エスカレーター|トロイカ/.test(n)),fs=25;
  const lab=placeLabels(names.map(n=>({t:mapName(n),n,at:L[n]})).sort((a,b)=>isGondola(b.n)-isGondola(a.n)),[], [0,0,940,h],fs);
  const k=n=>e(id+"/"+n);
  o+=names.map(n=>{const q=L[n];return `<g class="ln" data-k="${k(n)}"><path class="c" d="M${q[0]} ${q[1]}L${q[2]} ${q[3]}"/><path class="s" d="M${q[0]} ${q[1]}L${q[2]} ${q[3]}"/><circle cx="${q[0]}" cy="${q[1]}" r="5"/><circle cx="${q[2]}" cy="${q[3]}" r="5"/></g>`}).join("");
  for(const {r,px,py} of lab){const nx=Math.min(Math.max(px,r[0]),r[2]),ny=Math.min(Math.max(py,r[1]),r[3]);if(Math.hypot(nx-px,ny-py)>3)o+=`<path d="M${px} ${py}L${nx} ${ny}" stroke="${INK.post}" stroke-width="2"/>`}
  for(const {t,r,n} of lab){const w=r[2]-r[0],hh=r[3]-r[1];o+=`<g class="lb" data-k="${k(n)}"><rect x="${r[0]+1.5}" y="${r[1]+1.5}" width="${w-3}" height="${hh-3}" rx="4"/><text x="${r[0]+w/2}" y="${r[1]+hh/2+fs*.36}" font-size="${fs}" textLength="${Math.round(w-fs*.7)}" lengthAdjust="spacingAndGlyphs">${e(t)}</text></g>`}
  // × の位置: そのリフトの名札の左端か右端。ほかの名札に重なりにくい側
  const used=[];
  o+=lab.map(v=>{const y=(v.r[1]+v.r[3])/2,c=x=>lab.reduce((m,u)=>u===v?m:m+Math.max(0,Math.min(u.r[2],x+20)-Math.max(u.r[0],x-20))*Math.max(0,Math.min(u.r[3],y+20)-Math.max(u.r[1],y-20)),0)+used.reduce((m,u)=>m+Math.max(0,44-Math.hypot(u[0]-x,u[1]-y))*30,0)+(x<20||x>920?900:0);
    const a=v.r[0]-6,b=v.r[2]+6,x=c(a)<=c(b)?a:b;used.push([x,y]);return `<g class="x" data-x="${k(v.n)}" transform="translate(${Math.round(Math.min(922,Math.max(18,x)))} ${Math.round(y)})"><path class="w" d="M-13-13L13 13M13-13L-13 13"/><path d="M-13-13L13 13M13-13L-13 13"/></g>`}).join("");
  out[id]={h,names:names.map(n=>[n,mapName(n)]),svg:o.replace(/\b\d+\.\d{2,}/g,n=>(+n).toFixed(1))};
}

// 地図は北が上ではないので、方角を地図の中の向きに直す行列(位置合わせの逆)を作る
const turn = {};
for (const [id, p] of Object.entries(JSON.parse(read("map/fine1.json")))) { const [a, b, c, d] = p.mi, k = a * d - b * c; turn[id] = [d / k, -b / k, -c / k * p.cy, a / k * p.cy].map(v => +v.toFixed(4)); }
const { lifts, names } = JSON.parse(read("map/wind.json")), tile = {};
let body = "", bottom = 0;
COLS.forEach((col, c) => {
  let y = 500; const x = 20 + c * 960;
  for (const id of col) {
    const { h, svg } = out[id], t = TITLE[id];
    tile[id] = `${x} ${y + 112} 940 ${h}`;
    body += `<g class="t" data-id="${id}" tabindex="0" role="button" aria-label="${t}を拡大"><rect x="${x}" y="${y}" width="940" height="${112 + h}" fill="#fff"/><text class="h" x="${x + 22}" y="${y + 80}" font-size="56">${t}</text><g id="g-${id}"><rect x="${x + 430}" y="${y + 16}" width="496" height="80" rx="14"/><text x="${x + 652}" y="${y + 70}" font-size="38" font-weight="900"></text><g transform="translate(${x + 890} ${y + 56})"><path class="ar" d="M-20 0H18M4-14L18 0L4 14" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></g></g><svg x="${x}" y="${y + 112}" width="940" height="${h}" viewBox="0 0 940 ${h}">${svg}</svg></g>`;
    y += 112 + h + 24;
  }
  bottom = Math.max(bottom, y);
});
const key = [[20, 430, "#dbe3e5", "#3b5059", "低い 11m/s未満"], [466, 440, "#d9c083", "#33270a", "注意 11〜13m/s"], [922, 440, "#a65a35", "#fff", "高い 13〜15m/s"], [1378, 562, "#74242f", "#fff", "とても高い 15m/s以上"]]
  .map(([x, w, f, c, t]) => `<rect x="${x}" y="306" width="${w}" height="84" rx="14" fill="${f}"/><text x="${x + w / 2}" y="367" font-size="50" fill="${c}">${t}</text>`).join("");
const X = '<path class="w" d="M-13-13L13 13M13-13L-13 13"/><path d="M-13-13L13 13M13-13L-13 13"/>', full = `0 0 1960 ${bottom}`;
const svg = `<svg id="all" class="far" viewBox="${full}" fill="none" text-anchor="middle" role="group" aria-label="全スキー場のリフト図。色は風リスク"><text class="h" id="T1" x="24" y="110" font-size="82">白馬 風リスク</text><text class="h" id="T2" x="24" y="230" font-size="78">予報を読み込み中</text>${key}<g id="K0" class="far"><g class="x" data-s="2" transform="translate(54 444)">${X}</g></g><text id="K1" class="h" x="98" y="463" font-size="54"></text><g id="K2" class="far"><g class="x" data-s="1" transform="translate(800 444)">${X}</g></g><text id="K3" class="h" x="840" y="463" font-size="54"></text>${body}</svg>`;
let page = read("wind.html");
for (const [a, b] of [["/*SVG*/", svg], ["/*LIFTS*/", JSON.stringify(lifts)], ["/*NAMES*/", JSON.stringify(names)], ["/*ORDER*/", JSON.stringify(COLS.flat())], ["/*TILE*/", JSON.stringify(tile)], ["/*FULL*/", full], ["/*TURN*/", JSON.stringify(turn)]]) {
  if (page.split(a).length !== 2) throw new Error(`ひな形に ${a} がない`);
  page = page.replace(a, () => b);
}
return page;
}
