/* ============================================================
 * パチライフ ～ホール クロード～   made by hiro/ヒロ  https://github.com/h1ro223
 *   外部ライブラリ: Three.js r170（描画のみ。index.html の importmap で読み込み）
 *   台: machines/juggler（ジャグラーシミュレーター）・machines/ryukou（e 龍哮）
 *   人のモデル: MakeHuman の素体（CC0）から作成
 * ============================================================ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const APP_VERSION = '1.0.0';
const SAVE_KEY = 'pachilife_save_v1';

/* ============================================================
 * 01. 道具
 * ============================================================ */
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const fmt = (n) => Math.round(n).toLocaleString('ja-JP');
const sgn = (n) => (n > 0 ? '+' : '') + fmt(n);
const wait = (ms) => new Promise(r => setTimeout(r, ms));
/* 種つきの乱数（同じ日は、開き直しても同じ設定になる） */
function seeded(a) { a = (a >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = Math.random;
const pick = (a, r) => a[Math.floor((r || rnd)() * a.length)];
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ============================================================
 * 02. 台・レート・暦
 * ============================================================ */
const TYPES = {
  aime:   { name: 'ネオアイムジャグラーEX', short: 'ネオアイム', slot: true, k: 0, led: 0xff2a14, frame: 0xa00c14, bbPay: 252, rbPay: 96,
    set: [[273.1, 439.8, 6.02], [269.7, 399.6, 6.02], [269.7, 331.0, 6.02], [259.0, 315.1, 6.02], [259.0, 255.0, 6.02], [255.0, 255.0, 5.85]], small: [7.298, 38.1, 1092.3] },
  gogo:   { name: 'ゴーゴージャグラー3', short: 'ゴーゴー3', slot: true, k: 1, led: 0xff2f8c, frame: 0xc0206e, bbPay: 240, rbPay: 96,
    set: [[259.0, 354.2, 6.02], [258.0, 332.7, 6.02], [257.0, 306.2, 6.02], [254.0, 268.6, 6.02], [247.3, 247.3, 6.02], [234.9, 234.9, 5.85]], small: [7.298, 38.1, 1092.3] },
  funky2: { name: 'ファンキージャグラー2', short: 'ファンキー2', slot: true, k: 2, led: 0xff8a1e, frame: 0x24242c, bbPay: 240, rbPay: 96,
    set: [[266.4, 439.8, 5.94], [259.0, 407.1, 5.92], [256.0, 366.1, 5.88], [249.2, 322.8, 5.83], [240.1, 299.3, 5.76], [219.9, 262.1, 5.67]], small: [7.298, 38.1, 1092.3] },
  god:    { name: 'ゴッドジャグラーEX', short: 'ゴッド', slot: true, k: 3, led: 0xffc23a, frame: 0xd8a01c, bbPay: 252, rbPay: 96, sz: true,
    set: [[555.5, 555.5, 6.55], [473.5, 515.0, 6.55], [425.5, 449.5, 6.55], [332.5, 424.0, 6.55], [299.5, 369.0, 6.55], [275.5, 355.5, 5.55]], small: [7.555, 25.5, 555.5] },
  ryu4:   { name: 'e 龍哮 ～蒼キ雷ノ刻～', short: 'e 龍哮（4円）', slot: false, rate: 4, k: 4 },
  ryu1:   { name: 'e 龍哮 ～蒼キ雷ノ刻～', short: 'e 龍哮（1円）', slot: false, rate: 1, k: 4 }
};
/* 交換：100円ぶんの数 */
const EX = { medal: 4.7, b4: 25.5, b1: 102 };
const exYen = (kind, n) => Math.floor(n / EX[kind] + 1e-9) * 100;
const stockKey = (type) => TYPES[type].slot ? 'medal' : TYPES[type].rate === 1 ? 'b1' : 'b4';
const unitOf = (k) => k === 'medal' ? '枚' : '玉';

const OPEN = 600, CLOSE = 1365;             // 10:00 / 22:45（分）
/* 1,000円（250玉）で回る回数。玉の物理を14,000発ずつ計算して測った値。損得の境目は約14.8回 */
const NAILS = { sweet: { rot: 18.3 }, normal: { rot: 14.9 }, tight: { rot: 12.2 } };
const DOW = '日月火水木金土';
const dateOf = (day) => new Date(2027, 3, day);   // 1日目 = 4月1日
const dateStr = (day) => { const d = dateOf(day); return `${d.getMonth() + 1}月${d.getDate()}日(${DOW[d.getDay()]})`; };
const timeStr = (m) => `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`;

/* その日のイベント：7のつく日・ゾロ目の日は全体、ふだんの日もたまに機種イベント */
function dayInfo(day) {
  const d = dateOf(day), n = d.getDate(), r = seeded(S.seed + day * 977);
  if (n % 10 === 7) return { lv: 2, name: '7のつく日', text: `${n}日は「7のつく日」！\n全体的に力が入ります` };
  if (n === 11 || n === 22) return { lv: 2, name: 'ゾロ目の日', text: `${n}日は「ゾロ目の日」！\nクロードの特別営業日` };
  if (r() < 0.17) { const t = pick(['aime', 'gogo', 'funky2', 'ryu4'], r); return { lv: 1, type: t, name: `${TYPES[t].slot ? TYPES[t].short : 'e 龍哮'}の日`, text: `今日の主役は\n「${TYPES[t].slot ? TYPES[t].name : 'e 龍哮'}」！` }; }
  return { lv: 0, name: '通常営業', text: '通常営業\nまったり楽しもう' };
}

/* ============================================================
 * 03. セーブ
 * ============================================================ */
const freshSave = () => ({
  v: 1, seed: (Math.random() * 1e9) | 0, day: 1, min: OPEN, cash: 5000, medal: 0, b4: 0, b1: 0, prize: 0,
  dayStart: 5000, worked: 0, worktotal: 0, playtotal: 0, best: 0, log: [], halls: null, rolled: 0, jug: null, ryu: null, seen: {}, jobBest: 0,
  set: { bgm: 0.5, se: 0.7, sens: 1, quality: 'auto', invert: false }
});
let S = freshSave();
function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY)); if (!d || typeof d !== 'object') return false; const b = freshSave();
    for (const k in b) if (d[k] !== undefined && d[k] !== null && (b[k] === null || typeof d[k] === typeof b[k])) b[k] = d[k];
    b.set = Object.assign(freshSave().set, d.set && typeof d.set === 'object' ? d.set : {});
    for (const k of ['day', 'min', 'cash', 'medal', 'b4', 'b1', 'prize', 'dayStart', 'worked']) if (!Number.isFinite(b[k]) || b[k] < 0) b[k] = freshSave()[k];
    b.day = Math.max(1, Math.floor(b.day)); if (!Array.isArray(b.log)) b.log = []; if (b.halls && !Array.isArray(b.halls)) b.halls = null;
    S = b; return true;
  } catch (e) { return false; }
}
let saveLock = false;
function store() { if (saveLock) return; try { S.halls = HALL.dump(); localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* 保存できない環境でも遊べる */ } }
const assets = () => S.cash + S.prize + exYen('medal', S.medal) + exYen('b4', S.b4) + exYen('b1', S.b1);

/* ============================================================
 * 04. ホールの頭脳（設定の配分・お客さんの遊技・台データ）
 * ============================================================ */
const HALL = {
  ms: [], by: new Map(), acc: 0,
  init(layout) { this.ms = layout.machines.map((m, i) => ({ ...m, i, setting: 1, nail: 'normal', occ: null, ...this.blank(), log: [], save: null })); this.ms.forEach(m => this.by.set(m.id, m)); },
  blank: () => ({ bb: 0, rb: 0, g: 0, since: 0, diff: 0, hist: [], graph: [0], bonus: null, sz: 0, chain: 0 }),
  dump() { return this.ms.map(m => ({ id: m.id, setting: m.setting, nail: m.nail, bb: m.bb, rb: m.rb, g: m.g, since: m.since, diff: Math.round(m.diff), hist: m.hist.slice(-60), graph: m.graph, sz: m.sz, chain: m.chain, log: m.log, save: m.save, occ: m.occ })); },
  restore(a) { if (!a) return false; let n = 0; for (const d of a) { const m = d && this.by.get(d.id); if (!m) continue; n++; for (const k of ['setting', 'nail', 'bb', 'rb', 'g', 'since', 'diff', 'hist', 'graph', 'sz', 'chain', 'log', 'save', 'occ']) if (d[k] !== undefined) m[k] = d[k]; if (!(m.setting >= 1 && m.setting <= 6)) m.setting = 1; if (!NAILS[m.nail]) m.nail = 'normal'; if (!Array.isArray(m.graph)) m.graph = [0]; if (!Array.isArray(m.hist)) m.hist = []; if (!Array.isArray(m.log)) m.log = []; } return n === this.ms.length; },

  /* ---- 朝：設定と釘を決める ---- */
  roll(day) {
    const ev = dayInfo(day), r = seeded(S.seed * 7 + day * 7919);
    const list = []; (ev.lv === 2 ? [12, 9, 6, 6, 4, 3] : [22, 10, 4, 2, 1, 1]).forEach((n, i) => { for (let k = 0; k < n; k++) list.push(i + 1); });
    shuffle(list, r); const slots = this.ms.filter(m => TYPES[m.type].slot); slots.forEach((m, i) => { m.setting = list[i]; });
    if (ev.lv === 1 && TYPES[ev.type].slot) slots.filter(m => m.type === ev.type).forEach(m => { const q = r(); m.setting = q < .14 ? 1 : q < .32 ? 2 : q < .52 ? 3 : q < .74 ? 4 : q < .88 ? 5 : 6; });
    /* 特別な日は「並び」が入ることがある */
    if (ev.lv === 2 && r() < .55) { const rows = [201, 210, 221, 241], st = pick(rows, r) + Math.floor(r() * 5); for (let k = 0; k < 3; k++) { const m = this.by.get(st + k); if (m) m.setting = r() < .5 ? 6 : 5; } }
    const boost = ev.lv === 2 || (ev.lv === 1 && ev.type === 'ryu4');
    for (const m of this.ms) { if (!TYPES[m.type].slot) { const q = r(); m.nail = boost ? (q < .22 ? 'tight' : q < .62 ? 'normal' : 'sweet') : (q < .48 ? 'tight' : q < .88 ? 'normal' : 'sweet'); } Object.assign(m, this.blank()); m.occ = null; m.save = null; m.dirty = true; }
  },
  /* 営業終了：今日のデータを履歴へ */
  closeDay(day) { for (const m of this.ms) { m.log.unshift({ day, bb: m.bb, rb: m.rb, g: m.g, diff: Math.round(m.diff) }); m.log.length = Math.min(m.log.length, 3); m.occ = null; } },
  /* はじめて遊ぶ時：過去3日ぶんのデータを作っておく */
  prehistory() { for (let d = -2; d <= 0; d++) { this.roll(d); for (let t = OPEN; t < CLOSE; t += 3) this.step(3, t, d, true); this.closeDay(d); } },

  /* ---- 1ゲーム ---- */
  slotGame(m) {
    const T = TYPES[m.type], s = T.set[m.setting - 1]; m.g++; m.since++; let d = -3, q = rnd();
    if ((q -= 1 / T.small[0]) < 0) d += 3; else if ((q -= 1 / s[2]) < 0) d += 8; else if ((q -= 1 / T.small[1]) < 0) d += 2; else if ((q -= 1 / T.small[2]) < 0) d += 14; else if ((q -= 1 / T.small[2]) < 0) d += 10;
    q = rnd(); const bb = q < 1 / s[0], rb = !bb && q < 1 / s[0] + 1 / s[1];
    if (bb || rb) {
      let pay = bb ? T.bbPay : T.rbPay, len = bb ? 2.3 : 1.1;
      if (T.sz) { if (bb) { if (m.sz) { m.sz = Math.min(4, m.sz + 1); } else if (rnd() < .2) m.sz = 1; if (m.sz) { const g = [0, 33, 55, 77, 99][m.sz]; pay = g * 12; len = g * .11; } else { const a = rnd(); pay += a < .5 ? 0 : a < .95 ? 60 : 660; } } else m.sz = 0; }
      d += pay; this.hit(m, bb ? 'BB' : 'RB', len);
    }
    this.add(m, d);
  },
  pachiSpin(m) {
    m.g++; m.since++; let d = -250 / NAILS[m.nail].rot;
    if (rnd() < 1 / 319.7) { let pay = 1500, ch = 1; if (rnd() < .53) { let lt = rnd() < .06; while (rnd() < (lt ? .887 : .746) && ch < 60) { ch++; pay += rnd() < (lt ? .4 : .32) ? 3000 : 1500; if (!lt && rnd() < .06) lt = true; } } m.chain = Math.max(m.chain, ch); d += pay * .95; this.hit(m, 'BB', 3.5 + ch * 3); m.bb += ch - 1; }
    this.add(m, d);
  },
  hit(m, t, len) { if (t === 'BB') m.bb++; else m.rb++; m.hist.push({ t, g: m.since }); if (m.hist.length > 90) m.hist.shift(); m.since = 0; m.bonus = { t, left: len }; m.dirty = true; },
  add(m, d) { m.diff += d; const st = TYPES[m.type].slot ? 50 : 20; if (m.g % st === 0) { m.graph.push(Math.round(m.diff)); if (m.graph.length > 240) m.graph = m.graph.filter((_, i) => i % 2 === 0); } },

  /* ---- 時間を進める（分） ---- */
  target(t, day) { const ev = dayInfo(day), k = [[600, .42], [660, .5], [780, .52], [960, .56], [1110, .66], [1230, .6], [1290, .42], [1340, .16], [1365, 0]]; let v = 0; for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { v = lerp(k[i - 1][1], k[i][1], clamp((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]), 0, 1)); break; } const w = dateOf(day).getDay(); return clamp(v * (w === 0 || w === 6 ? 1.18 : 1) + (ev.lv === 2 ? .20 : ev.lv ? .07 : 0), 0, .92); },
  step(dt, t, day, quick) {
    const ev = dayInfo(day), tg = this.target(t, day); let n = 0, changed = false;
    for (const m of this.ms) {
      if (m.bonus && m !== SEAT.m) { m.bonus.left -= dt; if (m.bonus.left <= 0) { m.bonus = null; m.dirty = true; } }
      if (!m.occ) continue; n++;
      if (!m.bonus) { m.fr = (m.fr || 0) + dt * (TYPES[m.type].slot ? 12.5 : 6); while (m.fr >= 1 && !m.bonus) { m.fr--; if (TYPES[m.type].slot) this.slotGame(m); else this.pachiSpin(m); } if (m.bonus) m.fr = 0; m.dirty = true; }
      const o = m.occ, now = m.diff - o.from;
      if (!m.bonus && (now < -o.budget || (t > 1320 && rnd() < .05 * dt) || rnd() < .0022 * dt * (now > 1500 ? 2.2 : 1) || (n / this.ms.length > tg + .12 && rnd() < .02 * dt))) { m.occ = null; n--; changed = true; }
    }
    /* お客さんが台を選ぶ：データの良い台ほど人気 */
    let need = tg * this.ms.length - n, guard = 0; const first = n === 0;
    while (need > 0 && guard++ < (first ? 60 : 1) && (first || rnd() < .28 * dt)) {
      const free = this.ms.filter(m => !m.occ && m !== SEAT.m && !(SEAT.want === m)); if (!free.length) break; let sum = 0; const w = free.map(m => { let v = 1; if (TYPES[m.type].slot && m.g > 300) { const rate = (m.bb + m.rb) / m.g * 150; v = clamp(rate * rate * rate, .15, 6); } if (m.log[0] && m.log[0].diff > 1500) v *= 1.4; if (m.type === 'ryu1') v *= 1.2; if (ev.type === m.type) v *= 2; sum += v; return v; });
      let q = rnd() * sum, k = 0; while (k < w.length - 1 && (q -= w[k]) > 0) k++; const m = free[k]; m.occ = { v: Math.floor(rnd() * 1e6), from: m.diff, budget: 350 + rnd() * 1600 * (TYPES[m.type].slot ? 1 : 3) }; m.dirty = true; changed = true; need--;
    }
    if (changed && !quick) WORLD.people.dirty = true;
  },
  /* 遊んでいる間の時計。30秒きざみで進める */
  advance(min) { if (min <= 0) return; this.acc += min; S.min += min; let g = 0; while (this.acc >= .5 && g++ < 400) { this.step(.5, S.min, S.day); this.acc -= .5; } if (g >= 400) this.acc = 0; }
};
const probStr = (m) => { const n = m.bb + (TYPES[m.type].slot ? m.rb : 0); return n ? '1/' + (m.g / n).toFixed(n && m.g / n < 100 ? 1 : 0) : '1/---'; };

/* ============================================================
 * 05. 素材の先読み（最初に全部ダウンロードして端末に残す）
 * ============================================================ */
const ASSETS = {
  cache: null, mem: new Map(),
  async open(ver) { try { if (!window.caches) return; const name = 'pachilife-' + ver; for (const k of await caches.keys()) if (k.startsWith('pachilife-') && k !== name) await caches.delete(k); this.cache = await caches.open(name); } catch (e) { this.cache = null; } },
  async get(url, onBytes) {
    const u = new URL(url, location.href).href;
    if (this.cache) { try { const r = await this.cache.match(u); if (r) return r; } catch (e) { /* 取り直す */ } }
    let res; for (let i = 0; i < 3; i++) { try { res = await fetch(u); if (res.ok) break; } catch (e) { res = null; } await wait(500 * (i + 1)); }
    if (!res || !res.ok) throw new Error('読み込みに失敗しました: ' + url);
    const buf = await res.arrayBuffer(); if (onBytes) onBytes(buf.byteLength); const mk = () => new Response(buf.slice(0), { headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream' } });
    if (this.cache) { try { await this.cache.put(u, mk()); } catch (e) { /* 容量不足でも続行 */ } }
    return mk();
  },
  async all(list, total, cb) {
    let done = 0; const q = list.slice(), run = async () => { while (q.length) { const [f, n] = q.shift(); try { await this.get('./' + f); } catch (e) { if (!f.startsWith('machines/')) throw e; } done += n; cb(done / total, f); } };
    await Promise.all(Array.from({ length: 6 }, run));
  },
  async buf(f) { return (await this.get('./' + f)).arrayBuffer(); },
  async img(f) { const b = await (await this.get('./' + f)).blob(), u = URL.createObjectURL(b); const i = new Image(); i.src = u; await i.decode(); URL.revokeObjectURL(u); return i; }
};

/* ============================================================
 * 06. 3Dの店内
 * ============================================================ */
const hx = (h) => new THREE.Color(h);
/* 名前: [色 or テクスチャ, 1枚の大きさm, 粗さ, 金属] */
const MATS = {
  floor: ['floor', 2.4, .1, 0], floor_black: ['black', 2.4, .08, 0], mat: ['#3a2a26', 0, .95, 0], ceil: ['#cc8a6a', 0, .75, 0], ceil_white: ['#fff4e4', 0, .9, 0], trim: ['#fff6ea', 0, .6, 0], trim_dark: ['#1c1a1a', 0, .4, .6],
  wall: ['wall', 2, .85, 0], wall_stone: ['stone', 2.4, .42, 0], wood_dark: ['wood_dark', 2, .30, 0], wood_light: ['wood_light', 2, .45, 0], wood_slat: ['wood_dark', 1, .35, 0], stone_dark: ['black', 2, .12, 0],
  ex_back: ['#8a7f74', 0, .7, 0], cap_in: ['#1d0f0a', 0, .35, 0], kick: ['#0d0c0c', 0, .5, 0], gold: ['#d9a860', 0, .28, 1], ledge: ['#191517', 0, .2, 0], black_gloss: ['#0c0b0d', 0, .14, 0], black_matte: ['#141315', 0, .65, 0], panel_up: ['#4a2c22', 0, .3, 0], dark: ['#050505', 0, .9, 0], grey: ['#8a8a8c', 0, .6, 0],
  chrome: ['#d8dade', 0, .16, 1], glass_door: ['#33404a', 0, .1, 0], red_gloss: ['#b01420', 0, .18, 0], white_gloss: ['#e9e9ea', 0, .22, 0], blue_gloss: ['#1a4a9a', 0, .2, 0], counter_top: ['black', 1.5, .1, 0],
  box_side0: ['#c98a4a', 0, .6, 0], box_side1: ['#d8d2c4', 0, .6, 0], box_side2: ['#7a3a2a', 0, .6, 0], box_side3: ['#5a86a8', 0, .6, 0], leather: ['#8a3a22', 0, .42, 0], pot: ['#e6e0d6', 0, .35, 0], soil: ['#2a1c12', 0, 1, 0], stem: ['#5a4a2a', 0, .8, 0], leaf: ['leaf', 1, .45, 0],
  fac_tile: ['factile', 1.6, .5, 0], fac_dark: ['#26211f', 0, .5, .2], fac_metal: ['#3a3432', 0, .35, .7], sign_box: ['#120d0c', 0, .3, 0], ex_inner: ['#cfc4b0', 0, .8, 0], shutter: ['#8f9498', 0, .5, .5], pave: ['pave', 2.4, .6, 0], curb: ['#9a958c', 0, .8, 0], tactile: ['#d8a818', 0, .7, 0], asphalt: ['asphalt', 3, .7, 0], line: ['#d8d8d4', 0, .7, 0],
  bld0: ['#4a4c56', 0, .8, 0], bld1: ['#5c534a', 0, .8, 0], bld2: ['#3c4650', 0, .8, 0], bld_shop: ['#1a1c22', 0, .6, 0],
  /* 台・椅子 */
  body: ['#101014', 0, .35, 0], deck: ['#17181c', 0, .25, .2], deckplate: ['#b9bcc4', 0, .3, .8], btn_ring: ['#c9ccd2', 0, .2, 1], btn_red: ['#e01020', 0, .2, 0], knob: ['#0a0a0a', 0, .15, 0], bodyblue: ['#0c1a6a', 0, .25, .3], silver: ['#c6cad4', 0, .25, .8], goldp: ['#e0b25a', 0, .25, 1], red: ['#a81822', 0, .42, 0], black_shell: ['#0e0e10', 0, .3, 0], dl_body: ['#101014', 0, .3, 0], btn: ['#f2f2f2', 0, .3, 0, 1.3], push: ['#c00c12', 0, .12, 0, 1.1], ring: ['#e06a3a', 0, .4, 0, .55]
};
/* 自分で光る物（色・強さ） */
const GLOW = { cove_in: ['#ffd2a0', 2.4], em_cove: ['#ffd8a8', 4.0], em_down: ['#ffe9cc', 9], em_brand: ['#ff6a30', 5.5], em_seg: ['#ff4020', 3], em_shelf: ['#ffe2bc', 4.2], em_ring: ['#ffdfb4', 5], em_line: ['#ff7a40', 6], em_shop0: ['#ffdfaa', 1.1], em_shop1: ['#d8ecff', 1.0], em_shop2: ['#ffc890', .9], em_street: ['#fff0d8', 9] };
const LM_SCALE = 4.0 * Math.PI;
const uni = { time: { value: 0 }, day: { value: 0 }, refTex: { value: null }, refMat: { value: new THREE.Matrix4() }, refOn: { value: 1 }, refPx: { value: new THREE.Vector2(1, 1) }, focus: { value: new THREE.Vector3(99, 99, 0) } };

const WORLD = {
  ready: false, tex: {}, people: { dirty: true }, q: null,
  async build(load) {
    const R = this.R = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.NoToneMapping; R.info.autoReset = false; R.setClearColor(0x05060a, 1);
    $('view').addEventListener('webglcontextlost', (e) => { e.preventDefault(); store(); setTimeout(() => location.reload(), 800); });
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(66, 1, .06, 90); this.aniso = Math.min(8, R.capabilities.getMaxAnisotropy());
    const T = async (n, f, o = {}) => { const i = await ASSETS.img('assets/' + f), t = new THREE.Texture(i); t.flipY = !!o.flip; t.colorSpace = o.lin ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = this.aniso; if (o.rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.nomip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.anisotropy = 1; } t.needsUpdate = true; this.tex[n] = t; };
    load('店内の素材を並べています');
    await Promise.all([...['floor', 'black', 'wood_dark', 'wood_light', 'wall', 'stone', 'factile', 'pave', 'asphalt', 'leaf'].map(n => T(n, `tex/${n}.jpg`, { rep: true })), T('poster', 'tex/poster.webp'), ...['aime', 'gogo', 'funky2', 'god'].map(n => T('slot_' + n, `tex/slot_${n}.webp`)), T('pachi', 'tex/pachi.webp'), T('lcd', 'tex/lcd.webp'), T('reel_a', 'tex/reel_a.webp', { rep: true }), T('reel_f', 'tex/reel_f.webp', { rep: true }), T('gogo', 'tex/gogo.webp'), T('lm_hall', 'hall/lm_hall.webp', { nomip: true }), T('lm_ext', 'hall/lm_ext.webp', { nomip: true })]);
    this.L = JSON.parse(await (await ASSETS.get('./assets/hall/layout.json')).text());
    load('壁と天井を組み立てています');
    const G = new GLTFLoader(), parse = async (f) => { const b = await ASSETS.buf(f); return new Promise((ok, ng) => G.parse(b, '', ok, ng)); };
    const [hall, models] = await Promise.all([parse('assets/hall/hall.glb'), parse('assets/hall/models.glb')]);
    this.mats = {}; this.statics = new THREE.Group(); const take = []; hall.scene.updateMatrixWorld(true); hall.scene.traverse(o => { if (o.isMesh) take.push(o); });
    for (const o of take) { let g = o.name, p = o.parent; while (p && p.parent && p !== hall.scene) { g = p.name || g; p = p.parent; } const zone = /^ext/.test(g) ? 'ext' : /^hall/.test(g) ? 'hall' : 'lit'; const m = this.staticMat(o.material.name, o.material.name === 'leather' ? 'lit' : zone); if (!m) continue; const me = new THREE.Mesh(o.geometry, m); me.matrixAutoUpdate = false; me.userData.zone = zone; me.userData.mat = o.material.name; if (o.material.name === 'glass') { me.renderOrder = 5; this.glassMesh = me; } this.statics.add(me); }
    this.skirt = new THREE.Mesh(new THREE.BoxGeometry(16, 3, 14.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(.20, .13, .08), side: THREE.BackSide })); this.skirt.position.set(.4, -1.502, .2); this.skirt.visible = false; this.scene.add(this.skirt);
    this.scene.add(this.statics); this.sky(); this.boards(); this.door();
    load('台を設置しています'); this.machines(models); this.initPost();
    load('お客さんを呼んでいます'); await this.loadPeople();
    this.bakeEnv(); this.ready = true;
  },
  /* ---------- 材質 ---------- */
  solid(n) { const m = MATS[n]; return { color: m[1] ? '#ffffff' : m[0], map: m[1] ? this.tex[m[0]] : null, rep: m[1] ? 1 / m[1] : 1, rough: m[2], metal: m[3], em: m[4] || 0 }; },
  staticMat(n, zone) {
    const key = n + '|' + zone; if (this.mats[key]) return this.mats[key]; let m;
    if (GLOW[n]) { m = new THREE.MeshBasicMaterial({ color: hx(GLOW[n][0]).multiplyScalar(GLOW[n][1]) });
      /* 向かいの店の中：棚・柱・商品のシルエット */
      if (/^em_shop/.test(n)) { m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; float hh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }').replace('#include <opaque_fragment>', `{ vec2 q = vWp.xy; float fx = fract(q.x / .92); float fr = step(.05, fx); float sy = floor(q.y / .38), fy = fract(q.y / .38); vec2 id = vec2(floor(q.x / .13), sy); float it = step(fy, .25 + .5 * hh(id)) * step(.12, fract(q.x / .13)) * step(.3, hh(id + 3.)); vec3 ic = .25 + .75 * vec3(hh(id + 1.), hh(id + 2.), hh(id + 5.)); vec3 c = mix(vec3(1.), ic, it * .85); c *= mix(.35, 1., step(.09, fy)); c *= .55 + .45 * smoothstep(.2, 1.9, q.y); outgoingLight *= c * mix(.06, 1., fr); }\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'shop'; } }
    else if (n === 'neon') m = new THREE.MeshBasicMaterial({ map: this.tex.poster, color: hx('#ff7a45').multiplyScalar(5.5), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    else if (n === 'neon_w') m = new THREE.MeshBasicMaterial({ map: this.tex.poster, color: hx('#fff0dc').multiplyScalar(3.4), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    else if (n === 'art_em') m = new THREE.MeshBasicMaterial({ map: this.tex.poster, color: new THREE.Color(1.15, 1.12, 1.08) });
    else if (n === 'city') { m = new THREE.MeshBasicMaterial({ map: this.tex.poster }); m.onBeforeCompile = (s) => { s.uniforms.uDay = uni.day; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDay;').replace('#include <opaque_fragment>', 'outgoingLight *= mix(1.5, .55, uDay); outgoingLight = mix(outgoingLight, vec3(.32,.42,.55), uDay*.8);\n#include <opaque_fragment>'); }; }
    else if (n === 'glass') { m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: .03, metalness: 0, transparent: true, opacity: .12, side: THREE.DoubleSide, envMapIntensity: 1.2, depthWrite: false }); }
    else {
      const q = n === 'art' ? { color: '#ffffff', map: this.tex.poster, rep: 1, rough: .35, metal: 0 } : this.solid(n);
      m = new THREE.MeshStandardMaterial({ color: q.color, map: q.map, roughness: q.rough, metalness: q.metal, lightMap: this.tex['lm_' + zone] || null, lightMapIntensity: LM_SCALE, envMapIntensity: zone === 'lit' ? .5 : 1, side: n === 'leaf' ? THREE.DoubleSide : THREE.FrontSide }); if (m.lightMap) m.lightMap.channel = 1;
      const refl = zone === 'hall' && (n === 'floor' || n === 'floor_black'), ext = zone === 'ext', rep = q.rep;
      m.customProgramCacheKey = () => `st${refl}${ext}${rep}${zone === 'lit'}`;
      m.onBeforeCompile = (s) => {
        if (rep !== 1) s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = uv * ${rep.toFixed(5)};\n#endif`);
        /* 明るさは焼き込みから、映り込みは環境から（暗い所では映り込みも弱める） */
        if (zone !== 'lit') s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace(/iblIrradiance \+= getIBLIrradiance\([^;]*;/, ''));
        s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n#ifdef USE_LIGHTMAP\n float lmL = dot(lightMapIrradiance, vec3(.3,.55,.15)); reflectedLight.indirectSpecular *= clamp(lmL * .55 + .05, 0., 1.);\n#endif`);
        if (refl || ext) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position,1.)).xyz;'); }
        if (refl) {
          s.uniforms.tRef = uni.refTex; s.uniforms.mRef = uni.refMat; s.uniforms.uRef = uni.refOn;
          s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform sampler2D tRef; uniform mat4 mRef; uniform float uRef;')
            .replace('#include <opaque_fragment>', `{ vec4 rp = mRef * vec4(vWp, 1.); vec2 ru = rp.xy / rp.w; float ct = clamp(dot(normalize(vViewPosition), normal), 0., 1.); float fr = .10 + .78 * pow(1. - ct, 3.6);
              vec3 rc = vec3(0.); float ds = length(vViewPosition); float ld = 1.2 + clamp(2.2 - ds * .12, 0., 1.6); vec2 o = vec2(.0035, .0075); rc += textureLod(tRef, ru, ld).rgb * .34; rc += textureLod(tRef, ru + vec2(o.x, o.y), ld).rgb * .165; rc += textureLod(tRef, ru + vec2(-o.x, o.y), ld).rgb * .165; rc += textureLod(tRef, ru + vec2(o.x, -o.y), ld).rgb * .165; rc += textureLod(tRef, ru - vec2(o.x, o.y), ld).rgb * .165;
              outgoingLight = outgoingLight * (1. - fr * uRef) + min(rc, vec3(6.)) * fr * uRef; }\n#include <opaque_fragment>`);
        }
        if (ext) { s.uniforms.uDay = uni.day; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uDay;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n { vec3 wn = inverseTransformDirection(normal, viewMatrix); float up = wn.y * .5 + .5; float ao = clamp((vWp.z - 7.6) * .35 + .45, .45, 1.); reflectedLight.indirectDiffuse += diffuseColor.rgb * uDay * ao * (mix(vec3(.55,.52,.5), vec3(1.0,1.12,1.3), up) * 1.75 + max(dot(wn, normalize(vec3(-.4,.7,.6))), 0.) * vec3(1.35,1.2,1.0) * step(9.3, vWp.z + wn.z * 2.) ); }`); }
      };
    }
    m.name = n; return this.mats[key] = m;
  },
  /* 動く物・台：色や光り方を頂点に入れて、1回で描けるようにまとめる */
  mergeSolid(list) {
    let nv = 0, ni = 0; for (const o of list) { nv += o.geometry.attributes.position.count; ni += o.geometry.index.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), A = new Float32Array(nv * 3), I = new Uint32Array(ni); let a = 0, b = 0;
    for (const o of list) { const g = o.geometry, q = this.solid(o.material.name), c = hx(q.color), n = g.attributes.position.count; P.set(g.attributes.position.array, a * 3); N.set(g.attributes.normal.array, a * 3); for (let i = 0; i < n; i++) { C[(a + i) * 3] = c.r; C[(a + i) * 3 + 1] = c.g; C[(a + i) * 3 + 2] = c.b; A[(a + i) * 3] = q.rough; A[(a + i) * 3 + 1] = q.metal; A[(a + i) * 3 + 2] = q.em; } for (let i = 0; i < g.index.count; i++) I[b + i] = g.index.array[i] + a; a += n; b += g.index.count; }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); G.setAttribute('aM', new THREE.BufferAttribute(A, 3)); G.setIndex(new THREE.BufferAttribute(I, 1)); return G;
  },
  /* まとめた物の材質。dim: まわりの明るさの届き方 */
  solidMat(dim, grad) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true }); m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aM; varying vec3 vM; varying float vLy;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM; vLy = position.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vM; varying float vLy;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vM.z;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n float dimv = ${dim.toFixed(2)}${grad ? ' * mix(.38, 1., smoothstep(0., .8, vLy))' : ''}; reflectedLight.indirectDiffuse *= dimv; reflectedLight.indirectSpecular *= dimv;`).replace('#include <opaque_fragment>', 'outgoingLight = clamp(outgoingLight, vec3(0.), vec3(1.2) + totalEmissiveRadiance);\n#include <opaque_fragment>');
    }; m.customProgramCacheKey = () => 'sol' + dim + grad; return m;
  },
  /* ---------- 台・椅子・データランプ ---------- */
  machines(gl) {
    const ms = HALL.ms, slots = ms.filter(m => TYPES[m.type].slot), pach = ms.filter(m => !TYPES[m.type].slot), M4 = new THREE.Matrix4(), add = (g, mat, n) => { const o = new THREE.InstancedMesh(g, mat, n); o.frustumCulled = false; this.scene.add(o); return o; };
    const part = {}; gl.scene.updateMatrixWorld(true); gl.scene.traverse(o => { if (!o.isMesh) return; let p = o; while (p.parent && p.parent !== gl.scene) p = p.parent; const k = (p.name || o.name).replace(/[_.]?\d+$/, ''); (part[k] = part[k] || []).push(o); });
    const place = (o, list, f) => { list.forEach((m, i) => { f(m, M4); o.setMatrixAt(i, M4); }); o.instanceMatrix.needsUpdate = true; };
    const E = new THREE.Euler(), Q = new THREE.Quaternion(), V1 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
    const at = (x, y, z, d) => M4.compose(V1.set(x, y, z), Q.setFromEuler(E.set(0, Math.PI / 2 * d, 0)), ONE), body = (m) => at(m.x, .64, m.z, m.d);
    const has = (k, n) => part[k].filter(o => o.material.name.replace(/_(aime|gogo|funky2|god|ryu4|ryu1)$/, '') === n), named = (o) => { o.material.name = o.material.name.replace(/_(aime|gogo|funky2|god|ryu4|ryu1)$/, ''); return o; };
    for (const k in part) part[k].forEach(named); const skip = new Set(['panel', 'led', 'frame', 'gloss', 'dl_face', 'dl_led']);
    const glow = (k) => { const m = new THREE.MeshBasicMaterial(); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight *= ${k.toFixed(1)};\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'gl' + k; return m; };
    const geo = (k, n) => this.mergeGeo(has(k, n).map(o => o.geometry));
    const pan = (t) => { const m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: .12, emissive: 0xffffff, emissiveMap: this.tex[t], emissiveIntensity: 1.05, envMapIntensity: .55 }); return m; };
    /* スロット */
    place(add(this.mergeSolid(part.slot.filter(o => !skip.has(o.material.name))), this.solidMat(.62), slots.length), slots, body);
    const fr = add(geo('slot', 'frame'), new THREE.MeshStandardMaterial({ roughness: .2, metalness: .3, envMapIntensity: .7 }), slots.length); place(fr, slots, body);
    this.sLed = add(geo('slot', 'led'), glow(3.2), slots.length); place(this.sLed, slots, body); const c = new THREE.Color(); slots.forEach((m, i) => { m.si = i; fr.setColorAt(i, c.set(TYPES[m.type].frame)); this.sLed.setColorAt(i, c.set(TYPES[m.type].led)); });
    for (const t of ['aime', 'gogo', 'funky2', 'god']) { const l = slots.filter(m => m.type === t); place(add(geo('slot', 'panel'), pan('slot_' + t), l.length), l, body); }
    /* リール */
    const rg = new THREE.PlaneGeometry(.258, .136), n = slots.length, pos = this.reelPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), spin = this.reelSpin = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), kind = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); rg.setAttribute('iP', pos); rg.setAttribute('iS', spin); rg.setAttribute('iK', kind);
    slots.forEach((m, i) => { kind.setX(i, m.type === 'funky2' ? 1 : 0); pos.setXYZ(i, Math.floor(rnd() * 21), Math.floor(rnd() * 21), Math.floor(rnd() * 21)); });
    const rm = new THREE.ShaderMaterial({ uniforms: { a: { value: this.tex.reel_a }, f: { value: this.tex.reel_f } }, vertexShader: `attribute vec3 iP, iS; attribute float iK; varying vec2 u; varying vec3 vP, vS; varying float vK; void main(){ u = uv; vP = iP; vS = iS; vK = iK; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D a, f; varying vec2 u; varying vec3 vP, vS; varying float vK; vec2 gx, gy; /* 列の境目で画像の細かさが飛ばないよう、なめらかな傾きを渡す */ vec3 T(vec2 q){ return vK > .5 ? textureGrad(f, q, gx, gy).rgb : textureGrad(a, q, gx, gy).rgb; }
        void main(){ float c = floor(u.x * 3.), x = fract(u.x * 3.); float w = fwidth(u.x) * 3.; float e = smoothstep(-w * .5, .035 + w * .5, x) * smoothstep(-w * .5, .035 + w * .5, 1. - x); float p = c < .5 ? vP.x : c < 1.5 ? vP.y : vP.z, s = c < .5 ? vS.x : c < 1.5 ? vS.y : vS.z; float y = (1. - u.y) * 2. - 1.; float an = asin(clamp(y * .93, -1., 1.)) / 1.194; float k = p + an * 1.72 + .5; { vec2 h = vec2(u.x, an * 1.72 / 21.); gx = dFdx(h); gy = dFdy(h); } vec2 q = vec2((c + clamp(x * 1.06 - .03, .012, .988)) / 3., k / 21.);
        vec3 col = T(q); if (s > .5) { vec3 b = vec3(0.); for (int i = -4; i <= 4; i++) b += T(q + vec2(0., float(i) * .016)); col = b / 9.; } float sh = 1. - .62 * y * y * y * y - .12 * y * y; gl_FragColor = vec4(pow(col, vec3(1.02)) * sh * e * 1.05, 1.); }` });
    const ro = this.reels = add(rg, rm, n), MR = new THREE.Matrix4().makeRotationX(-.081), MT = new THREE.Matrix4(); slots.forEach((m, i) => { body(m); MT.makeTranslation(0, .503, .0392).multiply(MR); ro.setMatrixAt(i, M4.clone().multiply(MT)); });
    /* GOGO!CHANCE ランプ */
    const lg = new THREE.PlaneGeometry(.086, .086); this.lampA = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); lg.setAttribute('iL', this.lampA); slots.forEach((m, i) => this.lampA.setXY(i, TYPES[m.type].k, 0));
    const lm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: this.tex.gogo } }, vertexShader: `attribute vec2 iL; varying vec2 u; varying vec2 l; void main(){ u = uv; l = iL; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }`, fragmentShader: `uniform sampler2D t; varying vec2 u, l; void main(){ vec4 a = texture2D(t, vec2((l.x + u.x) * .25, (1. - u.y) * .5)), b = texture2D(t, vec2((l.x + u.x) * .25, .5 + (1. - u.y) * .5)); vec4 c = mix(vec4(a.rgb * .8, a.a), vec4(b.rgb * 3.4, b.a), l.y); if (c.a < .02) discard; gl_FragColor = c; }` });
    const lo = add(lg, lm, n); lo.renderOrder = 3; slots.forEach((m, i) => { body(m); MT.makeTranslation(-.170, .392, .0485).multiply(MR); lo.setMatrixAt(i, M4.clone().multiply(MT)); });
    /* 龍哮 */
    place(add(this.mergeSolid(part.pachi.filter(o => !skip.has(o.material.name))), this.solidMat(.62), pach.length), pach, body); place(add(geo('pachi', 'panel'), pan('pachi'), pach.length), pach, body); this.pLed = add(geo('pachi', 'led'), glow(3.4), pach.length); place(this.pLed, pach, body); pach.forEach((m, i) => { m.pi = i; this.pLed.setColorAt(i, c.set(0x2a50ff)); });
    { const w = 590 / 1100 * .56 * .8 / .794 * .794 / .8, h = 380 / 1100 * .56, g = new THREE.PlaneGeometry(w, h); this.lcdF = new THREE.InstancedBufferAttribute(new Float32Array(pach.length), 1); g.setAttribute('iF', this.lcdF); const m = new THREE.ShaderMaterial({ uniforms: { t: { value: this.tex.lcd } }, vertexShader: `attribute float iF; varying vec2 u; void main(){ vec2 c = vec2(mod(iF, 4.), floor(iF / 4.)); vec2 q = vec2(uv.x, 1. - uv.y) * .996 + .002; u = (c + q) / 4.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }`, fragmentShader: `uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor = vec4(texture2D(t, u).rgb * 1.15, 1.); }` }); const o = this.lcd = add(g, m, pach.length); const px = (595 - 550) / 1100 * .56, Y = 277 - 460 / 1100 * 560; const y = (Y + 517) / 1000 * (.8 / .794); pach.forEach((q, i) => { body(q); MT.makeTranslation(px, y, .0075); o.setMatrixAt(i, M4.clone().multiply(MT)); }); }
    { const o = add(geo('pachi', 'gloss'), new THREE.MeshStandardMaterial({ color: 0, roughness: .04, transparent: true, opacity: .10, envMapIntensity: 1.1, depthWrite: false }), pach.length); o.renderOrder = 4; place(o, pach, body); }
    /* 椅子（すこし向きをばらす） */
    { const r = seeded(4), o = add(this.mergeSolid(part.chair), this.solidMat(1.0, true), ms.length); ms.forEach((m, i) => { m.ca = (r() - .5) * .35; m.cx = m.x + m.d * .62; o.setMatrixAt(i, M4.compose(V1.set(m.cx, 0, m.z), Q.setFromEuler(E.set(0, Math.PI / 2 * m.d + m.ca, 0)), ONE)); }); this.chairs = o; }
    /* データランプ */
    place(add(this.mergeSolid(part.datalamp.filter(o => !skip.has(o.material.name))), this.solidMat(.7), ms.length), ms, (m) => at(m.x, 1.745, m.z, m.d));
    this.dLed = add(geo('datalamp', 'dl_led'), glow(3), ms.length); place(this.dLed, ms, (m) => at(m.x, 1.745, m.z, m.d)); ms.forEach((m, i) => this.dLed.setColorAt(i, c.set(0xff6a30)));
    { const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const t = this.dlTex = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = this.aniso; this.dlCv = cv; const g = new THREE.PlaneGeometry(.45, .176), id = new THREE.InstancedBufferAttribute(new Float32Array(ms.length), 1); g.setAttribute('iI', id); ms.forEach((m, i) => id.setX(i, i)); const mt = new THREE.ShaderMaterial({ uniforms: { t: { value: t } }, vertexShader: `attribute float iI; varying vec2 u; void main(){ vec2 c = vec2(mod(iI, 8.), floor(iI / 8.)); vec2 q = vec2(uv.x, 1. - uv.y) * vec2(.99, .98) + vec2(.005, .01); u = vec2((c.x + q.x) / 8., (c.y + q.y) * 100. / 1024.); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }`, fragmentShader: `uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor = vec4(texture2D(t, u).rgb * 1.5, 1.); }` }); const o = add(g, mt, ms.length); ms.forEach((m, i) => { at(m.x, 1.745, m.z, m.d); MT.makeTranslation(0, 0, .0772); o.setMatrixAt(i, M4.clone().multiply(MT)); }); ms.forEach(m => this.drawLamp(m)); t.needsUpdate = true; }
    this.slots = slots; this.pach = pach; this.props(add, M4);
  },
  /* 生活感の小物：台間のPOP・機種名の帯・飲み物・ドル箱と、足元の影 */
  props(add, M4) {
    const ms = HALL.ms, E = new THREE.Euler(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), O = new THREE.Vector3(1, 1, 1), at = (m, lx, y, lz) => M4.compose(V.set(m.x + lz * m.d, y, m.z - lx * m.d), Q.setFromEuler(E.set(0, Math.PI / 2 * m.d, 0)), O);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 640; const g = cv.getContext('2d'), F = '"Dela Gothic One", sans-serif', POP = [['光れば当り', '#e0261a', '#fff'], ['メダル再プレイ', '#fff2d8', '#b01a10'], ['新台入替', '#ffc21a', '#4a1000'], ['大切に使おう', '#1b6a4a', '#fff'], ['7のつく日', '#7a1aa0', '#ffe23a'], ['1/319', '#1238b0', '#8ff0ff'], ['禁煙です', '#f4f4f4', '#1a5aa0'], ['おすすめ', '#ff6a1a', '#fff']];
    POP.forEach(([t, b, c], i) => { const x = i * 128; g.fillStyle = b; g.fillRect(x, 0, 128, 256); g.strokeStyle = c; g.lineWidth = 6; g.strokeRect(x + 7, 7, 114, 242); g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; if (t === '1/319') { g.font = `34px ${F}`; g.fillText('大当り', x + 64, 72); g.fillText('1/319', x + 64, 132); g.font = `24px ${F}`; g.fillText('RUSH', x + 64, 190); } else { const n = t.length, f = Math.min(46, 214 / n); g.font = `${f}px ${F}`; [...t].forEach((k, j) => g.fillText(k, x + 64, 128 + (j - (n - 1) / 2) * f * 1.02)); } });
    const ST = { aime: ['ネオアイムジャグラーEX', '#c8141a', '#fff'], gogo: ['ゴーゴージャグラー3', '#e0508a', '#fff'], funky2: ['ファンキージャグラー2', '#1c2f86', '#ffd23a'], god: ['ゴッドジャグラーEX', '#1a1206', '#ffcf5a'], ryu4: ['e 龍哮 4円パチンコ', '#0a1c5a', '#8fd0ff'], ryu1: ['e 龍哮 1円パチンコ', '#0a4a3a', '#a0ffd8'] }, SK = Object.keys(ST);
    SK.forEach((k, i) => { const [t, b, c] = ST[k], y = 256 + i * 64; g.fillStyle = b; g.fillRect(0, y, 1024, 64); g.fillStyle = c; g.fillRect(0, y, 1024, 3); g.fillRect(0, y + 61, 1024, 3); let f = 42; do { f -= 1; g.font = `${f}px ${F}`; } while (g.measureText(t).width > 470); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 256, y + 34); });
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = this.aniso; const mk = (w, h, n) => { const q = new THREE.PlaneGeometry(w, h); q.setAttribute('iU', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); return q; };
    const mt = (k) => { const m = new THREE.MeshBasicMaterial({ map: tx, color: new THREE.Color(k, k, k) }); m.onBeforeCompile = (q) => { q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iU;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = iU.xy + uv * iU.zw;'); }; m.customProgramCacheKey = () => 'pop'; return m; };
    const gap = ms.filter(m => ms.some(o => o !== m && o.x === m.x && Math.abs(o.z - (m.z - .66 * m.d)) < .02)), pg = mk(.115, .23, gap.length), po = add(pg, mt(.52), gap.length);
    gap.forEach((m, i) => { const sl = TYPES[m.type].slot, k = sl ? [0, 1, 2, 3, 7, 4, 6][(m.id * 5 + (m.id >> 1)) % 7] : [5, 6, 3, 5, 4][(m.id * 3) % 5]; pg.attributes.iU.setXYZW(i, k / 8, .6, 1 / 8, .4); po.setMatrixAt(i, at(m, .33, 1.735, -.034)); });
    const sg = mk(.56, .07, ms.length), so = add(sg, mt(.50), ms.length); ms.forEach((m, i) => { sg.attributes.iU.setXYZW(i, 0, 1 - (256 + (SK.indexOf(m.type) + 1) * 64) / 640, .5, .1); so.setMatrixAt(i, at(m, 0, 1.518, .0135)); });
    /* 飲み物とドル箱（頂点の色で描く） */
    const col = (q, a, b) => { const n = q.attributes.position.count, C = new Float32Array(n * 3), p = q.attributes.position, c1 = hx(a), c2 = hx(b || a); for (let i = 0; i < n; i++) { const c = b && p.getY(i) > .5 * q.userData.h ? c2 : c1; C.set([c.r, c.g, c.b], i * 3); } q.setAttribute('color', new THREE.BufferAttribute(C, 3)); return q; };
    const join = (l) => { let nv = 0, ni = 0; l.forEach(q => { nv += q.attributes.position.count; ni += q.index.count; }); const o = new THREE.BufferGeometry(), I = new Uint16Array(ni); for (const k of ['position', 'normal', 'color']) { const A = new Float32Array(nv * 3); let a = 0; l.forEach(q => { A.set(q.attributes[k].array, a); a += q.attributes[k].array.length; }); o.setAttribute(k, new THREE.BufferAttribute(A, 3)); } let a = 0, b = 0; l.forEach(q => { for (let i = 0; i < q.index.count; i++) I[b + i] = q.index.array[i] + a; a += q.attributes.position.count; b += q.index.count; }); o.setIndex(new THREE.BufferAttribute(I, 1)); return o; };
    const pf = [[0, 0], [.029, 0], [.031, .006], [.031, .105], [.026, .116], [.026, .119], [0, .1175]].map(a => new THREE.Vector2(...a)), can = new THREE.LatheGeometry(pf, 18); can.userData.h = .22; col(can, '#f4f4f4', '#c8ccd2'); const vm = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
    this.cans = add(can, vm({ roughness: .3, metalness: .35 }), ms.length); this.cans.count = 0;
    const bx = (w, h, d, x, y, z, c) => col(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), W = .30, H = .095, D = .18, heap = new THREE.SphereGeometry(1, 18, 8, 0, 6.2832, 0, 1.5708).scale(W * .47, .045, D * .44).translate(0, H - .012, 0); { const n = heap.attributes.position, r = seeded(3); for (let i = 0; i < n.count; i++) n.setY(i, n.getY(i) + (r() - .5) * .012); heap.computeVertexNormals(); } col(heap, '#d8d4c8');
    const tray = join([bx(W, .006, D, 0, .003, 0, '#2a3f8a'), bx(W, H, .006, 0, H / 2, D / 2, '#2a3f8a'), bx(W, H, .006, 0, H / 2, -D / 2, '#2a3f8a'), bx(.006, H, D, W / 2, H / 2, 0, '#2a3f8a'), bx(.006, H, D, -W / 2, H / 2, 0, '#2a3f8a'), bx(W * .5, .028, .003, 0, H * .52, D / 2 + .004, '#e8e2d0'), heap]);
    this.trays = add(tray, vm({ roughness: .42, metalness: .25 }), 60); this.trays.count = 0; this.propAt = at;
    /* 足元の影 */
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }', fragmentShader: 'varying vec2 u; void main(){ float d = length(u); float a = smoothstep(1., .05, d); gl_FragColor = vec4(.03, .012, .006, a * .55 + a * a * a * a * .33); }' }); const fg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shC = add(fg, sm, ms.length); this.shC.renderOrder = 1; ms.forEach((m, i) => this.shC.setMatrixAt(i, M4.compose(V.set(m.cx, .004, m.z), Q.identity(), new THREE.Vector3(.82, 1, .72)))); this.shW = add(fg, sm, 3); this.shW.renderOrder = 1;
  },
  setProps() {
    const c = this._c || (this._c = new THREE.Color()), CC = ['#c81e1e', '#1e4fa0', '#2c7a3c', '#e8e4da', '#241c18', '#d89a20', '#4a2a18']; let n = 0, k = 0; const M = new THREE.Matrix4(); HALL.ms.forEach((m) => { const o = m.occ; if (!o) return; if (o.v % 5 < 3) { this.cans.setMatrixAt(n, this.propAt(m, TYPES[m.type].slot ? -.285 : -.27, .628, .13 + (o.v % 4) * .008)); this.cans.setColorAt(n++, c.set(CC[o.v % 7])); } if (TYPES[m.type].slot && m.diff - o.from > 250) { const q = Math.min(3, 1 + Math.floor((m.diff - o.from) / 900)); for (let j = 0; j < q && k < 60; j++) this.trays.setMatrixAt(k++, this.propAt(m, (o.v % 9 - 4) * .008, 1.991 + j * .097, -.09)); } }); void M;
    this.cans.count = n; this.trays.count = k; this.cans.instanceMatrix.needsUpdate = this.trays.instanceMatrix.needsUpdate = true; if (this.cans.instanceColor) this.cans.instanceColor.needsUpdate = true;
  },
  mergeGeo(gs) { if (gs.length === 1) return gs[0]; let nv = 0, ni = 0; gs.forEach(g => { nv += g.attributes.position.count; ni += g.index.count; }); const o = new THREE.BufferGeometry(), I = new Uint32Array(ni); for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const A = new Float32Array(nv * s); let a = 0; for (const g of gs) { A.set(g.attributes[k].array, a); a += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(A, s)); } let a = 0, b = 0; for (const g of gs) { for (let i = 0; i < g.index.count; i++) I[b + i] = g.index.array[i] + a; a += g.attributes.position.count; b += g.index.count; } o.setIndex(new THREE.BufferAttribute(I, 1)); return o; },
  /* データランプの表示（1台ぶんの枠に描く） */
  drawLamp(m) {
    const g = this.dlCv.getContext('2d'), x = (m.i % 8) * 256, y = Math.floor(m.i / 8) * 100, slot = TYPES[m.type].slot, hot = !!m.bonus; g.save(); g.beginPath(); g.rect(x, y, 256, 100); g.clip(); g.translate(x, y);
    const b = g.createLinearGradient(0, 0, 0, 100); if (hot) { b.addColorStop(0, '#7a1408'); b.addColorStop(1, '#2a0402'); } else { b.addColorStop(0, '#0b1730'); b.addColorStop(1, '#050a18'); } g.fillStyle = b; g.fillRect(0, 0, 256, 100);
    g.fillStyle = hot ? '#ffd24a' : '#ff7a45'; g.fillRect(0, 0, 58, 24); g.fillStyle = '#140804'; g.font = 'bold 19px Oswald, sans-serif'; g.textAlign = 'center'; g.fillText(m.id, 29, 19); g.fillStyle = '#cfe0ff'; g.font = 'bold 14px sans-serif'; g.textAlign = 'left'; g.fillText(hot ? '大当り中！' : TYPES[m.type].short, 66, 18);
    const N = (l, v, X, c, w) => { g.fillStyle = '#93a4c4'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText(l, X, 40); g.fillStyle = c; g.font = `bold ${w || 34}px DSEG, monospace`; g.fillText(v, X, 82); };
    if (slot) { N('BIG', m.bb, 36, '#ff5a4a', 30); N('REG', m.rb, 100, '#ffc93a', 30); N('スタート', m.since, 192, '#5aff8a'); } else { N('大当り', m.bb, 48, '#ff5a4a'); N('スタート', m.since, 172, '#5aff8a'); }
    g.fillStyle = '#7f90b0'; g.font = 'bold 11px sans-serif'; g.textAlign = 'right'; g.fillText('総 ' + m.g, 250, 97); g.restore(); m.dirty = false;
  },
  lampT: 0, lampI: 0,
  updateLamps(dt) { this.lampT -= dt; if (this.lampT > 0) return; let n = 0; for (let k = 0; k < HALL.ms.length && n < 10; k++) { const m = HALL.ms[(this.lampI + k) % HALL.ms.length]; if (m.dirty) { this.drawLamp(m); n++; } } this.lampI = (this.lampI + 10) % HALL.ms.length; if (n) this.dlTex.needsUpdate = true; this.lampT = .7; },

  /* ---------- 看板・のぼり・ドア・空 ---------- */
  boards() {
    const cv = document.createElement('canvas'); cv.width = 680; cv.height = 1020; this.bdCv = cv; const t = this.bdTex = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso; const m = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(.82, .8, .76) });
    for (const [x, y, z, ry, w, h] of this.L.boards) for (const s of [0, 1]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.y = ry + s * Math.PI; o.translateZ(.0195); this.scene.add(o); }
    /* のぼり */
    const fc = document.createElement('canvas'); fc.width = 192; fc.height = 700; const g = fc.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 700); gr.addColorStop(0, '#ff7a3c'); gr.addColorStop(1, '#c0321a'); g.fillStyle = gr; g.fillRect(0, 0, 192, 700); g.fillStyle = '#fff'; g.font = '104px "Dela Gothic One", sans-serif'; g.textAlign = 'center'; [...'クロド'].length; ['ク', 'ロ', '｜', 'ド'].forEach((c, i) => g.fillText(c, 96, 130 + i * 118)); g.font = '40px "Dela Gothic One", sans-serif'; g.fillText('好評', 96, 600); g.fillText('営業中', 96, 652); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(8, 8, 176, 684);
    const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; const fm = new THREE.MeshBasicMaterial({ map: ft, side: THREE.DoubleSide }); fm.onBeforeCompile = (s) => { s.uniforms.uT = uni.time; s.uniforms.uDay = uni.day; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; varying float vSh;').replace('#include <begin_vertex>', `vec3 transformed = position; float k = position.x + .25; float ph = position.y * 3.2 + uT * 2.6 + modelMatrix[3].x * 3.; transformed.z += sin(ph + k * 5.) * .07 * k * 2.; vSh = cos(ph + k * 5.) * k;`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSh; uniform float uDay;').replace('#include <opaque_fragment>', 'outgoingLight *= (mix(.42, 1.25, uDay)) * (1. + vSh * .5);\n#include <opaque_fragment>'); };
    for (const [x, y, z] of this.L.flags) { const o = new THREE.Mesh(new THREE.PlaneGeometry(.5, 1.75, 8, 20), fm); o.position.set(x + .255, y - .885, z); this.scene.add(o); }
  },
  drawBoard() {
    const g = this.bdCv.getContext('2d'), W = 680, H = 1020, ev = dayInfo(S.day), nx = dayInfo(S.day + 1); g.fillStyle = '#14100e'; g.fillRect(0, 0, W, H); g.textAlign = 'center';
    const c = ev.lv === 2 ? ['#ffb020', '#d01a10'] : ev.lv ? ['#5ac0ff', '#1a3aa0'] : ['#8a6a50', '#3a2a22'], gr = g.createLinearGradient(0, 0, 0, 560); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]); g.fillStyle = gr; g.fillRect(24, 24, W - 48, 560); g.fillStyle = '#fff'; g.font = '40px "Dela Gothic One", sans-serif'; g.fillText(dateStr(S.day), W / 2, 96); let fs = 100; const T = ev.name; do { fs -= 4; g.font = `${fs}px "Dela Gothic One", sans-serif`; } while (g.measureText(T).width > 580); g.lineWidth = 14; g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineJoin = 'round'; g.strokeText(T, W / 2, 270); g.fillText(T, W / 2, 270); g.font = 'bold 36px "Noto Sans JP", sans-serif'; ev.text.split('\n').forEach((l, i) => g.fillText(l, W / 2, 380 + i * 56));
    g.fillStyle = '#ffce8a'; g.font = '40px "Dela Gothic One", sans-serif'; g.fillText('明日の予告', W / 2, 670); g.fillStyle = '#fff'; g.font = `${nx.lv ? 58 : 44}px "Dela Gothic One", sans-serif`; g.fillText(nx.lv ? nx.name : '通常営業', W / 2, 760); g.font = 'bold 30px sans-serif'; g.fillStyle = '#d8c8b8'; g.fillText(dateStr(S.day + 1), W / 2, 815); g.fillText('10:00 開店 ／ 22:45 閉店', W / 2, 930); this.bdTex.needsUpdate = true;
  },
  door() { const D = this.L.door, w = (D.x1 - D.x0) / 2, g = new THREE.Group(), fm = new THREE.MeshStandardMaterial({ color: 0x1c1a1a, roughness: .4, metalness: .6 }), gm = this.staticMat('glass', 'lit'); this.dr = []; for (const s of [-1, 1]) { const p = new THREE.Group(); const gl = new THREE.Mesh(new THREE.PlaneGeometry(w - .08, D.h - .1), gm); gl.position.y = D.h / 2; gl.renderOrder = 5; p.add(gl); for (const [x, y, a, b] of [[0, D.h - .03, w, .06], [0, .04, w, .08], [-w / 2 + .025, D.h / 2, .05, D.h], [w / 2 - .025, D.h / 2, .05, D.h]]) { const q = new THREE.Mesh(new THREE.BoxGeometry(a, b, .04), fm); q.position.set(x, y, 0); p.add(q); } p.position.set((D.x0 + D.x1) / 2 + s * w / 2, 0, D.z + s * .025); p.userData.x = p.position.x; p.userData.s = s; g.add(p); this.dr.push(p); } this.scene.add(g); this.doorW = w; this.doorK = 0; },
  sky() { const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { d: uni.day }, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: `varying vec3 v; uniform float d; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); } void main(){ vec3 n = normalize(v); float y = clamp(n.y, 0., 1.); vec3 day = mix(vec3(.75,.88,1.), vec3(.16,.38,.78), pow(y, .55)); vec3 eve = mix(vec3(1.1,.42,.16), vec3(.13,.13,.34), pow(y, .5)); vec3 ngt = mix(vec3(.10,.085,.13), vec3(.012,.018,.05), pow(y, .45)); vec3 c = d > .5 ? mix(eve, day, (d - .5) * 2.) : mix(ngt, eve, d * 2.); gl_FragColor = vec4(c, 1.); }` }); const o = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 12), m); o.frustumCulled = false; this.scene.add(o); this.skyM = o; },
  dayLight() { const t = S.min; return t < 990 ? 1 : t < 1080 ? lerp(1, .5, (t - 990) / 90) : t < 1140 ? lerp(.5, .06, (t - 1080) / 60) : 0; },

  /* ---------- 環境の映り込み ---------- */
  bakeEnv() { const R = this.R, rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(.1, 60, rt), on = uni.refOn.value; uni.refOn.value = 0; cc.position.set(-1.9, 1.45, 1.6); this.scene.environment = null; cc.update(R, this.scene); const p = new THREE.PMREMGenerator(R); this.env = p.fromCubemap(rt.texture).texture; this.scene.environment = this.env; this.scene.environmentIntensity = 1.0; rt.dispose(); p.dispose(); uni.refOn.value = on; },

  /* ---------- お客さん・店員 ---------- */
  async loadPeople() {
    const b = await ASSETS.buf('assets/people/people.bin'), n = new DataView(b).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)).trim()), O = 4 + n, K = 2.2 / 32767, P = this.people; P.geo = {}; P.fr = {};
    for (const k in H) { const h = H[k], g = new THREE.BufferGeometry(), q = new Int16Array(b, O + h.pos, h.n * 4), p = new Float32Array(h.n * 3), nr = new Int8Array(b, O + h.nor, h.n * 4), nn = new Float32Array(h.n * 3), pid = new Float32Array(h.n), pd = new Uint8Array(b, O + h.pid, h.n); for (let i = 0; i < h.n; i++) { for (let j = 0; j < 3; j++) { p[i * 3 + j] = q[i * 4 + j] * K; nn[i * 3 + j] = nr[i * 4 + j] / 127; } pid[i] = pd[i]; } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('aC', new THREE.BufferAttribute(new Uint8Array(b, O + h.col, h.n * 4).slice(), 4, true)); g.setAttribute('aP', new THREE.BufferAttribute(pid, 1)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, O + h.idx, h.t).slice(), 1)); P.geo[k] = g; if (h.f) P.fr[k] = { n: h.f, p: new Int16Array(b, O + h.fp, h.f * h.n * 4).slice(), q: new Int8Array(b, O + h.fn, h.f * h.n * 4).slice() }; }
    /* 部位ごとに色を変えられる材質 */
    const mat = (seat) => { const m = new THREE.MeshStandardMaterial({ roughness: .82, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1.55 }); m.onBeforeCompile = (s) => { s.uniforms.uT = uni.time; s.uniforms.uF = uni.focus;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aC; attribute float aP; attribute vec3 iT, iB, iH; attribute float iR; attribute vec3 iG; varying vec3 vGl; uniform float uT; uniform vec3 uF; varying float vFd; varying vec3 vC; varying float vAo; varying float vPid; varying vec3 vOp; varying float vR;`).replace('#include <begin_vertex>', `vec3 transformed = position; vR = iR; vGl = iG * pow(clamp(normal.z * .92 - normal.y * .12 + .22, 0., 1.), 1.5) * smoothstep(-.25, .30, position.z) * smoothstep(.45, .85, position.y); { vec3 ip = instanceMatrix[3].xyz; float nearF = smoothstep(.66, .46, distance(cameraPosition.xz, ip.xz)); vFd = max(distance(ip.xz, uF.xy) < .14 ? smoothstep(0., 1., uF.z) : 0., nearF); } vAo = aC.a; vPid = aP; vOp = position; vec3 sk = pow(aC.rgb, vec3(2.2)); sk = mix(vec3(dot(sk, vec3(.33))), sk, .80) * vec3(1.30, 1.36, 1.44); vC = aP < .5 ? sk * mix(vec3(1.), vec3(.86,.80,.74), fract(iR * 7.3)) : aP < 1.5 ? iT : aP < 2.5 ? iB : aP < 3.5 ? vec3(.55,.54,.52) * (fract(iR * 3.1) > .5 ? 1. : .12) : aP < 4.5 ? iH : aP < 5.5 ? vec3(.82,.84,.86) : iB * .8 + .03;
        ${seat ? `float up = smoothstep(.62, 1.35, position.y); float hd = smoothstep(1.12, 1.22, position.y); float a = uT * (.5 + fract(iR * 5.) * .4) + iR * 40.; transformed.x += sin(a) * .010 * up + sin(a * .37) * .02 * hd; transformed.z += sin(a * .7 + 1.) * .008 * up + sin(a * .23) * .014 * hd; transformed.y += sin(a * 1.9) * .002 * up;` : ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC; varying float vAo; varying float vPid; varying vec3 vOp; varying float vR; varying float vFd; varying vec3 vGl;').replace('#include <color_fragment>', `{ float ig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (vFd * 1.02 > ig) discard; } float wv = 1.; if (vPid > .5 && vPid < 2.5) { wv = .93 + .07 * sin(vOp.x * 900.) * sin(vOp.y * 900.); } if (vPid > 3.5 && vPid < 4.5) wv = .92 + .14 * sin(vOp.x * 520. + sin(vOp.y * 60.) * 2.); vec3 cc = clamp(vC, 0., 1.);
        if (vPid > .5 && vPid < 1.5) { float ax = abs(vOp.x), k = fract(vR * 13.7);
          if (abs(vR - .42) < .0001) { /* 店員：黒いベストと名札 */ float vn = smoothstep(.0, .004, ax - (vOp.y - 1.24) * .32); float ves = step(ax, .165) * step(.70, vOp.y) * vn; cc = mix(cc, vec3(.012, .011, .013), ves); cc = mix(cc, vec3(.75, .72, .68), step(ax, .011) * step(.95, vOp.y) * step(vOp.y, 1.24) * step(.6, fract(vOp.y * 13.)) * step(0., vOp.z)); if (vOp.z > 0. && abs(vOp.x - .092) < .034 && abs(vOp.y - 1.255) < .012) cc = vec3(.85); }
          else if (k < .20) cc = mix(cc, vec3(.80, .78, .74), step(.55, fract(vOp.y * 19.)));
          else if (k < .34) cc *= 1. - .16 * (step(.6, fract(vOp.y * 34.)) + step(.6, fract(vOp.x * 34.)));
          else if (k < .48) cc = mix(cc, vec3(.05), step(vOp.y, 1.02 + .0 * ax) * .75);
          else if (k < .60) cc = mix(cc, vec3(.02, .02, .022), step(ax, .010)); }
        diffuseColor.rgb = cc * wv;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPid > 3.5 && vPid < 4.5 ? .48 : vPid < .5 ? .55 : .9;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n float aoV = clamp(vAo, 0., 1.); float ao = mix(.22, 1., aoV * aoV) * mix(.55, 1., smoothstep(0., .9, vOp.y)); { vec3 b = max(diffuseColor.rgb, vec3(.001)); vec3 ir = reflectedLight.indirectDiffuse / b; ir = mix(ir, vec3(dot(ir, vec3(.3, .5, .2))) * vec3(1.06, 1., .93), .6); reflectedLight.indirectDiffuse = b * (ir + vec3(.17, .16, .15)) * ao; } reflectedLight.indirectSpecular *= ao * ao; reflectedLight.indirectDiffuse += clamp(diffuseColor.rgb, 0., 1.) * max(vGl, vec3(0.)) * mix(.45, 1., aoV);`).replace('#include <opaque_fragment>', '/* 輪郭の1点だけが光る現象の防止 */ outgoingLight = clamp(outgoingLight, vec3(0.), vec3(.9));\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'ppl' + seat; return m; };
    P.seatMat = mat(true); P.walkMat = mat(false); P.inst = {};
    const mk = (k, n, mt) => { const g = P.geo[k]; for (const [a, s] of [['iT', 3], ['iB', 3], ['iH', 3], ['iR', 1], ['iG', 3]]) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(n * s), s)); const o = new THREE.InstancedMesh(g, mt, n); o.frustumCulled = false; o.count = 0; this.scene.add(o); return P.inst[k] = o; };
    for (const k in P.geo) mk(k, k[0] === 's' && k[1] === '_' ? 14 : k[0] === 'p' ? 6 : 2, k[0] === 's' && k[1] === '_' || k[0] === 'p' ? P.seatMat : P.walkMat);
    /* 店員（カウンター）と、立って見ているお客さん */
    this.setPerson('t_st1', 0, 6.42, 0, .15, -Math.PI / 2, STAFF); P.inst.t_st1.count = 1;
    P.walk = [
      { k: 'w_st2', look: STAFF, path: [[-1.9, 5.0], [-1.9, -4.9], [-5.55, -5.1], [-5.55, 4.9], [-1.9, 5.3], [2.4, 4.9], [2.9, -4.9], [-1.9, -5.4]], sp: .95 },
      { k: 'w_m1', look: dress(77), path: [[2.6, 7.0], [3.1, 4.6], [3.3, -.4], [3.1, -5.2], [-1.9, -5.6], [-1.95, 4.9], [2.2, 5.4]], sp: 1.05, pause: 4 },
      { k: 'w_f1', look: dress(1234), path: [[-5.3, 5.2], [-5.6, -5.0], [-1.85, -5.0], [-1.85, 5.1]], sp: .88, pause: 6 }
    ].map(w => Object.assign(w, { i: 0, x: w.path[0][0], z: w.path[0][1], ph: 0, a: 0, stop: 0 }));
    for (const w of P.walk) { this.setPerson(w.k, 0, w.x, 0, w.z, 0, w.look); P.inst[w.k].count = 1; }
    this.setPerson('t_m2', 0, -7.0, 0, .0, 0, dress(9)); P.inst.t_m2.count = 0;
  },
  _m: new THREE.Matrix4(), _q: new THREE.Quaternion(), _e: new THREE.Euler(), _v: new THREE.Vector3(), _s: new THREE.Vector3(),
  setPerson(k, i, x, y, z, ry, c, sc) { const o = this.people.inst[k], g = o.geometry.attributes; o.setMatrixAt(i, this._m.compose(this._v.set(x, y, z), this._q.setFromEuler(this._e.set(0, ry, 0)), this._s.setScalar(sc || 1))); o.instanceMatrix.needsUpdate = true; if (c) { g.iT.setXYZ(i, ...c.t); g.iB.setXYZ(i, ...c.b); g.iH.setXYZ(i, ...c.h); g.iR.setX(i, c.r); const q = c.g || [0, 0, 0]; g.iG.setXYZ(i, q[0], q[1], q[2]); for (const a of ['iT', 'iB', 'iH', 'iR', 'iG']) g[a].needsUpdate = true; } },
  /* 座っている人の並べ直し（台の空き・入れかわりに合わせる） */
  seatPeople() {
    const P = this.people; P.dirty = false; const SK = ['s_m1', 's_m3', 's_f1', 's_m2', 's_m4', 's_f2'], PK = ['p_m1', 'p_m3', 'p_f1', 'p_m4'], n = {}; [...SK, ...PK].forEach(k => { n[k] = 0; });
    for (const m of HALL.ms) { if (!m.occ) continue; const ks = TYPES[m.type].slot ? SK : PK; let j = m.occ.v % ks.length, g = 0; while (n[ks[j]] >= P.inst[ks[j]].instanceMatrix.count && g++ < ks.length) j = (j + 1) % ks.length; const k = ks[j]; if (n[k] >= P.inst[k].instanceMatrix.count) continue; this.setPerson(k, n[k]++, m.cx + m.d * .015, 0, m.z, -Math.PI / 2 * m.d + m.ca * .3, Object.assign(dress(m.occ.v), { g: FACE[m.type] }), .97 + (m.occ.v % 7) * .01); }
    for (const k in n) P.inst[k].count = n[k]; this.setProps();
  },
  walkers(dt, px, pz) {
    const P = this.people, open = S.min < CLOSE; this.shW.count = open ? 3 : 0; for (const w of P.walk) {
      const o = P.inst[w.k]; if (!open) { o.count = 0; continue; } o.count = 1; const [tx, tz] = w.path[w.i], dx = tx - w.x, dz = tz - w.z, d = Math.hypot(dx, dz); let go = w.stop <= 0; w.stop -= dt;
      const pd = Math.hypot(px - w.x, pz - w.z), ahead = (px - w.x) * Math.sin(w.a) + (pz - w.z) * Math.cos(w.a); if (pd < 1.05 && ahead > -.1) { go = false; w.wait = (w.wait || 0) + dt; /* ふさいだままにせず、少し待って引き返す */ if (w.wait > 1.1) { w.wait = -2.5; w.i = (w.i + w.path.length - 1) % w.path.length; w.stop = 0; } } else w.wait = Math.min(0, (w.wait || 0) + dt);
      if (d < .12) { w.i = (w.i + 1) % w.path.length; if (w.pause && rnd() < .5) w.stop = 1 + rnd() * w.pause; } const ta = Math.atan2(dx, dz); let da = ta - w.a; da = Math.atan2(Math.sin(da), Math.cos(da)); if (go || Math.abs(da) > .3 && w.stop <= 0 || w.wait < 0) w.a += da * Math.min(1, dt * 4.5); w.g = lerp(w.g || 0, go && Math.abs(da) < 1.2 ? 1 : 0, Math.min(1, dt * 7)); const v = w.sp * w.g; w.x += Math.sin(w.a) * v * dt; w.z += Math.cos(w.a) * v * dt; w.ph += v * dt / 1.32; this.poseWalk(w); this.setPerson(w.k, 0, w.x, 0, w.z, w.a);
      this.shW.setMatrixAt(P.walk.indexOf(w), this._m.compose(this._v.set(w.x, .005, w.z), this._q.setFromEuler(this._e.set(0, w.a, 0)), this._s.set(.80, 1, 1.05))); this.shW.instanceMatrix.needsUpdate = true;
    }
  },
  poseWalk(w) { const F = this.people.fr[w.k], g = this.people.geo[w.k], n = g.attributes.position.count, K = 2.2 / 32767, rest = w.g < .5 ? 1 - w.g * 2 : 0; let f = (w.ph % 1) * F.n; if (rest > 0) { /* 止まる時は足がそろうコマへ寄せる */ const c = f % 8; f += ((c > 4 ? 8 : 0) - c) * rest; f = (f + F.n) % F.n; } const a = Math.floor(f) % F.n, b = (a + 1) % F.n, t = f - Math.floor(f), P = g.attributes.position.array, N = g.attributes.normal.array, A = a * n * 4, B = b * n * 4; for (let i = 0; i < n; i++) { const i3 = i * 3, i4 = i * 4; for (let j = 0; j < 3; j++) { P[i3 + j] = (F.p[A + i4 + j] * (1 - t) + F.p[B + i4 + j] * t) * K; N[i3 + j] = (F.q[A + i4 + j] * (1 - t) + F.q[B + i4 + j] * t) / 127; } } g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; },

  /* ---------- 台の動き（リール・ランプ・液晶） ---------- */
  anim(dt, t) {
    const c = this._c || (this._c = new THREE.Color()); let sl = false, lt = false;
    for (const m of this.slots) {
      const i = m.si, a = m.an || (m.an = { t: rnd() * 5, st: [0, 0, 0], lit: 0 }); const run = m.occ && S.min < CLOSE;
      if (run) { a.t -= dt; if (a.t <= 0) { a.t = 4.6 + rnd() * .8; a.s = 0; } const e = 4.6 - a.t; for (let j = 0; j < 3; j++) { const sp = e > .1 && e < 1.3 + j * .42 + (i % 5) * .06 ? 1 : 0; if (sp) { const v = (this.reelPos.getComponent(i, j) - dt * 26.9 + 21) % 21; this.reelPos.setComponent(i, j, v); sl = true; } else if (a.st[j]) { this.reelPos.setComponent(i, j, Math.round(this.reelPos.getComponent(i, j)) % 21); sl = true; } if (a.st[j] !== sp) { a.st[j] = sp; this.reelSpin.setComponent(i, j, sp); this.reelSpin.needsUpdate = true; } } }
      const on = m.bonus ? 1 : 0; if (a.lit !== on) { a.lit = on; this.lampA.setY(i, on); lt = true; }
      if (m.bonus || a.hot) { const h = !!m.bonus; if (h) c.setHSL((t * .9 + i * .13) % 1, 1, .55); else c.set(TYPES[m.type].led); this.sLed.setColorAt(i, c); this.sLed.instanceColor.needsUpdate = true; a.hot = h; }
    }
    if (sl) this.reelPos.needsUpdate = true; if (lt) this.lampA.needsUpdate = true;
    for (const m of this.pach) { const a = m.an || (m.an = { t: rnd() * 6, f: 0 }); a.t -= dt; const run = m.occ && S.min < CLOSE; if (a.t <= 0) { let f; if (m.bonus) { f = pick([12, 13, 14, 15, 13, 14]); a.t = 1.1; } else if (!run) { f = m.i % 4; a.t = 3; } else { a.k = ((a.k || 0) + 1) % 7; const sp = a.k % 2; f = sp ? 7 : pick([0, 1, 2, 3]); a.t = sp ? .9 : 2.6; if (rnd() < .06) { f = pick([4, 5]); a.t = 3; } else if (rnd() < .035) { f = pick([6, 8, 9, 10, 11]); a.t = 4; } } if (f !== a.f) { a.f = f; this.lcdF.setX(m.pi, f); this.lcdF.needsUpdate = true; } }
      if (m.bonus || a.hot) { const h = !!m.bonus; if (h) c.setHSL((t * .7 + m.pi * .2) % 1, 1, .55); else c.set(0x2a50ff); this.pLed.setColorAt(m.pi, c); this.pLed.instanceColor.needsUpdate = true; a.hot = h; } }
    /* データランプの上の光 */
    for (const m of HALL.ms) { const h = m.bonus ? 1 : 0; if (h || m.dh) { if (h) c.setHSL((t * 1.3 + m.i * .09) % 1, 1, Math.sin(t * 9 + m.i) > 0 ? .62 : .35); else c.set(0xff6a30); this.dLed.setColorAt(m.i, c); this.dLed.instanceColor.needsUpdate = true; m.dh = h; } }
  },

  /* ---------- 後処理（光のにじみ・色） ---------- */
  initPost() {
    const o = (s, u) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: s });
    this.fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.fsq.frustumCulled = false; this.fsS = new THREE.Scene(); this.fsS.add(this.fsq); this.fsC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.pDown = o(`uniform sampler2D t; uniform vec2 p; uniform float first; varying vec2 u; vec3 S(vec2 o){ vec3 c = min(texture2D(t, u + o * p).rgb, vec3(30.)); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.0, 2.6, l) * min(1., 9. / max(l, .001)); } return c; } void main(){ vec3 c = S(vec2(0.)) * .25 + (S(vec2(-1.)) + S(vec2(1.)) + S(vec2(-1.,1.)) + S(vec2(1.,-1.))) * .125 + (S(vec2(-2.,0.)) + S(vec2(2.,0.)) + S(vec2(0.,2.)) + S(vec2(0.,-2.))) * .0625; gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, p: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.pUp = o(`uniform sampler2D t; uniform vec2 p; uniform float k; varying vec2 u; void main(){ vec3 c = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(t, u + vec2(float(x), float(y)) * p).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16. * k, 1.); }`, { t: { value: null }, p: { value: new THREE.Vector2() }, k: { value: 1 } }); this.pUp.blending = THREE.AdditiveBlending; this.pUp.transparent = true;
    this.pOut = o(`uniform sampler2D t, b; uniform float ex, bl, seed, blur; uniform vec2 px; varying vec2 u;
      vec3 aces(vec3 v){ v = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777) * v; vec3 a = v * (v + .0245786) - .000090537, c = v * (.983729 * v + .4329510) + .238081; v = a / c; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * v, 0., 1.); }
      void main(){ vec3 c = texture2D(t, u).rgb; if (blur > 0.) { vec3 q = vec3(0.); for (int i = 0; i < 12; i++) { float a = float(i) * 2.4, r = sqrt(float(i) + .5) * .28 * blur; q += texture2D(t, u + vec2(cos(a), sin(a)) * r * px * 9.).rgb; } c = q / 12.; } c += texture2D(b, u).rgb * bl; vec2 w = u - .5; c *= 1. - dot(w, w) * .55; c = aces(c * ex); c = pow(c, vec3(1. / 2.2)); c = mix(vec3(dot(c, vec3(.3,.59,.11))), c, 1.06); c += (fract(sin(dot(gl_FragCoord.xy + seed, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.; gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, b: { value: null }, ex: { value: 1.75 }, bl: { value: .55 }, seed: { value: 0 }, blur: { value: 0 }, px: { value: new THREE.Vector2() } });
    this.vcam = new THREE.PerspectiveCamera(); this.setQuality(true);
  },
  LV: [{ dpr: 2, aa: 4, ref: .55, bloom: 6 }, { dpr: 1.6, aa: 4, ref: .45, bloom: 5 }, { dpr: 1.25, aa: 2, ref: .34, bloom: 5 }, { dpr: 1, aa: 0, ref: 0, bloom: 4 }], lv: 1, fps: { t: 0, n: 0, cool: 4 },
  setQuality(first) { const q = S.set.quality; if (q !== 'auto') this.lv = { high: 0, mid: 1, low: 3 }[q] ?? 1; else if (first) this.lv = 1; this.q = this.LV[this.lv]; this.resize(); },
  resize() {
    const W = innerWidth, H = innerHeight; if (!W || !H || !this.q) return; const q = this.q, d = Math.min(devicePixelRatio || 1, q.dpr), R = this.R; R.setPixelRatio(d); R.setSize(W, H, false); const w = Math.max(2, Math.round(W * d)), h = Math.max(2, Math.round(H * d)); this.w = w; this.h = h;
    const D = (r) => r && r.dispose(), hf = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; D(this.rt); D(this.rr); (this.bl || []).forEach(D); this.rt = new THREE.WebGLRenderTarget(w, h, { ...hf, samples: q.aa }); this.bl = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < q.bloom && a > 4 && b > 4; i++) { this.bl.push(new THREE.WebGLRenderTarget(a, b, { ...hf, depthBuffer: false })); a >>= 1; b >>= 1; }
    uni.refOn.value = q.ref ? 1 : 0; this.rr = q.ref ? new THREE.WebGLRenderTarget(Math.round(w * q.ref), Math.round(h * q.ref), { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, samples: 0 }) : null; uni.refTex.value = this.rr ? this.rr.texture : null;
    this.cam.aspect = W / H; this.cam.updateProjectionMatrix(); this.pOut.uniforms.px.value.set(1 / w, 1 / h);
  },
  watch(dt) { const f = this.fps; if (S.set.quality !== 'auto' || document.hidden) return; f.cool -= dt; if (f.cool > 0) { f.t = f.n = 0; return; } f.t += dt; f.n++; if (f.t > 3) { const v = f.n / f.t; f.t = f.n = 0; if (v < 40 && this.lv < 3) { this.lv++; f.cool = 4; this.q = this.LV[this.lv]; this.resize(); } } },
  pass(m, rt) { this.fsq.material = m; this.R.setRenderTarget(rt); this.R.render(this.fsS, this.fsC); },
  render(blur) {
    const R = this.R, c = this.cam, s = this.scene; R.info.reset(); c.updateMatrixWorld();
    if (this.rr && c.position.z < 8.2) { const v = this.vcam, p = c.position, d = new THREE.Vector3(); c.getWorldDirection(d); v.position.set(p.x, -p.y, p.z); const u = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion); v.up.set(u.x, -u.y, u.z); v.matrixAutoUpdate = true; v.lookAt(p.x + d.x, -p.y - d.y, p.z + d.z); v.projectionMatrix.copy(c.projectionMatrix); v.projectionMatrixInverse.copy(c.projectionMatrixInverse); v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert(); uni.refMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse); const fl = this.floorM || (this.floorM = this.statics.children.filter(o => o.userData.zone === 'hall' && /^floor/.test(o.userData.mat))); fl.forEach(o => { o.visible = false; }); /* 床との境目に空の色がにじまないよう、映り込みでは空を描かない */ this.skyM.visible = false; this.skirt.visible = p.z < 7.55; uni.refTex.value = null; R.setRenderTarget(this.rr); R.clear(); v.near = c.near; v.matrixAutoUpdate = false; R.render(s, v); fl.forEach(o => { o.visible = true; }); this.skyM.visible = true; this.skirt.visible = false; uni.refTex.value = this.rr.texture; uni.refOn.value = 1; } else uni.refOn.value = 0;
    R.setRenderTarget(this.rt); R.clear(); R.render(s, c);
    const B = this.bl, D = this.pDown.uniforms, U = this.pUp.uniforms, ac = R.autoClear; R.autoClear = false; let src = this.rt; B.forEach((b, i) => { D.t.value = src.texture; D.p.value.set(1 / src.width, 1 / src.height); D.first.value = i ? 0 : 1; this.pass(this.pDown, b); src = b; }); for (let i = B.length - 1; i > 0; i--) { U.t.value = B[i].texture; U.p.value.set(1 / B[i].width, 1 / B[i].height); U.k.value = .82; this.pass(this.pUp, B[i - 1]); }
    const O = this.pOut.uniforms; O.t.value = this.rt.texture; O.b.value = B[0].texture; O.seed.value = (uni.time.value * 60) % 100; O.blur.value = blur || 0; O.bl.value = c.position.z > 7.8 ? lerp(.45, .26, uni.day.value) : .40; this.pass(this.pOut, null); R.autoClear = ac;
  }
};
/* 服の色 */
const lin = (h) => { const c = hx(h); return [c.r, c.g, c.b]; };
const TOPS = ['#2c3f66', '#34343a', '#8d9198', '#e2dfd8', '#74282c', '#33593f', '#b99868', '#5278a8', '#1d1d20', '#9a5834', '#d0c2aa', '#75608a', '#5f6a76', '#e8e4da', '#3a6f7a', '#c98a9a'], BOTS = ['#1c2433', '#23242a', '#3a4458', '#6a6256', '#101114', '#4a4038', '#2c3648'], HAIRS = ['#0d0b0a', '#15100d', '#2a1a10', '#3a2416', '#0a0a0c', '#6b665f', '#8a857d'];
const dress = (v) => { const r = seeded(v * 31 + 7); return { t: lin(pick(TOPS, r)), b: lin(pick(BOTS, r)), h: lin(pick(HAIRS, r)), r: r() }; };
/* 台の画面から、座っている人の顔や手に当たる光 */
const FACE = { aime: [.62, .16, .12], gogo: [.62, .18, .38], funky2: [.50, .36, .14], god: [.62, .48, .16], ryu4: [.12, .24, .70], ryu1: [.12, .24, .70] };
const STAFF = { t: lin('#c4552c'), b: lin('#15151a'), h: lin('#120d0a'), r: .42 };

/* ============================================================
 * 07. 音（店内のざわめき・近くの台の音）
 * ============================================================ */
const SND = {
  ctx: null, buf: {}, loops: new Map(), on: false,
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; try { const c = this.ctx = new AC(); this.comp = c.createDynamicsCompressor(); this.comp.connect(c.destination); this.master = c.createGain(); this.master.connect(this.comp); this.amb = c.createGain(); this.amb.gain.value = 0; this.muf = c.createBiquadFilter(); this.muf.type = 'lowpass'; this.muf.frequency.value = 9000; this.amb.connect(this.muf); this.muf.connect(this.master); this.sfx = c.createGain(); this.sfx.connect(this.master); this.vol(); this.bed(); this.load(); } catch (e) { this.ctx = null; }
  },
  vol() { if (!this.ctx) return; this.master.gain.value = 1; this.sfx.gain.value = S.set.se; this.bgv = S.set.bgm; },
  /* ざわめき：ノイズと、遠くの台の電子音・玉の音を混ぜた8秒のくり返し */
  bed() {
    const c = this.ctx, sr = c.sampleRate, L = 8 * sr, b = c.createBuffer(2, L, sr); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch), r = seeded(5 + ch); let p = 0, q = 0, z = 0; for (let i = 0; i < L; i++) { const w = r() * 2 - 1; p += (w - p) * .02; q += (w - q) * .22; z = q - p; d[i] = p * 1.1 + z * .10; }
      for (let k = 0; k < 520; k++) { const s = Math.floor(r() * L), f = 2600 + r() * 4200, a = .012 + r() * .03; for (let i = 0; i < sr * .018; i++) d[(s + i) % L] += Math.sin(i / sr * f * 6.283) * a * Math.exp(-i / (sr * .004)); }
      const sc = [523, 587, 659, 784, 880, 1047, 1175, 1319]; for (let k = 0; k < 46; k++) { const s = Math.floor(r() * L), n = 3 + Math.floor(r() * 5), a = .006 + r() * .012; for (let j = 0; j < n; j++) { const f = pick(sc, r) * (r() < .3 ? 2 : 1), len = sr * .11; for (let i = 0; i < len; i++) { const t = i / sr; d[(s + Math.floor(j * len) + i) % L] += (Math.sin(t * f * 6.283) + .4 * Math.sin(t * f * 12.566)) * a * Math.exp(-t * 16); } } } }
    const n = c.createBufferSource(); n.buffer = b; n.loop = true; const g = this.bedG = c.createGain(); g.gain.value = .8; n.connect(g); g.connect(this.amb); n.start();
  },
  async load() { const J = 'machines/juggler/'; const L = { aime: 'ImJ/BGM/BB.mp3', gogo: 'GoJ/BGM/BB_A.mp3', funky2: 'FunJ/BGM/BB_A.mp3', god: 'GODJ/BGM/BB.mp3', peka: 'ImJ/SE/GOGOCHANCE.mp3', lever: 'ImJ/SE/Lever.mp3', stop: 'ImJ/SE/Stop.mp3', grape: 'ImJ/SE/GetGrape8.mp3', bet: 'ImJ/SE/MaxBet3.mp3' }; for (const k in L) { try { const b = await ASSETS.buf(J + L[k]); this.buf[k] = await new Promise((ok, ng) => { const p = this.ctx.decodeAudioData(b, ok, ng); if (p && p.then) p.then(ok, ng); }); } catch (e) { /* 無い音は鳴らさない */ } } },
  one(k, v, x, z, rate) { const b = this.buf[k]; if (!this.ctx || !b || this.ctx.state !== 'running') return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; if (rate) s.playbackRate.value = rate; g.gain.value = v; s.connect(g); if (x !== undefined && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = this.pan(x, z); g.connect(p); p.connect(this.amb); } else g.connect(this.sfx); s.start(); },
  pan(x, z) { const P = PLAYER, dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || 1; return clamp((dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) / d * .8, -1, 1); },
  /* 短い合成音（ボタンなど） */
  beep(k) { const c = this.ctx; if (!c || c.state !== 'running') return; const T = { ui: [[880, 0, .05, .05]], ok: [[660, 0, .08, .07], [990, .07, .14, .07]], ng: [[220, 0, .16, .08], [180, .1, .2, .08]], cash: [[1319, 0, .07, .06], [1760, .06, .07, .06], [2093, .12, .25, .06]], add: [[180, 0, .05, .12]], perfect: [[1047, 0, .09, .07], [1319, .08, .09, .07], [1568, .16, .09, .07], [2093, .24, .3, .07]], door: [[784, 0, .3, .05], [622, .28, .5, .05]], tick: [[1500, 0, .03, .04]] }[k]; if (!T) return; for (const [f, t, d, v] of T) { const o = c.createOscillator(), g = c.createGain(), a = c.currentTime + t; o.type = k === 'ng' ? 'sawtooth' : 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + .006); g.gain.exponentialRampToValueAtTime(.0001, a + d); o.connect(g); g.connect(this.sfx); o.start(a); o.stop(a + d + .02); } },
  t: 0,
  update(dt) {
    const c = this.ctx; if (!c) return; const hall = MODE === 'hall', seat = MODE === 'seat', inside = PLAYER.z < 7.7, now = c.currentTime; const want = (hall ? (inside ? 1 : .30) : seat ? .30 : MODE === 'home' ? .16 : 0) * this.bgv * (S.min < CLOSE ? 1 : .12); this.amb.gain.setTargetAtTime(want, now, .35); this.muf.frequency.setTargetAtTime(hall && inside ? 11000 : seat ? 2200 : 700, now, .3);
    this.t -= dt; if (this.t > 0) return; this.t = .25;
    /* 当たっている台のBGMを、近い順に2台まで */
    const l = (hall || seat) ? HALL.ms.filter(m => m.bonus && TYPES[m.type].slot && m !== SEAT.m).map(m => [Math.hypot(m.x - PLAYER.x, m.z - PLAYER.z), m]).filter(a => a[0] < 8).sort((a, b) => a[0] - b[0]).slice(0, 2) : []; const keep = new Set(l.map(a => a[1].id));
    for (const [id, o] of this.loops) if (!keep.has(id)) { o.g.gain.setTargetAtTime(0, now, .2); o.s.stop(now + 1); this.loops.delete(id); }
    for (const [d, m] of l) { const v = clamp(1 / (1 + d * d * .5), 0, 1) * .42; let o = this.loops.get(m.id); if (!o && this.buf[m.type]) { o = { s: c.createBufferSource(), g: c.createGain(), p: c.createStereoPanner ? c.createStereoPanner() : null }; o.s.buffer = this.buf[m.type]; o.s.loop = true; o.g.gain.value = 0; o.s.connect(o.g); if (o.p) { o.g.connect(o.p); o.p.connect(this.amb); } else o.g.connect(this.amb); o.s.start(0, rnd() * o.s.buffer.duration); this.loops.set(m.id, o); } if (o) { o.g.gain.setTargetAtTime(v, now, .15); if (o.p) o.p.pan.value = this.pan(m.x, m.z); } }
    /* 近くの台のレバー・停止音 */
    if (hall && inside && rnd() < .85) { const n = HALL.ms.filter(m => m.occ && TYPES[m.type].slot).map(m => [Math.hypot(m.x - PLAYER.x, m.z - PLAYER.z), m]).filter(a => a[0] < 4.5); if (n.length) { const [d, m] = pick(n); this.one(pick(['lever', 'stop', 'stop', 'stop', 'bet', 'grape']), .26 / (1 + d * d * .6), m.x, m.z); } }
  }
};

/* ============================================================
 * 08. 歩く・見る
 * ============================================================ */
let MODE = 'boot';           // boot / title / home / hall / seat / job
const PLAYER = {
  x: 2.2, z: 9.6, yaw: 0, pitch: 0, vx: 0, vz: 0, bob: 0, eye: 1.58, keys: {}, joy: null, look: null, jx: 0, jy: 0, tw: null, step: 0,
  reset() { this.x = 2.2; this.z = 9.9; this.yaw = 0; this.pitch = .03; this.vx = this.vz = 0; this.joy = this.look = null; this.keys = {}; stick(null); },
  boxes() { if (this.bx) return this.bx; const b = WORLD.L.colliders.slice(); const R = [[-6.9, -6.05, 3.96, -3.96], [-5.15, -4.3, 3.96, 3.96 - .66 * 9], [-3.2, -2.35, 3.96, 3.96 - .66 * 9], [-1.45, -.6, 3.96, -3.96], [.5, 1.35, 3.96, -3.96]]; for (const [x0, x1, z1, z0] of R) b.push([x0, z0, x1, z1]); return this.bx = b; },
  block(x, z) { const r = .24; for (const b of this.boxes()) if (x > b[0] - r && x < b[2] + r && z > b[1] - r && z < b[3] + r) return true; const D = WORLD.L.door; if (Math.abs(z - D.z) < .3 && WORLD.doorK < .55 && x > D.x0 - .3 && x < D.x1 + .3) return true; return z > 11.3 || x < -7.8 || x > 9.4; },
  update(dt) {
    const k = this.keys; let ax = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.jx, az = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - this.jy; const l = Math.hypot(ax, az); if (l > 1) { ax /= l; az /= l; } const sp = (k.ShiftLeft || k.ShiftRight || l > .97 && this.joy ? 2.9 : 2.1), s = Math.sin(this.yaw), c = Math.cos(this.yaw), tx = (ax * c - az * s) * sp, tz = (-ax * s - az * c) * sp, q = 1 - Math.exp(-dt * 10); this.vx += (tx - this.vx) * q; this.vz += (tz - this.vz) * q;
    if (S.min < CLOSE) for (const w of WORLD.people.walk) { const ex = this.x - w.x, ez = this.z - w.z, d = Math.hypot(ex, ez); if (d < .5 && d > .001 && this.vx * ex + this.vz * ez < 0) { const k2 = (this.vx * ex + this.vz * ez) / d / d; this.vx -= ex * k2; this.vz -= ez * k2; } }
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; if (!this.block(nx, this.z)) this.x = nx; else this.vx = 0; if (!this.block(this.x, nz)) this.z = nz; else this.vz = 0;
    const v = Math.hypot(this.vx, this.vz); this.bob += v * dt * 4.3; const C = WORLD.cam, w = Math.min(1, v / 2); C.position.set(this.x + Math.cos(this.yaw) * Math.sin(this.bob) * .010 * w, this.eye + Math.abs(Math.sin(this.bob)) * .018 * w, this.z - Math.sin(this.yaw) * Math.sin(this.bob) * .010 * w); C.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (v > .2) HALL.advance(dt * .1); else HALL.advance(dt * .05);
  },
  turn(dx, dy) { const k = .0042 * S.set.sens; this.yaw -= dx * k; this.pitch = clamp(this.pitch - dy * k * (S.set.invert ? -1 : 1), -1.1, 1.0); }
};
function stick(p) { const e = $('stick'); if (!p) { e.classList.remove('on'); return; } e.classList.add('on'); e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; e.firstElementChild.style.transform = `translate(${p.dx}px, ${p.dy}px)`; }
function bindPlayer() {
  const v = $('pad'); let tap = null; const down = (e) => {
    if (MODE !== 'hall' || UI.open) return; e.preventDefault(); SND.unlock(); try { v.setPointerCapture(e.pointerId); } catch (x) { /* 古い端末 */ }
    tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth * .45 && !PLAYER.joy) { PLAYER.joy = { id: e.pointerId, x: e.clientX, y: e.clientY }; stick({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); } else if (!PLAYER.look) PLAYER.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e) => {
    const J = PLAYER.joy, L = PLAYER.look; if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
    if (J && J.id === e.pointerId) { let dx = e.clientX - J.x, dy = e.clientY - J.y; const l = Math.hypot(dx, dy), m = 52; if (l > m) { dx *= m / l; dy *= m / l; } const dz = l < 7 ? 0 : 1; PLAYER.jx = dx / m * dz; PLAYER.jy = dy / m * dz; stick({ x: J.x, y: J.y, dx, dy }); }
    else if (L && L.id === e.pointerId) { PLAYER.turn((e.clientX - L.x) * (e.pointerType === 'mouse' ? 1 : 1.25), (e.clientY - L.y) * (e.pointerType === 'mouse' ? 1 : 1.1)); L.x = e.clientX; L.y = e.clientY; }
  };
  const up = (e) => { if (PLAYER.joy && PLAYER.joy.id === e.pointerId) { PLAYER.joy = null; PLAYER.jx = PLAYER.jy = 0; stick(null); } if (PLAYER.look && PLAYER.look.id === e.pointerId) PLAYER.look = null; if (tap && tap.id === e.pointerId && performance.now() - tap.t < 300) tapAt(e.clientX, e.clientY); tap = null; };
  v.addEventListener('pointerdown', down, { passive: false }); v.addEventListener('pointermove', move); v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
  addEventListener('blur', () => { PLAYER.keys = {}; PLAYER.joy = PLAYER.look = null; PLAYER.jx = PLAYER.jy = 0; stick(null); });
  addEventListener('keydown', (e) => { if (e.target && /INPUT|SELECT/.test(e.target.tagName)) return; if (e.code === 'Escape') { if (UI.open) UI.close(); else if (MODE === 'hall') UI.menu(); return; } if (MODE === 'job') { JOB.key(e); return; } if (MODE !== 'hall' || UI.open) return; if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) { PLAYER.keys[e.code] = true; e.preventDefault(); } if ((e.code === 'KeyE' || e.code === 'Enter') && !e.repeat) { e.preventDefault(); FOCUS.act(); } });
  addEventListener('keyup', (e) => { PLAYER.keys[e.code] = false; });
}
/* 画面をタップした場所にある台・窓口を選ぶ */
function tapAt(px, py) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), WORLD.cam); let best = null, bd = 3.2; const B = new THREE.Box3(), p = new THREE.Vector3(); for (const m of HALL.ms) { B.min.set(m.x - .15, .6, m.z - .3); B.max.set(m.x + .15, 1.9, m.z + .3); if (r.ray.intersectBox(B, p)) { const d = p.distanceTo(r.ray.origin); if (d < bd) { bd = d; best = m; } } } if (best && r.ray.direction.x * best.d < 0) { FOCUS.set({ m: best }); FOCUS.hold = 3; UI.machine(best); } }

/* 目の前の台・窓口 */
const SPOT = {
  counter: { t: '景品カウンター', b: '交換する', f: () => UI.counter() }, exchange: { t: '景品交換所', b: '換金する', f: () => UI.exchange() }, event: { t: 'お知らせ看板', b: '読む', f: () => UI.event() }, robo: { t: '台データ端末', b: '全台のデータを見る', f: () => UI.allData() },
  vend: { t: '自動販売機', b: 'のぞく', f: () => UI.toast('冷たいお茶がおいしそう。いまは節約しよう…') }, wc: { t: 'お手洗い', b: '入る', f: () => { HALL.advance(5); UI.toast('スッキリした！（5分経過）'); } }, smoke: { t: '喫煙ブース', b: 'のぞく', f: () => UI.toast('ガラスの向こうで、お客さんが休憩中') }, staff: { t: '関係者用ドア', b: '開ける', f: () => UI.toast('鍵がかかっている') }, home: { t: 'お店の外', b: '帰る', f: () => UI.goHome() }
};
/* 窓口の本体がある方向（立つ場所から見て） */
const AIM = { counter: [1.2, 0], exchange: [0, -1], event: [0, -.7], robo: [0, -.7], vend: [0, -1], wc: [0, -.8], smoke: [0, -.8], staff: [0, -.8] };
const FOCUS = {
  cur: null, hold: 0, t: 0, key: '',
  set(c) { const k = c ? (c.m ? 'm' + c.m.id : c.k) : ''; this.cur = c; if (k !== this.key) { this.key = k; this.draw(); } },
  update(dt) {
    if (this.hold > 0) this.hold -= dt; this.t -= dt; if (this.t > 0) return; this.t = .12; const P = PLAYER, fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); let best = null, bs = 0;
    for (const m of HALL.ms) { const cx = m.x - P.x, cz = m.z - P.z, d = Math.hypot(cx, cz); if (d > 2.0 || (P.x - m.x) * m.d < .5) continue; const f = (cx * fx + cz * fz) / d; if (f < .80) continue; const s = f * 2 - d * .35; if (s > bs) { bs = s; best = { m }; } }
    if (!best) for (const s of WORLD.L.spots) { const d = Math.hypot(s.x - P.x, s.z - P.z); if (d < s.r) { const q = s.k === 'vend' && s.x < 0 ? [-1, 0] : AIM[s.k] || [0, 0], ax = s.x + q[0] - P.x, az = s.z + q[1] - P.z; if ((ax * fx + az * fz) / (Math.hypot(ax, az) || 1) < .45) continue; best = { k: s.k }; break; } }
    if (!best && P.z > 10.2) best = { k: 'home' }; if (!best && this.hold > 0) return; this.set(best); if (best && best.m && (this.dt = (this.dt || 0) + 1) % 8 === 0) this.draw();
  },
  draw() {
    const e = $('prompt'), c = this.cur; if (!c) { e.classList.remove('on'); return; } e.classList.add('on');
    if (c.m) { const m = c.m, T = TYPES[m.type]; $('pT').innerHTML = `<b>${m.id}</b>${T.short}`; $('pD').innerHTML = T.slot ? `BIG <i class="r">${m.bb}</i> REG <i class="y">${m.rb}</i> 総 <i>${m.g}</i> 合成 <i>${probStr(m)}</i>` : `大当り <i class="r">${m.bb}</i> 総 <i>${m.g}</i> スタート <i class="g">${m.since}</i>`; $('pA').textContent = m.occ ? '遊技中' : '座る'; $('pA').classList.toggle('dis', !!m.occ); $('pB').style.display = ''; }
    else { const s = SPOT[c.k]; $('pT').textContent = s.t; $('pD').textContent = ''; $('pA').textContent = s.b; $('pA').classList.remove('dis'); $('pB').style.display = 'none'; }
  },
  act() { const c = this.cur; if (!c) return; SND.beep('ui'); if (c.m) { if (c.m.occ) { UI.toast('ほかのお客さんが遊技中です'); return; } SEAT.sit(c.m); } else SPOT[c.k].f(); }
};

/* ============================================================
 * 09. 着席（台のページを開いて、お金・時間・データをつなぐ）
 * ============================================================ */
const SEAT = {
  m: null, want: null, br: null, t0: null, busy: false, blur: 0,
  async sit(m) {
    if (this.busy || m.occ || S.min >= CLOSE - 5) { if (S.min >= CLOSE - 5) UI.toast('まもなく閉店です。また明日！'); return; } this.busy = true; this.want = m; FOCUS.set(null); MODE = 'seat'; document.body.dataset.mode = 'seat'; $('seatName').innerHTML = `<b>${m.id}番台</b>${TYPES[m.type].short}`; $('btnAuto').style.display = TYPES[m.type].slot ? '' : 'none'; $('btnAuto').textContent = 'オート'; $('btnAuto').classList.remove('on');
    const C = WORLD.cam, a = C.position.clone(), qa = C.quaternion.clone(), b = new THREE.Vector3(m.x + m.d * .80, 1.24, m.z), o = new THREE.Object3D(); o.position.copy(b); o.lookAt(m.x - m.d * 10, 1.24 - (b.x - m.x) * m.d * 0 - 2.6, m.z); o.rotateY(Math.PI); const T = performance.now(); const fr = $('machine'); this.m = m; this.ready_ = false; this.snap = { cash: S.cash, stock: S[stockKey(m.type)] };
    fitMachine(); $('tip').classList.remove('on');
    fr.classList.remove('on'); fr.src = `machines/${TYPES[m.type].slot ? 'juggler' : 'ryukou'}/index.html?n=${m.id}`;
    this.cam = { a, qa, b, qb: o.quaternion.clone(), t: 0 }; this.t0 = T; for (let i = 0; i < 400 && !this.ready_; i++) await wait(50); await wait(Math.max(0, 950 - (performance.now() - T)));
    if (!this.ready_) { UI.toast('台の準備ができませんでした。もう一度座ってね'); this.close(); return; } fr.classList.add('on'); this.blur = 1; this.busy = false; this.want = null; try { fr.contentWindow.focus(); } catch (e) { /* 無視 */ }
    if (!S.seen.seat) { S.seen.seat = 1; UI.tip(TYPES[m.type].slot ? '「貸出」でメダルを借りて、投入口（長押し）で入れる → MAX BET → レバー → 停止ボタン3つ！上の「オート」でおまかせもできるよ' : '「貸玉」で玉を借りて「オート」で打ち出そう。ハンドルを直接回してもOK'); }
  },
  /* オートの表示は、台の実際の状態に合わせる（メダル切れで止まった時など） */
  label() { const b = this.br; if (!b || b.kind !== 'slot') return; const n = b.autoOn, t = n ? 'オート×' + n : 'オート', e = $('btnAuto'); if (e.textContent !== t) { e.textContent = t; e.classList.toggle('on', !!n); } },
  camUpdate(dt) { const k = this.cam; if (!k) return; k.t = Math.min(1, k.t + dt / .95); const e = smooth(k.t); WORLD.cam.position.lerpVectors(k.a, k.b, e); WORLD.cam.quaternion.slerpQuaternions(k.qa, k.qb, e); },
  ask() { if (!this.br || this.busy) return; const c = this.br.canLeave(); if (!c.ok) { UI.toast(c.why); return; } if (c.warn) UI.confirm('席を立つ？', c.warn, () => this.leave()); else this.leave(); },
  leave(force) {
    const m = this.m; if (!m) return; let r = null; try { if (this.br) r = this.br.leave(); } catch (e) { r = null; } if (r && Number.isFinite(r.stock)) S[stockKey(m.type)] = Math.max(0, Math.floor(r.stock)); this.sync(); m.dirty = true; this.close(); store(); if (r && !force) UI.toast(`席を立ちました（持ち${TYPES[m.type].slot ? 'メダル' : '玉'} ${fmt(r.stock)}${unitOf(stockKey(m.type))}）`);
  },
  close() { const fr = $('machine'), m = this.m; $('tip').classList.remove('on'); fr.classList.remove('on'); fr.src = 'about:blank'; this.br = null; this.m = null; this.want = null; this.busy = false; this.blur = 0; this.cam = null; if (m) { PLAYER.x = clamp(m.x + m.d * 1.28, -7, 9); PLAYER.z = m.z; PLAYER.yaw = m.d > 0 ? Math.PI / 2 : -Math.PI / 2; PLAYER.pitch = -.15; m.bonus = null; } MODE = 'hall'; document.body.dataset.mode = 'hall'; UI.hud(); },
  /* 台の回転数・当たり回数を、店のデータへ写す */
  sync() {
    const m = this.m, b = this.br; if (!m || !b) return; if (b.kind === 'slot') { const s = b.state, n = s.bonusLog.length; if (this.log0 === undefined) this.log0 = n; m.bb = s.counts.bb; m.rb = s.counts.rb; m.g = s.counts.total; m.since = s.counts.start; m.hist = s.bonusLog.slice(-90); m.diff = this.diff0 + (s.totalOut - s.totalIn) - this.net0; m.sz = s.szNext || 0; } else { const d = b.data; m.bb = d.hits; m.g = d.total; m.since = d.spins; m.diff = this.diff0 + (d.paid - d.fired) - this.net0; const h = d.history || []; if (h.length > (this.h0 || 0)) { for (let i = h.length - this.h0 - 1; i >= 0; i--) m.hist.push({ t: 'BB', g: h[i].g }); this.h0 = h.length; } }
    m.dirty = true;
  }
};
/* 台のページから呼ばれる窓口 */
window.PLHall = {
  cached: async (u) => { if (!ASSETS.cache) return null; const r = await ASSETS.cache.match(u.split('?')[0]); return r || null; },
  seatInfo: () => ({ id: SEAT.m.id, type: SEAT.m.type, rate: TYPES[SEAT.m.type].rate || 0 }),
  /* 台のセーブを組み立てて渡す */
  machineLoad(k) {
    const m = SEAT.m; if (!m) return undefined;
    if (k === 'juggler_machine') return m.type;
    if (k.startsWith('imjuggler_ex_6_save_v1')) {
      const p = S.jug || {}, v = m.save || {}, st = m.graph.length, base = { setting: m.setting, credit: 0, mochi: S.medal, medalSplit: true, investYen: 0, kaishuYen: 0, totalIn: 0, totalOut: 0, counts: { bb: m.bb, rb: m.rb, total: m.g, start: m.since }, hadBonus: m.bb + m.rb > 0, bonusLog: m.hist.map(h => ({ t: h.t, g: h.g })), history: m.hist.slice(-9).reverse().map(h => ({ g: h.g, t: h.t })), szNext: m.sz || 0, bonusFlag: v.bonusFlag || null, lampLit: !!v.lampLit, rareLamp: !!v.rareLamp, bbWinG: v.bbWinG || 0, bonusVer: v.bonusVer || 'NORMAL', replayPending: 0, reelSpeed: 1, autoTurbo: false, autoSpeed: 1, dataMode: false, diffLog: [], diffBase: 0 };
      for (const q of ['msgBarOn', 'gogo1Bet', 'easyLever', 'autoCredit', 'bgmOn', 'seOn', 'bgmVol', 'seVol']) if (p[q] !== undefined) base[q] = p[q]; SEAT.diff0 = m.diff; SEAT.net0 = 0; void st; return JSON.stringify(base);
    }
    if (k === 'ryukou_pachinko_v1') { const R = TYPES[m.type].rate, sk = R === 1 ? 'b1' : 'b4', p = S.ryu || {}; SEAT.diff0 = m.diff; SEAT.net0 = 0; SEAT.h0 = 0; return JSON.stringify({ v: 1, spec: 'm319', nail: m.nail, balls: S[sk], invest: 0, fired: 0, paid: 0, spins: m.since, total: m.g, hits: m.bb, rushIn: 0, ltIn: 0, history: [], graph: [0], seenGuide: true, set: Object.assign({ bgm: .7, se: .8, quality: 'auto', zoom: true, senbare: true, reba: true, power: 38, autoLend: false, guide: true, flash: true }, p) }); }
    return undefined;
  },
  machineStore(k, v) { const m = SEAT.m; if (!m) return; try { const d = JSON.parse(v); if (k.startsWith('imjuggler_ex_6_save_v1')) { S.jug = {}; for (const q of ['msgBarOn', 'gogo1Bet', 'easyLever', 'autoCredit', 'bgmOn', 'seOn', 'bgmVol', 'seVol']) S.jug[q] = d[q]; m.save = { bonusFlag: d.bonusFlag, lampLit: d.lampLit, rareLamp: d.rareLamp, bbWinG: d.bbWinG, bonusVer: d.bonusVer }; } else if (k === 'ryukou_pachinko_v1') S.ryu = d.set; } catch (e) { /* 壊れた値は捨てる */ } },
  ready(b) { SEAT.br = b; SEAT.ready_ = true; },
  pay(y) { if (S.cash < y) return false; S.cash -= y; UI.hud(); store(); return true; },
  cash: () => S.cash,
  /* スロットは1ゲーム=約5秒、パチンコは打っている時間で時計を進める */
  played(n) { const m = SEAT.m, b = SEAT.br; if (!m || !b) return; S.playtotal += n; SEAT.sync(); if (b.kind === 'slot') { S.medal = b.state.mochi + b.state.credit + (b.state.replayPending ? 0 : b.state.bet); if (n) { HALL.advance(n * .08); HALL.gr = (HALL.gr || 0) + n; if (HALL.gr >= 50) { HALL.gr = 0; m.graph.push(Math.round(m.diff)); } } } else S[stockKey(m.type)] = b.data.balls; if ((SEAT.sv = (SEAT.sv || 0) + 1) % 8 === 0) store(); UI.hud(); },
  tick(s) { HALL.advance(s / 60); const m = SEAT.m, b = SEAT.br; if (m && b && b.kind === 'pachi') S[stockKey(m.type)] = b.data.balls; UI.hud(); },
  lamp(on) { const m = SEAT.m; if (m) { const w = !!m.bonus; m.bonus = on ? { t: 'BB', left: 99 } : null; if (w !== !!on) m.dirty = true; } },
  askLeave: () => SEAT.ask(), toast: (t) => UI.toast(t)
};

/* ============================================================
 * 10. アルバイト（まごころ精肉店：量り売り）
 * ============================================================ */
const MEAT = [
  { n: '豚バラ', y: 238, g: 24, v: .30, s: 5, z: .56 }, { n: '牛うす切り', y: 498, g: 32, v: .28, s: 7, z: .46 }, { n: '鶏もも', y: 148, g: 58, v: .30, s: 14, z: .38 }, { n: '合いびき肉', y: 168, g: 40, v: .34, s: 9, z: .36 }, { n: '豚こま', y: 158, g: 17, v: .38, s: 4, z: .32 }
];
const TALK = [['{m}を{g}グラムお願い', 'ありがとう、また来るね'], ['{m} {g}gちょうだい！', 'さすがプロやね！'], ['えーと…{m}を{g}グラムで', 'ありがとうございます'], ['今日はカレーやねん。{m}{g}gで', 'おおきに！'], ['{m}、{g}グラムください', 'どうも〜'], ['お弁当用に{m}を{g}gね', '助かるわぁ']];
const JOB = {
  on: false, im: {}, tier: ['', '', ''], T: 80,
  async load() { if (this.im.l) return; const [l, p, m, c, j] = await Promise.all([ASSETS.img('assets/job/bg_l.webp'), ASSETS.img('assets/job/bg_p.webp'), ASSETS.img('assets/job/meat.webp'), ASSETS.img('assets/job/cust.webp'), ASSETS.get('./assets/job/job.json').then(r => r.json())]); this.im = { l, p, m, c }; this.J = j; },
  async start() {
    await this.load(); MODE = 'job'; document.body.dataset.mode = 'job'; this.on = true; this.left = this.T; this.pay = 0; this.n = 0; this.combo = 0; this.maxc = 0; this.res = { p: 0, g: 0, o: 0, x: 0 }; this.items = []; this.phase = 'ready'; this.fx = []; this.cx = 0; this.layout(); this.buttons(); $('jobMsg').textContent = ''; $('jobPay').textContent = '0'; this.show = 0; this.next(true); this.last = performance.now();
    if (!S.seen.job) { S.seen.job = 1; this.pause = true; UI.modal('精肉店のバイト', `<p>お客さんの注文どおりに、お肉を量って渡そう！</p><ul class="how"><li><b>お肉のトレー</b>をタップで1枚のせる（<b>長押し</b>で続けてのせる）</li><li><b>少しだけ</b>：小さいひと切れで微調整</li><li><b>戻す</b>：最後にのせた分を戻す</li><li><b>包む</b>：決定！ 注文に近いほど<b>ボーナス</b></li></ul><p class="sub">ぴったり（±1%）+200円 ／ いい感じ（±3%）+100円 ／ まあまあ（±8%）+40円<br>制限時間は${this.T}秒。シフトは4時間ぶんで、時給1,100円です。</p>`, [['はじめる', () => { this.pause = false; this.last = performance.now(); }]], () => { this.pause = false; this.last = performance.now(); }); }
  },
  buttons() { $('meats').innerHTML = MEAT.map((m, i) => `<button data-i="${i}"><b>${m.n}</b><small>100g ${m.y}円</small></button>`).join(''); },
  next(first) { const r = rnd; this.o = { m: Math.floor(r() * MEAT.length), g: pick([100, 150, 200, 200, 250, 300, 300, 350, 400]), t: pick(TALK), c: Math.floor(r() * 6), wait: 0 }; if (this.o.c === this.lastc) this.o.c = (this.o.c + 1) % 6; this.lastc = this.o.c; this.items = []; this.w = 0; this.shown = 0; this.phase = 'in'; this.pt = 0; $('order').classList.remove('on'); $('meats').querySelectorAll('button').forEach(b => b.classList.remove('want')); if (first) this.pt = -.4; },
  add(i, small) {
    if (this.phase !== 'order' || this.pause) return; const m = MEAT[i], g = Math.max(2, Math.round(small ? m.s * (.6 + rnd() * .9) : m.g * (1 + (rnd() + rnd() - 1) * m.v))); if (this.items.length > 60) return; if (this.items.length && this.items[0].i !== i) { UI.toast('ちがうお肉が混ざっちゃう！「戻す」で空にしてね'); SND.beep('ng'); return; }
    const k = this.items.length; this.items.push({ i, g, small, x: (rnd() - .5) * .52, y: (rnd() - .5) * .30, r: (rnd() - .5) * 1.5, v: Math.floor(rnd() * 4), t: 0, k }); this.w += g; SND.beep('add'); if (navigator.vibrate) navigator.vibrate(8);
  },
  back() { if (this.phase !== 'order' || !this.items.length) return; const q = this.items.pop(); this.w -= q.g; SND.beep('tick'); },
  wrap() {
    if (this.phase !== 'order' || this.pause) return; if (!this.items.length) { UI.toast('まだお肉がのっていないよ'); return; } const o = this.o, e = Math.abs(this.w - o.g) / o.g, same = this.items[0].i === o.m; let k, y = 0, t; this.n++;
    if (!same) { k = 'x'; t = `「${MEAT[o.m].n}」を頼んだのに…`; } else if (e <= .0101) { k = 'p'; y = 200; t = 'ぴったり！！'; } else if (e <= .03) { k = 'g'; y = 100; t = 'いい感じ！'; } else if (e <= .08) { k = 'o'; y = 40; t = 'まあまあ'; } else { k = 'x'; t = this.w > o.g ? 'ちょっと多すぎ…' : 'ちょっと足りない…'; }
    this.res[k]++; if (k === 'p' || k === 'g') this.combo++; else this.combo = 0; this.maxc = Math.max(this.maxc, this.combo); const cb = this.combo >= 3 ? Math.min(100, (this.combo - 2) * 20) : 0; y += y ? cb : 0; this.pay += y; $('jobPay').textContent = fmt(this.pay); this.msg(t, `${fmt(this.w)}g ／ 注文 ${o.g}g${y ? `　+${y}円` : ''}${cb ? `（${this.combo}連続！）` : ''}`, k); SND.beep(k === 'p' ? 'perfect' : k === 'x' ? 'ng' : 'ok'); this.phase = 'out'; this.pt = 0; $('order').textContent = k === 'x' ? '…うーん' : o.t[1];
  },
  msg(a, b, k) { const e = $('jobMsg'); e.className = 'k-' + k; e.innerHTML = `<b>${a}</b><small>${b}</small>`; void e.offsetWidth; e.classList.add('on'); },
  layout() { const c = $('jobCv'), W = innerWidth, H = innerHeight, d = Math.min(2, devicePixelRatio || 1); c.width = W * d; c.height = H * d; this.d = d; const p = H > W; this.key_ = p ? 'p' : 'l'; const im = this.im[this.key_]; if (!im) return; const s = Math.max(W / im.width, H / im.height); this.s = s; this.ox = (W - im.width * s) / 2; this.oy = p ? (H - im.height * s) * .55 : (H - im.height * s) * .6;
    /* 背の低い横画面：はかりの皿が操作ボタンに隠れない位置へずらす */
    const J = this.J[this.key_]; this.low = !p && this.oy + (J.lcd[1] + J.lcd[3]) * s > H - 70; if (this.low) this.oy = Math.min(0, H - 84 - (J.pan[1] + J.pan[2] * .24) * s); },
  pt_(x, y) { return [this.ox + x * this.s, this.oy + y * this.s]; },
  update(dt) {
    if (!this.on) return; if (!this.pause) { this.pt += dt; if (this.phase !== 'ready') this.left -= dt; }
    if (this.phase === 'in' && this.pt > .55) { this.phase = 'order'; const o = this.o; const e = $('order'); e.innerHTML = o.t[0].replace('{m}', `<b>${MEAT[o.m].n}</b>`).replace('{g}', `<b>${o.g}</b>`); e.classList.add('on'); $('meats').children[o.m].classList.add('want'); }
    if (this.phase === 'out' && this.pt > 1.05) this.next(); if (this.hold && this.phase === 'order') { this.ht -= dt; if (this.ht <= 0) { this.ht = .15; this.add(this.hold.i, this.hold.s); } }
    this.shown += (this.w - this.shown) * (1 - Math.exp(-dt * 12)); if (Math.abs(this.w - this.shown) < .6) this.shown = this.w; for (const q of this.items) q.t = Math.min(1, q.t + dt * 6); $('jobTime').textContent = Math.max(0, Math.ceil(this.left)); $('jobTime').classList.toggle('low', this.left < 10); this.draw(); if (this.left <= 0 && this.phase !== 'out') this.finish();
  },
  draw() {
    const c = $('jobCv'), g = c.getContext('2d'), im = this.im[this.key_], J = this.J[this.key_], s = this.s; g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight); g.drawImage(im, this.ox, this.oy, im.width * s, im.height * s);
    /* お客さん：カウンターの向こう側だけに描く */
    { const [x, y, h0] = J.cust, h = this.low ? h0 * .84 : h0, a = this.phase === 'in' ? smooth(clamp(this.pt / .5, 0, 1)) : this.phase === 'out' ? 1 - smooth(clamp((this.pt - .6) / .42, 0, 1)) : 1, dir = this.phase === 'out' ? -1 : 1, q = this.pt_(x + (1 - a) * dir * h * .7, y), hh = h * s, ww = hh * 512 / 640; g.save(); g.beginPath(); g.rect(0, 0, innerWidth, this.pt_(0, J.edge)[1]); g.clip(); g.globalAlpha = clamp(a * 2, 0, 1); const b = Math.sin(performance.now() / 700) * 2; g.drawImage(this.im.c, (this.o.c % 3) * 512, Math.floor(this.o.c / 3) * 640, 512, 640, q[0] - ww / 2, q[1] - hh + b, ww, hh); g.restore(); }
    /* お肉 */
    { const [x, y, w] = J.pan, [px, py] = this.pt_(x, y), pw = w * s; for (const q of this.items) { const e = 1 - Math.pow(1 - q.t, 3), z = MEAT[q.i].z * (q.small ? .5 : 1) * pw, up = Math.min(q.k, 26) * pw * .0085; g.save(); g.translate(px + q.x * pw * .62, py + q.y * pw * .34 - up - (1 - e) * 60); g.rotate(q.r * .45); g.globalAlpha = e; g.drawImage(this.im.m, q.v * 320, q.i * 240, 320, 240, -z / 2, -z * .375, z, z * .75); g.restore(); } }
    { let [x, y, w, h] = J.lcd; if (this.low) { x = J.pan[0] + J.pan[2] * .66; y = J.pan[1] - 60; w = 250; h = 92; } const [px, py] = this.pt_(x, y); g.fillStyle = '#0c1f12'; g.fillRect(px, py, w * s, h * s); g.fillStyle = '#6cff9a'; g.shadowColor = '#3cff7a'; g.shadowBlur = 8 * s; g.textAlign = 'right'; g.textBaseline = 'middle'; g.font = `bold ${h * s * .66}px DSEG, monospace`; g.fillText(Math.round(this.shown), px + w * s * .84, py + h * s * .53); g.shadowBlur = 0; g.font = `bold ${h * s * .42}px sans-serif`; g.fillText('g', px + w * s * .96, py + h * s * .62); g.textBaseline = 'alphabetic'; }
  },
  key(e) { if (this.pause || e.repeat && e.code !== 'Space') return; const n = +e.key; if (n >= 1 && n <= 5) this.add(n - 1); else if (e.code === 'KeyS' && this.phase === 'order') this.add(this.items.length ? this.items[0].i : this.o.m, true); else if (e.code === 'Backspace' || e.code === 'KeyZ') { e.preventDefault(); this.back(); } else if (e.code === 'Enter') { e.preventDefault(); this.wrap(); } },
  finish() {
    this.on = false; this.hold = null; const good = this.res.p + this.res.g + this.res.o, base = good >= 3 ? 4400 : good >= 1 ? 3300 : 2200, tot = base + this.pay; const nb = tot > S.jobBest && S.jobBest > 0; S.jobBest = Math.max(S.jobBest, tot); S.cash += tot; S.worked += tot; S.worktotal += tot; HALL.advance(240); store(); SND.beep('cash');
    UI.modal('おつかれさま！', `<div class="big">+${fmt(tot)}<small>円</small></div><dl class="kv"><div><dt>基本給（4時間）</dt><dd>${fmt(base)}円</dd></div><div><dt>ボーナス</dt><dd>${fmt(this.pay)}円</dd></div><div><dt>ぴったり</dt><dd>${this.res.p}人</dd></div><div><dt>いい感じ／まあまあ</dt><dd>${this.res.g}／${this.res.o}人</dd></div><div><dt>まちがい</dt><dd>${this.res.x}人</dd></div><div><dt>最高連続</dt><dd>${this.maxc}人</dd></div></dl>${nb ? '<p class="gold">自己ベスト更新！</p>' : ''}<p class="sub">いまの時刻は ${timeStr(S.min)}</p>`, [['バイトを終える', () => UI.home()]], () => UI.home());
  }
};
function bindJob() {
  const dn = (i, s) => { JOB.add(i, s); JOB.hold = { i, s }; JOB.ht = .42; }, up = () => { JOB.hold = null; }; $('meats').addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b) { e.preventDefault(); dn(+b.dataset.i, false); } }); $('jbSmall').addEventListener('pointerdown', (e) => { e.preventDefault(); if (JOB.o) dn(JOB.items.length ? JOB.items[0].i : JOB.o.m, true); }); $('jbBack').addEventListener('click', () => JOB.back()); $('jbWrap').addEventListener('click', () => JOB.wrap()); for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, up);
}

/* ============================================================
 * 11. 画面（ホーム・メニュー・交換・データ）
 * ============================================================ */
const graphSVG = (a, w, h) => { const v = a.length > 1 ? a : [0, 0], mx = Math.max(500, ...v.map(Math.abs)) * 1.1, X = (i) => i / (v.length - 1) * w, Y = (q) => h / 2 - q / mx * h / 2, l = v[v.length - 1]; return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="gr"><rect width="${w}" height="${h}" fill="#0a0f1c"/><line x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}" stroke="#5a6680" stroke-width="1"/><polyline fill="none" stroke="${l >= 0 ? '#ffb14a' : '#5ab8ff'}" stroke-width="2" vector-effect="non-scaling-stroke" points="${v.map((q, i) => X(i).toFixed(1) + ',' + Y(q).toFixed(1)).join(' ')}"/></svg><div class="grl"><span>+${fmt(mx)}</span><span>-${fmt(mx)}</span></div>`; };
const UI = {
  open: false, onx: null,
  modal(t, html, btns, onx) { $('mT').textContent = t; $('mB').innerHTML = html; const f = $('mF'); f.innerHTML = ''; (btns || []).forEach(([l, fn, c], i) => { const b = document.createElement('button'); b.textContent = l; b.className = c || (i === 0 ? 'pri' : ''); b.onclick = () => { SND.unlock(); SND.beep('ui'); if (fn && fn() === false) return; if (!b.dataset.keep && this.cur === tok) this.close(true); }; f.appendChild(b); }); f.style.display = btns && btns.length ? '' : 'none'; const tok = this.cur = {}; this.onx = onx || null; this.open = true; $('modal').classList.add('on'); $('mB').scrollTop = 0; this.fade(); PLAYER.keys = {}; PLAYER.joy = PLAYER.look = null; PLAYER.jx = PLAYER.jy = 0; stick(null); },
  close(q) { if (!this.open) return; this.open = false; $('modal').classList.remove('on'); const f = this.onx; this.onx = null; if (!q && f) f(); },
  fade() { const b = $('mB'), f = () => b.classList.toggle('more', b.scrollHeight - b.scrollTop - b.clientHeight > 8); b.onscroll = f; requestAnimationFrame(f); },
  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), 2600); },
  tip(t) { const e = $('tip'); e.firstElementChild.textContent = t; e.classList.add('on'); clearTimeout(this.tp); this.tp = setTimeout(() => e.classList.remove('on'), 9000); },
  confirm(t, m, f) { this.modal(t, `<p class="ctr">${m}</p>`, [['はい', f], ['やめる', null, 'sec']]); },
  hud() { const set = (i, v) => { const e = $(i); if (e.textContent !== v) e.textContent = v; }; const t = timeStr(S.min); set('hDay', `${S.day}日目 ${dateStr(S.day)}`); set('hTime', t); set('hCash', fmt(S.cash)); set('hMedal', fmt(S.medal)); set('hB4', fmt(S.b4)); set('hB1', fmt(S.b1)); $('hB4').parentElement.style.display = S.b4 ? '' : 'none'; $('hB1').parentElement.style.display = S.b1 ? '' : 'none'; $('hPrize').parentElement.style.display = S.prize ? '' : 'none'; set('hPrize', fmt(S.prize)); set('sTime', t); set('sCash', fmt(S.cash) + '円'); },

  /* ---- 1日のすごし方 ---- */
  home() {
    MODE = 'home'; document.body.dataset.mode = 'home'; this.close(true); WORLD.drawBoard(); const ev = dayInfo(S.day), nx = dayInfo(S.day + 1), late = S.min >= CLOSE - 15, jobNg = S.min > 1080; $('oDate').textContent = dateStr(S.day); $('oDay').textContent = `${S.day}日目`; $('oTime').textContent = timeStr(S.min); $('oCash').textContent = fmt(S.cash); const st = []; if (S.medal) st.push(`メダル ${fmt(S.medal)}枚`); if (S.b4) st.push(`4円玉 ${fmt(S.b4)}玉`); if (S.b1) st.push(`1円玉 ${fmt(S.b1)}玉`); if (S.prize) st.push(`特殊景品 ${fmt(S.prize)}円ぶん`); $('oStock').textContent = st.length ? '貯玉カード：' + st.join('・') : ''; const e = $('oEv'); e.className = 'lv' + ev.lv; e.innerHTML = `<b>${ev.lv ? '本日 ' + ev.name : '本日は通常営業'}</b><span>${nx.lv ? `明日は「${nx.name}」！` : '明日は通常営業'}</span>`;
    $('bHall').disabled = late; $('bHall').querySelector('small').textContent = late ? '本日の営業は終了しました' : S.min <= OPEN ? '10:00 開店！' : '22:45 まで営業中'; $('bJob').disabled = jobNg; $('bJob').querySelector('small').textContent = jobNg ? '今日のシフトは終わり（18時まで）' : '4時間 4,400円〜'; store();
  },
  async enter() { this.close(true); if (!S.halls || S.rolled !== S.day) { HALL.roll(S.day); S.rolled = S.day; for (let t = OPEN; t < S.min; t += 1) HALL.step(1, t, S.day, true); HALL.step(.5, S.min, S.day); } WORLD.people.dirty = true; $('fade').classList.add('on'); await wait(320); PLAYER.reset(); MODE = 'hall'; document.body.dataset.mode = 'hall'; this.hud(); HALL.ms.forEach(m => { m.dirty = true; }); WORLD.lampT = 0; $('fade').classList.remove('on'); SND.beep('door'); if (!S.seen.hall) { S.seen.hall = 1; setTimeout(() => this.tip(matchMedia('(pointer:coarse)').matches ? '左側をドラッグで歩く・右側をドラッグで見回す。台に近づくと「座る」が出るよ' : 'WASDで歩く・ドラッグで見回す・Eで決定。台に近づくと「座る」が出るよ'), 700); } },
  async goHome() { store(); $('fade').classList.add('on'); await wait(320); PLAYER.reset(); this.home(); $('fade').classList.remove('on'); },
  sleep() {
    const go = async () => { $('fade').classList.add('on'); await wait(400); if (S.rolled === S.day) { for (let t = S.min; t < CLOSE; t += 1) HALL.step(1, t, S.day, true); } else { HALL.roll(S.day); for (let t = OPEN; t < CLOSE; t += 2) HALL.step(2, t, S.day, true); } HALL.closeDay(S.day);
      const a = assets(), df = a - S.dayStart, pl = df - S.worked; S.log.unshift({ day: S.day, play: pl, work: S.worked, total: a }); S.log.length = Math.min(S.log.length, 60); S.best = Math.max(S.best, a); const w = S.worked; S.day++; S.min = OPEN; S.dayStart = a; S.worked = 0; S.rolled = 0; HALL.acc = 0; this.home(); $('fade').classList.remove('on'); const nx = dayInfo(S.day); this.modal(`${S.day - 1}日目の結果`, `<div class="big ${pl >= 0 ? 'plus' : 'minus'}"><i>ホールの収支</i>${sgn(pl)}<small>円</small></div><dl class="kv"><div><dt>バイト代</dt><dd>+${fmt(w)}円</dd></div><div><dt>いまの資産（貯玉こみ）</dt><dd>${fmt(a)}円</dd></div></dl>${nx.lv ? `<p class="gold">今日は「${nx.name}」！ 朝から行こう</p>` : ''}`, [['新しい朝へ', null]]); };
    if (S.min < CLOSE - 60) this.confirm('今日はもう寝る？', `まだ ${timeStr(S.min)} です。次の日の朝10時まで進みます。`, () => { go(); }); else go();
  },
  /* 閉店 */
  closing() { if (this.cl) return; this.cl = true; if (SEAT.m) { if (SEAT.br && !SEAT.br.canLeave().ok) { this.cl = false; return; } SEAT.leave(true); } SND.beep('door'); this.modal('蛍の光…', '<p class="ctr">本日の営業は終了しました。<br>ご来店ありがとうございました！</p><p class="sub ctr">貯玉カードの中身は、次の日も使えます。</p>', [['店を出る', () => { this.cl = false; this.goHome(); }]], () => { this.cl = false; this.goHome(); }); },

  /* ---- 交換 ---- */
  counter() {
    const rows = [['medal', 'メダル', '枚', '4.7枚'], ['b4', '4円パチンコの玉', '玉', '25.5玉'], ['b1', '1円パチンコの玉', '玉', '102玉']].filter(r => S[r[0]] > 0); const tot = rows.reduce((a, r) => a + exYen(r[0], S[r[0]]), 0);
    if (!rows.length) { this.modal('景品カウンター', '<p class="ctr">「いらっしゃいませ！<br>メダルや玉を景品に交換できますよ」</p><p class="sub ctr">いまは持ちメダル・持ち玉がありません</p>', [['とじる', null]]); return; }
    this.modal('景品カウンター', `<p class="ctr">「ありがとうございます！ 特殊景品に交換しますね」</p><dl class="kv">${rows.map(r => `<div><dt>${r[1]} <b>${fmt(S[r[0]])}</b>${r[2]}<small>（100円＝${r[3]}）</small></dt><dd>${fmt(exYen(r[0], S[r[0]]))}円ぶん</dd></div>`).join('')}</dl><div class="big">${fmt(tot)}<small>円ぶん</small></div><p class="sub ctr">100円に満たない分はカードに残ります。景品は、店を出て右の<b>景品交換所</b>で現金にできます。</p>`, [['全部交換する', () => { if (tot <= 0) { this.toast('100円ぶんに足りません'); return; } for (const r of rows) { const k = r[0], y = exYen(k, S[k]); S[k] = Math.max(0, Math.floor(S[k] - y / 100 * EX[k] + 1e-6)); S.prize += y; } HALL.advance(2); this.hud(); store(); SND.beep('ok'); setTimeout(() => this.toast(`特殊景品（${fmt(tot)}円ぶん）を受け取った！ 外の交換所へ`), 50); }], ['やめる', null, 'sec']]);
  },
  exchange() { if (!S.prize) { this.modal('景品交換所', '<p class="ctr">「特殊景品を出してください」</p><p class="sub ctr">店内の景品カウンターで、メダルや玉を特殊景品に換えてから来よう</p>', [['とじる', null]]); return; } const y = S.prize; this.modal('景品交換所', `<p class="ctr">「はい、確認しました」</p><div class="big plus">${fmt(y)}<small>円</small></div>`, [['現金を受け取る', () => { S.cash += y; S.prize = 0; HALL.advance(1); this.hud(); store(); SND.beep('cash'); setTimeout(() => this.toast(`${fmt(y)}円を受け取った！`), 50); }], ['やめる', null, 'sec']]); },
  event() { const a = [0, 1, 2, 3, 4, 5, 6].map(i => [S.day + i, dayInfo(S.day + i)]); this.modal('クロードからのお知らせ', `<ul class="cal">${a.map(([d, e]) => `<li class="lv${e.lv}"><b>${dateStr(d)}</b><span>${e.name}</span></li>`).join('')}</ul><p class="sub">7のつく日とゾロ目の日は、高い設定と甘い釘が増えます。機種イベントの日は、その機種がねらい目。</p>`, [['とじる', null]]); },

  /* ---- 台データ ---- */
  machine(m) {
    const T = TYPES[m.type], h = m.hist.slice(-10).reverse(), sl = T.slot; const tile = (l, v, c) => `<div><small>${l}</small><b class="${c || ''}">${v}</b></div>`;
    this.modal(`${m.id}番台　${T.short}`, `<div class="tiles">${sl ? tile('BIG', m.bb, 'r') + tile('REG', m.rb, 'y') : tile('大当り', m.bb, 'r')}${tile('総回転', fmt(m.g))}${tile('スタート', m.since, 'g')}${sl ? tile('BIG確率', m.bb ? '1/' + Math.round(m.g / m.bb) : '---') + tile('REG確率', m.rb ? '1/' + Math.round(m.g / m.rb) : '---') : ''}${tile('合成', probStr(m))}</div><div class="grw">${graphSVG(m.graph.concat([Math.round(m.diff)]), 300, 90)}</div>
      <h4>当たり履歴（新しい順）</h4><div class="hist">${h.length ? h.map(x => `<span class="${x.t}">${sl ? (x.t === 'BB' ? 'BIG' : 'REG') : '当'}<b>${x.g}</b></span>`).join('') : '<em>まだありません</em>'}</div><h4>過去のデータ</h4><table><tr><th></th><th>${sl ? 'BIG' : '大当り'}</th>${sl ? '<th>REG</th>' : ''}<th>総回転</th><th>差${sl ? '枚' : '玉'}</th></tr>${m.log.map((l, i) => `<tr><td>${i + 1}日前</td><td>${l.bb}</td>${sl ? `<td>${l.rb}</td>` : ''}<td>${fmt(l.g)}</td><td class="${l.diff >= 0 ? 'plus' : 'minus'}">${sgn(l.diff)}</td></tr>`).join('')}</table>`, MODE === 'hall' ? [[m.occ ? 'ほかのお客さんが遊技中' : 'この台に座る', () => { if (m.occ) return false; const near = Math.hypot(m.x + m.d * .9 - PLAYER.x, m.z - PLAYER.z) < 3.4; if (!near) { this.toast('台の近くまで行ってから座ろう'); return; } setTimeout(() => SEAT.sit(m), 0); }, m.occ ? 'dis' : 'pri'], ['とじる', null, 'sec']] : [['とじる', null]]);
  },
  allData(tab) { tab = tab || 'aime'; const G = { aime: 'ネオアイム', gogo: 'ゴーゴー3', funky2: 'ファンキー2', god: 'ゴッド', ryu: '龍哮' }, l = HALL.ms.filter(m => tab === 'ryu' ? !TYPES[m.type].slot : m.type === tab), sl = tab !== 'ryu'; this.modal('台データ端末', `<div class="tabs">${Object.entries(G).map(([k, v]) => `<button data-k="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div><table class="all"><tr><th>台</th><th>${sl ? 'BIG' : '大当り'}</th>${sl ? '<th>REG</th>' : ''}<th>総回転</th><th>合成</th><th>昨日</th></tr>${l.map(m => `<tr data-id="${m.id}"><td><b>${m.id}</b>${m.occ ? '<i>●</i>' : ''}</td><td>${m.bb}</td>${sl ? `<td>${m.rb}</td>` : ''}<td>${fmt(m.g)}</td><td>${probStr(m)}</td><td class="${(m.log[0] || { diff: 0 }).diff >= 0 ? 'plus' : 'minus'}">${sgn((m.log[0] || { diff: 0 }).diff)}</td></tr>`).join('')}</table><p class="sub">● は遊技中。行をタップすると、くわしいデータが見られます</p>`, [['とじる', null]]); $('mB').querySelectorAll('.tabs button').forEach(b => { b.onclick = () => this.allData(b.dataset.k); }); $('mB').querySelectorAll('tr[data-id]').forEach(r => { r.onclick = () => this.machine(HALL.by.get(+r.dataset.id)); }); },

  /* ---- メニュー ---- */
  menu() { const h = MODE === 'hall'; this.modal('メニュー', `<div class="list">${h ? '<button id="xHome">今日は帰る（外へ）</button><button id="xData">全台のデータ</button>' : ''}<button id="xLog">収支の記録</button><button id="xHow">遊び方</button><button id="xSet">設定</button>${h ? '' : '<button id="xNews">更新履歴</button>'}</div>`, [['とじる', null, 'sec']]); const on = (i, f) => { const e = $(i); if (e) e.onclick = () => { SND.beep('ui'); f(); }; }; on('xHome', () => { this.close(true); this.goHome(); }); on('xData', () => this.allData()); on('xLog', () => this.log()); on('xHow', () => this.how()); on('xSet', () => this.settings()); on('xNews', () => this.news()); },
  log() { const p = S.log.reduce((a, l) => a + l.play, 0), w = S.log.reduce((a, l) => a + l.work, 0), g = [0]; S.log.slice().reverse().forEach(l => g.push(g[g.length - 1] + l.play)); this.modal('収支の記録', `<div class="tiles"><div><small>ホール収支（通算）</small><b class="${p >= 0 ? 'plus' : 'minus'}">${sgn(p)}</b></div><div><small>バイト代（通算）</small><b>${fmt(w)}</b></div><div><small>最高資産</small><b>${fmt(Math.max(S.best, assets()))}</b></div></div><div class="grw">${graphSVG(g, 300, 90)}</div><table><tr><th>日</th><th>ホール</th><th>バイト</th><th>資産</th></tr>${S.log.slice(0, 30).map(l => `<tr><td>${dateStr(l.day)}</td><td class="${l.play >= 0 ? 'plus' : 'minus'}">${sgn(l.play)}</td><td>${l.work ? '+' + fmt(l.work) : '-'}</td><td>${fmt(l.total)}</td></tr>`).join('') || '<tr><td colspan="4">まだ記録がありません</td></tr>'}</table>`, [['とじる', null]]); },
  how() { this.modal('遊び方', `<h4>目的</h4><p>バイトで軍資金を稼いで、ホール「クロード」で良い台を見つけよう。終わりのないエンドレスモードです。</p><h4>1日の流れ</h4><ul class="how"><li>朝10時に開店、22:45に閉店</li><li>バイトは4時間。終わってから店に行ってもOK</li><li>寝ると次の日。台の設定も入れかわります</li></ul><h4>店内の操作</h4><ul class="how"><li><b>スマホ</b>：左側をドラッグで歩く／右側をドラッグで見回す／台をタップでデータ</li><li><b>PC</b>：WASD・矢印で歩く／ドラッグで見回す／Eで決定／Escでメニュー</li></ul><h4>台選びのコツ</h4><ul class="how"><li><b>ジャグラー</b>は設定1〜6。高い設定ほど、とくに<b>REGが軽い</b></li><li><b>龍哮</b>は台ごとに釘がちがう。1,000円で何回まわるかを見よう</li><li>データランプ・台データ端末・過去3日のグラフがヒント</li><li><b>7のつく日・ゾロ目の日</b>は期待できる</li></ul><h4>レート</h4><table><tr><th></th><th>貸出</th><th>交換</th></tr><tr><td>スロット</td><td>1,000円 46枚</td><td>4.7枚=100円</td></tr><tr><td>4円パチンコ</td><td>500円 125玉</td><td>25.5玉=100円</td></tr><tr><td>1円パチンコ</td><td>200円 200玉</td><td>102玉=100円</td></tr></table><h4>換金</h4><p>店内の<b>景品カウンター</b>で特殊景品に換えて、店の外の<b>景品交換所</b>で現金に。</p><p class="sub">ゲーム内のお金はすべて架空のもので、本物のお金は一切かかりません。</p>`, [['とじる', null]]); },
  settings() { const s = S.set; this.modal('設定', `<label class="row">店内の音<input type="range" id="sB" min="0" max="100" value="${s.bgm * 100}"></label><label class="row">効果音<input type="range" id="sS" min="0" max="100" value="${s.se * 100}"></label><label class="row">見回す速さ<input type="range" id="sL" min="40" max="220" value="${s.sens * 100}"></label><label class="row">上下の視点を逆にする<input type="checkbox" id="sI" ${s.invert ? 'checked' : ''}></label><div class="row">画質<span class="seg" id="sQ">${[['auto', '自動'], ['high', '高'], ['mid', '中'], ['low', '軽い']].map(q => `<button data-q="${q[0]}" class="${s.quality === q[0] ? 'on' : ''}">${q[1]}</button>`).join('')}</span></div><p class="sub">台の音量は、座った時に台のメニューから変えられます。</p><button class="danger" id="sR">最初からやり直す（データを消す）</button>`, [['とじる', null]]); $('sB').oninput = (e) => { s.bgm = e.target.value / 100; SND.vol(); }; $('sS').oninput = (e) => { s.se = e.target.value / 100; SND.vol(); }; $('sS').onchange = () => SND.beep('ok'); $('sL').oninput = (e) => { s.sens = e.target.value / 100; }; $('sI').onchange = (e) => { s.invert = e.target.checked; }; $('sQ').querySelectorAll('button').forEach(b => { b.onclick = () => { s.quality = b.dataset.q; WORLD.setQuality(); $('sQ').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); store(); }; }); $('sR').onclick = () => { const b = $('sR'); if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'もう一度押すと、全部消えます'; return; } saveLock = true; try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* 無視 */ } location.reload(); }; },
  news() { this.modal('更新履歴', '<h4>v1.0.0</h4><ul class="how"><li>ホール「クロード」グランドオープン！</li><li>ジャグラー4機種40台＋e 龍哮10台</li><li>精肉店のバイト、イベント日、台データ、景品交換</li></ul>', [['とじる', null]]); }
};

/* ============================================================
 * 12. 更新ボタン（新しいバージョンがある時だけ出す）
 * ============================================================ */
const UPDATE = {
  async check() { try { const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return; const v = (await r.json()).version; $('btnUpd').classList.toggle('on', !!v && v !== APP_VERSION); } catch (e) { /* 通信できない時は何もしない */ } },
  async go() { store(); const b = $('btnUpd'); b.textContent = '更新中…'; try { await Promise.all(['./index.html', './style.css', './script.js', './version.json', './machines/pre.js', './machines/juggler/index.html', './machines/juggler/bridge.js', './machines/juggler/style.css', './machines/juggler/script.js', './machines/ryukou/index.html', './machines/ryukou/bridge.js', './machines/ryukou/style.css', './machines/ryukou/script.js', './assets/manifest.json'].map(u => fetch(u, { cache: 'reload' }))); } catch (e) { /* そのまま開き直す */ } location.reload(); }
};

/* ============================================================
 * 13. 起動とメインループ
 * ============================================================ */
/* 幅のせまい横画面では、台の画面を広めに作って縮める（右端の切れやボタンの重なりを防ぐ） */
const fitMachine = () => { const e = $('machine'), m = SEAT.m, k = m && innerWidth > innerHeight && innerWidth < 890 ? innerWidth / 890 : 1; if (k === 1) { e.style.width = e.style.height = e.style.transform = ''; return; } const top = parseFloat(getComputedStyle(e).top) || 0; e.style.width = "890px"; e.style.height = (innerHeight - top) / k + 'px'; e.style.transformOrigin = '0 0'; e.style.transform = `scale(${k})`; };
const fixView = () => { fitMachine(); const h = innerHeight; document.documentElement.style.setProperty('--vh', h + 'px'); window.scrollTo(0, 0); if (WORLD.R) WORLD.resize(); if (JOB.im.l) JOB.layout(); if (UI.open) UI.fade(); };
let fvT = []; const refit = () => { fvT.forEach(clearTimeout); fixView(); fvT = [120, 350, 800].map(t => setTimeout(fixView, t)); };
async function boot() {
  const had = loadSave(); fixView(); const msg = (t) => { $('ldM').textContent = t; }, bar = (p) => { $('ldB').style.width = (p * 100).toFixed(1) + '%'; };
  addEventListener('resize', refit); addEventListener('orientationchange', refit); if (window.visualViewport) visualViewport.addEventListener('resize', refit);
  document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault(), { passive: false }); document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !(e.target.closest && e.target.closest('.scr, input[type=range]'))) e.preventDefault(); }, { passive: false }); let lt = 0; document.addEventListener('touchend', e => { const n = Date.now(); if (n - lt < 320 && !(e.target.closest && e.target.closest('button, input, a, label, tr'))) e.preventDefault(); lt = n; }, { passive: false });
  try {
    msg('お店の準備をしています'); const mf = await (await fetch('./assets/manifest.json', { cache: 'no-cache' })).json(); await ASSETS.open(mf.v); await ASSETS.all(mf.files, mf.total, (p) => { bar(p * .86); msg(`素材をダウンロード中 ${Math.round(p * mf.total / 1048576)} / ${Math.round(mf.total / 1048576)}MB`); });
    await Promise.race([Promise.all(['40px "Dela Gothic One"', 'bold 20px DSEG', 'bold 20px Oswald'].map(f => document.fonts.load(f, 'クロド0123開'))), wait(4000)]);
    const L = JSON.parse(await (await ASSETS.get('./assets/hall/layout.json')).text()); HALL.init(L); if (!(had && HALL.restore(S.halls))) { HALL.prehistory(); S.rolled = 0; }
    let q = .88; await WORLD.build((t) => { msg(t); bar(q += .025); }); bar(1);
  } catch (e) { console.error(e); msg('起動できませんでした：' + (e && e.message || e)); $('ldR').style.display = ''; return; }
  bindPlayer(); bindJob(); const clk = (i, f) => { $(i).addEventListener('click', () => { SND.unlock(); SND.beep('ui'); f(); }); };
  clk('btnStart', () => { $('title').classList.add('off'); UI.home(); }); clk('bHall', () => UI.enter()); clk('bJob', () => JOB.start()); clk('bSleep', () => UI.sleep()); clk('bMenu', () => UI.menu()); clk('hMenu', () => UI.menu()); clk('tHow', () => UI.how()); clk('tSet', () => UI.settings()); clk('tNews', () => UI.news()); clk('mX', () => UI.close()); clk('pA', () => FOCUS.act()); clk('pB', () => { if (FOCUS.cur && FOCUS.cur.m) UI.machine(FOCUS.cur.m); }); clk('btnLeave', () => SEAT.ask()); clk('btnSData', () => { if (SEAT.m) { SEAT.sync(); UI.machine(SEAT.m); } }); clk('btnUpd', () => UPDATE.go()); $('tip').addEventListener('click', () => $('tip').classList.remove('on')); $('ldR').onclick = () => location.reload();
  clk('btnAuto', () => { const b = SEAT.br; if (!b || !b.auto) return; const n = b.autoOn, nx = n === 0 ? 1 : n === 1 ? 2 : n === 2 ? 3 : n === 3 ? 5 : 0; b.auto(nx); SEAT.label(); }); $('modal').addEventListener('click', (e) => { if (e.target === $('modal')) UI.close(); });
  document.addEventListener('pointerdown', () => SND.unlock(), { passive: true }); document.addEventListener('touchend', () => SND.unlock(), { passive: true });
  const back = () => { if (document.hidden) { store(); if (SND.ctx) SND.ctx.suspend().catch(() => {}); } else { last = performance.now(); if (SND.ctx) SND.ctx.resume().catch(() => {}); if (SEAT.br) SEAT.br.resume(); refit(); UPDATE.check(); } }; document.addEventListener('visibilitychange', back); addEventListener('pagehide', store);
  $('tVer').textContent = 'v' + APP_VERSION; $('btnStart').firstElementChild.textContent = had && (S.day > 1 || S.min > OPEN || S.worktotal) ? 'つづきから' : 'はじめる'; $('tSub').textContent = had && S.day > 1 ? `${S.day}日目 ／ 所持金 ${fmt(S.cash)}円` : ''; MODE = 'title'; document.body.dataset.mode = 'title'; WORLD.drawBoard(); if (S.rolled !== S.day) { const k = S.min; HALL.roll(S.day); S.rolled = S.day; for (let t = OPEN; t < k; t++) HALL.step(1, t, S.day, true); HALL.step(.5, Math.max(k, OPEN + 1), S.day); } WORLD.people.dirty = true; $('loading').classList.add('off'); setTimeout(() => $('loading').remove(), 800); UPDATE.check(); last = performance.now(); requestAnimationFrame(loop);
}
let last = 0, frozen = 0;
function loop(t) {
  requestAnimationFrame(loop); let dt = (t - last) / 1000; last = t; if (!(dt > 0)) return; dt = Math.min(dt, .1); uni.time.value += dt; uni.day.value = MODE === 'title' ? 0 : WORLD.dayLight(); SND.update(dt); if (MODE === 'job') { JOB.update(dt); return; }
  if (MODE === 'hall' && S.min >= CLOSE && !UI.cl) UI.closing(); if (MODE === 'seat' && S.min >= CLOSE && SEAT.br && !UI.cl) UI.closing();
  if (MODE === 'hall') { if (!UI.open) { PLAYER.update(dt); FOCUS.update(dt); } if ((HALL.hu = (HALL.hu || 0) - dt) < 0) { HALL.hu = .3; UI.hud(); } }
  /* 座っている間は、後ろの店内は止め絵にして台に力を回す */
  if (MODE === 'seat') { SEAT.label(); SEAT.camUpdate(dt); if (SEAT.blur > 0 && !SEAT.busy) { if (frozen > 2) return; frozen++; } else frozen = 0; } else frozen = 0;
  const C = WORLD.cam, port = innerWidth < innerHeight; let fv = port ? 74 : 60;
  if (MODE === 'title') { const a = uni.time.value * .10; fv = port ? 66 : 52; C.position.set(-1.9 + Math.sin(a) * .22, 1.42 + Math.sin(a * .7) * .05, 4.6 - (Math.sin(a * .5) * .5 + .5) * 2.2); C.rotation.set(-.03, Math.sin(a * .8) * .10, 0, 'YXZ'); }
  else if (MODE === 'home') { const a = uni.time.value * .07; fv = port ? 78 : 56; C.position.set((port ? .5 : 2.6) + Math.sin(a) * .5, 1.6, port ? 17.6 : 16.6); C.rotation.set(port ? .02 : .10, Math.sin(a) * .03 + (port ? 0 : .16), 0, 'YXZ'); }
  if (Math.abs(C.fov - fv) > .1) { C.fov = lerp(C.fov, fv, MODE === 'hall' ? .15 : 1); C.updateProjectionMatrix(); }
  if (WORLD.people.dirty) WORLD.seatPeople(); const D = WORLD.L.door, near = MODE === 'hall' && Math.abs(PLAYER.z - D.z) < 2.3 && PLAYER.x > D.x0 - 1 && PLAYER.x < D.x1 + 1, dk = WORLD.doorK; WORLD.doorK = clamp(dk + (near ? dt * 2.2 : -dt * 1.6), 0, 1); if (dk === 0 && WORLD.doorK > 0) SND.beep('door'); if (dk !== WORLD.doorK) WORLD.dr.forEach(p => { p.position.x = p.userData.x + p.userData.s * smooth(WORLD.doorK) * (WORLD.doorW - .1); });
  { const m = MODE === 'hall' && FOCUS.cur && FOCUS.cur.m, f = uni.focus.value, on = m && m.occ && Math.hypot(PLAYER.x - m.x, PLAYER.z - m.z) < 1.9; if (on) { if (Math.hypot(f.x - m.cx, f.y - m.z) > .1) f.z = 0; f.x = m.cx + m.d * .015; f.y = m.z; } f.z = clamp(f.z + (on ? dt : -dt) * 4, 0, 1); }
  WORLD.anim(dt, uni.time.value); WORLD.walkers(dt, MODE === 'hall' ? PLAYER.x : 99, PLAYER.z); WORLD.updateLamps(dt); WORLD.render(MODE === 'seat' && !SEAT.busy ? 1 : 0); if (MODE !== 'title') WORLD.watch(dt); else WORLD.fps.cool = 2;
}
window.__PL = { get S() { return S; }, HALL, WORLD, PLAYER, UI, SEAT, JOB, FOCUS, SND, uni, get mode() { return MODE; }, set mode(v) { MODE = v; document.body.dataset.mode = v; }, dayInfo };
boot();
