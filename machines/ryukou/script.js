/* ============================================================
 * e 龍哮 ～蒼キ雷ノ刻～   made by hiro/ヒロ  https://github.com/h1ro223
 *   外部ライブラリ: Three.js r159（描画のみ。index.html で読み込み）
 * ============================================================ */
(() => {
'use strict';

/* ============================================================
 * 01. 共通の道具・スペック・セーブ
 * ============================================================ */
const APP_VERSION = '1.0.0';
const SAVE_KEY = 'ryukou_pachinko_v1';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t, p) => 1 - Math.pow(1 - clamp(t, 0, 1), p || 3);
const easeIn = (t, p) => Math.pow(clamp(t, 0, 1), p || 3);
const backOut = (t) => { t = clamp(t, 0, 1) - 1; return t * t * (2.70158 * t + 1.70158) + 1; };
const range = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

/* 抽選用の乱数。端末の暗号用乱数を種にした xoshiro128** */
const RNG = (() => {
  const s = new Uint32Array(4);
  try { (globalThis.crypto || {}).getRandomValues(s); } catch (e) { for (let i = 0; i < 4; i++) s[i] = (Math.random() * 4294967296) >>> 0; }
  if (!(s[0] | s[1] | s[2] | s[3])) s[0] = 1;
  const rotl = (x, k) => ((x << k) | (x >>> (32 - k))) >>> 0;
  const next = () => {
    const r = Math.imul(rotl(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0, t = (s[1] << 9) >>> 0;
    s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = rotl(s[3], 11);
    return r / 4294967296;
  };
  return { next, seed(a) { s[0] = a >>> 0; s[1] = 0x9E3779B9; s[2] = 0x243F6A88; s[3] = 0xB7E15162; for (let i = 0; i < 20; i++) next(); } };
})();
const rnd = () => RNG.next();
const rndInt = (n) => Math.floor(rnd() * n);
const pick = (a) => a[rndInt(a.length)];
/* [[値, 重み], ...] から1つ選ぶ */
const pickW = (tbl) => { let s = 0; for (const e of tbl) s += e[1]; let r = rnd() * s; for (const e of tbl) { r -= e[1]; if (r < 0) return e[0]; } return tbl[tbl.length - 1][0]; };

/* ------------------------------------------------------------
 * スペック
 *   first : 初当たり 1回のラウンド数
 *   rushRate : 初当たりのうちRUSHへ入る割合
 *   rush / lt : ST。p=大当たり確率、n=回数、tbl=[ラウンド数, 重み]
 * ------------------------------------------------------------ */
const SPECS = {
  m319: { id: 'm319', name: '本格ミドル', cls: 'MIDDLE', pN: 319.7, first: 10, rushRate: 0.50, ltRate: 0.06,
    rush: { p: 95.3, n: 130, tbl: [[20, 30], [10, 64]] }, lt: { p: 59.9, n: 130, tbl: [[20, 40], [10, 60]] } },
  m199: { id: 'm199', name: 'ライトミドル', cls: 'LIGHT MIDDLE', pN: 199.8, first: 5, rushRate: 0.52, ltRate: 0.06,
    rush: { p: 72.0, n: 100, tbl: [[10, 50], [5, 44]] }, lt: { p: 46.0, n: 100, tbl: [[10, 55], [5, 45]] } },
  m99: { id: 'm99', name: '甘デジ', cls: 'AMA-DIGI', pN: 99.9, first: 3, rushRate: 0.40, ltRate: 0.05,
    rush: { p: 43.5, n: 60, tbl: [[10, 20], [5, 30], [3, 45]] }, lt: { p: 28.0, n: 60, tbl: [[10, 25], [5, 35], [3, 40]] } },
  custom: { id: 'custom', name: 'カスタム', cls: 'CUSTOM', pN: 111, first: 10, rushRate: 0.50, ltRate: 0.10,
    rush: { p: 30, n: 40, tbl: [[20, 30], [10, 60]] }, lt: { p: 20, n: 45, tbl: [[20, 40], [10, 60]] } }
};
const PRIZE = { heso: 1, den: 1, ip: 2, att: 15 };
const ATT_COUNT = 10;
const contRate = (st) => 1 - Math.pow(1 - 1 / st.p, st.n);
/* 期待出玉とボーダー（等価・250玉あたり）を式で出す */
function specInfo(s) {
  const per = PRIZE.att * ATT_COUNT, avg = (t) => { let a = 0, w = 0; for (const e of t) { a += e[0] * e[1]; w += e[1]; } return a / w * per; };
  const cR = contRate(s.rush), cL = contRate(s.lt);
  const eLT = cL / (1 - cL) * avg(s.lt.tbl);
  const big = Math.max(...s.rush.tbl.map(e => e[0])) * per;
  const hit = (1 - s.ltRate) * avg(s.rush.tbl) + s.ltRate * (big + eLT);
  const eR = cR * hit / (1 - cR * (1 - s.ltRate));
  const rushIn = s.rushRate > 0 ? 0.06 + 0.94 * s.rushRate : 0;      // 全回転・フリーズは必ずRUSHへ入るぶんを足す
  const ty = s.first * per + rushIn * eR;
  return { cR, cL, eR, eLT, ty, rushIn, border: 250 * s.pN / ty };
}

/* 釘の調整。1000円あたりの回転数の目安つき */
const NAIL_SETS = {
  sweet: { name: '甘い', note: '約22回/千円', opt: { heso: 13.0, jump: 0.8, yori: 0, warpCut: 1 } },
  normal: { name: '普通', note: '約18回/千円', opt: { heso: 11.9, jump: 0.4, yori: 1.2, warpCut: 1 } },
  tight: { name: '渋い', note: '約15回/千円', opt: { heso: 11.6, jump: 0.2, yori: 2.0, warpCut: 2.4 } }
};

/* ------------------------------------------------------------ */
const DEFAULT_SAVE = () => ({
  v: 1, spec: 'm199', nail: 'normal', custom: null,
  balls: 0, invest: 0, fired: 0, paid: 0,
  spins: 0, total: 0, hits: 0, rushIn: 0, ltIn: 0, bestChain: 0, bestPay: 0,
  history: [], graph: [0], graphStep: 0,
  set: { bgm: 0.7, se: 0.8, quality: 'auto', zoom: true, senbare: true, reba: true, power: 38, autoLend: false, guide: true, flash: true },
  seenGuide: false
});
const Save = {
  data: DEFAULT_SAVE(),
  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const d = JSON.parse(raw), base = DEFAULT_SAVE();
        if (d && typeof d === 'object') {
          for (const k in base) if (typeof d[k] === typeof base[k] || base[k] === null) if (d[k] !== undefined) base[k] = d[k];
          base.set = Object.assign(DEFAULT_SAVE().set, d.set && typeof d.set === 'object' ? d.set : {});
          for (const k of ['balls', 'invest', 'fired', 'paid', 'spins', 'total', 'hits', 'rushIn', 'ltIn', 'bestChain', 'bestPay', 'graphStep']) if (!Number.isFinite(base[k]) || base[k] < 0) base[k] = 0;
          if (!Array.isArray(base.history)) base.history = [];
          if (!Array.isArray(base.graph) || !base.graph.length || base.graph.some(v => !Number.isFinite(v))) base.graph = [0];
          if (!SPECS[base.spec]) base.spec = 'm199';
          if (!NAIL_SETS[base.nail]) base.nail = 'normal';
          for (const k of ['bgm', 'se']) if (!Number.isFinite(base.set[k])) base.set[k] = 0.7;
          if (!Number.isFinite(base.set.power)) base.set.power = 38;
          this.data = base;
        }
      }
    } catch (e) { this.data = DEFAULT_SAVE(); }
    this.applyCustom();
    return this.data;
  },
  applyCustom() {
    const c = this.data.custom, S = SPECS.custom;
    if (!c || typeof c !== 'object') return;
    const num = (v, a, b, d) => Number.isFinite(+v) ? clamp(+v, a, b) : d;
    S.pN = num(c.pN, 2, 400, 111); S.rushRate = num(c.rushRate, 0, 1, 0.5); S.first = Math.round(num(c.first, 2, 10, 10));
    S.rush.p = num(c.rp, 2, 200, 30); S.rush.n = Math.round(num(c.rn, 5, 200, 40)); S.ltRate = num(c.lt, 0, 1, 0.1);
    S.lt.p = Math.max(2, S.rush.p * 0.65); S.lt.n = S.rush.n;
  },
  store() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) { /* 保存できない環境でも遊べる */ } },
  reset() { const s = this.data.set, seen = this.data.seenGuide; this.data = DEFAULT_SAVE(); this.data.set = s; this.data.seenGuide = seen; this.store(); }
};

/* ============================================================
 * 02. 盤面（ゲージ）と玉の物理   単位: mm / 秒
 *   玉 直径11mm・釘 直径1.85mm の実寸。1/1200秒刻みで計算する。
 * ============================================================ */
const BALL_R = 5.5;
const NAIL_R = 0.925;
const PHYS_DT = 1 / 1200;
const GRAV = 9750;              // 台の「寝かせ」ぶん、わずかに弱い重力
const RAIL_W = 14.6;            // 発射レールの幅

const STAGE_Z = 12.6;            // ステージ上の玉は手前側を転がる
const LAYER_FIELD = 1;          // 盤面
const LAYER_STAGE = 2;          // ステージの上
const LAYER_DROP = 3;           // ステージから手前に落ちている途中

/* 外周レール：上半分は半径212の円、下は楕円 */
function boundaryPoint(deg, inset) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  if (s >= 0) return [(212 - inset) * c, (212 - inset) * s];
  return [(212 - inset) * c, -60 + (172 - inset) * s];
}
/* deg: 0=右, 90=上, 180=左, 270=下。0/180 の所に高さ60の直線部がある */
function boundaryPath(from, to, inset, step) {
  const pts = [], dir = to > from ? 1 : -1;
  const n = Math.max(2, Math.round(Math.abs(to - from) / step));
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const d = from + (to - from) * i / n;
    const p = boundaryPoint(d, inset);
    if (prev !== null) {
      const crossL = (prev - 180) * (d - 180) <= 0 && prev !== d;
      const crossR = (prev - 360) * (d - 360) <= 0 && prev !== d;
      if (crossL) pts.push(dir > 0 ? [-(212 - inset), 0] : [-(212 - inset), -60], dir > 0 ? [-(212 - inset), -60] : [-(212 - inset), 0]);
      if (crossR) pts.push(dir > 0 ? [(212 - inset), -60] : [(212 - inset), 0], dir > 0 ? [(212 - inset), 0] : [(212 - inset), -60]);
    }
    pts.push(p);
    prev = d;
  }
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.05);
}

/* センター役物（液晶まわりの枠）の外形。玉はこの外側を通る */
const CASE_OUTLINE = [
  [-103, -33], [-103, -19], [-112, -10], [-112, 1], [-120.6, 4.6], [-120.6, 5.4], [-112, 2.4],   // ワープ下の受け
  [-112, 27.4], [-114.6, 30], [-112, 33], [-111, 66], [-107, 92], [-98, 114], [-84, 134], [-64, 152], [-38, 166], [-8, 174.5],
  [22, 177.5], [54, 175], [84, 166.5], [110, 152], [130, 132], [143, 108], [150, 82], [151.5, 50],
  [151.5, 4], [147, -10], [139, -20], [137, -34], [137, -58], [120, -52], [42, -69], [26, -82], [-26, -82], [-42, -69]
];

/* ステージの断面。真ん中の溝に落ち着けばヘソの真上から落ちる */
let STG = [1.9, 0];
function stageY(x) {
  const a = Math.abs(x), wall = x > 60 ? 0.075 * (x - 60) * (x - 60) : 0;      // 右端は早めに立ち上げて玉を戻す
  return -68.5 + 0.0043 * x * x + wall + 1.9 * Math.exp(-Math.pow((a - 15) / 6.5, 2)) - STG[0] * Math.exp(-Math.pow((a - 30) / 7, 2)) - STG[1] * Math.exp(-Math.pow(a / 5, 2));
}

function buildBoard(opt) {
  opt = Object.assign({ heso: 12.3, warp: 0, warpCut: 1, gate: 0, jump: 0.4, yori: 0 }, opt || {});
  const nails = [], segs = [], pockets = [], sensors = [];
  const N = (x, y, g) => { nails.push({ x, y, g: g || 'bara', vib: 0, vx: 0, vy: 0 }); };
  /* 2本1組の釘（中心・角度） */
  const P = (x, y, deg, g, sp) => {
    const a = deg * Math.PI / 180, h = (sp || 8.6) / 2;
    N(x - Math.cos(a) * h, y - Math.sin(a) * h, g); N(x + Math.cos(a) * h, y + Math.sin(a) * h, g);
  };
  const D = (x, y, deg, g) => P(x, y, deg, g, 6.6);
  /* 直線状に等間隔で打つ */
  const L = (x1, y1, x2, y2, n, g) => { for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0; N(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, g); } };
  const S = (x1, y1, x2, y2, o) => { const s = Object.assign({ x1, y1, x2, y2, e: 0.42, mu: 0.12, layer: LAYER_FIELD, tag: 'wall', on: true }, o || {}); segs.push(s); return s; };
  const poly = (pts, o, close) => { for (let i = 0; i < pts.length - 1; i++) S(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], o); if (close) S(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], o); };

  /* ---- レール ---- */
  const outer = boundaryPath(246, 27, 0, 1.5);
  poly(outer, { e: 0.3, mu: 0.05, tag: 'rail' });
  const inner = boundaryPath(149, 262, RAIL_W, 2);
  poly(inner, { e: 0.36, mu: 0.08, tag: 'rail' });
  const rightWall = boundaryPath(30, 0, 5, 2).concat(boundaryPath(359.9, 278, 5, 2));
  poly(rightWall, { e: 0.36, mu: 0.1, tag: 'rail' });
  /* 返しゴム（右打ちの玉を受ける） */
  const g1 = boundaryPoint(29, 0), g2 = boundaryPoint(27.5, 17);
  S(g1[0], g1[1], g2[0], g2[1], { e: 0.18, mu: 0.4, tag: 'gomu' });
  /* 戻り玉防止の弁：レールから出たあとの玉だけに効く */
  const f1 = boundaryPoint(149, RAIL_W), f2 = boundaryPoint(146, 0);
  const flap = S(f1[0], f1[1], f2[0], f2[1], { e: 0.25, mu: 0.1, tag: 'flap', exitedOnly: true });

  /* ---- センター役物 ---- */
  poly(CASE_OUTLINE, { e: 0.4, mu: 0.12, tag: 'case' }, true);
  /* ワープの入口だけは壁を開けておく */
  segs.forEach(s => { if (s.tag === 'case' && s.x1 === -112 && s.x2 === -112 && s.y1 === 2.4 && s.y2 === 27.4) s.on = false; });

  /* ---- 天釘・ぶっこみ ---- */
  [100, 105.4, 110.8, 116.2].forEach(d => { const p = boundaryPoint(d, 23.5); N(p[0], p[1], 'ten'); });
  D(-107, 151.5, 52, 'ten');

  /* ---- バラ釘（左上）。2本組は必ず斜め45度以上に打つ＝玉が乗って止まらない ---- */
  D(-130.5, 130, -52); N(-114.6, 124.5);
  N(-146.5, 111.5); D(-127.5, 108, 54);
  N(-160.5, 89.5); N(-142.2, 93.8); N(-122, 92.4);
  D(-150.4, 74.2, -52); N(-135.4, 81.6);
  N(-170.8, 67.4); D(-127.4, 66.4, 88); N(-140.6, 60.4);
  D(-160.6, 54.6, 54); N(-179, 49.4); N(-147, 47.2); N(-133.4, 48.6);

  /* ---- ワープ釘（枠ぎりぎりに打って、玉が挟まらないようにする） ---- */
  N(-115.9, 40.6, 'warp'); N(-116.2, 35, 'warp'); N(-119.2 - opt.warp, 29.6, 'warp'); 

  /* ---- 寄せ釘（左から鎧釘へ流す斜めの列。間が「こぼし」） ---- */
  N(-181.6, 33.6, 'yose'); N(-177, 28.6, 'yose'); N(-172.4, 23.4, 'yose');
  N(-157.6, 24.4, 'yose'); N(-153, 19.4, 'yose');
  N(-141.8, 31);

  /* ---- 鎧釘（2列）と風車 ---- */
  N(-126 + opt.warpCut, 9.6, 'yoroi'); L(-121.9, -1.6, -121, -12.4, 3, 'yoroi');
  N(-147.4, 4.6, 'yoroi'); N(-142.6, -1.2, 'yoroi'); N(-138.6, -7.6, 'yoroi'); N(-137.2, -14.4, 'yoroi');

  /* ---- 道釘 ---- */
  L(-118.4, -49.6, -61.6, -80.8, 12, 'michi');
  L(-48.2 + opt.yori, -88.6 - opt.yori * 0.57, -38.4, -94.2, 3, 'michi');
  N(-31.7, -99.9 + opt.jump, 'jump'); N(-27.7, -102.7 + opt.jump, 'jump');
  /* ---- 命釘・ヘソまわり ---- */
  const h = opt.heso / 2 + NAIL_R;
  N(-h, -102.6, 'heso'); N(h, -102.6, 'heso');
  N(-21.6, -108 + opt.jump, 'koboshi'); N(21.6, -108 + opt.jump, 'koboshi');
  N(27.7, -102.7 + opt.jump, 'jump'); N(31.7, -99.9 + opt.jump, 'jump');
  L(38.4, -94.2, 87, -68.4, 11, 'michi');

  /* ---- 左下（ポケットまわり） ---- */
  N(-164.4, 6.4); N(-182, 6.8); D(-172.4, -9, 52); N(-155.4, -11.2);
  N(-183.2, -26.4); N(-166.4, -29.6); D(-150.8, -30.4, -52);
  N(-173.6, -43.6); D(-157.2, -49.6, 52); N(-139, -52.8);
  N(-183, -58.8); N(-167.6, -63.8); D(-146.4, -69.6, -52); N(-128.4, -66.8);
  N(-179, -78.4); D(-161.2, -80.2, -54); N(-143.2, -86.4); N(-125, -83.2); D(-107.6, -80.4, -52);
  N(-134, -101.6); D(-116.8, -99.6, 52); N(-99.6, -96.6); D(-83, -93.4, -52);
  N(-104.2, -114.6); N(-87.4, -111.8); D(-69.6, -109.6, 54); N(-55, -100.4);
  N(-91.4, -130.6); N(-57.8, -124.6); D(-43.6, -114.8, -54); 
  /* ポケット釘 */
  N(-167.2, -97.8, 'pocket'); N(-153.8, -97.8, 'pocket');
  N(-127.2, -126.2, 'pocket'); N(-113.2, -126.2, 'pocket');
  N(-80.6, -146, 'pocket'); N(-66.6, -146, 'pocket');
  N(-140, -116); D(-97, -147, 54); N(-46, -138.6); N(-29.4, -127); N(-52.4, -161.6); D(-33.4, -152.6, -52); N(-14.6, -166);

  /* ---- 右下（ヘソの右側） ---- */
  D(43.6, -114.8, 54); N(57.8, -124.6); N(55, -100.4); D(69.6, -109.6, -54); N(87.4, -111.8); D(83, -93.4, 52); N(99.6, -96.6);
  N(46, -138.6); N(29.4, -127); N(73.6, -128.4); N(91.4, -130.6); N(52.4, -161.6); D(33.4, -152.6, 52); N(14.6, -166); N(72, -147.8); D(97, -147, -54);
  N(104.2, -114.6); N(118.6, -104.4); N(119, -126);

  /* ---- 右打ちルート ---- */
  N(155.4, 70, 'migi'); N(160, 65, 'migi'); D(186.5, 74.6, -54, 'migi'); N(171.6, 83, 'migi');
  N(163.2 - opt.gate, 55.6, 'migi'); N(180.4 + opt.gate, 55.6, 'migi'); N(195.6, 56.4, 'migi');
  /* スルーゲート（両側の柱） */
  S(164.4, 49, 164.4, 36, { e: 0.3, tag: 'gate' }); S(179.2, 49, 179.2, 36, { e: 0.3, tag: 'gate' });
  N(171.6, 18.6, 'migi'); D(189, 12.6, -52, 'migi'); N(155.4, 6, 'migi'); N(196.4, 31, 'migi');

  /* 電チュー：斜めの床。中央が引っ込むと玉が落ちる */
  S(207, -6, 196, -12.6, { e: 0.2, mu: 0.05, tag: 'den' });
  const denDoor = S(196, -12.6, 169, -26, { e: 0.2, mu: 0.05, tag: 'denDoor' });
  S(169, -26, 162, -29.6, { e: 0.2, mu: 0.05, tag: 'den' });
  S(196, -12.6, 196, -30, { e: 0.2, tag: 'den' }); S(169, -26, 169, -40, { e: 0.2, tag: 'den' }); S(196, -30, 169, -40, { e: 0.1, tag: 'den' });
  

  /* アタッカー：右下がりの床がスライドして開く */
  S(137, -58, 143, -61, { e: 0.2, mu: 0.05, tag: 'att' });
  const attDoor = S(143, -61, 189, -82, { e: 0.2, mu: 0.05, tag: 'attDoor' });
  S(143, -61, 143, -92, { e: 0.2, tag: 'att' }); S(189, -82, 189, -94, { e: 0.2, tag: 'att' }); S(143, -92, 189, -94, { e: 0.1, tag: 'att' });
  S(137, -58, 137, -96, { e: 0.3, tag: 'att' }); S(137, -96, 143, -92, { e: 0.3, tag: 'att' });
  N(170.6, -57.4, 'migi');
  N(149.9, -111.8, 'pocketR'); N(164.9, -111.8, 'pocketR'); N(177.6, -108, 'pocketR'); N(134, -118); N(138, -140);

  /* ---- 風車 ---- */
  const wheels = [
    { x: -129.4, y: -31.4, r: 11.8, blades: 4, a: 0.3, w: 0, I: 3.4e-4 },
    { x: -178.5, y: -118, r: 9.5, blades: 4, a: 0.8, w: 0, I: 1.6e-4 }
  ];
  wheels.pop();

  /* ---- 入賞口（中心x, 上端y, 幅） ---- */
  const pocket = (id, x, y, w, d) => { pockets.push({ id, x, y, w, d: d || 13 });
    S(x - w / 2, y, x - w / 2, y - 14, { e: 0.3, tag: 'cup' }); S(x + w / 2, y, x + w / 2, y - 14, { e: 0.3, tag: 'cup' }); S(x - w / 2, y - 14, x + w / 2, y - 14, { e: 0.1, tag: 'cup' }); };
  pocket('heso', 0, -108.5, 16.4);
  pocket('ip1', -160.5, -103, 15.4);
  pocket('ip2', -120.2, -131.5, 15.4);
  pocket('ip3', -73.6, -151, 15.4);
  pocket('ip4', 157.4, -117, 15.4);
  sensors.push({ id: 'den', x1: 170, x2: 195, y1: -42, y2: -25, door: 'den' });
  sensors.push({ id: 'att', x1: 144, x2: 188, y1: -95, y2: -76, door: 'att' });
  sensors.push({ id: 'warp', x1: -114.6, x2: -106, y1: 3, y2: 27 });

  /* ---- ステージ（奥の透明な台。別の層で動く） ---- */
  const st = { e: 0.16, mu: 0.06, layer: LAYER_STAGE, tag: 'stage' };
  const stagePts = [];
  for (let x = -98; x <= 78; x += 2.8) stagePts.push([x, stageY(x)]);
  poly(stagePts, st);
  S(-98, stageY(-98), -98, 10, st); { const e = stagePts[stagePts.length - 1]; S(e[0], e[1], e[0] + 1, 12, st); }

  return { nails, segs, wheels, pockets, sensors, flap, doors: { den: denDoor, att: attDoor }, outer, inner, rightWall, stagePts, opt };
}

/* ------------------------------------------------------------ */
class BallWorld {
  constructor(opt, rnd) {
    this.rnd = rnd || Math.random;
    this.balls = [];
    this.events = [];          // 音・演出用に外へ渡す出来事
    this.time = 0;
    this.acc = 0;
    this.nextId = 1;
    this.setBoard(opt);
  }
  setBoard(opt) {
    this.board = buildBoard(opt);
    this.doorOpen = { den: false, att: false };
    this.buildGrid();
  }
  buildGrid() {
    const C = this.cell = 11, X0 = this.x0 = -224, Y0 = this.y0 = -246;
    const W = this.gw = Math.ceil(448 / C), H = this.gh = Math.ceil(480 / C);
    const cells = Array.from({ length: W * H }, () => ({ n: [], s: [] }));
    const pad = BALL_R + 3.2;
    const { nails, segs } = this.board;
    nails.forEach((n, i) => {
      const a = Math.floor((n.x - pad - X0) / C), b = Math.floor((n.x + pad - X0) / C), c = Math.floor((n.y - pad - Y0) / C), d = Math.floor((n.y + pad - Y0) / C);
      for (let gy = c; gy <= d; gy++) for (let gx = a; gx <= b; gx++) if (gx >= 0 && gy >= 0 && gx < W && gy < H) cells[gy * W + gx].n.push(i);
    });
    segs.forEach((s) => {
      const a = Math.floor((Math.min(s.x1, s.x2) - pad - X0) / C), b = Math.floor((Math.max(s.x1, s.x2) + pad - X0) / C);
      const c = Math.floor((Math.min(s.y1, s.y2) - pad - Y0) / C), d = Math.floor((Math.max(s.y1, s.y2) + pad - Y0) / C);
      for (let gy = c; gy <= d; gy++) for (let gx = a; gx <= b; gx++) {
        if (gx < 0 || gy < 0 || gx >= W || gy >= H) continue;
        const cx = X0 + (gx + 0.5) * C, cy = Y0 + (gy + 0.5) * C;
        const dx = s.x2 - s.x1, dy = s.y2 - s.y1, L2 = dx * dx + dy * dy || 1;
        let t = ((cx - s.x1) * dx + (cy - s.y1) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        if (Math.hypot(cx - s.x1 - dx * t, cy - s.y1 - dy * t) < C * 0.71 + pad) cells[gy * W + gx].s.push(s);
      }
    });
    this.cells = cells;
  }
  setDoor(name, open) {
    if (this.doorOpen[name] === open) return;
    this.doorOpen[name] = open;
    this.board.doors[name].on = !open;
  }
  /* 発射。power 0〜100 */
  shoot(power) {
    const p = boundaryPoint(238, BALL_R + 0.05), q = boundaryPoint(237, BALL_R + 0.05);
    let tx = q[0] - p[0], ty = q[1] - p[1]; const l = Math.hypot(tx, ty); tx /= l; ty /= l;
    const g = (this.rnd() + this.rnd() + this.rnd() + this.rnd() - 2) * 0.86;           // 飛びムラ
    const v = (2300 + 16 * power) * (1 + g * 0.0062);
    const b = { id: this.nextId++, x: p[0], y: p[1], vx: tx * v, vy: ty * v, w: 0, layer: LAYER_FIELD, exited: false, state: 'play', age: 0, z: 0, rot: 0, stuck: 0, gate: false, px: p[0], py: p[1] };
    this.balls.push(b);
    return b;
  }
  /* 1接点の応答。戻り値は衝突の強さ(mm/s) */
  hit(b, nx, ny, e, mu, sx, sy) {
    const rvx = b.vx - sx, rvy = b.vy - sy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return 0;
    const imp = -vn;
    const re = imp < 26 ? 0 : e * (1 - 0.10 * Math.min(1, imp / 2200));
    const jn = imp * (1 + re);
    b.vx += nx * jn; b.vy += ny * jn;
    const tx = -ny, ty = nx;
    const vt = (rvx * tx + rvy * ty) - b.w * BALL_R;
    let jt = -vt * (2 / 7); const mx = mu * jn;
    if (jt > mx) jt = mx; else if (jt < -mx) jt = -mx;
    b.vx += tx * jt; b.vy += ty * jt;
    b.w -= jt * 2.5 / BALL_R;
    return imp;
  }
  step() {
    const dt = PHYS_DT, bd = this.board, balls = this.balls, C = this.cell, W = this.gw, H = this.gh, ev = this.events, rnd = this.rnd;
    this.time += dt;
    for (let i = 0; i < bd.wheels.length; i++) { const w = bd.wheels[i]; w.a += w.w * dt; w.w *= 1 - 0.55 * dt; if (Math.abs(w.w) < 0.4) w.w *= 0.995; }
    for (let k = balls.length - 1; k >= 0; k--) {
      const b = balls[k];
      b.age += dt;
      if (b.state === 'warp') { this.stepWarp(b, dt); continue; }
      if (b.state === 'sink') { b.sink += dt; b.vy -= GRAV * 0.55 * dt; b.y += b.vy * dt; b.x += b.vx * dt; b.vx *= 0.99; b.z -= 60 * dt; if (b.sink > 0.13) balls.splice(k, 1); continue; }
      b.vy -= GRAV * dt;
      const sp = Math.hypot(b.vx, b.vy);
      const drag = 1 - (0.16 + (sp > 1 ? 26 / sp : 0)) * dt;                             // 盤面とガラスに触れる分のわずかな抵抗
      b.vx *= drag; b.vy *= drag;
      b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.w * dt;
      /* 静的な当たり */
      const gx = Math.floor((b.x - this.x0) / C), gy = Math.floor((b.y - this.y0) / C);
      if (gx < 0 || gy < 0 || gx >= W || gy >= H) { balls.splice(k, 1); ev.push({ t: 'lost' }); continue; }
      const cell = this.cells[gy * W + gx];
      if (b.layer === LAYER_FIELD) {
        const nl = cell.n, R = BALL_R + NAIL_R;
        for (let i = 0; i < nl.length; i++) {
          const n = bd.nails[nl[i]], dx = b.x - n.x, dy = b.y - n.y, d2 = dx * dx + dy * dy;
          if (d2 < R * R) {
            const d = Math.sqrt(d2) || 0.001; let nx = dx / d, ny = dy / d;
            const pen = R - d; b.x += nx * pen; b.y += ny * pen;
            /* 釘のしなり・微妙な傾きぶんの、ごく小さな向きのばらつき */
            const jit = (rnd() - 0.5) * 0.05, cx = nx - ny * jit, cy = ny + nx * jit, cl = Math.hypot(cx, cy);
            const imp = this.hit(b, cx / cl, cy / cl, 0.68, 0.16, 0, 0);
            if (imp > 40) { n.vib = Math.min(1, n.vib + imp / 1100); n.vx = -nx; n.vy = -ny; ev.push({ t: 'nail', i: nl[i], v: imp, x: b.x, y: b.y }); }
          }
        }
      }
      const sl = cell.s;
      for (let i = 0; i < sl.length; i++) {
        const s = sl[i];
        if (!s.on || s.layer !== b.layer || (s.exitedOnly && !b.exited)) continue;
        const ex = s.x2 - s.x1, ey = s.y2 - s.y1, L2 = ex * ex + ey * ey || 1;
        let t = ((b.x - s.x1) * ex + (b.y - s.y1) * ey) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = b.x - s.x1 - ex * t, dy = b.y - s.y1 - ey * t, d2 = dx * dx + dy * dy;
        if (d2 < BALL_R * BALL_R) {
          const d = Math.sqrt(d2) || 0.001, nx = dx / d, ny = dy / d, pen = BALL_R - d;
          b.x += nx * pen; b.y += ny * pen;
          const imp = this.hit(b, nx, ny, s.e, s.mu, 0, 0);
          if (imp > 60) ev.push({ t: s.tag === 'gomu' ? 'gomu' : s.tag === 'stage' ? 'stage' : 'wall', v: imp, x: b.x, y: b.y });
        }
      }
      /* 風車 */
      if (b.layer === LAYER_FIELD) for (let i = 0; i < bd.wheels.length; i++) {
        const w = bd.wheels[i], dx = b.x - w.x, dy = b.y - w.y;
        if (dx * dx + dy * dy > (w.r + BALL_R + 2) * (w.r + BALL_R + 2)) continue;
        const dh = Math.hypot(dx, dy) || 0.001, hub = 3.2;
        if (dh < BALL_R + hub) { const nx = dx / dh, ny = dy / dh; b.x = w.x + nx * (BALL_R + hub); b.y = w.y + ny * (BALL_R + hub); this.hit(b, nx, ny, 0.4, 0.1, 0, 0); }
        for (let j = 0; j < w.blades; j++) {
          const a = w.a + j * Math.PI * 2 / w.blades, ex = Math.cos(a), ey = Math.sin(a);
          let t = (b.x - w.x) * ex + (b.y - w.y) * ey; t = t < 2 ? 2 : t > w.r ? w.r : t;
          const qx = w.x + ex * t, qy = w.y + ey * t, ddx = b.x - qx, ddy = b.y - qy, d = Math.hypot(ddx, ddy) || 0.001, rr = BALL_R + 0.8;
          if (d < rr) {
            const nx = ddx / d, ny = ddy / d; b.x += nx * (rr - d); b.y += ny * (rr - d);
            const sx = -w.w * (qy - w.y), sy = w.w * (qx - w.x);
            const vn = (b.vx - sx) * nx + (b.vy - sy) * ny;
            if (vn < 0) {
              const rxn = (qx - w.x) * ny - (qy - w.y) * nx;                              // うでの長さ
              const m = 5.5e-3, inv = 1 / m + rxn * rxn * 1e-6 / (w.I * 1e-3) * 1;
              const J = -vn * (1 + 0.32) / inv;
              b.vx += nx * J / m; b.vy += ny * J / m;
              w.w -= rxn * J * 1e-6 / (w.I * 1e-3);
              if (w.w > 60) w.w = 60; else if (w.w < -60) w.w = -60;
              if (vn < -80) ev.push({ t: 'wheel', v: -vn, x: b.x, y: b.y });
            }
          }
        }
      }
      this.sense(b, k);
    }
    /* 玉どうし */
    const n = balls.length;
    for (let i = 0; i < n; i++) {
      const a = balls[i]; if (a.state !== 'play') continue;
      for (let j = i + 1; j < n; j++) {
        const c = balls[j]; if (c.state !== 'play' || c.layer !== a.layer) continue;
        const dx = c.x - a.x; if (dx > 11 || dx < -11) continue;
        const dy = c.y - a.y; if (dy > 11 || dy < -11) continue;
        const d2 = dx * dx + dy * dy; if (d2 >= 121 || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = (11 - d) / 2;
        a.x -= nx * pen; a.y -= ny * pen; c.x += nx * pen; c.y += ny * pen;
        const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (vn < 0) {
          const J = -vn * (1 + (vn < -30 ? 0.82 : 0)) / 2;
          a.vx -= nx * J; a.vy -= ny * J; c.vx += nx * J; c.vy += ny * J;
          if (vn < -90) ev.push({ t: 'ball', v: -vn, x: a.x, y: a.y });
        }
      }
    }
  }
  /* 入賞口・ゲート・アウトの判定 */
  sense(b, k) {
    const bd = this.board, ev = this.events;
    if (!b.exited) {
      const r = Math.hypot(b.x, b.y);
      if (b.y > 0 && Math.atan2(b.y, b.x) * 57.29578 < 144.6) { b.exited = true; }
      else if (b.age > 0.08 && b.vy < 0 && b.y < -196) { ev.push({ t: 'foul' }); this.balls.splice(k, 1); return; }
      else if (b.age > 3) { ev.push({ t: 'foul' }); this.balls.splice(k, 1); return; }
      if (r < 0) return;
      if (!b.exited) return;
    }
    if (b.layer === LAYER_STAGE) {
      b.vx *= 1 - 0.22 * PHYS_DT;
      b.slow = Math.abs(b.vx) < 62 && Math.abs(b.x) < 46 ? (b.slow || 0) + PHYS_DT : 0;
      if (b.slow > 0.16 || b.age - b.stageT > 7) {                                        // 勢いが死んだら手前へ落ちる
        b.layer = LAYER_DROP; b.fromStage = true; b.vx *= 0.35; ev.push({ t: 'stageOut', x: b.x });
      }
      return;
    }
    if (b.layer === LAYER_DROP) {
      b.z = Math.max(0, b.z - 150 * PHYS_DT);
      if (b.y < -88) { b.layer = LAYER_FIELD; b.z = 0; }
      return;
    }
    /* スルーゲート */
    if (!b.gate && b.x > 165 && b.x < 179 && b.y < 43 && b.y > 34) { b.gate = true; ev.push({ t: 'gate' }); }
    const pk = bd.pockets;
    for (let i = 0; i < pk.length; i++) {
      const p = pk[i];
      if (b.y < p.y - 1.5 && b.y > p.y - 13 && Math.abs(b.x - p.x) < p.w / 2 - 1.5) { this.sink(b, p.id); return; }
    }
    const ss = bd.sensors;
    for (let i = 0; i < ss.length; i++) {
      const s = ss[i];
      if (b.x > s.x1 && b.x < s.x2 && b.y > s.y1 && b.y < s.y2) {
        if (s.id === 'warp') { b.state = 'warp'; b.wt = 0; b.wd = 0.34 + this.rnd() * 0.1; b.wx = b.x; b.wy = b.y; ev.push({ t: 'warp' }); return; }
        if (s.id === 'den' && b.y < -31) { this.sink(b, 'den'); return; }
        if (s.id === 'att' && b.y < -84) { this.sink(b, 'att'); return; }
      }
    }
    if (b.y < -212.5 && Math.abs(b.x) < 40) { this.sink(b, 'out'); return; }
    /* 引っかかり防止：長く止まった玉は軽くつつく（実機でいう台を軽く叩いてもらう動き） */
    const dx = b.x - b.px, dy = b.y - b.py;
    if (dx * dx + dy * dy < 4) { b.stuck += PHYS_DT; if (b.stuck > 1.2) { b.vx += (this.rnd() - 0.5) * 260; b.vy += 120 + this.rnd() * 160; b.stuck = 0.8; b.nudge = (b.nudge || 0) + 1; if (b.nudge > 8) { ev.push({ t: 'in', id: 'out' }); this.balls.splice(k, 1); } } }
    else { b.px = b.x; b.py = b.y; b.stuck = 0; }
  }
  sink(b, id) {
    b.state = 'sink'; b.sink = 0; b.vx *= 0.3; b.vy = Math.max(b.vy, -500) * 0.5;
    this.events.push({ t: 'in', id, x: b.x, y: b.y, stage: !!b.fromStage });
  }
  /* ワープ：枠の中の筒を通ってステージへ */
  stepWarp(b, dt) {
    b.wt += dt;
    const t = Math.min(1, b.wt / b.wd), P = [[b.wx, b.wy], [-106, 8], [-103, 0], [-99, -8], [-91, -24]];
    const u = (t * t * 0.55 + t * 0.45) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(u)), f = u - i;
    b.x = P[i][0] + (P[i + 1][0] - P[i][0]) * f; b.y = P[i][1] + (P[i + 1][1] - P[i][1]) * f; b.z = t < 0.78 ? -15 * Math.min(1, t * 4) : lerp(-15, STAGE_Z, (t - 0.78) / 0.22);
    if (t >= 1) { b.state = 'play'; b.layer = LAYER_STAGE; b.z = STAGE_Z; b.stageT = b.age; b.vx = 160 + this.rnd() * 320; b.vy = -120; b.w = 0; }
  }
  update(dt) {
    this.acc += dt;
    let n = 0;
    while (this.acc >= PHYS_DT && n < 400) { this.step(); this.acc -= PHYS_DT; n++; }
    if (n >= 400) this.acc = 0;
    const nl = this.board.nails;
    for (let i = 0; i < nl.length; i++) if (nl[i].vib > 0) { nl[i].vib -= dt * 7 * (0.25 + nl[i].vib); if (nl[i].vib < 0.004) nl[i].vib = 0; }
  }
}

/* ============================================================
 * 03. 台の頭脳（抽選・保留・電チュー・アタッカー・ST）
 *   見た目や音には一切さわらず、起きたことを on(name, data) で外へ知らせる
 * ============================================================ */

/* 当たったとき／外れたときに、どの演出を選ぶか。信頼度はここから逆算される */
const HIT_PATTERN = [['nreach', 3], ['sp1', 14], ['sp2', 38], ['sp3', 39], ['full', 3.5], ['freeze', 2.5]];
const RELIABILITY = { sp1: 0.04, sp2: 0.28, sp3: 0.65 };
const LOSE_NREACH = 1 / 13;
const HOLD_COLORS = ['white', 'blue', 'green', 'purple', 'red', 'gold', 'rainbow'];
/* 最終的な保留の色。 [白, 青, 緑, 紫, 赤, 金, 虹] */
const HOLD_TBL = {
  lose: { none: [96, 3.2, 0.8, 0, 0, 0, 0], nreach: [66, 25, 8.4, 0.6, 0, 0, 0], sp1: [34, 32, 25, 8.6, 0.4, 0, 0], sp2: [14, 20, 33, 28, 5, 0, 0], sp3: [4, 10, 24, 42, 19.4, 0.6, 0] },
  hit: { nreach: [20, 10, 20, 20, 15, 5, 10], sp1: [10, 14, 24, 25, 20, 6, 1], sp2: [5, 8, 16, 26, 31, 11, 3], sp3: [2, 4, 10, 22, 38, 17, 7], full: [40, 0, 0, 0, 0, 25, 35], freeze: [70, 0, 0, 0, 0, 0, 30] }
};
/* 途中で出る予告が出る割合  [外れ, 当たり] */
const FLAG_TBL = {
  koi: { nreach: [0.01, 0.3], sp1: [0.05, 0.25], sp2: [0.10, 0.34], sp3: [0.22, 0.46] },        // 鯉の群れ
  drop: { nreach: [0, 0.2], sp1: [0.004, 0.18], sp2: [0.05, 0.42], sp3: [0.24, 0.72] },         // 龍頭役物の落下
  reba: { nreach: [0, 0.3], sp1: [0, 0.12], sp2: [0.004, 0.24], sp3: [0.05, 0.42] },            // ハンドル振動
  zone: { nreach: [0.02, 0.1], sp1: [0.08, 0.2], sp2: [0.20, 0.40], sp3: [0.34, 0.55] },        // 雷鳴ゾーン
  sen: { nreach: [0, 0.2], sp1: [0, 0.16], sp2: [0.03, 0.26], sp3: [0.10, 0.34] }               // 先雷（入賞時の告知）
};
const GIJI_TBL = { lose: { none: [97, 3, 0, 0], nreach: [82, 17, 1, 0], sp1: [46, 44, 10, 0], sp2: [16, 50, 32, 2], sp3: [6, 28, 58, 8] },
  hit: { nreach: [50, 20, 20, 10], sp1: [20, 46, 30, 4], sp2: [8, 36, 46, 10], sp3: [3, 17, 58, 22], full: [100, 0, 0, 0], freeze: [100, 0, 0, 0] } };
/* カットインの色 [青, 緑, 赤, 金, 虹] */
const CUTIN_TBL = { lose: { sp1: [58, 36, 6, 0, 0], sp2: [36, 44, 20, 0, 0], sp3: [10, 38, 51, 1, 0] }, hit: { sp1: [12, 24, 46, 14, 4], sp2: [6, 18, 52, 19, 5], sp3: [2, 10, 54, 26, 8] } };
const CUTIN_COLORS = ['blue', 'green', 'red', 'gold', 'rainbow'];

class Machine {
  constructor(spec) {
    this.spec = spec;
    this.listeners = [];
    this.senbare = true;
    this.resetState();
  }
  resetState() {
    this.state = 'normal';                 // normal / bonus / rush / lt
    this.holds = [];                       // ヘソの保留
    this.eholds = [];                      // 電チューの保留
    this.spin = null;
    this.stLeft = 0; this.stTotal = 0;
    this.chain = 0; this.pay = 0;
    this.sinceHit = 0;
    this.gateHold = 0; this.denT = -1; this.denWait = 0; this.denCount = 0;
    this.round = 0; this.rounds = 0; this.count = 0; this.attT = 0; this.attPhase = 'off'; this.after = null; this.roundIn = 0;
    this.gap = 0.4;
    this.canStart = true;
  }
  on(f) { this.listeners.push(f); }
  emit(n, d) { for (const f of this.listeners) f(n, d); }
  get rushLike() { return this.state === 'rush' || this.state === 'lt'; }
  st() { return this.state === 'lt' ? this.spec.lt : this.spec.rush; }

  /* ---------- 通常時の抽選（入賞した瞬間に決まる） ---------- */
  drawNormal() {
    const pH = 1 / this.spec.pN, s = { src: 1, hit: rnd() < pH, flags: {} };
    if (s.hit) {
      s.pattern = pickW(HIT_PATTERN);
      s.rush = rnd() < this.spec.rushRate;
      if (s.pattern === 'full' || s.pattern === 'freeze') s.rush = this.spec.rushRate > 0;
      s.rounds = this.spec.first;
      /* 奇数図柄＝RUSH確定。偶数図柄からの昇格もある */
      s.promote = s.rush && s.pattern !== 'full' && s.pattern !== 'freeze' && rnd() < 0.34;
      const odd = s.pattern === 'freeze' || s.pattern === 'full' ? [7] : [1, 3, 5, 7, 7, 9];
      const n = s.rush && !s.promote ? pick(odd) : pick([2, 4, 6, 8]);
      s.sym = [n, n, n];
    } else {
      const r = rnd(), H = {}; let acc = 0; s.pattern = 'none';
      for (const e of HIT_PATTERN) H[e[0]] = e[1] / 100;
      for (const k of ['sp3', 'sp2', 'sp1']) { acc += Math.min(0.2, pH * H[k] * (1 - RELIABILITY[k]) / RELIABILITY[k]); if (r < acc) { s.pattern = k; break; } }
      if (s.pattern === 'none' && rnd() < LOSE_NREACH) s.pattern = 'nreach';
      s.sym = this.loseSymbols(s.pattern !== 'none');
    }
    this.decorate(s);
    return s;
  }
  loseSymbols(reach) {
    if (reach) { const n = pickW([[1, 1], [2, 1.4], [3, 1], [4, 1.4], [5, 1], [6, 1.4], [7, 0.8], [8, 1.4], [9, 1]]); const d = rnd() < 0.5 ? 1 : -1; let c = n + d; if (c < 1) c = 9; if (c > 9) c = 1; return [n, c, n]; }
    const a = 1 + rndInt(9); let c = 1 + rndInt(9); while (c === a) c = 1 + rndInt(9); return [a, 1 + rndInt(9), c];
  }
  /* 予告の飾りつけ */
  decorate(s) {
    const k = s.hit ? 'hit' : 'lose', i = s.hit ? 1 : 0, p = s.pattern;
    const row = HOLD_TBL[k][p] || HOLD_TBL[k].none; s.color = HOLD_COLORS[pickW(row.map((w, j) => [j, w]))];
    s.giji = pickW((GIJI_TBL[k][p] || GIJI_TBL[k].none).map((w, j) => [j, w]));
    for (const f in FLAG_TBL) { const t = FLAG_TBL[f][p]; s.flags[f] = t ? rnd() < t[i] : false; }
    if (!this.senbare) s.flags.sen = false;
    const ct = CUTIN_TBL[k][p]; s.cutin = ct ? CUTIN_COLORS[pickW(ct.map((w, j) => [j, w]))] : null;
    if (s.color === 'red' && !s.hit && p === 'sp1') s.cutin = 'red';
  }
  /* ---------- RUSH中の抽選 ---------- */
  drawRush() {
    const st = this.st(), lt = this.state === 'lt', pH = 1 / st.p, s = { src: 2, hit: rnd() < pH, flags: {}, lt };
    if (s.hit) {
      s.rush = true;
      s.toLT = !lt && rnd() < this.spec.ltRate;
      s.rounds = s.toLT ? Math.max(...this.spec.rush.tbl.map(e => e[0])) : pickW(st.tbl);
      s.pattern = pickW(s.toLT ? [['r_direct', 40], ['r_sp', 60]] : [['r_direct', 26], ['r_reach', 18], ['r_sp', 56]]);
      const n = s.toLT ? 7 : pick(lt ? [7, 7, 3, 5, 9, 1] : [1, 2, 3, 4, 5, 6, 8, 9]);
      s.sym = [n, n, n]; s.keep = lt || s.toLT ? 'lt' : 'rush';
    } else {
      const r = rnd(); s.pattern = r < pH * 0.56 * 1.25 ? 'r_sp' : r < 0.045 + pH * 0.7 ? 'r_reach' : 'r_none';
      s.sym = this.loseSymbols(s.pattern !== 'r_none');
    }
    s.color = s.hit ? pickW([['white', 30], ['red', 26], ['gold', 22], ['rainbow', 22]]) : pickW(s.pattern === 'r_sp' ? [['white', 60], ['green', 26], ['red', 14]] : [['white', 96], ['green', 4]]);
    s.flags.reba = s.hit && rnd() < 0.3; s.flags.sen = this.senbare && s.hit && rnd() < 0.3;
    s.cutin = s.pattern === 'r_sp' ? (s.hit ? pickW([['red', 50], ['gold', 34], ['rainbow', 16]]) : pickW([['blue', 40], ['green', 34], ['red', 26]])) : null;
    return s;
  }

  /* ---------- 玉が入ったとき ---------- */
  ballIn(id) {
    if (id === 'heso') {
      this.pays(PRIZE.heso, 'heso');
      if (this.holds.length < 4) { const s = this.drawNormal(); this.holds.push(s); this.emit('hold', { src: 1, spin: s, n: this.holds.length }); }
      else this.emit('holdFull', {});
    } else if (id === 'den') {
      this.pays(PRIZE.den, 'den'); this.denCount++;
      if (this.denCount >= 8 && this.denT > 0.12) this.denT = 0.12;
      if (this.eholds.length < 4) { const s = { src: 2 }; this.eholds.push(s); this.emit('hold', { src: 2, spin: s, n: this.eholds.length }); }
    } else if (id === 'att') {
      if (this.attPhase === 'open' || this.attPhase === 'close') { this.count++; this.pay += PRIZE.att; this.pays(PRIZE.att, 'att'); this.emit('count', { n: this.count }); if (this.count >= ATT_COUNT && this.attPhase === 'open') this.closeRound(); }
      else this.pays(PRIZE.att, 'att');
    } else if (id !== 'out') this.pays(PRIZE.ip, 'ip', id);
  }
  pays(n, kind, id) { this.emit('pay', { n, kind, id }); }
  gate() {
    this.emit('gate', {});
    if (this.gateHold < 4) this.gateHold++;
  }

  /* ---------- 時間を進める ---------- */
  tick(dt) {
    /* 電チュー。RUSH中だけ、ゲート通過ごとに開く */
    if (this.denT > 0) { this.denT -= dt; if (this.denT <= 0) { this.denT = -1; this.denWait = 0.12; this.emit('door', { id: 'den', open: false }); } }
    else if (this.denWait > 0) this.denWait -= dt;
    else if (this.gateHold > 0) {
      this.gateHold--;
      if (this.rushLike) { this.denT = 2.7; this.denCount = 0; this.emit('door', { id: 'den', open: true }); }
    }
    if (this.state === 'bonus') { this.tickBonus(dt); return; }
    if (!this.spin && this.canStart) {
      if (this.gap > 0) this.gap -= dt;
      else this.tryStart();
    }
  }
  tryStart() {
    let s = null;
    if (this.eholds.length) { this.eholds.shift(); s = this.rushLike ? this.drawRush() : Object.assign(this.drawNormal(), { src: 2, quick: true }); }
    else if (this.holds.length) s = this.holds.shift();
    if (!s) return;
    if (this.rushLike && s.src === 1) { /* 右打ち中に残っていたヘソ保留は通常の確率のまま消化 */ s.quick = true; }
    if (this.rushLike) { this.stLeft--; s.last = this.stLeft <= 0; s.left = this.stLeft; }
    s.wait = this.holds.length + this.eholds.length;
    this.spin = s; this.sinceHit++;
    this.emit('spinStart', s);
  }
  /* 演出側が「図柄が止まった」ときに呼ぶ */
  endSpin() {
    const s = this.spin; if (!s) return;
    this.spin = null; this.gap = this.rushLike ? 0.18 : 0.45;
    this.emit('spinEnd', s);
    if (s.hit) { this.startBonus(s); return; }
    if (this.rushLike && this.stLeft <= 0) {
      const r = { chain: this.chain, pay: this.pay, lt: this.state === 'lt' };
      this.state = 'normal'; this.eholds.length = 0; this.gateHold = 0;
      if (this.denT > 0) { this.denT = -1; this.emit('door', { id: 'den', open: false }); }
      this.canStart = false;
      this.emit('rushEnd', r);
      this.chain = 0; this.pay = 0;
    }
  }
  startBonus(s) {
    if (this.denT > 0) { this.denT = -1; this.emit('door', { id: 'den', open: false }); }
    const from = this.state;
    if (from === 'normal') { this.chain = 0; this.pay = 0; }
    this.chain++;
    this.state = 'bonus'; this.rounds = s.rounds; this.round = 0; this.after = s; this.attPhase = 'wait'; this.attT = 1e9; this.gateHold = 0;
    this.emit('bonusStart', { spin: s, from, chain: this.chain, since: this.sinceHit });
    this.sinceHit = 0;
  }
  /* 演出側のファンファーレが終わったら呼ぶ */
  openAttacker() { this.attPhase = 'gap'; this.attT = 0.3; }
  tickBonus(dt) {
    this.attT -= dt;
    if (this.attPhase === 'gap' && this.attT <= 0) {
      this.round++; this.count = 0; this.attPhase = 'open'; this.attT = 28;
      this.emit('door', { id: 'att', open: true }); this.emit('round', { n: this.round, of: this.rounds });
    } else if (this.attPhase === 'open' && this.attT <= 0) this.closeRound();
    else if (this.attPhase === 'close' && this.attT <= 0) {
      if (this.round < this.rounds) { this.attPhase = 'gap'; this.attT = 0.55; }
      else { this.attPhase = 'off'; this.attT = 1e9; this.emit('bonusEnd', { spin: this.after, pay: this.pay, chain: this.chain }); }
    }
  }
  closeRound() { this.attPhase = 'close'; this.attT = 0.7; this.emit('door', { id: 'att', open: false }); this.emit('roundEnd', { n: this.round, of: this.rounds }); }
  /* エンディングの演出が終わったら呼ぶ */
  leaveBonus() {
    const s = this.after; this.after = null; this.attPhase = 'off'; this.gap = 0.6;
    if (s.rush) {
      this.state = s.toLT || s.keep === 'lt' ? 'lt' : 'rush';
      this.stLeft = this.stTotal = this.st().n; this.eholds.length = 0;
      this.emit('rushStart', { lt: this.state === 'lt', first: this.chain === 1, up: !!s.toLT });
    } else { const r = { chain: this.chain, pay: this.pay }; this.state = 'normal'; this.emit('toNormal', r); this.chain = 0; this.pay = 0; }
  }
}

/* 演出の信頼度を、実際の振り分けから計算する（設定画面の表に使う） */
function calcReliability(spec) {
  const pH = 1 / spec.pN, H = {}, hits = {}, lose = {}; const tot = HIT_PATTERN.reduce((a, e) => a + e[1], 0);
  for (const [k, w] of HIT_PATTERN) { H[k] = w / tot; hits[k] = pH * w / tot; }
  let rest = 1 - pH; for (const k of ['sp3', 'sp2', 'sp1']) { lose[k] = (1 - pH) * Math.min(0.2, pH * H[k] * (1 - RELIABILITY[k]) / RELIABILITY[k]); rest -= lose[k]; }
  lose.nreach = rest * LOSE_NREACH; lose.none = rest - lose.nreach;
  const out = { pattern: {}, color: {}, flag: {}, cutin: {}, giji: {} };
  for (const k of ['nreach', 'sp1', 'sp2', 'sp3']) out.pattern[k] = hits[k] / (hits[k] + lose[k]);
  const norm = (row, i) => row[i] / row.reduce((a, b) => a + b, 0);
  const rate = (th, tl, i) => { let a = 0, b = 0; for (const k in hits) if (th[k]) a += hits[k] * norm(th[k], i); for (const k in lose) if (tl[k]) b += lose[k] * norm(tl[k], i); return a / (a + b || 1); };
  HOLD_COLORS.forEach((c, i) => out.color[c] = rate(HOLD_TBL.hit, HOLD_TBL.lose, i));
  CUTIN_COLORS.forEach((c, i) => out.cutin[c] = rate(CUTIN_TBL.hit, CUTIN_TBL.lose, i));
  [0, 1, 2, 3].forEach(i => out.giji[i] = rate(GIJI_TBL.hit, GIJI_TBL.lose, i));
  for (const f in FLAG_TBL) { let a = 0, b = 0; for (const k in FLAG_TBL[f]) { a += (hits[k] || 0) * FLAG_TBL[f][k][1]; b += (lose[k] || 0) * FLAG_TBL[f][k][0]; } out.flag[f] = a / (a + b || 1); }
  return out;
}

/* ============================================================
 * 04. 立体文字の輪郭データ（Reggae One / SIL OFL 1.1 の字形から作成）
 * ============================================================ */
const GLYPHS = {
 "0": "M-0.1 -41.1L-0.1 -41.1Q-5.6 -41.1 -11 -38.4Q-16.4 -35.7 -20.8 -30.5Q-25.2 -25.3 -27.8 -17.6Q-30.4 -9.9 -30.4 0L-30.4 0Q-30.4 8.9 -27.8 16.4Q-25.2 23.9 -20.8 29.4Q-16.4 34.9 -11 38Q-5.6 41.1 -0.1 41.1L-0.1 41.1Q5.5 41.1 10.9 38.1Q16.4 35.1 20.7 29.6Q25 24 27.7 16.5Q30.4 9 30.4 0L30.4 0Q30.4 -9.4 27.7 -17Q25 -24.6 20.7 -30Q16.4 -35.4 10.9 -38.2Q5.5 -41.1 -0.1 -41.1M-0.1 -33.9L-0.1 -33.9Q2.9 -33.9 5.5 -31Q8 -28.2 10 -23.3Q11.9 -18.5 13 -12.4Q14 -6.4 14 0L14 0Q14 5.9 13 11.9Q11.9 17.9 10 22.8Q8.1 27.6 5.6 30.6Q3 33.6 -0.1 33.6L-0.1 33.6Q-3.2 33.6 -5.7 30.7Q-8.3 27.7 -10.2 22.9Q-12.1 17.9 -13.1 12Q-14.2 6 -14.2 0L-14.2 0Q-14.2 -6.4 -13.1 -12.4Q-12.1 -18.5 -10.2 -23.3Q-8.3 -28.2 -5.7 -31Q-3.1 -33.9 -0.1 -33.9",
 "1": "M16 -40.2L4 -40.2L2.2 22.6L-18.8 26.2L-18.8 27.2L18.8 40.2L16 -40.2",
 "2": "M29.1 -40.1L-29.2 -40.1Q-29.2 -40.1 -26.9 -37.6Q-24.7 -35.1 -21 -30.8Q-17.4 -26.6 -12.9 -21.3Q-8.5 -16.1 -4.1 -10.4Q0.4 -4.8 4 0.5Q7.6 5.8 9.9 10Q12.1 14.3 12.1 16.8L12.1 16.8Q12.1 22.1 9.6 25Q7 27.9 2.4 27.9L2.4 27.9Q-3 27.9 -10.7 25.5Q-18.5 23.1 -26.2 17.5L-26.2 17.5L-27 18.3Q-18.8 29.9 -11.3 35Q-3.9 40.1 3.8 40.1L3.8 40.1Q8.6 40.1 13.1 38.4Q17.6 36.9 21.2 33.9Q24.8 31.1 26.8 27.1Q28.9 23.3 28.9 18.8L28.9 18.8Q28.9 15.1 26.5 10.5Q24.1 5.9 20.2 0.6Q16.3 -4.6 11.5 -9.7Q6.6 -14.9 1.7 -19.6Q-3.3 -24.3 -7.6 -27.9Q-12 -31.6 -15 -33.7L-15 -33.7L29.1 -23.5L29.1 -40.1",
 "3": "M-29.2 -40.7L-29.5 -39.4Q-14.3 -34.7 -5.2 -30.7Q3.9 -26.7 7.9 -22.7Q12 -18.6 12 -14.1L12 -14.1Q12 -11.3 9 -8.4Q6 -5.4 0.3 -3.3Q-5.4 -1.2 -13.4 -1.2L-13.4 -1.2L-13.4 0Q-5.9 3.8 -0.9 7.7Q4.1 11.6 6.6 14.8Q9.1 18.1 9.1 19.7L9.1 19.7Q9.1 22 8 24.3Q6.9 26.5 5 28Q3 29.5 0.6 29.5L0.6 29.5Q-3.1 29.5 -7.1 28.8Q-11.1 28.2 -15.8 26.5Q-20.6 24.9 -27.1 22L-27.1 22L-27.7 22.8Q-20 31.7 -12.8 36.2Q-5.6 40.7 1.8 40.7L1.8 40.7Q7.5 40.7 11.9 38.8Q16.3 37 19.3 34.1Q22.4 31.3 23.9 28Q25.5 24.8 25.5 22.1L25.5 22.1Q25.5 21.8 25.4 21.5Q25.4 21.2 25.4 21L25.4 21Q25.1 19 23.2 15.9Q21.3 12.8 17.1 9.4Q13.1 6.1 6.1 3.1L6.1 3.1Q13.5 1.8 18.6 -1.1Q23.9 -3.9 26.6 -7.6Q29.4 -11.2 29.4 -14.8L29.4 -14.8Q29.4 -19.5 26.7 -23.8Q24 -28.1 17.4 -31.7Q10.9 -35.2 -0.5 -37.6Q-11.9 -39.9 -29.2 -40.7L-29.2 -40.7",
 "4": "M32 -28.5L19.4 -28.5L18.9 -40.1L8.5 -40.1L8 -28.5L-32 -28.5L-1.6 40.1L15.6 37.7L-18.8 -20.8L7.5 -17L5.9 18.5L21.5 18.5L20 -15.2L32 -13.4L32 -28.5",
 "5": "M-24.6 -40.3L-24.9 -39Q-12.3 -34.5 -4.7 -30.3Q3 -26.2 6.5 -22.2Q9.9 -18.2 9.9 -14.3L9.9 -14.3Q9.9 -11.8 5.9 -8.7Q1.9 -5.6 -6.3 -3.1Q-14.4 -0.5 -27 0.4L-27 0.4L-20.1 40.3L23.1 37.5L23.1 36.2L-7.4 27.3L-11.7 6.9Q7.1 3.8 17 -1.5Q27 -6.6 27 -15L27 -15Q27 -19.5 24.5 -23.6Q22.1 -27.8 16.3 -31.2Q10.4 -34.7 0.4 -37Q-9.6 -39.4 -24.6 -40.3L-24.6 -40.3",
 "6": "M14.4 41.2L15.2 40.5Q7.6 33.8 2.3 26.5Q-3 19.3 -6.7 12.3Q-10.3 5.3 -13 -1.3L-13 -1.3Q-9.3 2.9 -3.4 5.3Q2.5 7.8 8.1 7.8L8.1 7.8Q12 7.8 15.9 5.9Q19.9 4.1 23.1 1Q26.3 -2.2 28.2 -6.4Q30.2 -10.6 30.2 -15.4L30.2 -15.4Q30.2 -20.4 27.9 -25Q25.7 -29.7 21.6 -33.3Q17.6 -37 12.3 -39.1Q7 -41.2 1 -41.2L1 -41.2Q-5.9 -41.2 -11.6 -38.6Q-17.3 -36.1 -21.5 -31.9Q-25.6 -27.7 -27.9 -22.5Q-30.1 -17.4 -30.1 -12.3L-30.1 -12.3Q-30.1 -6.3 -27.6 0.2Q-25.1 6.6 -20.8 12.8Q-16.4 19 -10.8 24.6Q-5.1 30.1 1.3 34.4Q7.8 38.7 14.4 41.2L14.4 41.2M-13.6 -7.5L-13.6 -7.5Q-13.6 -7.9 -13.7 -8.3Q-13.8 -8.8 -13.8 -9.3L-13.8 -9.3Q-13.8 -14.3 -12.3 -18.8Q-10.9 -23.3 -8.5 -26.8Q-6.1 -30.3 -3.3 -32.3Q-0.4 -34.3 2.4 -34.3L2.4 -34.3Q5.6 -34.3 8.5 -31.9Q11.4 -29.6 13.2 -25.7Q15.1 -21.8 15.1 -17.2L15.1 -17.2Q15.1 -8.9 11.9 -5Q8.7 -1.1 4 -1.1L4 -1.1Q-1.5 -1.1 -6.1 -2.7Q-10.8 -4.3 -13.6 -7.5",
 "7": "M-1.4 -39.6L-12.6 -38.4L9.7 32.9L-25.1 24.6L-28.1 39.6L28.2 37.1L-1.4 -39.6",
 "8": "M29.5 27.6L20.6 16.3Q20.1 17.2 19.5 18.1Q18.9 18.9 18.3 19.7L18.3 19.7Q14.4 16.3 10.5 12.8Q6.7 9.3 3.2 6L3.2 6Q7.9 3.8 12.7 1.2Q17.5 -1.4 21.5 -4.4Q25.5 -7.4 27.9 -10.8Q30.4 -14.3 30.4 -18.2L30.4 -18.2Q30.4 -23 28 -27.1Q25.6 -31.3 21.4 -34.4Q17.2 -37.5 11.9 -39.3Q6.6 -41 0.8 -41L0.8 -41Q-5.3 -41 -10.9 -39.4Q-16.5 -37.8 -20.9 -35Q-25.3 -32.1 -27.8 -28.3Q-30.3 -24.4 -30.3 -19.9L-30.3 -19.9Q-30.3 -15.9 -25.6 -9.8Q-20.8 -3.7 -12.9 3.1L-12.9 3.1Q-17.4 5.7 -21.2 8.3Q-25 10.8 -27 13.3L-27 13.3Q-28.3 14.9 -28.3 17.6L-28.3 17.6Q-28.3 20.9 -26.3 25Q-24.2 29 -20.6 32.7Q-16.9 36.3 -12.2 38.7Q-7.5 41 -2.1 41L-2.1 41Q3.2 41 8.9 39.4Q14.6 37.8 19.9 34.8Q25.3 31.8 29.5 27.6L29.5 27.6M-0.7 35.1L-1.4 35.1Q-4.2 35.1 -6.7 33.5Q-9.1 31.8 -11 29.2Q-12.8 26.6 -13.9 23.8Q-14.9 20.9 -14.9 18.4L-14.9 18.4Q-14.9 15 -13 13.7L-13 13.7Q-11.9 12.9 -9.8 11.9Q-7.7 10.8 -4.9 9.6L-4.9 9.6Q-0.3 13.1 4.8 16.6Q10 20.1 15.5 23.3L15.5 23.3Q11.3 28.3 6.7 31.5Q2.2 34.8 -0.7 35.1L-0.7 35.1M-4.4 -1.7L-4.4 -1.7Q-9 -6.9 -11.9 -11.5Q-14.8 -16.1 -14.8 -19.9L-14.8 -19.9Q-14.8 -24.3 -12.3 -27.6Q-9.8 -30.9 -6.2 -32.7Q-2.5 -34.5 0.8 -34.5L0.8 -34.5Q3 -34.5 5.4 -33.4Q7.8 -32.2 9.9 -30.3Q12 -28.4 13.3 -26.1Q14.7 -23.8 14.7 -21.6L14.7 -21.6Q14.7 -17.7 12 -14.3Q9.3 -10.8 4.9 -7.6Q0.6 -4.5 -4.4 -1.7",
 "9": "M-14.4 -41.2L-15.2 -40.5Q-7.6 -33.8 -2.3 -26.6Q3 -19.5 6.7 -12.4Q10.4 -5.3 13 1.1L13 1.1Q9.4 -3.1 3.4 -5.5Q-2.5 -7.9 -8.1 -7.9L-8.1 -7.9Q-12 -7.9 -15.9 -6.1Q-19.9 -4.3 -23.1 -1.1Q-26.3 2 -28.2 6.3Q-30.2 10.5 -30.2 15.3L-30.2 15.3Q-30.2 20.3 -27.9 24.9Q-25.7 29.5 -21.6 33.2Q-17.6 36.8 -12.3 39Q-7 41.2 -1 41.2L-1 41.2Q6 41.2 11.6 38.6Q17.4 36 21.5 31.8Q25.6 27.5 27.9 22.4Q30.2 17.3 30.2 12.1L30.2 12.1Q30.2 6.1 27.6 -0.3Q25.1 -6.8 20.8 -13Q16.5 -19.2 10.8 -24.7Q5.1 -30.2 -1.3 -34.5Q-7.8 -38.8 -14.4 -41.2L-14.4 -41.2M13.6 7.4L13.6 7.4Q13.6 7.9 13.7 8.3Q13.8 8.8 13.8 9.1L13.8 9.1Q13.8 14.1 12.4 18.6Q11 23.1 8.5 26.7Q6.1 30.2 3.4 32.2Q0.5 34.2 -2.4 34.2L-2.4 34.2Q-5.6 34.2 -8.5 31.8Q-11.4 29.5 -13.2 25.5Q-15.1 21.6 -15.1 17L-15.1 17Q-15.1 8.8 -11.8 4.9Q-8.6 1 -4 1L-4 1Q1.6 1 6.3 2.6Q10.9 4.3 13.6 7.4",
 "龍": "M3 16.4L-44.9 9.2L-44.9 21.8L-31.3 20.7L-36.7 29.4L-42.5 28.6L-42.5 41.2L-27.3 39.3L-29 45.5L-12.8 45.5L-14.9 37.8L1.2 35.8L1.2 34.6L-33.4 29.8L-18.7 26.8L-28.2 20.4L-17.9 19.5L-13.7 32L0.1 27.2L-15.4 19.3L3 17.8L3 16.4M44.9 -42L3.8 -42.9L3.3 14.5L19.8 14.5L19.4 9.6L27.6 12.6L26.7 21.1L5.2 16.7L2.2 44.1L18.7 44.1L18.3 37.3L43.2 42.8L43.2 30.8L18.1 35.5L17.6 27L26.4 23.5L25.8 29L41.2 29L39.8 2.9L19.3 7.3L18.7 -0.1L36.2 2.7L36.2 -6.5L18.5 -2.2L17.9 -11.1L33.6 -7.5L33.6 -16.6L17.7 -13L17.1 -21.4L35 -17.8L35 -27L16.9 -23.4L16.3 -32L35.9 -28.8L38.5 -18.7L39.9 -18.7L44.9 -42M-2.9 -45.4L-23.6 -35.4L-23.6 -34L-13.4 -32.3L-13.8 -21.9L-26.6 -26.2L-27.3 -43.4L-38.9 -43.4L-40.6 8.8L-25.2 8.7L-25.4 4.6L0 12.2L-2.9 -45.4M-14.4 -7L-14.7 0.6L-25.5 2.4L-25.7 -3.8L-14.4 -7M-13.9 -19.8L-14.3 -9.4L-26 -12.3L-26.3 -17.6L-13.9 -19.8",
 "哮": "M22.8 -45.1L-3.6 -34.6L-3.6 -33.5L12.1 -31.9L15.4 -22.9L-11.4 -27.8L-11.4 -13.8L12.9 -14.9L10.1 -7.5L11.5 -6.8L16.6 -11.4L23.1 0.3L-1 -7.4L-1 -1.9L-14.5 -11.4L-15.4 -10.3L2.6 9.4L-13.1 6.9L-13.1 20.8L3.8 19.6L3.3 28.2L-9.4 24.6L-9.4 38.5L2.6 37.4L2.1 45.2L17.1 45.2L16.3 36.2L24.4 35.5L24.4 34.3L15.8 31.8L14.8 22.7L29.6 38.9L42.1 28.5L27.1 18L43.1 16.9L43.1 15.7L18.4 11.8L7.6 4.3L24.4 2.7L27.6 8.4L42.5 0.4L18.1 -12.9L20.8 -15.3L44.1 -16.4L44.1 -17.8L26.9 -20.9L30.5 -24.3L22.8 -45.1M-16.3 -33.8L-26.1 -33.8L-26.4 -24.3L-42.8 -33.4L-44 38L-30.6 38L-30.9 32L-14.6 38.4L-16.3 -33.8M-26.6 -21.9L-27.9 25.3L-30.9 29L-32.8 -19.9L-26.6 -21.9"
};

/* ============================================================
 * 05. 龍（頭・体・脚）を全部プログラムで組み立てる
 *   液晶の中の龍と、台の上に付いている龍頭役物で同じ頭を使う
 * ============================================================ */
const V3 = THREE.Vector3;

/* 頂点をためていって、最後に1つのジオメトリにする */
class GeoBag {
  constructor() { this.p = []; this.n = []; this.uv = []; this.k = []; this.s = []; this.idx = []; this.c = 0; }
  v(x, y, z, u, v, kind, jaw, sway, phase) { this.p.push(x, y, z); this.uv.push(u, v); this.k.push(kind, jaw); this.s.push(sway || 0, phase || 0); return this.c++; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.k, 2));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 2));
    g.setIndex(this.idx); g.computeVertexNormals();
    return g;
  }
}
const KIND = { skin: 0, bone: 1, mane: 2, mouth: 3, eye: 4, belly: 0.4 };   // belly は skin の中の濃淡として扱う

/* 断面の輪をつないで面を張る */
function loftRings(bag, rings, K, kind, jaw, deform, uvS) {
  const base = [];
  rings.forEach((r, i) => {
    const row = [], my = (r.t + r.b) / 2, h = (r.t - r.b) / 2, e = 2 / (r.p || 2.4);
    for (let j = 0; j <= K; j++) {
      const a = j / K * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      let x = r.w * Math.sign(c) * Math.pow(Math.abs(c), e), y = my + h * Math.sign(s) * Math.pow(Math.abs(s), e), z = r.z;
      if (deform) { const d = deform(x, y, z, a); x = d[0]; y = d[1]; z = d[2]; }
      row.push(bag.v(x, y, z, j / K * uvS[0], r.z * uvS[1], s < -0.45 && kind === KIND.skin ? KIND.belly : kind, jaw));
    }
    base.push(row);
  });
  for (let i = 0; i < base.length - 1; i++) for (let j = 0; j < K; j++) bag.quad(base[i][j], base[i][j + 1], base[i + 1][j + 1], base[i + 1][j]);
  const cap = (row, z, y, flip) => { const c = bag.v(0, y, z, 0, 0, kind, jaw); for (let j = 0; j < K; j++) flip ? bag.tri(c, row[j + 1], row[j]) : bag.tri(c, row[j], row[j + 1]); };
  const f = rings[0], l = rings[rings.length - 1];
  cap(base[0], f.z, (f.t + f.b) / 2, false); cap(base[base.length - 1], l.z + 0.03, (l.t + l.b) / 2, true);
}
/* 中間の輪を補間して増やす */
function denseRings(src, step) {
  const out = [];
  for (let i = 0; i < src.length - 1; i++) {
    const a = src[Math.max(0, i - 1)], b = src[i], c = src[i + 1], d = src[Math.min(src.length - 1, i + 2)], n = Math.max(1, Math.round((c.z - b.z) / step));
    const cr = (k, t) => { const p0 = a[k], p1 = b[k], p2 = c[k], p3 = d[k]; return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t); };
    for (let q = 0; q < n; q++) { const t = q / n; out.push({ z: lerp(b.z, c.z, t), w: cr('w', t), t: cr('t', t), b: cr('b', t), p: lerp(b.p || 2.4, c.p || 2.4, t) }); }
  }
  out.push(src[src.length - 1]); return out;
}
/* 曲線に沿った先細りの管（角・牙・ひげ・指） */
function taperTube(bag, pts, r0, r1, seg, kind, jaw, sway, phase, pow) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new V3(p[0], p[1], p[2]))), N = Math.max(6, pts.length * 5);
  const T = new V3(), U = new V3(0, 1, 0), S = new V3(), P = new V3(); const rows = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N; curve.getPoint(t, P); curve.getTangent(t, T);
    if (Math.abs(T.dot(U)) > 0.97) U.set(1, 0, 0);
    S.crossVectors(T, U).normalize(); U.crossVectors(S, T).normalize();
    const r = lerp(r0, r1, Math.pow(t, pow || 1)); const row = [];
    for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r; row.push(bag.v(P.x + S.x * c + U.x * s, P.y + S.y * c + U.y * s, P.z + S.z * c + U.z * s, j / seg, t, kind, jaw, (sway || 0) * t * t, phase || 0)); }
    rows.push(row);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) bag.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
  const c = bag.v(P.x, P.y, P.z, 0, 1, kind, jaw, sway || 0, phase || 0); for (let j = 0; j < seg; j++) bag.tri(c, rows[N][j], rows[N][j + 1]);
}
/* たてがみ1本（反った細長い刃） */
function blade(bag, root, dir, up, len, wid, curl, phase) {
  const N = 7, D = new V3(...dir).normalize(), U = new V3(...up).normalize(), S = new V3().crossVectors(D, U).normalize(); const P = new V3(...root), rows = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, w = wid * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)) * (1 - t * 0.35);
    const q = P.clone().addScaledVector(D, len * t).addScaledVector(U, curl * len * (t * t - 0.25 * t));
    const m = q.clone().addScaledVector(U, w * 0.35);
    rows.push([bag.v(q.x - S.x * w, q.y - S.y * w, q.z - S.z * w, 0, t, KIND.mane, 0, t * t * 0.34 * len, phase), bag.v(m.x, m.y, m.z, 0.5, t, KIND.mane, 0, t * t * 0.34 * len, phase), bag.v(q.x + S.x * w, q.y + S.y * w, q.z + S.z * w, 1, t, KIND.mane, 0, t * t * 0.34 * len, phase)]);
  }
  for (let i = 0; i < N; i++) { bag.quad(rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]); bag.quad(rows[i][1], rows[i][2], rows[i + 1][2], rows[i + 1][1]); }
}

let _headGeo = null;
function dragonHeadGeometry() {
  if (_headGeo) return _headGeo;
  const b = new GeoBag();
  /* 上あご〜頭 */
  const upper = denseRings([
    { z: -1.35, w: 0.50, t: 0.46, b: -0.42, p: 2.1 }, { z: -1.0, w: 0.60, t: 0.60, b: -0.42, p: 2.2 }, { z: -0.6, w: 0.68, t: 0.68, b: -0.34, p: 2.4 },
    { z: -0.2, w: 0.64, t: 0.62, b: -0.20, p: 2.5 }, { z: 0.15, w: 0.50, t: 0.46, b: -0.13, p: 2.6 }, { z: 0.55, w: 0.37, t: 0.29, b: -0.12, p: 2.6 },
    { z: 0.95, w: 0.36, t: 0.25, b: -0.13, p: 2.5 }, { z: 1.28, w: 0.42, t: 0.33, b: -0.13, p: 2.4 }, { z: 1.52, w: 0.37, t: 0.30, b: -0.13, p: 2.3 }, { z: 1.66, w: 0.24, t: 0.19, b: -0.11, p: 2 }, { z: 1.74, w: 0.12, t: 0.09, b: -0.07, p: 2 }, { z: 1.77, w: 0.03, t: 0.02, b: -0.02, p: 2 }], 0.06);
  const g = (v, c, w) => Math.exp(-((v - c) * (v - c)) / (w * w));
  loftRings(b, upper, 30, KIND.skin, 0, (x, y, z, a) => {
    const sx = Math.sign(x) || 1, ax = Math.abs(x);
    let dx = 0, dy = 0, dz = 0;
    const brow = g(z, 0.02, 0.24) * g(a > Math.PI / 2 && a < Math.PI ? Math.PI - a : a, 0.92, 0.34); dx += sx * brow * 0.17; dy += brow * 0.17; dz += brow * 0.1;          // まゆの張り出し
    const sock = g(z, 0.28, 0.17) * g(a > Math.PI / 2 ? Math.PI - a : a, 0.42, 0.24); dx -= sx * sock * 0.12;                                                                // 目のくぼみ
    const nos = g(z, 1.40, 0.13) * g(a > Math.PI / 2 && a < Math.PI ? Math.PI - a : a, 0.95, 0.36); dy += nos * 0.13; dx += sx * nos * 0.08;                                  // 鼻の穴のふくらみ
    const hole = g(z, 1.50, 0.05) * g(a > Math.PI / 2 && a < Math.PI ? Math.PI - a : a, 0.80, 0.18); dy -= hole * 0.14; dz -= hole * 0.06;
    const ridge = g(x, 0, 0.09) * (y > 0.1 ? 1 : 0) * range(z, -0.7, 0.2) * (1 - range(z, 1.1, 1.4)); dy += ridge * (0.055 + 0.03 * Math.sin(z * 22));                          // 鼻すじ
    const cheek = g(z, -0.45, 0.3) * g(a > Math.PI / 2 ? Math.PI - a : a, -0.05, 0.4); dx += sx * cheek * 0.12;
    const lip = (y < -0.02 && z > 0.2) ? g(y, -0.10, 0.07) * (0.03 + 0.03 * Math.sin(z * 9)) : 0; dx += sx * lip; dy -= lip * 0.6;
    return [x + dx, y + dy, z + dz];
  }, [16, 9]);
  /* 下あご */
  const lower = denseRings([
    { z: -0.95, w: 0.46, t: -0.24, b: -0.52, p: 2.2 }, { z: -0.5, w: 0.50, t: -0.20, b: -0.56, p: 2.3 }, { z: 0.0, w: 0.41, t: -0.17, b: -0.47, p: 2.4 }, { z: 0.5, w: 0.31, t: -0.15, b: -0.37, p: 2.4 },
    { z: 1.0, w: 0.29, t: -0.14, b: -0.34, p: 2.4 }, { z: 1.32, w: 0.27, t: -0.13, b: -0.33, p: 2.2 }, { z: 1.46, w: 0.18, t: -0.14, b: -0.30, p: 2 }, { z: 1.53, w: 0.09, t: -0.17, b: -0.26, p: 2 }, { z: 1.55, w: 0.02, t: -0.20, b: -0.23, p: 2 }], 0.07);
  loftRings(b, lower, 22, KIND.skin, 1, null, [14, 9]);
  /* 口の中と舌 */
  { const m = (jaw, y0, w) => { const rows = []; for (let i = 0; i <= 10; i++) { const z = -0.7 + i * 0.205, ww = w * (1 - 0.35 * i / 10); rows.push([b.v(-ww, y0, z, 0, i / 10, KIND.mouth, jaw), b.v(0, y0 + (jaw ? -0.02 : 0.03), z, 0.5, i / 10, KIND.mouth, jaw), b.v(ww, y0, z, 1, i / 10, KIND.mouth, jaw)]); } for (let i = 0; i < 10; i++) { b.quad(rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]); b.quad(rows[i][1], rows[i][2], rows[i + 1][2], rows[i + 1][1]); } };
    m(0, -0.135, 0.36); m(1, -0.13, 0.32);
    taperTube(b, [[0, -0.14, -0.5], [0, -0.08, 0.2], [0, -0.10, 0.8], [0, 0.02, 1.15]], 0.13, 0.03, 8, KIND.mouth, 1); }
  /* 牙 */
  for (const s of [-1, 1]) {
    [[1.36, 0.30, 0.36, 0.052], [1.05, 0.31, 0.17, 0.034], [0.82, 0.31, 0.20, 0.036], [0.58, 0.32, 0.16, 0.032], [0.36, 0.36, 0.18, 0.034], [0.14, 0.41, 0.14, 0.03], [-0.08, 0.46, 0.14, 0.03]].forEach(([z, x, l, r]) => taperTube(b, [[s * x, -0.07, z], [s * (x + 0.015), -0.07 - l * 0.55, z + 0.02], [s * (x - 0.01), -0.07 - l, z - 0.03]], r, 0.004, 7, KIND.bone, 0));
    [[1.26, 0.20, 0.27, 0.044], [0.98, 0.25, 0.15, 0.03], [0.74, 0.26, 0.17, 0.032], [0.50, 0.28, 0.14, 0.03], [0.28, 0.32, 0.14, 0.03], [0.04, 0.36, 0.12, 0.028]].forEach(([z, x, l, r]) => taperTube(b, [[s * x, -0.17, z], [s * (x + 0.02), -0.17 + l * 0.55, z + 0.01], [s * (x + 0.0), -0.17 + l, z - 0.03]], r, 0.004, 7, KIND.bone, 1));
    /* 角（枝分かれ） */
    taperTube(b, [[s * 0.26, 0.56, -0.42], [s * 0.42, 0.98, -0.72], [s * 0.50, 1.22, -1.28], [s * 0.66, 1.62, -1.72], [s * 0.70, 2.14, -1.96]], 0.135, 0.018, 9, KIND.bone, 0, 0, 0, 0.8);
    taperTube(b, [[s * 0.49, 1.16, -1.12], [s * 0.66, 1.52, -1.12], [s * 0.72, 1.86, -1.02]], 0.078, 0.01, 7, KIND.bone, 0);
    taperTube(b, [[s * 0.57, 1.40, -1.50], [s * 0.86, 1.52, -1.78], [s * 1.02, 1.80, -1.96]], 0.07, 0.01, 7, KIND.bone, 0);
    /* 眉間・ほほのトゲ */
    taperTube(b, [[s * 0.46, 0.52, 0.00], [s * 0.62, 0.72, -0.22], [s * 0.72, 0.84, -0.52]], 0.085, 0.01, 7, KIND.bone, 0);
    taperTube(b, [[s * 0.62, 0.02, -0.42], [s * 0.90, 0.06, -0.78], [s * 1.06, 0.18, -1.18]], 0.10, 0.008, 7, KIND.bone, 0);
    taperTube(b, [[s * 0.58, -0.22, -0.50], [s * 0.82, -0.30, -0.86], [s * 0.92, -0.28, -1.22]], 0.08, 0.008, 7, KIND.bone, 0);
    /* 目 */
    { const N = 10, M = 8, cx = s * 0.375, cy = 0.262, cz = 0.31, R = 0.108; const rows = []; for (let i = 0; i <= M; i++) { const row = [], th = i / M * Math.PI; for (let j = 0; j <= N; j++) { const ph = j / N * Math.PI * 2; const ez = R * 1.45 * Math.sin(th) * Math.sin(ph), ey = R * 0.74 * Math.cos(th); row.push(b.v(cx + R * 0.72 * Math.sin(th) * Math.cos(ph), cy + ey - ez * 0.34, cz + ez, Math.sin(ph) * Math.sin(th), Math.cos(th), KIND.eye, 0)); } rows.push(row); } for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) b.quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]); }
    /* 上まぶた：目の上にかぶさって目つきを鋭くする */
    taperTube(b, [[s * 0.36, 0.40, 0.56], [s * 0.47, 0.375, 0.40], [s * 0.52, 0.415, 0.20], [s * 0.54, 0.50, 0.00]], 0.045, 0.085, 8, KIND.skin, 0);
    taperTube(b, [[s * 0.35, 0.215, 0.54], [s * 0.44, 0.165, 0.38], [s * 0.49, 0.185, 0.20]], 0.03, 0.045, 7, KIND.skin, 0);
    /* 長いひげ */
    taperTube(b, [[s * 0.36, 0.10, 1.44], [s * 0.72, 0.06, 1.62], [s * 1.10, -0.10, 1.30], [s * 1.42, -0.06, 0.62], [s * 1.62, 0.16, -0.20], [s * 1.86, 0.10, -1.10]], 0.042, 0.006, 6, KIND.mane, 0, 0.75, s * 1.4);
    taperTube(b, [[s * 0.20, -0.28, 1.34], [s * 0.34, -0.52, 1.30], [s * 0.44, -0.86, 1.00], [s * 0.52, -1.06, 0.50]], 0.034, 0.006, 6, KIND.mane, 1, 0.4, s * 2.2 + 1);
  }
  /* たてがみ */
  let sd = 7; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let ring = 0; ring < 5; ring++) for (let i = 0; i < 17; i++) {
    const a = -0.55 + (i + (ring % 2) * 0.5) / 16 * (Math.PI + 1.1), z = -0.52 - ring * 0.24, r = 0.56 - ring * 0.012, c = Math.cos(a), s = Math.sin(a);
    if (ring === 0 && Math.abs(c) < 0.55 && s > 0) continue;
    blade(b, [c * r * 1.02, 0.08 + s * r * 0.98, z], [c * (0.62 - ring * 0.05) + (R() - 0.5) * 0.3, s * (0.62 - ring * 0.05) + 0.10 + (R() - 0.5) * 0.2, -1.0], [c, s, 0.25], 0.86 + R() * 0.75 + ring * 0.13, 0.085 + R() * 0.045, 0.30 + R() * 0.25, R() * 6.28);
  }
  for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.075; blade(b, [x, -0.40 - 0.06 * Math.cos(x * 4), 0.55 - Math.abs(i - 4) * 0.12], [x * 0.7, -1, -0.62], [0, -0.3, 1], 0.50 + R() * 0.25, 0.05, 0.25, R() * 6); }
  _headGeo = b.build(); return _headGeo;
}

/* ---- 液晶内の龍のシェーダー ---- */
const DRAGON_VERT = `
attribute vec2 aKind; attribute vec2 aSway;
uniform float uJaw, uTime, uWind;
varying vec3 vN, vP; varying vec2 vUv; varying float vK; varying float vT;
void main(){
  vec3 p = position, n = normal;
  if (aKind.y > 0.5) { float a = uJaw; float c = cos(a), s = sin(a); vec3 q = p - vec3(0., -0.18, -0.62); q = vec3(q.x, q.y*c - q.z*s, q.y*s + q.z*c); p = q + vec3(0., -0.18, -0.62); n = vec3(n.x, n.y*c - n.z*s, n.y*s + n.z*c); }
  float sw = aSway.x; if (sw > 0.) { float t = uTime*5.2*uWind + aSway.y; p += sw * vec3(sin(t)*.55, cos(t*.83+1.3)*.6, sin(t*.6)*.2); }
  vK = aKind.x; vUv = uv; vT = uv.y;
  vec4 mv = modelViewMatrix * vec4(p, 1.0); vP = mv.xyz; vN = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}`;
const DRAGON_FRAG = `
precision highp float;
uniform vec3 uBase, uHi, uBelly, uRim, uMane, uMane2, uBone, uEye, uGlow, uFogC, uKey;
uniform float uTime, uGlowAmt, uFog, uFlash, uAlpha, uBody, uRimPow, uDiss;
varying vec3 vN, vP; varying vec2 vUv; varying float vK; varying float vT;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
vec3 scale(vec2 p){                       // うろこ: xy=傾き z=高さ
  float best = -1.; vec2 g = vec2(0.);
  for (int k = 0; k < 2; k++) { vec2 q = p; float row = floor(q.y) + float(k); q.x += .5*mod(row, 2.); vec2 c = vec2(floor(q.x)+.5, row); vec2 d = vec2(q.x - c.x, q.y - c.y - .0); d.y = p.y - row + 1.0 - 1.0; 
    vec2 e = vec2((q.x - c.x)*1.75, (p.y - row)*.78 ); float r = length(e); if (r < 1.0) { float hgt = (1.0 - r) + float(1-k)*.0 + (k==0?0.6:0.); if (hgt > best) { best = hgt; g = e; } } }
  return vec3(g, best); }
void main(){
  vec3 N = normalize(vN), V = normalize(-vP); if (!gl_FrontFacing) N = -N;
  float k = floor(vK + .5); vec3 col, emi = vec3(0.); float spec = .4, gloss = 40., ndv;
  if (k == 0.) { float bl = smoothstep(.12, .30, vK);
    vec2 uv = vUv; vec3 s = scale(uv);
    vec3 dx = dFdx(vP), dy = dFdy(vP); vec3 T = normalize(cross(N, vec3(.01, 1., .02))), B = cross(N, T);
    float lod = clamp(1.6 - length(fwidth(uv))*2.2, 0., 1.);
    N = normalize(N + (T*s.x + B*s.y) * .42 * lod);
    float edge = smoothstep(.02, .30, s.z - (s.z > .6 ? .6 : 0.));
    col = mix(uBase, uHi, .18 + .5*n2(uv*.35) ) * mix(1., .35 + .75*edge, lod);
    { float pl = abs(fract(vUv.y*.55) - .5)*2.; col = mix(col, uBelly * (.30 + .50*smoothstep(0., .35, pl)), bl); }
    float cr = smoothstep(.47, .5, n2(uv*.7 + vec2(0., uTime*.35))) * smoothstep(.55, .5, n2(uv*.7 + vec2(0., uTime*.35)));
    emi += uGlow * cr * uGlowAmt * 2.2 * (1. - edge*.5);
    spec = .9; gloss = 46.;
  } else if (k == 1.) { col = uBone * (.45 + .55*vT) * (.8 + .2*sin(vT*60.)); spec = .8; gloss = 60.; }
  else if (k == 2.) { col = mix(uMane, uMane2, smoothstep(.1, 1., vT)); col *= .72 + .28*sin(vUv.x*22.); spec = .35; gloss = 24.; emi += uMane2 * (.10 + .5*uGlowAmt) * vT; }
  else if (k == 3.) { col = vec3(.35, .03, .05) * (.35 + .65*vT); emi += uGlow * uGlowAmt * (1.2 - vT); spec = .5; }
  else { float slit = smoothstep(.10, .2, abs(vUv.x)); float ir = 1. - smoothstep(.55, .95, length(vUv)); col = vec3(.02); emi += uEye * (1.5 * ir * slit + .25) * (1. + uGlowAmt); spec = 1.; gloss = 120.; }
  ndv = max(dot(N, V), 0.);
  vec3 L = normalize(uKey), H = normalize(L + V);
  float dif = max(dot(N, L)*.62 + .38, 0.); dif *= dif;
  float sp = pow(max(dot(N, H), 0.), gloss) * spec;
  float rim = pow(1. - ndv, uRimPow) * (.55 + .45*clamp(N.y*.8 + .4 - N.z*.2, 0., 1.4));
  vec3 c = col * (dif*1.05 + .05) + uHi * sp * 1.3 + uRim * rim * 1.05 + emi;
  c += uRim * uFlash * (.25 + rim*1.6);
  float fg = clamp((-vP.z - 9.) * uFog, 0., .96); c = mix(c, uFogC, fg);
  float a = uAlpha;
  if (uDiss > 0.) { float d = n2(gl_FragCoord.xy*.05 + vUv*2.); if (d < uDiss) discard; c += vec3(3., 1.2, .3) * smoothstep(.12, .0, d - uDiss); }
  gl_FragColor = vec4(c, a);
}`;

const DRAGON_SKINS = {
  blue: { base: 0x0b3a8c, hi: 0x49b7ff, belly: 0xb9dcff, rim: 0x5fd0ff, mane: 0x1b7de0, mane2: 0xe6fbff, bone: 0xf3dfae, eye: 0xffd24a, glow: 0x7be0ff },
  red: { base: 0x6e0d0a, hi: 0xff5a22, belly: 0xffc27a, rim: 0xff7a2a, mane: 0xd42a06, mane2: 0xffd35a, bone: 0x2a1a18, eye: 0xfff06a, glow: 0xff8a1e },
  black: { base: 0x0c0912, hi: 0x6a3fb0, belly: 0x3b3350, rim: 0xb04dff, mane: 0x1c1030, mane2: 0xc060ff, bone: 0x4a4458, eye: 0xff1f3d, glow: 0xd33bff },
  gold: { base: 0x9a5a08, hi: 0xffd866, belly: 0xfff3c8, rim: 0xffe9a0, mane: 0xe0a020, mane2: 0xffffff, bone: 0xffffff, eye: 0x66f0ff, glow: 0xfff2b0 }
};
function dragonMaterial(skin) {
  const s = DRAGON_SKINS[skin], C = (h) => new THREE.Color(h).convertSRGBToLinear();
  return new THREE.ShaderMaterial({ vertexShader: DRAGON_VERT, fragmentShader: DRAGON_FRAG, side: THREE.DoubleSide, uniforms: {
    uBase: { value: C(s.base) }, uHi: { value: C(s.hi) }, uBelly: { value: C(s.belly) }, uRim: { value: C(s.rim) }, uMane: { value: C(s.mane) }, uMane2: { value: C(s.mane2) }, uBone: { value: C(s.bone) }, uEye: { value: C(s.eye).multiplyScalar(2.2) }, uGlow: { value: C(s.glow) },
    uFogC: { value: new THREE.Color(0, 0, 0) }, uKey: { value: new V3(0.4, 0.8, 0.5) }, uTime: { value: 0 }, uGlowAmt: { value: 0 }, uFog: { value: 0 }, uFlash: { value: 0 }, uAlpha: { value: 1 }, uBody: { value: 0 }, uRimPow: { value: 2.6 }, uDiss: { value: 0 }, uJaw: { value: 0 }, uWind: { value: 1 } } });
}

class Dragon {
  constructor(skin, scaleSize) {
    this.group = new THREE.Group(); this.mat = dragonMaterial(skin); this.u = this.mat.uniforms;
    this.head = new THREE.Mesh(dragonHeadGeometry(), this.mat); this.head.frustumCulled = false; this.group.add(this.head);
    this.size = scaleSize || 1; this.len = 26; this.fat = 1;
    this.buildBody(); this.buildLegs();
    this.time = 0; this.jaw = 0.1; this.group.visible = false;
    this.headFix = null; this.lookAt = null; this.roll = 0;
  }
  setSkin(skin) { const m = dragonMaterial(skin); for (const k in m.uniforms) if (/^u(Base|Hi|Belly|Rim|Mane|Mane2|Bone|Eye|Glow)$/.test(k)) this.u[k].value.copy(m.uniforms[k].value); m.dispose(); }
  buildBody() {
    const R = this.R = 150, K = this.K = 15, g = this.bg = new THREE.BufferGeometry(), nv = (R + 1) * (K + 1) + (R + 1) * 2;
    this.bp = new Float32Array(nv * 3); this.bn = new Float32Array(nv * 3); const uv = new Float32Array(nv * 2), kd = new Float32Array(nv * 2), sw = new Float32Array(nv * 2), idx = [];
    for (let i = 0; i <= R; i++) {
      for (let j = 0; j <= K; j++) { const q = i * (K + 1) + j; uv[q * 2] = j / K * 16; uv[q * 2 + 1] = i / R * 96; const a = j / K; kd[q * 2] = a > 0.40 && a < 0.60 ? KIND.belly : KIND.skin; }
      const f = (R + 1) * (K + 1) + i * 2; for (let e = 0; e < 2; e++) { uv[(f + e) * 2] = 0.5; uv[(f + e) * 2 + 1] = e; kd[(f + e) * 2] = KIND.mane; }
      if (i < R) { for (let j = 0; j < K; j++) { const a = i * (K + 1) + j, b = a + 1, c = a + K + 1, d = c + 1; idx.push(a, c, b, b, c, d); } idx.push(f, f + 2, f + 1, f + 1, f + 2, f + 3); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.bp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.bn, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aKind', new THREE.BufferAttribute(kd, 2)); g.setAttribute('aSway', new THREE.BufferAttribute(sw, 2)); g.setIndex(idx);
    this.body = new THREE.Mesh(g, this.mat); this.body.frustumCulled = false; this.group.add(this.body);
  }
  buildLegs() {
    const b = new GeoBag();
    taperTube(b, [[0, 0, 0], [0.55, -0.35, -0.15], [0.80, -0.85, -0.45]], 0.36, 0.20, 9, KIND.skin, 0);
    taperTube(b, [[0.80, -0.80, -0.45], [0.92, -1.20, -0.05], [0.98, -1.42, 0.42]], 0.21, 0.13, 9, KIND.skin, 0);
    for (let i = 0; i < 4; i++) { const a = (i - 1.2) * 0.42; const dx = Math.sin(a), dz = Math.cos(a); taperTube(b, [[0.98, -1.42, 0.40], [0.98 + dx * 0.34, -1.40, 0.40 + dz * 0.36], [0.98 + dx * 0.52, -1.66, 0.40 + dz * 0.60]], 0.10, 0.06, 7, KIND.skin, 0); taperTube(b, [[0.98 + dx * 0.50, -1.60, 0.40 + dz * 0.56], [0.98 + dx * 0.66, -1.74, 0.40 + dz * 0.80], [0.98 + dx * 0.62, -2.02, 0.40 + dz * 0.90]], 0.075, 0.006, 7, KIND.bone, 0); }
    for (let i = 0; i < 6; i++) blade(b, [0.80, -0.70 - i * 0.03, -0.55], [0.3, 0.2 - i * 0.12, -1], [1, 0, 0], 0.7, 0.07, 0.2, i);
    for (let i = 0; i < b.p.length / 3; i++) if (b.k[i * 2] === KIND.skin) { b.uv[i * 2] *= 9; b.uv[i * 2 + 1] *= 10; }
    const gR = b.build(); const gL = gR.clone(); { const p = gL.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, -p.getX(i)); const ix = gL.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } gL.computeVertexNormals(); }
    this.legs = [[0.155, gR, 0], [0.155, gL, 1.6], [0.52, gR, 2.4], [0.52, gL, 4]].map(([u, geo, ph]) => { const m = new THREE.Mesh(geo, this.mat); m.frustumCulled = false; this.group.add(m); return { u, m, ph }; });
  }
  radius(u) { const a = 0.60 + 0.16 * smooth(range(u, 0.02, 0.28)); return this.fat * (u < 0.35 ? a : a * Math.pow(1 - range(u, 0.35, 1), 0.72) + 0.02); }
  /* path(s, out): 頭からの距離 s の位置。mouth: 口の開き(ラジアン) */
  update(dt, path, mouth) {
    this.time += dt; this.u.uTime.value = this.time; this.jaw = lerp(this.jaw, mouth === undefined ? 0.12 : mouth, 1 - Math.exp(-dt * 14)); this.u.uJaw.value = this.jaw;
    const R = this.R, K = this.K, bp = this.bp, bn = this.bn, L = this.len, T = new V3(), U = new V3(), S = new V3(), P = new V3(), Q = new V3(), Pv = new V3(), up = new V3(0, 1, 0);
    if (!this.pts) this.pts = Array.from({ length: R + 1 }, () => new V3());
    for (let i = 0; i <= R; i++) path(0.9 * this.size + i / R * L, this.pts[i]);
    path(0, P); path(0.7, Q);
    const hd = this.head; hd.position.copy(P); hd.scale.setScalar(this.size);
    T.subVectors(P, Q).normalize(); if (this.lookAt) { T.lerp(Pv.copy(this.lookAt).sub(P).normalize(), this.lookW === undefined ? 0.75 : this.lookW).normalize(); }
    S.crossVectors(up, T); if (S.lengthSq() < 0.02) S.set(1, 0, 0); S.normalize(); U.crossVectors(T, S).normalize();
    if (this.roll) { const c = Math.cos(this.roll), s = Math.sin(this.roll); const S2 = S.clone().multiplyScalar(c).addScaledVector(U, s); U.multiplyScalar(c).addScaledVector(S, -s); S.copy(S2); }
    const m = new THREE.Matrix4().makeBasis(S, U, T); hd.quaternion.setFromRotationMatrix(m);
    const frames = this.frames || (this.frames = []);
    for (let i = 0; i <= R; i++) {
      const a = this.pts[Math.max(0, i - 1)], c = this.pts[Math.min(R, i + 1)]; T.subVectors(a, c).normalize(); P.copy(this.pts[i]);
      S.crossVectors(U, T); if (S.lengthSq() < 1e-4) S.crossVectors(up, T); S.normalize(); U.crossVectors(T, S).normalize();
      U.lerp(up, 0.05).addScaledVector(T, -U.dot(T)).normalize(); S.crossVectors(U, T).normalize();
      const u = i / R, r = this.radius(u) * this.size;
      for (let j = 0; j <= K; j++) {
        const an = Math.PI / 2 + j / K * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an), q = (i * (K + 1) + j) * 3, nx = S.x * cs + U.x * sn, ny = S.y * cs + U.y * sn, nz = S.z * cs + U.z * sn;
        bp[q] = P.x + nx * r; bp[q + 1] = P.y + ny * r; bp[q + 2] = P.z + nz * r; bn[q] = nx; bn[q + 1] = ny; bn[q + 2] = nz;
      }
      const f = ((R + 1) * (K + 1) + i * 2) * 3, saw = (i % 4) / 4, hgt = r * (0.95 + 1.35 * (1 - saw)) + 0.10 * this.size, back = 0.55 * r * (1 - saw), wv = Math.sin(this.time * 6 - i * 0.35) * 0.08 * this.size;
      bp[f] = P.x + U.x * r * 0.9; bp[f + 1] = P.y + U.y * r * 0.9; bp[f + 2] = P.z + U.z * r * 0.9;
      bp[f + 3] = P.x + U.x * (r * 0.4 + hgt) - T.x * back + S.x * wv; bp[f + 4] = P.y + U.y * (r * 0.4 + hgt) - T.y * back + S.y * wv; bp[f + 5] = P.z + U.z * (r * 0.4 + hgt) - T.z * back + S.z * wv;
      for (let e = 0; e < 2; e++) { bn[f + e * 3] = S.x; bn[f + e * 3 + 1] = S.y; bn[f + e * 3 + 2] = S.z; }
      if (i % 5 === 0 || i === R) frames[Math.round(i / 5)] = { P: P.clone(), S: S.clone(), U: U.clone(), T: T.clone(), r };
    }
    this.bg.attributes.position.needsUpdate = true; this.bg.attributes.normal.needsUpdate = true;
    for (const l of this.legs) { const f = frames[Math.round(l.u * R / 5)]; const sgn = l.m.geometry === this.legs[0].m.geometry ? 1 : -1; m.makeBasis(f.S, f.U, f.T); l.m.quaternion.setFromRotationMatrix(m); l.m.rotateX(Math.sin(this.time * 2.4 + l.ph) * 0.22 + 0.25); l.m.position.copy(f.P).addScaledVector(f.S, sgn * f.r * 0.62).addScaledVector(f.U, -f.r * 0.35); l.m.scale.setScalar(this.size * 0.86 * this.fat); }
  }
  headPos(out) { return out.copy(this.head.position); }
  mouthPos(out) { return out.set(0, -0.12, 1.5).applyQuaternion(this.head.quaternion).multiplyScalar(this.size).add(this.head.position); }
  dir(out) { return out.set(0, 0, 1).applyQuaternion(this.head.quaternion); }
}

/* ============================================================
 * 06. 液晶の背景（シェーダーで描く8つの世界）
 *   0:月下の海 1:雲海の暁 2:雷鳴 3:紅蓮 4:黒天 5:疾走(RUSH) 6:祝宴(ボーナス) 7:天界(天龍)
 * ============================================================ */
const BG_FRAG = `
precision highp float;
varying vec2 vUv;
uniform mat4 uInv; uniform vec3 uCam; uniform float uT, uMix, uBolt, uSpeed, uGold; uniform int uA, uB; uniform vec3 uTint; uniform vec2 uBoltPos;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
const mat2 R2 = mat2(.8,.6,-.6,.8);
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*ns(p); p=R2*p*2.03; a*=.5; } return s; }
float fb3(vec2 p){ float a=.5,s=0.; for(int i=0;i<3;i++){ s+=a*ns(p); p=R2*p*2.07; a*=.5; } return s; }
float stars(vec3 d){ vec2 p = vec2(atan(d.x,-d.z), d.y)*42.; vec2 i=floor(p), f=fract(p)-.5; float r=h21(i); vec2 o=(vec2(h21(i+7.),h21(i+13.))-.5)*.7; float m = smoothstep(.10,.0,length(f-o)); return m*step(.90,r)*(.55+.45*sin(uT*2.+r*90.)); }
float ridge(float x, float s){ return fb3(vec2(x*3.+s, s))*.16 + ns(vec2(x*11.+s,2.))*.02; }

vec3 moonSky(vec3 d){
  float h = max(d.y,0.); vec3 md = normalize(vec3(.31,.345,-1.)); float r = acos(clamp(dot(d,md),-1.,1.));
  vec3 c = mix(vec3(.035,.13,.25), vec3(.004,.012,.05), smoothstep(-.02,.5,h)) + vec3(.03,.12,.17)*exp(-h*10.);
  c += stars(d)*smoothstep(.05,.3,h)*vec3(.8,.9,1.);
  float disc = smoothstep(.104,.100,r); vec3 mx = normalize(cross(md, vec3(0,1,0))); vec2 mq = vec2(dot(d,mx), d.y-md.y)*21.;
  c = mix(c, vec3(.78,.76,.66)*(.80 + .75*(fb3(mq*1.3+3.)-.5)), disc);
  c += vec3(.30,.50,.75)*exp(-r*5.5)*.42 + vec3(1.,.9,.7)*exp(-max(r-.098,0.)*26.)*.22*(1.-disc);
  vec2 u = d.xz/(h+.16); float f = fbm(u*.55+vec2(uT*.018,0.)); float cl = smoothstep(.46,.74,f)*smoothstep(.0,.10,h);
  c = mix(c, mix(vec3(.018,.045,.10), vec3(.55,.66,.80), exp(-r*3.4)*.9)*(.55+.9*f), cl*.88);
  return c; }
vec3 w0(vec3 d){
  if (d.y > 0.) { vec3 c = moonSky(d); float a = atan(d.x,-d.z); float m1 = ridge(a,3.)*.55, m2 = ridge(a*1.4,9.)*.34;
    c = mix(c, vec3(.022,.07,.14), smoothstep(.003,-.003,d.y-m1)); c = mix(c, vec3(.010,.032,.075), smoothstep(.003,-.003,d.y-m2)); return c; }
  float t = 2.6/max(-d.y,.004); vec2 p = d.xz*t; float e = min(t*.02, 1.);
  float sp = 1./(1.+t*.10); vec2 q = p*vec2(.55,1.25)+vec2(uT*.10,uT*.42);
  float n1 = ns(q)+.5*ns(q*2.3+4.), nx = ns(q+vec2(.12,0.))+.5*ns((q+vec2(.12,0.))*2.3+4.)-n1, ny = ns(q+vec2(0.,.12))+.5*ns((q+vec2(0.,.12))*2.3+4.)-n1;
  vec3 N = normalize(vec3(-nx*1.7*sp, 1., -ny*1.7*sp)); vec3 r = reflect(d,N); r.y = abs(r.y)+.01;
  float fr = .06 + .94*pow(1.-max(dot(-d,N),0.),4.); vec3 md = normalize(vec3(.31,.345,-1.));
  vec3 c = mix(vec3(.004,.022,.05), mix(vec3(.03,.11,.20), vec3(.01,.03,.08), smoothstep(.0,.5,r.y)), fr);
  float g = pow(max(dot(r,md),0.), 260.); float g2 = pow(max(dot(r,md),0.), 22.); c += vec3(1.,.90,.68)*g*.75 + vec3(.30,.44,.55)*g2*.22;
  return mix(c, vec3(.05,.15,.22), e*.75); }
vec3 w1(vec3 d){
  float h = d.y; vec3 sd = normalize(vec3(-.30,.045,-1.)); float r = acos(clamp(dot(d,sd),-1.,1.));
  vec3 c = mix(vec3(1.,.50,.22), vec3(.16,.22,.52), smoothstep(-.04,.42,h)); c = mix(c, vec3(.05,.08,.28), smoothstep(.3,.9,h));
  c += vec3(1.,.55,.20)*exp(-r*3.6)*.9 + vec3(1.,.85,.5)*exp(-r*18.)*1.2; c = mix(c, vec3(1.5,1.25,.85), smoothstep(.062,.055,r));
  float cl = smoothstep(.45,.8,fbm(d.xz/(abs(h)+.2)*vec2(.4,1.2)+uT*.01))*smoothstep(.02,.2,h); c = mix(c, vec3(1.,.62,.45), cl*.55);
  float a = atan(d.x,-d.z); float m = max(ridge(a*.9,5.)*1.35-.04, .26-abs(a-.42)*.75+ns(vec2(a*30.,1.))*.012);
  if (h < m) { float sh = fb3(vec2(a*14.,h*16.)); vec3 mc = mix(vec3(.20,.11,.24), vec3(.62,.30,.26), clamp(sh*.8+ (h/m)*.2 - a*.3,0.,1.)); c = mix(mc, vec3(1.,.55,.35), .35); if (h > m*.70) c = mix(c, vec3(1.,.86,.80), .6*smoothstep(.45,.6,sh)); }
  float sea = -.015 + .035*fb3(vec2(a*5.+uT*.03, 2.));
  if (h < sea) { float t = 2.2/max(sea-h+.03,.01); vec2 p = d.xz*t; float f = fbm(p*.34+vec2(uT*.05,uT*.02)), f2 = fbm(p*.34+vec2(uT*.05-.22,uT*.02+.16)); float lit = clamp((f-f2)*3.+.55,0.,1.);
    vec3 cc = mix(vec3(.34,.20,.42), vec3(1.,.72,.52), lit) + vec3(1.,.5,.2)*exp(-r*2.6)*.5; c = mix(c, cc, smoothstep(0.,.035,sea-h)); c = mix(c, vec3(1.,.62,.42), exp(-(sea-h)*16.)*.5); }
  return c*.86; }
vec3 storm(vec3 d, vec3 lo, vec3 hi, vec3 lt){
  vec2 u = d.xz/(abs(d.y)+.20); float s = sign(d.y+.0001); vec2 q = u*.75*vec2(1.,s)+vec2(uT*.07*uSpeed,uT*.03*uSpeed); float w = fb3(q*.8); float f = fbm(q+w*1.3), g = fbm(q+w*1.3+vec2(.16,-.12));
  float l = clamp((f-g)*3.6+.42,0.,1.); vec3 c = mix(lo, hi, l*smoothstep(.25,.75,f)); c = mix(c, lo*.6, smoothstep(.10,.0,abs(d.y))*.4);
  vec2 bp = vec2(atan(d.x,-d.z), d.y)-uBoltPos; c += lt*uBolt*(exp(-length(bp)*2.6)*1.1+.10)*(.25+f*1.4); return c; }
vec3 w2(vec3 d){ return storm(d, vec3(.010,.022,.060), vec3(.16,.26,.44), vec3(.55,.80,1.4)); }
vec3 w3(vec3 d){ vec3 c = storm(d, vec3(.055,.006,.008), vec3(.62,.13,.03), vec3(1.4,.6,.3)); float h=d.y; c += vec3(1.,.26,.04)*exp(-abs(h+.10)*7.)*.55;
  if (h < -.08) { float t = 1.6/(-h); vec2 p = d.xz*t; float v = fbm(p*.7+vec2(uT*.05,uT*.12)); float cr = smoothstep(.07,.0,abs(v-.48)); c = mix(vec3(.05,.008,.006), vec3(1.7,.55,.08), cr) + vec3(.6,.1,.02)*smoothstep(.45,.65,v)*.5; c = mix(c, vec3(.8,.2,.05), clamp(t*.03,0.,.7)); } return c; }
vec3 w4(vec3 d){
  vec3 ed = normalize(vec3(0.,.16,-1.)); vec3 X = normalize(cross(ed,vec3(0,1,0))), Y = cross(X,ed); vec2 q = vec2(dot(d,X),dot(d,Y)); float r = length(q), a = atan(q.y,q.x);
  float sw = fbm(vec2(a*1.6+log(r+.02)*2.2-uT*.10, log(r+.02)*2.-uT*.16)), s2 = fbm(vec2(cos(a),sin(a))*2.2+vec2(log(r+.02)*3.-uT*.2,uT*.05));
  vec3 c = mix(vec3(.010,.004,.020), vec3(.34,.09,.52), smoothstep(.40,.86,s2)*smoothstep(1.3,.2,r)); c += vec3(.08,.02,.16)*exp(-r*1.6);
  float R = .215; float ray = .55+.45*ns(vec2(a*7.,uT*.5))+.35*ns(vec2(a*19.,uT*.8)); float cor = exp(-max(r-R,0.)*7.5)*ray; c += (vec3(.95,.45,1.4)*cor*.85 + vec3(1.6,1.3,1.8)*exp(-abs(r-R)*85.)*1.1)*step(R,r);
  c = mix(vec3(.0), c, smoothstep(R-.006,R+.002,r)); c += vec3(.85,.5,1.4)*uBolt*(.12+s2*.4)*step(R,r); return c; }
vec3 w5(vec3 d){
  vec2 q = d.xy/max(-d.z,.12); float r = length(q)+.0001; vec2 dr = q/r; float z = 1./r;
  float sp = uT*3.4*uSpeed; vec2 cs = dr*1.35; float n = fbm(vec2(z*.55+sp*.5, 0.)+cs*1.5), n1 = fbm(vec2(z*.55+sp*.5+.12, 0.)+cs*1.5+.10);
  vec3 lo = mix(vec3(.006,.030,.13), vec3(.16,.06,.01), uGold), hi = mix(vec3(.12,.46,1.05), vec3(1.15,.70,.20), uGold), co = mix(vec3(.55,.90,1.5), vec3(1.6,1.25,.7), uGold);
  float l = clamp((n-n1)*4.+.45,0.,1.); vec3 c = mix(lo, hi, l*smoothstep(.22,.78,n)*(.45+.75*smoothstep(0.,.8,r))); c += co*exp(-r*3.2)*.80;
  float a = atan(q.y,q.x)/6.2831853+.5; float st = 0.; for (int i=0;i<3;i++){ float k = 46.+float(i)*37.; float id = floor(a*k); float rr = h21(vec2(id,float(i)*7.+3.)); float ph = fract(rr*17.+uT*uSpeed*(.9+rr*1.3)+.18*log(r)*2.); float w = smoothstep(.5,.0,abs(fract(a*k)-.5)*2.2); st += w*smoothstep(.86,1.,ph)*step(.62,rr)*smoothstep(.12,.6,r); } c += co*st*.95; 
  c += co*uBolt*.22; return c; }
vec3 w6(vec3 d){
  float h = d.y; vec3 c = mix(vec3(.26,.07,.34), vec3(.012,.02,.12), smoothstep(-.05,.6,h)); c += stars(d)*vec3(1.,.9,1.)*smoothstep(.0,.2,h);
  float a = atan(d.x,-d.z); for (int i=0;i<3;i++){ float fi=float(i); float y = .22+fi*.13+.10*sin(a*2.2+uT*.22+fi*2.)+.06*fb3(vec2(a*3.+uT*.1,fi*5.)); float b = exp(-max(h-y,0.)*(5.5+fi))*smoothstep(-.015,.02,h-y); b *= .55+.6*ns(vec2(a*26.+fi*9.,uT*.5)); c += b*mix(vec3(.05,.85,.70), vec3(.95,.25,.85), clamp((h-y)*4.+fi*.22,0.,1.))*.62; }
  if (h < 0.) { float t = 2.4/max(-h,.01); vec2 p = d.xz*t; float w = ns(p*vec2(.6,2.)+uT*vec2(.1,.5)); vec3 r = vec3(d.x,-h+.04*(w-.5),d.z); float aa = atan(r.x,-r.z); float y=.22+.10*sin(aa*2.2+uT*.22); float b = exp(-max(r.y-y,0.)*5.)*smoothstep(-.1,.05,r.y-y); c = vec3(.03,.02,.10)+b*vec3(.25,.55,.70)*.5*(.6+.8*w); c = mix(c, vec3(.24,.09,.34), exp(h*14.)); }
  return c; }
vec3 w7(vec3 d){
  vec3 sd = normalize(vec3(0.,.30,-1.)); vec3 X = normalize(cross(sd,vec3(0,1,0))), Y = cross(X,sd); vec2 q = vec2(dot(d,X),dot(d,Y)); float r = length(q), a = atan(q.y,q.x);
  vec3 c = mix(vec3(1.35,1.05,.52), vec3(.46,.16,.05), smoothstep(.0,1.1,r)); float ray = ns(vec2(a*9.+uT*.10,1.))*.6+ns(vec2(a*23.-uT*.14,4.))*.4; c += vec3(1.,.72,.30)*ray*exp(-r*1.5)*.75;
  float rb = (r-.46)*9.; vec3 rc = clamp(1.-abs(rb*vec3(1.)-vec3(-.55,0.,.55))*1.5,0.,1.); c += rc.zyx*.55*smoothstep(-.9,-.2,d.y+.7);
  vec2 u = d.xz/(abs(d.y)+.22); float f = fbm(u*.6+vec2(uT*.04,0.)), g = fbm(u*.6+vec2(uT*.04+.18,.14)); float l = clamp((f-g)*3.2+.55,0.,1.); c = mix(c, mix(vec3(.62,.26,.08), vec3(1.45,1.18,.75), l), smoothstep(.42,.70,f)*(d.y<0.?1.:.62)*smoothstep(.0,.12,abs(d.y)));
  c = mix(c, vec3(1.3,.92,.45), exp(-abs(d.y)*12.)*.35); return c*.62; }
vec3 world(int k, vec3 d){ if(k==0) return w0(d); if(k==1) return w1(d); if(k==2) return w2(d); if(k==3) return w3(d); if(k==4) return w4(d); if(k==5) return w5(d); if(k==6) return w6(d); return w7(d); }
void main(){
  vec4 f = uInv*vec4(vUv*2.-1., 1., 1.); vec3 d = normalize(f.xyz/f.w - uCam);
  vec3 c = world(uA, d); if (uMix > .001) c = mix(c, world(uB, d), uMix);
  c = pow(max(c, 0.), vec3(1.85)); float l = dot(c, vec3(.3,.55,.15)); c = max(mix(vec3(l), c, 1.12), 0.);
  gl_FragColor = vec4(c*uTint, 1.); }`;

/* ============================================================
 * 07. 液晶（描画エンジン）  背景 → 龍や粒子 → 図柄 → 文字 → 光のにじみ
 *   液晶の中の座標は 横 -1.307〜1.307 / 縦 -1〜1
 * ============================================================ */
const LCD_ASPECT = 230 / 176;
const COL = (h) => new THREE.Color(h).convertSRGBToLinear();
const QUAD_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const FONT_MAIN = '"RKMain","Hiragino Mincho ProN","Yu Mincho",serif';
const FONT_BRUSH = '"RKBrush","Hiragino Mincho ProN","Yu Mincho",serif';

/* ---- 文字テクスチャ ---- */
const TextCache = new Map();
const TEXT_STYLES = {
  gold: { fill: ['#fffbe0', '#ffd34d', '#b86a00', '#ffe58a'], stroke: [['#3a1200', 14], ['#fff3b0', 5]], glow: '#ff9a00' },
  red: { fill: ['#fff0e0', '#ff5a3c', '#a80012', '#ff8a5a'], stroke: [['#1a0004', 14], ['#ffd9c8', 5]], glow: '#ff1500' },
  blue: { fill: ['#ffffff', '#7fdcff', '#1160d8', '#a8f0ff'], stroke: [['#00103a', 14], ['#e0faff', 5]], glow: '#1a90ff' },
  green: { fill: ['#ffffff', '#8affb0', '#0a9a4a', '#c0ffd8'], stroke: [['#002a14', 14], ['#e0ffec', 5]], glow: '#10d060' },
  white: { fill: ['#ffffff', '#eef4ff', '#a8b8d8', '#ffffff'], stroke: [['#0a1020', 13], ['#6078a0', 4]], glow: '#80a8ff' },
  purple: { fill: ['#ffffff', '#d89aff', '#6a10c8', '#f0c8ff'], stroke: [['#180030', 14], ['#f0d8ff', 5]], glow: '#a030ff' },
  rainbow: { fill: 'rainbow', stroke: [['#12002a', 15], ['#ffffff', 6]], glow: '#ffffff' },
  telop: { fill: ['#ffffff', '#ffffff'], stroke: [['#02040c', 17]], glow: '#000000' },
  telopRed: { fill: ['#fff4e0', '#ff7a58'], stroke: [['#160000', 17]], glow: '#200000' },
  telopGold: { fill: ['#fffbe0', '#ffd040'], stroke: [['#1c0c00', 17]], glow: '#201000' }
};
function makeText(str, style, o) {
  o = o || {}; const key = str + '|' + style + '|' + (o.font || '') + (o.size || '') + (o.vertical ? 'v' : '') + (o.skew || 0);
  if (TextCache.has(key)) { const t = TextCache.get(key); TextCache.delete(key); TextCache.set(key, t); return t; }
  const S = TEXT_STYLES[style] || TEXT_STYLES.white, size = o.size || 150, font = (o.weight || '') + ' ' + size + 'px ' + (o.font === 'brush' ? FONT_BRUSH : FONT_MAIN), pad = size * 0.34;
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); g.font = font;
  const chars = [...str], sp = (o.spacing || 0) * size; let w, h;
  if (o.vertical) { w = size * 1.1; h = chars.length * size * 1.02; } else { w = chars.reduce((a, c) => a + g.measureText(c).width + sp, -sp); h = size * 1.12; }
  const sk = o.skew || 0; cv.width = Math.ceil(w + pad * 2 + Math.abs(sk) * h); cv.height = Math.ceil(h + pad * 2);
  g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.textAlign = o.vertical ? 'center' : 'left';
  if (sk) g.transform(1, 0, -sk, 1, sk * cv.height / 2 + Math.abs(sk) * h / 2, 0);
  const draw = (fn) => { if (o.vertical) chars.forEach((c, i) => fn(c, pad + size * 0.55, pad + (i + 0.5) * size * 1.02)); else { let x = pad; for (const c of chars) { fn(c, x, pad + h * 0.53); x += g.measureText(c).width + sp; } } };
  g.save(); g.shadowColor = S.glow; g.shadowBlur = size * 0.22; g.strokeStyle = S.stroke[0][0]; g.lineWidth = S.stroke[0][1] * size / 100; draw((c, x, y) => g.strokeText(c, x, y)); draw((c, x, y) => g.strokeText(c, x, y)); g.restore();
  for (let i = 0; i < S.stroke.length; i++) { g.strokeStyle = S.stroke[i][0]; g.lineWidth = S.stroke[i][1] * size / 100; draw((c, x, y) => g.strokeText(c, x, y)); }
  let gr;
  if (S.fill === 'rainbow') { gr = g.createLinearGradient(pad, 0, cv.width - pad, 0); ['#ff4a5a', '#ffb03a', '#fff66a', '#5aff8a', '#5ad0ff', '#a07aff', '#ff6ad8'].forEach((c, i) => gr.addColorStop(i / 6, c)); }
  else { gr = g.createLinearGradient(0, pad, 0, cv.height - pad); const n = S.fill.length; if (n === 4) { gr.addColorStop(0, S.fill[0]); gr.addColorStop(0.44, S.fill[1]); gr.addColorStop(0.56, S.fill[2]); gr.addColorStop(1, S.fill[3]); } else S.fill.forEach((c, i) => gr.addColorStop(i / (n - 1), c)); }
  g.fillStyle = gr; draw((c, x, y) => g.fillText(c, x, y));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.userData = { w: cv.width / size, h: cv.height / size };
  TextCache.set(key, tex); if (TextCache.size > 70) { const k = TextCache.keys().next().value; TextCache.get(k).dispose(); TextCache.delete(k); }
  return tex;
}

const SPR_FRAG = `
precision highp float; varying vec2 vUv; uniform sampler2D map; uniform float uA, uShine, uWipe, uGain, uBurn, uT, uSat; uniform vec3 uTint;
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ vec4 t = texture2D(map, vUv); float a = t.a*uA; if (uWipe < 1.) a *= smoothstep(uWipe*1.3, uWipe*1.3-.18, vUv.x + (vUv.y-.5)*.12);
  vec3 c = t.rgb*uTint*uGain; float s = vUv.x + vUv.y*.35 - uShine; c += vec3(1.,.97,.85)*smoothstep(.034,.0,abs(s))*.55*smoothstep(.30,.75,max(t.r,max(t.g,t.b)));
  if (uBurn > 0.) { float q = n(vUv*vec2(14.,7.)+uT*.0)*.7+n(vUv*vec2(40.,20.))*.3; float e = q - uBurn; if (e < 0.) discard; c += vec3(3.,1.1,.25)*smoothstep(.10,.0,e); }
  if (a < .003) discard; gl_FragColor = vec4(c, a); }`;
class Spr {
  constructor(parent, z) {
    this.mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: SPR_FRAG, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { map: { value: null }, uA: { value: 1 }, uShine: { value: -9 }, uWipe: { value: 1 }, uGain: { value: 1 }, uBurn: { value: 0 }, uT: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) } } });
    this.mesh = new THREE.Mesh(Spr.geo || (Spr.geo = new THREE.PlaneGeometry(1, 1)), this.mat); this.mesh.renderOrder = z || 0; this.mesh.visible = false; parent.add(this.mesh);
    this.x = 0; this.y = 0; this.s = 1; this.rot = 0; this.a = 1; this.sx = 1; this.sy = 1; this.fn = null; this.t = 0; this.tw = 1; this.th = 1;
  }
  set(tex, h, additive) { this.mat.uniforms.map.value = tex; const u = tex.userData; const k = h; this.tw = u.w * k; this.th = u.h * k; this.mat.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending; const U = this.mat.uniforms; U.uShine.value = -9; U.uWipe.value = 1; U.uGain.value = 1; U.uBurn.value = 0; U.uTint.value.setRGB(1, 1, 1); this.x = this.y = this.rot = this.t = 0; this.s = this.a = this.sx = this.sy = 1; this.mesh.visible = true; return this; }
  show(fn) { this.fn = fn; this.t = 0; this.apply(0); return this; }
  hide() { this.mesh.visible = false; this.fn = null; }
  apply(dt) { if (!this.mesh.visible) return; this.t += dt; if (this.fn && this.fn(this, this.t, dt) === false) { this.hide(); return; } const m = this.mesh; m.position.set(this.x, this.y, 0); m.rotation.z = this.rot; m.scale.set(this.tw * this.s * this.sx, this.th * this.s * this.sy, 1); this.mat.uniforms.uA.value = clamp(this.a, 0, 1); this.mat.uniforms.uT.value = this.t; }
}

/* ---- 光の粒 ---- */
class Particles {
  constructor(parent, n, order) {
    this.n = n; this.i = 0; const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.siz = new Float32Array(n * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('aSiz', new THREE.BufferAttribute(this.siz, 2));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 500 } },
      vertexShader: 'attribute vec4 aCol; attribute vec2 aSiz; uniform float uPx; varying vec4 vC; varying float vS; void main(){ vC=aCol; vS=aSiz.y; vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv; gl_PointSize = aCol.a<=0. ? 0. : clamp(aSiz.x*uPx*projectionMatrix[1][1]/gl_Position.w, 1., 220.); }',
      fragmentShader: 'precision highp float; varying vec4 vC; varying float vS; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=length(p); float a; if(vS<.5) a=exp(-r*r*5.)*smoothstep(1.,.7,r); else { float c=max(0.,1.-r)*.35+ .10/(abs(p.x*p.y)*26.+.10)*smoothstep(1.,.1,r); a=c; } gl_FragColor=vec4(vC.rgb*a*vC.a, 1.); }' });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = order || 5; parent.add(this.pts);
    this.p = Array.from({ length: n }, () => ({ l: 0, m: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, d: 0, s: 0, r: 0, gg: 0, b: 0, k: 0, tw: 0 }));
  }
  emit(o) { const p = this.p[this.i]; this.i = (this.i + 1) % this.n; p.x = o.x || 0; p.y = o.y || 0; p.z = o.z || 0; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.g = o.g || 0; p.d = o.d || 0; p.l = p.m = o.life || 1; p.s = o.s || 0.05; const c = o.c || [1, 1, 1]; p.r = c[0]; p.gg = c[1]; p.b = c[2]; p.k = o.star ? 1 : 0; p.tw = o.tw || 0; }
  update(dt) {
    const { pos, col, siz } = this;
    for (let i = 0; i < this.n; i++) { const p = this.p[i]; if (p.l > 0) { p.l -= dt; const d = 1 - p.d * dt; p.vx *= d; p.vy = p.vy * d - p.g * dt; p.vz *= d; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
      const f = clamp(p.l / p.m, 0, 1), a = p.l > 0 ? Math.min(1, f * 2.2) * (p.tw ? 0.55 + 0.45 * Math.sin(p.l * p.tw + i) : 1) : 0;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 4] = p.r; col[i * 4 + 1] = p.gg; col[i * 4 + 2] = p.b; col[i * 4 + 3] = a; siz[i * 2] = p.s * (0.5 + 0.5 * f); siz[i * 2 + 1] = p.k; }
    this.g.attributes.position.needsUpdate = this.g.attributes.aCol.needsUpdate = this.g.attributes.aSiz.needsUpdate = true;
  }
  clear() { for (const p of this.p) p.l = 0; }
}

/* ---- 稲妻 ---- */
class Bolts {
  constructor(parent) {
    this.max = 420; const g = this.g = new THREE.BufferGeometry(); this.pos = new Float32Array(this.max * 6 * 3); this.uvw = new Float32Array(this.max * 6 * 2);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.uvw, 2));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(0.5, 0.8, 1.6) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vUv; uniform vec3 uC; void main(){ float d=abs(vUv.x*2.-1.); float c=exp(-d*d*42.)*3.2+exp(-d*d*5.)*.55*(1.-d); gl_FragColor=vec4((uC*c+vec3(1.)*exp(-d*d*70.)*2.)*vUv.y,1.); }' });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; parent.add(this.mesh); this.list = [];
  }
  add(a, b, o) { o = o || {}; this.list.push({ a: a.clone(), b: b.clone(), l: o.life || 0.32, m: o.life || 0.32, w: o.w || 0.35, j: o.j || 0.16, seed: Math.random(), br: o.branch === undefined ? 3 : o.branch, re: 0, paths: null }); if (this.list.length > 9) this.list.shift(); }
  gen(b) {
    const mk = (p, q, n, j) => { const o = [p.clone()], d = new V3().subVectors(q, p), L = d.length(); let ox = 0, oy = 0, oz = 0; for (let i = 1; i < n; i++) { const t = i / n, e = Math.sin(Math.PI * t) * 0.6 + 0.4; ox += (Math.random() - 0.5) * L * j; oy += (Math.random() - 0.5) * L * j * 0.6; oz += (Math.random() - 0.5) * L * j * 0.3; ox *= 0.72; oy *= 0.72; oz *= 0.72; o.push(p.clone().addScaledVector(d, t).add(new V3(ox * e, oy * e, oz * e))); } o.push(q.clone()); return o; };
    const main = mk(b.a, b.b, 15, b.j); b.paths = [{ p: main, w: 1 }]; const L = b.a.distanceTo(b.b);
    for (let i = 0; i < b.br; i++) { const s = main[3 + rndInt(9)], d = new V3().subVectors(b.b, b.a).normalize(); d.x += (Math.random() - 0.5) * 1.6; d.y += (Math.random() - 0.5) * 0.7; d.z += (Math.random() - 0.5) * 0.5; b.paths.push({ p: mk(s, s.clone().addScaledVector(d.normalize(), L * (0.16 + Math.random() * 0.24)), 7, 0.22), w: 0.5 }); }
  }
  update(dt, cam) {
    let q = 0; const P = this.pos, U = this.uvw, A = new V3(), S = new V3(), V = new V3();
    for (let i = this.list.length - 1; i >= 0; i--) { const b = this.list[i]; b.l -= dt; b.re -= dt; if (b.l <= 0) { this.list.splice(i, 1); continue; } if (b.re <= 0) { this.gen(b); b.re = 0.055; }
      const f = b.l / b.m, br = (0.35 + 0.65 * f) * (Math.random() < 0.12 ? 0.35 : 1);
      for (const pt of b.paths) for (let k = 0; k < pt.p.length - 1 && q < this.max; k++) { const a = pt.p[k], c = pt.p[k + 1]; A.subVectors(c, a); V.subVectors(cam.position, a); S.crossVectors(A, V).normalize().multiplyScalar(b.w * pt.w * (1 - 0.5 * k / pt.p.length)); A.normalize().multiplyScalar(b.w * 0.12);
        const v = [[a, -1, -1], [a, 1, -1], [c, 1, 1], [a, -1, -1], [c, 1, 1], [c, -1, 1]]; for (let e = 0; e < 6; e++) { const [p, s, z] = v[e], o = (q * 6 + e); P[o * 3] = p.x + S.x * s + A.x * z; P[o * 3 + 1] = p.y + S.y * s + A.y * z; P[o * 3 + 2] = p.z + S.z * s + A.z * z; U[o * 2] = s < 0 ? 0 : 1; U[o * 2 + 1] = br * pt.w; } q++; } }
    this.g.setDrawRange(0, q * 6); this.g.attributes.position.needsUpdate = this.g.attributes.uv.needsUpdate = true; this.mesh.visible = q > 0;
  }
}

/* ---- 図柄（立体の数字） ---- */
const SYMBOL_SKIN = (n) => n === 7 ? { a: 0xfff2a0, b: 0xff2a10, e: 0xffd060, h: 0xffffff } : n % 2 ? { a: 0xffa070, b: 0xb00020, e: 0xffc24a, h: 0xffe8c0 } : { a: 0xa0f0ff, b: 0x0a3ad0, e: 0xd8ecff, h: 0xffffff };
const DIGIT_FRAG = `
precision highp float; varying vec3 vN, vP, vO; uniform vec3 uA1, uB1, uE1; uniform float uAl, uT, uGlow, uRb, uDark;
vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }
void main(){ vec3 N=normalize(vN), V=normalize(-vP), R=reflect(-V,N); float y=R.y; float sky=mix(.55,1.75,smoothstep(.0,.9,y)), gr=mix(.62,.10,smoothstep(.0,-.55,y)); float e = y>0.?sky:gr; e = mix(e, 1.9, smoothstep(.10,.0,abs(y-.10))*.6); e += pow(max(sin(R.x*5.+R.y*2.+uT*.9),0.),18.)*1.1;
  float front = smoothstep(.80,.96,N.z); float g = clamp(vO.y/80.+.5,0.,1.); vec3 f = mix(uB1, uA1, smoothstep(.05,.95,g)); f *= .82+.36*step(.5,fract((vO.x+vO.y*.6)*.055))*.35 + .25*smoothstep(.42,.60,g);
  if (uRb > .5) f = mix(f, hsv(g*.7+uT*.35+vO.x*.004)*1.15+.12, .72);
  vec3 c = mix(uE1*e*.95, f*(.72+.42*e*.5), front); float sw = smoothstep(.035,.0,abs(fract((vO.x+vO.y*.5)*.0036-uT*.16)-.5)); c += vec3(1.,.96,.86)*sw*.40*front; c += uGlow*mix(uA1,vec3(1.),.4)*(1.1-N.z*.5);
  gl_FragColor = vec4(c*uDark, uAl); }`;
let _digitGeo = null;
function glyphShapes(ch) {
  const sp = new THREE.ShapePath(), t = GLYPHS[ch].match(/[MLQCZ]|-?\d*\.?\d+/g); let i = 0; const n = () => parseFloat(t[i++]);
  while (i < t.length) { const c = t[i++]; if (c === 'M') sp.moveTo(n(), n()); else if (c === 'L') sp.lineTo(n(), n()); else if (c === 'Q') sp.quadraticCurveTo(n(), n(), n(), n()); else if (c === 'C') sp.bezierCurveTo(n(), n(), n(), n(), n(), n()); }
  return sp.toShapes(false);
}
function digitGeos() {
  if (_digitGeo) return _digitGeo; _digitGeo = {};
  for (let d = 0; d <= 9; d++) { const sh = glyphShapes(String(d)); const f = new THREE.ExtrudeGeometry(sh, { depth: 9, bevelEnabled: true, bevelThickness: 5, bevelSize: 3.4, bevelOffset: -1, bevelSegments: 3, curveSegments: 7 }), k = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: true, bevelThickness: 1.5, bevelSize: 6.5, bevelSegments: 2, curveSegments: 7 }); _digitGeo[d] = { f, k }; }
  return _digitGeo;
}
function medallionTexture(n) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'), c = S / 2, odd = n % 2, P = n === 7 ? ['#ffe27a', '#b82a00', '#4a0800'] : odd ? ['#ff9a5a', '#8a0a18', '#2a0006'] : ['#9ae8ff', '#0a3aa0', '#020c34'];
  let r = g.createRadialGradient(c, c, 10, c, c, 122); r.addColorStop(0, P[1]); r.addColorStop(0.72, P[2]); r.addColorStop(0.86, P[2]); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.beginPath(); g.arc(c, c, 124, 0, 7); g.fill();
  g.save(); g.beginPath(); g.arc(c, c, 100, 0, 7); g.clip(); g.lineWidth = 2; g.strokeStyle = P[0]; g.globalAlpha = 0.34;
  for (let y = -1; y < 13; y++) for (let x = -1; x < 12; x++) { const X = x * 24 + (y % 2) * 12, Y = y * 21; for (const q of [12, 8, 4]) { g.beginPath(); g.arc(X, Y, q, 0, Math.PI); g.stroke(); } } g.restore();
  g.strokeStyle = P[0]; g.lineWidth = 6; g.beginPath(); g.arc(c, c, 108, 0, 7); g.stroke(); g.lineWidth = 2; g.beginPath(); g.arc(c, c, 98, 0, 7); g.stroke(); g.lineWidth = 3;
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832; g.beginPath(); g.moveTo(c + Math.cos(a) * 111, c + Math.sin(a) * 111); g.lineTo(c + Math.cos(a + 0.07) * 121, c + Math.sin(a + 0.07) * 121); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
class Reel {
  constructor(parent, idx) {
    this.g = new THREE.Group(); parent.add(this.g); this.idx = idx; this.pos = rndInt(9); this.vel = 0; this.mode = 'stop'; this.cells = []; const G = digitGeos(); Reel.med = Reel.med || [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => n ? medallionTexture(n) : null);
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Group(), mk = () => new THREE.ShaderMaterial({ transparent: true, vertexShader: 'varying vec3 vN,vP,vO; void main(){ vO=position; vN=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(position,1.); vP=m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: DIGIT_FRAG, uniforms: { uA1: { value: new THREE.Color() }, uB1: { value: new THREE.Color() }, uE1: { value: new THREE.Color() }, uAl: { value: 1 }, uT: { value: 0 }, uGlow: { value: 0 }, uRb: { value: 0 }, uDark: { value: 1 } } });
      const med = new THREE.Mesh(new THREE.PlaneGeometry(112, 112), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })); med.position.z = -14;
      const bk = new THREE.Mesh(G[1].k, new THREE.MeshBasicMaterial({ color: 0x03040c, transparent: true })); bk.position.z = -7; const fr = new THREE.Mesh(G[1].f, mk()); med.renderOrder = 1; bk.renderOrder = 2; fr.renderOrder = 3; c.add(med, bk, fr); this.g.add(c); this.cells.push({ c, med, bk, fr, n: 0 });
    }
    this.x = 0; this.y = 0; this.s = 1; this.a = 1; this.tx = 0; this.ty = 0; this.ts = 1; this.ta = 1; this.glow = 0; this.k = 9; this.shake = 0; this.wob = 0; this.t = 0; this.rainbow = false;
  }
  sym(p) { return ((Math.round(p) % 9) + 9) % 9 + 1; }
  setCell(c, n) { if (c.n === n) return; c.n = n; const G = digitGeos()[n], S = SYMBOL_SKIN(n), u = c.fr.material.uniforms; c.fr.geometry = G.f; c.bk.geometry = G.k; u.uA1.value.copy(COL(S.a)); u.uB1.value.copy(COL(S.b)); u.uE1.value.copy(COL(S.e)); c.med.material.map = Reel.med[n]; c.med.material.needsUpdate = true; }
  spin(v) { this.mode = 'spin'; this.tv = v || 16; }
  stop(n, dur, bounce) { this.mode = 'land'; const cur = this.pos, base = Math.floor(cur) - 3; let p = base; while (this.sym(p) !== n) p--; this.from = cur; this.to = p; this.lt = 0; this.ld = dur || 0.42; this.bounce = bounce === undefined ? 1 : bounce; }
  snap(n) { this.pos = n - 1; this.mode = 'stop'; this.vel = 0; }
  /* 1つだけゆっくり送る（リーチの中図柄） */
  creep(v) { this.mode = 'creep'; this.tv = v; }
  update(dt) {
    this.t += dt; const pv = this.pos;
    if (this.mode === 'spin') { this.vel = lerp(this.vel, this.tv, 1 - Math.exp(-dt * 7)); this.pos -= this.vel * dt; } else if (this.mode === 'creep') { this.vel = this.tv; this.pos -= this.tv * dt; }
    else if (this.mode === 'land') { this.lt += dt; const t = Math.min(1, this.lt / this.ld); this.pos = lerp(this.from, this.to, this.bounce ? (t < 1 ? backOut(t) : 1) : easeOut(t, 3)); if (t >= 1) { this.mode = 'stop'; this.pos = this.to; this.vel = 0; } }
    const q = 1 - Math.exp(-dt * this.k); this.x = lerp(this.x, this.tx, q); this.y = lerp(this.y, this.ty, q); this.s = lerp(this.s, this.ts, q); this.a = lerp(this.a, this.ta, q); this.glow = Math.max(0, this.glow - dt * 2.2); this.shake = Math.max(0, this.shake - dt * 3);
    const sp = Math.min(1, Math.abs(this.pos - pv) / (dt || 1) / 12), scl = 0.0088 * this.s, gap = 1.12;
    this.g.position.set(this.x + (Math.random() - 0.5) * this.shake * 0.05, this.y + (Math.random() - 0.5) * this.shake * 0.05, 0); this.g.visible = this.a > 0.01;
    const b = Math.round(this.pos);
    for (let i = 0; i < 3; i++) { const c = this.cells[i], p = b + i - 1, off = p - this.pos; this.setCell(c, this.sym(p)); const y = off * gap * this.s, al = this.a * clamp(1.0 - Math.max(0, Math.abs(off) - 0.42) * 1.9, 0, 1) * (1 - sp * 0.35); c.c.visible = al > 0.01; c.c.position.set(0, y, -Math.abs(off) * 0.25); c.c.scale.set(scl, scl * (1 + sp * 0.45), scl); c.c.rotation.set(off * 0.5, Math.sin(this.t * 1.1 + this.idx * 0.7) * 0.10 * (1 - sp) + this.wob, 0); const u = c.fr.material.uniforms; u.uAl.value = al; u.uT.value = this.t + this.idx * 0.4; u.uGlow.value = this.glow; u.uRb.value = this.rainbow || c.n === 7 ? 1 : 0; c.bk.material.opacity = al * 0.92; c.med.material.opacity = al * 0.9 * (1 - sp * 0.6); }
  }
}

/* ---- 液晶本体 ---- */
class Lcd {
  constructor(renderer, w, h, samples) {
    this.r = renderer; this.time = 0;
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.qScene = new THREE.Scene(); this.qScene.add(this.quad);
    this.bg = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: BG_FRAG, depthTest: false, depthWrite: false, uniforms: { uInv: { value: new THREE.Matrix4() }, uCam: { value: new V3() }, uT: { value: 0 }, uMix: { value: 0 }, uBolt: { value: 0 }, uSpeed: { value: 1 }, uGold: { value: 0 }, uA: { value: 0 }, uB: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uBoltPos: { value: new THREE.Vector2(0, 0.4) } } });
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(40, LCD_ASPECT, 0.2, 400); this.camPos = new V3(0, 0.4, 12); this.camAt = new V3(0, 0.6, 0); this.fov = 40; this.shake = 0; this.camRoll = 0;
    this.A = new Dragon('blue', 1); this.B = new Dragon('red', 1); this.scene.add(this.A.group, this.B.group);
    this.fx = new Particles(this.scene, 900, 5); this.bolts = new Bolts(this.scene); this.buildProps();
    this.rScene = new THREE.Scene(); this.rCam = new THREE.PerspectiveCamera(30, LCD_ASPECT, 0.5, 20); this.rCam.position.z = 1 / Math.tan(Math.PI / 12); this.reels = [0, 1, 2].map(i => new Reel(this.rScene, i));
    this.oScene = new THREE.Scene(); this.oCam = new THREE.OrthographicCamera(-LCD_ASPECT, LCD_ASPECT, 1, -1, -10, 10);
    this.buildOverlay(); this.sparks = new Particles(this.oScene, 420, 60);
    this.cut = null; this.flashA = 0; this.flashC = new THREE.Color(1, 1, 1); this.flashD = 3; this.fade = 0; this.fadeT = 0; this.fadeK = 4; this.aberr = 0; this.boltFlash = 0; this.stageMix = null; this.bloomK = 1; this.dim = 1;
    this.resize(w, h, samples); this.reelLayout('normal', true);
  }
  resize(w, h, samples) {
    if (this.w === w && this.h === h && this.smp === samples) return; this.w = w; this.h = h; this.smp = samples; for (const k of ['rt', 'b1', 'b2', 'b3', 'b4', 'out', 'crt']) if (this[k]) this[k].dispose();
    const T = THREE.HalfFloatType, o = { type: T, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }; const W4 = Math.max(8, w >> 2), H4 = Math.max(8, h >> 2), W8 = Math.max(8, w >> 3), H8 = Math.max(8, h >> 3);
    this.rt = new THREE.WebGLRenderTarget(w, h, Object.assign({}, o, { depthBuffer: true, samples: samples || 0 })); this.b1 = new THREE.WebGLRenderTarget(W4, H4, o); this.b2 = new THREE.WebGLRenderTarget(W4, H4, o); this.b3 = new THREE.WebGLRenderTarget(W8, H8, o); this.b4 = new THREE.WebGLRenderTarget(W8, H8, o);
    this.out = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false }); this.out.texture.anisotropy = 4;
    this.crt = new THREE.WebGLRenderTarget(w, Math.round(h * 0.42), Object.assign({}, o, { depthBuffer: true, samples: samples || 0 }));
    if (!this.mBright) {
      const mk = (f, u) => new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: 'precision highp float; varying vec2 vUv;' + f, uniforms: u, depthTest: false, depthWrite: false });
      this.mBright = mk('uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1., (i==0||i==2)?-1.:1.)*d; vec3 s=min(texture2D(t,vUv+o).rgb, vec3(6.)); float l=max(s.r,max(s.g,s.b)); c+=s*smoothstep(.72,1.5,l); } gl_FragColor=vec4(c*.25,1.); }', { t: { value: null }, d: { value: new THREE.Vector2() } });
      this.mBlur = mk('uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=texture2D(t,vUv).rgb*.227; c+=(texture2D(t,vUv+d*1.385).rgb+texture2D(t,vUv-d*1.385).rgb)*.316; c+=(texture2D(t,vUv+d*3.231).rgb+texture2D(t,vUv-d*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.); }', { t: { value: null }, d: { value: new THREE.Vector2() } });
      this.mComp = mk(`uniform sampler2D t,b,b2; uniform float uAb,uFl,uFd,uBl,uDim; uniform vec3 uFc;
        void main(){ vec2 q=vUv-.5; vec3 c; if(uAb>.001){ c.r=texture2D(t,vUv+q*uAb).r; c.g=texture2D(t,vUv).g; c.b=texture2D(t,vUv-q*uAb).b; } else c=texture2D(t,vUv).rgb; c+=(texture2D(b,vUv).rgb*.62+texture2D(b2,vUv).rgb*.80)*uBl; c*=(1.-dot(q,q)*.62)*uDim; { float fr=dot(q*vec2(1.2,1.),q*vec2(1.2,1.)); float fa=uFl*uFl; c+=uFc*fa*(2.4*exp(-fr*11.)+.16); c=mix(c,uFc*1.5,smoothstep(.66,.95,uFl)); } c*=1.06; c=(c*(2.35*c+.06))/(c*(2.25*c+.62)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2)); gl_FragColor=vec4(c*(1.-uFd),1.); }`,
        { t: { value: null }, b: { value: null }, b2: { value: null }, uAb: { value: 0 }, uFl: { value: 0 }, uFd: { value: 0 }, uBl: { value: 1 }, uDim: { value: 1 }, uFc: { value: new THREE.Color(1, 1, 1) } });
    }
    this.fx.mat.uniforms.uPx.value = h; this.sparks.mat.uniforms.uPx.value = h;
  }
  /* 3Dの小道具（鳥居・龍珠・光・ビーム・鯉） */
  buildProps() {
    const s = this.scene, toon = (hex, rim) => new THREE.ShaderMaterial({ uniforms: { c: { value: COL(hex) }, r: { value: COL(rim) }, f: { value: new THREE.Color(0.05, 0.15, 0.22) }, a: { value: 1 } }, vertexShader: 'varying vec3 n,p; void main(){ n=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(position,1.); p=m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'precision highp float; varying vec3 n,p; uniform vec3 c,r,f; void main(){ vec3 N=normalize(n),V=normalize(-p); float d=max(dot(N,normalize(vec3(.6,.5,-.35))),0.)+.16; float m=pow(1.-max(dot(N,V),0.),2.5); vec3 q=c*d+r*m*.8; q=mix(q,f,clamp((-p.z-20.)*.010,0.,.75)); gl_FragColor=vec4(q,1.); }' });
    const T = this.torii = new THREE.Group(), red = toon(0xb01808, 0x5ab8ff), dk = toon(0x181420, 0x4a80b0), cyl = (r0, r1, h, x, y, m, z, tilt) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 14), m); c.position.set(x, y, z || 0); c.rotation.z = tilt || 0; T.add(c); };
    cyl(0.42, 0.52, 8.6, -3.1, 1.7, red, 0, -0.03); cyl(0.42, 0.52, 8.6, 3.1, 1.7, red, 0, 0.03); for (const x of [-3.2, 3.2]) for (const z of [-1.3, 1.3]) cyl(0.2, 0.24, 3.6, x, -0.6, red, z, 0);
    const beam = (w, h, d, y, m, curve) => { const sh = new THREE.Shape(); sh.moveTo(-w, 0); sh.quadraticCurveTo(0, -curve, w, 0); sh.lineTo(w * 1.03, h); sh.quadraticCurveTo(0, h - curve, -w * 1.03, h); sh.closePath(); const b = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 10 }), m); b.position.set(0, y, -d / 2); T.add(b); };
    beam(5.0, 0.5, 0.95, 6.0, red, 0.35); beam(5.35, 0.42, 1.3, 6.55, dk, 0.45); beam(3.9, 0.5, 0.5, 4.0, red, 0); { const g = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.45, 0.4), dk); g.position.y = 5.25; T.add(g); }
    T.position.set(-7.5, -2.0, -26); T.scale.setScalar(1.05); s.add(T);
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,.62)'); r.addColorStop(0.5, 'rgba(255,255,255,.15)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })(); this.glowTex = glowTex;
    this.glows = Array.from({ length: 6 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false })); m.visible = false; m.renderOrder = 7; s.add(m); return m; });
    this.orb = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, c: { value: COL(0x50c8ff) }, k: { value: 1 } }, vertexShader: 'varying vec3 n,p,o; void main(){ o=position; n=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(position,1.); p=m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'precision highp float; varying vec3 n,p,o; uniform vec3 c; uniform float uT,k; void main(){ vec3 N=normalize(n),V=normalize(-p); float r=max(dot(N,V),0.); float s=sin(o.y*6.+uT*3.+sin(o.x*5.+uT*2.)*1.6)*.5+.5; vec3 q=c*(.35+s*.9)+vec3(1.)*pow(r,7.)*1.5+c*pow(1.-r,2.)*2.4; gl_FragColor=vec4(q*k,1.); }' })); this.orb.visible = false; s.add(this.orb);
    const mkBeam = () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.FrontSide, uniforms: { uT: { value: 0 }, c: { value: COL(0x50c8ff) }, k: { value: 1 }, L: { value: 1 } }, vertexShader: 'varying vec2 u; varying vec3 n,p; uniform float uT; void main(){ u=uv; vec3 q=position; q.xz*=(.16+.84*smoothstep(0.,.42,uv.y))*(1.+.10*sin(uv.y*26.-uT*34.)+.06*sin(uv.y*61.+uT*50.))*(1.+.5*smoothstep(.86,1.,uv.y)); n=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(q,1.); p=m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'precision highp float; varying vec2 u; varying vec3 n,p; uniform float uT,k,L; uniform vec3 c; float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);} float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} void main(){ float r=abs(dot(normalize(n),normalize(-p))); float f=ns(vec2(u.x*9.,u.y*L*1.2-uT*16.))*.6+ns(vec2(u.x*22.,u.y*L*3.-uT*27.))*.4; float e=pow(r,1.2)*(.40+f*1.15); vec3 q=c*e*1.05+mix(c,vec3(1.),.62)*pow(r,16.)*(.25+f*.9)*.75; gl_FragColor=vec4(q*k,clamp(e*1.1,0.,.92)*k); }' })); m.visible = false; m.renderOrder = 4; m.frustumCulled = false; s.add(m); return m; };
    this.beams = [mkBeam(), mkBeam()];
    /* 鯉 */
    { const b = new GeoBag(); const rings = []; for (let i = 0; i <= 14; i++) { const t = i / 14, w = Math.sin(Math.PI * Math.pow(t, 0.72)) * 0.2 * (1 - t * 0.35) + 0.012; rings.push({ z: 0.75 - t * 1.4, w, t: w * 1.35, b: -w * 1.25, p: 2 }); } rings.reverse(); loftRings(b, rings, 12, 0, 0, null, [1, 1]);
      const fin = (a, c, d) => { const i = [a, c, d].map(p => b.v(p[0], p[1], p[2], p[3], 1, 1, 0)); b.tri(i[0], i[1], i[2]); }; fin([0, 0.03, -0.6, 0], [0, 0.42, -1.15, 1], [0, 0.02, -0.92, 0.7]); fin([0, -0.03, -0.6, 0], [0, -0.38, -1.12, 1], [0, 0.0, -0.92, 0.7]); fin([0, 0.24, 0.25, 0], [0, 0.44, -0.12, 1], [0, 0.2, -0.3, 0.3]); fin([0.16, -0.08, 0.3, 0], [0.5, -0.22, 0.02, 1], [0.15, -0.1, 0.05, 0.3]); fin([-0.16, -0.08, 0.3, 0], [-0.5, -0.22, 0.02, 1], [-0.15, -0.1, 0.05, 0.3]);
      const g = b.build(), N = 46, ph = new Float32Array(N), kc = new Float32Array(N); for (let i = 0; i < N; i++) { ph[i] = Math.random() * 6.28; kc[i] = Math.random(); } g.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1)); g.setAttribute('aKc', new THREE.InstancedBufferAttribute(kc, 1));
      this.koi = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uG: { value: 0 } }, vertexShader: 'attribute float aPh,aKc; attribute vec2 aKind; uniform float uT; varying vec3 n,p,o; varying float kc,kd; void main(){ o=position; kc=aKc; kd=aKind.x; vec3 q=position; float w=sin(uT*13.+aPh+q.z*3.2)*(.30-.24*q.z)*.42; q.x+=w; n=normalize(normalMatrix*mat3(instanceMatrix)*normal); vec4 m=modelViewMatrix*instanceMatrix*vec4(q,1.); p=m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'precision highp float; varying vec3 n,p,o; varying float kc,kd; uniform float uG; float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);} float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} void main(){ vec3 N=normalize(n),V=normalize(-p); if(!gl_FrontFacing)N=-N; float m=smoothstep(.45,.55,ns(o.zx*vec2(3.2,4.)+kc*40.)); vec3 c=mix(vec3(1.,.97,.92),vec3(.95,.12,.02),m); if(kc>.72)c=mix(vec3(1.,.55,.05),vec3(1.,.82,.3),m); c=mix(c,vec3(1.,.70,.18),uG); if(kd>.5)c=mix(c,vec3(1.),.35); float d=max(dot(N,normalize(vec3(.3,.9,.4))),0.)*.8+.35; float r=pow(1.-max(dot(N,V),0.),2.); gl_FragColor=vec4(c*d+vec3(.4,.8,1.2)*r*.8+vec3(1.)*pow(max(dot(reflect(-V,N),normalize(vec3(.3,.9,.4))),0.),24.)*.8+vec3(1.,.7,.2)*uG*.35,1.); }' }), N); this.koi.frustumCulled = false; this.koi.visible = false; s.add(this.koi); this.koiD = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0, d: 0, s: 1, v: 1 })); }
  }
  koiSwarm(gold) { this.koiT = 0; this.koi.visible = true; this.koi.material.uniforms.uG.value = gold ? 1 : 0; for (const k of this.koiD) { k.x = -2.5 + Math.random() * 5.0; k.y = (Math.random() - 0.5) * 6.4; k.z = (Math.random() - 0.35) * 5.5; k.d = Math.random() * 1.15; k.s = 0.75 + Math.random() * 0.85; k.v = 0.85 + Math.random() * 0.4; } }
  /* 文字や光を重ねる層 */
  buildOverlay() {
    const s = this.oScene;
    this.fxq = new THREE.Mesh(new THREE.PlaneGeometry(LCD_ASPECT * 2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uT: { value: 0 }, uFocus: { value: 0 }, uFC: { value: new THREE.Color(1, 1, 1) }, uRain: { value: 0 }, uDark: { value: 0 }, uEdge: { value: 0 }, uEC: { value: new THREE.Color(1, 0, 0) }, uBar: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `precision highp float; varying vec2 vUv; uniform float uT,uFocus,uRain,uDark,uEdge,uBar; uniform vec3 uFC,uEC; float h(float n){return fract(sin(n*127.1)*43758.5453);}
        void main(){ vec2 p=(vUv-.5)*vec2(2.614,2.); float r=length(p*vec2(.8,1.)), a=atan(p.y,p.x)/6.2831853+.5; vec3 c=vec3(0.); float al=uDark*.72;
        if(uFocus>.001){ float t=floor(uT*18.); float k=a*110.; float id=floor(k); float rr=h(id+t*3.); float w=smoothstep(.5,.05,abs(fract(k)-.5)); float m=w*step(.52,rr)*smoothstep(.52+.38*h(id*1.7+t),1.18,r); c+=uFC*m; al=max(al,m*uFocus); }
        if(uRain>.001){ for(int i=0;i<3;i++){ float f=float(i); vec2 q=p*mat2(.985,.174,-.174,.985); float k=(q.x+f*.37)*(17.+f*9.); float id=floor(k); float s=fract(q.y*(.42+f*.12)+uT*(2.3+h(id+f*9.)*1.2)+h(id*3.1+f)); float m=smoothstep(.5,.30,abs(fract(k)-.5)*(3.2-f*.4))*smoothstep(.86,1.,s)*step(.42,h(id*7.7+f)); c+=vec3(.55,.72,1.)*m*.55; al=max(al,m*uRain*.6); } }
        if(uEdge>.001){ float e=smoothstep(.62,1.35,length(p*vec2(.78,1.02))); c=mix(c,uEC*1.5,e*uEdge); al=max(al,e*uEdge); }
        if(uBar>.001){ float b=step(1.-uBar*.115,abs(p.y)); c=mix(c,vec3(0.),b); al=max(al,b); }
        gl_FragColor=vec4(c,al); }` })); this.fxq.renderOrder = 0; s.add(this.fxq);
    this.pool = Array.from({ length: 16 }, (_, i) => new Spr(s, 20 + i)); this.named = {};
    /* 保留玉 */
    const hm = () => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uT: { value: 0 }, c: { value: new THREE.Color(1, 1, 1) }, rb: { value: 0 }, a: { value: 0 }, pw: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'precision highp float; varying vec2 u; uniform vec3 c; uniform float uT,rb,a,pw; vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); } void main(){ float r=length(u)*1.55; vec3 k=rb>.5?hsv(uT*.5+atan(u.y,u.x)*.16)+.15:c; float z=sqrt(max(0.,1.-r*r)); float sw=sin(u.x*7.+uT*3.+sin(u.y*6.-uT*2.)*1.5)*.5+.5; vec3 q=k*(.28+.75*z*(.5+.5*sw))+vec3(1.)*exp(-length(u-vec2(-.24,.28))*9.)*.95+k*smoothstep(.72,1.,r)*1.3*step(r,1.); float m=smoothstep(1.02,.96,r); float gl=exp(-max(r-1.,0.)*(7.-pw*3.))*step(1.,r)*(.35+pw*.75)*smoothstep(1.52,1.15,r); float al=max(m,gl); if(r>1.) q=k*1.4; float ln=pow(max(0.,1.-abs(sin(atan(u.y,u.x)*2.5+uT*7.+sin(r*9.)*1.2))*1.6),6.)*pw*exp(-abs(r-1.08)*8.); q+=vec3(1.)*ln*1.6; al=max(al,ln); gl_FragColor=vec4(q,al*a); }' });
    this.holdM = Array.from({ length: 5 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hm()); m.renderOrder = 12; s.add(m); m.userData = { x: 0, s: 0, ts: 0, color: null, pop: 0 }; return m; });
    this.holdBase = new Spr(s, 10); this.holdVisible = true;
  }
  /* 保留の表示: cur=今まわっている分, list=待っている分 */
  setHolds(cur, list, side) {
    const all = [cur].concat(list); this.holdSide = side || 'left';
    this.holdM.forEach((m, i) => { const h = all[i], d = m.userData; if (h) { d.ts = 1; if (d.color !== h) { d.color = h; d.pop = 1; const u = m.material.uniforms, C = { white: 0xdfeaff, blue: 0x1a6aff, green: 0x18e060, purple: 0xa030ff, red: 0xff1e14, gold: 0xffb81a, rainbow: 0xffffff }[h]; u.c.value.copy(COL(C)); u.rb.value = h === 'rainbow' ? 1 : 0; u.pw.value = { white: 0, blue: 0.25, green: 0.45, purple: 0.7, red: 1, gold: 1.1, rainbow: 1.2 }[h]; } } else { d.ts = 0; d.color = null; } });
  }
  popHold(i, s) { const m = this.holdM[i]; if (m) m.userData.pop = s || 1.6; }
  /* 図柄の並べ方 */
  reelLayout(mode, now) {
    this.layout = mode; const R = this.reels, set = (i, x, y, s, a) => { R[i].tx = x; R[i].ty = y; R[i].ts = s; R[i].ta = a; if (now) { R[i].x = x; R[i].y = y; R[i].s = s; R[i].a = a; } };
    if (mode === 'normal') { set(0, -0.80, 0.08, 1, 1); set(1, 0, 0.08, 1, 1); set(2, 0.80, 0.08, 1, 1); }
    else if (mode === 'reach') { set(0, -0.86, 0.10, 1, 1); set(1, 0, 0.10, 1.04, 1); set(2, 0.86, 0.10, 1, 1); }
    else if (mode === 'corner') { set(0, -0.94, 0.58, 0.40, 1); set(1, 0, 0.8, 0.3, 0); set(2, 0.98, 0.58, 0.40, 1); }
    else if (mode === 'hide') { set(0, -1.06, 1.3, 0.4, 0); set(1, 0, 1.3, 0.4, 0); set(2, 1.06, 1.3, 0.4, 0); }
    else if (mode === 'rush') { set(0, -0.52, -0.40, 0.66, 1); set(1, 0, -0.40, 0.66, 1); set(2, 0.52, -0.40, 0.66, 1); }
    else if (mode === 'win') { set(0, -0.84, 0.06, 1.16, 1); set(1, 0, 0.06, 1.16, 1); set(2, 0.84, 0.06, 1.16, 1); }
    else if (mode === 'small') { set(0, 0.70, -0.70, 0.26, 0.9); set(1, 0.91, -0.70, 0.26, 0.9); set(2, 1.12, -0.70, 0.26, 0.9); }
  }
  setStage(k, dur, gold) { const u = this.bg.uniforms; if (gold !== undefined) u.uGold.value = gold; if (!dur) { u.uA.value = k; u.uMix.value = 0; this.stageMix = null; } else { if (this.stageMix) { u.uA.value = u.uB.value; } u.uB.value = k; u.uMix.value = 0.002; this.stageMix = { t: 0, d: dur, k }; } this.stage = k; }
  flash(hex, a, d) { this.flashC.copy(COL(hex)); this.flashA = Math.max(this.flashA, (a || 1) * (this.soft ? 0.35 : 1)); this.flashD = d || 3; }
  spr(tex, h, order, add) { let p = this.pool.find(q => !q.mesh.visible); if (!p) { p = this.pool[0]; p.hide(); } p.tag = null; p.mesh.renderOrder = order || 30; return p.set(tex, h, add); }
  text(str, style, h, fn, o) { return this.spr(makeText(str, style, o), h, (o && o.z) || 30).show(fn); }
  setNamed(name, str, style, h, x, y, o) { let q = this.named[name]; if (!q) q = this.named[name] = new Spr(this.oScene, (o && o.z) || 18); if (str === null) { q.hide(); q.key = null; return q; } if (q.key !== str + style) { const pop = q.key && o && o.pop; q.set(makeText(str, style, o), h); q.key = str + style; if (pop) q.pop = 1; } q.bx = x; q.by = y; q.al = o && o.align; q.fn = (s, t, dt) => { q.pop = Math.max(0, (q.pop || 0) - dt * 4); s.s = 1 + q.pop * 0.28; s.x = q.bx + (q.al === 'left' ? s.tw / 2 : q.al === 'right' ? -s.tw / 2 : 0); s.y = q.by; }; return q; }
  clearNamed() { for (const k in this.named) { this.named[k].hide(); this.named[k].key = null; } }
  clearPool() { this.pool.forEach(p => p.hide()); this.cut = null; }
  glow(i, pos, size, hex, k) { const g = this.glows[i]; if (!pos) { g.visible = false; return; } g.visible = true; g.position.copy(pos); g.scale.setScalar(size); g.material.color.copy(COL(hex)).multiplyScalar(k || 1); }
  beam(i, a, b, r, hex, k) { const m = this.beams[i]; if (!a) { m.visible = false; return; } m.visible = true; m.position.copy(a); const d = new V3().subVectors(b, a), L = d.length(); m.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); m.scale.set(r, L, r); const u = m.material.uniforms; u.c.value.copy(COL(hex)); u.k.value = k === undefined ? 1 : k; u.uT.value = this.time; u.L.value = L; }
  hideProps() { this.glows.forEach(g => g.visible = false); this.beams.forEach(b => b.visible = false); this.orb.visible = false; this.koi.visible = false; this.A.group.visible = this.B.group.visible = false; const f = this.fxq.material.uniforms; f.uFocus.value = f.uRain.value = f.uDark.value = f.uEdge.value = f.uBar.value = 0; this.focusT = 0; this.A.u.uDiss.value = this.B.u.uDiss.value = 0; this.A.u.uFlash.value = this.B.u.uFlash.value = 0; this.A.lookAt = this.B.lookAt = null; this.A.roll = this.B.roll = 0; this.camRoll = 0; }
  /* カットイン：別カメラで龍の顔を大写しにして、斜めの帯で割り込ませる */
  cutin(color, skin, word, dur) {
    if (!this.cutS) {
      this.cutS = new THREE.Scene(); this.cutCam = new THREE.PerspectiveCamera(24, LCD_ASPECT / 0.42, 0.1, 60); this.cutD = new Dragon('blue', 1); this.cutD.group.visible = true; this.cutS.add(this.cutD.group);
      this.cutBg = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, depthTest: false, depthWrite: false, uniforms: { uT: { value: 0 }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, rb: { value: 0 } }, fragmentShader: 'precision highp float; varying vec2 vUv; uniform float uT,rb; uniform vec3 c1,c2; float h(float n){return fract(sin(n*127.1)*43758.5453);} vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); } void main(){ float y=vUv.y*46.; float s=0.; for(int i=0;i<3;i++){ float f=float(i); float id=floor(y*(1.+f*.6)); float r=h(id+f*31.); s+=step(.45,r)*smoothstep(.6,.0,abs(fract(y*(1.+f*.6))-.5))*pow(fract(vUv.x*.6+uT*(1.6+r*2.6)+r),3.); } vec3 a=c1,b=c2; if(rb>.5){ a=hsv(vUv.x*.6-uT*.6)*.55; b=hsv(vUv.x*.6-uT*.6+.12)+.3; } vec3 c=mix(a,b,clamp(s*.55+(vUv.y-.5)*.3+.12,0.,1.2)); gl_FragColor=vec4(c,1.); }' });
      this.cutMat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { t: { value: null }, o: { value: 0 }, x: { value: 0 }, ec: { value: new THREE.Color() } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vUv; uniform sampler2D t; uniform float o,x; uniform vec3 ec; void main(){ float sk=(vUv.x-.5)*.26; float y=(vUv.y-.5-sk)*2.; float hh=o*.72; float a=smoothstep(hh,hh-.012,abs(y)); if(a<.003) discard; vec2 q=vec2(vUv.x+x, .5+y*.5/ .74); vec3 c=texture2D(t,clamp(q,vec2(.001),vec2(.999))).rgb; float e=smoothstep(hh-.10,hh-.055,abs(y)); c=mix(c,ec*(1.2+.8*sin(vUv.x*40.)),e*.9); c=mix(c,vec3(1.8),smoothstep(hh-.030,hh-.012,abs(y))); gl_FragColor=vec4(c,a); }' });
      this.cutMesh = new THREE.Mesh(new THREE.PlaneGeometry(LCD_ASPECT * 2.02, 1.10), this.cutMat); this.cutMesh.renderOrder = 40; this.oScene.add(this.cutMesh);
    }
    const P = { blue: [0x00124a, 0x40a0ff, 0x9ae0ff], green: [0x00301a, 0x30e080, 0xb0ffd0], red: [0x3a0004, 0xff3018, 0xffb090], gold: [0x5a2c00, 0xffc030, 0xfff0a0], rainbow: [0x000000, 0xffffff, 0xffffff] }[color], u = this.cutBg.uniforms; u.c1.value.copy(COL(P[0])); u.c2.value.copy(COL(P[1])).multiplyScalar(1.2); u.rb.value = color === 'rainbow' ? 1 : 0; this.cutMat.uniforms.ec.value.copy(COL(P[2]));
    this.cutD.setSkin(skin || 'blue'); this.cut = { t: 0, d: dur || 1.6, color }; if (word) { this.text(word, color === 'blue' ? 'blue' : color, 0.36, (s, t) => { const d = dur || 1.6; s.x = 0.50 + (1 - easeOut(range(t, 0.16, 0.4), 4)) * 1.8 - t * 0.05; s.y = -0.10 + 0.26 * s.x * 0.42; s.rot = 0.115; s.a = range(t, 0.12, 0.25) * (1 - range(t, d - 0.2, d)); s.mat.uniforms.uShine.value = -0.3 + (t - 0.35) * 2.4; return t < d; }, { z: 42, skew: 0.12, font: 'main' }); }
    this.flash(P[2], 0.55, 5);
  }
  renderCut(dt) {
    const c = this.cut; if (!c) { if (this.cutMesh) this.cutMesh.visible = false; return; }
    const D = this.cutD, t = c.t; D.u.uKey.value.set(0.5, 0.7, 0.8); D.u.uGlowAmt.value = 0.5; D.u.uRimPow.value = 2.1; D.update(dt, (s, o) => o.set(0, Math.sin(s * 0.5) * 0.25, -s), 0.16 + 0.10 * Math.sin(t * 9)); const z = 1.5 - t * 0.12; this.cutCam.position.set(3.1 - t * 0.10, 0.62, 1.75 + t * 0.14); this.cutCam.lookAt(0.0, 0.40, -0.62 + t * 0.05); this.cutBg.uniforms.uT.value = this.time;
    this.cutMat.uniforms.t.value = this.crt.texture; this.cutMat.uniforms.o.value = Math.min(easeOut(range(t, 0, 0.18), 3), 1 - easeIn(range(t, c.d - 0.16, c.d), 2)); this.cutMat.uniforms.x.value = 0.02 * t; this.cutMesh.visible = true;
    const r = this.r; r.setRenderTarget(this.crt); r.clear(); this.pass(this.cutBg, null); r.render(this.cutS, this.cutCam);
  }
  pass(mat, target) { this.quad.material = mat; if (target !== null && target !== undefined) this.r.setRenderTarget(target); this.r.render(this.qScene, this.quadCam); }
  update(dt) {
    this.time += dt; const u = this.bg.uniforms; u.uT.value = this.time; if (this.cut && (this.cut.t += dt) > this.cut.d) this.cut = null;
    if (this.stageMix) { const m = this.stageMix; m.t += dt; u.uMix.value = smooth(m.t / m.d); if (m.t >= m.d) { u.uA.value = m.k; u.uMix.value = 0; this.stageMix = null; } }
    const st = this.stageMix && u.uMix.value > 0.5 ? this.stageMix.k : u.uA.value; this.torii.visible = st === 0 && this.showTorii !== false;
    this.boltFlash = Math.max(0, this.boltFlash - dt * 4.5); u.uBolt.value = this.boltFlash;
    this.shake = Math.max(0, this.shake - dt * 1.6); const sh = this.shake * this.shake * 0.55, c = this.cam; c.fov = this.fov; c.position.copy(this.camPos).add(new V3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh * 0.4)); c.up.set(Math.sin(this.camRoll), Math.cos(this.camRoll), 0); c.lookAt(this.camAt); c.updateProjectionMatrix(); c.updateMatrixWorld();
    u.uInv.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).invert(); u.uCam.value.copy(c.position);
    this.fx.update(dt); this.sparks.update(dt); this.bolts.update(dt, c); this.reels.forEach(r => r.update(dt)); this.pool.forEach(p => p.apply(dt)); for (const k in this.named) this.named[k].apply(dt);
    const f = this.fxq.material.uniforms; f.uT.value = this.time; this.orb.material.uniforms.uT.value = this.time;
    this.holdM.forEach((m, i) => { const d = m.userData, q = 1 - Math.exp(-dt * 12); d.s = lerp(d.s, d.ts, q); d.pop = Math.max(0, d.pop - dt * 2.6); const rt = this.holdSide === 'right', x = rt ? (i ? 0.30 + i * 0.20 : 0.0) : (i ? -0.30 - i * 0.20 : 0.0); const big = i ? 0.21 : 0.29; m.position.set(x * (i ? 1 : 0), -0.84, 0); m.scale.setScalar(big * d.s * (1 + 0.55 * d.pop * d.pop) * 1.15); m.visible = this.holdVisible && d.s > 0.02; const U = m.material.uniforms; U.uT.value = this.time + i; U.a.value = 1; });
    if (this.koi.visible) { this.koiT += dt; this.koi.material.uniforms.uT.value = this.time; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new V3(), sc = new V3(); this.koiD.forEach((k, i) => { const t = (this.koiT - k.d) * k.v; p.set(-13 + t * 13.5 + k.x * 0.4, k.y + Math.sin(t * 2.4 + i) * 0.6 + t * 1.1 - 1.5, k.z + 2); e.set(-0.12 + Math.cos(t * 2.4 + i) * -0.2, Math.PI / 2, 0); q.setFromEuler(e); sc.setScalar(k.s * 1.5); M.compose(p, q, sc); this.koi.setMatrixAt(i, M); if (t > 0 && t < 2.1 && Math.random() < dt * 5) this.fx.emit({ x: p.x - 0.8, y: p.y, z: p.z, vx: -1.5, vy: 0.5, life: 0.6, s: 0.12, c: [0.5, 0.9, 1.4], star: Math.random() < 0.3 }); }); this.koi.instanceMatrix.needsUpdate = true; if (this.koiT > 3.4) this.koi.visible = false; }
    this.flashA = Math.max(0, this.flashA - dt * this.flashD); this.fade = lerp(this.fade, this.fadeT, 1 - Math.exp(-dt * this.fadeK)); this.aberr = Math.max(0, this.aberr - dt * 0.09);
  }
  render(dt) {
    const r = this.r, ac = r.autoClear, tm = r.toneMapping, cs = r.outputColorSpace; r.autoClear = false; r.toneMapping = THREE.NoToneMapping;
    this.renderCut(dt);
    r.setRenderTarget(this.rt); r.clear(); this.pass(this.bg, null); r.render(this.scene, this.cam); r.clearDepth(); r.render(this.rScene, this.rCam); r.clearDepth(); r.render(this.oScene, this.oCam);
    const B = this.mBright.uniforms, L = this.mBlur.uniforms; B.t.value = this.rt.texture; B.d.value.set(1 / this.w, 1 / this.h); this.pass(this.mBright, this.b1);
    const bl = (src, dst, x, y) => { L.t.value = src.texture; L.d.value.set(x / src.width, y / src.height); this.pass(this.mBlur, dst); }; bl(this.b1, this.b2, 1, 0); bl(this.b2, this.b1, 0, 1); bl(this.b1, this.b3, 1, 0); bl(this.b3, this.b4, 0, 1); bl(this.b4, this.b3, 1.6, 0); bl(this.b3, this.b4, 0, 1.6);
    const C = this.mComp.uniforms; C.t.value = this.rt.texture; C.b.value = this.b1.texture; C.b2.value = this.b4.texture; C.uAb.value = this.aberr; C.uFl.value = Math.min(1, this.flashA); C.uFc.value.copy(this.flashC); C.uFd.value = this.fade; C.uBl.value = this.bloomK; C.uDim.value = this.dim; this.pass(this.mComp, this.out);
    r.setRenderTarget(null); r.autoClear = ac; r.toneMapping = tm; r.outputColorSpace = cs;
  }
}

/* ============================================================
 * 08. 筐体（3D）  単位はmm。盤面が z=0、手前がプラス
 * ============================================================ */
const LCD_RECT = { x: 20, y: 42, w: 232, h: 232 / LCD_ASPECT, z: -44 };
const LCD_HOLE = [[-94, -24], [-94, 78], [-88, 104], [-74, 122], [-52, 131], [94, 131], [116, 122], [130, 104], [135, 78], [135, -18], [122, -34], [92, -45], [-64, -45]];
const CASE_CLEAN = CASE_OUTLINE.filter(p => !(p[0] <= -112.01));
const DECK = { push: { x: 0, y: -324, r: 47 }, handle: { x: 172, y: -352, r: 40 } };

/* 発光（LED）の色と動きをまとめて管理する */
const LED_GLSL = `
uniform float uLT, uLG; uniform vec3 uLA, uLB; uniform int uLP;
float lh(float n){ return fract(sin(n*91.7)*43758.5); }
vec3 lhsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }
vec3 ledC(float s){
  vec3 c; float t = uLT;
  if (uLP==0) c = mix(uLA*.35, uLA, .5+.5*sin(s*9.-t*1.7)) ;
  else if (uLP==1) { float f = fract(s*3.-t*1.9); c = mix(uLB*.25, uLA*1.5, pow(f,2.)*smoothstep(1.,.80,f)*1.25); }
  else if (uLP==2) { float f = step(.5,fract(t*4.5)); c = mix(uLA*1.5, uLB*.7, f); }
  else if (uLP==3) c = (lhsv(s*1.1-t*.75)*1.25+.12);
  else if (uLP==4) c = uLA*(.18+1.25*pow(.5+.5*sin(t*5.2),3.));
  else if (uLP==5) c = uLA*.04;
  else if (uLP==6) { float id = floor(s*34.), k = lh(id+floor(t*9.)); c = mix(uLA*.45, uLB*2., smoothstep(.72,1.,k)); }
  else { float d = abs(s*2.-1.); float f = fract(d*1.4-t*1.8); c = mix(uLB*.2, uLA*1.6, pow(f,2.4)*smoothstep(1.,.80,f)*1.25); }
  return c*uLG; }`;
class Led {
  constructor() { this.u = { uLT: { value: 0 }, uLG: { value: 1 }, uLA: { value: COL(0x3aa0ff) }, uLB: { value: COL(0xffffff) }, uLP: { value: 0 } }; this.avg = new THREE.Color(); this.boost = 0; this.over = null; this.set(0, 0x2a8cff, 0xffffff, 1); }
  set(p, a, b, g) { this.base = { p, a, b: b === undefined ? 0xffffff : b, g: g || 1 }; if (!this.over) this.apply(this.base); }
  /* 一時的に上書き（秒数が過ぎたら元に戻る） */
  burst(p, a, b, g, sec) { this.over = { p, a, b, g: g || 1.4, t: sec }; this.apply(this.over); }
  apply(o) { this.u.uLP.value = o.p; this.u.uLA.value.copy(COL(o.a)); this.u.uLB.value.copy(COL(o.b)); this.gain = o.g; }
  update(dt) {
    if (this.over) { this.over.t -= dt; if (this.over.t <= 0) { this.over = null; this.apply(this.base); } }
    this.boost = Math.max(0, this.boost - dt * 3); const u = this.u, t = (u.uLT.value += dt), p = u.uLP.value; u.uLG.value = this.gain * (1 + this.boost);
    let k = 0.6; const A = u.uLA.value, B = u.uLB.value; if (p === 2) { const f = (t * 4.5) % 1 < 0.5; this.avg.copy(f ? A : B).multiplyScalar(f ? 1.2 : 0.5); } else if (p === 3) this.avg.setHSL((t * 0.75) % 1, 1, 0.6); else { if (p === 4) k = 0.15 + Math.pow(0.5 + 0.5 * Math.sin(t * 5.2), 3); if (p === 5) k = 0.03; this.avg.copy(A).multiplyScalar(k); }
    this.avg.multiplyScalar(u.uLG.value);
  }
}

function shapeOf(pts) { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath(); return s; }
/* 角を丸めた多角形 */
function roundPoly(pts, r) {
  const s = new THREE.Shape(), n = pts.length;
  for (let i = 0; i < n; i++) { const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n]; const a = [p[0] - c[0], p[1] - c[1]], b = [q[0] - c[0], q[1] - c[1]], la = Math.hypot(...a), lb = Math.hypot(...b), k = Math.min(r, la * 0.45, lb * 0.45); const s1 = [c[0] + a[0] / la * k, c[1] + a[1] / la * k], s2 = [c[0] + b[0] / lb * k, c[1] + b[1] / lb * k]; i ? s.lineTo(...s1) : s.moveTo(...s1); s.quadraticCurveTo(c[0], c[1], s2[0], s2[1]); }
  s.closePath(); return s;
}
/* 線に沿って立つ帯（レールなど） */
function wallGeo(pts, z0, z1, th) {
  const p = [], ix = []; const n = pts.length;
  for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; const x = pts[i][0], y = pts[i][1], h = th / 2; p.push(x - nx * h, y - ny * h, z0, x - nx * h, y - ny * h, z1, x + nx * h, y + ny * h, z1, x + nx * h, y + ny * h, z0); }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 3; k++) { const a = i * 4 + k, b = a + 1, c = a + 4, d = b + 4; ix.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const ng = g.toNonIndexed(); ng.computeVertexNormals(); return ng;
}
function tubeAlong(pts, r, closed, seg) { const c = new THREE.CatmullRomCurve3(pts.map(p => new V3(p[0], p[1], p[2] || 0)), closed, 'catmullrom', 0.2); return new THREE.TubeGeometry(c, seg || pts.length * 5, r, 7, closed); }
/* いくつかの形を1つにまとめる（描画回数を減らす） */
function mergeGeos(list) {
  const pos = [], nor = [], uv = []; let any = false;
  for (const [g0, m] of list) { let g = g0.index ? g0.toNonIndexed() : g0.clone(); if (!g.attributes.normal) g.computeVertexNormals(); if (m) g.applyMatrix4(m); pos.push(g.attributes.position.array); nor.push(g.attributes.normal.array); uv.push(g.attributes.uv ? g.attributes.uv.array : new Float32Array(g.attributes.position.count * 2)); any = true; }
  const cat = (a) => { let n = 0; a.forEach(x => n += x.length); const o = new Float32Array(n); n = 0; a.forEach(x => { o.set(x, n); n += x.length; }); return o; };
  const g = new THREE.BufferGeometry(); if (any) { g.setAttribute('position', new THREE.BufferAttribute(cat(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(cat(nor), 3)); g.setAttribute('uv', new THREE.BufferAttribute(cat(uv), 2)); } return g;
}
const MAT4 = (x, y, z, rx, ry, rz, s) => new THREE.Matrix4().compose(new V3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), Array.isArray(s) ? new V3(...s) : new V3(s || 1, s || 1, s || 1));

/* ---- 盤面の絵（セル） ---- */
function paintBoard(board) {
  const X0 = -226, Y0 = -244, SW = 452, SH = 468, K = 4, W = SW * K, H = SH * K; const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const nx = 226, ny = 234, sm = document.createElement('canvas'); sm.width = nx; sm.height = ny; const sg = sm.getContext('2d'), im = sg.createImageData(nx, ny);
  const hs = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }, ns = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, k = y - j; f = f * f * (3 - 2 * f); k = k * k * (3 - 2 * k); return lerp(lerp(hs(i, j), hs(i + 1, j), f), lerp(hs(i, j + 1), hs(i + 1, j + 1), f), k); }, fb = (x, y) => { let a = 0.5, s = 0; for (let o = 0; o < 5; o++) { s += a * ns(x, y); const t = x * 1.62 + y * 1.21; y = -x * 1.21 + y * 1.62; x = t; a *= 0.5; } return s; };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = i / 34, y = j / 34, w = fb(x * 0.8 + 3, y * 0.8), f = fb(x + w * 1.9, y + w * 1.6), q = fb(x + w * 1.9 + 0.16, y + w * 1.6 - 0.14), l = clamp((f - q) * 3.4 + 0.42, 0, 1), v = j / ny, u = i / nx; const o = (j * nx + i) * 4, d = smooth(range(f, 0.28, 0.72)); const right = smooth(range(u, 0.62, 0.9)); const A = [6 + right * 16, 14, 44 + right * 12], B = [58 + right * 90, 120 - right * 30, 214 + right * 6]; for (let c = 0; c < 3; c++) im.data[o + c] = clamp(lerp(A[c], B[c], l * d) * (0.62 + 0.5 * (1 - v)), 0, 255); im.data[o + 3] = 255; }
  sg.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, W, H);
  const P = (x, y) => [(x - X0) * K, (SH - (y - Y0)) * K]; const at = (x, y) => { const p = P(x, y); g.translate(p[0], p[1]); };
  /* 青海波 */
  g.save(); g.beginPath(); { const p = []; for (let x = -226; x <= 226; x += 4) p.push(P(x, -104 + 12 * Math.sin(x * 0.045 + 1) + 7 * Math.sin(x * 0.11))); g.moveTo(...p[0]); p.forEach(q => g.lineTo(...q)); g.lineTo(W, H); g.lineTo(0, H); g.closePath(); } g.clip();
  { const gr = g.createLinearGradient(0, P(0, -90)[1], 0, H); gr.addColorStop(0, '#071f5c'); gr.addColorStop(0.5, '#040f34'); gr.addColorStop(1, '#02061a'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  for (let r = 0; r < 15; r++) for (let c = -1; c < 15; c++) { const [x, y] = P(-226 + c * 34 + (r % 2) * 17, -96 - r * 10.5); for (let k = 5; k >= 1; k--) { g.beginPath(); g.arc(x, y + 17 * K, k * 3.4 * K, Math.PI, 0); const dk = 1 - r / 17; g.fillStyle = k % 2 ? `rgb(${5 + 3 * dk | 0},${14 + 14 * dk | 0},${46 + 34 * dk | 0})` : `rgb(${6 + 5 * dk | 0},${20 + 22 * dk | 0},${62 + 46 * dk | 0})`; g.fill(); g.lineWidth = 1.1 * K / 2; g.strokeStyle = k === 5 ? `rgba(226,180,90,${0.30 + 0.35 * dk})` : `rgba(130,180,255,${0.10 + 0.12 * dk})`; g.stroke(); } } g.restore();
  g.save(); g.lineWidth = 5; g.strokeStyle = 'rgba(255,214,120,.85)'; g.shadowColor = '#ffb030'; g.shadowBlur = 16; g.beginPath(); for (let x = -226; x <= 226; x += 4) { const q = P(x, -104 + 12 * Math.sin(x * 0.045 + 1) + 7 * Math.sin(x * 0.11)); x === -226 ? g.moveTo(...q) : g.lineTo(...q); } g.stroke(); g.restore();
  /* 稲妻 */
  let sd = 11; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const bolt = (x, y, a, len, w, dep) => { const pts = [[x, y]]; let l = 0; while (l < len) { const st = 7 + R() * 9; a += (R() - 0.5) * 1.15; x += Math.cos(a) * st; y += Math.sin(a) * st; a = a * 0.86 + (-1.35) * 0.14; pts.push([x, y]); l += st; if (dep > 0 && R() < 0.24) bolt(x, y, a + (R() - 0.5) * 1.8, len * 0.38, w * 0.5, dep - 1); } for (const [lw, col, bl] of [[w * 3.2, 'rgba(60,140,255,.28)', 46], [w * 1.2, 'rgba(150,220,255,.9)', 22], [w * 0.5, '#ffffff', 6]]) { g.save(); g.shadowColor = '#4aa8ff'; g.shadowBlur = bl; g.strokeStyle = col; g.lineWidth = lw * K; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => { const q = P(...p); i ? g.lineTo(...q) : g.moveTo(...q); }); g.stroke(); g.restore(); } };
  bolt(-150, 176, -1.5, 190, 1.5, 2); bolt(196, 118, -1.7, 150, 1.4, 2); bolt(-196, 60, -1.2, 130, 1.0, 1); bolt(168, -20, -1.4, 120, 1.0, 1);
  /* 縦書きのロゴ */
  const logo = (ch, x, y, s) => { g.save(); at(x, y); g.font = Math.round(s * K) + 'px ' + FONT_MAIN; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.shadowColor = 'rgba(90,190,255,1)'; g.shadowBlur = 40; g.strokeStyle = '#02040e'; g.lineWidth = 7 * K; g.strokeText(ch, 0, 0); g.shadowBlur = 0; g.strokeStyle = '#ffe6a0'; g.lineWidth = 2.6 * K; g.strokeText(ch, 0, 0); const h = s * K * 0.5, gr = g.createLinearGradient(-h, -h, h, h); [['#ffffff', 0], ['#7fe6ff', 0.24], ['#2a7cff', 0.46], ['#c9a0ff', 0.6], ['#8affff', 0.78], ['#1a50d8', 1]].forEach(e => gr.addColorStop(e[1], e[0])); g.fillStyle = gr; g.fillText(ch, 0, 0); g.restore(); };
  logo('龍', -156, 60, 62); logo('哮', -156, -4, 62);
  /* 下の飾り板：釘のない場所に機種名を入れる */
  g.save(); at(0, -189); { const W2 = 74 * K, H2 = 15 * K, pl = (e) => { g.beginPath(); g.moveTo(-W2 - e, 0); g.quadraticCurveTo(-W2 * 0.82, -H2 - e, -W2 * 0.55, -H2 - e); g.lineTo(W2 * 0.55, -H2 - e); g.quadraticCurveTo(W2 * 0.82, -H2 - e, W2 + e, 0); g.quadraticCurveTo(W2 * 0.82, H2 + e, W2 * 0.55, H2 + e); g.lineTo(-W2 * 0.55, H2 + e); g.quadraticCurveTo(-W2 * 0.82, H2 + e, -W2 - e, 0); g.closePath(); }; g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 30; pl(5 * K / 2); { const q = g.createLinearGradient(0, -H2, 0, H2); [['#fff2b8', 0], ['#c98a24', 0.35], ['#6a3c06', 0.6], ['#ffd978', 1]].forEach(e => q.addColorStop(e[1], e[0])); g.fillStyle = q; } g.fill(); g.shadowBlur = 0; pl(0); { const q = g.createLinearGradient(0, -H2, 0, H2); q.addColorStop(0, '#0c1c58'); q.addColorStop(0.5, '#040a26'); q.addColorStop(1, '#0a1748'); g.fillStyle = q; } g.fill(); }
  g.font = 19 * K + 'px ' + FONT_MAIN; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = '#1a0a00'; g.lineWidth = 4.4 * K; g.strokeText('龍哮RUSH', 0, K); { const q = g.createLinearGradient(0, -10 * K, 0, 10 * K); [['#fffbe0', 0], ['#ffcf50', 0.45], ['#a85a08', 0.56], ['#ffe08a', 1]].forEach(e => q.addColorStop(e[1], e[0])); g.fillStyle = q; } g.fillText('龍哮RUSH', 0, K); g.restore();
  /* 右打ちルートの絵：下向きの矢羽根と文字 */
  g.save(); for (let i = 0; i < 5; i++) { const y = 84 - i * 9, a = 0.75 - i * 0.12; g.strokeStyle = `rgba(255,176,70,${a})`; g.shadowColor = '#ff7a20'; g.shadowBlur = 18; g.lineWidth = 2.6 * K; g.lineJoin = 'miter'; g.beginPath(); const x = 184 + (i > 2 ? 2 : 0); g.moveTo(...P(x - 9, y + 4)); g.lineTo(...P(x, y - 4)); g.lineTo(...P(x + 9, y + 4)); g.stroke(); } g.restore();
  g.save(); at(163, 2); g.font = 12.5 * K + 'px ' + FONT_MAIN; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; ['右', '打', 'ち'].forEach((c, i) => { g.strokeStyle = '#1a0010'; g.lineWidth = 3.4 * K; g.strokeText(c, 0, (i - 1) * 13 * K); g.fillStyle = '#ffe27a'; g.fillText(c, 0, (i - 1) * 13 * K); }); g.restore();
  /* 枠ぎわの影 */
  g.save(); g.shadowColor = 'rgba(0,0,10,1)'; g.shadowBlur = 70; g.fillStyle = '#000'; for (let k = 0; k < 2; k++) { g.beginPath(); CASE_CLEAN.forEach((p, i) => { const q = P(...p); i ? g.lineTo(...q) : g.moveTo(...q); }); g.closePath(); g.fill(); } g.restore();
  { g.save(); g.shadowColor = 'rgba(0,0,10,.95)'; g.shadowBlur = 60; g.lineWidth = 12 * K; g.strokeStyle = 'rgba(0,0,8,.9)'; const b = boundaryPath(0, 360, -8, 3); g.beginPath(); b.forEach((p, i) => { const q = P(...p); i ? g.lineTo(...q) : g.moveTo(...q); }); g.closePath(); g.stroke(); g.restore(); }
  /* 釘の影 */
  g.save(); g.lineCap = 'round'; for (const n of board.nails) { const a = P(n.x, n.y), b = P(n.x + 4.6, n.y - 7.4); const gr = g.createLinearGradient(...a, ...b); gr.addColorStop(0, 'rgba(0,0,12,.85)'); gr.addColorStop(1, 'rgba(0,0,12,.22)'); g.strokeStyle = gr; g.lineWidth = 2.3 * K; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.fillStyle = 'rgba(0,0,12,.30)'; g.beginPath(); g.arc(b[0], b[1], 2.5 * K, 0, 7); g.fill(); } g.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData = { X0, Y0, SW, SH }; return t;
}
/* 小さなラベル板 */
function labelTex(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

let HEAD_POSE = [0.24, -0.62, 0.06];

class Cabinet {
  constructor(renderer, board, lcdTexture) {
    this.r = renderer; this.scene = new THREE.Scene(); this.led = new Led(); this.time = 0; this.drop = 0; this.dropT = 0; this.jaw = 0.05; this.jawT = 0.05; this.eye = 0.3; this.eyeC = new THREE.Color(1.9, 1.1, 0.25); this.headShake = 0; this.power = 0; this.pushGlow = 0; this.pushMode = 'off'; this.pushDown = 0; this.rumble = 0;
    this.buildEnv(); this.mats(); this.buildBoardMesh(board); this.buildRails(board); this.buildCase(board, lcdTexture); this.buildNails(board); this.buildParts(board); this.buildFrame(); this.buildDeck(); this.buildLights(); this.buildBalls();
    this.cam = new THREE.PerspectiveCamera(20, 0.5, 300, 4200); this.camX = 0; this.camY = 0; this.zoom = 0;
  }
  /* ホールの照明を写し込むための環境。玉だけは明るめの専用のものを使う */
  buildEnv() {
    const make = (ball) => {
      const s = new THREE.Scene(), box = (x, y, z, w, h, d, c, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
      s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { k: { value: ball ? 1 : 0 } }, vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 p; uniform float k; void main(){ float h=p.y; vec3 a=mix(vec3(.05,.06,.10), vec3(.34,.40,.52), smoothstep(-.2,.9,h)); a=mix(a, vec3(.03,.03,.06), smoothstep(.02,-.25,h)); vec3 b=mix(vec3(.30,.34,.44), vec3(1.05,1.08,1.18), smoothstep(-.05,.75,h)); b=mix(b, vec3(.04,.05,.11), smoothstep(.06,-.22,h)); b+=vec3(.16,.26,.55)*smoothstep(-.45,-1.,h); b*=.86+.28*step(.0,sin(p.x*5.+1.)); gl_FragColor=vec4(mix(a,b,k),1.); }' })));
      box(0, 9, 4, 13, 0.2, 1.6, 0xffffff, 10); box(0, 9, 9, 13, 0.2, 1.4, 0xfff2dd, 8); box(-9, 3, 7, 0.3, 8, 2.0, 0x9fd0ff, 7); box(9, 3, 7, 0.3, 8, 2.0, 0xffd0a0, 6); box(0, 2.5, 13, 6, 3.2, 0.3, 0xffffff, ball ? 3.4 : 2.6); box(-5, -6, 9, 6, 0.3, 3, 0x3050a0, 1.8); box(6, -7, 8, 5, 0.3, 3, 0x803050, 1.6);
      const pm = new THREE.PMREMGenerator(this.r), t = pm.fromScene(s, 0.015, 0.1, 60).texture; pm.dispose(); return t;
    };
    this.env = make(false); this.envBall = make(true); this.scene.environment = this.env;
  }
  mats() {
    const M = (c, m, r, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, metalness: m, roughness: r, envMapIntensity: 1 }, o || {}));
    this.m = { brass: M(0xe0a83c, 1, 0.24, { envMapIntensity: 1.25 }), steel: M(0xcfd6e0, 1, 0.22), chrome: M(0xffffff, 1, 0.07, { envMapIntensity: 1.5 }), gold: M(0xf0b43a, 1, 0.20, { envMapIntensity: 1.3 }), gun: M(0x28304a, 0.85, 0.34), black: M(0x0b0d14, 0.35, 0.42), blue: M(0x0e2f86, 0.9, 0.28, { envMapIntensity: 1.2 }), navy: M(0x0a1638, 0.75, 0.36), rubber: M(0x15161c, 0, 0.75), acr: M(0xbfe2ff, 0.1, 0.06, { transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }), acrB: M(0x5ab4ff, 0.1, 0.10, { transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide }), white: M(0xe8eefc, 0.2, 0.3), pearl: M(0xc4d2ea, 0.65, 0.22, { envMapIntensity: 1.1 }), carbon: M(0x10131d, 0.5, 0.36), red: M(0xc01020, 0.4, 0.28) };
  }
  /* LEDで光る素材。sFn: 位置から0〜1の番号を作る式 */
  ledMat(sFn, extra, opt) {
    return new THREE.ShaderMaterial(Object.assign({ uniforms: Object.assign({ uK: { value: 1 } }, this.led.u), vertexShader: 'varying vec3 vP,vN,vV; varying vec2 vUv; void main(){ vUv=uv; vP=position; vN=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(position,1.); vV=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'precision highp float; varying vec3 vP,vN,vV; varying vec2 vUv; uniform float uK;' + LED_GLSL + 'float h2(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } void main(){ vec3 N=normalize(vN), V=normalize(vV); float s=' + sFn + '; vec3 c=ledC(s); float f=pow(1.-abs(dot(N,V)),1.6); vec3 o=c; ' + (extra || '') + ' o*=uK; o=o/(1.+o*.42); gl_FragColor=vec4(pow(max(o,0.),vec3(1./2.2)),1.); }' }, opt || {}));
  }
  /* 光沢のある樹脂の中でLEDが光っている素材 */
  ledStd(o, sFn, em) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ color: 0x9cc4f0, metalness: 0.1, roughness: 0.14, envMapIntensity: 1.2 }, o || {}));
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, this.led.u); sh.vertexShader = 'varying vec3 vLP; varying vec2 vLU;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLP=position; vLU=uv;'); if (!/attribute vec2 uv;/.test(sh.vertexShader)) sh.vertexShader = sh.vertexShader; sh.fragmentShader = 'varying vec3 vLP; varying vec2 vLU;' + LED_GLSL + '\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { vec3 c=ledC(' + sFn + '); vec3 e=c; ' + (em || '') + ' totalEmissiveRadiance+=e; }'); };
    m.customProgramCacheKey = () => sFn + (em || ''); return m;
  }
  buildBoardMesh(board) {
    const out = boundaryPath(0, 359, -4, 3), sh = shapeOf(out); sh.holes.push(shapeOf(CASE_CLEAN.map(p => [p[0] * 0.985, p[1] * 0.985])));
    const g = new THREE.ShapeGeometry(sh), t = this.boardTex = paintBoard(board), d = t.userData, p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - d.X0) / d.SW, (p.getY(i) - d.Y0) / d.SH);
    this.boardMat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.55, metalness: 0.25, roughness: 0.42 }); this.scene.add(new THREE.Mesh(g, this.boardMat));
    const inb = new THREE.Mesh(new THREE.PlaneGeometry(470, 480), new THREE.MeshBasicMaterial({ color: 0x010206 })); inb.position.set(0, -4, -60); this.scene.add(inb);
const back = this.hall = new THREE.Mesh(new THREE.PlaneGeometry(5200, 2600), new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color(0, 0, 0) } }, vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `precision highp float; varying vec2 p; uniform float uT; uniform vec3 uC; float h(vec2 q){ return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec3 c=mix(vec3(.003,.005,.014), vec3(.010,.014,.038), smoothstep(-900.,900.,p.y)); c+=uC*.022*exp(-length(p*vec2(.8,1.))*.0022);
        for(int k=0;k<3;k++){ float f=float(k), s=150.+f*95.; vec2 q=p/s+vec2(f*3.7,f*1.9), i=floor(q), g=fract(q)-.5; vec2 o=(vec2(h(i+f),h(i+f+5.))-.5)*.5; float r=.10+.22*h(i+9.+f), d=length(g-o); float a=smoothstep(r,r-.035,d)*(.55+.45*smoothstep(r*.5,r,d))*step(.55,h(i+3.+f)); float z=h(i+17.+f); vec3 e=z<.3?vec3(.20,.45,1.):z<.5?vec3(1.,.45,.15):z<.7?vec3(1.,.20,.40):z<.85?vec3(.30,.85,1.):vec3(1.,.80,.50); c+=e*a*(.016+.028*h(i+23.))*(.8+.2*sin(uT*.7+z*30.)); }
        gl_FragColor=vec4(pow(c,vec3(1./2.2)),1.); }` })); back.position.set(0, 0, -330); this.scene.add(back);
  }
  buildRails(b) {
    const outer = boundaryPath(246, 27, -0.9, 1.5), inner = b.inner; this.scene.add(new THREE.Mesh(mergeGeos([[wallGeo(outer, 0, 15, 1.4)], [wallGeo(inner, 0, 14, 1.2)], [wallGeo(b.rightWall.map(p => p), 0, 14, 1.4)]]), this.m.steel));
    const f = b.segs.find(s => s.tag === 'gomu'); this.scene.add(new THREE.Mesh(wallGeo([[f.x1, f.y1], [f.x2, f.y2]], 0, 13, 4), this.m.rubber));
    const fl = b.flap; this.flap = new THREE.Mesh(wallGeo([[fl.x1, fl.y1], [fl.x2, fl.y2]], 1, 12, 0.7), this.m.gold); this.scene.add(this.flap);
  }
  buildCase(board, lcdTexture) {
    const s = this.scene, ring = roundPoly(CASE_CLEAN, 5); ring.holes.push(new THREE.Path(roundPoly(LCD_HOLE, 9).getPoints(8).reverse()));
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: 26, bevelEnabled: true, bevelThickness: 3, bevelSize: 1.6, bevelOffset: -1.6, bevelSegments: 2, curveSegments: 8 }), this.m.gun); body.position.z = -16; s.add(body);
    /* 金の縁取り */
    const trim = []; trim.push([tubeAlong(LCD_HOLE.map(p => [p[0], p[1], 13]), 1.7, true, 160)], [tubeAlong(CASE_CLEAN.map(p => [p[0] * 0.982 + 0.3, p[1] * 0.985, 13]), 1.3, true, 200)]);
    /* 縁に並ぶ龍のうろこ */
    const sc = new THREE.Shape(); sc.moveTo(0, 6.4); sc.quadraticCurveTo(5.4, 3.4, 4.6, -2.4); sc.quadraticCurveTo(2.6, -5.6, 0, -7); sc.quadraticCurveTo(-2.6, -5.6, -4.6, -2.4); sc.quadraticCurveTo(-5.4, 3.4, 0, 6.4); const sg = new THREE.ExtrudeGeometry(sc, { depth: 0.6, bevelEnabled: true, bevelThickness: 1.4, bevelSize: 1.2, bevelSegments: 2, curveSegments: 5 });
    const inP = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i][1] > y) !== (pts[j][1] > y) && x < (pts[j][0] - pts[i][0]) * (y - pts[i][1]) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c; return c; };
    const grow = (pts, k, cx, cy) => pts.map(p => [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k]); const oC = grow(CASE_CLEAN, 0.975, 18, 45), iC = grow(LCD_HOLE, 1.022, 20, 43), sm = [], sb = [];
    for (let r = -16; r < 34; r++) for (let q = -16; q < 24; q++) { const x = q * 9.4 + (r % 2 ? 4.7 : 0), y = r * 6.8; if (!inP(oC, x, y) || inP(iC, x, y) || (y < -40 && Math.abs(x) < 118)) continue; const a = Math.atan2(y - 45, x - 18) - Math.PI / 2; (hsh(q, r) > 0.80 ? sb : sm).push([sg, MAT4(x, y, 12.2, -0.30, 0, a * 0.0 + (y > 100 ? a * 0.6 : 0), 0.95)]); }
    function hsh(a, b) { const v = Math.sin(a * 12.9 + b * 78.2) * 43758.5; return v - Math.floor(v); }
    s.add(new THREE.Mesh(mergeGeos(sm), this.m.blue)); s.add(new THREE.Mesh(mergeGeos(sb.concat(trim)), this.m.gold));
    /* 液晶の内側のLEDライン */
    const inner = grow(LCD_HOLE, 0.985, 20, 43); this.lcdLed = new THREE.Mesh(tubeAlong(inner.map(p => [p[0], p[1], 6]), 1.5, true, 200), this.ledMat('atan(vP.y-43.,vP.x-20.)/6.2831853+.5', 'o=c*(.9+.6*(1.-f));')); s.add(this.lcdLed);
    /* 液晶パネル */
    this.lcdMat = new THREE.ShaderMaterial({ uniforms: { t: { value: lcdTexture }, uB: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 v; uniform sampler2D t; uniform float uB; void main(){ gl_FragColor=vec4(texture2D(t,v).rgb*uB,1.); }' });
    this.lcd = new THREE.Mesh(new THREE.PlaneGeometry(LCD_RECT.w, LCD_RECT.h), this.lcdMat); this.lcd.position.set(LCD_RECT.x, LCD_RECT.y, LCD_RECT.z); s.add(this.lcd);
    /* ステージ：透明な受け皿。奥の床・手前の壁・ふちの光で厚みを出す */
    const sp = board.stagePts.filter(q => q[0] < 67), strip = (y0, y1, z0, z1, frag, ro) => { const P = [], U = [], I = []; sp.forEach((q, i) => { const u = (q[0] + 98) / 165; P.push(q[0], q[1] + y0, z0, q[0], q[1] + y1, z1); U.push(u, 0, u, 1); if (i) { const a = (i - 1) * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.led.u, vertexShader: 'varying vec2 vU; varying vec3 vP; void main(){ vU=uv; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vU; varying vec3 vP;' + LED_GLSL + 'void main(){ float v=vU.y; vec3 led=ledC(vU.x); float mid=exp(-vP.x*vP.x*.02); ' + frag + ' }' })); m.renderOrder = ro; s.add(m); return m; };
    strip(-0.6, 6.4, 13, 12.2, 'vec3 c=mix(vec3(.50,.72,.98),vec3(.05,.14,.42),smoothstep(0.,1.,v)); c+=vec3(.35)*smoothstep(.06,.0,abs(fract((vP.x+v*9.)*.036)-.5)-.10)*(1.-v); c+=mid*vec3(.55,.75,1.)*(1.-v)*.7; float e=smoothstep(.86,.95,v); c=mix(c,vec3(.80,.92,1.),e); gl_FragColor=vec4(c+led*.06, .86);', 2);
    strip(-6.4, 0.6, 27, 27, 'float t=smoothstep(.88,.97,v), b=smoothstep(.12,.03,v); vec3 c=vec3(.34,.58,.95)+vec3(.55)*pow(max(0.,sin(vP.x*.21+v*2.4)),14.); float a=.24+.20*pow(max(0.,sin(vP.x*.21+v*2.4)),14.); c=mix(c,vec3(.95,.99,1.),t); a=mix(a,.95,t); vec3 lc=led*1.2+vec3(.25,.40,.62); c=mix(c,lc/(1.+lc*.35),b); a=max(a,b*.95); a+=mid*.18; gl_FragColor=vec4(c,a);', 4);
    /* ワープの入口 */
    { const o = [[-117, 1], [-117, 25], [-113, 31], [-104, 31], [-100, 25], [-100, 1]], g = new THREE.ShapeGeometry(roundPoly(o, 3)); const m = new THREE.Mesh(g, this.ledMat('.3', 'float q=clamp((vP.y-1.)/30.,0.,1.); float r=abs(vP.x+108.5)/8.5; float w=.5+.5*sin(q*22.+uLT*7.); o=vec3(.004,.012,.05)+c*(.10+.50*w*w)*(1.-r*r*.7)*.8;')); m.position.z = 15.2; s.add(m); s.add(new THREE.Mesh(tubeAlong(o.concat([o[0]]).map(q => [q[0], q[1], 15.8]), 1.2, false, 80), this.m.gold)); const w = new THREE.Mesh(new THREE.PlaneGeometry(17, 6.4), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: labelTex(204, 77, (c, W, H) => { c.fillStyle = '#04103a'; c.fillRect(0, 0, W, H); c.strokeStyle = '#ffd870'; c.lineWidth = 6; c.strokeRect(3, 3, W - 6, H - 6); c.font = 'italic 900 52px sans-serif'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('WARP', W / 2, 57, W - 24); }) })); w.position.set(-108.5, 36, 16.6); s.add(w); }
    /* ヘソ上の雷晶（青い結晶の花） */
    const cr = [], gem = (l, w, d) => { const g = new THREE.BufferGeometry(), P = [[0, 0, 0], [w, l * 0.42, 0], [0, l, 0], [-w, l * 0.42, 0], [0, l * 0.36, d], [0, l * 0.36, -d * 0.3]], F = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [1, 0, 5], [2, 1, 5], [3, 2, 5], [0, 3, 5]], p = []; F.forEach(f => f.forEach(i => p.push(...P[i]))); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };
    for (let k = 0; k < 3; k++) for (let i = 0; i < 9 - k; i++) { const t = (i / (8 - k) - 0.5) * 2, a = -t * (1.35 - k * 0.16); cr.push([gem(26 - k * 6 - Math.abs(t) * 3, 5.4 - k * 0.6, 4.5), MAT4(t * (13 - k * 3), -90 + k * 1.6 + Math.abs(t) * 2.4, 13 + k * 3, 0, 0, a)]); }
    this.crystal = new THREE.Mesh(mergeGeos(cr), this.ledStd({ color: 0x5aa8ff, flatShading: true, roughness: 0.08, metalness: 0.0, envMapIntensity: 1.6 }, 'vLP.x*.014+.5', 'e=c*(.30+.75*smoothstep(-92.,-66.,vLP.y));')); s.add(this.crystal);
    /* 液晶の下の半透明パネル */
    { const pl = roundPoly([[-64, -47], [92, -47], [122, -37], [135, -30], [135, -54], [120, -50], [42, -67], [26, -80], [-26, -80], [-42, -67], [-100, -33], [-95, -27]], 3); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(pl, { depth: 2, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 0.8, bevelSegments: 2 }), this.ledStd({ color: 0xffffff, map: this.filigree(), roughness: 0.24, metalness: 0.55 }, 'vLP.x*.006+.5', 'e=c*.10;')); { const g = m.geometry, q = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < q.count; i++) u.setXY(i, (q.getX(i) + 104) / 240, (q.getY(i) + 82) / 57); } m.position.z = 11; s.add(m); }
    /* 上の龍頭役物 */
    this.buildHead();
  }
  /* 液晶の下の板の飾り模様（銀の雲と金の線） */
  filigree() {
    return labelTex(1200, 285, (g, W, H) => { const b = g.createLinearGradient(0, 0, 0, H); b.addColorStop(0, '#0c1f5e'); b.addColorStop(1, '#040a28'); g.fillStyle = b; g.fillRect(0, 0, W, H); const curl = (x, y, r, d, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * 5.2, q = r * (1 - t * 0.88); const X = x + d * Math.cos(a) * q, Y = y + Math.sin(a) * q; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.stroke(); };
      let sd = 9; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }; g.lineCap = 'round'; for (let i = 0; i < 190; i++) { const x = R() * W, y = 10 + R() * H * 0.94, r = 14 + R() * 30, d = R() < 0.5 ? -1 : 1; curl(x + 3, y + 4, r, d, 'rgba(0,0,20,.55)', 9); curl(x, y, r, d, i % 4 ? 'rgba(120,160,240,.42)' : 'rgba(255,205,96,.55)', 4); } g.strokeStyle = 'rgba(255,214,120,.9)'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6); });
  }
  buildHead() {
    const g = dragonHeadGeometry(), n = g.attributes.position.count, col = new Float32Array(n * 3), k = g.attributes.aKind, uv = g.attributes.uv, C = { s: new THREE.Color(0x38b4f4).convertSRGBToLinear(), b: new THREE.Color(0xffd27a).convertSRGBToLinear(), g: new THREE.Color(0xffc24a).convertSRGBToLinear(), m: new THREE.Color(0x1846c8).convertSRGBToLinear(), m2: new THREE.Color(0xe8f8ff).convertSRGBToLinear(), r: new THREE.Color(0xb01018).convertSRGBToLinear(), e: new THREE.Color(0, 0, 0) }, t = new THREE.Color();
    for (let i = 0; i < n; i++) { const q = Math.floor(k.getX(i) + 0.5); if (q === 0) t.copy(C.s).lerp(C.g, clamp(k.getX(i) / 0.4, 0, 1)); else if (q === 1) t.copy(C.b); else if (q === 2) t.copy(C.m).lerp(C.m2, uv.getY(i)); else if (q === 3) t.copy(C.r); else t.copy(C.e); col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b; }
    const hg = g.clone(); hg.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.92, roughness: 0.26, envMapIntensity: 1.45, side: THREE.DoubleSide }); this.headU = { uJaw: { value: 0 }, uEye: { value: new THREE.Color(1, 1, 1) }, uGlow: { value: new THREE.Color(0, 0, 0) }, uRot: { value: new THREE.Matrix3() } };
    m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, this.headU); sh.vertexShader = 'attribute vec2 aKind; uniform float uJaw; uniform mat3 uRot; varying float vK; varying vec2 vU2;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n if(aKind.y>.5){ float a=uJaw; objectNormal=vec3(objectNormal.x, objectNormal.y*cos(a)-objectNormal.z*sin(a), objectNormal.y*sin(a)+objectNormal.z*cos(a)); } objectNormal=uRot*objectNormal;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vK=aKind.x; vU2=uv; if(aKind.y>.5){ float a=uJaw; vec3 q=transformed-vec3(0.,-.18,-.62); transformed=vec3(q.x,q.y*cos(a)-q.z*sin(a),q.y*sin(a)+q.z*cos(a))+vec3(0.,-.18,-.62); } transformed=uRot*transformed; transformed.z*=.28;');
      sh.fragmentShader = 'uniform vec3 uEye,uGlow; varying float vK; varying vec2 vU2;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n float k0=floor(vK+.5); if(k0==4.) { diffuseColor.rgb=vec3(0.); totalEmissiveRadiance+=uEye*1.6; } else if(k0==3.) totalEmissiveRadiance+=uGlow; else if(k0==2.) totalEmissiveRadiance+=uGlow*vU2.y*.25;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if(floor(vK+.5)==0.){ vec2 q=vU2; float rw=floor(q.y); q.x+=.5*mod(rw,2.); vec2 e=vec2((fract(q.x)-.5)*1.75, fract(q.y)*.78); float d=length(e); roughnessFactor=mix(.16,.62,smoothstep(.55,1.,d)); diffuseColor.rgb*=mix(1.12,.42,smoothstep(.70,1.,d)); }'); };
    this.headG = new THREE.Group(); const h = new THREE.Mesh(hg, m); h.scale.set(36, 36, 36); h.frustumCulled = false; h.rotation.x = 0.0; this.headIn = h; const tilt = new THREE.Group(); tilt.add(h); this.headG.add(tilt); this.headTilt = tilt; this.scene.add(this.headG);
    /* うしろの雷輪 */
    const ringG = []; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; ringG.push([new THREE.CylinderGeometry(0.4, 2.6, 15, 4), MAT4(Math.cos(a) * 52, Math.sin(a) * 52, 0, 0, 0, a - Math.PI / 2)]); } ringG.push([new THREE.TorusGeometry(44, 2.6, 8, 60)], [new THREE.TorusGeometry(37, 1.4, 6, 60)]); this.halo = new THREE.Mesh(mergeGeos(ringG), this.m.gold); this.haloL = new THREE.Mesh(new THREE.TorusGeometry(40.5, 1.8, 8, 72), this.ledMat('atan(vP.y,vP.x)/6.2831853+.5', 'o=c*1.25;')); this.haloG = new THREE.Group(); this.haloG.add(this.halo, this.haloL); this.scene.add(this.haloG);
  }
  buildNails(b) {
    const pin = new THREE.CylinderGeometry(NAIL_R, NAIL_R, 17, 8).rotateX(Math.PI / 2).translate(0, 0, 8.5), head = new THREE.SphereGeometry(2.25, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).rotateX(Math.PI / 2).scale(1, 1, 0.72).translate(0, 0, 17), rim = new THREE.CylinderGeometry(2.25, 1.1, 0.9, 12).rotateX(Math.PI / 2).translate(0, 0, 16.6);
    if (this.nails) { this.scene.remove(this.nails); this.nails.dispose(); }
    this.nails = new THREE.InstancedMesh(mergeGeos([[pin], [head], [rim]]), this.m.brass, b.nails.length); this.nails.frustumCulled = false; this.scene.add(this.nails); this.board = b; this.nailVib = new Float32Array(b.nails.length); b.nails.forEach((n, i) => this.placeNail(i, 0)); this.nails.instanceMatrix.needsUpdate = true;
  }
  /* 釘は根元からわずかに上向き。玉の中心の高さ(z=6.5)で当たり位置と一致させる */
  placeNail(i, v) { const n = this.board.nails[i], M = this._m || (this._m = new THREE.Matrix4()), t = 0.075; const wob = v * Math.sin(this.time * 210 + i) * 0.055, fl = n.tag === 'heso' ? Math.sign(n.x) * 0.142 : 0, ax = -t + n.vy * wob, ay = -n.vx * wob + fl * -1; const q = this._q || (this._q = new THREE.Quaternion()), e = this._e || (this._e = new THREE.Euler()); e.set(ax, -ay, 0); q.setFromEuler(e); M.compose(new V3(n.x - 6.5 * fl, n.y - 6.5 * t, 0), q, new V3(1, 1, 1)); this.nails.setMatrixAt(i, M); }
  buildParts(b) {
    const s = this.scene;
    /* 風車 */
    this.wheels = b.wheels.map(w => { const g = new THREE.Group(), L = []; for (let k = 0; k < w.blades; k++) { const a = k / w.blades * Math.PI * 2; L.push([new THREE.BoxGeometry(w.r - 2, 1.5, 9), MAT4(Math.cos(a) * (w.r / 2 + 1), Math.sin(a) * (w.r / 2 + 1), 7, 0, 0, a)]); } const bl = new THREE.Mesh(mergeGeos(L), new THREE.MeshStandardMaterial({ color: 0xff5a28, emissive: 0xc02a08, emissiveIntensity: 0.5, metalness: 0.1, roughness: 0.25 })); const disc = new THREE.Mesh(new THREE.CylinderGeometry(w.r, w.r, 0.8, 26).rotateX(Math.PI / 2).translate(0, 0, 2.2), this.m.acr), rim = new THREE.Mesh(new THREE.TorusGeometry(w.r, 0.7, 6, 32).translate(0, 0, 2.2), this.m.gold), hub = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 10).scale(1, 1, 0.8).translate(0, 0, 14), this.m.brass); g.add(bl, disc, rim, hub); g.position.set(w.x, w.y, 0); s.add(g); return g; });
    /* 入賞口 */
    const cup = (p, main) => { const g = new THREE.Group(), w = p.w, h = 15; const sh = new THREE.Shape(); sh.moveTo(-w / 2 - 2, 0.5); sh.lineTo(-w / 2, 0.5); sh.lineTo(-w / 2, -h + 4); sh.quadraticCurveTo(-w / 2, -h, 0, -h - 1); sh.quadraticCurveTo(w / 2, -h, w / 2, -h + 4); sh.lineTo(w / 2, 0.5); sh.lineTo(w / 2 + 2, 0.5); sh.lineTo(w / 2 + 2, -h + 3); sh.quadraticCurveTo(w / 2 + 1, -h - 3, 0, -h - 4.5); sh.quadraticCurveTo(-w / 2 - 1, -h - 3, -w / 2 - 2, -h + 3); sh.closePath();
      g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 13, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.5, bevelSegments: 1 }), main ? this.m.gold : this.m.steel)); const ho = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0x010208 })); ho.position.set(0, -h / 2, 0.7); g.add(ho);
      const fc = new THREE.Mesh(new THREE.PlaneGeometry(w + 3, h - 1), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: labelTex(128, 112, (c, W, H) => { const gr = c.createLinearGradient(0, 0, 0, H); if (main) { gr.addColorStop(0, 'rgba(60,150,255,.25)'); gr.addColorStop(1, 'rgba(10,40,160,.92)'); } else { gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(20,50,120,.85)'); } c.fillStyle = gr; c.fillRect(0, 12, W, H); c.fillStyle = main ? '#fff2b0' : '#cfe6ff'; c.beginPath(); c.moveTo(W / 2 - 24, 52); c.lineTo(W / 2 + 24, 52); c.lineTo(W / 2, 88); c.closePath(); c.fill(); }) })); fc.position.set(0, -h / 2 - 0.5, 14.2); g.add(fc); g.position.set(p.x, p.y, 0); s.add(g); return g; };
    this.cups = {}; b.pockets.forEach(p => this.cups[p.id] = cup(p, p.id === 'heso'));
    /* 左右の入賞口を囲む透明な飾り（波がしら） */
    { const L = [], T = []; b.pockets.forEach(p => { if (p.id === 'heso') return; const X = p.x, Y = p.y, o = [[-9, 2], [-17, -3], [-21, -11], [-14, -17], [-6, -25], [0, -28], [6, -25], [14, -17], [21, -11], [17, -3], [9, 2], [8, -15], [0, -18], [-8, -15]].map(q => [X + q[0], Y + q[1]]); L.push([new THREE.ExtrudeGeometry(roundPoly(o, 3), { depth: 3, bevelEnabled: true, bevelThickness: 1.4, bevelSize: 1, bevelSegments: 2 }), MAT4(0, 0, 0.4)]); T.push([tubeAlong(o.slice(0, 11).map(q => [q[0], q[1], 4.2]), 0.75, false, 70)]); }); s.add(new THREE.Mesh(mergeGeos(L), this.ledStd({ color: 0x3a86e8, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.72 }, 'vLP.x*.006+.5', 'e=c*(.05+.22*pow(.5+.5*sin(vLP.y*1.1+abs(vLP.x)*.6),6.));'))); s.add(new THREE.Mesh(mergeGeos(T), this.m.gold)); }
    /* ヘソまわりの飾り */
    { const w = new THREE.Shape(); w.moveTo(-10.4, -1); w.quadraticCurveTo(-22, -10, -30, -8); w.quadraticCurveTo(-24, -20, -12, -20); w.quadraticCurveTo(-8, -30, 0, -33); w.quadraticCurveTo(8, -30, 12, -20); w.quadraticCurveTo(24, -20, 30, -8); w.quadraticCurveTo(22, -10, 10.4, -1); w.lineTo(10.4, -18); w.lineTo(-10.4, -18); w.closePath(); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(w, { depth: 1.5, bevelEnabled: true, bevelThickness: 1, bevelSize: 0.8, bevelSegments: 2 }), this.ledStd({ color: 0x2a52b8, roughness: 0.2, metalness: 0.6 }, 'vLP.x*.016+.5', 'float q=abs(fract(length(vLP.xy)*.11-uLT*.6)-.5)*2.; e=c*(.10+.65*smoothstep(.80,1.,q));')); m.position.set(0, -112.5, 0.6); s.add(m); s.add(new THREE.Mesh(tubeAlong([[-10.4, -113.5], [-22, -121.5], [-30, -120.5], [-24, -132], [-12, -132.5], [-8, -142], [0, -145.5], [8, -142], [12, -132.5], [24, -132], [30, -120.5], [22, -121.5], [10.4, -113.5]].map(q => [q[0], q[1], 3]), 0.9, false, 90), this.m.gold)); const st = new THREE.Mesh(new THREE.PlaneGeometry(30, 9), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: labelTex(300, 90, (c, W, H) => { c.font = 'italic 900 78px sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 14; c.strokeStyle = '#04103a'; c.strokeText('START', W / 2, 73, W - 16); const q = c.createLinearGradient(0, 14, 0, 76); q.addColorStop(0, '#ffffff'); q.addColorStop(1, '#ffcf50'); c.fillStyle = q; c.fillText('START', W / 2, 73, W - 16); }) })); st.position.set(0, -132.6, 5); s.add(st); }
    /* スルーゲート */
    { const g = new THREE.Group(), x = 171.8; for (const d of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(2.6, 15, 14), this.m.white); p.position.set(x + d * 8.6, 42.5, 7); g.add(p); } const top = new THREE.Mesh(new THREE.PlaneGeometry(22, 8), new THREE.MeshBasicMaterial({ transparent: true, map: labelTex(176, 64, (c, W, H) => { c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(0, 0, W, H); c.strokeStyle = '#ffd870'; c.lineWidth = 5; c.strokeRect(3, 3, W - 6, H - 6); c.fillStyle = '#ffe9a0'; c.font = '800 36px sans-serif'; c.textAlign = 'center'; c.fillText('GATE', W / 2, 45); }) })); top.position.set(x, 31, 14.6); g.add(top); this.gateLed = new THREE.Mesh(new THREE.BoxGeometry(15, 2, 2), this.ledMat('.2', 'o=c*1.5;')); this.gateLed.position.set(x, 50.4, 2); g.add(this.gateLed); s.add(g); }
    /* 右側の部品（電チューとアタッカー） */
    const slab = (x1, y1, x2, y2, z, d, mat, th) => { const L = Math.hypot(x2 - x1, y2 - y1), m = new THREE.Mesh(new THREE.BoxGeometry(L, th || 2, d), mat); m.position.set((x1 + x2) / 2, (y1 + y2) / 2 - (th || 2) / 2, z); m.rotation.z = Math.atan2(y2 - y1, x2 - x1); s.add(m); return m; };
    slab(207, -6, 196, -12.6, 7.5, 14, this.m.acrB); slab(169, -26, 162, -29.6, 7.5, 14, this.m.acrB); this.denDoor = slab(196, -12.6, 169, -26, 7.5, 13, this.m.red, 2.2); this.denDoor.userData.z = 7.5;
    const pan = (pts, z, d, mat) => { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shapeOf(pts), { depth: d, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 1 }), mat); m.position.z = z; s.add(m); return m; };
    pan([[168, -27], [197, -13], [197, -31], [169, -42]], 0, 1.5, this.m.black); this.denGlow = pan([[171, -29], [194, -17.6], [194, -30], [171, -39]], 1.8, 0.4, this.ledMat('vP.x*.03', 'o=c*.8;'));
    const plate = (w, h, x, y, z, rz, draw, tw, th) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, map: labelTex(tw || 256, th || 96, draw) })); m.position.set(x, y, z); m.rotation.z = rz || 0; s.add(m); return m; };
    plate(27, 10, 183.4, -28.6, 15, 0.46, (c, W, H) => { c.fillStyle = 'rgba(10,0,20,.55)'; c.fillRect(0, 0, W, H); c.font = 'italic 900 62px sans-serif'; c.textAlign = 'center'; c.lineWidth = 9; c.strokeStyle = '#fff'; c.strokeText('CHANCE', W / 2, 70); c.fillStyle = '#ff2a40'; c.fillText('CHANCE', W / 2, 70); });
    slab(137, -58, 143, -61, 7.5, 14, this.m.acrB); this.attDoor = slab(143, -61, 189, -82, 7.5, 13, this.m.gold, 2.4); this.attDoor.userData.z = 7.5; pan([[137, -58], [143, -62], [189, -83], [190, -95], [143, -93], [137, -97]], 0, 1.5, this.m.black); this.attGlow = pan([[145, -65], [187, -84], [187, -93], [145, -91]], 1.8, 0.4, this.ledMat('vP.x*.02', 'o=c*1.0;'));
    this.attFace = plate(47, 14, 166, -84.5, 15.2, -0.20, (c, W, H) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(120,0,20,.80)'); g.addColorStop(1, 'rgba(40,0,10,.85)'); c.fillStyle = g; c.beginPath(); c.roundRect ? c.roundRect(4, 4, W - 8, H - 8, 16) : c.rect(4, 4, W - 8, H - 8); c.fill(); c.strokeStyle = '#ffd870'; c.lineWidth = 6; c.stroke(); c.font = 'italic 900 60px sans-serif'; c.textAlign = 'center'; c.lineWidth = 8; c.strokeStyle = '#400'; c.strokeText('ATTACKER', W / 2, 76); c.fillStyle = '#ffe48a'; c.fillText('ATTACKER', W / 2, 76); }, 400, 112);
    s.add(new THREE.Mesh(mergeGeos([[tubeAlong([[136, -57.5, 9], [143, -61.5, 9], [189, -82.5, 9], [191, -96, 9], [143, -94.5, 9], [135.6, -98, 9], [136, -57.5, 9]], 1.1, false, 90)], [tubeAlong([[167.4, -26.5, 9], [198, -11.5, 9], [198, -32, 9], [168.4, -43.4, 9], [167.4, -26.5, 9]], 1.0, false, 70)]]), this.m.gold)); [[140, -95], [187.6, -93], [195, -30], [171.5, -40]].forEach(q => { const sc = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 1.2, 12).rotateX(Math.PI / 2), this.m.steel); sc.position.set(q[0], q[1], 15.6); s.add(sc); });
    /* 右ルートの透明カバーと矢印 */
    this.arrows = [[178, 98, -1.9], [196, 40, -1.57], [160, 26, -1.57], [150, -48, -0.5]].map(([x, y, r], i) => { const a = new THREE.Shape(); a.moveTo(7, 0); a.lineTo(-3, 5); a.lineTo(0, 0); a.lineTo(-3, -5); a.closePath(); const m = new THREE.Mesh(new THREE.ShapeGeometry(a), new THREE.MeshBasicMaterial({ color: 0x4ad0ff, transparent: true, opacity: 0.2, toneMapped: false })); m.position.set(x, y, 1.0); m.rotation.z = r; s.add(m); return m; });
    /* アウト口 */
    { const o = roundPoly([[-32, -214], [32, -214], [27, -229], [-27, -229]], 6), m = new THREE.Mesh(new THREE.ShapeGeometry(o), new THREE.MeshBasicMaterial({ color: 0x000003 })); m.position.z = 0.9; s.add(m); s.add(new THREE.Mesh(tubeAlong([[-33, -213, 3], [-28, -229, 3], [28, -229, 3], [33, -213, 3]], 1.3, false, 40), this.m.steel)); }
    /* 7セグ風の状態ランプ */
    this.lamps = new THREE.Mesh(new THREE.PlaneGeometry(34, 8), this.ledMat('floor(vUv.x*8.)*.13', 'vec2 q=vec2(fract(vUv.x*8.)-.5,(vUv.y-.5)*1.9); float d=length(q); o=mix(vec3(.004),c*1.4,smoothstep(.36,.26,d));')); this.lamps.position.set(-150, -196, 15); this.lamps.rotation.z = -0.62; this.lamps.visible = false; s.add(this.lamps);
  }
  buildFrame() {
    const s = this.scene, glass = boundaryPath(0, 359, -5, 3); const o = new THREE.Shape(); o.moveTo(-246, -252); o.lineTo(246, -252); o.lineTo(250, 236); o.quadraticCurveTo(248, 252, 232, 252); o.lineTo(-232, 252); o.quadraticCurveTo(-248, 252, -250, 236); o.closePath(); o.holes.push(new THREE.Path(glass.map(p => new THREE.Vector2(p[0], p[1])).reverse()));
    const door = new THREE.Mesh(new THREE.ExtrudeGeometry(o, { depth: 16, bevelEnabled: true, bevelThickness: 6, bevelSize: 5, bevelOffset: -5, bevelSegments: 3, curveSegments: 6 }), this.m.navy); door.position.z = 14; s.add(door);
    const ring = new THREE.Mesh(tubeAlong(glass.map(p => [p[0] * 1.004, p[1] * 1.004, 36]), 2.0, true, 260), this.m.chrome); s.add(ring);
    /* 光る翼（左右）：透明な羽根の中にLEDの粒が並ぶ */
    const plume = (l, w) => { const f = new THREE.Shape(); f.moveTo(-w * 0.42, 0); f.quadraticCurveTo(-w * 0.62, l * 0.45, -w * 0.16, l * 0.86); f.lineTo(w * 0.10, l); f.quadraticCurveTo(w * 0.62, l * 0.60, w * 0.46, 0); f.closePath(); const g = new THREE.ExtrudeGeometry(f, { depth: 2, bevelEnabled: true, bevelThickness: 4.4, bevelSize: 4.0, bevelOffset: -3.6, bevelSegments: 5, curveSegments: 12 }), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const v = p.getY(i) / l; u.setXY(i, (p.getX(i) + w * 0.03) / (w * (1.06 - 0.80 * Math.pow(clamp(v, 0, 1), 3))), v); } return g; };
    const FE = [], RB = [], QL = []; const NF = 10; for (let i = 0; i < NF; i++) { const t = i / (NF - 1); FE.push([92 + 14 * t, 23 + 5 * t, 234 - 3 * t, -246 + t * 366, -0.02 + 0.05 * t, 24 + (NF - i) * 1.5]); }
    [[104, 32, 224, 146, 0.16, 22], [100, 34, 204, 166, 0.36, 19.5], [94, 34, 180, 184, 0.60, 17], [84, 32, 154, 200, 0.86, 14.5]].forEach(e => FE.push(e));
    for (const d of [-1, 1]) for (const [l, w, x, y, r, z] of FE) { const m = MAT4(d * x, y, z + 12, 0, 0, -d * r, [d, 1, 1]); for (const [g0, L] of [[plume(l, w), RB], [new THREE.CylinderGeometry(0.3, 0.9, l * 0.66, 6).translate(0, l * 0.34, 5.6), QL]]) { const q = g0.index ? g0.toNonIndexed() : g0; q.applyMatrix4(m); if (d < 0) { for (const at of ['position', 'uv']) { const A = q.attributes[at], n = A.itemSize, p = A.array; for (let i = 0; i < p.length; i += n * 3) for (let k = 0; k < n; k++) { const a = p[i + n + k]; p[i + n + k] = p[i + n * 2 + k]; p[i + n * 2 + k] = a; } } q.computeVertexNormals(); } L.push([q]); } }
    this.wing = new THREE.Mesh(mergeGeos(RB), this.wingMat = this.ledStd({ color: 0x14306e, roughness: 0.10, metalness: 0.45, envMapIntensity: 1.1 }, '(vLP.y+250.)/640.', 'float u=abs(vLU.x), v=clamp(vLU.y,0.,1.); float ed=smoothstep(.34,.50,u)+smoothstep(.90,1.,v); float rib=pow(.5+.5*sin((v*11.-u*4.2)*6.2832),7.)*smoothstep(.02,.12,u); float dt=length(vec2(vLU.x*1.0,(fract(v*5.)-.5)*.72)); e=c*(.05+.34*ed+.26*rib*(.35+.65*v)+.55*smoothstep(.30,.0,dt)+2.6*smoothstep(.085,.045,dt));')); s.add(this.wing); s.add(new THREE.Mesh(mergeGeos(QL), this.m.steel));
    /* 盤面を囲む金のレール */
    s.add(new THREE.Mesh(tubeAlong(boundaryPath(232, 0, -11, 3).concat(boundaryPath(359.5, 308, -11, 3)).map(p => [p[0], p[1], 44]), 2.4, false, 300), this.m.gold));
    /* 上部ユニット */
    const top = shapeOf([[-112, 224], [-122, 300], [-164, 350], [-120, 392], [120, 392], [164, 350], [122, 300], [112, 224], [60, 236], [0, 240], [-60, 236]]); const tm = new THREE.Mesh(new THREE.ExtrudeGeometry(top, { depth: 14, bevelEnabled: true, bevelThickness: 7, bevelSize: 6, bevelOffset: -6, bevelSegments: 3 }), this.m.navy); tm.position.z = 22; s.add(tm);
    const pg = new THREE.Mesh(new THREE.ExtrudeGeometry(shapeOf([[-98, 246], [-106, 300], [-138, 346], [-108, 380], [108, 380], [138, 346], [106, 300], [98, 246], [0, 254]]), { depth: 3, bevelEnabled: true, bevelThickness: 2, bevelSize: 2, bevelOffset: -2, bevelSegments: 1 }), this.ledMat('abs(vP.x)/140.', 'float a=atan(vP.y-312.,vP.x); float rr=length(vec2(vP.x,(vP.y-312.)*1.25)); float ray=.5+.5*sin(a*26.); o=c*(.10+.42*ray*exp(-rr*.011)+.25*exp(-rr*.03))+vec3(.006,.02,.07);')); pg.position.z = 40; s.add(pg);
    { const L = []; [['龍', -47], ['哮', 47]].forEach(([ch, x]) => { const g = new THREE.ExtrudeGeometry(glyphShapes(ch), { depth: 7, bevelEnabled: true, bevelThickness: 3.4, bevelSize: 2.0, bevelOffset: -0.6, bevelSegments: 3, curveSegments: 6 }); L.push([g, MAT4(x, 313, 50, 0, 0, 0, 0.98)]); }); this.logo = new THREE.Mesh(mergeGeos(L), new THREE.MeshStandardMaterial({ color: 0xffc040, metalness: 1, roughness: 0.17, envMapIntensity: 1.5, emissive: 0x6a3000, emissiveIntensity: 0.35 })); s.add(this.logo); const B = []; [['龍', -47], ['哮', 47]].forEach(([ch, x]) => B.push([new THREE.ExtrudeGeometry(glyphShapes(ch), { depth: 1, bevelEnabled: true, bevelThickness: 1, bevelSize: 6, bevelSegments: 1, curveSegments: 5 }), MAT4(x, 313, 46.5, 0, 0, 0, 0.98)])); s.add(new THREE.Mesh(mergeGeos(B), this.m.black)); }
    /* ガラスの映り込み */
    const gl = new THREE.Mesh(new THREE.ShapeGeometry(shapeOf(glass)), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(1, 1, 1) } }, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec3 p; uniform vec3 uC; void main(){ float d=p.x*.62+p.y; float a=smoothstep(120.,150.,d)*smoothstep(214.,186.,d)*.055+smoothstep(222.,232.,d)*smoothstep(262.,250.,d)*.04; a+=smoothstep(150.,222.,length(p.xy))*.035; gl_FragColor=vec4(uC*a,1.); }' })); gl.position.z = 44; gl.renderOrder = 9; s.add(gl); this.glass = gl;
  }
  buildDeck() {
    const s = this.deck = new THREE.Group(); this.scene.add(s); const ex = (pts, z, d, m, b) => { const q = new THREE.Mesh(new THREE.ExtrudeGeometry(shapeOf(pts), { depth: d, bevelEnabled: true, bevelThickness: b || 8, bevelSize: b || 8, bevelOffset: -(b || 8), bevelSegments: 4 }), m); q.position.z = z; s.add(q); return q; }, mir = (p) => p.concat(p.slice().reverse().map(a => [-a[0], a[1]]));
    ex([[-252, -246], [-256, -420], [-214, -560], [214, -560], [256, -420], [252, -246]], -8, 30, this.m.carbon, 10);
    /* 上皿まわりの曲面パネル */
    ex(mir([[-250, -250], [-250, -276], [-200, -288], [-110, -282], [-74, -264], [0, -260]]), 24, 22, this.m.pearl, 7); ex([[-252, -286], [-256, -400], [-214, -548], [-112, -556], [-86, -450], [-104, -352], [-128, -300], [-200, -298]], 16, 20, this.m.navy, 9); ex([[252, -286], [256, -400], [214, -548], [112, -556], [86, -450], [104, -352], [128, -300], [200, -298]].reverse(), 16, 20, this.m.navy, 9);
    s.add(new THREE.Mesh(tubeAlong([[-253, -280, 42], [-200, -292, 46], [-110, -286, 47], [-80, -271, 48]], 2.4, false, 60), this.m.chrome)); s.add(new THREE.Mesh(tubeAlong([[253, -280, 42], [200, -292, 46], [110, -286, 47], [80, -271, 48]], 2.4, false, 60), this.m.chrome));
    /* LEDの筋 */
    for (const d of [-1, 1]) { const m = new THREE.Mesh(tubeAlong([[d * 100, -296, 42], [d * 112, -340, 43], [d * 98, -400, 43], [d * 84, -460, 42], [d * 104, -552, 38]], 3.4, false, 90), this.ledMat('(vP.y+560.)/300.', 'o=c*(.75+.8*(1.-f));')); s.add(m); }
    /* PUSHボタン */
    const P = DECK.push, G = this.push = new THREE.Group(); G.position.set(P.x, P.y, 46); const base = new THREE.Mesh(new THREE.CylinderGeometry(P.r + 13, P.r + 17, 16, 48).rotateX(Math.PI / 2), this.m.chrome); base.position.z = -8; const bl = new THREE.Mesh(new THREE.TorusGeometry(P.r + 6.5, 4, 10, 60), this.ledMat('atan(vP.y,vP.x)/6.2831853+.5', 'o=c*1.2;')); const b2 = new THREE.Mesh(new THREE.CylinderGeometry(P.r + 3, P.r + 3, 6, 48).rotateX(Math.PI / 2), this.m.black);
    this.pushMat = new THREE.ShaderMaterial({ uniforms: { uG: { value: 0 }, uC: { value: COL(0xff2018) }, uT: { value: 0 }, uR: { value: 0 }, map: { value: labelTex(256, 256, (c, W, H) => { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = '900 72px sans-serif'; c.textAlign = 'center'; c.fillText('PUSH', W / 2, 154); c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.arc(W / 2, H / 2, 108, 0, 7); c.stroke(); }) } }, vertexShader: 'varying vec3 n,v,o; void main(){ o=position; n=normalize(normalMatrix*normal); vec4 m=modelViewMatrix*vec4(position,1.); v=-m.xyz; gl_Position=projectionMatrix*m; }', fragmentShader: 'precision highp float; varying vec3 n,v,o; uniform vec3 uC; uniform float uG,uT,uR; uniform sampler2D map; vec3 hsv(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); } void main(){ vec3 N=normalize(n),V=normalize(v),R=reflect(-V,N); vec3 c=uR>.5?hsv(uT*.7+atan(o.y,o.x)*.16):uC; float t=texture2D(map,o.xy/94.+.5).r; float d=length(o.xy)/47.; vec3 q=c*(.10+.55*uG*(1.15-d*.7))+c*pow(1.-max(dot(N,V),0.),2.)*(.5+uG)+t*mix(vec3(.35),vec3(1.4),uG); q+=vec3(1.)*(smoothstep(.45,.75,R.y)*.35+smoothstep(.86,.95,R.y)*.8); q=q/(1.+q*.4); gl_FragColor=vec4(pow(q,vec3(1./2.2)),1.); }' });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(P.r * 1.32, 40, 16, 0, Math.PI * 2, 0, 0.86).rotateX(Math.PI / 2).translate(0, 0, -P.r * 1.32 * 0.652), this.pushMat); G.add(base, bl, b2, this.dome); s.add(G);
    /* ハンドル */
    const H = DECK.handle, hg = this.handle = new THREE.Group(); hg.position.set(H.x, H.y, 40); const col = new THREE.Mesh(new THREE.CylinderGeometry(H.r + 9, H.r + 14, 18, 48).rotateX(Math.PI / 2), this.m.navy); col.position.z = -2; const rg = new THREE.Mesh(new THREE.TorusGeometry(H.r + 6, 3, 10, 60), this.m.chrome); rg.position.z = 8;
    const knob = this.knob = new THREE.Group(); const kl = [[new THREE.CylinderGeometry(H.r - 5, H.r - 1, 24, 40).rotateX(Math.PI / 2), MAT4(0, 0, 16)]]; for (let i = 0; i < 4; i++) { const a = [2.0, 1.25, 0.5, -0.3][i], f = new THREE.CapsuleGeometry(6.2, 15, 4, 10); kl.push([f, MAT4(Math.cos(a) * (H.r + 3), Math.sin(a) * (H.r + 3), 18, 0, 0, a - Math.PI / 2)]); } knob.add(new THREE.Mesh(mergeGeos(kl), this.m.rubber)); const cap = new THREE.Mesh(new THREE.SphereGeometry(H.r - 11, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.30), this.m.pearl); cap.position.z = 27; { const e = new THREE.Mesh(mergeGeos([[new THREE.ExtrudeGeometry(glyphShapes('龍'), { depth: 2, bevelEnabled: true, bevelThickness: 1, bevelSize: 0.8, bevelSegments: 1, curveSegments: 4 }), MAT4(0, 0, 36, 0, 0, 0, 0.36)]]), this.m.navy); hg.add(e); } const hb = new THREE.Mesh(new THREE.TorusGeometry(H.r - 9, 2, 8, 44), this.ledMat('atan(vP.y,vP.x)/6.2831853+.5', 'o=c;')); hb.position.z = 27.5; const mk = new THREE.Mesh(new THREE.BoxGeometry(3.4, 9, 3), this.m.red); mk.position.set(0, H.r - 6.5, 28); knob.add(cap, hb, mk); hg.add(col, rg, knob);
s.add(hg);
    this.buildTray(s);
    /* 中央のグリル */
    { const L = []; for (let i = 0; i < 13; i++) L.push([new THREE.BoxGeometry(150 - i * 2, 2.6, 5), MAT4(0, -404 - i * 11, 30)]); s.add(new THREE.Mesh(mergeGeos(L), this.m.gun)); }
    /* 左のジョグ風スピーカー */
    { const g = new THREE.Group(); g.position.set(-172, -352, 40); g.scale.setScalar(0.88); g.add(new THREE.Mesh(new THREE.CylinderGeometry(50, 56, 14, 48).rotateX(Math.PI / 2), this.m.navy)); const cn = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 6, 40).rotateX(Math.PI / 2), this.m.black); cn.position.z = 8; const T = new THREE.Mesh(new THREE.TorusGeometry(46, 2.6, 8, 56), this.m.chrome); T.position.z = 8; const L = []; for (let r = 1; r < 5; r++) for (let i = 0; i < r * 7; i++) { const a = i / (r * 7) * 6.2832 + r * 0.3; L.push([new THREE.CylinderGeometry(2.2, 2.2, 1, 10).rotateX(Math.PI / 2), MAT4(Math.cos(a) * r * 8.8, Math.sin(a) * r * 8.8, 11.5)]); } this.spk = new THREE.Mesh(mergeGeos(L), this.ledMat('length(vP.xy)*.016', 'o=c*.55+vec3(.02);')); g.add(cn, T, this.spk); s.add(g); }
  }
  /* 上皿：持ち玉が並び、打つたびに1つずつ送られる */
  buildTray(s) {
    const o = roundPoly([[-240, -257], [-86, -257], [-74, -264], [-84, -281], [-200, -284], [-240, -276]], 8), back = new THREE.Mesh(new THREE.ShapeGeometry(o, 8), new THREE.MeshStandardMaterial({ color: 0x05070f, metalness: 0.4, roughness: 0.5 })); back.position.z = 53.6; s.add(back); s.add(new THREE.Mesh(tubeAlong(o.getPoints(6).map(p => [p.x, p.y, 54.5]), 1.6, true, 200), this.m.chrome));
    this.trayPos = []; for (let i = 0; i < 13; i++) { this.trayPos.push([-88 - i * 11.15, -274.2 - i * 0.12]); if (i < 12) this.trayPos.push([-93.6 - i * 11.15, -264.4 - i * 0.12]); } this.trayN = 0; this.trayShift = 0; this.tray = new THREE.InstancedMesh(new THREE.SphereGeometry(5.5, 18, 12), new THREE.MeshStandardMaterial({ color: 0xf2f5fa, metalness: 1, roughness: 0.10, envMap: this.envBall, envMapIntensity: 1.1 }), this.trayPos.length); this.tray.frustumCulled = false; s.add(this.tray);
  }
  setTray(n, dt) {
    const T = this.trayPos, M = this._tm || (this._tm = new THREE.Matrix4()); if (n < this.trayLast) this.trayShift = 1; this.trayLast = n; this.trayShift = Math.max(0, this.trayShift - dt * 5); const c = Math.min(T.length, n); if (c === this.tray.count && !this.trayShift && !this.trayMove) return; this.trayMove = this.trayShift > 0; this.tray.count = c;
    for (let i = 0; i < c; i++) { const a = T[i], b = T[Math.min(T.length - 1, i + 2)], k = this.trayShift; M.makeTranslation(lerp(a[0], b[0], k), lerp(a[1], b[1], k), 55); this.tray.setMatrixAt(i, M); } this.tray.instanceMatrix.needsUpdate = true;
  }
  buildLights() {
    const s = this.scene; s.add(new THREE.HemisphereLight(0xbfd4ff, 0x141830, 0.55)); const d = new THREE.DirectionalLight(0xfff2e0, 1.5); d.position.set(-260, 520, 900); s.add(d);
    this.scene.children.forEach(o => { if (o.isLight) o.layers.enableAll(); }); this.deck.traverse(o => o.layers.set(1));
    this.pl = [[-150, 120, 60], [170, 120, 60], [20, 210, 70], [0, -120, 70]].map(p => { const l = new THREE.PointLight(0xffffff, 0, 420, 1.2); l.position.set(...p); s.add(l); return l; });
  }
  buildBalls() {
    const N = this.maxBalls = 72; this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL_R, 22, 16), new THREE.MeshStandardMaterial({ color: 0xf2f5fa, metalness: 1, roughness: 0.10, envMap: this.envBall, envMapIntensity: 1.15 }), N); this.balls.frustumCulled = false; this.balls.count = 0; this.scene.add(this.balls);
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,10,.75)'); r.addColorStop(0.5, 'rgba(0,0,10,.5)'); r.addColorStop(1, 'rgba(0,0,10,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    this.shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(17, 17), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), N); this.shadows.frustumCulled = false; this.shadows.renderOrder = 1; this.shadows.count = 0; this.scene.add(this.shadows);
  }
  setNailBoard(b) { this.buildNails(b); const o = this.boardTex; this.boardTex = paintBoard(b); this.boardMat.map = this.boardMat.emissiveMap = this.boardTex; o.dispose(); }
  update(dt, world) {
    this.time += dt; this.led.update(dt); const av = this.led.avg; this.hall.material.uniforms.uT.value = this.time; this.hall.material.uniforms.uC.value.copy(av);
    /* 玉 */
    const M = new THREE.Matrix4(); let n = 0, k = 0; for (const b of world.balls) { if (n >= this.maxBalls) break; const z = 6.6 + (b.z || 0); M.makeTranslation(b.x, b.y, z); this.balls.setMatrixAt(n++, M); if (b.layer === LAYER_FIELD && b.state === 'play') { M.makeTranslation(b.x + 3.2, b.y - 4.6, 0.7); this.shadows.setMatrixAt(k++, M); } } this.balls.count = n; this.shadows.count = k; this.balls.instanceMatrix.needsUpdate = this.shadows.instanceMatrix.needsUpdate = true;
    /* 釘のふるえ */
    let ch = false; const nl = this.board.nails; for (let i = 0; i < nl.length; i++) { const v = nl[i].vib; if (v > 0 || this.nailVib[i] > 0) { this.placeNail(i, v); this.nailVib[i] = v; ch = true; } } if (ch) this.nails.instanceMatrix.needsUpdate = true;
    world.board.wheels.forEach((w, i) => this.wheels[i].rotation.z = w.a);
    const q = 1 - Math.exp(-dt * 22); const dz = (m, o) => m.position.z = lerp(m.position.z, m.userData.z - (o ? 13.5 : 0), q); dz(this.denDoor, world.doorOpen.den); dz(this.attDoor, world.doorOpen.att);
    /* 役物 */
    if (this.dropT > this.drop) { this.dropV = (this.dropV || 0) + dt * 30; this.drop += this.dropV * dt; if (this.drop >= this.dropT) { this.drop = this.dropT; if (this.dropV > 2) { this.dropV *= -0.28; } else this.dropV = 0; } } else { this.dropV = 0; this.drop = lerp(this.drop, this.dropT, 1 - Math.exp(-dt * 5)); }
    this.headShake = Math.max(0, this.headShake - dt * 1.4); this.jaw = lerp(this.jaw, this.jawT, 1 - Math.exp(-dt * 12)); this.headU.uJaw.value = this.jaw + Math.sin(this.time * 1.3) * 0.015; const hs = this.headShake * 2.4; this.headG.position.set(18 + (Math.random() - 0.5) * hs, 154 - this.drop * 96 + (Math.random() - 0.5) * hs, 18 - this.drop * 2); { const e = this._he || (this._he = new THREE.Euler()), w = this._hm || (this._hm = new THREE.Matrix4()); e.set(HEAD_POSE[0] - this.drop * 0.06, (HEAD_POSE[1] + Math.sin(this.time * 0.6) * 0.05) * (1 - this.drop * 0.75), HEAD_POSE[2] * (1 - this.drop)); w.makeRotationFromEuler(e); this.headU.uRot.value.setFromMatrix4(w); } this.headU.uEye.value.copy(this.eyeC).multiplyScalar(this.eye * (0.85 + 0.15 * Math.sin(this.time * 7))); this.headU.uGlow.value.copy(this.eyeC).multiplyScalar(this.drop * 0.7);
    this.haloG.position.set(18, 150 - this.drop * 96, this.drop > 0.03 ? -14 : -24); this.haloG.rotation.z += dt * (0.12 + this.drop * 2.2);
    /* ボタンとハンドル */
    this.pushDown = Math.max(0, this.pushDown - dt * 7); this.dome.position.z = -this.pushDown * 9; const pu = this.pushMat.uniforms; pu.uT.value = this.time; const on = this.pushMode !== 'off'; pu.uG.value = lerp(pu.uG.value, on ? 0.75 + 0.35 * Math.sin(this.time * 12) : 0.12, 1 - Math.exp(-dt * 12)); pu.uR.value = this.pushMode === 'rainbow' ? 1 : 0; pu.uC.value.copy(COL(this.pushMode === 'blue' ? 0x1a6aff : this.pushMode === 'gold' ? 0xffb020 : 0xff2018)); this.push.position.z = 46 + (on ? Math.sin(this.time * 12) * 1.2 : 0);
    this.rumble = Math.max(0, this.rumble - dt); const rb = this.rumble > 0 ? (Math.random() - 0.5) * 5 : 0; this.knob.rotation.z = lerp(this.knob.rotation.z, Math.PI * 0.62 - this.power / 100 * Math.PI * 1.32, 1 - Math.exp(-dt * 14)); this.handle.position.set(DECK.handle.x + rb, DECK.handle.y + rb * 0.7, 40);
    /* LEDの光が盤面や玉に当たる */
    this.pl.forEach((l, i) => { l.color.copy(av); l.intensity = 900 * (0.35 + this.led.boost * 0.8); }); this.boardMat.emissiveIntensity = 0.42 + Math.min(0.5, (av.r + av.g + av.b) * 0.10) + this.led.boost * 0.35;
    const ra = this.rightNavi ? 1 : 0; this.arrows.forEach((a, i) => { a.material.opacity = ra ? 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(this.time * 9 - i * 1.3), 2) : 0.10; a.material.color.set(ra ? 0xffe060 : 0x4ad0ff); });
    this.gateLed.material.uniforms.uK.value = 1; this.gateFlash = Math.max(0, (this.gateFlash || 0) - dt * 4); this.gateLed.scale.setScalar(1 + this.gateFlash * 0.6);
  }
}

/* ============================================================
 * 09. 音（すべてその場で合成。音声ファイルは使わない）
 *   曲と効果音は最初に裏でまとめて書き出し、あとは再生するだけ＝軽い
 * ============================================================ */
const NOTE = (() => { const b = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }; return (n) => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(n); if (!m) return null; return 440 * Math.pow(2, (b[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (parseInt(m[3]) + 1) * 12 - 69) / 12); }; })();
const parseSeq = (str) => str.trim().split(/[\s|]+/).map(t => { const [n, l] = t.split('.'); return [n === '-' ? null : n.split('+').map(NOTE), parseFloat(l)]; });

class Synth {
  constructor(ctx, out, wet) { this.c = ctx; this.o = out; this.w = wet; this.wb = {}; this.L = this.pan(-0.75, out); this.R = this.pan(0.75, out); if (!Synth.noise || Synth.nr !== ctx.sampleRate) { const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; Synth.noise = b; Synth.nr = ctx.sampleRate; Synth.ks = new Map(); } }
  /* リバーブへの送りは量ごとに共用する */
  wetBus(v) { const k = v.toFixed(2); if (!this.wb[k]) { const g = this.c.createGain(); g.gain.value = v; g.connect(this.w); this.wb[k] = g; } return this.wb[k]; }
  g(v, to, wet) { const g = this.c.createGain(); g.gain.value = v; g.connect(to || this.o); if (wet && this.w) g.connect(this.wetBus(wet)); return g; }
  env(t, a, d, s, r, dur, pk) { const g = this.c.createGain(), q = g.gain; q.setValueAtTime(0.0001, t); q.linearRampToValueAtTime(pk, t + a); q.exponentialRampToValueAtTime(Math.max(0.0001, pk * s), t + a + d); q.setValueAtTime(Math.max(0.0001, pk * s), Math.max(t + a + d, t + dur)); q.exponentialRampToValueAtTime(0.0001, Math.max(t + a + d, t + dur) + r); g._end = Math.max(t + a + d, t + dur) + r; return g; }
  osc(type, f, t, end, to, det) { const o = this.c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (det) o.detune.value = det; o.connect(to); o.start(t); o.stop(end + 0.02); return o; }
  nz(t, end, to, rate) { const s = this.c.createBufferSource(); s.buffer = Synth.noise; s.loop = true; if (rate) s.playbackRate.value = rate; s.connect(to); s.start(t, Math.random()); s.stop(end + 0.02); return s; }
  flt(type, f, q, to) { const b = this.c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q || 0.7; b.connect(to); return b; }
  pan(p, to) { if (!this.c.createStereoPanner) return to; const n = this.c.createStereoPanner(); n.pan.value = p; n.connect(to); return n; }
  /* 楽器 */
  saw(fs, t, d, v, o) {
    o = o || {}; const n = o.n || 3, sp = o.sp || 13, wide = (o.w === undefined ? 0.5 : o.w) > 0.6 && n > 1, sides = wide ? [this.L, this.R] : [this.o], wet = o.wet === undefined ? 0.25 : o.wet;
    const br = sides.map((to) => { const e = this.env(t, o.a || 0.008, o.dec || 0.12, o.s === undefined ? 0.7 : o.s, o.r || 0.08, d, wide ? v * 1.2 : v), f = this.flt('lowpass', o.cut || 3200, o.q || 1.2, e); if (o.fe) { f.frequency.setValueAtTime((o.cut || 3200) * o.fe, t); f.frequency.exponentialRampToValueAtTime(o.cut || 3200, t + (o.fd || 0.12)); } e.connect(to); if (wet && this.w) e.connect(this.wetBus(wet)); return { e, f }; });
    let lfo = null; if (o.vib) { lfo = this.c.createOscillator(); lfo.frequency.value = 5.6; lfo.start(t); lfo.stop(br[0].e._end); }
    for (const fr of fs) { let lg = null; if (lfo) { lg = this.c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(fr * 0.007, t + 0.25); lfo.connect(lg); } for (let i = 0; i < n; i++) { const p = n > 1 ? (i / (n - 1) - 0.5) * 2 : 0, q = br[wide ? i % 2 : 0], ow = this.osc(o.type || 'sawtooth', fr, t, q.e._end, q.f, p * sp); if (lg) lg.connect(ow.frequency); } }
  }
  pad(fs, t, d, v, o) { this.saw(fs, t, d, v, Object.assign({ a: 0.5, dec: 0.6, s: 0.8, r: 0.7, cut: 900, sp: 16, n: 3, w: 0.9, wet: 0.6 }, o || {})); }
  bass(f, t, d, v, o) { o = o || {}; const e = this.env(t, 0.004, 0.10, 0.65, 0.05, d, v), q = this.flt('lowpass', o.cut || 520, 3, e); q.frequency.setValueAtTime((o.cut || 520) * 3.4, t); q.frequency.exponentialRampToValueAtTime(o.cut || 520, t + 0.10); e.connect(this.o); this.osc('sawtooth', f, t, e._end, q); this.osc('square', f, t, e._end, q, 6); this.osc('sine', f / (f > 90 ? 2 : 1), t, e._end, e); }
  koto(f, t, v, pan) { const k = Math.round(f * 10); let b = Synth.ks.get(k); const sr = this.c.sampleRate; if (!b) { const n = Math.floor(sr * 1.7), L = Math.max(2, Math.round(sr / f)); b = this.c.createBuffer(1, n, sr); const d = b.getChannelData(0), r = new Float32Array(L); for (let i = 0; i < L; i++) r[i] = (Math.random() * 2 - 1) * (i < L * 0.5 ? 1 : 0.6); let p = 0, z = 0; for (let i = 0; i < n; i++) { const a = r[p], c = r[(p + 1) % L]; const y = (a * 0.62 + c * 0.38) * 0.9965; r[p] = y; z += (a - z) * 0.75; d[i] = z * Math.min(1, i / 30) * Math.pow(1 - i / n, 1.2); p = (p + 1) % L; } Synth.ks.set(k, b); } const s = this.c.createBufferSource(); s.buffer = b; const g = this.g(v, this.pan(pan || 0, this.o), 0.4); s.connect(g); s.start(t); }
  flute(f, t, d, v) { const e = this.env(t, 0.07, 0.15, 0.8, 0.16, d, v), out = this.g(1, null, 0.6); e.connect(out); const o = this.osc('sine', f * 0.97, t, e._end, e); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); const o2 = this.osc('triangle', f, t, e._end, this.g(0.25, e)); const l = this.c.createOscillator(), lg = this.c.createGain(); l.frequency.value = 5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.012, t + 0.4); l.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency); l.start(t); l.stop(e._end); this.nz(t, e._end, this.flt('bandpass', f * 2, 3, this.g(0.16, e))); }
  choir(fs, t, d, v) { const e = this.env(t, 0.14, 0.2, 0.85, 0.3, d, v), out = this.g(1, null, 0.7); e.connect(out); const bus = this.g(1, this.g(0, out)); for (const [f, q, a] of [[700, 6, 1], [1150, 8, 0.6], [2700, 9, 0.28]]) { const b = this.flt('bandpass', f, q, this.g(a * 3, e)); bus.connect(b); } for (const fr of fs) for (const dt of [-9, 0, 9]) this.osc('sawtooth', fr, t, e._end, bus, dt); }
  brass(fs, t, d, v) { this.saw(fs, t, d, v, { a: 0.02, dec: 0.15, s: 0.75, r: 0.1, cut: 1700, fe: 0.4, fd: 0.06, n: 2, sp: 8, q: 1.5, wet: 0.35 }); this.saw(fs, t, d, v * 0.5, { a: 0.03, cut: 3600, n: 2, sp: 14, wet: 0.3 }); }
  guitar(f, t, d, v, o) { o = o || {}; if (!Synth.curve) { Synth.curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; Synth.curve[i] = Math.tanh(x * 9) * 0.9; } } const out = this.g(1, this.pan(o.pan || 0, this.o), 0.12), lp = this.flt('lowpass', o.mute ? 1500 : 3400, 0.8, out), hp = this.flt('highpass', 110, 0.7, lp), ws = this.c.createWaveShaper(); ws.curve = Synth.curve; ws.connect(hp); const e = this.env(t, 0.003, o.mute ? 0.07 : 0.2, o.mute ? 0.12 : 0.75, 0.04, o.mute ? Math.min(d, 0.09) : d, 0.55); e.connect(ws); hp.gain; lp.gain; out.gain.value = v; for (const m of [1, 1.5, 2]) this.osc('sawtooth', f * m, t, e._end, this.g(m === 1 ? 0.5 : 0.32, e), (Math.random() - 0.5) * 8); }
  bell(f, t, v, d) { d = d || 1.2; const out = this.g(v, null, 0.5); for (const [m, a, q] of [[1, 1, 1], [2.01, 0.6, 0.7], [3.9, 0.35, 0.4], [5.4, 0.2, 0.25]]) { if (f * m > 15000) continue; const e = this.env(t, 0.002, d * q, 0.001, 0.02, 0, a * 0.5); e.connect(out); this.osc('sine', f * m, t, t + d * q + 0.05, e); } }
  /* 打楽器 */
  kick(t, v) { const e = this.env(t, 0.002, 0.26, 0.001, 0.02, 0, v); e.connect(this.o); const o = this.osc('sine', 165, t, t + 0.3, e); o.frequency.exponentialRampToValueAtTime(46, t + 0.10); const c = this.env(t, 0.001, 0.015, 0.001, 0.01, 0, v * 0.5); c.connect(this.o); this.nz(t, t + 0.03, c); }
  snare(t, v) { const e = this.env(t, 0.001, 0.17, 0.001, 0.02, 0, v * 0.8); e.connect(this.g(1, null, 0.22)); this.nz(t, t + 0.22, this.flt('highpass', 1500, 0.7, e)); const b = this.env(t, 0.001, 0.09, 0.001, 0.02, 0, v * 0.7); b.connect(this.o); const o = this.osc('triangle', 270, t, t + 0.12, b); o.frequency.exponentialRampToValueAtTime(165, t + 0.07); }
  hat(t, v, open) { const d = open ? 0.22 : 0.04, e = this.env(t, 0.001, d, 0.001, 0.01, 0, v); e.connect(this.pan(0.25, this.o)); this.nz(t, t + d + 0.03, this.flt('highpass', 8200, 0.8, e)); }
  crash(t, v, d) { d = d || 1.6; const e = this.env(t, 0.002, d, 0.001, 0.05, 0, v); e.connect(this.g(1, null, 0.3)); this.nz(t, t + d, this.flt('highpass', 4600, 0.5, e)); this.nz(t, t + d, this.flt('bandpass', 7600, 1.2, e), 1.3); }
  taiko(t, v, f) { f = f || 78; const e = this.env(t, 0.002, 0.42, 0.001, 0.03, 0, v); e.connect(this.g(1, null, 0.35)); const o = this.osc('sine', f * 2.1, t, t + 0.5, e); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); const o2 = this.osc('triangle', f * 3.2, t, t + 0.2, this.g(0.25, e)); o2.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.08); const c = this.env(t, 0.001, 0.05, 0.001, 0.01, 0, v * 0.5); c.connect(this.o); this.nz(t, t + 0.07, this.flt('lowpass', 1300, 0.7, c)); }
  shime(t, v) { const e = this.env(t, 0.001, 0.10, 0.001, 0.01, 0, v); e.connect(this.g(1, null, 0.25)); const o = this.osc('triangle', 620, t, t + 0.13, e); o.frequency.exponentialRampToValueAtTime(430, t + 0.05); this.nz(t, t + 0.05, this.flt('bandpass', 2600, 1.5, this.g(0.5, e))); }
  riser(t, d, v, f0, f1) { const e = this.c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(v, t + d); e.gain.linearRampToValueAtTime(0.0001, t + d + 0.03); e.connect(this.g(1, null, 0.3)); const b = this.flt('bandpass', f0 || 400, 2, e); b.frequency.setValueAtTime(f0 || 400, t); b.frequency.exponentialRampToValueAtTime(f1 || 6000, t + d); this.nz(t, t + d + 0.03, b); }
  sweep(t, d, f0, f1, v, type, o) { o = o || {}; const e = this.env(t, o.a || 0.005, d, o.s || 0.05, 0.05, d, v); e.connect(this.g(1, null, o.wet === undefined ? 0.3 : o.wet)); const s = this.osc(type || 'sine', f0, t, e._end, e); s.frequency.exponentialRampToValueAtTime(f1, t + d); if (o.fm) { const m = this.c.createOscillator(), g = this.c.createGain(); m.frequency.value = o.fm; g.gain.value = o.fd || f0; m.connect(g); g.connect(s.frequency); m.start(t); m.stop(e._end); } return s; }
  rumble(t, d, v, f) { const e = this.env(t, 0.02, d * 0.5, 0.35, d * 0.5, d * 0.5, v); e.connect(this.g(1, null, 0.4)); this.nz(t, e._end, this.flt('lowpass', f || 140, 0.9, e), 0.6); }
  /* 龍の咆哮：倍音の多い低音＋ざらつき＋のどの共鳴 */
  roar(t, d, v, base, dark) { const e = this.c.createGain(), q = e.gain; q.setValueAtTime(0.0001, t); q.exponentialRampToValueAtTime(v, t + d * 0.18); q.setValueAtTime(v, t + d * 0.5); q.exponentialRampToValueAtTime(0.0001, t + d); e.connect(this.g(1, null, 0.7)); if (!Synth.rc) { Synth.rc = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; Synth.rc[i] = Math.tanh(x * 4); } } const sh = this.c.createWaveShaper(); sh.curve = Synth.rc; const f1 = this.flt('bandpass', 520, 2.2, this.g(2.1, e)), f2 = this.flt('bandpass', 1250, 3, this.g(1.2, e)), lp = this.flt('lowpass', 380, 0.8, this.g(0.8, e)); for (const f of [f1, f2, lp]) sh.connect(f); f1.frequency.setValueAtTime(320, t); f1.frequency.linearRampToValueAtTime(dark ? 460 : 820, t + d * 0.35); f1.frequency.linearRampToValueAtTime(260, t + d); f2.frequency.setValueAtTime(900, t); f2.frequency.linearRampToValueAtTime(dark ? 1100 : 1900, t + d * 0.35); f2.frequency.linearRampToValueAtTime(700, t + d); for (const m of [1, 1.013, 0.5, 1.51]) { const o = this.osc('sawtooth', base * m, t, t + d, this.g(0.3, sh)); o.frequency.linearRampToValueAtTime(base * m * 1.55, t + d * 0.3); o.frequency.linearRampToValueAtTime(base * m * 0.6, t + d); const l = this.c.createOscillator(), lg = this.c.createGain(); l.type = 'triangle'; l.frequency.value = 23 + m * 5; lg.gain.value = base * 0.22; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + d); } this.nz(t, t + d, this.flt('bandpass', 900, 0.8, this.g(0.35, sh))); }
  thunder(t, v) { const e = this.env(t, 0.001, 0.12, 0.2, 0.2, 0.15, v); e.connect(this.g(1, null, 0.5)); this.nz(t, t + 0.4, this.flt('highpass', 900, 0.6, e), 1.4); for (let i = 0; i < 7; i++) { const q = t + 0.02 + Math.random() * 0.35, c = this.env(q, 0.001, 0.04 + Math.random() * 0.07, 0.001, 0.02, 0, v * (0.4 + Math.random() * 0.6)); c.connect(this.o); this.nz(q, q + 0.12, this.flt('bandpass', 500 + Math.random() * 2600, 0.8, c)); } this.rumble(t + 0.03, 1.6, v * 1.5, 190); }
}

/* ------------------------------------------------------------ 曲 */
const SONGS = {
  moon: { bpm: 84, bars: 8, gain: 0.62, f(y, B, S) {
    const ch = [['D3', 'A3', 'E4', 'F4'], ['Bb2', 'F3', 'A3', 'D4'], ['G2', 'D3', 'Bb3', 'A4'], ['A2', 'E3', 'G3', 'D4'], ['D3', 'A3', 'E4', 'F4'], ['F2', 'C4', 'E4', 'A4'], ['Bb2', 'F3', 'D4', 'E4'], ['A2', 'E3', 'G3', 'C#4']];
    ch.forEach((c, b) => { y.pad(c.map(NOTE), B(b), S * 16, 0.030); y.bass(NOTE(c[0]) / (c[0][1] === '3' || c[0][2] === '3' ? 2 : 1), B(b), S * 7, 0.16, { cut: 240 }); const ar = [0, 2, 1, 3, 2, 3, 1, 2]; ar.forEach((i, k) => y.koto(NOTE(c[i]) * (k % 3 === 2 ? 4 : 2), B(b) + S * (k * 2 + (k > 5 ? 0 : 0)), 0.16 - (k % 2) * 0.05, (k % 2 ? 0.35 : -0.35))); y.taiko(B(b), 0.22, 60); if (b % 2) y.taiko(B(b) + S * 12, 0.12, 74); for (let k = 0; k < 16; k += 4) y.hat(B(b) + S * (k + 2), 0.02); });
    mel(y, B, S, 'A4.8 D5.4 C5.4 | A4.12 G4.4 | F4.6 G4.2 A4.4 D4.4 | E4.12 -.4 | A4.8 D5.4 E5.4 | F5.10 E5.2 D5.4 | C5.4 A4.4 G4.4 F4.4 | E4.8 -.8', (f, t, d) => y.flute(f, t, d * 0.95, 0.15)); } },
  dawn: { bpm: 96, bars: 8, gain: 0.62, f(y, B, S) {
    const ch = [['F2', 'C4', 'E4', 'A4'], ['E2', 'C4', 'G4', 'D4'], ['D2', 'C4', 'F4', 'A4'], ['Bb1', 'D4', 'F4', 'A4'], ['F2', 'C4', 'E4', 'A4'], ['C2', 'Bb3', 'E4', 'G4'], ['Bb1', 'D4', 'F4', 'C5'], ['C2', 'D4', 'G4', 'Bb4']];
    ch.forEach((c, b) => { y.pad(c.slice(1).map(NOTE), B(b), S * 16, 0.028, { cut: 1300 }); y.bass(NOTE(c[0]) * 2, B(b), S * 5, 0.13, { cut: 300 }); y.bass(NOTE(c[0]) * 2, B(b) + S * 10, S * 4, 0.10, { cut: 300 }); [1, 2, 3, 2, 1, 3, 2, 3].forEach((i, k) => y.koto(NOTE(c[i]) * 2, B(b) + S * k * 2, 0.13, k % 2 ? 0.4 : -0.4)); y.kick(B(b), 0.26); y.kick(B(b) + S * 10, 0.16); y.shime(B(b) + S * 8, 0.09); for (let k = 0; k < 16; k += 2) y.hat(B(b) + S * k, k % 4 ? 0.028 : 0.016); });
    mel(y, B, S, 'C5.4 F5.4 A5.6 G5.2 | G5.8 E5.4 C5.4 | D5.4 F5.4 A5.4 C6.4 | A5.12 -.4 | C6.6 A5.2 F5.4 A5.4 | G5.6 F5.2 E5.4 C5.4 | D5.4 F5.4 G5.4 A5.4 | G5.12 -.4', (f, t, d) => y.flute(f, t, d * 0.95, 0.10)); } },
  zone: { bpm: 140, bars: 8, gain: 0.72, f(y, B, S) {
    for (let b = 0; b < 8; b++) { const r = ['D2', 'D2', 'Eb2', 'D2', 'D2', 'F2', 'Eb2', 'C2'][b]; for (let k = 0; k < 16; k++) y.bass(NOTE(r) * (k % 8 === 6 ? 1.0595 : 1), B(b) + S * k, S * 0.8, k % 4 ? 0.10 : 0.17, { cut: 360 }); [0, 3, 6, 10, 12].forEach((k, i) => y.taiko(B(b) + S * k, i ? 0.26 : 0.42, i % 2 ? 92 : 66)); [4, 12, 14, 15].forEach(k => y.shime(B(b) + S * k, 0.10)); y.pad([NOTE(r) * 4, NOTE(r) * 6], B(b), S * 16, 0.05, { a: 0.05, cut: 1500 }); [0, 3, 6, 8, 11, 14].forEach((k, i) => y.koto(NOTE(['D5', 'Eb5', 'A5', 'G5', 'Eb5', 'D5'][i]) * (b % 4 === 3 ? 1.122 : 1), B(b) + S * k, 0.12, i % 2 ? 0.4 : -0.4)); if (b % 4 === 3) y.riser(B(b), S * 16, 0.12, 300, 5000); } } },
  reach: { bpm: 152, bars: 8, gain: 0.78, f(y, B, S) {
    const rt = ['D2', 'D2', 'Bb1', 'C2', 'D2', 'D2', 'Eb2', 'A1']; rt.forEach((r, b) => { const f = NOTE(r); for (let k = 0; k < 16; k++) { y.saw([f * 8 * [1, 1, 1.0595, 1, 1.189, 1.0595, 1, 0.891][k % 8]], B(b) + S * k, S * 0.7, 0.045, { s: 0.3, cut: 2600, n: 2, wet: 0.2 }); if (k % 2 === 0) y.bass(f * 2, B(b) + S * k, S * 1.6, 0.16); } for (let k = 0; k < 16; k += 4) { y.kick(B(b) + S * k, 0.42); y.hat(B(b) + S * (k + 2), 0.07, true); } y.snare(B(b) + S * 4, 0.24); y.snare(B(b) + S * 12, 0.24); y.brass([f * 4, f * 6], B(b), S * 3, 0.09); y.brass([f * 4, f * 6], B(b) + S * 6, S * 2, 0.07); if (b % 4 === 3) { for (let k = 8; k < 16; k++) y.snare(B(b) + S * k, 0.08 + (k - 8) * 0.02); y.riser(B(b), S * 16, 0.12); } }); } },
  sp1: { bpm: 166, bars: 8, gain: 0.80, f(y, B, S) { rock(y, B, S, ['D2', 'Bb1', 'C2', 'D2', 'Bb1', 'C2', 'F2', 'A1'], ['m', 'M', 'M', 'm', 'M', 'M', 'M', 'M'], { str: 0.032 }); mel(y, B, S, 'D5.3 E5.3 F5.2 A5.6 G5.2 | F5.3 E5.3 F5.2 D5.8 | E5.3 F5.3 G5.2 C6.4 Bb5.4 | A5.12 -.4 | D6.3 C6.3 Bb5.2 A5.4 F5.4 | G5.3 A5.3 Bb5.2 C6.4 E5.4 | F5.6 G5.2 A5.4 C6.4 | C#6.8 A5.4 E5.4', (f, t, d) => lead(y, f, t, d, 0.075)); } },
  sp2: { bpm: 178, bars: 8, gain: 0.82, f(y, B, S) { rock(y, B, S, ['D2', 'C2', 'Bb1', 'A1', 'G1', 'F2', 'Eb2', 'A1'], ['m', 'M', 'M', 'M', 'm', 'M', 'M', 'M'], { str: 0.036, dbl: true, taiko: true }); mel(y, B, S, 'A5.2 F5.2 D5.2 A5.2 G5.4 F5.4 | E5.2 C5.2 G4.2 E5.2 D5.4 C5.4 | D5.3 F5.3 Bb5.2 A5.4 F5.4 | E5.4 C#5.4 A5.8 | Bb5.2 G5.2 D5.2 Bb5.2 A5.4 G5.4 | A5.3 G5.3 F5.2 A5.4 D6.4 | G5.3 Bb5.3 Eb6.2 D6.4 Bb5.4 | C#6.8 E6.8', (f, t, d) => { lead(y, f, t, d, 0.070); y.brass([f / 2], t, d * 0.9, 0.05); }); } },
  sp3: { bpm: 184, bars: 8, gain: 0.82, f(y, B, S) { const R = ['E2', 'C2', 'D2', 'B1', 'A1', 'E2', 'F#2', 'B1'], Q = ['m', 'M', 'M', 'M', 'm', 'm', 'd', 'M']; rock(y, B, S, R, Q, { str: 0.036, dbl: true, taiko: true }); R.forEach((r, b) => y.choir(chord(r, Q[b], 4), B(b), S * 15, 0.055)); mel(y, B, S, 'B5.8 G5.4 E5.4 | E6.8 D6.4 C6.4 | D6.6 C6.2 A5.4 F#5.4 | B5.6 A5.2 F#5.4 D#5.4 | C6.8 B5.4 A5.4 | G5.4 B5.4 E6.8 | F#6.6 E6.2 C6.4 A5.4 | D#6.8 F#6.8', (f, t, d) => { lead(y, f, t, d, 0.066); y.choir([f], t, d * 0.95, 0.045); }); } },
  bonus: { bpm: 154, bars: 16, gain: 0.78, f(y, B, S) { const R = ['G2', 'A2', 'F#2', 'B1', 'G2', 'A2', 'D2', 'D2', 'G2', 'A2', 'F#2', 'B1', 'G2', 'A2', 'B1', 'A2'], Q = ['M', 'M', 'm', 'm', 'M', 'M', 'M', 'M', 'M', 'M', 'm', 'm', 'M', 'M', 'm', 'M']; rock(y, B, S, R, Q, { str: 0.028, bright: true }); mel(y, B, S, 'F#5.4 E5.2 D5.6 E5.2 F#5.2 | E5.4 E5.2 F#5.2 G5.4 F#5.2 E5.2 | C#5.4 C#5.2 A4.6 C#5.2 E5.2 | D5.12 D5.2 E5.2 | F#5.4 E5.2 D5.6 F#5.2 A5.2 | G5.4 F#5.2 E5.4 A5.2 G5.2 E5.2 | F#5.6 E5.2 D5.8 | -.4 A4.4 D5.4 F#5.4 | B5.4 A5.2 G5.6 A5.2 B5.2 | C#6.4 B5.2 A5.6 B5.2 C#6.2 | A5.4 F#5.2 C#5.4 E5.2 F#5.2 A5.2 | B5.8 A5.4 F#5.4 | G5.4 A5.2 B5.6 D6.4 | C#6.4 A5.2 E5.6 A5.4 | D6.6 C#6.2 B5.4 A5.4 | A5.8 -.2 A5.2 B5.2 C#6.2', (f, t, d, i, b) => { lead(y, f, t, d, 0.068); if (b >= 8) y.bell(f * 2, t, 0.045, 0.6); }); for (let b = 8; b < 16; b++) y.pad(chord(R[b], Q[b], 4), B(b), S * 15, 0.028, { a: 0.03, cut: 2600 }); } },
  rush: { bpm: 174, bars: 16, gain: 0.80, f(y, B, S) { const R = ['Bb1', 'C2', 'D2', 'D2', 'Bb1', 'C2', 'F2', 'A1', 'Bb1', 'C2', 'A1', 'D2', 'G1', 'C2', 'Bb1', 'A1'], Q = ['M', 'M', 'm', 'm', 'M', 'M', 'M', 'M', 'M', 'M', 'm', 'm', 'm', 'M', 'M', 'M']; rock(y, B, S, R, Q, { str: 0.030, four: true, dbl: true }); R.forEach((r, b) => { const c = chord(r, Q[b], 4); [0, 3, 6, 8, 11, 14].forEach(k => y.saw(c, B(b) + S * k, S * 1.7, 0.026, { n: 5, sp: 22, cut: 4200, s: 0.5, w: 0.9, wet: 0.3 })); }); mel(y, B, S, 'D5.3 D5.3 F5.2 D5.3 F5.3 G5.2 | A5.6 G5.2 E5.4 G5.4 | F5.3 E5.3 D5.2 A4.3 D5.3 E5.2 | F5.4 G5.4 A5.8 | Bb5.3 A5.3 F5.2 D5.3 F5.3 Bb5.2 | C6.6 Bb5.2 A5.4 G5.4 | A5.3 C6.3 A5.2 F5.3 A5.3 C6.2 | C#6.8 E6.4 A5.4 | F6.3 D6.3 Bb5.2 F5.3 Bb5.3 D6.2 | E6.6 D6.2 C6.4 G5.4 | C6.3 A5.3 E5.2 A5.3 C6.3 E6.2 | D6.12 A5.4 | Bb5.3 D6.3 G6.2 F6.4 D6.4 | E6.3 G6.3 E6.2 C6.4 E6.4 | F6.6 E6.2 D6.4 Bb5.4 | C#6.4 E6.4 A6.8', (f, t, d) => lead(y, f, t, d, 0.072)); } },
  lt: { bpm: 182, bars: 16, gain: 0.80, f(y, B, S) { const R = ['C2', 'D2', 'B1', 'E2', 'C2', 'D2', 'G1', 'B1', 'C2', 'D2', 'D#2', 'E2', 'A1', 'B1', 'C2', 'D2'], Q = ['M', 'M', 'm', 'm', 'M', 'M', 'M', 'M', 'M', 'M', 'd', 'm', 'm', 'M', 'M', 'M']; rock(y, B, S, R, Q, { str: 0.030, four: true, dbl: true, bright: true }); R.forEach((r, b) => { const c = chord(r, Q[b], 4); [0, 3, 6, 8, 11, 14].forEach(k => y.saw(c, B(b) + S * k, S * 1.7, 0.026, { n: 5, sp: 24, cut: 5200, s: 0.5, w: 0.9, wet: 0.3 })); y.choir(c, B(b), S * 15, 0.038); }); mel(y, B, S, 'E5.3 G5.3 C6.2 B5.4 G5.4 | A5.3 B5.3 A5.2 F#5.4 D5.4 | F#5.3 B5.3 D6.2 C#6.4 B5.4 | E6.8 D6.4 B5.4 | C6.3 B5.3 G5.2 E5.4 G5.4 | D6.3 C6.3 A5.2 F#5.4 A5.4 | B5.6 D6.6 G6.4 | F#6.8 D#6.4 B5.4 | G6.3 E6.3 C6.2 G5.4 C6.4 | A6.3 F#6.3 D6.2 A5.4 D6.4 | F#6.3 A6.3 F#6.2 D#6.4 B5.4 | G6.12 E6.4 | C6.3 E6.3 A6.2 G6.4 E6.4 | F#6.3 D#6.3 B5.2 F#6.4 A6.4 | G6.6 F#6.2 E6.4 C6.4 | D6.4 F#6.4 A6.8', (f, t, d) => { lead(y, f, t, d, 0.066); y.bell(f, t, 0.05, 0.5); }); } }
};
function chord(root, q, oct) { const f = NOTE(root), b = f * Math.pow(2, Math.max(0, oct - parseInt(root.slice(-1)) - 0)); const iv = q === 'm' ? [0, 3, 7] : q === 'd' ? [0, 3, 6] : [0, 4, 7]; return iv.map(i => { let x = b * Math.pow(2, i / 12); while (x > 620) x /= 2; while (x < 250) x *= 2; return x; }); }
function lead(y, f, t, d, v) { v *= 1.4; y.saw([f], t, d * 0.94, v, { n: 3, sp: 15, cut: 4600, fe: 1.6, s: 0.75, vib: d > 0.3, wet: 0.35, w: 0.35 }); y.saw([f / 2], t, d * 0.9, v * 0.45, { type: 'square', n: 1, cut: 1900, wet: 0.2 }); }
function mel(y, B, S, str, f) { let p = 0; parseSeq(str).forEach(([n, l], i) => { if (n) n.forEach(q => f(q, B(0) + p * S, l * S, i, Math.floor(p / 16))); p += l; }); }
/* バンド全体の土台（ドラム・ベース・ギター・刻みの弦） */
function rock(y, B, S, R, Q, o) {
  R.forEach((r, b) => {
    const f = NOTE(r), t0 = B(b), last = b % 8 === 7, c = chord(r, Q[b], 5); if (b % 8 === 0) y.crash(t0, 0.16);
    for (let k = 0; k < 16; k++) { const t = t0 + S * k; if (o.four ? k % 4 === 0 : (k === 0 || k === 6 || k === 10)) y.kick(t, 0.46); else if (o.dbl && (k === 3 || k === 11 || k === 14)) y.kick(t, 0.30); if ((k === 4 || k === 12) && !(last && k === 12)) y.snare(t, 0.36); if (k % 2 === 0) y.hat(t, k % 4 === 2 ? 0.075 : 0.045, k % 4 === 2 && o.four); if (last && k >= 10) y.snare(t, 0.14 + (k - 10) * 0.035);
      if (k % 2 === 0) y.bass(f * 2, t, S * 1.7, k % 4 ? 0.13 : 0.18, { cut: 620 }); const pat = [0, 3, 6, 8, 11, 14].includes(k); if (pat) { y.guitar(f * 2, t, S * 2.2, 0.050, { pan: -0.6 }); y.guitar(f * 2, t, S * 2.2, 0.050, { pan: 0.6 }); } else if (k % 2 === 0) y.guitar(f * 2, t, S, 0.05, { mute: true, pan: k % 4 ? 0.6 : -0.6 });
      y.saw([c[[0, 1, 2, 1, 0, 2, 1, 2][k % 8]] * (k % 8 > 3 ? 2 : 1)], t, S * 0.8, o.str * (k % 4 ? 0.8 : 1.15), { s: 0.35, cut: o.bright ? 4200 : 3000, n: 2, sp: 10, wet: 0.3 }); }
    if (o.taiko) { [0, 6, 10].forEach(k => y.taiko(t0 + S * k, 0.26, 70)); }
  });
}

/* ------------------------------------------------------------ 効果音  [長さ, 作り方] */
const SOUNDS = {
  nail0: [0.12, (y, t) => tick(y, t, 5200, 0.30)], nail1: [0.12, (y, t) => tick(y, t, 6100, 0.28)], nail2: [0.12, (y, t) => tick(y, t, 4600, 0.30)], nail3: [0.12, (y, t) => tick(y, t, 7000, 0.26)], nail4: [0.12, (y, t) => tick(y, t, 5600, 0.30)],
  wall: [0.1, (y, t) => { const e = y.env(t, 0.001, 0.035, 0.001, 0.01, 0, 0.35); e.connect(y.o); y.nz(t, t + 0.05, y.flt('bandpass', 1900, 1.4, e)); y.osc('sine', 900, t, t + 0.05, y.g(0.3, e)); }], ball: [0.12, (y, t) => tick(y, t, 3900, 0.34, 0.03)], wheel: [0.16, (y, t) => { tick(y, t, 2700, 0.2); y.shime(t, 0.05); }],
  fire: [0.18, (y, t) => { const e = y.env(t, 0.001, 0.05, 0.001, 0.01, 0, 0.42); e.connect(y.o); y.nz(t, t + 0.07, y.flt('bandpass', 1300, 1, e)); y.sweep(t, 0.06, 330, 110, 0.28, 'triangle', { wet: 0 }); y.nz(t + 0.02, t + 0.15, y.flt('highpass', 3500, 0.7, (() => { const g = y.env(t + 0.02, 0.02, 0.10, 0.001, 0.01, 0, 0.05); g.connect(y.o); return g; })())); }],
  heso: [0.5, (y, t) => { y.bell(1318, t, 0.24, 0.25); y.bell(1760, t + 0.06, 0.24, 0.35); }], pay: [0.35, (y, t) => { for (let i = 0; i < 3; i++) tick(y, t + i * 0.05, 3300 + i * 300, 0.25, 0.03); y.bell(1046, t, 0.12, 0.2); }], gate: [0.2, (y, t) => y.bell(2093, t, 0.10, 0.12)], den: [0.2, (y, t) => { y.sweep(t, 0.09, 500, 900, 0.06, 'square', { wet: 0.1 }); }],
  hold: [0.5, (y, t) => { y.bell(880, t, 0.22, 0.25); y.bell(1174, t + 0.07, 0.24, 0.35); }], hold2: [0.25, (y, t) => y.bell(1568, t, 0.12, 0.15)], holdUp: [1.4, (y, t) => { y.sweep(t, 0.35, 300, 1500, 0.16, 'sawtooth', { wet: 0.5 }); [784, 988, 1174, 1568].forEach((f, i) => y.bell(f, t + 0.18 + i * 0.06, 0.24, 0.7)); y.crash(t + 0.2, 0.10, 0.7); }], holdHot: [2.0, (y, t) => { y.taiko(t, 0.7, 52); y.sweep(t, 0.5, 200, 2400, 0.20, 'sawtooth', { wet: 0.6 }); [587, 880, 1174, 1760, 2349].forEach((f, i) => y.bell(f, t + 0.25 + i * 0.05, 0.30, 1.1)); y.crash(t + 0.3, 0.2, 1.2); }],
  sen: [2.2, (y, t) => { kyuin(y, t, 0.32); y.taiko(t, 0.8, 48); y.crash(t, 0.22, 1.4); }], spin: [0.7, (y, t) => { y.sweep(t, 0.3, 220, 880, 0.11, 'square', { wet: 0.2 }); for (let i = 0; i < 8; i++) tick(y, t + 0.08 + i * 0.06, 2000 + i * 90, 0.10, 0.02); }], stop: [0.35, (y, t) => { y.taiko(t, 0.42, 96); y.bell(660, t, 0.10, 0.15); }],
  charge: [1.2, (y, t) => { y.riser(t, 1.0, 0.30, 200, 7000); y.sweep(t, 1.0, 90, 720, 0.16, 'sawtooth', { s: 0.9, wet: 0.4 }); }], reach: [2.4, (y, t) => { y.taiko(t, 0.8, 58); y.crash(t, 0.22, 1.6); y.brass(['D4', 'A4', 'D5'].map(NOTE), t, 0.16, 0.16); y.brass(['F4', 'C5', 'F5'].map(NOTE), t + 0.18, 0.16, 0.16); y.brass(['A4', 'E5', 'A5'].map(NOTE), t + 0.36, 0.9, 0.18); [1174, 1760, 2349].forEach((f, i) => y.bell(f, t + 0.36 + i * 0.07, 0.16, 1)); }],
  dev: [2.4, (y, t) => { y.thunder(t, 0.45); y.taiko(t, 1.0, 44); y.sweep(t, 1.3, 900, 60, 0.26, 'sawtooth', { wet: 0.6 }); y.crash(t, 0.25, 2); y.brass(['D3', 'A3', 'Eb4'].map(NOTE), t, 1.1, 0.16); }], title: [2.6, (y, t) => { y.taiko(t, 0.9, 50); y.taiko(t + 0.16, 0.7, 60); y.taiko(t + 0.32, 1.0, 44); y.crash(t + 0.32, 0.24, 1.8); y.brass(['D3', 'D4', 'A4'].map(NOTE), t + 0.32, 1.4, 0.15); y.choir(['D4', 'F4', 'A4'].map(NOTE), t + 0.32, 1.5, 0.10); }],
  cut: [1.4, (y, t) => { swish(y, t, 0.25, 0.4); y.taiko(t + 0.12, 0.7, 60); y.crash(t + 0.12, 0.16, 0.9); y.brass(['A3', 'E4', 'A4'].map(NOTE), t + 0.12, 0.5, 0.13); }], cutHot: [2.4, (y, t) => { swish(y, t, 0.25, 0.5); y.taiko(t + 0.12, 1.0, 46); y.crash(t + 0.12, 0.26, 1.6); kyuin(y, t + 0.10, 0.18); y.brass(['D4', 'A4', 'D5', 'F5'].map(NOTE), t + 0.12, 0.9, 0.16); }],
  roar: [2.4, (y, t) => y.roar(t, 2.0, 0.62, 105)], roar2: [2.4, (y, t) => y.roar(t, 2.1, 0.62, 78)], roarDark: [3.2, (y, t) => { y.roar(t, 2.8, 0.66, 52, true); y.rumble(t, 2.4, 0.5, 90); }], roarFar: [2.6, (y, t) => y.roar(t, 2.4, 0.10, 95)], roarWin: [3.4, (y, t) => { y.roar(t, 2.9, 0.62, 118); y.roar(t + 0.06, 2.6, 0.26, 176); y.crash(t + 0.3, 0.12, 2); }],
  thunder: [2.6, (y, t) => y.thunder(t, 0.6)], thunderS: [1.6, (y, t) => y.thunder(t, 0.24)], clash: [1.8, (y, t) => { y.taiko(t, 1.0, 50); y.thunder(t, 0.4); y.crash(t, 0.24, 1.2); for (let i = 0; i < 4; i++) tick(y, t + i * 0.03, 1500 + i * 700, 0.4, 0.12); }], clashBig: [3.4, (y, t) => { y.sweep(t, 1.6, 160, 26, 0.9, 'sine', { wet: 0.5 }); y.thunder(t, 0.8); y.crash(t, 0.4, 2.8); y.rumble(t, 2.6, 0.9, 120); }],
  whoosh: [0.9, (y, t) => swish(y, t, 0.6, 0.5)], beamCharge: [1.3, (y, t) => { y.riser(t, 1.0, 0.34, 150, 5000); y.sweep(t, 1.0, 60, 1100, 0.22, 'sawtooth', { s: 0.9, fm: 31, fd: 40, wet: 0.5 }); }], beam: [2.0, (y, t) => { for (const f of [82, 123, 164]) { const s = y.sweep(t, 1.9, f, f * 1.02, 0.18, 'sawtooth', { s: 1, fm: 47, fd: 26, wet: 0.4 }); } const e = y.env(t, 0.02, 0.3, 0.8, 0.1, 1.8, 0.34); e.connect(y.g(1, null, 0.3)); y.nz(t, t + 1.95, y.flt('bandpass', 1400, 0.6, e)); }],
  pushOn: [0.9, (y, t) => { [0, 0.11, 0.22].forEach((d, i) => y.saw([NOTE(['A5', 'D6', 'A6'][i])], t + d, 0.09, 0.14, { type: 'square', n: 1, cut: 5000, wet: 0.3 })); y.bell(1760, t + 0.22, 0.2, 0.5); }], pushHit: [0.9, (y, t) => { y.taiko(t, 0.9, 58); y.sweep(t, 0.16, 1500, 200, 0.24, 'square', { wet: 0.3 }); y.crash(t, 0.14, 0.6); }], mash: [0.16, (y, t) => { y.sweep(t, 0.07, 700, 1100, 0.16, 'square', { wet: 0.1 }); y.kick(t, 0.3); }],
  drop: [2.4, (y, t) => { y.sweep(t, 0.24, 1900, 160, 0.30, 'sawtooth', { wet: 0.4 }); const h = t + 0.22; y.taiko(h, 1.2, 40); y.kick(h, 0.9); for (const f of [410, 633, 977, 1480]) { const e = y.env(h, 0.001, 0.9, 0.001, 0.05, 0, 0.16); e.connect(y.g(1, null, 0.6)); y.osc('square', f, h, h + 1, y.flt('bandpass', f * 1.6, 3, e)); } y.crash(h, 0.36, 1.8); y.rumble(h, 1.2, 0.7, 130); }], reba: [1.6, (y, t) => { for (let i = 0; i < 26; i++) { const q = t + i * 0.06, e = y.env(q, 0.002, 0.045, 0.001, 0.005, 0, 0.42); e.connect(y.o); y.osc('square', 72, q, q + 0.06, y.flt('lowpass', 420, 1, e)); } y.riser(t, 1.5, 0.12, 300, 3000); }],
  koi: [3.0, (y, t) => { swish(y, t, 1.8, 0.45); [587, 698, 880, 1046, 1174, 1396, 1760, 2093].forEach((f, i) => y.koto(f, t + 0.1 + i * 0.09, 0.30, (i % 2) - 0.5)); y.taiko(t + 0.5, 0.8, 54); y.crash(t + 0.5, 0.18, 1.4); }], step: [0.9, (y, t) => { y.taiko(t, 0.6, 70); y.bell(988, t, 0.26, 0.5); y.bell(1318, t + 0.05, 0.2, 0.6); }], giji: [2.0, (y, t) => { y.thunder(t, 0.5); y.brass(['D4', 'G4', 'D5'].map(NOTE), t, 0.14, 0.17); y.brass(['E4', 'A4', 'E5'].map(NOTE), t + 0.16, 0.7, 0.18); y.taiko(t, 0.9, 52); }], zone: [2.8, (y, t) => { y.thunder(t, 0.7); y.choir(['D3', 'Eb4', 'A4'].map(NOTE), t, 1.8, 0.14); y.taiko(t, 1, 44); y.taiko(t + 0.5, 0.8, 50); }],
  heart: [0.7, (y, t) => { y.kick(t, 0.9); y.kick(t + 0.17, 0.55); }], text: [0.3, (y, t) => { y.koto(880, t, 0.16); y.koto(1174, t + 0.03, 0.12); }], shine: [1.6, (y, t) => { for (let i = 0; i < 9; i++) y.bell(1174 * Math.pow(2, [0, 2, 5, 7, 9, 12, 14, 17, 19][i] / 12), t + i * 0.07, 0.10, 0.7); }], miss: [1.2, (y, t) => { y.sweep(t, 0.7, 420, 90, 0.22, 'triangle', { wet: 0.4 }); y.taiko(t, 0.5, 50); }], lose: [2.6, (y, t) => { y.brass(['D4', 'F4'].map(NOTE), t, 0.3, 0.10); y.brass(['C#4', 'E4'].map(NOTE), t + 0.35, 0.3, 0.09); y.brass(['C4', 'Eb4'].map(NOTE), t + 0.7, 1.1, 0.09); y.sweep(t + 0.7, 1.4, 200, 45, 0.3, 'sine'); }], orb: [2.4, (y, t) => { y.riser(t, 0.95, 0.3, 500, 9000); kyuin(y, t + 0.9, 0.2); }],
  win: [4.6, (y, t) => { kyuin(y, t, 0.36); y.kick(t, 0.9); y.crash(t, 0.32, 3); const c = [['D4', 'F#4', 'A4', 'D5'], ['E4', 'G#4', 'B4', 'E5'], ['F#4', 'A#4', 'C#5', 'F#5']]; [0.85, 1.10, 1.35].forEach((d, i) => { y.brass(c[i].map(NOTE), t + d, i === 2 ? 1.8 : 0.2, 0.15); y.taiko(t + d, 0.8, 54 + i * 6); }); for (let i = 0; i < 26; i++) y.bell(1480 * Math.pow(2, [0, 4, 7, 12, 16, 19][i % 6] / 12), t + 1.35 + i * 0.07, 0.10, 0.5); y.crash(t + 1.35, 0.3, 2.6); }], winHit: [0.9, (y, t) => { y.taiko(t, 0.9, 56); y.crash(t, 0.2, 0.8); y.bell(2349, t, 0.2, 0.6); }],
  fanfare: [4.0, (y, t) => { const s = 0.13; [['A4', 0, 1], ['A4', 1.5, 0.5], ['A4', 2, 1], ['D5', 3, 3], ['F#5', 6, 1.5], ['E5', 7.5, 1.5], ['F#5', 9, 1.5], ['A5', 10.5, 9]].forEach(([n, p, l]) => { const f = NOTE(n); y.brass([f, f * 0.7492, f / 2], t + p * s, l * s * 0.95, 0.13); }); [0, 3, 6, 9, 10.5].forEach(p => { y.kick(t + p * s, 0.7); y.taiko(t + p * s, 0.5, 60); }); y.crash(t, 0.24, 1.5); y.crash(t + 10.5 * s, 0.3, 2.4); }], round: [0.9, (y, t) => { y.bell(1174, t, 0.2, 0.4); y.bell(1760, t + 0.09, 0.22, 0.6); y.taiko(t, 0.5, 70); }], roundEnd: [0.5, (y, t) => y.sweep(t, 0.2, 900, 400, 0.12, 'square', { wet: 0.2 })], count: [0.45, (y, t) => { y.bell(1568, t, 0.20, 0.18); y.bell(2093, t + 0.04, 0.18, 0.25); }], jingle: [3.6, (y, t) => { ['D5', 'F#5', 'A5', 'D6', 'A5', 'D6', 'F#6', 'A6'].forEach((n, i) => y.bell(NOTE(n), t + i * 0.09, 0.24, 1.2)); y.pad(['D4', 'F#4', 'A4', 'E5'].map(NOTE), t + 0.7, 1.8, 0.06, { a: 0.05 }); y.crash(t + 0.7, 0.18, 2.2); }],
  freeze: [1.4, (y, t) => { y.sweep(t, 0.5, 1400, 30, 0.6, 'sawtooth', { wet: 0.3 }); y.kick(t, 1); }], end: [2.4, (y, t) => { y.pad(['Bb3', 'D4', 'F4', 'A4'].map(NOTE), t, 1.6, 0.09, { a: 0.05 }); ['F5', 'D5', 'A4'].forEach((n, i) => y.koto(NOTE(n), t + i * 0.22, 0.3)); }], ui: [0.2, (y, t) => y.bell(1318, t, 0.16, 0.12)], lend: [1.0, (y, t) => { for (let i = 0; i < 12; i++) tick(y, t + i * 0.045, 2600 + Math.random() * 1600, 0.3, 0.04); y.bell(988, t, 0.2, 0.3); }], start: [2.6, (y, t) => { y.taiko(t, 1, 46); kyuin(y, t + 0.05, 0.16); y.brass(['D4', 'A4', 'D5'].map(NOTE), t + 0.05, 1.2, 0.14); y.crash(t, 0.24, 2); }], cash: [1.0, (y, t) => { y.bell(1568, t, 0.2, 0.3); y.bell(2093, t + 0.09, 0.2, 0.5); }]
};
function tick(y, t, f, v, d) { d = d || 0.022; const e = y.env(t, 0.0008, d, 0.001, 0.006, 0, v); e.connect(y.o); y.osc('sine', f, t, t + d + 0.02, e); y.osc('sine', f * 1.47, t, t + d + 0.02, y.g(0.55, e)); y.osc('sine', f * 2.09, t, t + d + 0.02, y.g(0.3, e)); const n = y.env(t, 0.0005, 0.005, 0.001, 0.003, 0, v * 0.7); n.connect(y.o); y.nz(t, t + 0.012, y.flt('highpass', 3500, 0.7, n)); }
function swish(y, t, d, v) { const e = y.c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(v, t + d * 0.45); e.gain.exponentialRampToValueAtTime(0.0001, t + d); e.connect(y.g(1, null, 0.4)); const b = y.flt('bandpass', 500, 1.2, e); b.frequency.setValueAtTime(400, t); b.frequency.exponentialRampToValueAtTime(3800, t + d * 0.45); b.frequency.exponentialRampToValueAtTime(300, t + d); y.nz(t, t + d, b); }
/* 告知音：一気に駆け上がる金属的な高音 */
function kyuin(y, t, v) { y.sweep(t, 0.34, 420, 3520, v, 'sawtooth', { s: 0.5, wet: 0.7, fm: 9, fd: 30 }); y.sweep(t, 0.34, 630, 5280, v * 0.5, 'square', { s: 0.4, wet: 0.7 }); for (let i = 0; i < 9; i++) y.bell(3520 * (i % 2 ? 1.0 : 1.26), t + 0.30 + i * 0.055, v * (0.75 - i * 0.05), 0.55); y.crash(t + 0.28, v * 0.6, 1.4); }

class AudioEngine {
  constructor(save) { this.save = save; this.ctx = null; this.buf = {}; this.songs = {}; this.cur = null; this.want = null; this.last = {}; this.q = []; this.ready = false; this.muted = false; }
  /* 最初のタップで呼ぶ（iPhoneは操作のあとでないと音が出せない） */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { const c = this.ctx = new AC({ latencyHint: 'interactive' }); this.master = c.createDynamicsCompressor(); this.master.threshold.value = -10; this.master.ratio.value = 5; this.master.attack.value = 0.003; this.master.release.value = 0.16; this.vol = c.createGain(); this.master.connect(this.vol); this.vol.connect(c.destination); this.bg = c.createGain(); this.sg = c.createGain(); this.bg.connect(this.master); this.sg.connect(this.master); this.volumes(); const b = c.createBuffer(1, 1, c.sampleRate), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); c.resume().catch(() => {}); this.build(); } catch (e) { this.ctx = null; }
    document.addEventListener('visibilitychange', () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend().catch(() => {}); else this.ctx.resume().catch(() => {}); });
  }
  volumes() { if (!this.ctx) return; const s = this.save.data.set; this.bg.gain.value = Math.pow(clamp(s.bgm, 0, 1), 1.6) * 0.85; this.sg.gain.value = Math.pow(clamp(s.se, 0, 1), 1.6) * 1.05; }
  static offline(sec, f, sr, master) {
    sr = sr || 44100; const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new OC(2, Math.ceil(sec * sr), sr), out = c.createGain(); if (master) { let n = out; for (const [ty, fr, g, q] of [['lowshelf', 170, -6, 0.7], ['peaking', 1700, 3.5, 0.6], ['highshelf', 3200, 8, 0.7]]) { const b = c.createBiquadFilter(); b.type = ty; b.frequency.value = fr; b.gain.value = g; b.Q.value = q; n.connect(b); n = b; } n.connect(c.destination); } else out.connect(c.destination); const cv = c.createConvolver(), n = Math.floor(sr * 1.7), ir = c.createBuffer(2, n, sr); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let z = 0; for (let i = 0; i < n; i++) { const t = i / n; z += ((Math.random() * 2 - 1) - z) * (0.75 - t * 0.55); d[i] = z * Math.pow(1 - t, 2.6) * (i < 400 ? i / 400 : 1); } } cv.buffer = ir; const wg = c.createGain(); wg.gain.value = 0.55; cv.connect(wg); wg.connect(out); f(new Synth(c, out, cv)); return new Promise((ok, ng) => { c.oncomplete = (e) => ok(e.renderedBuffer); const p = c.startRendering(); if (p && p.then) p.then(ok, ng); });
  }
  async build() {
    /* 効果音：1本にまとめて書き出してから切り分ける */
    const names = Object.keys(SOUNDS), groups = []; let g = [], L = 0; for (const n of names) { if (L + SOUNDS[n][0] > 24) { groups.push(g); g = []; L = 0; } g.push([n, L]); L += SOUNDS[n][0] + 0.35; } groups.push(g);
    for (const gr of groups) { const last = gr[gr.length - 1], len = last[1] + SOUNDS[last[0]][0] + 0.4; const b = await AudioEngine.offline(len, (y) => gr.forEach(([n, t]) => SOUNDS[n][1](y, t + 0.003))); for (const [n, t] of gr) { const sr = b.sampleRate, a = Math.floor(t * sr), N = Math.floor((SOUNDS[n][0] + 0.3) * sr), o = this.ctx.createBuffer(2, N, sr); for (let k = 0; k < 2; k++) { const s = b.getChannelData(k).subarray(a, a + N), d = o.getChannelData(k); d.set(s); for (let i = 0; i < 600 && i < N; i++) d[N - 1 - i] *= i / 600; } this.buf[n] = o; } }
    this.ready = true; if (this.want) this.startSong(this.want, 0.3); for (const n of ['moon', 'reach', 'dawn', 'sp1', 'zone', 'bonus', 'sp2', 'sp3', 'rush', 'lt']) { await this.song(n); await new Promise(r => setTimeout(r, 120)); }
  }
  /* 曲は2小節ずつ書き出して重ねる（一度に全部やるより何倍も速い） */
  song(n) {
    if (!this.songs[n]) this.songs[n] = (async () => {
      const s = SONGS[n], S = 60 / s.bpm / 4, bar = 16 * S, len = s.bars * bar, tail = 2.4, sr = 32000, N = Math.round(len * sr), o = this.ctx.createBuffer(2, N, sr), D = [o.getChannelData(0), o.getChannelData(1)];
      const TI = { saw: 1, pad: 1, bass: 1, koto: 1, flute: 1, choir: 1, brass: 1, guitar: 1, bell: 1, kick: 0, snare: 0, hat: 0, crash: 0, taiko: 0, shime: 0, riser: 0, sweep: 0 };
      for (let c = 0; c < s.bars; c += 2) {
        const t0 = c * bar, t1 = Math.min(len, t0 + bar * 2), b = await AudioEngine.offline(t1 - t0 + tail, (y) => { const w = {}; for (const k in TI) w[k] = (...a) => { const t = a[TI[k]]; if (t < t0 - 1e-6 || t >= t1 - 1e-6) return; a[TI[k]] = t - t0 + 0.002; y[k](...a); }; s.f(w, (k) => k * bar, S); }, sr, true);
        const st = Math.round(t0 * sr); for (let k = 0; k < 2; k++) { const a = b.getChannelData(k), d = D[k]; for (let i = 0; i < a.length; i++) d[(st + i) % N] += a[i]; } if (this.idleGap) await new Promise(r => setTimeout(r, this.idleGap));
      }
      let sq = 0; for (let i = 0; i < N; i += 5) sq += D[0][i] * D[0][i]; const rms = Math.sqrt(sq / (N / 5)), g = s.gain * 0.24 / Math.max(0.01, rms); for (const d of D) for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] * g * 1.2) * 0.82; return o;
    })().catch((e) => { console.error(e); return null; }); return this.songs[n];
  }
  bgm(n, fade) { if (this.want === n) return; this.want = n; if (!this.ctx || !this.ready) return; this.startSong(n, fade === undefined ? 0.5 : fade); }
  async startSong(n, fade) {
    const c = this.ctx, old = this.cur; this.cur = null; if (old) { const t = c.currentTime; old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.02, fade)); try { old.s.stop(t + Math.max(0.02, fade) + 0.05); } catch (e) { /* すでに停止 */ } } if (!n) return;
    const b = await this.song(n); if (!b || this.want !== n || this.cur) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; s.connect(g); g.connect(this.bg); const t = c.currentTime; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + Math.min(0.4, Math.max(0.02, fade))); s.start(t); this.cur = { s, g, n };
  }
  play(n, v, r, p) { const b = this.buf[n]; if (!b || !this.ctx || this.ctx.state !== 'running') return null; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; if (r) s.playbackRate.value = r; g.gain.value = v === undefined ? 1 : v; s.connect(g); if (p && c.createStereoPanner) { const q = c.createStereoPanner(); q.pan.value = clamp(p, -1, 1); g.connect(q); q.connect(this.sg); } else g.connect(this.sg); s.start(); return { s, g }; }
  se(n, o) {
    if (!this.ctx) return; o = o || {}; const now = this.ctx.currentTime; if (this.last[n] && now - this.last[n] < 0.03) return; this.last[n] = now;
    if (n === 'spin') { this.spinS = this.play('spin', 0.5); return; } if (n === 'stop') { this.play('stop', 0.7, 1 + (o.i === 1 ? 0.12 : o.i === 2 ? 0.06 : 0)); return; } if (n === 'holdUp') { o.lv >= 4 ? this.play('holdHot', 0.9, o.lv >= 5 ? 1.12 : 1) : this.play('holdUp', 0.6, 0.9 + (o.lv || 1) * 0.08); return; } if (n === 'step') { this.play('step', 0.8, 1 + (o.i || 0) * 0.12); return; } if (n === 'giji') { this.play('giji', 0.85, 1 + ((o.n || 2) - 2) * 0.09); return; } if (n === 'beam') { const d = o.d || 2; for (let t = 0; t < d; t += 1.7) setTimeout(() => this.play('beam', 0.62), t * 1000); return; } if (n === 'thunderS') { this.play(n, o.v || 0.8, 0.85 + Math.random() * 0.35); return; } if (n === 'count') { this.play(n, 0.5, 1); return; }
    this.play(n, o.v === undefined ? 0.85 : o.v, o.r);
  }
  stopSpin() { if (this.spinS) try { this.spinS.s.stop(); } catch (e) { /* 済み */ } }
  /* 玉の音。当たりの強さと位置で変える */
  physics(e) {
    if (!this.ready || !this.ctx) return; const now = this.ctx.currentTime, k = e.t === 'nail' ? 'nail' : e.t; this.pq = (this.pq || []).filter(t => now - t < 0.12); if (this.pq.length > 5) return; let v = clamp((e.v || 200) / 1500, 0, 1); if (k === 'nail') { v = 0.05 + v * v * 0.55; if (v < 0.07 && Math.random() < 0.5) return; this.play('nail' + rndInt(5), v, 0.9 + Math.random() * 0.22, e.x / 260); } else if (k === 'ball') this.play('ball', 0.05 + v * 0.4, 0.95 + Math.random() * 0.1, e.x / 260); else if (k === 'wheel') this.play('wheel', 0.10 + v * 0.3, 0.9 + Math.random() * 0.2, e.x / 260); else if (k === 'wall' || k === 'stage' || k === 'gomu') { if (v < 0.10) return; this.play('wall', v * 0.28, 0.85 + Math.random() * 0.3, e.x / 260); } else return; this.pq.push(now);
  }
}

/* ============================================================
 * 10. 演出の監督
 *   台の頭脳が決めた「当たり外れ・演出の種類」を、液晶・役物・LED・音で見せる。
 *   1つの演出＝1本のジェネレーター。 yield するたびに1コマ進む。
 * ============================================================ */
const tmpA = new V3(), tmpB = new V3(), tmpC = new V3();
const NORMAL_LED = { 0: [0, 0x2a7cff, 0xffffff, 0.9], 1: [0, 0xff8a3a, 0xffe0b0, 0.9] };

class Director {
  constructor(o) { Object.assign(this, o); this.gen = null; this.baseStage = 0; this.stageCount = 0; this.pushT = 0; this.pressed = 0; this.waitPush = false; this.idleT = 0; this.zoneFor = null; this.rushMode = null; this.uF = 0; this.bgGen = null; this.total = 0; this.toIdle(true); this.m.on((n, d) => this.event(n, d)); }

  /* ---------- 実行のしくみ ---------- */
  play(g) { this.gen = g; }
  update(dt) {
    this.uF += dt; this.time = (this.time || 0) + dt;
    if (this.gen) { const g = this.gen; try { const r = g.next(dt); if (r.done && this.gen === g) this.gen = null; } catch (e) { console.error(e); if (this.gen === g) this.gen = null; this.recover(); } }
    else if (this.demo && !this.demoDone && !this.bgGen) this.demoDone = true;
    if (!this.gen && this.bgGen) { const g = this.bgGen; try { const r = g.next(dt); if (r.done && this.bgGen === g) this.bgGen = null; } catch (e) { console.error(e); this.bgGen = null; } }
    this.tickDrop(dt); if (!this.gen && !this.m.spin && this.m.state === 'normal' && !this.demo) this.idle(dt);
  }
  /* 万一演出が止まっても、台は必ず先へ進める */
  recover() { const m = this.m; this.lcd.bg.uniforms.uTint.value.setRGB(1, 1, 1); this.lcd.showTorii = true; this.lcd.hideProps(); this.lcd.clearPool(); this.pushOff(); if (m.spin) { const s = m.spin; this.lcd.reels.forEach((r, i) => r.snap(s.sym[i])); this.lcd.reelLayout('normal', true); this.endSpin(); } else if (m.state === 'bonus' && m.attPhase === 'wait') m.openAttacker(); else if (m.state === 'bonus' && m.attPhase === 'off') m.leaveBonus(); m.canStart = true; }
  *wait(s) { let t = 0; while (t < s) t += yield; }
  *shot(d, f) { let t = 0; f(0, 0, 0); while (t < d) { const dt = yield; t += dt; f(Math.min(t, d), Math.min(1, t / d), dt); } }

  endSpin() { if (this.demo) { this.demoDone = true; return; } this.m.endSpin(); }
  /* 演出鑑賞：抽選とは切り離して、好きな演出だけを流す */
  startDemo(id) {
    const S = (p, hit, o) => { const n = hit ? 7 : 4; const s = Object.assign({ src: 1, pattern: p, hit, rush: true, promote: false, rounds: 10, sym: hit ? [n, n, n] : [n, 5, n], color: hit ? 'red' : 'green', shown: 'white', giji: 0, cutin: hit ? 'red' : 'green', flags: {}, wait: 1 }, o || {}); return s; };
    const D = { nreach: () => this.normalSpin(S('nreach', false)), sp1w: () => this.normalSpin(S('sp1', true)), sp1l: () => this.normalSpin(S('sp1', false)), sp2w: () => this.normalSpin(S('sp2', true, { giji: 1, flags: { drop: true } })), sp2l: () => this.normalSpin(S('sp2', false)), sp3w: () => this.normalSpin(S('sp3', true, { giji: 2, cutin: 'gold', color: 'gold', flags: { drop: true, reba: true } })), sp3l: () => this.normalSpin(S('sp3', false, { giji: 1, cutin: 'red' })), koi: () => this.normalSpin(S('nreach', false, { flags: { koi: true }, color: 'purple' })), zone: () => this.normalSpin(S('sp1', false, { flags: { zone: true } })), full: () => this.normalSpin(S('full', true, { color: 'rainbow' })), freeze: () => this.normalSpin(S('freeze', true)), sen: () => this.demoSen(), rush: () => this.rushIntro({ lt: false, first: true }), lt: () => this.rushIntro({ lt: true, up: true }), rbw: () => this.demoRush(S('r_sp', true, { cutin: 'gold', flags: { reba: true } })), rbl: () => this.demoRush(S('r_sp', false)), judge: () => this.demoJudge() };
    if (!D[id]) return false; this.demo = true; this.demoDone = false; this.idleT = 0; this.bgGen = null; this.inZone = false; this.zoneFor = null; this.toIdle(true); this.play(D[id]()); return true;
  }
  endDemo() { this.demo = false; this.demoDone = false; this.gen = this.bgGen = null; this.inZone = false; this.zoneFor = null; this.lt = false; const c = this.cab; c.dropT = 0; c.jawT = 0.05; c.eye = 0.8; c.eyeC.set(1.9, 1.1, 0.25); this.dropLeft = 0; c.led.over = null; c.rumble = 0; this.lcd.clearNamed(); this.lcd.camRoll = 0; this.lcd.holdVisible = true; this.m.canStart = true; this.ui.navi(null); this.toIdle(true); this.setHolds(); }
  *demoSen() { this.senbare(); yield* this.wait(2.6); this.demoDone = true; }
  *demoRush(s) { this.rushScene(false); this.bgm('rush'); this.ledBase(); this.spinReels(); yield* this.withBody(this.wait(0.8), (dt) => this.flyStep(dt)); this.stopReel(0, s.sym[0], 0.2); this.stopReel(2, s.sym[2], 0.3); yield* this.withBody(this.wait(0.7), (dt) => this.flyStep(dt)); yield* this.rushBattle(s); if (s.hit) yield* this.win(s); this.demoDone = true; }
  *demoJudge() { const s = { rush: true, promote: true }; this.lcd.setStage(6, 0); this.lcd.reelLayout('hide', true); this.lcd.A.group.visible = true; yield* this.judgeRush(s); this.demoDone = true; }

  /* ---------- 小物 ---------- */
  se(n, o) { this.audio.se(n, o); }
  bgm(n, f) { this.audio.bgm(n, f); }
  led(p, a, b, g) { this.cab.led.set(p, a, b, g); }
  ledBase() { const m = this.m, rl = this.inRush; if (m.state === 'lt' || rl === 'lt') this.led(6, 0xffc030, 0xffffff, 1.2); else if (m.state === 'rush' || rl) this.led(3, 0xffffff, 0xffffff, 1.0); else if (this.inZone) this.led(1, 0x7ab8ff, 0x3020a0, 1.2); else this.led(...NORMAL_LED[this.baseStage]); }
  vibrate(p) { if (this.save.data.set.reba && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { /* 対応していない端末 */ } }
  rumble(sec) { this.cab.rumble = sec; this.vibrate(Array.from({ length: Math.ceil(sec / 0.12) }, () => [80, 40]).flat()); this.se('reba', { d: sec }); }
  dropHead(sec, hot) { const c = this.cab; c.dropT = 1; c.jawT = 0.75; c.eye = 3.2; c.eyeC.set(...(hot ? [1.8, 0.25, 0.1] : [0.5, 1.1, 1.8])); c.headShake = 1; this.se('drop'); this.lcd.shake = 1; this.lcd.flash(hot ? 0xff6040 : 0x80c0ff, 0.8, 3); c.led.burst(2, hot ? 0xff2010 : 0x40a0ff, 0xffffff, 1.6, sec); this.dropLeft = sec; this.vibrate(180); }
  tickDrop(dt) { if (this.dropLeft > 0) { this.dropLeft -= dt; if (this.dropLeft <= 0) { const c = this.cab; c.dropT = 0; c.jawT = 0.05; c.eye = 0.8; c.eyeC.set(1.9, 1.1, 0.25); } } }
  slam(str, style, h, y, d, o) { const lcd = this.lcd; o = o || {}; return lcd.text(str, style, h, (s, t) => { const k = easeOut(range(t, 0, 0.16), 3); s.s = lerp(2.6, 1, k) * (1 + t * 0.02) * Math.min(1, 2.26 / s.tw); s.a = range(t, 0, 0.08) * (1 - range(t, d - 0.22, d)); s.x = o.x || 0; s.y = y; s.rot = (o.rot || 0) + (1 - k) * 0.12; s.mat.uniforms.uShine.value = -0.4 + (t - 0.6) * 2.2; s.mat.uniforms.uGain.value = 1 + 1.6 * (1 - range(t, 0.1, 0.35)); return t < d; }, o); }
  telop(str, style, d, o) { o = Object.assign({ font: 'brush', size: 110, z: 48 }, o || {}); this.se('text'); for (const q of [this.tel, this.telB]) if (q && q.tag === 'tel') q.hide(); const y0 = o.y === undefined ? -0.64 : o.y; this.telB = this.band(y0, 0.215, d); this.telB.tag = 'tel'; const T = this.tel = this.lcd.text(str, style || 'telop', 0.158, (s, t) => { s.y = y0; s.x = 0; const mx = 2.3 / s.tw; s.s = Math.min(1, mx); s.a = range(t, 0, 0.12) * (1 - range(t, d - 0.25, d)); s.mat.uniforms.uWipe.value = range(t, 0, 0.45); return t < d; }, o); T.tag = 'tel'; return T; }
  /* 字幕のうしろに敷く黒い帯 */
  band(y, h, d) { return this.lcd.spr(Director.bandTex(), 1, 47).show((q, t) => { q.x = 0; q.y = y; q.sx = 2.62; q.sy = h * easeOut(range(t, 0, 0.18), 3) * (1 - easeIn(range(t, d - 0.18, d), 2)); return t < d; }); }
  static bandTex() { const k = 'band'; if (TextCache.has(k)) return TextCache.get(k); const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'), a = g.createLinearGradient(0, 0, 256, 0); [[0, 0], [0.16, 0.80], [0.84, 0.80], [1, 0]].forEach(e => a.addColorStop(e[0], `rgba(2,4,12,${e[1]})`)); g.fillStyle = a; g.fillRect(0, 0, 256, 64); const b = g.createLinearGradient(0, 0, 256, 0); [[0, 0], [0.3, 0.8], [0.7, 0.8], [1, 0]].forEach(e => b.addColorStop(e[0], `rgba(255,214,130,${e[1]})`)); g.fillStyle = b; g.fillRect(0, 1, 256, 2.4); g.fillRect(0, 60.6, 256, 2.4); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { w: 1, h: 1 }; TextCache.set(k, t); return t; }
  sparksAt(x, y, n, c, sp) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = (0.3 + Math.random()) * (sp || 1); this.lcd.sparks.emit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d: 1.6, g: 0.5, life: 0.5 + Math.random() * 0.8, s: 0.03 + Math.random() * 0.05, c: c || [1.6, 1.1, 0.4], star: Math.random() < 0.4 }); } }
  burst3(p, n, c, sp, sz) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, b = Math.acos(Math.random() * 2 - 1), v = (0.25 + Math.random()) * (sp || 8); this.lcd.fx.emit({ x: p.x, y: p.y, z: p.z, vx: Math.sin(b) * Math.cos(a) * v, vy: Math.cos(b) * v, vz: Math.sin(b) * Math.sin(a) * v, d: 1.8, g: 1.5, life: 0.5 + Math.random() * 1, s: (sz || 0.22) * (0.5 + Math.random()), c, star: Math.random() < 0.3 }); } }
  thunder(x, k) { const l = this.lcd; l.boltFlash = Math.max(l.boltFlash, k || 1); l.bg.uniforms.uBoltPos.value.set((x || 0) * 0.05, 0.45); l.bolts.add(new V3((x || 0) + (Math.random() - 0.5) * 4, 14, -8 - Math.random() * 6), new V3((x || 0) + (Math.random() - 0.5) * 3, -3.5, -8 - Math.random() * 4), { w: 0.42 }); this.se(k > 0.9 ? 'thunder' : 'thunderS'); this.cab.led.boost = Math.max(this.cab.led.boost, 0.8 * (k || 1)); }
  streaks(dt, n, c, dir) { const l = this.lcd; this._st = (this._st || 0) + dt * n; while (this._st > 1) { this._st--; l.fx.emit({ x: (Math.random() - 0.5) * 18, y: (Math.random() - 0.5) * 12, z: dir > 0 ? -16 : 10, vz: 26 * dir, life: 1.1, s: 0.05 + Math.random() * 0.09, c }); } }
  aura(D, dt, c, n) { this._au = (this._au || 0) + dt * (n || 40); while (this._au > 1) { this._au--; const f = D.pts[rndInt(110)]; if (f) this.lcd.fx.emit({ x: f.x + (Math.random() - 0.5) * 1.4, y: f.y + (Math.random() - 0.5) * 1.4, z: f.z + (Math.random() - 0.5) * 1.4, vy: 0.8 + Math.random(), life: 0.5 + Math.random() * 0.5, s: 0.10 + Math.random() * 0.12, c, star: Math.random() < 0.3 }); } }
  cam(px, py, pz, ax, ay, az, fov) { const l = this.lcd; l.camPos.set(px, py, pz); l.camAt.set(ax, ay, az); if (fov) l.fov = fov; }
  camHome() { this.cam(0, 0.4, 12, 0, 0.6, 0, 40); this.lcd.camRoll = 0; }
  zoomView(on) { this.wantZoom = !!on; }

  /* ---------- 図柄 ---------- */
  spinReels() { this.lcd.reels.forEach((r, i) => { r.rainbow = false; r.shake = 0; r.spin(17 + i); }); this.se('spin'); }
  stopReel(i, n, d, b) { this.lcd.reels[i].stop(n, d || 0.36, b); this.se('stop', { i }); }
  setHolds() { const m = this.m, l = this.lcd, cur = m.spin ? (m.spin.shown || 'white') : null; const list = m.rushLike || m.eholds.length ? m.eholds.map(h => h.shown || 'white') : m.holds.map(h => h.shown || 'white'); l.setHolds(cur, list, m.rushLike ? 'right' : 'left'); }
  /* 保留の色を最終色へ近づける。昇格したら true */
  upHold(s, force) { const now = HOLD_COLORS.indexOf(s.shown || 'white'), fin = HOLD_COLORS.indexOf(s.color); if (now >= fin) return false; let to = fin; if (!force && fin - now > 1 && rnd() < 0.55) to = now + 1 + rndInt(fin - now); s.shown = HOLD_COLORS[to]; return true; }

  /* ---------- 台からの知らせ ---------- */
  event(n, d) {
    if (n === 'hold') this.onHold(d); else if (n === 'spinStart') { this.idleT = 0; this.bgGen = null; this.setHolds(); this.play(d.src === 2 && this.m.rushLike ? this.rushSpin(d) : this.normalSpin(d)); }
    else if (n === 'spinEnd') this.setHolds(); else if (n === 'bonusStart') this.play(this.bonus(d)); else if (n === 'round') this.onRound(d); else if (n === 'roundEnd') this.se('roundEnd'); else if (n === 'count') this.onCount(d); else if (n === 'bonusEnd') this.play(this.bonusEnd(d)); else if (n === 'rushStart') this.play(this.rushIntro(d)); else if (n === 'rushEnd') this.play(this.rushEnd(d)); else if (n === 'toNormal') this.play(this.backToNormal(d)); else if (n === 'pay' && this.m.state === 'bonus' && d.kind === 'att') this.total += d.n; else if (n === 'gate') { this.cab.gateFlash = 1; this.se('gate'); } else if (n === 'door' && d.id === 'den' && d.open) this.se('den');
  }
  onHold(d) {
    const m = this.m, s = d.spin; if (d.src === 2) { s.shown = 'white'; if (m.rushLike) { this.setHolds(); this.se('hold2'); } return; }
    s.shown = 'white'; const lv = HOLD_COLORS.indexOf(s.color);
    if (m.state === 'normal') { if (lv > 0 && (lv <= 2 ? rnd() < 0.6 : rnd() < 0.22)) this.upHold(s); if (s.flags.sen) this.senbare(); if (s.flags.zone && m.holds.length >= 2 && !this.zoneFor && rnd() < 0.7) this.zoneFor = s; }
    this.setHolds(); const i = d.n; if (s.shown !== 'white') { this.lcd.popHold(i, 1.7); this.se('holdUp', { lv: HOLD_COLORS.indexOf(s.shown) }); } else this.se('hold');
  }
  /* 先雷：入賞した瞬間に台全体が吠える */
  senbare() { const c = this.cab; this.se('sen'); c.led.burst(2, 0xffffff, 0x2a7cff, 1.8, 1.1); c.led.boost = 1.5; c.eye = 3; c.headShake = 0.8; c.jawT = 0.5; this.dropLeft = Math.max(this.dropLeft || 0, 1.1); this.lcd.flash(0xa0d8ff, 0.75, 2.4); this.lcd.aberr = 0.05; this.vibrate([60, 40, 60, 40, 160]); this.lcd.bolts.add(new V3(-9, 6, -4), new V3(9, -2, -4), { w: 0.4 }); }

  /* ---------- 待機 ---------- */
  toIdle(now) { this.inRush = null; const l = this.lcd; l.hideProps(); l.clearPool(); l.fade = l.fadeT = 0; this.camHome(); l.setStage(this.baseStage, now ? 0 : 0.8, 0); l.bg.uniforms.uSpeed.value = 1; l.reelLayout('normal', now); l.reels.forEach(r => { if (r.mode !== 'stop' && r.mode !== 'land') r.snap(1 + rndInt(9)); }); this.ledBase(); this.zoomView(false); this.pushOff(); this.bgm(this.baseStage ? 'dawn' : 'moon'); l.dim = 1; this.cab.rightNavi = false; }
  idle(dt) {
    this.idleT += dt; if (this.idleT > 14 && !this.bgGen) { this.idleT = 0; this.bgGen = this.miniFly(rnd() < 0.5 ? 1 : -1, -15); }
  }
  /* 遠くを龍が横切る */
  *miniFly(dir, z, skin) {
    const l = this.lcd, A = l.A; A.setSkin(skin || 'blue'); A.group.visible = true; A.u.uFog.value = 0.035; A.u.uFogC.value.set(this.baseStage ? 0xff9a60 : 0x123050).convertSRGBToLinear(); A.u.uGlowAmt.value = 0.2; A.u.uKey.value.set(0.5, 0.6, -0.2);
    yield* this.shot(6.2, (t, k, dt) => { const u = t * 10.5; A.update(dt, (s, o) => { const v = u - s; o.set(dir * (-22 + v), 1.8 + Math.sin(v * 0.34) * 1.5 + v * 0.05, z + Math.sin(v * 0.2) * 3); }, 0.15); if (t > 1.2 && t < 1.25) this.se('roarFar'); });
    A.group.visible = false; A.u.uFog.value = 0;
  }

  /* ---------- 通常時の1回転 ---------- */
  *normalSpin(s) {
    const l = this.lcd, m = this.m, p = s.pattern; this.stageCount++;
    if (!m.rushLike && this.stageCount > 28 && p === 'none' && !this.zoneFor) { this.stageCount = 0; this.baseStage ^= 1; this.inZone = false; this.se('whoosh'); this.toIdle(false); }
    /* 雷鳴ゾーンの出入り */
    if (this.zoneFor && !this.inZone) yield* this.zoneIn(); else if (s.flags.zone && !this.inZone && p !== 'freeze') yield* this.zoneIn();
    if (this.inZone && !this.zoneFor && !s.flags.zone) this.zoneOut();
    l.holdVisible = true; l.reelLayout('normal'); this.spinReels(); const wait = s.wait || 0;
    if (p === 'freeze') { yield* this.freeze(s); return; }
    if (p === 'full') { yield* this.fullReel(s); return; }
    /* 待っている保留の色が変わることがある */
    for (const h of m.holds) if (h.color !== h.shown && rnd() < 0.4 && this.upHold(h)) { this.setHolds(); this.lcd.popHold(1 + m.holds.indexOf(h), 1.7); this.se('holdUp', { lv: HOLD_COLORS.indexOf(h.shown) }); }
    const fast = p === 'none' && !s.giji; const T = fast ? (wait >= 3 ? 1.9 : wait === 2 ? 3.0 : wait === 1 ? 4.4 : 5.8) * (s.quick ? 0.6 : 1) : 4.6;
    let side = null; if (fast && T > 4 && rnd() < 0.26) side = this.smallTalk(); if (!fast && s.flags.koi) side = this.koiRun(s); else if (!fast) side = this.stepUp(s);
    yield* this.withSide(T * 0.45, side); if (s.shown !== s.color && this.upHold(s, true)) { this.setHolds(); l.popHold(0, 2); this.se('holdUp', { lv: HOLD_COLORS.indexOf(s.shown) }); if (HOLD_COLORS.indexOf(s.shown) >= 4) { this.cab.led.burst(2, s.shown === 'red' ? 0xff1a10 : 0xffc030, 0xffffff, 1.4, 0.9); l.shake = 0.5; } yield* this.withSide(0.5, side); }
    /* 擬似連 */
    for (let g = 0; g < s.giji; g++) { yield* this.withSide(1.0, side); side = null; const n = this.fakeSyms(); this.stopReel(0, n[0]); yield* this.wait(0.35); this.stopReel(2, n[2]); yield* this.wait(0.4); this.stopReel(1, n[1], 0.5); yield* this.wait(0.5); yield* this.giji(g + 2, s); }
    if (p === 'none') { yield* this.withSide(T * 0.18, side); this.stopReel(0, s.sym[0]); yield* this.withSide(Math.min(0.42, T * 0.13), side); this.stopReel(2, s.sym[2]); yield* this.withSide(Math.min(0.5, T * 0.15), side); this.stopReel(1, s.sym[1]); yield* this.wait(0.5); if (side) yield* this.finishSide(side); this.finish(s); return; }
    /* リーチ */
    yield* this.withSide(1.0, side); this.stopReel(0, s.sym[0]); yield* this.wait(0.55); this.se('charge'); l.reels[2].creep(9); yield* this.wait(0.55); this.stopReel(2, s.sym[0], 0.5); yield* this.wait(0.42); if (side) yield* this.finishSide(side); yield* this.reachCall(s); yield* this.normalReach(s, p === 'nreach');
    if (p === 'nreach') { if (s.hit) { yield* this.win(s); return; } this.finish(s); return; }
    yield* this.develop(s); if (p === 'sp1') yield* this.spThunder(s); else if (p === 'sp2') yield* this.spCrimson(s); else yield* this.spEclipse(s);
    if (s.hit) yield* this.win(s); else { yield* this.loseOut(s); this.finish(s); }
  }
  *withSide(d, side) { let t = 0; while (t < d) { const dt = yield; t += dt; if (side && !side.done) { const r = side.next(dt); if (r.done) side.done = true; } } }
  *finishSide(side) { let n = 0; while (!side.done && n < 6) { const dt = yield; n += dt; if (side.next(dt).done) side.done = true; } }
  fakeSyms() { const a = 1 + rndInt(9); let c = 1 + rndInt(9); while (c === a) c = 1 + rndInt(9); return [a, 1 + rndInt(9), c]; }
  finish(s) {
    const l = this.lcd; if (this.zoneFor === s) this.zoneFor = null; this.zoomView(false); l.reelLayout('normal'); this.pushOff(); this.ledBase(); l.holdVisible = true; this.endSpin();
    if (this.audio.want === 'reach') this.bgm(this.inZone ? 'zone' : this.baseStage ? 'dawn' : 'moon', 0.6);
    if (this.m.state === 'normal' && !this.m.holds.length && this.inZone && !this.zoneFor) this.zoneOut();
  }
  *zoneIn() { this.inZone = true; const l = this.lcd; this.se('zone'); l.flash(0xc0e0ff, 0.9, 2.2); l.setStage(2, 0.5); l.fxq.material.uniforms.uRain.value = 0.8; this.thunder(-3, 1.2); this.ledBase(); this.bgm('zone', 0.4); this.slam('雷鳴ノ刻', 'purple', 0.40, 0.42, 1.7, { rot: 0.03 }); yield* this.wait(0.35); this.thunder(4, 1); yield* this.wait(1.0); }
  zoneOut() { this.inZone = false; const l = this.lcd; l.fxq.material.uniforms.uRain.value = 0; l.setStage(this.baseStage, 1.0); this.ledBase(); this.bgm(this.baseStage ? 'dawn' : 'moon', 0.8); }

  /* ---------- 予告いろいろ ---------- */
  *smallTalk() { const k = rndInt(4); if (k === 0) { yield* this.miniFly(rnd() < 0.5 ? 1 : -1, -17); return; } if (k === 1) { this.telop(pick(['潮が、満ちる。', '月が、啼いている。', '遠雷――', '龍は、まだ眠っている。', '風向きが、変わった。']), 'telop', 2.4); yield* this.wait(2.4); return; } if (k === 2) { this.thunderFar(); yield* this.wait(0.8); this.thunderFar(); yield* this.wait(1); return; } this.se('shine'); for (let i = 0; i < 26; i++) { this.lcd.fx.emit({ x: (Math.random() - 0.5) * 12, y: -2 + Math.random() * 3, z: Math.random() * 4, vy: 0.9 + Math.random(), life: 2 + Math.random(), s: 0.12, c: [0.5, 0.9, 1.4], tw: 9, star: true }); } yield* this.wait(1.6); }
  thunderFar() { const l = this.lcd; l.boltFlash = Math.max(l.boltFlash, 0.5); l.bolts.add(new V3(-8 + Math.random() * 16, 12, -28), new V3(-8 + Math.random() * 16, -1, -28), { w: 0.28, branch: 2 }); this.se('thunderS', { v: 0.5 }); }
  /* 龍珠ステップアップ */
  *stepUp(s) {
    const l = this.lcd, max = s.hit ? pickW([[3, 14], [4, 46], [5, 40]]) : ({ nreach: pickW([[1, 40], [2, 45], [3, 15]]), sp1: pickW([[2, 40], [3, 52], [4, 8]]), sp2: pickW([[2, 14], [3, 50], [4, 36]]), sp3: pickW([[3, 26], [4, 62], [5, 12]]), none: 1 })[s.pattern] || 1; const C = [0x3a8cff, 0x3a8cff, 0x30e080, 0xff3020, 0xffc030], W = ['壱ノ雷', '弐ノ雷', '参ノ雷', '肆ノ雷', '龍ノ息吹'], S = ['blue', 'blue', 'green', 'red', 'gold']; l.orb.visible = true; l.orb.position.set(0, 3.0, 2);
    for (let i = 0; i < max; i++) { l.orb.material.uniforms.c.value.copy(COL(C[i])); this.se('step', { i }); this.slam(W[i], S[i], 0.30, 0.66, 0.85); this.sparksAt(0, 0.62, 16 + i * 8, null, 0.9); l.bolts.add(new V3((i % 2 ? 1 : -1) * 7, 7, 0), new V3(0, 3, 2), { w: 0.22 + i * 0.05 }); if (i >= 3) { l.shake = 0.5; this.cab.led.burst(1, C[i], 0xffffff, 1.5, 0.8); } yield* this.shot(0.62, (t) => { const r = 0.42 + i * 0.11 + Math.sin(t * 20) * 0.02 + 0.25 * (1 - range(t, 0, 0.2)); l.orb.scale.setScalar(r); l.glow(0, l.orb.position, r * 6, C[i], 0.8); }); }
    yield* this.shot(0.3, (t, k) => { l.orb.scale.setScalar(0.5 * (1 - k)); l.glow(0, l.orb.position, 3 * (1 - k), C[max - 1], 0.8); }); l.orb.visible = false; l.glow(0, null);
  }
  /* 鯉の群れ（登竜門） */
  *koiRun(s) { const l = this.lcd, gold = s.hit ? rnd() < 0.42 : rnd() < 0.05; this.se('koi'); l.koiSwarm(gold); this.cab.led.burst(gold ? 3 : 1, gold ? 0xffc030 : 0xff6a3a, 0xffffff, 1.5, 2.6); l.flash(gold ? 0xffd060 : 0x80d0ff, 0.6, 2.5); yield* this.wait(0.5); this.slam(gold ? '金鱗登龍' : '登龍門', gold ? 'gold' : 'red', 0.42, 0.40, 1.9, { rot: -0.04 }); yield* this.wait(2.4); }
  /* 擬似連：落雷でもう一度回りだす */
  *giji(n, s) {
    const l = this.lcd; l.reels.forEach(r => { r.shake = 1; }); this.se('charge'); yield* this.wait(0.28); this.thunder(0, 1.3); l.flash(0xffffff, 0.8, 4); l.shake = 0.8; const st = n >= 4 ? 'gold' : n === 3 ? 'red' : 'blue'; this.slam('再撃 ×' + n, st, 0.36, 0.60, 1.3, { rot: 0.04 }); this.cab.led.burst(2, n >= 3 ? 0xff2010 : 0x3a8cff, 0xffffff, 1.5, 0.8); this.se('giji', { n }); this.spinReels(); if (n >= 3) { l.reels.forEach(r => r.glow = 1); } yield* this.wait(0.45);
  }
  *reachCall(s) {
    const l = this.lcd; l.reelLayout('reach'); l.reels[0].glow = l.reels[2].glow = 1.2; this.se('reach'); this.bgm('reach', 0.15); l.flash(0xffffff, 0.45, 5); this.cab.led.burst(1, 0xffb030, 0xff3010, 1.3, 1.6); l.fxq.material.uniforms.uFC.value.set(1, 0.95, 0.8); l.fxq.material.uniforms.uFocus.value = 0.8;
    this.slam('リーチ', s.sym[0] === 7 ? 'rainbow' : s.sym[0] % 2 ? 'red' : 'blue', 0.52, 0.02, 1.15, { rot: 0.05 }); this.sparksAt(-0.84, 0.1, 20); this.sparksAt(0.84, 0.1, 20); yield* this.wait(1.15); l.fxq.material.uniforms.uFocus.value = 0;
  }
  /* 中図柄がゆっくり送られるノーマルリーチ */
  *normalReach(s, final) {
    const l = this.lcd, r = l.reels[1], n = s.sym[0]; this.led(1, 0xffa030, 0x802000, 1.1); l.boltFlash = 0.4;
    if (!final) { r.creep(5); yield* this.wait(1.5); r.creep(2.4); yield* this.wait(1.1); return; }
    /* 狙いの図柄がゆっくり降りてきて、止まるか、滑るか */
    r.creep(6.5); yield* this.wait(1.6); r.creep(3.2); let guard = 0; while (r.sym(r.pos) !== ((n + 2) % 9) + 1 && guard < 5) guard += yield; r.creep(1.5); this.se('heart'); this.cab.led.set(4, 0xff3010, 0xffffff, 1.2); guard = 0; while (r.sym(r.pos) !== n && guard < 6) guard += yield; r.creep(0.55); this.se('heart'); yield* this.wait(0.7);
    if (s.hit) { this.se('charge'); r.creep(0.18); yield* this.wait(0.6); r.stop(n, 0.3, 1); return; }
    if (s.sym[1] === ((n + 7) % 9) + 1) { r.stop(s.sym[1], 1.0, 0); } else { r.stop(n, 0.35, 0); yield* this.wait(0.5); r.mode = 'land'; r.from = r.pos; r.to = r.pos + 1; r.lt = 0; r.ld = 0.35; r.bounce = 0; r.setCell(r.cells[0], n); s.sym[1] = r.sym(r.to); } this.se('miss'); yield* this.wait(1.1);
  }
  *develop(s) { const l = this.lcd; this.se('dev'); l.shake = 0.7; l.flash(0xffffff, 1, 1.6); this.zoomView(true); yield* this.wait(0.12); l.reelLayout('corner'); l.holdVisible = false; l.fxq.material.uniforms.uRain.value = 0; }
  /* SPリーチの題名 */
  *title(word, sub, style, skin, stage) {
    const l = this.lcd; l.setStage(stage, 0); l.hideProps(); l.fxq.material.uniforms.uDark.value = 0.55; l.fxq.material.uniforms.uBar.value = 1; this.camHome(); this.se('title'); const D = l.B; D.setSkin(skin); D.group.visible = true; D.u.uGlowAmt.value = 0.9; D.u.uRimPow.value = 1.7;
    this.slam(word, style, 0.50, 0.06, 2.5, { z: 50 }); this.band(-0.56, 0.20, 2.4); l.text(sub, 'telop', 0.145, (q, t) => { q.y = -0.56; q.a = range(t, 0.35, 0.6) * (1 - range(t, 2.1, 2.4)); q.mat.uniforms.uWipe.value = range(t, 0.3, 0.9); return t < 2.4; }, { font: 'brush', size: 100, z: 51 });
    yield* this.shot(2.4, (t, k, dt) => { this.cam(3.4 - t * 0.3, 1.0, 5.2, 0, 0.5, 0, 34); D.update(dt, (a, o) => o.set(Math.sin(a * 0.4) * 0.8 * Math.min(1, a * 0.2), Math.sin(a * 0.5 + t) * 0.5 * Math.min(1, a * 0.2), -a), 0.15 + 0.5 * range(t, 0.7, 1.2)); if (Math.abs(t - 0.75) < dt) this.se('roar2'); }); D.group.visible = false; D.u.uRimPow.value = 2.6; l.fxq.material.uniforms.uDark.value = 0; l.flash(0xffffff, 0.8, 3);
  }
  /* カットイン＋必要なら龍頭落下 */
  *cutIn(s, word) { const hot = s.cutin === 'red' || s.cutin === 'gold' || s.cutin === 'rainbow'; this.lcd.cutin(s.cutin, 'blue', word || { blue: '好機', green: '好機', red: '激熱', gold: '極熱', rainbow: '龍神' }[s.cutin], 1.7); this.se(hot ? 'cutHot' : 'cut'); this.cab.led.burst(s.cutin === 'rainbow' ? 3 : 1, { blue: 0x3a8cff, green: 0x30e080, red: 0xff2010, gold: 0xffc030, rainbow: 0xffffff }[s.cutin], 0xffffff, 1.6, 1.7); yield* this.wait(1.6); }

  /* ---------- ボタン ---------- */
  press() { this.pressed++; this.cab.pushDown = 1; if (this.waitPush) return true; if (this.m.state === 'normal' && !this.gen) { this.baseStage ^= 1; this.stageCount = 0; this.se('whoosh'); this.lcd.flash(0xffffff, 0.35, 4); this.toIdle(false); } return false; }
  pushOff() { this.waitPush = false; this.cab.pushMode = 'off'; if (this.btn) { this.btn.hide(); this.btn = null; } this.ui.pushHint(null); }
  /* 押されるか、時間切れまで待つ */
  *push(color, sec, label) {
    const l = this.lcd, c = this.cab; c.pushMode = color; this.waitPush = true; const n0 = this.pressed; this.se('pushOn', { hot: color !== 'blue' }); this.ui.pushHint(label || 'PUSH'); c.led.burst(4, color === 'blue' ? 0x3a8cff : color === 'gold' ? 0xffc030 : 0xff2010, 0xffffff, 1.5, sec);
    this.btn = l.spr(Director.btnTex(color), 1, 46).show((q, t) => { q.x = 0; q.y = -0.40; q.s = (0.62 + 0.04 * Math.sin(t * 16)) * easeOut(range(t, 0, 0.18), 3); q.mat.uniforms.uGain.value = 1 + 0.35 * Math.max(0, Math.sin(t * 16)); }); const bar = l.spr(Director.barTex(), 1, 47).show((q, t) => { q.y = -0.785; const k = 1 - t / sec; q.sx = 0.62 * Math.max(0.001, k); q.sy = 0.05; return t < sec; });
    let t = 0; while (t < sec && this.pressed === n0) t += yield; bar.hide(); if (this.btn) { const b = this.btn; b.show((q, tt) => { q.x = 0; q.y = -0.40; q.s = 0.62 + tt * 2.4; q.a = 1 - tt * 5; return tt < 0.2; }); this.btn = null; } this.waitPush = false; c.pushMode = 'off'; c.pushDown = 1; this.ui.pushHint(null); this.se('pushHit'); this.vibrate(40);
  }
  /* 連打。戻り値は 0〜1 の押し込み具合を f に渡し続ける */
  *mash(sec, f) {
    const l = this.lcd, c = this.cab; c.pushMode = 'red'; this.waitPush = true; let n = this.pressed, g = 0; this.se('pushOn', { hot: true }); this.ui.pushHint('連打！'); this.btn = l.spr(Director.btnTex('red', '連打'), 1, 46).show((q, t) => { q.y = -0.52; q.s = 0.46 + 0.05 * (Math.floor(t * 10) % 2); }); let t = 0;
    while (t < sec) { const dt = yield; t += dt; const d = this.pressed - n; n = this.pressed; if (d > 0) { g += d * 0.055; this.se('mash'); c.pushDown = 1; l.shake = Math.max(l.shake, 0.35); } g += dt / sec * 0.55; f(Math.min(1, g), t, dt); } if (this.btn) { this.btn.hide(); this.btn = null; } this.waitPush = false; c.pushMode = 'off'; this.ui.pushHint(null);
  }
  static btnTex(color, label) {
    const k = 'btn' + color + (label || ''); if (TextCache.has(k)) return TextCache.get(k); const c = document.createElement('canvas'); c.width = c.height = 384; const g = c.getContext('2d'), P = { blue: ['#9fd8ff', '#1a62f0', '#04185a'], red: ['#ffb8a0', '#f01c14', '#5a0004'], gold: ['#fff6c0', '#ffb51a', '#7a3a00'], rainbow: ['#ffffff', '#ff40c0', '#2030c0'] }[color]; const m = 192;
    let r = g.createLinearGradient(0, 40, 0, 344); r.addColorStop(0, '#ffffff'); r.addColorStop(0.5, '#8a92a8'); r.addColorStop(0.55, '#40485c'); r.addColorStop(1, '#d8deec'); g.fillStyle = r; g.shadowColor = P[1]; g.shadowBlur = 40; g.beginPath(); g.arc(m, m, 150, 0, 7); g.fill(); g.shadowBlur = 0; r = g.createRadialGradient(m, m - 40, 10, m, m, 130); r.addColorStop(0, P[0]); r.addColorStop(0.4, P[1]); r.addColorStop(1, P[2]); if (color === 'rainbow') { r = g.createLinearGradient(60, 0, 324, 0); ['#ff4a5a', '#ffb03a', '#e8e040', '#4ae080', '#40b0ff', '#a060ff'].forEach((q, i) => r.addColorStop(i / 5, q)); } g.fillStyle = r; g.beginPath(); g.arc(m, m, 128, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.38)'; g.beginPath(); g.ellipse(m, m - 62, 92, 48, 0, 0, 7); g.fill(); g.font = (label ? 92 : 78) + 'px ' + FONT_MAIN; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 16; g.strokeText(label || 'PUSH', m, m + 10); g.fillStyle = '#fff'; g.fillText(label || 'PUSH', m, m + 10); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { w: 1, h: 1 }; TextCache.set(k, t); return t;
  }
  static barTex() { const k = 'bar'; if (TextCache.has(k)) return TextCache.get(k); const c = document.createElement('canvas'); c.width = 64; c.height = 8; const g = c.getContext('2d'), r = g.createLinearGradient(0, 0, 64, 0); r.addColorStop(0, '#ff3020'); r.addColorStop(0.5, '#ffd040'); r.addColorStop(1, '#ffffff'); g.fillStyle = r; g.fillRect(0, 0, 64, 8); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { w: 1, h: 1 }; TextCache.set(k, t); return t; }

  /* ---------- 龍の動きの型 ---------- */
  /* 進行方向(-z)へ飛び続ける */
  runPath(u, a, b) { return (s, o) => { const v = u - s, w = Math.min(1, 0.25 + s * 0.12); o.set(Math.sin(v * 0.36) * a * w, 0.4 + Math.sin(v * 0.27 + 1) * b * w, s * 0.96); }; }
  /* 左右からにらみ合う */
  facePath(h, d, t, am) { return (s, o) => o.set(h.x - d * s * 0.82, h.y + Math.sin(s * 0.55 - t * 2.6) * (am || 0.95) * Math.min(1, s * 0.22), h.z - s * 0.42); }
  /* らせん */
  coilPath(u, ph, r, up) { return (s, o) => { const v = u - s, a = v * 0.52 + ph; o.set(Math.cos(a) * r, (v * up) - 3.2, Math.sin(a) * r); }; }

  /* ---------- SP1：雷雲突破 ---------- */
  *spThunder(s) {
    const l = this.lcd, A = l.A; yield* this.title('雷雲突破', '雲の向こうに、龍珠がある。', 'blue', 'blue', 2); this.bgm('sp1', 0.1); this.led(1, 0x5ab0ff, 0x102080, 1.2); const F = l.fxq.material.uniforms; F.uBar.value = 1; F.uRain.value = 1; l.bg.uniforms.uSpeed.value = 7; A.setSkin('blue'); A.group.visible = true; A.u.uGlowAmt.value = 0.5; A.u.uKey.value.set(0.3, 0.8, 0.3); let u = 0, nx = 0.6;
    const fly = (dt, a, b, mouth) => { u += dt * 11; A.update(dt, this.runPath(u, a, b), mouth); this.streaks(dt, 40, [0.4, 0.7, 1.3], 1); A.u.uFlash.value = l.boltFlash * 0.7; };
    this.telop('――啼け。空が、割れるまで。', 'telop', 2.6); yield* this.shot(3.4, (t, k, dt) => { this.cam(7.2 - t * 0.5, 1.9, -5.4 + t * 0.7, 0, 0.5, 1.6, 44); fly(dt, 1.5, 1.0, 0.2); nx -= dt; if (nx < 0) { nx = 0.7 + Math.random() * 0.5; this.thunder((Math.random() - 0.5) * 16, 0.8); } });
    yield* this.shot(2.6, (t, k, dt) => { this.cam(-1.2 + t * 0.5, 0.9, -8.5 + t * 0.6, 0, 0.5, 2, 40); fly(dt, 2.0, 1.2, 0.35); nx -= dt; if (nx < 0) { nx = 0.55; this.thunder((Math.random() < 0.5 ? -1 : 1) * 6, 1); l.shake = 0.4; } }); A.lookAt = null; if (s.cutin && s.cutin !== 'blue') yield* this.withBody(this.cutIn(s), (dt) => fly(dt, 1.4, 1, 0.3)); if (s.flags.drop) this.dropHead(1.5, true);
    /* 龍珠へ */
    l.orb.visible = true; l.orb.material.uniforms.c.value.copy(COL(0xffc040)); l.orb.position.set(0, 1.0, -26); this.telop('届け――', 'telopGold', 1.8); this.se('charge'); F.uFocus.value = 0.35; yield* this.shot(3.0, (t, k, dt) => { this.cam(10.4 - t * 0.3, 1.5, -2.6, 0, 0.9, -2.7, 40); l.orb.position.z = lerp(-40, -5.6, smooth(k)); l.orb.scale.setScalar(1.2 + Math.sin(t * 9) * 0.06); l.glow(0, l.orb.position, 7, 0xffb030, 0.7); fly(dt, 1.0 * (1 - k * 0.7), 0.7, 0.25 + k * 0.5); });
    yield* this.withBody(this.push(s.flags.reba ? 'gold' : s.cutin === 'red' ? 'red' : 'blue', 3.0), (dt) => { fly(dt, 0.4, 0.3, 0.75 + Math.sin(this.uF * 20) * 0.04); l.glow(0, l.orb.position, 7 + Math.sin(this.uF * 18), 0xffb030, 0.9); }); if (s.flags.reba) this.rumble(1.2);
    if (s.hit) { l.flash(0xffffff, 1, 1.4); this.se('orb'); yield* this.shot(1.0, (t, k, dt) => { l.orb.position.z = lerp(-5.6, -1.7, easeIn(k, 2)); l.glow(0, l.orb.position, 7 + k * 12, 0xffc040, 1 + k); fly(dt, 0.2, 0.2, 1.0 - k * 0.8); }); this.burst3(l.orb.position, 90, [2, 1.3, 0.4], 12, 0.4); l.orb.visible = false; F.uRain.value = 0; }
    else { this.thunder(0, 1.6); l.flash(0xffffff, 1, 2.4); l.shake = 1; this.se('clash'); l.bolts.add(new V3(3, 12, -4), new V3(0, 0.6, 0), { w: 0.7, life: 0.6 }); l.orb.visible = false; l.glow(0, null); yield* this.shot(1.8, (t, k, dt) => { this.cam(2.6, 1.6 + k * 2, 8, 0, 0.6 - k * 5, -2, 42); A.update(dt * 0.6, (q, o) => { this.runPath(u, 0.5, 0.4)(q, o); o.y -= k * k * 9; o.x += Math.sin(q * 0.5 + t * 3) * k; }, 0.8); A.u.uFlash.value = Math.max(0, 1 - t * 1.5); }); }
    F.uRain.value = 0; F.uFocus.value = 0; l.bg.uniforms.uSpeed.value = 1;
  }
  *withBody(g, f) { for (;;) { const dt = yield; f(dt); const r = g.next(dt); if (r.done) return; } }

  /* ---------- SP2：紅蓮龍 ---------- */
  *spCrimson(s) {
    const l = this.lcd, A = l.A, B = l.B, F = l.fxq.material.uniforms; yield* this.title('紅蓮龍 襲来', '紅蓮の空が、道を塞ぐ。', 'red', 'red', 3); this.bgm('sp2', 0.1); this.led(1, 0xff4a10, 0x400000, 1.25); F.uBar.value = 1; A.setSkin('blue'); B.setSkin('red'); A.group.visible = B.group.visible = true; A.u.uGlowAmt.value = 0.4; B.u.uGlowAmt.value = 0.9; const ha = new V3(), hb = new V3(); l.bg.uniforms.uSpeed.value = 1.5;
    const ember = (dt) => { this._em = (this._em || 0) + dt * 26; while (this._em > 1) { this._em--; l.fx.emit({ x: (Math.random() - 0.5) * 16, y: -4, z: (Math.random() - 0.3) * 8, vy: 2 + Math.random() * 3, vx: (Math.random() - 0.5) * 1.5, life: 2, s: 0.06 + Math.random() * 0.08, c: [2, 0.7, 0.15], tw: 14 }); } };
    /* 対峙 */
    this.telop('退く翼は、持たない。', 'telop', 2.4); yield* this.shot(3.0, (t, k, dt) => { ember(dt); this.cam(Math.sin(t * 0.25) * 1.2, 0.8, 10.4 - k * 1.6, 0, 0.8, 0, 40); ha.set(-2.2 + Math.sin(t * 1.6) * 0.2, 0.9 + Math.sin(t * 2) * 0.15, 1.5); hb.set(2.3 + Math.sin(t * 1.4) * 0.2, 1.0 + Math.cos(t * 2) * 0.15, 1.5); A.update(dt, this.facePath(ha, 1, t), 0.2 + 0.5 * range(t, 0.5, 0.8) * (1 - range(t, 1.3, 1.6))); B.update(dt, this.facePath(hb, -1, t), 0.2 + 0.6 * range(t, 1.5, 1.8) * (1 - range(t, 2.6, 2.9))); if (Math.abs(t - 0.5) < dt / 1.9) this.se('roar'); if (Math.abs(t - 1.5) < dt / 1.9) { this.se('roar2'); l.shake = 0.5; } });
    /* 突進→激突 ×2 */
    for (let r = 0; r < 2; r++) { this.se('whoosh'); F.uFocus.value = 0.6; yield* this.shot(0.62, (t, k, dt) => { ember(dt); const e = easeIn(k, 2.4), d = r ? -1 : 1; this.cam(d * 1.5, 1.2 + r * 0.6, 8.6, 0, 0.8, 0, 46); ha.set(lerp(-6.5, -1.05, e), 0.8 + (r ? 0.6 : -0.3) * (1 - e), 1); hb.set(lerp(6.5, 1.15, e), 0.9 - (r ? 0.6 : -0.4) * (1 - e), 1); A.update(dt, this.facePath(ha, 1, t, 1.3), 0.7); B.update(dt, this.facePath(hb, -1, t, 1.3), 0.7); }); F.uFocus.value = 0; this.se('clash'); l.shake = 1; l.aberr = 0.04; l.flash(0xffd0a0, 0.85, 4); this.burst3(tmpA.set(0, 0.8, 2.4), 60, [2, 1.1, 0.4], 11, 0.3); l.bolts.add(new V3(-4, 4, 1), new V3(4, -2, 1), { w: 0.4 }); this.cab.led.boost = 1.2; yield* this.shot(0.85, (t, k, dt) => { ember(dt); const e = easeOut(k, 3); l.glow(0, tmpA.set(0, 0.8, 2.4), 9 * (1 - k), 0xffa040, 1.3); ha.set(-1.05 - e * 2.6, 0.8 + e * 0.6, 1); hb.set(1.15 + e * 2.4, 0.9 + e * 0.3, 1); A.update(dt, this.facePath(ha, 1, t, 1.2), 0.5); B.update(dt, this.facePath(hb, -1, t, 1.2), 0.5); }); }
    if (s.cutin) yield* this.withBody(this.cutIn(s), (dt) => { ember(dt); A.update(dt, this.facePath(ha, 1, this.uF), 0.3); B.update(dt, this.facePath(hb, -1, this.uF), 0.3); });
    /* 絡み合って昇る */
    this.telop(s.hit && rnd() < 0.5 ? '次の一撃で、決める。' : 'まだ、終われない。', s.cutin === 'red' || s.cutin === 'gold' ? 'telopRed' : 'telop', 2.6); let u = 6; F.uFocus.value = 0.2; if (s.flags.drop) this.dropHead(1.8, true); yield* this.shot(3.6, (t, k, dt) => { ember(dt); u += dt * (9 + t * 2.4); const y = u * 0.30 - 3.2; this.cam(Math.sin(t * 0.8) * 9, y - 0.6 + Math.sin(t) * 0.6, Math.cos(t * 0.8) * 9.5, 0, y - 1.4, 0, 46); A.update(dt, this.coilPath(u, 0, 2.0, 0.30), 0.55); B.update(dt, this.coilPath(u, Math.PI, 2.0, 0.30), 0.55); this.aura(A, dt, [0.4, 0.9, 1.8], 30); this.aura(B, dt, [1.8, 0.6, 0.2], 30); }); F.uFocus.value = 0;
    /* 最後の一撃 */
    l.flash(0xffffff, 0.9, 3); this.se('charge'); const pose = (dt) => { ember(dt); const w = Math.sin(this.uF * 3) * 0.1; this.cam(0, 0.9, 10.2, 0, 0.8, 0, 40); ha.set(-2.9, 0.9 + w, 1); hb.set(3.0, 1.0 - w, 1); A.update(dt, this.facePath(ha, 1, this.uF), 0.25); B.update(dt, this.facePath(hb, -1, this.uF), 0.35); A.u.uGlowAmt.value = 1; this.aura(A, dt, [0.5, 1, 2], 40); }; if (s.flags.reba) { this.rumble(1.4); yield* this.withBody(this.wait(0.9), pose); }
    yield* this.withBody(this.push(s.flags.reba || s.cutin === 'gold' ? 'gold' : s.cutin === 'red' ? 'red' : 'blue', 3.2), pose); F.uFocus.value = 1; this.se('whoosh'); yield* this.shot(0.42, (t, k, dt) => { const e = easeIn(k, 2.6); ha.set(lerp(-2.9, 0, e), 0.9, 1.6); hb.set(lerp(3.0, 0.9, e), 1.0, 0.4); A.update(dt, this.facePath(ha, 1, t, 0.5), 0.8); B.update(dt, this.facePath(hb, -1, t, 0.5), 0.8); });
    F.uFocus.value = 0; this.se('clashBig'); l.fade = 0; l.flash(0xffffff, 1, 0.9); l.shake = 1; this.cab.led.boost = 2; yield* this.outcome(s, A, B, [2, 0.7, 0.2]); l.bg.uniforms.uSpeed.value = 1;
  }
  /* 白く飛んだあと、どちらが残っているか */
  *outcome(s, A, B, ec) {
    const l = this.lcd, ha = new V3(), hb = new V3(); yield* this.shot(1.1, (t, k, dt) => { A.group.visible = B.group.visible = false; });
    if (s.hit) { A.group.visible = true; A.u.uGlowAmt.value = 1; this.se('roarWin'); l.shake = 0.8; yield* this.shot(1.9, (t, k, dt) => { this.cam(-2.4 + t * 0.3, 0.2, 7.4 - t * 0.6, -0.4, 1.3, 0, 44); ha.set(-0.2, 1.0 + easeOut(k, 2) * 1.2, 0.8); A.lookAt = tmpC.set(4, 6, 4); A.lookW = 0.7; A.update(dt, (q, o) => o.set(ha.x - q * 0.55, ha.y - 0.10 * q - Math.sin(q * 0.5 - t) * 0.8 * Math.min(1, q * 0.2), ha.z - q * 0.6), 0.95); if (t < 0.9) for (let i = 0; i < 5; i++) l.fx.emit({ x: 3 + (Math.random() - 0.5) * 6, y: 1 + (Math.random() - 0.5) * 4, z: -1, vy: 1 + Math.random() * 2, life: 1.4, s: 0.14, c: ec, tw: 12 }); this.aura(A, dt, [0.6, 1.1, 2], 60); }); A.lookAt = null; }
    else { B.group.visible = true; this.se('roar2'); yield* this.shot(1.9, (t, k, dt) => { this.cam(1.8, 0.6, 8.2, 0.6, 0.9, 0, 42); hb.set(1.8, 1.4 + k * 0.4, 0.8); B.update(dt, this.facePath(hb, -1, t), 0.85 - k * 0.5); A.group.visible = true; A.update(dt * 0.7, (q, o) => { o.set(-2.4 - q * 0.6, 0.4 - k * k * 7 + Math.sin(q * 0.6 + t) * 0.7, 0.5 - q * 0.5); }, 0.5); l.dim = 1 - k * 0.45; }); }
  }

  /* ---------- SP3：黒天龍 決戦 ---------- */
  *spEclipse(s) {
    const l = this.lcd, A = l.A, B = l.B, F = l.fxq.material.uniforms; yield* this.title('黒天 決戦', '月を喰らう、黒き龍。', 'purple', 'black', 4); this.bgm('sp3', 0.1); this.led(1, 0xb040ff, 0x200040, 1.3); F.uBar.value = 1; A.setSkin('blue'); B.setSkin('black'); A.group.visible = B.group.visible = true; A.u.uGlowAmt.value = 0.6; B.u.uGlowAmt.value = 1; const ha = new V3(), hb = new V3();
    const dust = (dt) => { this._em = (this._em || 0) + dt * 22; while (this._em > 1) { this._em--; const a = Math.random() * 6.28, r = 7 + Math.random() * 5; l.fx.emit({ x: Math.cos(a) * r, y: 1.5 + Math.sin(a) * r * 0.7, z: -4, vx: -Math.cos(a) * 3, vy: -Math.sin(a) * 2.2, life: 1.8, s: 0.10, c: [1.1, 0.4, 1.9], tw: 10 }); } };
    /* 黒天龍が日蝕からあらわれる */
    A.group.visible = false; this.telop('夜が、牙を剥いた。', 'telop', 2.6); yield* this.shot(3.0, (t, k, dt) => { dust(dt); this.cam(0, 0.6, 11 - t * 0.6, 0, 1.6, 0, 44); const u = 4 + t * 7.4; B.lookAt = tmpC.set(0, 0.6, 14); B.lookW = 0.4 + 0.5 * k; B.update(dt, (q, o) => { const v = u - q; const a = v * 0.42; o.set(Math.cos(a) * 3.4 * (1 - k * 0.35), 1.8 + Math.sin(a) * 2.2, -12 + v * 0.44); }, 0.1 + 0.9 * range(t, 1.9, 2.2)); if (Math.abs(t - 1.9) < dt / 1.9) { this.se('roarDark'); l.shake = 1; l.aberr = 0.05; this.thunder(-3, 1.2); } }); B.lookAt = null; l.flash(0xffffff, 0.7, 4);
    /* 蒼龍の反撃：昇りながら撃ち合う */
    A.group.visible = true; let u = 0; this.telop('――それでも、空は渡さない。', 'telop', 2.6); yield* this.shot(3.2, (t, k, dt) => { dust(dt); u += dt * 12; this.cam(Math.sin(t * 0.45 - 0.5) * 15, 4.2 - t * 0.5, Math.cos(t * 0.45 - 0.5) * 15, 0, 1.2, 0, 42); A.update(dt, (q, o) => { const v = u - q; o.set(Math.cos(v * 0.30) * 5.2, 0.8 + Math.sin(v * 0.42) * 1.6, Math.sin(v * 0.30) * 5.2); }, 0.4); B.update(dt, (q, o) => { const v = u - q + 10.5; o.set(Math.cos(v * 0.30) * 5.2, 1.4 + Math.cos(v * 0.42) * 1.6, Math.sin(v * 0.30) * 5.2); }, 0.5); this.aura(B, dt, [1.0, 0.3, 1.8], 40); this._nb = (this._nb || 0) - dt; if (this._nb < 0) { this._nb = 0.5; l.bolts.add(A.headPos(new V3()), B.headPos(new V3()), { w: 0.4 }); this.se('thunderS'); l.shake = 0.5; } });
    if (s.cutin) yield* this.withBody(this.cutIn(s), (dt) => { dust(dt); });
    /* 咆哮砲の撃ち合い（連打） */
    const gauge = { v: 0.35 }, goal = s.hit ? 0.80 : 0.62; this.telop('この一咆に、すべてを。', 'telopRed', 1.8); this.se('beamCharge'); const beamPose = (dt, p, on) => { dust(dt); const x = lerp(-2.6, 2.6, p), j = on ? (Math.random() - 0.5) * 0.07 : 0; this.cam(Math.sin(this.uF * 0.5) * 0.8, 1.2, 12.4, 0, 0.9, 0, 40); ha.set(-4.4 + j, 1.0 + j, 1.4); hb.set(4.5 + j, 1.1 - j, 1.4); A.update(dt, this.facePath(ha, 1, this.uF, 0.7), on ? 0.85 : 0.5); B.update(dt, this.facePath(hb, -1, this.uF, 0.7), on ? 0.85 : 0.5); if (on) { const a = A.mouthPos(new V3()).add(new V3(-0.30, -0.34, 0)), b = B.mouthPos(new V3()).add(new V3(0.30, -0.34, 0)), c = new V3(x, lerp(a.y, b.y, 0.5), 1.6); l.beam(0, a, c, 0.42 + Math.random() * 0.05 + p * 0.26, 0x1a8cff, 1); l.beam(1, b, c, 0.42 + Math.random() * 0.05 + (1 - p) * 0.26, 0xc018ff, 1); l.glow(0, c, 3.0 + Math.random() * 0.8, p > 0.5 ? 0x9ad4ff : 0xf0a0ff, 0.62); l.glow(1, a, 2.0, 0x1a70ff, 0.6); l.glow(2, b, 2.0, 0xc020ff, 0.6); if (Math.random() < 0.7) this.burst3(c, 2, Math.random() < 0.5 ? [0.6, 1.2, 2] : [1.5, 0.6, 2], 9, 0.2); } };
    yield* this.shot(1.8, (t, k, dt) => { beamPose(dt, 0.4, false); l.glow(1, A.mouthPos(tmpA), 4 * k, 0x60c0ff, 1.2); l.glow(2, B.mouthPos(tmpB), 4 * k, 0xc060ff, 1.2); }); this.se('beam', { d: 5.2 }); l.flash(0xffffff, 0.8, 3); l.shake = 0.8; yield* this.mash(4.2, (g, t, dt) => { gauge.v = lerp(0.35, goal, g) + Math.sin(t * 5) * 0.03; l.shake = Math.max(l.shake, 0.22); beamPose(dt, gauge.v, true); this.cab.led.boost = Math.max(this.cab.led.boost, 0.3); }); if (s.flags.drop) { this.dropHead(2.0, true); yield* this.withBody(this.wait(0.9), (dt) => beamPose(dt, gauge.v, true)); } if (s.flags.reba) { this.rumble(1.6); yield* this.withBody(this.wait(1.0), (dt) => beamPose(dt, gauge.v, true)); }
    yield* this.withBody(this.push(s.cutin === 'rainbow' ? 'rainbow' : s.flags.reba || s.cutin === 'gold' ? 'gold' : 'red', 3.2), (dt) => beamPose(dt, gauge.v, true)); this.se('beam', { d: 1.2 }); yield* this.shot(0.75, (t, k, dt) => beamPose(dt, lerp(gauge.v, s.hit ? 1.15 : -0.2, easeIn(k, 2)), true)); l.beam(0, null); l.beam(1, null); l.glow(0, null); l.glow(1, null); l.glow(2, null); this.se('clashBig'); l.flash(0xffffff, 1, 0.8); l.shake = 1; this.cab.led.boost = 2; yield* this.outcome(s, A, B, [1.2, 0.4, 2]);
  }
  *loseOut(s) { const l = this.lcd; this.se('lose'); this.led(5, 0x203050, 0xffffff, 1); l.fadeT = 1; l.fadeK = 3; yield* this.wait(0.9); l.hideProps(); l.clearPool(); l.dim = 1; this.camHome(); l.setStage(this.inZone ? 2 : this.baseStage, 0); if (this.inZone) l.fxq.material.uniforms.uRain.value = 0.8; l.reels[0].snap(s.sym[0]); l.reels[2].snap(s.sym[2]); l.reels[1].snap(s.sym[1]); l.reelLayout('normal', true); l.holdVisible = true; l.fadeT = 0; this.bgm(this.inZone ? 'zone' : this.baseStage ? 'dawn' : 'moon', 0.6); this.zoomView(false); yield* this.wait(1.1); }

  /* ---------- 当たり ---------- */
  *win(s) {
    const l = this.lcd, n = s.sym[0], c = this.cab, F = l.fxq.material.uniforms; l.reels.forEach(r => { r.snap(n); r.glow = 1.3; r.rainbow = s.rush && !s.promote; }); l.dim = 1; l.fadeT = l.fade = 0; F.uBar.value = 0; F.uFocus.value = 0; F.uRain.value = 0; l.flash(0xffffff, 1, 1.3); l.reelLayout('win', true); l.reels.forEach(r => { r.s = 2.2; }); l.shake = 1; l.setStage(this.m.rushLike || s.rush ? 7 : 6, 0); this.zoomView(true); this.se('win'); this.bgm(null, 0.05); c.led.burst(3, 0xffffff, 0xffffff, 1.7, 5); c.led.boost = 2; c.jawT = 0.8; c.eye = 3.5; c.eyeC.set(1.8, 1.2, 0.3); c.headShake = 1; this.dropLeft = 3; this.vibrate([200, 60, 200, 60, 400]); l.holdVisible = false;
    this.camHome(); l.A.setSkin(s.rush ? 'gold' : 'blue'); l.A.group.visible = true; l.B.group.visible = false; l.A.u.uGlowAmt.value = 0.6; let u = 0; yield* this.shot(3.6, (t, k, dt) => { u += dt * 13; l.A.update(dt, (q, o) => { const v = u - q, a = v * 0.24; o.set(Math.cos(a) * 7.4, 0.8 + Math.sin(a * 2) * 2.4, -5 + Math.sin(a) * 6); }, 0.4); if (t < 2.4 && Math.random() < dt * 20) this.sparksAt((Math.random() - 0.5) * 2.2, (Math.random() - 0.3) * 1.4, 14, pick([[2, 1.4, 0.5], [0.6, 1.3, 2], [2, 0.6, 1.2]]), 1.1); if (Math.abs(t - 0.9) < dt / 1.9 || Math.abs(t - 1.5) < dt / 1.9) { l.reels.forEach(r => { r.glow = 0.9; r.s *= 1.12; }); this.se('winHit'); } });
    l.A.group.visible = false; this.pushOff(); this.inZone = false; this.zoneFor = null; this.endSpin();
  }
  /* 全回転 */
  *fullReel(s) {
    const l = this.lcd; yield* this.wait(1.4); l.fadeT = 1; l.fadeK = 6; this.bgm(null, 0.3); yield* this.wait(1.0); this.zoomView(true); l.setStage(7, 0); l.hideProps(); l.fadeT = 0; l.holdVisible = false; this.se('title'); this.bgm('lt', 0.1); this.led(3, 0xffffff, 0xffffff, 1.4); l.flash(0xffffff, 1, 1); this.slam('龍神降臨', 'rainbow', 0.50, 0.55, 2.8); const A = l.A; A.setSkin('gold'); A.group.visible = true; A.u.uGlowAmt.value = 0.8; let u = 0; l.reels.forEach(r => r.snap(1)); l.reelLayout('win'); l.reels.forEach(r => { r.rainbow = true; }); const step = (v) => l.reels.forEach(r => r.creep(v)); step(1.4); this.se('roarWin'); const f = (t, k, dt) => { u += dt * 11; A.update(dt, (q, o) => { const v = u - q, a = v * 0.22; o.set(Math.cos(a) * 8, 1.2 + Math.sin(a * 2.0) * 2.2, -6 + Math.sin(a) * 7); }, 0.35); this.aura(A, dt, [2, 1.5, 0.6], 50); };
    yield* this.shot(9, f); step(0.8); this.se('charge'); yield* this.shot(2.4, f); let g = 0; while (l.reels[1].sym(l.reels[1].pos) !== 7 && g < 14) { const dt = yield; g += dt; f(0, 0, dt); } l.reels.forEach(r => r.stop(7, 0.5, 1)); yield* this.shot(0.7, f); yield* this.win(s);
  }
  /* ロングフリーズ */
  *freeze(s) {
    const l = this.lcd, c = this.cab; yield* this.wait(0.9); this.se('freeze'); this.bgm(null, 0.01); this.audio.stopSpin(); l.reels.forEach(r => { r.mode = 'stop'; r.vel = 0; }); l.fade = 1; l.fadeT = 1; this.led(5, 0x000000, 0x000000, 0.2); c.led.over = null; this.zoomView(true); yield* this.wait(2.4);
    /* 闇の中で、目だけが開く */
    l.hideProps(); l.reelLayout('hide', true); l.holdVisible = false; const T = l.bg.uniforms.uTint.value, A = l.A, K = ['uBase', 'uHi', 'uBelly', 'uRim', 'uMane', 'uMane2', 'uBone'], keep = K.map(k => A.u[k].value.clone()), ey = A.u.uEye.value.clone(); T.setRGB(0, 0, 0); l.showTorii = false; K.forEach(k => A.u[k].value.setRGB(0, 0, 0)); A.group.visible = true; A.u.uGlowAmt.value = 0; l.fade = l.fadeT = 0; let open = 0, goal = 0; const dark = (d) => this.shot(d, (t, k, dt) => { open = lerp(open, goal, 1 - Math.exp(-dt * 9)); A.u.uEye.value.copy(ey).multiplyScalar(open); this.cam(0.6, 0.7, 5.4 - this.uF % 1 * 0.02, 0, 0.35, 0, 34); A.update(dt, (q, o) => o.set(0, 0.1 + Math.sin(this.uF) * 0.03, -q), 0.05); });
    this.se('heart'); this.led(4, 0x3040ff, 0xffffff, 0.5); goal = 0.25; yield* dark(1.1); this.se('heart'); goal = 0.6; yield* dark(1.0); this.se('heart'); goal = 1.6; yield* dark(0.9); K.forEach((k, i) => A.u[k].value.copy(keep[i])); A.u.uEye.value.copy(ey); T.setRGB(1, 1, 1); l.showTorii = true; l.hideProps(); l.setStage(7, 0); l.reelLayout('hide', true); l.holdVisible = false; l.fade = l.fadeT = 0; l.flash(0xffffff, 1, 0.7); this.dropHead(4, false); this.cab.led.over = null; this.se('roarWin'); this.led(3, 0xffffff, 0xffffff, 1.8); yield* this.wait(1.9); this.dropLeft = 0.01; yield* this.wait(0.35); l.flash(0xffffff, 0.8, 2.5); l.shake = 0.8; this.se('winHit'); this.slam('龍哮', 'rainbow', 0.95, 0.0, 2.8, { size: 200 }); yield* this.wait(2.8); yield* this.win(s);
  }

  /* ---------- ボーナス ---------- */
  *bonus(d) {
    const l = this.lcd, s = d.spin, F = l.fxq.material.uniforms; this.bs = s; this.judged = false; this.judge = null; if (d.from === 'normal') this.total = 0; this.dispTotal = this.total; l.hideProps(); l.clearPool(); l.reelLayout('small'); l.reels.forEach(r => { r.rainbow = false; }); l.holdVisible = false; const lt = s.toLT || s.keep === 'lt'; l.setStage(6, 0.4, 0); this.led(3, 0xffffff, 0xffffff, 1.1); this.cab.rightNavi = true; this.ui.navi('right'); this.se('fanfare'); const name = d.from !== 'normal' ? (s.rounds * 150) + ' BONUS' : s.rush && !s.promote ? '龍哮 BONUS' : '蒼雷 BONUS'; l.flash(0xffffff, 0.7, 2);
    this.slam(name, lt ? 'rainbow' : s.rush && !s.promote ? 'gold' : 'blue', 0.34, 0.30, 3.2); if (s.rush && !s.promote && d.from === 'normal') l.text('龍哮RUSH 突入', 'rainbow', 0.22, (q, t) => { q.y = -0.12; q.a = range(t, 0.5, 0.7) * (1 - range(t, 3, 3.2)); q.s = 1 + 0.03 * Math.sin(t * 10); return t < 3.2; }, { z: 34 }); if (s.toLT) l.text('天龍覚醒 確定', 'rainbow', 0.24, (q, t) => { q.y = -0.12; q.a = range(t, 0.5, 0.7) * (1 - range(t, 3, 3.2)); q.s = 1 + 0.04 * Math.sin(t * 10); return t < 3.2; }, { z: 34 });
    l.text('▶▶ 右打ち ▶▶', 'telopGold', 0.15, (q, t) => { q.y = -0.62; q.x = Math.sin(t * 5) * 0.04; q.a = 0.55 + 0.45 * Math.sin(t * 10); return t < 4.5; }, { z: 36 }); yield* this.wait(3.0); this.bgm(lt ? 'lt' : 'bonus', 0.2); this.zoomView(false); this.m.openAttacker(); const A = l.A; A.setSkin(lt ? 'gold' : 'blue'); A.group.visible = true; A.u.uGlowAmt.value = 0.35; A.u.uKey.value.set(0.3, 0.8, 0.5); let u = 0, mode = 0, mt = 0;
    /* 背景の龍は止まらず舞い続ける */
    for (;;) { const dt = yield; u += dt * 9; mt += dt; if (mt > 11) { mt = 0; mode = (mode + 1) % 3; l.flash(0xffffff, 0.35, 3); } if (mode === 0) this.cam(0, 1.4, 12, 0, 1.8, 0, 42); else if (mode === 1) this.cam(Math.sin(mt * 0.22 - 1) * 11, 3.0, Math.cos(mt * 0.22 - 1) * 11 - 2, 0, 1.8, -2, 44); else this.cam(4 - mt * 0.3, 0.6, 11, 0, 2.0, -2, 42); A.update(dt, (q, o) => { const v = u - q, a = v * 0.20; o.set(Math.sin(a) * 5.6, 2.0 + Math.sin(a * 2 + 0.6) * 1.8 + Math.sin(v * 0.5) * 0.3, -3 + Math.cos(a) * 4.6); }, 0.18); if (Math.random() < dt * 8) l.fx.emit({ x: (Math.random() - 0.5) * 16, y: 7, z: (Math.random() - 0.4) * 8, vy: -1.2, vx: 0.6, life: 5, s: 0.13, c: pick([[1.8, 1.2, 0.4], [0.5, 1.2, 1.8]]), star: true, tw: 6 }); this.bonusHud(dt); if (this.judge) { const j = this.judge; this.judge = null; yield* this.withBody(j, (q) => { this.bonusHud(q); }); mt = 0; } }
  }
  bonusHud(dt) { const l = this.lcd, m = this.m; this.dispTotal = Math.min(this.total, (this.dispTotal || 0) + Math.max(1, (this.total - this.dispTotal) * dt * 8)); l.setNamed('round', 'ROUND ' + Math.max(1, m.round) + ' / ' + m.rounds, 'white', 0.165, -1.12, 0.60, { align: 'left', size: 110 }); l.setNamed('tl', 'TOTAL', 'telop', 0.12, -1.08, -0.57, { align: 'left', size: 90 }); l.setNamed('total', String(Math.floor(this.dispTotal)), 'gold', 0.30, -1.12, -0.78, { align: 'left', size: 150 }); if (m.chain > 1) l.setNamed('chain', m.chain + ' 連', 'red', 0.17, 1.08, 0.60, { align: 'right', size: 130 }); }
  onRound(d) { this.se('round'); this.cab.led.boost = 0.8; const s = this.bs; if (s && s.src !== 2 && this.m.chain === 1 && !this.judged && !(s.rush && !s.promote) && d.n === d.of) { this.judged = true; this.judge = this.judgeRush(s); } }
  onCount() { const l = this.lcd; this.se('count'); this.cab.led.boost = Math.max(this.cab.led.boost, 0.35); this.sparksAt(-0.7, -0.76, 5, [2, 1.5, 0.6], 0.5); }
  /* 最終ラウンドの昇格ジャッジ */
  *judgeRush(s) {
    const l = this.lcd, A = l.A, F = l.fxq.material.uniforms; l.flash(0xffffff, 0.7, 3); this.se('dev'); F.uDark.value = 0.35; l.setStage(2, 0.3); this.led(4, 0xff3020, 0xffffff, 1.2); this.slam('龍ノ審判', 'purple', 0.36, 0.34, 1.9); this.zoomView(true); A.setSkin('blue'); l.orb.visible = true; l.orb.material.uniforms.c.value.copy(COL(0xff5030)); let u = 0; const f = (dt, z) => { u += dt * 9; this.cam(10.2, 1.5, -2.6, 0, 0.9, -2.7, 40); A.update(dt, this.runPath(u, 0.7, 0.5), 0.3); l.orb.position.set(0, 0.9, z); l.orb.scale.setScalar(1.1); l.glow(0, l.orb.position, 7, 0xff6030, 0.8); this.streaks(dt, 30, [0.5, 0.8, 1.4], 1); }; yield* this.shot(2.2, (t, k, dt) => f(dt, lerp(-38, -5.6, smooth(k)))); F.uDark.value = 0; yield* this.withBody(this.push(rnd() < (s.rush ? 0.6 : 0.2) ? 'gold' : 'red', 3.0), (dt) => f(dt, -5.6));
    if (s.rush) { s.promote = false; this.dropHead(2.2, false); this.se('win'); l.flash(0xffffff, 1, 1.2); this.led(3, 0xffffff, 0xffffff, 1.6); this.burst3(l.orb.position, 90, [2, 1.4, 0.5], 12, 0.4); this.slam('龍哮RUSH', 'rainbow', 0.46, 0.12, 2.8); this.vibrate([200, 60, 300]); } else { this.se('miss'); l.flash(0x203060, 0.8, 1.5); }
    l.orb.visible = false; l.glow(0, null); yield* this.wait(s.rush ? 2.6 : 1.2); l.setStage(6, 0.5); this.led(s.rush ? 3 : 0, 0x3a8cff, 0xffffff, 1.1); this.zoomView(false);
  }
  *bonusEnd(d) {
    const l = this.lcd, s = d.spin; l.clearNamed(); l.setNamed('tl', 'TOTAL', 'telop', 0.14, 0, 0.30, { size: 90 }); this.judged = false; this.bgm(null, 0.6); this.se('jingle'); l.setNamed('total', String(this.total), 'gold', 0.46, 0, 0.02, { size: 180 }); if (d.chain > 1) l.setNamed('chain', d.chain + ' 連', 'red', 0.24, 0, -0.34, { size: 140 }); let u = 0; const A = l.A; yield* this.shot(2.8, (t, k, dt) => { u += dt * 9; this.cam(0, 1.2, 13, 0, 1.6, 0, 42); A.update(dt, (q, o) => { const v = u - q, a = v * 0.2; o.set(Math.sin(a) * 7.2, 2.0 + Math.sin(a * 2 + 0.6) * 1.9, -3 + Math.cos(a) * 5.4); }, 0.2); }); l.clearNamed(); this.m.leaveBonus();
  }
  *backToNormal(r) { const l = this.lcd; l.fadeT = 1; l.fadeK = 5; this.ui.navi('left'); this.m.canStart = false; yield* this.wait(0.8); this.toIdle(true); l.holdVisible = true; this.setHolds(); l.fade = 1; l.fadeT = 0; this.telop('左打ちに戻してください', 'telopGold', 3, { font: 'main' }); yield* this.wait(0.8); this.m.canStart = true; }

  /* ---------- RUSH ---------- */
  *rushIntro(d) {
    const l = this.lcd, A = l.A, F = l.fxq.material.uniforms, lt = d.lt; this.m.canStart = false; this.cab.rightNavi = true; this.ui.navi('right'); l.hideProps(); l.clearPool(); l.holdVisible = false;
    if (d.first || d.up) { this.zoomView(true); l.setStage(lt ? 7 : 2, 0); l.reelLayout('hide', true); this.se('title'); this.led(lt ? 3 : 1, 0x40a0ff, 0xff3060, 1.5); this.bgm(null, 0.1); A.setSkin(lt ? 'gold' : 'blue'); A.group.visible = true; A.u.uGlowAmt.value = 1; F.uBar.value = 1; let done = false;
      yield* this.shot(3.2, (t, k, dt) => { const u = t * 13; this.cam(0, -2 + t * 1.2, 13, 0, 0.6 + t * 1.4, 0, 46); A.update(dt, (q, o) => { const v = u - q, a = v * 0.36; o.set(Math.cos(a) * 3.0, v * 0.30 - 7, Math.sin(a) * 3.0); }, 0.3 + 0.7 * range(t, 1.8, 2.1)); this.aura(A, dt, lt ? [2, 1.5, 0.6] : [0.5, 1, 2], 60); if (Math.random() < dt * 4) this.thunder((Math.random() - 0.5) * 14, 0.9); if (t > 1.8 && !done) { done = true; this.se('roarWin'); l.shake = 1; l.flash(0xffffff, 0.8, 2.5); if (lt) { this.dropHead(2.4, false); this.slam('天龍覚醒', 'rainbow', 0.62, 0.05, 2.7, { size: 180 }); } else this.slam('龍哮RUSH', 'gold', 0.56, 0.05, 2.5, { size: 180 }); } }); yield* this.wait(1.4); F.uBar.value = 0; }
    this.rushScene(lt); this.total = this.m.pay; this.ledBase(); this.bgm(lt ? 'lt' : 'rush', 0.15); l.flash(0xffffff, 0.8, 2); this.zoomView(false); this.setHolds(); this.rushHud(); yield* this.withBody(this.wait(this.demo ? 5 : 0.7), (dt) => this.flyStep(dt)); this.m.canStart = true; if (this.demo) { this.demoDone = true; return; } this.bgGen = this.rushFly();
  }
  rushScene(lt) { this.inRush = lt ? 'lt' : 'rush'; const l = this.lcd; l.hideProps(); l.setStage(5, 0, lt ? 1 : 0); l.bg.uniforms.uSpeed.value = 1; l.reelLayout('rush', true); l.holdVisible = true; l.A.setSkin(lt ? 'gold' : 'blue'); l.A.group.visible = true; l.A.u.uGlowAmt.value = 0.5; l.A.u.uKey.value.set(0.2, 0.7, 0.6); this.lt = lt; this.ru = this.ru || 0; }
  /* RUSH中ずっと飛び続ける龍 */
  flyStep(dt, k) { const l = this.lcd; this.ru += dt * 12 * (k || 1); const sw = Math.sin(this.time * 0.23); this.cam(2.6 * sw, 2.7, -7.6, 0, -0.1, 4, 46); l.camRoll = sw * 0.10; const u = this.ru; l.A.update(dt, (s, o) => { const v = u - s, w = Math.min(1, 0.3 + s * 0.1); o.set(Math.sin(v * 0.30) * 1.9 * w, 1.7 + Math.sin(v * 0.24 + 1) * 1.0 * w, s * 0.96); }, 0.14); this.streaks(dt, 26, this.lt ? [1.8, 1.3, 0.5] : [0.4, 0.8, 1.6], 1); }
  *rushFly() { for (;;) this.flyStep(yield); }
  rushHud(s) { const l = this.lcd, m = this.demo ? { stLeft: 87, chain: 3 } : this.m; if (this.demo) this.total = 3000; l.setNamed('left', '残り ' + Math.max(0, m.stLeft) + ' 回', m.stLeft <= 10 ? 'red' : 'white', 0.215, 1.12, 0.60, { align: 'right', size: 120, pop: true }); l.setNamed('tl', 'TOTAL', 'telop', 0.10, -1.08, 0.66, { align: 'left', size: 90 }); l.setNamed('total', String(this.total), 'gold', 0.23, -1.12, 0.51, { align: 'left', size: 130 }); l.setNamed('chain', m.chain + ' 連', this.lt ? 'gold' : 'blue', 0.18, -1.12, 0.31, { align: 'left', size: 120 }); }
  *rushSpin(s) {
    const l = this.lcd, p = s.pattern, fly = (dt) => this.flyStep(dt); this.setHolds(); this.rushHud(); l.reelLayout('rush'); s.shown = 'white'; this.spinReels(); const body = (g, k) => this.withBody(g, (dt) => this.flyStep(dt, k));
    if (s.flags.sen) { this.senbare(); yield* body(this.wait(0.5)); }
    if (s.color !== 'white') { s.shown = s.color; this.setHolds(); l.popHold(0, 2); this.se('holdUp', { lv: HOLD_COLORS.indexOf(s.color) }); }
    if (p === 'r_none') { const q = (s.wait || 0) >= 2 ? 0.55 : 0.95; yield* body(this.wait(q)); this.stopReel(0, s.sym[0], 0.2); yield* body(this.wait(0.10)); this.stopReel(2, s.sym[2], 0.2); yield* body(this.wait(0.12)); this.stopReel(1, s.sym[1], 0.22); yield* body(this.wait(0.30)); if (s.last) yield* body(this.wait(1.2), 0.5); this.endSpin(); return; }
    if (p === 'r_direct') { yield* body(this.wait(0.8)); if (s.flags.reba) this.rumble(0.8); this.stopReel(0, s.sym[0], 0.2); yield* body(this.wait(0.2)); this.se('freeze'); l.fade = 1; l.fadeT = 1; this.bgm(null, 0.01); yield* this.wait(0.5); l.fade = l.fadeT = 0; l.clearNamed(); yield* this.win(s); return; }
    yield* body(this.wait(0.7)); this.stopReel(0, s.sym[0], 0.22); yield* body(this.wait(0.22)); this.stopReel(2, s.sym[0], 0.26); yield* body(this.wait(0.25)); this.se('reach'); l.reels[0].glow = l.reels[2].glow = 1.2; l.flash(0xffffff, 0.35, 5); this.cab.led.burst(1, this.lt ? 0xffd040 : 0xff3060, 0xffffff, 1.5, 1.5); this.slam('リーチ', s.sym[0] === 7 ? 'rainbow' : 'red', 0.40, 0.15, 0.8);
    if (p === 'r_reach') { const r = l.reels[1]; r.creep(6); yield* body(this.wait(1.0)); r.creep(2.4); let g = 0; while (r.sym(r.pos) !== s.sym[0] && g < 5) { const dt = yield; g += dt; fly(dt); } r.creep(0.5); this.se('heart'); yield* body(this.wait(0.7)); if (s.hit) { if (s.flags.reba) this.rumble(0.8); r.stop(s.sym[0], 0.2, 1); this.se('charge'); yield* body(this.wait(0.35)); l.clearNamed(); yield* this.win(s); return; } r.stop(s.sym[1] === s.sym[0] ? (s.sym[0] % 9) + 1 : s.sym[1], 0.5, 1); this.se('miss'); yield* body(this.wait(0.8)); this.endSpin(); return; }
    yield* body(this.wait(0.6)); yield* this.rushBattle(s); if (s.hit) { l.clearNamed(); yield* this.win(s); return; } l.fade = 0.9; l.fadeT = 0; this.rushScene(this.lt); l.reels.forEach((r, i) => r.snap(s.sym[i])); this.rushHud(); this.ledBase(); this.zoomView(false); yield* body(this.wait(0.7)); this.endSpin();
  }
  *rushBattle(s) {
    const l = this.lcd, A = l.A, B = l.B, F = l.fxq.material.uniforms, dark = rnd() < 0.45, ha = new V3(), hb = new V3(); this.zoomView(true); l.flash(0xffffff, 0.9, 2.5); l.reelLayout('corner'); l.holdVisible = false; l.setStage(dark ? 4 : 3, 0); B.setSkin(dark ? 'black' : 'red'); B.group.visible = true; B.u.uGlowAmt.value = 0.9; F.uBar.value = 1; this.se('dev'); l.camRoll = 0; this.slam(dark ? '黒天龍' : '紅蓮龍', dark ? 'purple' : 'red', 0.40, 0.42, 1.4); this.led(1, dark ? 0xb040ff : 0xff4a10, 0x200010, 1.4);
    yield* this.shot(1.5, (t, k, dt) => { this.cam(1 - t * 0.6, 0.8, 9, 0, 0.8, 0, 40); ha.set(-2.6, 0.9, 1.4); hb.set(2.7, 1.0, 1.4); A.update(dt, this.facePath(ha, 1, t), 0.3); B.update(dt, this.facePath(hb, -1, t), 0.2 + 0.7 * range(t, 0.4, 0.6)); if (Math.abs(t - 0.4) < dt / 1.9) { this.se('roar2'); l.shake = 0.6; } }); if (s.cutin) yield* this.withBody(this.cutIn(s), (dt) => { A.update(dt, this.facePath(ha, 1, this.uF), 0.3); B.update(dt, this.facePath(hb, -1, this.uF), 0.3); }); let u = 4; F.uFocus.value = 0.3; yield* this.shot(1.7, (t, k, dt) => { u += dt * 15; const y = u * 0.3 - 3.2; this.cam(Math.sin(t * 1.4) * 9, y - 0.4, Math.cos(t * 1.4) * 9, 0, y - 1.2, 0, 46); A.update(dt, this.coilPath(u, 0, 2, 0.3), 0.6); B.update(dt, this.coilPath(u, Math.PI, 2, 0.3), 0.6); this.aura(A, dt, this.lt ? [2, 1.4, 0.5] : [0.4, 0.9, 1.8], 40); if (Math.random() < dt * 5) { l.bolts.add(A.headPos(new V3()), B.headPos(new V3()), { w: 0.35 }); this.se('thunderS'); } }); F.uFocus.value = 0;
    if (s.flags.reba) this.rumble(1.2); const pose = (dt) => { this.cam(0, 0.9, 10, 0, 0.8, 0, 40); ha.set(-2.9, 0.9, 1); hb.set(3.0, 1, 1); A.update(dt, this.facePath(ha, 1, this.uF), 0.3); B.update(dt, this.facePath(hb, -1, this.uF), 0.4); }; yield* this.withBody(this.push(s.cutin === 'rainbow' ? 'rainbow' : s.cutin === 'gold' ? 'gold' : s.cutin === 'red' ? 'red' : 'blue', 2.4), pose); F.uFocus.value = 1; this.se('whoosh'); yield* this.shot(0.36, (t, k, dt) => { const e = easeIn(k, 2.6); ha.set(lerp(-2.9, 0, e), 0.9, 1.6); hb.set(lerp(3.0, 0.9, e), 1, 0.4); A.update(dt, this.facePath(ha, 1, t, 0.5), 0.8); B.update(dt, this.facePath(hb, -1, t, 0.5), 0.8); }); F.uFocus.value = 0; this.se('clashBig'); l.flash(0xffffff, 1, 1.2); l.shake = 1; this.cab.led.boost = 2; A.group.visible = B.group.visible = false; yield* this.wait(0.7); if (s.hit) { this.dropHead(1.6, true); A.group.visible = true; this.se('roarWin'); yield* this.shot(1.0, (t, k, dt) => { this.cam(-2, 0.4, 7, -0.3, 1.2, 0, 44); ha.set(-0.2, 1.2 + k * 0.6, 0.8); A.update(dt, (q, o) => o.set(ha.x - q * 0.55, ha.y - 0.1 * q - Math.sin(q * 0.5 - t) * 0.8 * Math.min(1, q * 0.2), ha.z - q * 0.6), 0.95); }); } else { B.group.visible = true; this.se('miss'); yield* this.shot(0.8, (t, k, dt) => { this.cam(1.6, 0.8, 8, 0.5, 1, 0, 42); hb.set(1.8, 1.4, 0.8); B.update(dt, this.facePath(hb, -1, t), 0.5); l.dim = 1 - k * 0.5; }); l.dim = 1; } F.uBar.value = 0; B.group.visible = false;
  }
  *rushEnd(d) {
    const l = this.lcd; this.bgGen = null; this.bgm(null, 1.0); this.se('end'); l.clearNamed(); this.zoomView(true); this.led(0, 0x3060ff, 0xffffff, 0.8); this.cab.rightNavi = false; l.reelLayout('hide'); l.holdVisible = false; let u = this.ru; l.setStage(1, 1.6, 0); l.bg.uniforms.uSpeed.value = 1; l.camRoll = 0; yield* this.shot(1.8, (t, k, dt) => { this.flyStep(dt, 1 - k * 0.6); l.camRoll *= 1 - k; });
    l.setNamed('ttl', d.lt ? '天龍覚醒 終了' : '龍哮RUSH 終了', 'white', 0.20, 0, 0.56, { size: 130 }); yield* this.wait(0.5); l.setNamed('total', d.pay + ' 発', 'gold', 0.46, 0, 0.12, { size: 170 }); this.se('jingle'); l.setNamed('chain', d.chain + ' 連', 'red', 0.30, 0, -0.30, { size: 150 }); this.sparksAt(0, 0.1, 40); this.ui.saveResult(d); u = 0; const A = l.A; yield* this.shot(4.6, (t, k, dt) => { u += dt * 9; this.cam(0, 1.2, 14, 0, 1.6, 0, 42); A.update(dt, (q, o) => { const v = u - q, a = v * 0.2; o.set(Math.sin(a) * 8, 2.0 + Math.sin(a * 2) * 2, -5 + Math.cos(a) * 5); }, 0.15); }); l.clearNamed(); this.lt = false; yield* this.backToNormal(d);
  }
}

/* ============================================================
 * 11. 画面・操作・メインループ
 * ============================================================ */
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('ja-JP');
const POWER_LEFT = 38, POWER_RIGHT = 88;

const App = {
  mode: 'boot', speed: 1, auto: false, holding: false, fireT: 0, power: POWER_LEFT, assist: true, zoom: 0, last: 0, views: [], fps: { n: 0, t: 0, lv: 0, cool: 3 }, time: 0,

  async boot() {
    Save.load(); this.power = Save.data.set.power;
    if (typeof THREE === 'undefined') { $('loadMsg').textContent = '3D表示の読み込みに失敗しました。通信環境を確認して、もう一度開いてください。'; $('loadBar').parentElement.style.display = 'none'; return; }
    const step = async (p, msg) => { $('loadBar').style.width = p + '%'; $('loadMsg').textContent = msg; await new Promise(r => setTimeout(r, 30)); };
    try {
      await step(8, '文字を準備しています'); try { await Promise.race([Promise.all([document.fonts.load('40px RKMain', '龍哮雷123'), document.fonts.load('40px RKBrush', '龍哮雷')]), new Promise(r => setTimeout(r, 4000))]); } catch (e) { /* 端末の文字で代用 */ }
      await step(22, '釘を打っています'); this.world = new BallWorld(NAIL_SETS[Save.data.nail].opt); this.machine = new Machine(SPECS[Save.data.spec]); this.machine.senbare = Save.data.set.senbare; this.audio = new AudioEngine(Save);
      const cv = $('view'); let r; try { r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance', stencil: false }); } catch (e) { throw new Error('この端末では3D表示(WebGL)が使えません'); } this.r = r; r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.setClearColor(0x03040a, 1); r.info.autoReset = true; cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.toast('画面を復旧しています…'); setTimeout(() => location.reload(), 900); });
      await step(42, '龍を呼び出しています'); this.setQuality(true); this.lcd = new Lcd(r, this.q.lw, Math.round(this.q.lw / LCD_ASPECT), this.q.ls); this.lcd.soft = !Save.data.set.flash;
      await step(66, '台を組み立てています'); this.cab = new Cabinet(r, this.world.board, this.lcd.out.texture);
      await step(84, '配線をつないでいます'); this.dir = new Director({ lcd: this.lcd, cab: this.cab, audio: this.audio, m: this.machine, ui: this.ui, save: Save }); this.machine.on((n, d) => this.onMachine(n, d)); this.bind(); this.layout(); this.lcd.update(0.02); this.lcd.render(0.02); this.cab.update(0.02, this.world); this.draw();
      await step(100, '準備ができました');
    } catch (e) { console.error(e); $('loadMsg').textContent = '起動できませんでした：' + (e && e.message || e); $('loadBar').parentElement.style.display = 'none'; return; }
    this.showTitle(); $('loading').classList.add('off'); setTimeout(() => $('loading').remove(), 700); this.last = performance.now(); const loop = (t) => { this.raf = requestAnimationFrame(loop); this.frame(t); }; this.raf = requestAnimationFrame(loop);
  },

  /* ---------- 画質 ---------- */
  setQuality(first) {
    const s = Save.data.set.quality, L = [{ dpr: 2, lw: 920, ls: 4 }, { dpr: 1.6, lw: 736, ls: 4 }, { dpr: 1.3, lw: 640, ls: 2 }, { dpr: 1, lw: 512, ls: 0 }], small = Math.min(innerWidth, innerHeight) < 600; let lv = s === 'high' ? 0 : s === 'mid' ? 1 : s === 'low' ? 3 : this.fps.lv; if (s === 'auto' && first && small) lv = this.fps.lv = 1; this.q = Object.assign({}, L[lv]); if (s === 'high' && devicePixelRatio > 2) this.q.dpr = Math.min(2.5, devicePixelRatio); if (this.lcd) { this.lcd.resize(this.q.lw, Math.round(this.q.lw / LCD_ASPECT), this.q.ls); this.cab.lcdMat.uniforms.t.value = this.lcd.out.texture; } if (this.r && !first) this.layout();
  },
  watchFps(dt) { const f = this.fps; if (Save.data.set.quality !== 'auto' || document.hidden || this.mode === 'boot') return; f.cool -= dt; if (f.cool > 0) { f.n = f.t = 0; return; } f.n++; f.t += dt; if (f.t > 2.5) { const v = f.n / f.t; f.n = f.t = 0; if (v < 42 && f.lv < 3) { f.lv++; f.cool = 3; this.setQuality(); } } },

  /* ---------- 画面の割りつけ ---------- */
  layout() {
    const W = innerWidth, H = innerHeight, r = this.r; if (!r || !W || !H) return; r.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.dpr)); r.setSize(W, H, false); const cs = getComputedStyle(document.documentElement), sv = (n) => parseFloat(cs.getPropertyValue(n)) || 0; const st = sv('--sat'), sb = sv('--sab'); const land = W / H > 1.12, low = H < 600; document.body.dataset.lay = land ? (low ? 'land' : 'wide') : 'port'; this.lay = document.body.dataset.lay; this.views = [];
    if (this.lay === 'port') { const top = 52 + st, bot = 104 + sb, av = H - top - bot, need = 684; let s = W / 474; if (av / s < need) s = av / need; const vis = av / s, ex = Math.max(0, vis - need), up = Math.min(126, ex), y1 = 266 + up, y0 = y1 - vis; this.main = { x: 0, y: 0, w: W, h: H, s, cx: 0, cy: (y1 + y0) / 2 + ((top - bot) / 2) / s, lcy: top + Math.min(av * 0.36, 118 * W / 243) }; this.zoomS = W / 243; }
    else if (this.lay === 'wide') { const s = Math.min(H / 826, W / 560); this.main = { x: 0, y: 0, w: W, h: H, s, cx: 0, cy: -16, lcy: H * 0.42 }; this.zoomS = s * 1.55; }
    else { const s = H / 474; this.main = { x: 0, y: 0, w: W, h: H, s, cx: 0, cy: -3, lcy: H * 0.45 }; this.zoomS = H / 236; const bw = Math.min(150, (W - 474 * s) / 2 - 8 - Math.max(sv('--sal'), sv('--sar'))); if (bw > 70) { this.views.push({ id: 'push', x: 10 + sv('--sal'), y: H - bw - 8, w: bw, h: bw, wx: DECK.push.x, wy: DECK.push.y, mm: 140 }, { id: 'handle', x: W - bw - 10 - sv('--sar'), y: H - bw - 8, w: bw, h: bw, wx: DECK.handle.x, wy: DECK.handle.y, mm: 124 }); } }
    for (const [i, k] of [['paneP', 'push'], ['paneH', 'handle']]) { const v = this.views.find(q => q.id === k), e = $(i).style; e.visibility = v ? 'visible' : 'hidden'; if (v) { e.left = v.x + 'px'; e.top = v.y + 'px'; e.width = v.w + 'px'; e.height = v.h + 'px'; } }
    document.body.dataset.push = this.lay !== 'land' || this.views.length ? '1' : '0'; document.documentElement.style.setProperty('--mw', Math.round(500 * this.main.s) + 'px'); this.titleView = this.lay === 'port' ? { s: W / 484, px: W / 2, py: st, cy: 239 } : { s: Math.min(H / 800, W * 0.46 / 520), px: W * (this.lay === 'land' ? 0.24 : 0.27), py: H * 0.5, cy: 14 };
  },
  aim(cam, W, H, s, cx, cy, ox, oy) { const fov = 18, vh = H / s, d = vh / 2 / Math.tan(fov * Math.PI / 360); cam.fov = fov; cam.aspect = W / H; cam.near = d * 0.55; cam.far = d * 1.6 + 500; cam.position.set(cx + (ox || 0) * d, cy + (oy || 0) * d, d + 22); cam.lookAt(cx, cy, 22); cam.updateProjectionMatrix(); },
  draw() {
    const r = this.r, c = this.cab, cam = c.cam, m = this.main, W = innerWidth, H = innerHeight; r.setRenderTarget(null); r.setScissorTest(false); r.setViewport(0, 0, W, H); const t = this.titleK, z = smooth(this.zoom); let s = lerp(m.s, this.zoomS, z), cx = lerp(m.cx, LCD_RECT.x, z), cy = lerp(m.cy, LCD_RECT.y + (m.lcy - H / 2) / this.zoomS - 6, z), ox = this.px * 0.05, oy = this.py * 0.03;
    if (t > 0) { const v = this.titleView, k = smooth(t), a = this.time * 0.28; const ts = v.s, tcx = (W / 2 - v.px) / ts, tcy = v.cy + (v.py - H / 2) / ts; s = lerp(s, ts, k); cx = lerp(cx, tcx, k); cy = lerp(cy, tcy, k); ox = lerp(ox, Math.sin(a) * 0.13, k); oy = lerp(oy, 0.02 + Math.cos(a * 0.7) * 0.03, k); }
    this.aim(cam, W, H, s, cx, cy, ox, oy); this.camNow = { s, cx, cy }; cam.layers.set(0); r.render(c.scene, cam); cam.layers.set(1);
    /* 手前の操作パネルは、液晶に寄っても動かさない */
    if (this.lay !== 'land' || t > 0) { let ds = m.s, dx = m.cx, dy = m.cy; if (t > 0) { ds = s; dx = cx; dy = cy; } this.camDeck = { s: ds, cx: dx, cy: dy }; r.autoClear = false; r.clearDepth(); this.aim(cam, W, H, ds, dx, dy, ox, oy); r.render(c.scene, cam); r.autoClear = true; } else this.camDeck = null;
    if (this.views.length && t < 0.01) { r.setScissorTest(true); for (const v of this.views) { r.setViewport(v.x, H - v.y - v.h, v.w, v.h); r.setScissor(v.x, H - v.y - v.h, v.w, v.h); r.clearDepth(); this.aim(cam, v.w, v.h, v.w / v.mm, v.wx, v.wy); r.render(c.scene, cam); } r.setScissorTest(false); r.setViewport(0, 0, W, H); }
  },
  /* 画面の点 → 台の上の位置(mm) */
  toWorld(px, py) { for (const v of this.views) if (px >= v.x && px <= v.x + v.w && py >= v.y && py <= v.y + v.h) return { x: v.wx + (px - v.x - v.w / 2) / v.w * v.mm, y: v.wy - (py - v.y - v.h / 2) / v.w * v.mm, v: v.id }; const q = this.camDeck, dy = q ? q.cy - (py - innerHeight / 2) / q.s : 0; const c = q && dy < -250 ? q : this.camNow; return { x: c.cx + (px - innerWidth / 2) / c.s, y: c.cy - (py - innerHeight / 2) / c.s, v: 'main' }; },

  /* ---------- 1コマ ---------- */
  px: 0, py: 0, titleK: 1,
  frame(t) {
    let dt = (t - this.last) / 1000; this.last = t; if (!(dt > 0)) return; this.watchFps(dt); if (dt > 0.25) dt = 0.016; dt = Math.min(dt, 0.05); this.time += dt; const play = this.mode === 'play' && !this.paused, n = play ? this.speed : 1;
    for (let i = 0; i < n; i++) { if (play) { this.fire(dt); this.world.update(dt); this.ballEvents(); if (!this.dir.demo) this.machine.tick(dt); } if (!this.paused || this.mode === 'title') { this.dir.update(dt); this.lcd.update(dt); } }
    this.titleK = clamp(this.titleK + (this.mode === 'title' ? dt : -dt) * 1.3, 0, 1); const wz = play && this.dir.wantZoom && Save.data.set.zoom ? 1 : 0; this.zoom = clamp(this.zoom + (wz ? dt * 1.6 : -dt * 1.8), 0, 1); this.cab.power = this.power; this.cab.setTray(this.dir.demo || this.mode === 'title' ? 25 : Save.data.balls, dt); this.cab.update(dt, this.world); this.lcd.render(dt); this.draw(); this.hud(dt); if (this.dir.demo && this.dir.demoDone) this.stopDemo();
  },
  fire(dt) {
    this.fireT -= dt; if (this.assist && this.auto && !this.holding) { const want = this.cab.rightNavi ? POWER_RIGHT : Save.data.set.power; this.power = lerp(this.power, want, 1 - Math.exp(-dt * 6)); if (Math.abs(this.power - want) < 0.3) this.power = want; } if (!(this.auto || this.holding) || this.dir.demo) return; if (this.fireT > 0) return; const d = Save.data; if (d.balls <= 0) { if (d.set.autoLend) this.lend(); else { this.noBall(); return; } } if (this.world.balls.length > 66) return; this.fireT = 0.6; d.balls--; d.fired++; this.world.shoot(this.power); this.audio.se('fire', { v: 0.28 }); if (d.fired % 40 === 0) this.graph();
  },
  ballEvents() {
    const ev = this.world.events, d = Save.data; for (const e of ev) { switch (e.t) { case 'in': if (e.id !== 'out') { this.machine.ballIn(e.id); } break; case 'gate': this.machine.gate(); break; case 'foul': d.balls++; d.fired = Math.max(0, d.fired - 1); break; case 'lost': d.balls++; break; case 'warp': break; case 'stageOut': break; default: this.audio.physics(e); } } ev.length = 0;
  },
  onMachine(n, d) {
    const s = Save.data; if (n === 'pay') { s.balls += d.n; s.paid += d.n; if (d.kind === 'heso') this.audio.se('heso', { v: 0.4 }); else if (d.kind === 'ip') this.audio.se('pay', { v: 0.6 }); this.popPay(d.n); }
    else if (n === 'door') this.world.setDoor(d.id, d.open); else if (n === 'spinStart') { if (!this.machine.rushLike) s.spins++; s.total++; }
    else if (n === 'bonusStart') { if (d.from === 'normal') { s.history.unshift({ g: d.since, c: 1, p: 0, r: 0, t: Date.now() }); if (s.history.length > 60) s.history.pop(); s.spins = 0; } else if (s.history[0]) s.history[0].c = d.chain; s.hits++; Save.store(); }
    else if (n === 'rushStart') { if (d.first) s.rushIn++; if (d.lt && d.up) s.ltIn++; if (s.history[0]) s.history[0].r = d.lt ? 2 : Math.max(1, s.history[0].r); }
    else if (n === 'bonusEnd') { if (s.history[0]) { s.history[0].p = d.pay; s.history[0].c = d.chain; } s.bestPay = Math.max(s.bestPay, d.pay); s.bestChain = Math.max(s.bestChain, d.chain); this.graph(); Save.store(); } else if (n === 'rushEnd' || n === 'toNormal') { s.spins = 0; Save.store(); }
  },
  graph() { const d = Save.data; d.graph.push(d.paid - d.fired); if (d.graph.length > 420) d.graph = d.graph.filter((_, i) => i % 2 === 0); this.saveT = 0; Save.store(); },
  lend() { const d = Save.data; d.balls += 250; d.invest += 1000; this.audio.se('lend'); this.noBallT = 0; $('btnLend').classList.remove('need'); Save.store(); this.toast('250玉 貸し出し（+1,000円）', 1200); },
  noBall() { if (this.auto && !this.noBallT) { this.noBallT = 1; $('btnLend').classList.add('need'); this.toast('玉がありません。「貸玉」を押してね', 2200); } },
  popPay(n) { if (n < 2) return; const e = $('payPop'); e.textContent = '+' + n; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); },

  /* ---------- 表示の更新 ---------- */
  hud(dt) {
    this.hudT = (this.hudT || 0) - dt; if (this.hudT > 0 || this.mode === 'title') return; this.hudT = 0.1; const d = Save.data, m = this.machine, set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; }; set('dSpin', m.rushLike ? String(Math.max(0, m.stLeft)) : String(d.spins)); set('dSpinL', m.rushLike ? '残り' : 'スタート'); set('dHit', String(d.hits)); set('dTotal', fmt(d.total)); set('dMode', m.state === 'bonus' ? '大当り中' : m.state === 'rush' ? 'RUSH' : m.state === 'lt' ? '天龍覚醒' : '通常'); document.body.dataset.st = m.state; set('dBalls', fmt(d.balls)); set('dInv', fmt(d.invest) + '円'); const bal = d.balls * (App.yen || 4) - d.invest; set('dBal', (bal > 0 ? '+' : '') + fmt(bal) + '円'); $('dBal').className = bal >= 0 ? 'plus' : 'minus'; set('dPow', this.power > 62 ? '右打ち' : this.power < 27 ? '弱い' : '左打ち'); $('powBar').style.width = this.power + '%'; $('btnAuto').classList.toggle('on', this.auto); $('btnLeft').classList.toggle('on', this.power <= 62); $('btnRight').classList.toggle('on', this.power > 62); $('btnRight').classList.toggle('need', this.cab.rightNavi && this.power <= 62 && !this.auto); $('btnLeft').classList.toggle('need', !this.cab.rightNavi && this.power > 62 && m.state === 'normal' && !this.auto);
  },
  toast(t, ms) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), ms || 1800); },
  ui: {
    pushHint(t) { const e = $('pushHint'); if (!t) { e.classList.remove('on'); return; } e.textContent = t; e.classList.add('on'); },
    navi(d) { const e = $('navi'); if (d === 'right') { e.textContent = '右打ち ▶▶'; e.className = 'on r'; } else if (d === 'left') { e.textContent = '◀◀ 左打ちに戻す'; e.className = 'on l'; } else { e.className = ''; return; } clearTimeout(App.nt); App.nt = setTimeout(() => { e.className = ''; }, 4200); },
    saveResult() { Save.store(); }
  },

  /* ---------- 画面の切り替え ---------- */
  showTitle() { this.mode = 'title'; this.auto = false; this.holding = false; document.body.dataset.scene = 'title'; this.dir.wantZoom = false; this.audio.bgm('moon', 0.6); this.renderTitle(); },
  renderTitle() {
    const d = Save.data; document.querySelectorAll('#specs button').forEach(b => b.classList.toggle('on', b.dataset.id === d.spec)); document.querySelectorAll('#nails button').forEach(b => b.classList.toggle('on', b.dataset.id === d.nail)); const s = SPECS[d.spec], i = specInfo(s), pc = (v) => Math.round(v * 100) + '%'; $('specBody').innerHTML = [['大当り確率', '1/' + s.pN], ['RUSH突入率', '約' + pc(i.rushIn)], ['RUSH継続率', '約' + pc(i.cR)], ['天龍覚醒', '約' + pc(i.cL) + ' 継続'], ['初当り', s.first + 'R・' + s.first * 150 + '個'], ['ボーダー', i.border.toFixed(1) + '回/千円']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); $('btnCustom').style.display = d.spec === 'custom' ? '' : 'none'; $('contNote').textContent = d.invest || d.fired ? `つづきから：持玉 ${fmt(d.balls)}玉 ／ 投資 ${fmt(d.invest)}円` : '4円パチンコ・1,000円で250玉';
  },
  start() {
    this.audio.unlock(); this.audio.se('start'); this.mode = 'play'; document.body.dataset.scene = 'play'; this.lcd.flash(0xffffff, 0.7, 2); this.last = performance.now(); if (Save.data.balls <= 0 && !Save.data.invest) { Save.data.balls = 250; Save.data.invest = 1000; Save.store(); } if (!Save.data.seenGuide) { Save.data.seenGuide = true; Save.store(); this.open('guide'); }
  },
  busy() { const m = this.machine; return m.state !== 'normal' || m.spin || m.holds.length || m.eholds.length; },
  setSpec(id) { if (Save.data.spec === id) return; Save.data.spec = id; this.machine.spec = SPECS[id]; this.machine.resetState(); this.world.setDoor('den', false); this.world.setDoor('att', false); this.dir.gen = this.dir.bgGen = null; this.lcd.clearNamed(); this.dir.lt = false; this.dir.inZone = false; this.dir.zoneFor = null; this.dir.toIdle(true); this.dir.setHolds(); Save.data.spins = 0; Save.store(); this.renderTitle(); },
  setNail(id) { if (Save.data.nail === id) return; Save.data.nail = id; Save.store(); this.world.setBoard(NAIL_SETS[id].opt); this.world.balls.length = 0; this.cab.setNailBoard(this.world.board); this.renderTitle(); },
  open(id) { document.querySelectorAll('.modal').forEach(m => m.classList.toggle('on', m.id === 'm-' + id)); this.paused = this.mode === 'play'; if (id === 'data') this.drawData(); if (id === 'custom') this.fillCustom(); if (id === 'set') this.fillSet(); const b = $('m-' + id).querySelector('.body'); if (b) { b.scrollTop = 0; this.fade(b); } },
  close() { document.querySelectorAll('.modal').forEach(m => m.classList.remove('on')); this.paused = false; this.last = performance.now(); },
  fade(b) { const f = () => b.classList.toggle('more', b.scrollHeight - b.scrollTop - b.clientHeight > 8); b.onscroll = f; requestAnimationFrame(f); },
  playDemo(id) { if (this.busy() && this.mode === 'play') { this.toast('変動中は見られません。図柄が止まってから開いてね'); return; } this.audio.unlock(); this.close(); this.demoFrom = this.mode; this.mode = 'play'; this.auto = false; document.body.dataset.scene = 'demo'; this.dir.startDemo(id); },
  stopDemo() { this.dir.endDemo(); this.mode = this.demoFrom || 'title'; document.body.dataset.scene = this.mode; if (this.mode === 'title') this.showTitle(); this.open('gallery'); },

  /* ---------- データ画面 ---------- */
  drawData() {
    const d = Save.data, c = $('graph'), W = c.width = Math.round(c.clientWidth * 2), H = c.height = Math.round(c.clientHeight * 2), g = c.getContext('2d'), v = d.graph.concat([d.paid - d.fired]), mx = Math.max(1000, ...v.map(Math.abs)) * 1.08; g.fillStyle = '#060a18'; g.fillRect(0, 0, W, H); g.font = '20px sans-serif'; g.textAlign = 'left'; const st = mx > 20000 ? 10000 : mx > 8000 ? 5000 : mx > 3000 ? 2000 : 500; for (let y = -Math.floor(mx / st) * st; y <= mx; y += st) { const Y = H / 2 - y / mx * H / 2; g.strokeStyle = y ? 'rgba(120,150,220,.18)' : 'rgba(255,214,120,.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, Y); g.lineTo(W, Y); g.stroke(); g.fillStyle = 'rgba(200,215,255,.75)'; g.fillText(fmt(y), 8, Y - 5); } g.strokeStyle = '#ffd24a'; g.lineWidth = 4; g.lineJoin = 'round'; g.shadowColor = '#ff9a20'; g.shadowBlur = 12; g.beginPath(); v.forEach((q, i) => { const X = 90 + (W - 100) * (v.length > 1 ? i / (v.length - 1) : 0), Y = H / 2 - q / mx * H / 2; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); g.shadowBlur = 0;
    const net = d.fired - d.paid, inv = d.fired > 0 ? d.total : 0; $('dataSum').innerHTML = [['総回転', fmt(d.total)], ['大当り', d.hits + '回'], ['RUSH突入', d.rushIn + '回'], ['天龍覚醒', d.ltIn + '回'], ['最高連チャン', d.bestChain + '連'], ['最高出玉', fmt(d.bestPay) + '個'], ['発射', fmt(d.fired) + '玉'], ['差玉', (net < 0 ? '+' : '') + fmt(net ? -net : 0) + '玉']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); $('hist').innerHTML = d.history.length ? d.history.slice(0, 40).map((h, i) => `<li class="r${h.r}"><b>${i + 1}</b><span>${h.g}回転</span><span>${h.c}連</span><span>${h.p ? fmt(h.p) + '個' : '-'}</span><em>${h.r === 2 ? '天龍覚醒' : h.r ? 'RUSH' : '通常'}</em></li>`).join('') : '<li class="none">まだ大当りはありません</li>';
    const r = calcReliability(SPECS[d.spec]), p = (x) => x > 0.9995 ? '濃厚' : x < 0.01 ? '1%未満' : Math.round(x * 100) + '%', N = { blue: '青', green: '緑', purple: '紫', red: '赤', gold: '金', rainbow: '虹' }; const T = (t, a) => `<h4>${t}</h4><div class="rel">` + a.map(([n, x, k]) => `<div><i class="c-${k || ''}"></i><span>${n}</span><b>${p(x)}</b></div>`).join('') + '</div>'; $('relBody').innerHTML = T('リーチ', [['雷雲突破', r.pattern.sp1, 'blue'], ['紅蓮龍 襲来', r.pattern.sp2, 'red'], ['黒天 決戦', r.pattern.sp3, 'purple'], ['龍神降臨（全回転）', 1, 'rainbow']]) + T('保留の色', ['blue', 'green', 'purple', 'red', 'gold', 'rainbow'].map(c => [N[c], r.color[c], c])) + T('カットインの色', ['blue', 'green', 'red', 'gold', 'rainbow'].map(c => [N[c], r.cutin[c], c])) + T('そのほか', [['再撃 ×2', r.giji[1], 'blue'], ['再撃 ×3', r.giji[2], 'green'], ['再撃 ×4', r.giji[3], 'gold'], ['雷鳴ノ刻', r.flag.zone, 'purple'], ['登龍門（鯉）', r.flag.koi, 'red'], ['龍頭 落下', r.flag.drop, 'gold'], ['先雷（入賞時）', r.flag.sen, 'blue'], ['ハンドル振動', r.flag.reba, 'gold']]);
  },
  fillCustom() { const c = Object.assign({ pN: 111, rushRate: 0.5, first: 10, rp: 30, rn: 40, lt: 0.1 }, Save.data.custom || {}); $('cPN').value = c.pN; $('cRR').value = Math.round(c.rushRate * 100); $('cF').value = c.first; $('cRP').value = c.rp; $('cRN').value = c.rn; $('cLT').value = Math.round(c.lt * 100); this.customChange(); },
  customChange() { const v = (i) => +$(i).value; Save.data.custom = { pN: v('cPN'), rushRate: v('cRR') / 100, first: v('cF'), rp: v('cRP'), rn: v('cRN'), lt: v('cLT') / 100 }; Save.applyCustom(); Save.store(); const i = specInfo(SPECS.custom); $('oPN').textContent = '1/' + v('cPN'); $('oRR').textContent = v('cRR') + '%'; $('oF').textContent = v('cF') + 'R'; $('oRP').textContent = '1/' + v('cRP'); $('oRN').textContent = v('cRN') + '回'; $('oLT').textContent = v('cLT') + '%'; $('cSum').textContent = `RUSH継続率 約${Math.round(i.cR * 100)}% ／ 1回の初当りで平均 ${fmt(i.ty)}個 ／ ボーダー ${i.border.toFixed(1)}回`; if (Save.data.spec === 'custom') this.renderTitle(); },
  fillSet() { const s = Save.data.set; $('sBgm').value = s.bgm * 100; $('sSe').value = s.se * 100; for (const k of ['zoom', 'senbare', 'reba', 'autoLend', 'flash']) $('s-' + k).checked = s[k]; document.querySelectorAll('#sQ button').forEach(b => b.classList.toggle('on', b.dataset.id === s.quality)); },

  /* ---------- 入力 ---------- */
  bind() {
    const cv = $('view'), on = (e, t, f, o) => e.addEventListener(t, f, o); const snd = () => { this.audio.unlock(); }; on(document, 'pointerdown', snd, { passive: true }); on(document, 'touchend', snd, { passive: true });
    let hid = null, ang = 0; const H = DECK.handle, P = DECK.push;
    on(cv, 'pointerdown', (e) => {
      if (this.mode !== 'play' || this.paused) return; e.preventDefault(); if (this.dir.demo) { this.dir.press(); return; } const w = this.toWorld(e.clientX, e.clientY); if (Math.hypot(w.x - H.x, w.y - H.y) < H.r + 26 || w.v === 'handle') { hid = e.pointerId; ang = Math.atan2(w.y - H.y, w.x - H.x); this.holding = true; try { cv.setPointerCapture(hid); } catch (x) { /* 古い端末 */ } return; }
      if (Math.hypot(w.x - P.x, w.y - P.y) < P.r + 26 || w.v === 'push' || this.dir.waitPush) this.dir.press();
    }, { passive: false });
    on(cv, 'pointermove', (e) => { if (e.pointerType === 'mouse' && this.lay !== 'port') { this.px = lerp(this.px, (e.clientX / innerWidth - 0.5) * 2, 0.08); this.py = lerp(this.py, -(e.clientY / innerHeight - 0.5) * 2, 0.08); } if (e.pointerId !== hid) return; const w = this.toWorld(e.clientX, e.clientY), a = Math.atan2(w.y - H.y, w.x - H.x); let d = a - ang; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; ang = a; if (Math.hypot(w.x - H.x, w.y - H.y) > 8) { this.power = clamp(this.power - d / (Math.PI * 1.32) * 100, 0, 100); if (this.power < 62) Save.data.set.power = this.power; } });
    const up = (e) => { if (e.pointerId === hid) { hid = null; this.holding = false; Save.store(); } }; on(cv, 'pointerup', up); on(cv, 'pointercancel', up);
    on(window, 'keydown', (e) => { if (e.target && /INPUT/.test(e.target.tagName)) return; if (e.code === 'Escape') { if (document.querySelector('.modal.on')) this.close(); else if (this.dir.demo) this.stopDemo(); else if (this.mode === 'play') this.open('menu'); return; } if (this.mode === 'title') { if (e.code === 'Enter' && !document.querySelector('.modal.on')) this.start(); return; } if (this.mode !== 'play' || this.paused) return; if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) this.dir.press(); } else if (e.code === 'KeyA' && !e.repeat) this.toggleAuto(); else if (e.code === 'KeyL' && !e.repeat) this.lend(); else if (e.code === 'ArrowLeft') { this.power = clamp(this.power - 1, 0, 100); if (this.power < 62) Save.data.set.power = this.power; } else if (e.code === 'ArrowRight') { this.power = clamp(this.power + 1, 0, 100); if (this.power < 62) Save.data.set.power = this.power; } else if (e.code === 'KeyF') this.holding = true; }); on(window, 'keyup', (e) => { if (e.code === 'KeyF') this.holding = false; });
    /* ボタン類 */
    const clk = (id, f) => on($(id), 'click', (e) => { this.audio.se('ui', { v: 0.5 }); f(e); }); clk('btnStart', () => this.start()); clk('btnGuide', () => this.open('guide')); clk('btnSet', () => this.open('set')); clk('btnGal', () => this.open('gallery')); clk('btnLog', () => this.open('log')); clk('btnCustom', () => this.open('custom')); clk('btnMenu', () => this.open('menu')); clk('btnData', () => this.open('data')); clk('btnLend', () => this.lend()); clk('btnAuto', () => this.toggleAuto()); clk('btnSpeed', () => { this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1; $('btnSpeed').querySelector('b').textContent = '×' + this.speed; }); clk('btnLeft', () => { this.power = Math.min(Save.data.set.power, 61); this.assist = !this.cab.rightNavi; }); clk('btnRight', () => { this.power = POWER_RIGHT; this.assist = this.cab.rightNavi; }); clk('pushHint', () => this.dir.press());
    clk('mTitle', () => { if (this.busy()) { this.toast('変動・大当り中は戻れません。終わってから押してね'); return; } this.close(); Save.store(); this.showTitle(); }); clk('mGal', () => this.open('gallery')); clk('mSet', () => this.open('set')); clk('mGuide', () => this.open('guide')); clk('mData', () => this.open('data')); clk('btnReset', () => { const b = $('btnReset'); if (b.dataset.ok) { delete b.dataset.ok; b.textContent = '収支とデータをリセット'; Save.reset(); if (!this.busy()) this.machine.sinceHit = 0; this.renderTitle(); this.toast('リセットしました'); this.close(); } else { b.dataset.ok = 1; b.textContent = 'もう一度押すとリセットします'; setTimeout(() => { delete b.dataset.ok; b.textContent = '収支とデータをリセット'; }, 3500); } }); clk('demoStop', () => this.stopDemo());
    document.querySelectorAll('.modal .x').forEach(b => on(b, 'click', () => { this.audio.se('ui', { v: 0.5 }); this.close(); })); document.querySelectorAll('.modal').forEach(m => on(m, 'click', (e) => { if (e.target === m) this.close(); })); document.querySelectorAll('#specs button').forEach(b => on(b, 'click', () => { this.audio.se('ui'); if (b.dataset.id !== Save.data.spec) { this.setSpec(b.dataset.id); this.dir.senbare(); } })); document.querySelectorAll('#nails button').forEach(b => on(b, 'click', () => { this.audio.se('ui'); this.setNail(b.dataset.id); })); document.querySelectorAll('#galList button').forEach(b => on(b, 'click', () => this.playDemo(b.dataset.id)));
    on($('sBgm'), 'input', (e) => { Save.data.set.bgm = e.target.value / 100; this.audio.volumes(); }); on($('sSe'), 'input', (e) => { Save.data.set.se = e.target.value / 100; this.audio.volumes(); }); on($('sSe'), 'change', () => this.audio.se('hold')); for (const k of ['zoom', 'senbare', 'reba', 'autoLend', 'flash']) on($('s-' + k), 'change', (e) => { Save.data.set[k] = e.target.checked; if (k === 'senbare') this.machine.senbare = e.target.checked; if (k === 'flash') this.lcd.soft = !e.target.checked; Save.store(); }); document.querySelectorAll('#sQ button').forEach(b => on(b, 'click', () => { Save.data.set.quality = b.dataset.id; this.fps.lv = 0; this.setQuality(); this.fillSet(); Save.store(); })); for (const i of ['cPN', 'cRR', 'cF', 'cRP', 'cRN', 'cLT']) on($(i), 'input', () => this.customChange());
    /* 長押し・ダブルタップ・ピンチの対策（スクロールする枠の中だけは指で動かせる） */
    on(document, 'contextmenu', (e) => e.preventDefault()); on(document, 'gesturestart', (e) => e.preventDefault()); on(document, 'dblclick', (e) => e.preventDefault(), { passive: false }); on(document, 'touchmove', (e) => { if (e.touches.length > 1 || !(e.target.closest && e.target.closest('.body, input[type=range]'))) e.preventDefault(); }, { passive: false }); let lt = 0; on(document, 'touchend', (e) => { const n = Date.now(); if (n - lt < 320 && !(e.target.closest && e.target.closest('button, input, a, label'))) e.preventDefault(); lt = n; }, { passive: false });
    let rt; const re = () => { clearTimeout(rt); rt = setTimeout(() => { this.layout(); document.querySelectorAll('.modal.on .body').forEach(b => this.fade(b)); if ($('m-data').classList.contains('on')) this.drawData(); }, 60); }; on(window, 'resize', re); on(window, 'orientationchange', () => { re(); setTimeout(() => this.layout(), 420); }); if (window.visualViewport) on(visualViewport, 'resize', re); on(window, 'pagehide', () => Save.store()); on(document, 'visibilitychange', () => { if (document.hidden) { Save.store(); this.holding = false; } else this.last = performance.now(); });
  },
  toggleAuto() { this.auto = !this.auto; this.assist = true; if (!this.auto) this.noBallT = 0; else if (Save.data.balls <= 0) this.noBall(); }
};
window.RY = { App, Save, SPECS, NAIL_SETS };   /* 店とつなぐための窓口（bridge.js が使う） */

})();
