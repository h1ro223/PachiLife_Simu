/* ============================================================
 * パチライフ ～ホール クロード～   made by hiro/ヒロ  https://github.com/h1ro223
 *   外部ライブラリ: Three.js r170（描画のみ。index.html の importmap で読み込み）
 *   台: machines/juggler（ジャグラーシミュレーター）・machines/ryukou（e 龍哮）
 *   人のモデル: MakeHuman の素体（CC0）から作成
 * ============================================================ */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const APP_VERSION = '1.22.3';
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
    set: [[273.1, 439.8, 6.02], [269.7, 399.6, 6.02], [269.7, 331.0, 6.02], [259.0, 315.1, 6.02], [259.0, 255.0, 6.02], [255.0, 255.0, 5.78]], small: [7.298, 38.1, 1092.3] },
  gogo:   { name: 'ゴーゴージャグラー3', short: 'ゴーゴー3', slot: true, k: 1, led: 0xff2f8c, frame: 0xc0206e, bbPay: 240, rbPay: 96,
    set: [[259.0, 354.2, 6.25], [258.0, 332.7, 6.20], [257.0, 306.2, 6.15], [254.0, 268.6, 6.07], [247.3, 247.3, 6.00], [234.9, 234.9, 5.92]], small: [7.298, 38.1, 1092.3] },
  funky2: { name: 'ファンキージャグラー2', short: 'ファンキー2', slot: true, k: 2, led: 0xff8a1e, frame: 0x24242c, bbPay: 240, rbPay: 96,
    set: [[266.4, 439.8, 5.94], [259.0, 407.1, 5.92], [256.0, 366.1, 5.90], [249.2, 322.8, 5.83], [240.1, 299.3, 5.80], [219.9, 262.1, 5.70]], small: [7.298, 38.1, 1092.3] },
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

const MORNING = 540, OPEN = 600, CLOSE = 1365;   // 起きる 9:00 / 開店 10:00 / 閉店 22:45（分）
const RATE = 1 / 3;                         // ゲームの1分 = 現実の3秒
/* 1,000円（250玉）で回る回数。玉の物理を14,000発ずつ計算して測った値。損得の境目は約14.8回 */
const NAILS = { sweet: { rot: 18.3 }, normal: { rot: 14.9 }, tight: { rot: 12.2 } };
const DOW = '日月火水木金土';
const dateOf = (day) => new Date(2027, 3, day);   // 1日目 = 4月1日
const dateStr = (day) => { const d = dateOf(day); return `${d.getMonth() + 1}月${d.getDate()}日(${DOW[d.getDay()]})`; };
const timeStr = (m) => `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`;

/* その日のイベント。
     base: 店全体の設定の入れ方（0 ふだん / 1 少し強い / 2 強い）  crowd: 人の多さ（0〜2）  show: 店の看板と抽選で知らせるか
     来店の人・雑誌の名前は、すべて架空。7のつく日とゾロ目の日は、知らせのない「隠れた強い日」 */
const STARV = 7777777;                      // 来店した演者の見た目の番号
const GUEST = { star: ['レバー小町', 'ペカ山ヒカリ', 'リール番長', '七瀬ベルカ'], mag: ['月刊ペカペカ通信', '週刊ハナビラ', 'ドル箱マガジン'], pro: ['目押しのゲンゾウ', 'データ派・三枚がけ', '朝イチのトメさん'] };
function dayInfo(day) {
  const d = dateOf(day), n = d.getDate(), r = seeded(S.seed + day * 977), E = (o) => Object.assign({ base: 0, crowd: 0, show: true }, o);
  if (n % 10 === 7 || n === 11 || n === 22) return E({ k: 'hid', base: 2, crowd: 2, show: false, name: '', text: '' });
  const q = r();
  if (q < .08) { const t = pick(['aime', 'gogo', 'funky2', 'ryu4'], r), w = pick(GUEST.star, r); return E({ k: 'star', crowd: 2, type: t, who: w, name: `${w} 来店`, text: `人気演者「${w}」が\n${TYPES[t].slot ? TYPES[t].short : 'e 龍哮'}を打ちます！`, hint: '演者が打つ機種に、注目が集まる日です。' }); }
  if (q < .15) { const w = pick(GUEST.mag, r); return E({ k: 'mag', crowd: 1, end: Math.floor(r() * 10), who: w, name: `${w} 取材`, text: `「${w}」の取材日\nカギは台番号の末尾…？`, hint: '台番号の下1けたに、何かが隠れているかも。' }); }
  if (q < .21) { const w = pick(GUEST.pro, r); return E({ k: 'pro', base: 1, who: w, name: `${w} 来店`, text: `実戦ライター\n「${w}」が来店！`, hint: '人はあまり増えない、ねらい目の日です。' }); }
  if (q < .27) return E({ k: 'boss', crowd: 1, name: '店長おすすめの日', text: '店長がえらんだ\n「並び」を探せ！', hint: '強い台は、となり同士に並んでいるかも。' });
  return E({ k: '', show: false, name: '', text: '' });
}

/* ============================================================
 * 03. セーブ
 * ============================================================ */
const freshSave = () => ({
  v: 1, seed: (Math.random() * 1e9) | 0, day: 1, min: MORNING, hp: 100, tick: null, cash: 5000, medal: 0, b4: 0, b1: 0, prize: 0,
  dayStart: 5000, worked: 0, worktotal: 0, playtotal: 0, best: 0, log: [], halls: null, rolled: 0, begun: 0, volUp: 1, held: 0, jug: null, ryu: null, seen: {}, jobBest: 0, guide: 0, guideR: 0,
  set: { mus: 0.5, bgm: 0.5, se: 0.7, sens: 1, quality: 'auto', invert: false, pa: true, paVol: 1 }
});
/* 台ごとの設定（店の設定画面にまとめてある） */
const JSET = { msgBarOn: false, gogo1Bet: false, easyLever: false, autoCredit: false, bgmOn: true, seOn: true, bgmVol: .85, seVol: .7, autoStopPeka: false };
const RSET = { bgm: .7, se: .8, zoom: true, senbare: true, reba: true, power: 38, autoLend: false, guide: true, flash: true };
let S = freshSave();
function loadSave() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY)); if (!d || typeof d !== 'object') return false; const b = freshSave();
    for (const k in b) if (d[k] !== undefined && d[k] !== null && (b[k] === null || typeof d[k] === typeof b[k])) b[k] = d[k];
    b.set = Object.assign(freshSave().set, d.set && typeof d.set === 'object' ? d.set : {});
    if (!(b.hp >= 0 && b.hp <= 100)) b.hp = 100; for (const k of ['day', 'min', 'cash', 'medal', 'b4', 'b1', 'prize', 'dayStart', 'worked', 'held']) if (!Number.isFinite(b[k]) || b[k] < 0) b[k] = freshSave()[k];
    b.day = Math.max(1, Math.floor(b.day)); if (!Array.isArray(b.log)) b.log = []; if (b.halls && !Array.isArray(b.halls)) b.halls = null;
    /* v1.4.0：ジャグラーの標準の音量を大きくした。前の小さい値が残っている人も、1回だけ引き上げる（0とオフはそのまま） */
    if (!d.volUp && b.jug) for (const k of ['bgmVol', 'seVol']) if (b.jug[k] > 0) b.jug[k] = Math.max(b.jug[k], JSET[k]);
    if (d.guide === undefined && b.jug) b.guide = 1;   // ジャグラーを打ったことがある人には、はじめての案内を出さない
    /* 一時離席したまま閉じた時は、台に残したクレジットを手元へ戻す */
    b.medal += Math.floor(b.held); b.held = 0;
    S = b; return true;
  } catch (e) { return false; }
}
let saveLock = false;
function store() { if (saveLock) return; try { S.halls = HALL.dump(); localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* 保存できない環境でも遊べる */ } }
const assets = () => S.cash + S.prize + exYen('medal', S.medal) + exYen('b4', S.b4) + exYen('b1', S.b1);

/* ============================================================
 * 04. ホールの頭脳（設定の配分・お客さんの遊技・台データ）
 * ============================================================ */
/* 打たずに台を見て歩いているお客さんのぶん（3人）。ジャグラーで打つ人数から引く */
const WALKIN = 3 / 50;
const HALL = {
  ms: [], by: new Map(), acc: 0,
  init(layout) { this.ms = layout.machines.map((m, i) => ({ ...m, i, setting: 1, nail: 'normal', occ: null, ...this.blank(), log: [], save: null })); this.ms.forEach(m => this.by.set(m.id, m)); },
  blank: () => ({ bb: 0, rb: 0, g: 0, since: 0, diff: 0, hist: [], graph: [0], bonus: null, sz: 0, chain: 0, fc: 0, rem: null }),
  /* 掛けた枚数を数えて、3枚で1回転にする（fc: 3枚に満たない端数。ボーナス終了で0に戻る）。返り値は増える回転数 */
  coin(m, n) { const c = (m.fc || 0) + n, k = Math.floor(c / 3); m.fc = c - k * 3; return k; },
  /* 保存：動いている途中のボーナスは「最後まで終わったこと」にして書く（開き直しても数字がずれない） */
  dump() { return this.ms.map(m => { const r = this.rest(m); return { id: m.id, setting: m.setting, nail: m.nail, bb: m.bb + (r.bb || 0), rb: m.rb, g: m.g, since: r.end ? 0 : m.since, diff: Math.round(m.diff + (r.diff || 0)), hist: m.hist.slice(-60), graph: m.graph, sz: m.sz, chain: m.chain, log: m.log, save: r.save || m.save, occ: m.occ, fc: r.end ? 0 : m.fc, rem: m.rem }; }); },
  /* 台の中でまだ終わっていない分（残りの出玉、続きの当たり） */
  rest(m) { const h = m === SEAT.m ? null : m.jg || m.pc; if (h) { const r = h.rest(); if (r) return r; } return m.bonus ? { end: true } : {}; },
  restore(a) { if (!a) return false; let n = 0; for (const d of a) { const m = d && this.by.get(d.id); if (!m) continue; n++; for (const k of ['setting', 'nail', 'bb', 'rb', 'g', 'since', 'diff', 'hist', 'graph', 'sz', 'chain', 'log', 'save', 'occ', 'fc', 'rem']) if (d[k] !== undefined) m[k] = d[k]; if (!(m.fc >= 0 && m.fc < 3)) m.fc = 0; if (m.rem && !['cr', 'bet', 'rep'].every(k => m.rem[k] >= 0)) m.rem = null; if (!(m.setting >= 1 && m.setting <= 6)) m.setting = 1; if (!NAILS[m.nail]) m.nail = 'normal'; if (!Array.isArray(m.graph)) m.graph = [0]; if (!Number.isFinite(m.diff)) m.diff = 0; m.graph = m.graph.map(v => Number.isFinite(v) ? v : 0); /* 前の版の不具合で壊れた差枚は 0 にする */ if (!Array.isArray(m.hist)) m.hist = []; if (!Array.isArray(m.log)) m.log = []; } return n === this.ms.length; },

  /* ---- 朝：設定と釘を決める ---- */
  roll(day) {
    const ev = dayInfo(day), r = seeded(S.seed * 7 + day * 7919);
    const list = []; [[22, 10, 4, 2, 1, 1], [15, 9, 6, 5, 3, 2], [12, 9, 6, 6, 4, 3]][ev.base].forEach((n, i) => { for (let k = 0; k < n; k++) list.push(i + 1); });
    shuffle(list, r); const slots = this.ms.filter(m => TYPES[m.type].slot); slots.forEach((m, i) => { m.setting = list[i]; });
    const good = (m) => { const q = r(); m.setting = q < .14 ? 1 : q < .32 ? 2 : q < .52 ? 3 : q < .74 ? 4 : q < .88 ? 5 : 6; }, row = (k, f) => { const rows = [201, 210, 221, 241], st = pick(rows, r) + Math.floor(r() * 5); for (let i = 0; i < k; i++) { const m = this.by.get(st + i); if (m && TYPES[m.type].slot) f(m); } };
    if (ev.k === 'star' && TYPES[ev.type].slot) slots.filter(m => m.type === ev.type).forEach(good);              // 来店：演者が打つ機種
    if (ev.k === 'mag') slots.filter(m => m.id % 10 === ev.end).forEach(m => { m.setting = r() < .45 ? 6 : r() < .6 ? 5 : 4; });   // 取材：末尾がそろった台
    if (ev.k === 'boss') row(5, m => { m.setting = r() < .4 ? 6 : r() < .6 ? 5 : 4; });                           // 店長おすすめ：並び
    /* 隠れた強い日は「並び」が入ることがある */
    if (ev.k === 'hid' && r() < .55) row(3, m => { m.setting = r() < .5 ? 6 : 5; });
    const boost = ev.base === 2 || ev.type === 'ryu4' || ev.k === 'pro';
    for (const m of this.ms) { if (!TYPES[m.type].slot) { const q = r(); m.nail = boost ? (q < .22 ? 'tight' : q < .62 ? 'normal' : 'sweet') : (q < .48 ? 'tight' : q < .88 ? 'normal' : 'sweet'); } Object.assign(m, this.blank()); m.occ = null; m.save = null; if (m.jg) m.jg.reset(); if (m.pc) m.pc.reset(); }
  },
  /* 営業終了：今日のデータを履歴へ */
  wipe() { for (const m of this.ms) { this.settle(m); Object.assign(m, this.blank(), { log: [], save: null, occ: null }); } this.acc = 0; },
  closeDay(day) { for (const m of this.ms) { this.settle(m); m.log.unshift({ day, bb: m.bb, rb: m.rb, g: m.g, diff: Math.round(m.diff) }); m.log.length = Math.min(m.log.length, 3); m.occ = null; } },
  /* はじめて遊ぶ時：過去3日ぶんのデータを作っておく */
  prehistory() { for (let d = -2; d <= 0; d++) { this.roll(d); for (let t = OPEN; t < CLOSE; t += 3) this.step(3, t, d, true); this.closeDay(d); } },

  /* ---- 1ゲーム ---- */
  slotGame(m) {
    const T = TYPES[m.type], s = T.set[m.setting - 1]; m.g++; m.since++; if (m.save) { const f = m.save.bonusFlag; m.save = null; if (f) { this.pay(m, f); return; } } let d = -3, q = rnd();
    if ((q -= 1 / T.small[0]) < 0) d += 3; else if ((q -= 1 / s[2]) < 0) d += 8; else if ((q -= 1 / T.small[1]) < 0) d += 2; else if ((q -= 1 / T.small[2]) < 0) d += 14; else if ((q -= 1 / T.small[2]) < 0) d += 10;
    q = rnd(); const bb = q < 1 / s[0], rb = !bb && q < 1 / s[0] + 1 / s[1];
    this.add(m, d); if (bb || rb) this.pay(m, bb ? 'BB' : 'RB');
  },
  /* ゴッドの S-ZONE：m.sz は「次のBBが何回目か」。今回の段階を返す */
  szone(m, t) { if (t !== 'BB') { m.sz = 0; return 0; } const z = m.sz || (rnd() < .2 ? 1 : 0); m.sz = z ? Math.min(4, z + 1) : 0; return z; },
  /* ボーナス1回ぶんをまとめて台データに入れる */
  pay(m, t) {
    const T = TYPES[m.type], bb = t === 'BB'; let pay = bb ? T.bbPay : T.rbPay, len = bb ? 2.3 : 1.1, z = 0;
    if (T.sz) { z = this.szone(m, t); if (z) { const g = [0, 33, 55, 77, 99][z]; pay = g * 12; len = g * .11; } else if (bb) { /* 追加ゲーム：当たると、次のLAST 2Gでまた抽選（台の動きと同じ） */ for (let a = rnd(); a >= .5; a = rnd()) pay += a < .95 ? 60 : 660; len = pay / 12 * .11; } }
    m.diff += pay; this.hit(m, t, len); m.bonus.z = z;
  },
  pachiSpin(m) {
    m.g++; m.since++; let d = -250 / NAILS[m.nail].rot;
    if (rnd() < 1 / 319.7) { let pay = 1500, ch = 1; if (rnd() < .53) { let lt = rnd() < .06; while (rnd() < (lt ? .887 : .746) && ch < 60) { ch++; pay += rnd() < (lt ? .4 : .32) ? 3000 : 1500; if (!lt && rnd() < .06) lt = true; } } m.chain = Math.max(m.chain, ch); d += pay * .95; this.hit(m, 'BB', 3.5 + ch * 3); m.bb += ch - 1; }
    this.add(m, d);
  },
  hit(m, t, len) { if (t === 'BB') m.bb++; else m.rb++; m.hist.push({ t, g: m.since }); if (m.hist.length > 90) m.hist.shift(); m.bonus = { t, left: len }; },
  /* ボーナス終了。スタートが0に戻るのはこの時だけ（COUNTが「---」に変わるのと同時） */
  end(m) { m.bonus = null; m.since = 0; m.fc = 0; },
  settle(m) { const h = m.jg || m.pc; if (h) h.settle(); },
  add(m, d) { m.diff += d; if (m.g % (TYPES[m.type].slot ? 50 : 20) === 0) this.plot(m); },
  plot(m) { m.graph.push(Math.round(m.diff)); if (m.graph.length > 240) m.graph = m.graph.filter((_, i) => i % 2 === 0); },

  /* ---- 時間を進める（分） ---- */
  target(t, day) { const ev = dayInfo(day), k = [[600, .42], [660, .5], [780, .52], [960, .56], [1110, .66], [1230, .6], [1290, .42], [1340, .16], [1365, 0]]; let v = 0; for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { v = lerp(k[i - 1][1], k[i][1], clamp((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]), 0, 1)); break; } const w = dateOf(day).getDay(); return clamp(v * (w === 0 || w === 6 ? 1.18 : 1) * .885 + [0, .05, .15][ev.crowd] - WALKIN, 0, .78 - WALKIN); },
  /* 店を開いている間（CROWD.run）は、台のデータは台の動きだけで進む。ここでは人の出入りだけを決める。
     それ以外（バイト中・寝ている間・過去の日）は、計算で一気に進める */
  step(dt, t, day, quick) {
    if (t < OPEN) return;                       // 開店前は、だれも打っていない
    const ev = dayInfo(day), tg = this.target(t, day), act = !quick && CROWD.run(); let n = 0, changed = false;
    for (const m of this.ms) {
      if (m === SEAT.m) continue;
      if (!act) {
        this.settle(m); if (m.bonus && (m.bonus.left -= dt) <= 0) this.end(m);
        if (m.occ && m.rem) { /* 前の人が残したBETは、座った人が使う（掛けた分はもう差枚に入っている） */ m.diff += m.rem.bet + m.rem.rep; m.rem = null; }
        if (m.occ && !m.bonus) { m.fr = (m.fr || 0) + dt * (TYPES[m.type].slot ? 12.5 : 6); while (m.fr >= 1 && !m.bonus) { m.fr--; if (TYPES[m.type].slot) this.slotGame(m); else this.pachiSpin(m); } if (m.bonus) m.fr = 0; }
      }
      if (!m.occ) continue; if (act) this.extra(m, dt); n++; const o = m.occ, now = m.diff - o.from;
      if (!o.bye && (act || !m.bonus) && (now < -o.budget || (t > 1320 && rnd() < .05 * dt) || rnd() < .0022 * dt * (now > 1500 ? 2.2 : 1) || (now < 0 && TYPES[m.type].slot && m.since > 550 + o.v % 600 && rnd() < .05 * dt) || (n / this.ms.length > tg + .12 && rnd() < .02 * dt))) { if (act) { o.bye = 1; o.mv = this.moves(m); } else { const mv = this.moves(m, t); m.occ = null; n--; changed = true; /* 計算で進める間も、別の台へ移る人と帰る人がいる */ if (mv) { const f = this.ms.filter(q => q !== m && WORLD.free(q) && !WORLD.resv(q)); if (f.length) { this.take(this.choose(f, ev), o); n++; } } } }
    }
    if (act && MORN.on) return;                 // 開店の行列が入り終わるまでは、列の人だけが座る
    /* お客さんが台を選ぶ：データの良い台ほど人気 */
    let need = tg * this.ms.length - n, guard = 0; const first = n === 0 && (!act || MODE === 'title');
    while (need > 0 && guard++ < (first ? 60 : 1) && (first || rnd() < .28 * dt)) {
      const who = act && !first ? WORLD.seeker() : null;   // 台を探して歩いている人がいれば、その人が座りに行く
      const free = this.ms.filter(m => !m.occ && m !== SEAT.m && !(SEAT.want === m) && !WORLD.resv(m) && !(act && !who && this.seen(m))); if (!free.length) break; const m = this.choose(free, ev); if (who && WORLD.goSit(who, m)) break; if (act && !first && this.seen(m)) break; this.take(m); changed = true; need--;
    }
    /* ジャグ連ゾーンの台が空いたら、店の人数が足りていても、歩いている人がねらって座りに来る */
    if (act && !first && t < 1320 && n < (tg + .14) * this.ms.length && rnd() < .16 * dt) { const z = this.ms.filter(m => this.zone(m) && WORLD.free(m) && !WORLD.resv(m)); if (z.length) { const w = WORLD.seeker(); if (w) WORLD.goSit(w, this.choose(z, ev)); } }
    if (changed && !quick) WORLD.people.dirty = true;
  },
  /* ゲームの1分は現実の3秒なので、目の前の動きだけでは1日の回転数がまるで足りない。
     足りないぶんは、その台が見えていない間に（当たりの途中でなければ）計算で足す */
  extra(m, dt) {
    const sl = TYPES[m.type].slot, h = m.jg || m.pc, r = sl ? 12.5 : 6; m.ex = (m.ex || 0) + dt * (r - (sl ? .75 : .3)); if (m.ex < 1 || m.bonus || this.seen(m) || h && !(sl ? !h.flag && !h.inB : h.free2go())) return;
    while (m.ex >= 1) { m.ex--; if (sl) this.slotGame(m); else this.pachiSpin(m); if (m.bonus) { m.ex -= m.bonus.left * r; this.end(m); } }
  },
  /* ジャグ連ゾーン：ボーナスのあと100ゲーム以内で空いたジャグラー。いちばん人気 */
  zone: (m) => TYPES[m.type].slot && !m.bonus && m.bb + m.rb > 0 && m.since <= 100 && m.g > 0,
  /* 空いている台から1つ選ぶ。ジャグ連ゾーン・合成確率・REGの多さ・昨日の差枚・イベント機種で人気が決まる */
  choose(free, ev) {
    let sum = 0; const w = free.map(m => {
      let v = 1; const sl = TYPES[m.type].slot;
      if (sl && m.g > 300) { const rate = (m.bb + m.rb) / m.g * 150; v = clamp(rate * rate * rate, .15, 6); } if (sl && m.g > 1000) v *= clamp(Math.pow(m.rb / m.g * 330, 1.6), .5, 2.4);   // REGが多い＝高設定かも
      if (this.zone(m)) v = Math.max(v, 1) * 8; if (m.log[0] && m.log[0].diff > 1500) v *= 1.4; if (m.type === 'ryu1') v *= 1.2; if (!sl) v *= 1.25; if (ev.type === m.type) v *= 2; sum += v; return v;
    }); let q = rnd() * sum, k = 0; while (k < w.length - 1 && (q -= w[k]) > 0) k++; return free[k];
  },
  /* 台に人を座らせる（o: 前の台から移ってきた人） */
  take(m, o) { m.ex = 0; const ev = dayInfo(S.day), st = !o && ev.k === 'star' && ev.type === m.type && !this.starIn(); m.occ = { v: o ? o.v : st ? STARV : Math.floor(rnd() * 1e6), from: m.diff, budget: 350 + rnd() * 1600 * (TYPES[m.type].slot ? 1 : 3) + (st ? 3000 : 0) }; if (o && o.f !== undefined) m.occ.f = o.f; },
  /* 来店した演者が店内にいるか */
  starIn() { return this.ms.some(m => m.occ && m.occ.v === STARV) || !!(WORLD.people.walk && WORLD.people.walk.some(w => w.st !== 'off' && w.v === STARV)); },
  /* その時間にいるはずの人数まで、まとめて座らせる（店に入った時） */
  fill() { let g = 0; while (this.need() >= 1 && g++ < 60) { const f = this.ms.filter(m => WORLD.free(m) && !WORLD.resv(m)); if (!f.length) break; this.take(this.choose(f, dayInfo(S.day))); } WORLD.people.dirty = true; },
  /* 店内で時間が飛ぶ時（お手洗いなど）。ほかの台の回転数・当たり・人の入れかわりを、計算でまとめて進める */
  skip(min) { const n = Math.round(min * 2); for (let i = 0; i < n; i++) { S.min += .5; this.step(.5, S.min, S.day, true); } LIFE.drain(min); WORLD.people.dirty = true; MORN.late(); },
  /* 目の前で急に人が現れたり消えたりしないように、見えている席では入れかわらない */
  seen: (m) => MODE === 'hall' && m.ds < 9 && WORLD.sees(m),
  /* 帰ると決めた人は、ゲームの区切りで席を立つ */
  bye(m) { if (!m.occ || !m.occ.bye) return false; const w = WORLD.standUp(m); if (w < 0 || !w && this.seen(m)) return false; m.occ = null; WORLD.people.dirty = true; return true; },
  /* やめる人が、別の台を探しに行くかどうか。負けている人ほど、ほかの台を試したくなる */
  moves: (m, t = S.min) => t < 1290 && m.diff - m.occ.from < 200 && rnd() < .65,
  /* いま足りない人数（マイナスなら多い） */
  need() { let n = 0; for (const m of this.ms) if (m.occ && !m.occ.bye && m !== SEAT.m || WORLD.resv(m)) n++; return this.target(S.min, S.day) * this.ms.length - n; },
  /* 遊んでいる間の時計。30秒きざみで進める */
  advance(min) { if (min <= 0) return; S.min += min; if (S.rolled !== S.day) { this.acc = 0; return; } /* まだ今日の店を見ていない時は、店に入る時に計算する */ this.acc += min; let g = 0; while (this.acc >= .5 && g++ < 2000) { this.step(.5, S.min, S.day); this.acc -= .5; } if (g >= 2000) this.acc = 0; MORN.late(); }
};
const probStr = (m) => { const n = m.bb + (TYPES[m.type].slot ? m.rb : 0); return n ? '1/' + (m.g / n).toFixed(n && m.g / n < 100 ? 1 : 0) : '1/---'; };

/* ============================================================
 * 04b. お客さんが打っているジャグラー
 *   machines/juggler と同じリール配列・抽選・停止制御・待ち時間・払い出し・ペカ・
 *   ボーナスの流れを、1台ずつ本当に動かす（見た目・手の動き・音はここの状態から作る）。
 * ============================================================ */
const JREEL = {
  a: [[4, 7, 5, 1, 5, 1, 6, 2, 1, 5, 1, 7, 3, 1, 5, 1, 2, 6, 1, 5, 1], [5, 7, 1, 2, 5, 4, 1, 2, 5, 6, 1, 2, 5, 4, 1, 2, 5, 6, 1, 2, 3], [1, 7, 6, 4, 5, 1, 3, 4, 5, 1, 3, 4, 5, 1, 3, 4, 5, 1, 3, 4, 5]],
  f: [[1, 5, 1, 7, 3, 1, 5, 1, 2, 6, 1, 5, 1, 4, 7, 5, 1, 5, 1, 6, 2], [2, 3, 5, 7, 1, 2, 5, 4, 1, 2, 5, 6, 1, 2, 5, 4, 1, 2, 5, 6, 1], [4, 5, 1, 7, 6, 4, 5, 1, 3, 4, 5, 1, 3, 4, 5, 1, 3, 4, 5, 1, 3]]
};
const JLINE = [[0, 0, 0], [1, 1, 1], [2, 2, 2], [0, 1, 2], [2, 1, 0]];          // 上段・中段・下段・右下がり・右上がり
const JTGT = { GRAPE: [1, 1, 1], BELL: [4, 4, 4], CLOWN: [3, 3, 3], REPLAY: [5, 5, 5], CHERRY: [2, 0, 0], RARE: [2, 0, 0], BB: [7, 7, 7], RB: [7, 7, 6] };
const JODD = [[6, 6, 7], [7, 6, 7], [7, 6, 6], [6, 7, 7], [6, 7, 6], [3, 7, 3], [3, 6, 3]]; // ゴーゴー3のチャンス目（ハズレでは出ない形）
const JV = 21 / .78, j21 = (n) => ((n % 21) + 21) % 21;                        // 1周0.78秒
/* 曲と効果音の長さ（秒）。流れを決めるのに使う */
const JDUR = {
  aime: { BBhit1: 9.06, BBhit2: 7.52, BBhitSP: 5.59, BBhitD9: 9.86, BBhitUnmei: 17.01, BBhitX: 6.24, BBhitX_2nd: 3.07, BBFinish: 5.83, BBFinishSP: 6.53, BBFinishD9: 6.36, BBFinishUnmei: 5.98, BBFinishX: 3.12, BBFinishX_2nd: 6.05, GetGrape8: 1.12, GetGrape14: 1.75, GetGrape14SP: 2.14, GetCherry2: .5, GetClown10: 1.46, Get1Finish: .37, Replay: .6, GOGOCHANCE: .68 },
  gogo: { BBhit1: 4.39, BBhit2: 4.41, BBhitSP_A: 5.54, BBhitSP_B: 4.75, BBhit_SP1: 6.56, BBhit_SP2: 6.77, BBhit_SP3: 6.77, BBSP2_Intro: 1.75, BBSP3_Intro: 2.72, BBFinish: 4.75, BBFinishSP_A: 5.12, BBFinishSP_B: 5.09, BBFinishSP1: 6.61, BBFinishSP2: 6.35, BBFinishSP3: 6.27, GetGrape8: .89, GetGrape14: 1.49, GetGrape14SP_A: 2.14, GetGrape14SP_B: 2.04, GetCherry2: .34, GetClown10: 1.07, Get1Finish: .24, Replay: .63 },
  funky2: { BBhit1: 8.2, BBhit2: 8.25, BBhitSP: 3.27, BBhitUnmei: 19.12, BBhitStar: 3.31, BBFinish: 5.12, BBFinishSP: 4.88, BBFinishUnmei: 6.74, BBFinishStar: 5.11, GetGrape8: 1.2, GetGrape14: 1.8, GetCherry2: .5, Get1Finish: .39, Replay: .55, GOGOCHANCE: .68 }
};
JDUR.god = JDUR.aime;
/* ボーナス曲の種類: [当選音, ループ曲, 終了音, 14枚の音, イントロ] */
const JVER = {
  SP: ['BBhitSP', 'BBSP', 'BBFinishSP', 'GetGrape14SP'], D9: ['BBhitD9', 'BBD9', 'BBFinishD9'], UNMEI: ['BBhitUnmei', 'BBUnmei', 'BBFinishUnmei'], X: ['BBhitX', 'BBX1', 'BBFinishX_2nd'],
  GSP_A: ['BBhitSP_A', 'BBSP_A', 'BBFinishSP_A', 'GetGrape14SP_A'], GSP_B: ['BBhitSP_B', 'BBSP_B', 'BBFinishSP_B', 'GetGrape14SP_B'], GZ1: ['BBhit_SP1', 'BBSP1', 'BBFinishSP1'], GZ2: ['BBhit_SP2', 'BBSP2', 'BBFinishSP2', 0, 'BBSP2_Intro'], GZ3: ['BBhit_SP3', 'BBSP3', 'BBFinishSP3', 0, 'BBSP3_Intro'],
  FSP: ['BBhitSP', 'BBSP', 'BBFinishSP'], FUNMEI: ['BBhitUnmei', 'BBUnmei', 'BBFinishUnmei'], FSTAR: ['BBhitStar', 'BBStar', 'BBFinishStar']
};
const jverOf = (k, g, had) => {
  if (!had) return 'N'; const z = g >= 11 && g <= 99 && g % 11 === 0;
  if (k === 'funky2') return g === 1 ? 'FSP' : z ? (rnd() < .5 ? 'FSTAR' : 'FUNMEI') : 'N';
  if (k === 'gogo') return g === 1 ? (rnd() < .75 ? 'GSP_A' : 'GSP_B') : z ? pick(['GZ1', 'GZ2', 'GZ3']) : 'N';
  return g === 1 ? 'SP' : g >= 2 && g <= 5 ? 'D9' : g === 77 && k === 'aime' ? 'X' : z ? 'UNMEI' : 'N';
};
class Jug {
  constructor(m) {
    this.m = m; this.k = m.type; this.T = TYPES[m.type]; this.R = JREEL[m.type === 'funky2' ? 'f' : 'a']; this.D = JDUR[m.type];
    this.pos = [0, 1, 2].map(() => Math.floor(rnd() * 21)); this.v = [0, 0, 0]; this.md = [0, 0, 0]; this.rem = [0, 0, 0]; this.tg = [0, 0, 0]; this.sd = [0, 0, 0];   // md: 0停止 1回転 2すべり中
    this.c = 0; this.mk = 0; this.wk = 0; this.q = []; this.last = -9; this.who = m.occ ? m.occ.v : -1; this.live = false; this.near = false;
    this.lamp = 0; this.lampF = 0; this.rare = 0; this.bet = 0; this.betL = 0; this.stl = 0; this.cr = m.occ ? 8 + Math.floor(rnd() * 42) : 0; this.crS = this.cr; this.pay = 0; this.payS = 0; this.cnt = -1; this.cntS = -1; this.mt = 0;
    this.bl = 0; this.blF = false; this.blT = 0; this.btn = [0, 0, 0]; this.lev = 0; this.can = [0, 0, 0]; this.wait = false; this.insB = true; this.idle = true;
    this.flag = null; this.sm = null; this.dup = false; this.pend = false; this.inB = null; this.paid = 0; this.rep = 0; this.repL = false; this.counted = false; this.ver = 'N'; this.mus = null; this.musN = 0; this.gsnd = 0; this.god = null;
    this.hl = [0, 0, 0]; this.hr = [0, 0, 0]; this.tl = [0, 0, 0]; this.tr = [0, 0, 0]; this.person();
    this.mk = 0; this.g = this.run(); this.wk = m.occ ? rnd() * 4 : 0; this.mk = this.wk;
  }
  /* 打つ人ごとのテンポ */
  person() { const r = seeded((this.who + 3) * 71), f = r(); this.p = { bet: lerp(.14, .5, f) + r() * .12, lev: lerp(.34, .75, f), s1: lerp(.02, .5, r() * r()), s2: lerp(.19, .42, r()), rel: .10 + r() * .16, neji: r() < .22, three: r() < .2 }; }   // neji: 第3停止をネジネジしてペカを楽しむ人
  /* ---------- 時計 ---------- */
  w(s) { this.mk += s; return this.mk; }
  fr() { this.mk = this.c; return this.c + 1e-7; }
  later(s, f) { this.q.push([this.mk + s, f]); }
  tick(dt) {
    this.c += dt; if (this.mus) this.mus.t += dt; this.spin(dt);
    if (this.q.length) for (let i = 0; i < this.q.length; i++) if (this.q[i][0] <= this.c) { const [t, f] = this.q.splice(i--, 1)[0], k = this.mk; this.mk = t; f(); this.mk = k; }
    let n = 0; try { while (this.c >= this.wk && n++ < 6) this.wk = this.g.next().value; } catch (e) { console.warn(e); this.reset(); }       // 1台の不具合で店を止めない
    /* 枚数の表示は1枚ずつ動く（0.1秒ごと） */
    if ((this.mt -= dt) <= 0) { this.mt += .1; if (this.mt < 0) this.mt = .1; const s = (a, b) => a < b ? a + 1 : a > b ? a - 1 : a; this.crS = s(this.crS, this.cr); this.payS = s(this.payS, this.pay); if (this.cnt < 0) this.cntS = -1; else this.cntS = s(Math.max(0, this.cntS), this.cnt); }
    if (this.lamp !== this.lampF) { const fd = this.k === 'gogo' ? dt / .25 : 1; this.lampF = clamp(this.lampF + (this.lamp > this.lampF ? fd : -fd), 0, 1); }
    this.lev = Math.max(0, this.lev - dt / .15); this.blT += dt;
    if (this.near) { const e = 1 - Math.exp(-dt * 24); for (let i = 0; i < 3; i++) { this.hl[i] += (this.tl[i] - this.hl[i]) * e; this.hr[i] += (this.tr[i] - this.hr[i]) * e; } }
  }
  /* ---------- リール ---------- */
  spin(dt) {
    for (let j = 0; j < 3; j++) {
      if (this.md[j] === 1) { if (this.c < this.sd[j]) continue; if (this.rev && this.c < this.rev + j * .07) { this.v[j] = Math.max(-JV, this.v[j] - JV * dt / .18); } else this.v[j] = Math.min(JV, this.v[j] + JV * dt / .18); this.pos[j] = j21(this.pos[j] - this.v[j] * dt); }
      else if (this.md[j] === 2) { this.rem[j] -= JV * dt; if (this.rem[j] <= .001) { this.pos[j] = this.tg[j]; this.md[j] = 0; this.v[j] = 0; this.stopT = this.c; if (j === 1 && this.cols[0] && this.ord[0] === 0 && JLINE.some(r => this.cols[0][r[0]] === 7 && this.cols[1][r[1]] === 7)) this.se('Stop7'); } else this.pos[j] = j21(this.tg[j] + this.rem[j]); }
    }
  }
  col(j, p) { const d = this.R[j]; return [d[j21(p)], d[j21(p + 1)], d[j21(p + 2)]]; }
  wins(c) { const w = []; JLINE.forEach((r, i) => { const a = c[0][r[0]], b = c[1][r[1]], d = c[2][r[2]]; if (a === 2) w.push(['CHERRY', i]); if (a === b && b === d && a !== 2 && a !== 6) w.push([{ 1: 'GRAPE', 3: 'CLOWN', 4: 'BELL', 5: 'REPLAY', 7: 'BB' }[a], i]); if (a === 7 && b === 7 && d === 6) w.push(['RB', i]); }); return w; }
  linked(a, b) { for (let r = 0; r < 3; r++) if (a[r] === 2) for (let q = 0; q < 3; q++) if (b[q] === 2 && Math.abs(q - r) <= 1) return true; return false; }
  /* どこで押しても4コマ以内に引き込めるか */
  sure(j, s, row, noCh) { const k = this.R[j], a = []; for (let t = 0; t < 21; t++) if (k[t] === s) { const p = j21(t - row); if (noCh && j === 0 && this.col(0, p).includes(2)) continue; a.push(p); } if (!a.length) return false; a.sort((x, y) => x - y); for (let i = 0; i < a.length; i++) if ((i === a.length - 1 ? a[0] + 21 - a[i] : a[i + 1] - a[i]) > 5) return false; return true; }
  /* 停止位置を決める（最大4コマのすべり・蹴飛ばし）。シミュレーター本体と同じ評価 */
  choose(j, cur) {
    const st = this.cols, nS = st.filter(Boolean).length, aim = this.lamp ? this.flag : null, role = this.sm || aim, ok = this.sm ? (this.sm === 'RARE' ? ['CHERRY'] : [this.sm]) : aim ? [aim] : [], tg = role ? JTGT[role] : null, noCh = !ok.includes('CHERRY');
    let base = Math.floor(cur); if (cur - base < .2) base--;
    const odd = this.k === 'gogo' && !this.flag && this.bet === 3 && j === 2 && this.ord[0] === 0 && this.ord[1] === 1, list = []; let best = 1e9;
    for (let s = 0; s <= 4; s++) {
      const p = j21(base - s), col = this.col(j, p), cs = st.slice(); cs[j] = col; let sc;
      if (nS === 2) { const w = this.wins(cs), bad = w.filter(q => !ok.includes(q[0])).length, hit = role && w.some(q => role === 'RARE' ? q[0] === 'CHERRY' && q[1] === 1 : q[0] === role), cm = odd && JLINE.some(r => JODD.some(o => o.every((x, c) => cs[c][r[c]] === x))) ? 5 : 0; sc = bad ? 1000 + bad * 10 : (hit ? 0 : 10) + cm; }
      else {
        let pen = 0; if (j === 1 && cs[0] && cs[0].includes(2) && this.ord.length === 1 && this.ord[0] === 0 && (this.sm === 'CHERRY' || this.sm === 'RARE') && this.linked(cs[0], col) === this.dup) pen += 40; if (noCh && cs[0] && cs[0].includes(2)) pen = 500;
        if (!tg) sc = pen + 10; else { let live = 0, sure = 0; for (const r of role === 'RARE' ? [JLINE[1]] : JLINE) { let q = true; for (let c = 0; c < 3; c++) if (tg[c] && cs[c] && cs[c][r[c]] !== tg[c]) { q = false; break; } if (!q) continue; live++; for (let c = 0; c < 3; c++) if (tg[c] && !cs[c] && !this.sure(c, tg[c], r[c], noCh)) { q = false; break; } if (q) sure++; } sc = pen + (sure ? 0 : 100) + (role === 'GRAPE' ? 0 : 10 - live); }
      }
      list.push([p, sc]); if (sc < best) best = sc;
    }
    const l = list.filter(a => a[1] === best); return (role === 'GRAPE' ? pick(l) : l[0])[0];
  }
  /* 点灯中：いま押せばボーナス図柄が狙った所に止まるか（目押し） */
  aimOk(j) { if (!this.flag || this.sm || !this.lamp) return true; const t = JTGT[this.flag], cs = this.cols.slice(); cs[j] = this.col(j, this.choose(j, this.pos[j])); return JLINE.some(r => { for (let c = 0; c < 3; c++) if (cs[c] && cs[c][r[c]] !== t[c]) return false; return true; }); }

  /* ---------- 音 ---------- */
  se(n, v) { if (this.m.ds < (n === 'GOGOCHANCE' ? 12 : 9.5)) SND.near(this.m, n, v); }
  /* 曲: [ファイル, 長さ] を順に鳴らし、最後だけくり返す（loop） */
  music(seq, loop) { this.mus = seq ? { n: ++this.musN, seq, loop, t: 0 } : null; }
  hum(on) { this.wait = on; }

  /* ---------- 手の動き（mx: 台の左右位置、前後、上下。人の手の元の位置からの差） ---------- */
  hand(s, x, y, z) { const t = s ? this.tr : this.tl; t[0] = x; t[1] = y; t[2] = z; }

  /* ---------- 1日の流れ ---------- */
  *run() {
    for (;;) {
      const m = this.m; this.idle = true; if (this.free2go()) HALL.bye(m);
      if (!m.occ || S.min >= CLOSE || m === SEAT.m) {
        this.cr = this.crS = 0; this.bet = this.betL = 0; this.rep = 0; this.repL = false; this.payS = this.pay = 0; this.who = -1; this.insB = true; this.music(null); this.cnt = -1; if (!this.flag) this.lamp = 0;
        while (!m.occ || S.min >= CLOSE || m === SEAT.m) { if (m.save && m.save.lampLit && S.min < CLOSE) this.lamp = this.lampF = 1; this.keep(); yield this.fr(); }   // 光ったまま空いた台は、光ったまま
        yield this.w(.8 + rnd() * 1.6);
        if (!m.occ) continue;                                                       // 座る前に帰った
      }
      if (this.who !== m.occ.v) { this.who = m.occ.v; this.person(); }
      /* 前の人が光ったまま離れた台 */
      if (m.save && m.save.bonusFlag) { this.flag = m.save.bonusFlag; this.lamp = m.save.lampLit ? 1 : 0; this.pend = !this.lamp; this.counted = false; this.winG = m.save.bbWinG || 0; this.ver = this.flag === 'BB' ? jverOf(this.k, this.winG, m.hist.length > 0) : 'N'; }
      m.save = null; if (m.bonus && !this.inB && !this.flag) this.join();
      /* 前の人が残したBETとCREDITは、そのまま使う */
      if (m.rem) { const r = m.rem; m.rem = null; this.cr = this.crS = r.cr; this.rep = r.rep; this.repL = r.rep > 0; this.bet = this.betL = r.rep || r.bet; }
      if (this.cr < 3 && !this.rep) yield* this.insert();
      yield* this.game();
    }
  }
  /* だれも打っていない台：残っているBETとCREDITを表示する（離席中の自分の台も） */
  keep() { const m = this.m, b = SEAT.br, s = m === SEAT.m && b && b.kind === 'slot' ? b.state : null, r = m.rem; this.cr = this.crS = s ? s.credit : r ? r.cr : 0; const p = s ? s.replayPending : r ? r.rep : 0; this.betL = p || (s ? s.bet : r ? r.bet : 0); this.repL = p > 0; }
  /* 下皿のメダルを投入口へ */
  /* 掛ける枚数：ボーナス中2枚、ペカったら1枚（3枚のままの人もいる） */
  betN() { return this.inB ? 2 : this.lamp && !this.p.three ? 1 : 3; }
  *insert() { const n = 12 + Math.floor(rnd() * 30); this.hand(1, -.115, .040, .070); yield this.w(.45); this.unblink(); const top = this.betN(); for (let i = 0; i < n && this.cr < 50; i++) { if (this.bet < top) { this.bet++; this.betL = this.bet; if (this.live && !this.free) this.m.diff--; } else this.cr++, this.crS = this.cr; this.se('Bet', .8); this.tr[1] = i % 2 ? .020 : .052; this.tr[2] = i % 2 ? .088 : .056; yield this.w(.085 + rnd() * .03); } this.hand(1, 0, 0, 0); yield this.w(.25); }
  unblink() { this.bl = 0; this.blF = false; }
  blink(w, roles) { let k = 0; for (const [r, i] of w) if (roles.includes(r)) { if (r === 'CHERRY') k |= 1 << JLINE[i][0]; else for (let c = 0; c < 3; c++) k |= 1 << (c * 3 + JLINE[i][c]); } return k; }

  *game() {
    const m = this.m, T = this.T, p = this.p, n = this.betN(), j = () => rnd() * .08;
    /* BET */
    if (this.rep) { this.rep = 0; }
    else if (this.bet < n) {
      this.hand(0, -.045, .030, .118); yield this.w(p.bet + j()); this.tl[1] = -.004; this.unblink(); this.insB = false; this.cr = Math.max(0, this.cr - (n - this.bet)); if (this.live && !this.free) m.diff -= n - this.bet; this.bet = n; for (let i = 0; i < n; i++) this.later(i * .05, () => { this.betL = Math.max(this.betL, i + 1); }); this.se(n === 1 ? 'Bet' : n === 2 ? 'MaxBet2' : 'MaxBet3'); this.later(.09, () => this.hand(0, 0, .034, .004));
    }
    this.insB = true; yield this.w(p.lev + j());
    /* レバー（前のゲームから4.1秒たつまでは「Wait」） */
    this.idle = false; this.unblink(); this.tl[1] = -.055; this.later(.13, () => { this.tl[1] = .012; }); const rest = this.k === 'god' ? 0 : this.last + 4.1 - this.mk; if (rest > .03) { this.wait = true; this.insB = false; yield this.w(rest); this.wait = false; }
    this.last = this.mk; this.insB = false; this.lev = 1; this.pay = this.payS = 0; const sp = this.inB && this.inB === 'BB' && (this.ver === 'SP' && (this.paid / 14) % 7 === 0 ? 'LeverSP' : /^GSP/.test(this.ver) && [0, 84, 168, 252].includes(this.paid) ? 'LeverSP_' + this.ver[4] : 0); if (sp) { this.se(sp); if (sp !== 'LeverSP_B') this.se('Lever', .22); } else this.se('Lever');
    const rev = this.draw(); this.cols = [null, null, null]; this.ord = []; for (let i = 0; i < 3; i++) { this.md[i] = 1; this.v[i] = 0; this.sd[i] = this.mk + i * .07; } this.rev = rev ? this.mk + 1 : 0;
    const gate = rev ? 1.6 : .6; this.hand(1, .070, .006, 0); yield this.w(gate); this.can = [1, 1, 1]; yield this.w(p.s1 + j());
    /* 停止（順押し） */
    for (let i = 0; i < 3; i++) {
      this.hand(1, .070 - i * .070, .006, 0); if (i) yield this.w(p.s2 + j()); else yield this.w(.03);
      if (this.flag && this.lamp && !this.sm) { const e = this.c + 2.4; yield this.w(.25); while (this.c < e && !this.aimOk(i)) yield this.fr(); }
      this.tr[1] = 0; this.tr[2] = .018; this.can[i] = 0; this.btn[i] = 1; this.se('Stop'); const t = this.choose(i, this.pos[i]); this.tg[i] = t; this.cols[i] = this.col(i, t); this.rem[i] = j21(this.pos[i] - t); if (this.rem[i] < .15) this.rem[i] += 21; this.md[i] = 2; this.ord.push(i);
      if (i < 2) this.later(.10, () => { this.btn[i] = 0; this.tr[2] = 0; });
    }
    const tp = this.mk; while (this.md[0] || this.md[1] || this.md[2]) yield this.fr(); const ts = this.stopT; if (tp + p.rel > this.mk) yield this.w(tp + p.rel - this.mk);
    if (p.neji && !this.inB && !this.lamp) { const cherry = this.wins(this.cols).some(a => a[0] === 'CHERRY'), reach = this.pend && (!this.sm || this.sm === 'CHERRY' || this.sm === 'RARE'); if (cherry || reach) yield* this.neji(reach ? 1.2 + rnd() * 1.4 : .7 + rnd() * .6); }
    /* 第3停止ボタンを離した瞬間に光る */
    this.btn[2] = 0; this.tr[2] = 0; let lit = false; if (this.pend) { this.pend = false; this.light(true); lit = true; } if (ts + .12 > this.mk) yield this.w(ts + .12 - this.mk);
    yield* this.result(lit); this.idle = true; this.insB = true;
    if (lit) { this.hand(1, .02, .02, -.05); yield this.w(.7 + rnd() * 1.1); }                  // 光ったら、ひと呼吸
  }
  /* 第3停止を押したまま、指先を小さく回して楽しむ（離した瞬間に光るかも） */
  *neji(sec) { const end = this.mk + sec, x = -.070; let a = 0; while (this.mk < end) { a += 1.9; this.hand(1, x + Math.cos(a) * .012, .006 + Math.sin(a) * .008, .018); yield this.w(.085); } this.hand(1, x, .006, .018); yield this.w(.12 + rnd() * .2); }
  light(late) { this.lamp = 1; if (this.live) GAZE.peka(this.m); if (late && this.k !== 'gogo') { this.se('GOGOCHANCE'); this.gsnd = this.mk + this.D.GOGOCHANCE; } if (this.flag === 'BB' && this.ver === 'X') this.later(.8, () => { if (this.lamp && !this.inB) this.music([['GOGOCHANCE_X', 0]], true); }); }

  /* ---------- 抽選（レバーを叩いた瞬間） ---------- */
  draw() {
    const m = this.m, T = this.T, s = T.set[m.setting - 1], big = !!this.inB; let rev = false; this.dup = false;
    if (big) { this.sm = 'GRAPE'; const G = this.god; if (G) { if (G.no) G.no = false; else G.n = Math.max(1, G.n - 1); if (G.first) { G.first = false; if (G.z) { rev = true; G.n = [0, 33, 55, 77, 99][G.z]; G.s = true; G.view = '21'; G.hold = this.mk + 1; } } } return rev; }
    if (this.live && HALL.coin(m, this.bet || 3)) { m.g++; m.since++; if (m.g % 50 === 0) HALL.plot(m); }
    let nw = false, rare = false; const had = !!this.flag;
    if (!had && this.live && !m.bonus) { const r = rnd(); if (r < 1 / s[0]) { this.flag = 'BB'; nw = true; if (T.k !== 1 && r < 1 / 2000) rare = true; else this.dup = rnd() < .25; } else if (r < 1 / s[0] + 1 / s[1]) { this.flag = 'RB'; nw = true; this.dup = rnd() < .25; } if (nw) this.counted = false; }
    if (rare) this.sm = 'RARE'; else if (this.dup) this.sm = 'CHERRY'; else { let q = rnd(); this.sm = (q -= 1 / s[2]) < 0 ? 'GRAPE' : (q -= 1 / T.small[0]) < 0 ? 'REPLAY' : (q -= 1 / T.small[1]) < 0 ? 'CHERRY' : (q -= 1 / T.small[2]) < 0 ? 'BELL' : (q -= 1 / T.small[2]) < 0 ? 'CLOWN' : null; }
    if (rare) this.dup = true;
    if (nw) { const h = m.hist, l = this.counted ? h[h.length - 2] : h[h.length - 1]; this.winG = this.counted ? h[h.length - 1].g : m.since; this.ver = this.flag === 'BB' ? jverOf(this.k, this.winG, !!l) : 'N'; this.rare = rare ? 1 : 0; if (this.k !== 'gogo' && rnd() < .15) this.light(false); else this.pend = true; }
    return rev;
  }

  /* ---------- 判定と払い出し ---------- */
  *result(lit) {
    const m = this.m, w = this.wins(this.cols), D = this.D, hit = this.flag && w.some(a => a[0] === this.flag), gw = Math.max(0, this.gsnd - this.mk);
    if (hit) { this.repL = false; yield* this.bonus(this.flag, w); return; }
    let pay = 0, gr = false; for (const [r] of w) { if (r === 'GRAPE') { if (!gr) pay += this.bet === 2 ? 14 : 8; gr = true; } else if (r === 'BELL') pay += 14; else if (r === 'CLOWN') pay += 10; else if (r === 'CHERRY') pay += this.bet === 3 ? 1 : 7; } pay = Math.min(15, pay);
    this.bl = this.blink(w, ['CHERRY']); this.blT = 0; const rep = w.some(a => a[0] === 'REPLAY'); this.repL = rep; let dur = 0;
    if (pay) {
      if (this.live && !this.free) m.diff += pay; const total = this.paid + pay, bell = w.some(a => a[0] === 'BELL'), cl = w.some(a => a[0] === 'CLOWN'); let k = gr || bell ? (pay >= 14 ? 'GetGrape14' : 'GetGrape8') : cl ? 'GetClown10' : pay === 2 ? 'GetCherry2' : 0; if (this.inB === 'BB' && gr && JVER[this.ver] && JVER[this.ver][3]) k = JVER[this.ver][3];
      this.later(gw, () => { this.pay = pay; this.mt = 0; this.cr = Math.min(this.k === 'god' ? 99 : 50, this.cr + pay); if (this.inB && !this.god) this.cnt = total; if (k) this.se(k); else { for (let i = 0; i < pay - 1; i++) this.later(i * .1, () => this.se('Get1')); this.later((pay - 1) * .1, () => this.se('Get1Finish')); } }); dur = gw + (k ? D[k] || 1.4 : (pay - 1) * .1 + D.Get1Finish); const lb = this.blink(w, ['GRAPE', 'BELL', 'CLOWN']); if (lb) { const id = this.last; this.later(dur, () => { if (this.last === id && this.bet === 0) { this.bl |= lb; this.blT = 0; } }); }
    }
    if (rep) { const n = this.bet || 3; this.rep = n; this.later(gw, () => { this.se('Replay'); this.later(D.Replay, () => { this.se(n === 1 ? 'Bet' : n === 2 ? 'MaxBet2' : 'MaxBet3'); for (let i = 0; i < n; i++) this.later(i * .05, () => { if (this.rep || this.bet) this.betL = Math.max(this.betL, i + 1); }); this.bet = n; }); }); dur = gw + D.Replay + .25; }
    this.bet = this.betL = 0;
    if (this.inB) { this.paid += pay; if (yield* this.inBonus(dur, pay)) return; }
    yield this.w(dur + .06 + rnd() * .14);
  }
  song() { const v = JVER[this.ver]; if (this.ver === 'X') return this.x2 ? 'BBX_2nd' : this.paid >= 210 ? 'BBX2' : 'BBX1'; if (v) return v[1]; if (this.k === 'gogo') return [56, 112, 154, 196, 238].filter(t => this.paid >= t).length % 2 ? 'BB_B' : 'BB_A'; if (this.k === 'funky2') return this.paid >= 210 ? 'BB_B' : 'BB_A'; return 'BB'; }
  /* 図柄がそろった */
  *bonus(t, w) {
    const m = this.m, D = this.D; if (!this.live && !this.counted) { HALL.pay(m, t); this.counted = true; } this.lamp = 0; this.pend = false; this.flag = null; this.sm = null; this.inB = t; this.paid = 0; this.cnt = 0; this.cntS = 0; this.bet = this.betL = 0; this.x2 = false; this.god = null; let z = 0; if (this.counted) z = m.bonus && m.bonus.z || 0; else if (this.T.sz) z = HALL.szone(m, t);
    if (this.live && !this.counted) { m.hist.push({ t, g: m.since }); if (m.hist.length > 90) m.hist.shift(); if (t === 'BB') m.bb++; else m.rb++; m.bonus = { t, left: t === 'BB' ? 2.3 : 1.1, z }; } this.free = this.counted;
    this.bl = this.blink(w, [t]); this.blT = 0; this.blF = t === 'BB' && this.k === 'funky2'; if (this.T.sz && t === 'BB') { this.god = { n: 21, z, s: false, first: true, no: true, hold: 0, drum: 0, view: '' }; }
    if (t === 'BB') { const v = JVER[this.ver], h = v ? v[0] : rnd() < .5 ? 'BBhit1' : 'BBhit2', q = [[h, D[h]]]; if (this.k === 'gogo') q.push([null, .5]); if (v && v[4]) q.push([v[4], D[v[4]]]); q.push([this.song(), 0]); this.music(q, true); this.hitE = this.mk + D[h]; } else this.music([['RB', 0]], true);
    yield this.w(this.ver === 'X' ? 6.3 : .7 + rnd() * .9);
  }
  /* ボーナス中の1ゲームが終わったところ。true: ボーナス終了まで進めた */
  *inBonus(dur, pay) {
    const m = this.m, D = this.D, t = this.inB, G = this.god; let end = false;
    if (G) { if (G.n <= 1) { G.n = 0; end = true; } else if (!G.z && G.n === 2) { const r = rnd(), add = r < .5 ? 0 : r < .95 ? 5 : 55; yield this.w(Math.max(dur, pay * .1) + 1); G.drum = this.mk + 3; yield this.w(3); G.drum = 0; G.n = 1 + add; G.no = true; return false; } }
    else { const lim = t === 'RB' ? 98 : this.ver === 'X' && this.x2 ? 322 : this.k === 'gogo' || this.k === 'funky2' ? 266 : 280; end = this.paid > lim; if (!end && t === 'BB' && !JVER[this.ver]) { const a = this.paid - pay, sw = this.k === 'gogo' ? [56, 112, 154, 196, 238] : this.k === 'funky2' ? [210] : []; if (sw.some(s => a < s && this.paid >= s) && this.mk > this.hitE) this.later(dur, () => { if (this.inB) this.music([[this.song(), 0]], true); }); } else if (!end && this.ver === 'X' && !this.x2 && this.paid === 210) this.music([['BBX2', 0]], true); }
    if (end && this.ver === 'X' && !this.x2) { yield this.w(dur); this.x2 = true; this.music([['BBFinishX', D.BBFinishX], ['BBhitX_2nd', D.BBhitX_2nd], ['BBX_2nd', 0]], true); yield this.w(D.BBFinishX + D.BBhitX_2nd); return false; }
    if (!end) return false;
    yield this.w(dur); this.music(null); if (t === 'BB') { const f = JVER[this.ver] ? JVER[this.ver][2] : 'BBFinish'; yield this.w(.1); this.music([[f, D[f]]], false); yield this.w(D[f]); } yield this.w(.15); this.done(); yield this.w(.4 + rnd() * .8); return true;
  }
  done() { HALL.end(this.m); this.inB = null; this.god = null; this.cnt = -1; this.cntS = -1; this.music(null); this.counted = this.free = false; this.ver = 'N'; }
  countText() { const G = this.god; if (G && this.inB) { if (this.c < G.hold) return G.view; if (G.drum && this.c < G.drum) { const d = Math.floor(this.c / .06) % 10; return '' + d + d + d; } return G.s && G.n > 0 ? 'S' + String(G.n).padStart(2, '0') : String(G.n); } return this.cntS < 0 ? '---' : String(this.cntS); }

  /* 揃う前に計算へ切りかわる時は、ここでまとめて入れる */
  drop() { if (!this.flag || this.inB) return; if (!this.counted) HALL.pay(this.m, this.flag); this.flag = null; this.pend = false; this.lamp = this.lampF = 0; }
  /* いまのボーナスの残りの枚数 */
  left() { const g = this.god ? Math.max(0, this.god.n) : Math.max(0, Math.ceil(((this.inB === 'RB' ? 98 : this.k === 'aime' ? 280 : 266) + 1 - this.paid) / 14)); return g * 12; }
  /* 保存用：途中のボーナスは残りを足し、光っている台は光ったまま残す */
  rest() { if (this.inB) return { end: true, diff: this.free ? 0 : this.left() }; if (this.flag && !this.counted) return { save: { bonusFlag: this.flag, lampLit: !!this.lamp, rareLamp: !!this.rare, bbWinG: this.winG || 0, bonusVer: 'NORMAL' } }; return null; }
  /* 計算で進める時間（バイト・寝る）に入る前に、途中のゲームを片づける */
  settle() { if (!this.live && !this.flag && !this.inB) return; if (this.inB) { this.setLive(false); HALL.end(this.m); } this.drop(); this.reset(); }
  /* 計算で始まっていたボーナスには、途中から合流する */
  join() {
    const m = this.m, t = m.bonus.t, z = m.bonus.z || 0, lim = t === 'RB' ? 98 : this.k === 'gogo' || this.k === 'funky2' ? 266 : 280;
    this.inB = t; this.paid = Math.floor(rnd() * (Math.floor(lim / 14) - 1)) * 14; this.cnt = this.cntS = this.paid; this.pend = false; this.lamp = this.lampF = 0; this.free = this.counted = true; this.ver = 'N'; this.x2 = false; this.rep = 0; this.bet = this.betL = 0; this.hitE = 0;
    this.god = this.T.sz && t === 'BB' ? { n: 1 + Math.floor(rnd() * (z ? [0, 33, 55, 77, 99][z] : 21)), z, s: z > 0, first: false, no: false, hold: 0, drum: 0, view: '' } : null;
    this.music([[t === 'BB' ? this.song() : 'RB', 0]], true);
  }
  /* 席を立てる（ゲームの合間で、光ってもいない） */
  free2go() { return this.idle && !this.flag && !this.inB && !this.rep && !this.bet; }
  /* ---------- この台のゲームを、そのまま台データにする ---------- */
  setLive(on) { if (this.live === on) return; this.live = on; if (!on && this.inB && !this.free) { this.m.diff += this.left(); this.free = this.counted = true; } }
  reset() { this.setLive(false); this.md = [0, 0, 0]; this.pos = this.pos.map(p => Math.round(p) % 21); this.v = [0, 0, 0]; this.lamp = this.lampF = 0; this.flag = null; this.pend = false; this.inB = null; this.god = null; this.bl = 0; this.music(null); this.q.length = 0; this.wait = false; this.btn = [0, 0, 0]; this.can = [0, 0, 0]; this.counted = this.free = false; this.cnt = this.cntS = -1; this.who = -1; this.g = this.run(); this.mk = this.wk = this.c; }
}

/* ============================================================
 * 04c. お客さんの台の世話係
 *   どれだけ離れていても、座って打っている間も、全部の台を1ゲームずつ本当に動かす。
 *   台の上のデータは、この動きだけで1ずつ増える（まとめて足すことはしない）
 * ============================================================ */
const CROWD = {
  js: [], t: 0,
  init() { this.js = HALL.ms.filter(m => TYPES[m.type].slot).map(m => (m.jg = new Jug(m))); },
  /* 台が本当に動いている時間（家にいる間は、店の時計も台も止まっている） */
  run: () => WORLD.ready && (MODE === 'hall' || MODE === 'seat' || MODE === 'title') && S.min < CLOSE,
  /* 店内にいる（席に着く途中もふくむ） */
  near: () => (MODE === 'hall' || MODE === 'seat' && SEAT.busy) && PLAYER.z < 8.2,
  dist: (m) => Math.hypot(m.x + m.d * .5 - PLAYER.x, m.z - PLAYER.z),
  update(dt) {
    if (MODE === 'home') { if (!this.park) { this.park = true; RYU.rigs.forEach(r => r.leave()); } return; } this.park = false;
    const hall = this.near(), go = this.run(), in_ = MODE === 'hall' || MODE === 'seat'; if (hall !== this.was) { this.was = hall; this.t = RYU.t = 0; }
    if ((this.t -= dt) <= 0) { this.t = .2; for (const m of HALL.ms) m.ds = in_ && PLAYER.z < 8.2 ? this.dist(m) : 99; for (const j of this.js) j.near = j.m.ds < 7.5; }
    for (const j of this.js) { j.setLive(go && !!j.m.occ); j.tick(dt); } RYU.update(dt);
  }
};

/* ============================================================
 * 04d. お客さんが打っている龍哮
 *   machines/ryukou の台そのもの（抽選・液晶演出・釘と玉の物理・役物・LED・3Dの筐体）を
 *   ホールの中でそのまま動かす。読み込めなかった時は、これまでの絵のまま。
 * ============================================================ */
/* スマホ・タブレット（iPadはPCと同じ名乗りをするので、タッチの数でも見る）。メモリが少ないので、龍哮の着席中は店のぶんを降ろす */
const LOWMEM = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const RYU = {
  st: 0, rigs: [], X: null, cab: null, t: 0, f: 0, CAP: [[8, 5, 448], [7, 4, 384], [5, 3, 320], [3, 1, 256]],   // [動かす台数, 3Dで描く台数, 液晶の横]
  /* 入店の暗転中に、重い準備（読み込み・筐体づくり・シェーダー）を済ませて、歩いている時に固まらないようにする */
  async warm() {
    if (this.warmed) return; if (!this.st) this.load(); for (let i = 0; i < 120 && this.st === 1; i++) await wait(50); if (this.st !== 2) return; this.warmed = true;
    try {
      const R = WORLD.R, W = this.cap()[2]; if (!this.cab) this.mkCab(); /* 近づいた時に1台ずつ作ると、そのたびに一瞬止まるので、動かす台数ぶん先に作る */ while (this.rigs.length < this.cap()[0]) { this.rigs.push(new Rig(W)); await wait(0); }
      const g = this.rigs[0], c = this.cab, k = new THREE.PerspectiveCamera(40, 1, 10, 5000); k.position.set(0, 0, 1400); g.lcd.update(.02); g.lcd.render(.016); g.scr.material.uniforms.t.value = g.lcd.out.texture;
      const old = []; c.scene.traverse(o => { old.push([o, o.frustumCulled]); o.frustumCulled = false; }); R.setRenderTarget(WORLD.rt); R.render(c.scene, k); R.compile(WORLD.scene, WORLD.cam); R.setRenderTarget(null); for (const [o, f] of old) o.frustumCulled = f;
      /* 龍哮の効果音も、ここで作っておく（長くても2.5秒まで待つ） */ const e = SND.synth(); for (let i = 0; i < 50 && e && !e.ready; i++) await wait(50);
    } catch (e) { console.warn(e); }
  },
  near2(m) { let n = 0; for (const r of this.rigs) if (r.m && r.m !== m && r.m.ds < m.ds) n++; return n < 2; },
  cap() { return this.CAP[WORLD.lv] || this.CAP[1]; },
  async load() {
    if (this.st) return; this.st = 1;
    try {
      const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.text(); }, [src, css] = await Promise.all([get('./machines/ryukou/script.js'), get('./machines/ryukou/style.css')]);
      for (const m of css.matchAll(/@font-face\s*\{\s*font-family:\s*"(\w+)";\s*src:\s*(url\([^)]+\))/g)) { const f = new FontFace(m[1], m[2]); document.fonts.add(await f.load()); }
      const cut = (a, b) => { if (!s.includes(a)) throw new Error('ryukou: ' + a); s = s.replace(a, b); }; let s = src;
      cut('window.RY = { App, Save, SPECS, NAIL_SETS };', 'window.RY = { SPECS, BallWorld, Machine, Lcd, Cabinet, Director, AudioEngine, Led, LCD_ASPECT, LCD_RECT, LCD_HOLE, PL: POWER_LEFT, PR: POWER_RIGHT };'); cut('TextCache.size > 70', 'TextCache.size > 420'); cut("['moon', 'reach', 'dawn', 'sp1', 'zone', 'bonus', 'sp2', 'sp3', 'rush', 'lt']", '[]');
      /* 曲づくりで描画が止まらないように：響きの素は1回だけ作って使い回し、1小節ずつ書き出し、最後の音量調整は細かく分けて間をあける */
      cut('ir = c.createBuffer(2, n, sr); for (let k = 0; k < 2; k++) {', 'IR = AudioEngine.irs || (AudioEngine.irs = {}), ir = IR[sr] || c.createBuffer(2, n, sr); if (!IR[sr]) for (let k = 0; k < 2; k++) {'); cut('cv.buffer = ir;', 'cv.buffer = IR[sr] = ir;');
      cut('c < s.bars; c += 2', 'c < s.bars; c++'); cut('t1 = Math.min(len, t0 + bar * 2)', 't1 = Math.min(len, t0 + bar)');
      cut('for (const d of D) for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] * g * 1.2) * 0.82; return o;', 'for (const d of D) for (let a = 0; a < N; a += 50000) { for (let i = a, e = Math.min(N, a + 50000); i < e; i++) d[i] = Math.tanh(d[i] * g * 1.2) * 0.82; await new Promise(r => setTimeout(r, 0)); } return o;');
      const w = { OfflineAudioContext: window.OfflineAudioContext || window.webkitOfflineAudioContext }; new Function('window', 'THREE', s)(w, THREE); this.X = w.RY; this.st = 2;
    } catch (e) { console.warn('龍哮の台はかんたん表示にします', e); this.st = -1; }
  },
  update(dt) {
    if (!this.st && MODE === 'hall') this.load();
    if (this.st !== 2) { if (CROWD.run()) for (const m of WORLD.pach) this.simple(m, dt); return; } this.f++;
    for (const m of WORLD.pach) { if (!m.pc) m.pc = new Core(m); if (!m.pg) m.pc.tick(dt); }
    const hall = CROWD.near(), [N, , W] = this.cap();
    if ((this.t -= dt) <= 0) {
      this.t = .25; const L = hall ? WORLD.pach.filter(m => m.ds < (m.pg ? 9 : 8)).sort((a, b) => a.ds - (a.pg ? .8 : 0) - b.ds + (b.pg ? .8 : 0)).slice(0, N) : [];
      for (const r of this.rigs) if (r.m && !L.includes(r.m)) r.leave();
      /* 近い台から1台ずつ用意する */
      for (const m of L) if (!m.pg) { let r = this.rigs.find(q => !q.m); if (!r) { if (this.rigs.length >= N) break; r = new Rig(W); this.rigs.push(r); } r.enter(m); break; }
      if (L.length && !this.cab) this.mkCab(); if (LOWMEM && MODE === 'seat' && !hall && SND.re) { SND.re.songs = {}; SND.su = []; }
    }
    const A = this.rigs.filter(r => r.m); for (const r of A) r.tick(dt);
    /* 液晶は、いちばん近い台を毎コマ、ほかは順番に */
    if (A.length) { A.sort((a, b) => a.m.ds - b.m.ds); const C = WORLD.cam, see = A.filter(r => (r.see = WORLD.sees(r.m))), l = see.length ? [see[0]] : [], nw = A.find(r => !r.lit && !l.includes(r)); /* 用意したての台は、見える前に1枚描いておく */ if (nw) l.push(nw); else if (see.length > 1) l.push(see[1 + this.f % (see.length - 1)]); for (const r of l) { if (r.lcd.w !== W) r.lcd.resize(W, Math.round(W / this.X.LCD_ASPECT), 0); r.lcd.render(dt); r.scr.material.uniforms.t.value = r.lcd.out.texture; r.lit = true; } }
  },
  /* 台のプログラムを読めなかった時（とタイトル画面）：1回転ずつ、実際の速さで進める */
  simple(m, dt) { if (m === SEAT.m) return; if (m.bonus) { if ((m.bonus.left -= dt / 20) <= 0) HALL.end(m); return; } if (!m.occ || HALL.bye(m)) return; if ((m.ft = (m.ft === undefined ? rnd() * 10 : m.ft) - dt) <= 0) { m.ft = 6 + rnd() * 7; HALL.pachiSpin(m); } },
  /* ---------- 3Dの筐体（近い台だけ。1つの筐体を、台ごとの状態に着せかえて描く） ---------- */
  mkCab() {
    const X = this.X, b = new X.BallWorld(NAILO.opt), c = this.cab = new X.Cabinet(WORLD.R, b.board, null); c.hall.visible = false; const S0 = c.scene;
    S0.traverse(o => { o.layers.enableAll(); o.castShadow = o.receiveShadow = false; const m = o.material; if (m && m.isShaderMaterial && !m.userData.lin) { m.userData.lin = 1; m.fragmentShader = m.fragmentShader.replace(/void\s+main\s*\(\s*\)/, 'void main_g()') + '\nvoid main(){ main_g(); gl_FragColor.rgb = pow(max(gl_FragColor.rgb, vec3(0.)), vec3(2.2)) * 1.15; }'; } });
    /* 上の看板（機種名の帯と重なる）は、ほかの台とそろえて外す。明るさはホールの照明に合わせる */
    const B = new THREE.Box3(); S0.updateMatrixWorld(true); S0.traverse(o => { if (o.isMesh && !o.isInstancedMesh) { B.setFromObject(o); if (B.min.y > 215 && B.max.y > 300) o.visible = false; } if (o.isDirectionalLight || o.isHemisphereLight) o.intensity *= .62; }); S0.environmentIntensity = .72;
    /* 外箱 */
    const bm = new THREE.MeshStandardMaterial({ color: 0x14161c, metalness: .3, roughness: .6, envMapIntensity: .5 }), bx = (x, y, z, w, h, d) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bm); q.position.set(x, y, z); S0.add(q); }; bx(-251, -118, -160, 7, 794, 330); bx(251, -118, -160, 7, 794, 330); bx(0, -513, -160, 508, 7, 330); bx(0, 279, -160, 508, 7, 330);
    this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = false; this.cam.matrixWorldAutoUpdate = false; this.M = new THREE.Matrix4(); this.V = new THREE.Vector3();
  },
  U: .8 / .794 / 1000,
  /* このコマで3Dにする台を決める（止め絵の筐体は、先にかくしておく） */
  prep() {
    const c = this.cab, K = this.cap()[1], L = this.L = c && CROWD.near() ? this.rigs.filter(r => r.m && r.ready && r.m.ds < 4.2 && WORLD.sees(r.m)).sort((a, b) => a.m.ds - b.m.ds).slice(0, K) : []; for (const r of this.rigs) r.show(L.includes(r));
  },
  /* ホールを描いたあと、同じ画面・同じ奥行きの中に筐体を描き足す */
  draw(R, C) {
    const L = this.L, c = this.cab; if (!L || !L.length) return;
    const ac = R.autoClear, U = this.U; R.autoClear = false;
    for (const r of L) {
      const m = r.m, k = this.cam; c.nails.visible = m.ds < 2.6; r.dress(c); c.update(r.dtc, r.world); r.undress(c); r.dtc = 0;
      this.M.makeRotationY(Math.PI / 2 * m.d).setPosition(m.x + m.d * this.Z, .64 + 517 * U, m.z).invert(); k.matrixWorld.multiplyMatrices(this.M, C.matrixWorld); const e = k.matrixWorld.elements; e[12] /= U; e[13] /= U; e[14] /= U; k.matrixWorldInverse.copy(k.matrixWorld).invert(); k.projectionMatrix.copy(C.projectionMatrix); k.projectionMatrix.elements[14] /= U; k.projectionMatrixInverse.copy(k.projectionMatrix).invert(); R.render(c.scene, k);
    }
    R.autoClear = ac;
  },
  Z: .026
};
const NAILO = { opt: { heso: 11.6, jump: .3, yori: 1.4, warpCut: 3.2 } };
const RCS = ['drop', 'dropT', 'dropV', 'jaw', 'jawT', 'eye', 'headShake', 'power', 'pushMode', 'pushDown', 'rumble', 'rightNavi', 'gateFlash', 'time'];
/* 龍哮1台の中身。抽選・保留・ラウンド・RUSHは本物の台のプログラムで、いつも1回転ずつ進む。
   近くにいる時は Rig（玉・液晶・役物）がこれにつながり、離れている時は玉の入り方と演出の長さだけを簡単にして続ける */
class Core {
  constructor(m) { this.m = m; this.q = new RYU.X.Machine(RYU.X.SPECS.m319); this.dat = (n, d) => this.ev(n, d); this.q.listeners = [this.dat]; this.t = 0; this.bt = rnd() * .6; if (m.bonus) HALL.end(m); }
  link(f) { this.q.listeners = f ? [this.dat, f] : [this.dat]; if (!f) { const q = this.q; this.t = q.spin ? 2 : 1.5; } }
  /* 図柄が止まるまでの時間（液晶の演出の長さに合わせる） */
  len(s) { const w = s.wait || 0; return ({ none: w >= 3 ? 2.8 : w === 2 ? 3.9 : w === 1 ? 5.3 : 6.7, nreach: 13, sp1: 34, sp2: 46, sp3: 56, full: 20, freeze: 24, r_none: 1.6, r_reach: 5, r_sp: 20, r_direct: 2 }[s.pattern] || 6) + (s.hit ? 4 : 0); }
  ev(n, d) {
    const m = this.m, q = this.q;
    if (n === 'pay') m.diff += d.n;
    else if (n === 'spinStart') { this.t = this.len(d); if (!q.rushLike) { m.g++; m.since++; if (m.g % 20 === 0) HALL.plot(m); } }
    else if (n === 'bonusStart') { this.t = 3.5; if (d.from === 'normal') HALL.hit(m, 'BB', 9); else m.bb++; m.chain = Math.max(m.chain, d.chain); }
    else if (n === 'bonusEnd') this.t = 2.8;
    else if (n === 'rushStart') { m.since = 0; if (!m.bonus) m.bonus = { t: 'BB', left: 9 }; this.t = 5; q.canStart = false; }
    else if (n === 'toNormal' || n === 'rushEnd') { HALL.end(m); HALL.plot(m); this.t = n === 'rushEnd' ? 8 : 1.6; q.canStart = false; }
  }
  tick(dt) {
    const m = this.m, q = this.q; if (m === SEAT.m) return; if (this.free2go()) HALL.bye(m); const on = m.occ && S.min < CLOSE; if (!on && q.state === 'normal' && !q.spin && !q.holds.length) return;
    q.tick(dt); if ((this.t -= dt) <= 0) { if (q.spin) q.endSpin(); else if (q.state === 'bonus') { if (q.attPhase === 'wait') q.openAttacker(); else if (q.attPhase === 'off') q.leaveBonus(); } else q.canStart = true; }
    if (!on || (this.bt -= dt) > 0) return; this.bt += .6; if (q.state === 'normal') { if (q.holds.length >= 4 || m.occ.bye) return; m.diff--; if (rnd() < 1 / (250 / NAILS[m.nail].rot + 1)) q.ballIn('heso'); return; }
    m.diff--; if (q.state === 'bonus') { if (q.attPhase === 'open' && rnd() < .85) q.ballIn('att'); } else if (q.denT > 0) { if (rnd() < .8) q.ballIn('den'); } else if (rnd() < .6) q.gate();
  }
  free2go() { const q = this.q; return q.state === 'normal' && !q.spin && !q.holds.length; }
  /* 大当りの途中なら、残りの出玉と、この先の連チャンを計算する */
  rest() { const q = this.q; if (q.state === 'normal') return null; let pay = q.state === 'bonus' ? Math.max(0, q.rounds - q.round) * 150 : 0, bb = 0, lt = q.state === 'lt'; if (q.state !== 'bonus' || (q.after && q.after.rush)) while (rnd() < (lt ? .887 : .746) && bb < 60) { bb++; pay += rnd() < (lt ? .4 : .32) ? 3000 : 1500; if (!lt && rnd() < .06) lt = true; } return { end: true, diff: Math.round(pay * .95), bb }; }
  settle() { const m = this.m, r = this.rest(); if (r) { m.diff += r.diff; m.bb += r.bb; m.chain = Math.max(m.chain, this.q.chain + r.bb); HALL.end(m); } this.reset(); }
  reset() { if (this.m.pg) this.m.pg.leave(); this.q.resetState(); this.t = 0; }
}
class Rig {
  constructor(w) {
    const X = RYU.X; this.m = null; this.dtc = 0; this.ready = false; this.world = new X.BallWorld(NAILO.opt); this.lcd = new X.Lcd(WORLD.R, w, Math.round(w / X.LCD_ASPECT), 0); this.lcd.soft = !S.set.flash;
    this.cs = { led: new X.Led(), drop: 0, dropT: 0, dropV: 0, jaw: .05, jawT: .05, eye: .8, eyeC: new THREE.Color(1.9, 1.1, .25), headShake: 0, power: X.PL, pushMode: 'off', pushDown: 0, rumble: 0, rightNavi: false, gateFlash: 0, time: 0 };
    this.aud = SND.rig(this); this.mc = new X.Machine(X.SPECS.m319); this.dir = new X.Director({ lcd: this.lcd, cab: this.cs, audio: this.aud, m: this.mc, ui: { navi() {}, pushHint() {}, saveResult() {} }, save: { data: { set: { reba: false } } } });
    const r = X.LCD_RECT, U = RYU.U, g = new THREE.ShapeGeometry(new THREE.Shape(X.LCD_HOLE.map(p => new THREE.Vector2((p[0] - r.x) * U, (p[1] - r.y) * U)))), gp = g.attributes.position, gu = g.attributes.uv; for (let i = 0; i < gp.count; i++) gu.setXY(i, gp.getX(i) / U / r.w + .5, gp.getY(i) / U / r.h + .5); this.scr = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { t: { value: this.lcd.out.texture } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor = vec4(pow(texture2D(t, u).rgb, vec3(2.2)) * 1.15, 1.); }' })); this.scr.visible = false; WORLD.scene.add(this.scr);
    this.hl = [0, 0, 0]; this.hr = [0, 0, 0]; this.tl = [0, 0, 0]; this.tr = [0, 0, 0]; this.balls = 25;
  }
  enter(m) {
    this.m = m; m.pg = this; const q = this.mc = this.dir.m = m.pc.q; this.ready = false; this.fireT = 0; this.warm = 0; this.pushT = 0; this.who = -1; this.lit = false; this.dtc = 0; this.world.balls.length = 0; this.world.events.length = 0; for (const k of ['den', 'att']) this.world.setDoor(k, false); const c = this.cs; c.drop = c.dropT = 0; c.led.over = null; c.pushMode = 'off'; c.rightNavi = false; c.rumble = 0;
    const stop = !q.canStart; this.dir.baseStage = m.i % 2; this.dir.endDemo(); if (stop && !q.spin) m.pc.t = 0; this.lcd.reels.forEach(r => r.snap(1 + Math.floor(rnd() * 9))); m.pc.link((n, d) => { this.dir.event(n, d); this.ev(n, d); }); this.world.setDoor('den', q.denT > 0);
    /* 途中から見る台：いまの場面（変動中・大当り中・RUSH中）の演出から始める */
    const D = this.dir; if (q.state === 'bonus') { D.total = q.pay; if (q.attPhase === 'off') D.event('bonusEnd', { spin: q.after, pay: q.pay, chain: q.chain }); else { if (q.attPhase === 'open') q.round = Math.max(0, q.round - 1); q.attPhase = 'wait'; q.attT = 1e9; D.event('bonusStart', { spin: q.after, from: q.chain > 1 ? 'rush' : 'normal', chain: q.chain, since: m.since }); } }
    else if (q.rushLike) { if (q.spin) { D.rushScene(q.state === 'lt'); D.total = q.pay; D.ledBase(); D.bgm(q.state === 'lt' ? 'lt' : 'rush', .2); D.event('spinStart', q.spin); } else D.event('rushStart', { lt: q.state === 'lt', first: false, up: false }); } else if (q.spin) D.event('spinStart', q.spin);
    /* 大当り中の台：図柄は、そろった当たりの数字で止めておく */ if (q.state === 'bonus' && q.after && q.after.sym) this.lcd.reels.forEach((r, i) => r.snap(q.after.sym[i]));
    this.scr.position.set(m.x + m.d * .0085, .64 + (RYU.X.LCD_RECT.y + 517) * RYU.U, m.z - m.d * RYU.X.LCD_RECT.x * RYU.U); this.scr.rotation.y = Math.PI / 2 * m.d; this.scr.visible = false; this.ldt = 0; this.dir.update(.02); this.lcd.update(.02);
  }
  /* 遠くなった台：中身はそのまま、絵と玉だけを片づける */
  leave() { const m = this.m; if (!m) return; m.pc.link(null); m.pg = null; this.m = null; this.scr.visible = false; this.aud.off(); WORLD.pachShow(m, false, false); this.show3 = false; }
  ev(n, d) { if (!this.m) return; if (n === 'pay') this.balls = Math.min(400, this.balls + d.n); else if (n === 'door') this.world.setDoor(d.id, d.open); }
  person() { const r = seeded((this.who + 5) * 37); this.p = { stop: r() < .6, push: .3 + r() * .9, look: r() }; }
  tick(dt) {
    const m = this.m, X = RYU.X, q = this.mc, c = this.cs, w = this.world, on = m.occ && S.min < CLOSE && m !== SEAT.m; if (on && this.who !== m.occ.v) { this.who = m.occ.v; this.person(); } if (m.pc.free2go()) HALL.bye(m);
    /* 見え始めは、少し先まで玉を流しておく */
    let k = 1; if (!this.ready) { this.warm += dt; k = on ? 6 : 1; if (this.lit && this.warm > (on ? .7 : .1)) { this.ready = true; this.scr.visible = !this.show3; WORLD.pachShow(m, true, !!this.show3); } }
    for (let i = 0; i < k; i++) {
      this.fireT -= dt; const right = c.rightNavi || q.rushLike || q.state === 'bonus'; c.power = on ? c.power + ((right ? X.PR : X.PL) - c.power) * (1 - Math.exp(-dt * 6)) : 0;
      /* 保留が満タンの間は打ち出しを止める人もいる */
      const hold = !right && this.p && (this.p.stop && q.holds.length >= 4 || m.occ && m.occ.bye); if (on && this.fireT <= 0 && !hold && w.balls.length < 60 && Math.abs(c.power - (right ? X.PR : X.PL)) < 6) { this.fireT = .6; w.shoot(right ? X.PR : X.PL); this.balls = Math.max(12, this.balls - 1); m.diff--; if (k === 1) this.aud.se('fire', { v: .28 }); }
      w.update(dt); const E = w.events; for (const e of E) { if (e.t === 'in') { if (e.id !== 'out') { q.ballIn(e.id); if (k === 1) { if (e.id === 'heso') this.aud.se('heso', { v: .4 }); else if (e.id !== 'att' && e.id !== 'den') this.aud.se('pay', { v: .6 }); } } } else if (e.t === 'gate') q.gate(); else if (e.t === 'foul' || e.t === 'lost') { m.diff++; this.balls++; } else if (k === 1) this.aud.physics(e); } E.length = 0;
    }
    q.tick(dt); this.dir.update(dt); /* 見えていない台の液晶は、まとめて進める */ this.ldt = (this.ldt || 0) + dt; if (this.see || (RYU.f + m.i) % 5 === 0) { this.lcd.update(Math.min(.1, this.ldt)); this.ldt = 0; } c.led.update(dt); this.dtc = Math.min(.1, this.dtc + dt);
    /* ボタンの出番では押す */
    if (c.pushMode !== 'off' && on) { this.pushT += dt; const t = this.p.push; this.tl[0] = -.13; this.tl[1] = this.pushT > t ? .155 : .185; this.tl[2] = .125; if (this.pushT > t && !this.pushed) { this.pushed = true; this.dir.press(); } if (this.pushT > t + .25) { this.pushed = false; this.pushT = t - .12; } } else { this.pushT = 0; this.pushed = false; this.tl[0] = this.tl[1] = this.tl[2] = 0; }
    /* ハンドルを持つ手：右打ちでは少しひねる */
    const tw = clamp((c.power - X.PL) / (X.PR - X.PL), 0, 1); this.tr[0] = -.006 * tw; this.tr[1] = .010 * tw; this.tr[0] += .004; this.tr[1] -= .012; this.tr[2] = this.show3 ? .082 : .034; const e = 1 - Math.exp(-dt * 11); for (let i = 0; i < 3; i++) { this.hl[i] += (this.tl[i] - this.hl[i]) * e; this.hr[i] += (this.tr[i] - this.hr[i]) * e; }
    this.aud.at(m);
  }
  show(b) { if (this.m && this.ready && !!this.show3 !== b) { this.show3 = b; this.scr.visible = !b; WORLD.pachShow(this.m, true, b); } }
  dress(c) { const s = this.cs; for (const k of RCS) c[k] = s[k]; c.eyeC.copy(s.eyeC); const a = c.led, b = s.led; for (const k of ['uLT', 'uLG', 'uLP']) a.u[k].value = b.u[k].value; a.u.uLA.value.copy(b.u.uLA.value); a.u.uLB.value.copy(b.u.uLB.value); a.gain = b.gain; a.boost = b.boost; a.over = null; c.board = this.world.board; c.lcdMat.uniforms.t.value = this.lcd.out.texture; c.setTray(this.balls, .016); }
  undress(c) { const s = this.cs; for (const k of RCS) s[k] = c[k]; }
}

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
const uni = { time: { value: 0 }, day: { value: 0 }, refTex: { value: null }, refMat: { value: new THREE.Matrix4() }, refOn: { value: 1 }, refPx: { value: new THREE.Vector2(1, 1) } };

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
    for (const o of take) { let g = o.name, p = o.parent; while (p && p.parent && p !== hall.scene) { g = p.name || g; p = p.parent; } const zone = /^ext/.test(g) ? 'ext' : /^hall/.test(g) ? 'hall' : 'lit'; const m = this.staticMat(o.material.name, o.material.name === 'leather' ? 'lit' : zone); if (!m) continue;
      /* 天井の間接照明の箱：下のふちが天井の面とほぼ重なって点々と光っていたので、少し上へ離す */
      if (o.material.name === 'cove_in') { const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) if (P.getY(i) < 2.97) P.setY(i, 2.99); }
      if (o.material.name === 'ceil') { m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = -4; }
      const me = new THREE.Mesh(o.geometry, m); me.matrixAutoUpdate = false; me.userData.zone = zone; me.userData.mat = o.material.name; if (o.material.name === 'glass') { me.renderOrder = 5; this.glassMesh = me; } this.statics.add(me); }
    this.skirt = new THREE.Mesh(new THREE.BoxGeometry(16, 3, 14.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(.20, .13, .08), side: THREE.BackSide })); this.skirt.position.set(.4, -1.502, .2); this.skirt.visible = false; this.scene.add(this.skirt);
    this.scene.add(this.statics); this.sky(); this.outside(); this.boards(); this.door();
    load('台を設置しています'); this.machines(models); this.initPost();
    load('お客さんを呼んでいます'); await this.loadPeople(); CROWD.init(); VEND.build();
    this.bakeEnv(); this.ready = true;
  },
  /* ---------- 材質 ---------- */
  solid(n) { const m = MATS[n]; return { color: m[1] ? '#ffffff' : m[0], map: m[1] ? this.tex[m[0]] : null, rep: m[1] ? 1 / m[1] : 1, rough: m[2], metal: m[3], em: m[4] || 0 }; },
  staticMat(n, zone) {
    const key = n + '|' + zone, side = n === 'city_x'; if (this.mats[key]) return this.mats[key]; let m;
    if (GLOW[n]) { m = new THREE.MeshBasicMaterial({ color: hx(GLOW[n][0]).multiplyScalar(GLOW[n][1]) });
      /* 向かいの店の中：棚・柱・商品のシルエット */
      if (/^em_shop/.test(n)) { m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; float hh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }').replace('#include <opaque_fragment>', `{ vec2 q = vWp.xy; float fx = fract(q.x / .92); float fr = step(.05, fx); float sy = floor(q.y / .38), fy = fract(q.y / .38); vec2 id = vec2(floor(q.x / .13), sy); float it = step(fy, .25 + .5 * hh(id)) * step(.12, fract(q.x / .13)) * step(.3, hh(id + 3.)); vec3 ic = .25 + .75 * vec3(hh(id + 1.), hh(id + 2.), hh(id + 5.)); vec3 c = mix(vec3(1.), ic, it * .85); c *= mix(.35, 1., step(.09, fy)); c *= .55 + .45 * smoothstep(.2, 1.9, q.y); outgoingLight *= c * mix(.06, 1., fr); }\n#include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'shop'; } }
    else if (n === 'neon') m = new THREE.MeshBasicMaterial({ map: this.tex.poster, color: hx('#ff7a45').multiplyScalar(5.5), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    else if (n === 'neon_w') m = new THREE.MeshBasicMaterial({ map: this.tex.poster, color: hx('#fff0dc').multiplyScalar(3.4), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    else if (n === 'art_em') m = new THREE.MeshBasicMaterial({ map: this.tex.poster, color: new THREE.Color(1.15, 1.12, 1.08) });
    /* 向かいのビル：階ごとの窓・窓枠・ひさしの影・ガラスの空の映り込み。夜は部屋の明かりがつく */
    else if (n === 'city' || side) m = new THREE.ShaderMaterial({ uniforms: { d: uni.day }, vertexShader: 'varying vec3 w; void main(){ vec4 q = modelMatrix * vec4(position, 1.); w = q.' + (side ? 'zyx' : 'xyz') + '; gl_Position = projectionMatrix * viewMatrix * q; }', fragmentShader: `varying vec3 w; uniform float d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
      float box(vec2 p, vec2 a, vec2 b, vec2 e){ vec2 q = smoothstep(a - e, a + e, p) * smoothstep(b + e, b - e, p); return q.x * q.y; }
      void main(){ float id = floor(w.z * 100. + .5), k = h(vec2(id, 3.)); float fh = 2.55 + k * .5, bw = 1.25 + h(vec2(id, 9.)) * .9; vec2 g = vec2(w.x / bw + h(vec2(id, 1.)), (w.y - 2.6) / fh), c = floor(g), f = fract(g), e = max(fwidth(g), vec2(.0008)); float r = h(c + id), wide = step(.5, k);
        vec3 wall = k < .33 ? vec3(.46, .41, .36) : k < .66 ? vec3(.36, .38, .41) : vec3(.40, .29, .23); wall *= .88 + .16 * vn(w.xy * vec2(3., .7)) + .08 * vn(w.xy * 22.); vec2 tl = abs(fract(w.xy * vec2(4.2, 8.4)) - .5); wall *= 1. - .10 * step(.66, k) * smoothstep(.40, .5, max(tl.x, tl.y)) * smoothstep(.5, .1, e.x * 4.);
        /* 階の境目の出っぱりと、その下の影 */
        wall *= mix(1., 1.22, box(f, vec2(-1., .0), vec2(2., .07), e)); wall *= mix(1., .62, smoothstep(.80, 1., f.y));
        vec2 a = mix(vec2(.17, .27), vec2(.05, .24), wide), b = mix(vec2(.83, .84), vec2(.95, .84), wide); float fr = box(f, a, b, e), gl = box(f, a + vec2(.022, .02), b - vec2(.022, .02), e) * (1. - box(f, vec2(.488, 0.), vec2(.512, 1.), e));
        float y = (w.y - 2.6) / 11.; vec3 sky = mix(vec3(.30, .40, .50), vec3(.50, .68, .90), smoothstep(0., 1., y + (vn(w.xy * vec2(.35, .5) + id) - .5) * .7)); vec3 room = mix(vec3(.045, .05, .055), vec3(.52, .49, .43), step(.52, r) * step(1. - fract(r * 7.) * .8, (f.y - a.y) / (b.y - a.y))); vec3 day = mix(room, sky, .46); day *= mix(.42, 1., smoothstep(b.y, b.y - .11, f.y)) * mix(.8, 1., smoothstep(a.x, a.x + .05, f.x));
        float on = step(.46, h(c * 1.7 + id + 5.)); vec3 lit = mix(vec3(1., .66, .34), vec3(.72, .86, 1.), step(.6, fract(r * 13.))) * (.55 + .8 * fract(r * 5.)) * (.7 + .3 * f.y); vec3 ngt = mix(vec3(.018, .024, .040), lit * mix(1., .5, step(.52, r)), on);
        vec3 o = mix(wall * mix(vec3(.05, .055, .075), vec3(.95, .98, 1.02), d), vec3(.05, .052, .058) * mix(.4, 1.5, d), fr); o = mix(o, mix(ngt, day, d), gl); gl_FragColor = vec4(o * mix(1., .80, d), 1.); }` });
    else if (n === 'glass') { m = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: .03, metalness: 0, transparent: true, opacity: .12, side: THREE.DoubleSide, envMapIntensity: 1.2, depthWrite: false }); }
    else {
      const q = n === 'art' ? { color: '#ffffff', map: this.tex.poster, rep: 1, rough: .35, metal: 0 } : this.solid(n);
      m = new THREE.MeshStandardMaterial({ color: q.color, map: q.map, roughness: q.rough, metalness: q.metal, lightMap: this.tex['lm_' + zone] || null, lightMapIntensity: LM_SCALE, envMapIntensity: zone === 'lit' ? .5 : 1, side: n === 'leaf' ? THREE.DoubleSide : THREE.FrontSide }); if (m.lightMap) m.lightMap.channel = 1;
      const refl = zone === 'hall' && (n === 'floor' || n === 'floor_black'), out = zone === 'out', ext = zone === 'ext' || out, rep = q.rep;
      m.customProgramCacheKey = () => `st${refl}${ext}${out}${/^bld\d/.test(n)}${rep}${zone === 'lit'}`;
      m.onBeforeCompile = (s) => {
        /* 輪郭の画素で、焼き込みの明るさを面の外側から読んでしまい、点々と光るのを防ぐ */
        const cen = (c) => c.replace(/varying vec2 v(LightMapUv|MapUv)/g, 'centroid varying vec2 v$1'); s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', cen(THREE.ShaderChunk.uv_pars_vertex)); s.fragmentShader = s.fragmentShader.replace('#include <uv_pars_fragment>', cen(THREE.ShaderChunk.uv_pars_fragment));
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
        /* 通路の途中で切れていた床の黒い帯を、島を囲む線につなげる */
        if (refl && n === 'floor') s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
 { vec2 f = fwidth(vWp.xz) * .7 + .0008; vec2 q = vWp.xz; float bx = smoothstep(.06 + f.x, .06 - f.x, abs(q.x - 3.26)) * step(-5.46, q.y) * step(q.y, 4.42); float bz = smoothstep(.06 + f.y, .06 - f.y, abs(q.y + 5.40)) * step(-6.70, q.x) * step(q.x, 3.32); float bw = smoothstep(.06 + f.x, .06 - f.x, abs(q.x + 6.76)) * step(-5.46, q.y) * step(q.y, 4.42); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .010, .009), max(bx, max(bz, bw)) * .96); }`);
        /* となりの建物の壁：パネルの目地と、雨の筋・色むら */
        if (out && /^bld\d/.test(n)) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
 { vec3 gn = normalize(cross(dFdx(vWp), dFdy(vWp))); vec2 q = abs(gn.x) > .6 ? vWp.zy : vWp.xy, f = fwidth(q) + .004, g = abs(fract(q / vec2(1.8, .9)) - .5) * vec2(1.8, .9); float j = max(smoothstep(.9 - .012 - f.x, .9 - .004, g.x) * step(f.x, .2), smoothstep(.45 - .012 - f.y, .45 - .004, g.y) * step(f.y, .2)); vec2 id = floor(q / vec2(1.8, .9) + .5); float r = fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5), st = sin(q.x * 9.1 + sin(q.x * 23.) * 1.7) * sin(q.x * 3.7); diffuseColor.rgb *= (1.45 + .16 * r + .10 * st * smoothstep(0., 3., q.y)) * (1. - .5 * j) * mix(.72, 1., smoothstep(0., .7, q.y)); }`);
        if (ext) { s.uniforms.uDay = uni.day; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uDay;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n { vec3 wn = inverseTransformDirection(normal, viewMatrix); float up = wn.y * .5 + .5; float ao = ${out ? 'vWp.z < 7.7 ? clamp(.5 + vWp.y * .07, .5, .85) : 1.' : 'clamp((vWp.z - 7.6) * .35 + .45, .45, 1.)'}; reflectedLight.indirectDiffuse += diffuseColor.rgb * uDay * ao * (mix(vec3(.55,.52,.5), vec3(1.0,1.12,1.3), up) * 1.75 + max(dot(wn, normalize(vec3(-.4,.7,.6))), 0.) * vec3(1.35,1.2,1.0) * step(9.3, vWp.z + wn.z * 2.) ); ${out ? '/* 夜の街灯（15.7mおき） */ vec3 lq = vec3(9.2 - vWp.x, 4.3 - vWp.y, 10.95 - vWp.z); lq.x -= 15.7 * floor(lq.x / 15.7 + .5); reflectedLight.indirectDiffuse += diffuseColor.rgb * (1. - uDay) * (vec3(.055, .055, .070) * (.6 + .4 * up) + vec3(1., .93, .8) * 4.2 * max(dot(wn, normalize(lq)), 0.) / dot(lq, lq)); lq = vec3(9.1, 2.25, .7) - vWp; reflectedLight.indirectDiffuse += diffuseColor.rgb * (1. - .9 * uDay) * vec3(1., .86, .66) * .8 * clamp(dot(wn, normalize(lq)) + .15, 0., 1.) / (dot(lq, lq) + .15) * step(8.6, vWp.x); reflectedLight.indirectSpecular *= .06 + .14 * uDay;' : ''} }`); }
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
    const ms = HALL.ms, slots = ms.filter(m => TYPES[m.type].slot), pach = ms.filter(m => !TYPES[m.type].slot), M4 = new THREE.Matrix4(); let add = (g, mat, n) => { const o = new THREE.InstancedMesh(g, mat, n); o.frustumCulled = false; this.scene.add(o); return o; };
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
    const MV = new Set(['knob', 'btn', 'btn_ring', 'btn_red']); place(add(this.mergeSolid(part.slot.filter(o => !skip.has(o.material.name) && !MV.has(o.material.name))), this.solidMat(.62), slots.length), slots, body);
    /* レバー・MAX BET・停止ボタン（押すと動く。押せる間は枠が赤く光る） */
    { const l = part.slot.filter(o => MV.has(o.material.name)), g = this.mergeSolid(l), P = g.attributes.position, K = new Float32Array(P.count); let a = 0; for (const o of l) { const c = o.geometry.attributes.position.count, nm = o.material.name; for (let i = a; i < a + c; i++) { const x = P.getX(i), j = clamp(Math.round((x + .035) / .07), 0, 2); K[i] = nm === 'knob' ? 1 : nm === 'btn_red' ? 2 : nm === 'btn_ring' ? 6 + j : P.getZ(i) > .13 ? 3 + j : 0; } a += c; } g.setAttribute('aK', new THREE.BufferAttribute(K, 1)); const N = slots.length; this.btA = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.btB = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('iA', this.btA); g.setAttribute('iB', this.btB);
      const m = this.solidMat(.62), f = m.onBeforeCompile; m.onBeforeCompile = (s) => { f(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aK; attribute vec4 iA, iB; varying vec3 vLt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLt = vec3(0., 0., 1.); if (aK > .5 && aK < 1.5) { transformed.y -= iA.x * .026; transformed.z -= iA.x * .005; } else if (aK > 1.5 && aK < 2.5) vLt.x = iA.w; else if (aK > 2.5 && aK < 5.5) { float d = aK < 3.5 ? iB.x : aK < 4.5 ? iB.y : iB.z; transformed.z -= d * .0045; vLt.z = mix(.30, .85, mod(floor(floor(iB.w + .5) / exp2(aK - 3.)), 2.)); } else if (aK > 5.5) { float w = floor(iB.w + .5), k = aK - 6.; vLt.y = mod(floor(w / exp2(k)), 2.); }'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLt;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n').replace('#include <opaque_fragment>', 'outgoingLight *= vLt.z; outgoingLight += vec3(1.5, .10, .06) * vLt.x + vec3(2.6, .05, .03) * vLt.y;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'mv'; place(add(g, m, N), slots, body); }
    const fr = add(geo('slot', 'frame'), new THREE.MeshStandardMaterial({ roughness: .2, metalness: .3, envMapIntensity: .7 }), slots.length); place(fr, slots, body);
    this.sLed = add(geo('slot', 'led'), glow(3.2), slots.length); place(this.sLed, slots, body); const c = new THREE.Color(); slots.forEach((m, i) => { m.si = i; fr.setColorAt(i, c.set(TYPES[m.type].frame)); this.sLed.setColorAt(i, c.set(TYPES[m.type].led)); });
    for (const t of ['aime', 'gogo', 'funky2', 'god']) { const l = slots.filter(m => m.type === t); place(add(geo('slot', 'panel'), pan('slot_' + t), l.length), l, body); }
    /* リール */
    const rg = new THREE.PlaneGeometry(.258, .136), n = slots.length, pos = this.reelPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), spin = this.reelSpin = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), wn = this.reelWin = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2), kind = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); rg.setAttribute('iP', pos); rg.setAttribute('iS', spin); rg.setAttribute('iW', wn); rg.setAttribute('iK', kind);
    slots.forEach((m, i) => { kind.setX(i, m.type === 'funky2' ? 1 : 0); pos.setXYZ(i, Math.floor(rnd() * 21), Math.floor(rnd() * 21), Math.floor(rnd() * 21)); });
    const rm = new THREE.ShaderMaterial({ uniforms: { a: { value: this.tex.reel_a }, f: { value: this.tex.reel_f } }, vertexShader: `attribute vec3 iP, iS; attribute vec2 iW; attribute float iK; varying vec2 u, vW; varying vec3 vP, vS; varying float vK; void main(){ u = uv; vP = iP; vS = iS; vK = iK; vW = iW; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D a, f; varying vec2 u, vW; varying vec3 vP, vS; varying float vK; vec2 gx, gy; /* 列の境目で画像の細かさが飛ばないよう、なめらかな傾きを渡す */ vec3 T(vec2 q){ return vK > .5 ? textureGrad(f, q, gx, gy).rgb : textureGrad(a, q, gx, gy).rgb; }
        void main(){ float c = floor(u.x * 3.), x = fract(u.x * 3.); float w = fwidth(u.x) * 3.; float e = smoothstep(-w * .5, .035 + w * .5, x) * smoothstep(-w * .5, .035 + w * .5, 1. - x); float p = c < .5 ? vP.x : c < 1.5 ? vP.y : vP.z, s = c < .5 ? vS.x : c < 1.5 ? vS.y : vS.z; float y = (1. - u.y) * 2. - 1.; float an = asin(clamp(y * .93, -1., 1.)) / 1.194; float k = p + an * 1.72 + .5; { vec2 h = vec2(u.x, an * 1.72 / 21.); gx = dFdx(h); gy = dFdy(h); } vec2 q = vec2((c + clamp(x * 1.06 - .03, .012, .988)) / 3., k / 21.);
        vec3 col = T(q); /* 1コマの間に動く分だけ、縦に流れて見える */ if (s > .02) { vec3 b = vec3(0.); for (int i = -6; i <= 6; i++) b += T(q + vec2(0., float(i) * s / 273.)); col = b / 13.; }
        /* 揃った図柄の点滅（色の部分だけ暗くなる）。3: ファンキー2の777（まわりも暗く） */
        float md = vW.y; if (md > .5) { float row = floor(k - p + 1.); float on = row > -.5 && row < 2.5 ? mod(floor(vW.x / exp2(c * 3. + row)), 2.) : 0.; float wt = smoothstep(.55, .86, min(col.r, min(col.g, col.b))); if (md < 1.5) col *= mix(1., mix(.40, 1., wt), on); else { float dk = md > 2.5 ? .40 : 1.; col *= on > .5 ? mix(dk, .15, wt) : .15; } } float sh = 1. - .62 * y * y * y * y - .12 * y * y; gl_FragColor = vec4(pow(col, vec3(1.02)) * sh * e * 1.05, 1.); }` });
    const ro = this.reels = add(rg, rm, n), MR = new THREE.Matrix4().makeRotationX(-.081), MT = new THREE.Matrix4(); slots.forEach((m, i) => { body(m); MT.makeTranslation(0, .503, .0392).multiply(MR); ro.setMatrixAt(i, M4.clone().multiply(MT)); });
    /* GOGO!CHANCE ランプ */
    const lg = new THREE.PlaneGeometry(.086, .086); this.lampA = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); lg.setAttribute('iL', this.lampA); slots.forEach((m, i) => this.lampA.setXY(i, TYPES[m.type].k, 0));
    const lm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: this.tex.gogo } }, vertexShader: `attribute vec2 iL; varying vec2 u; varying vec2 l; void main(){ u = uv; l = iL; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }`, fragmentShader: `uniform sampler2D t; varying vec2 u, l; void main(){ vec4 a = texture2D(t, vec2((l.x + u.x) * .25, (1. - u.y) * .5)), b = texture2D(t, vec2((l.x + u.x) * .25, .5 + (1. - u.y) * .5)); float on = min(l.y, 2.); vec3 lt = b.rgb; if (l.y > 2.) { /* 中段チェリーの虹 */ float h = fract(l.y); vec3 rb = clamp(abs(fract(h + vec3(0., 2./3., 1./3.)) * 6. - 3.) - 1., 0., 1.); if (u.y < .36) lt = rb * max(b.r, max(b.g, b.b)); on = 1.; } vec4 c = mix(vec4(a.rgb * .8, a.a), vec4(lt * 3.4 * max(on, 1.), b.a), min(on, 1.)); if (c.a < .02) discard; gl_FragColor = c; }` });
    const lo = add(lg, lm, n); lo.renderOrder = 3; slots.forEach((m, i) => { body(m); MT.makeTranslation(-.170, .392, .0485).multiply(MR); lo.setMatrixAt(i, M4.clone().multiply(MT)); });
    /* パネルの表示：BETランプ・状態ランプ・7セグ（CREDIT / COUNT / PAY OUT） */
    { const cv = document.createElement('canvas'); cv.width = 832; cv.height = 96; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 832, 96); g.font = 'bold 74px DSEG, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; [...'0123456789-', '5', '8'].forEach((c, i) => g.fillText(c, i * 64 + 32, 50)); const tx = new THREE.CanvasTexture(cv); tx.flipY = false; tx.anisotropy = this.aniso;
      /* パネルの帯（画像の400〜916px）と同じ面を、すこし手前に */
      const h = .592 - .345, L = Math.hypot(h, .020), q = new THREE.PlaneGeometry(.44, L); this.pnA = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.pnB = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); q.setAttribute('iA', this.pnA); q.setAttribute('iB', this.pnB);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { t: { value: tx } }, vertexShader: 'attribute vec4 iA, iB; varying vec2 u; varying vec4 a, b; void main(){ u = vec2(uv.x * 1024., (1. - uv.y) * 516.); a = iA; b = iB; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }',
        fragmentShader: `uniform sampler2D t; varying vec2 u; varying vec4 a, b; float bx(vec2 p, vec2 c, vec2 s, float r){ vec2 d = abs(p - c) - s + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
          float bit(float v, float k){ return mod(floor(floor(v + .5) / exp2(k)), 2.); }
          /* v: 文字の番号（12: 消灯） */
          float dg(vec2 p, vec2 o, float v){ vec2 q = (p - o) / vec2(37., 60.); if (v > 13.5 || q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return 0.; return texture2D(t, vec2((v + q.x * .88 + .06) / 13., q.y)).r; }
          float num(vec2 p, vec2 o, float v, float n){ float s = 0.; for (int i = 0; i < 3; i++) { if (float(i) >= n) break; float e = pow(10., float(i)); float d = mod(floor(v / e + .001), 10.); float on = i == 0 || v >= e - .5 ? d : 14.; s += dg(p, o + vec2((n - 1. - float(i)) * 37., 0.), on); } return s; }
          void main(){ vec3 add = vec3(0.); float al = 0.; vec2 p = u;
            for (int i = 0; i < 3; i++) { float d = length(p - vec2(121., 277. - float(i) * 92.)) - 33.; float k = smoothstep(1.5, -1.5, d), on = step(float(i) + .5, a.x); al = max(al, k * mix(.74, 0., on)); add += vec3(1.3, .72, .12) * k * on + vec3(.7, .35, .04) * on * exp(-max(d, 0.) * .10) * .5; }
            for (int i = 0; i < 4; i++) { float f = float(i); float d = i < 3 ? bx(p, vec2(926., 70. + f * 66.), vec2(62., 28.), 9.) : bx(p, vec2(926., 284.), vec2(62., 44.), 9.); float k = smoothstep(1.5, -1.5, d), on = bit(a.y, f); vec3 c = i == 0 ? vec3(1.4, .16, .14) : i == 1 ? vec3(.12, .42, 1.5) : i == 2 ? vec3(.08, 1.1, .36) : vec3(.8, .82, .9); al = max(al, k * mix(.86, 0., on)); add += c * on * (k * .55 + exp(-max(d, 0.) * .09) * .28 * step(0., d)); }
            for (int i = 0; i < 3; i++) { float x = i == 0 ? 380. : i == 1 ? 540. : 700.; float d = bx(p, vec2(x + 64., 425.), vec2(62., 31.), 7.); if (d < 0.) { al = 1.; vec2 o = vec2(x + 8., 395.); float s; if (i == 0) s = num(p, o + vec2(37., 0.), a.z, 2.); else if (i == 2) s = num(p, o + vec2(37., 0.), a.w, 2.); else s = dg(p, o, b.x) + dg(p, o + vec2(37., 0.), b.y) + dg(p, o + vec2(74., 0.), b.z);
              float gh = i == 1 ? dg(p, o, 12.) + dg(p, o + vec2(37., 0.), 12.) + dg(p, o + vec2(74., 0.), 12.) : dg(p, o + vec2(37., 0.), 12.) + dg(p, o + vec2(74., 0.), 12.); add = vec3(.012, .002, .002) + vec3(.05, .006, .006) * gh * (1. - s) + vec3(3.0, .20, .16) * s; } }
            if (al < .004 && max(add.r, max(add.g, add.b)) < .004) discard; gl_FragColor = vec4(add, al); }` });
      const o = add(q, m, n), PR = new THREE.Matrix4().makeRotationX(-Math.atan2(.020, h)); o.renderOrder = 2; slots.forEach((k, i) => { body(k); MT.makeTranslation(0, .592 - h / 2, .0406).multiply(PR); o.setMatrixAt(i, M4.clone().multiply(MT)); }); }
    /* 龍哮 */
    const PO = this.pachO = [], ad0 = add; add = (g, m, n) => { const o = ad0(g, m, n); PO.push(o); return o; };
    place(add(this.mergeSolid(part.pachi.filter(o => !skip.has(o.material.name))), this.solidMat(.62), pach.length), pach, body); place(add(geo('pachi', 'panel'), pan('pachi'), pach.length), pach, body); this.pLed = add(geo('pachi', 'led'), glow(3.4), pach.length); place(this.pLed, pach, body); pach.forEach((m, i) => { m.pi = i; this.pLed.setColorAt(i, c.set(0x2a50ff)); });
    { const w = 590 / 1100 * .56 * .8 / .794 * .794 / .8, h = 380 / 1100 * .56, g = new THREE.PlaneGeometry(w, h); this.lcdF = new THREE.InstancedBufferAttribute(new Float32Array(pach.length), 1); g.setAttribute('iF', this.lcdF); const m = new THREE.ShaderMaterial({ uniforms: { t: { value: this.tex.lcd } }, vertexShader: `attribute float iF; varying vec2 u; void main(){ vec2 c = vec2(mod(iF, 4.), floor(iF / 4.)); vec2 q = vec2(uv.x, 1. - uv.y) * .996 + .002; u = (c + q) / 4.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }`, fragmentShader: `uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor = vec4(texture2D(t, u).rgb * 1.15, 1.); }` }); const o = this.lcd = add(g, m, pach.length); const px = (595 - 550) / 1100 * .56, Y = 277 - 460 / 1100 * 560; const y = (Y + 517) / 1000 * (.8 / .794); pach.forEach((q, i) => { body(q); MT.makeTranslation(px, y, .0075); o.setMatrixAt(i, M4.clone().multiply(MT)); }); }
    { const o = add(geo('pachi', 'gloss'), new THREE.MeshStandardMaterial({ color: 0, roughness: .04, transparent: true, opacity: .10, envMapIntensity: 1.1, depthWrite: false }), pach.length); o.renderOrder = 4; place(o, pach, body); }
    add = ad0;
    /* 椅子（すこし向きをばらす） */
    { const r = seeded(4), o = add(this.mergeSolid(part.chair), this.solidMat(1.0, true), ms.length); ms.forEach((m, i) => { m.ca = (r() - .5) * .35; m.cx = m.x + m.d * .62; o.setMatrixAt(i, M4.compose(V1.set(m.cx, 0, m.z), Q.setFromEuler(E.set(0, Math.PI / 2 * m.d + m.ca, 0)), ONE)); }); this.chairs = o; }
    /* データランプ */
    place(add(this.mergeSolid(part.datalamp.filter(o => !skip.has(o.material.name))), this.solidMat(.7), ms.length), ms, (m) => at(m.x, 1.745, m.z, m.d));
    this.dLed = add(geo('datalamp', 'dl_led'), glow(3), ms.length); place(this.dLed, ms, (m) => at(m.x, 1.745, m.z, m.d)); ms.forEach((m, i) => this.dLed.setColorAt(i, c.set(0xff6a30)));
    this.lamps(add, ms, (m) => { at(m.x, 1.745, m.z, m.d); MT.makeTranslation(0, 0, .0772); return M4.clone().multiply(MT); });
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
    this.shC = add(fg, sm, ms.length); this.shC.renderOrder = 1; ms.forEach((m, i) => this.shC.setMatrixAt(i, M4.compose(V.set(m.cx, .004, m.z), Q.identity(), new THREE.Vector3(.82, 1, .72)))); this.shW = add(fg, sm, 17 + 42); this.shW.renderOrder = 1;
  },
  setProps() {
    const c = this._c || (this._c = new THREE.Color()), CC = ['#c81e1e', '#1e4fa0', '#2c7a3c', '#e8e4da', '#241c18', '#d89a20', '#4a2a18']; let n = 0, k = 0; const M = new THREE.Matrix4(); HALL.ms.forEach((m) => { const o = m.occ; if (!o) return; if (o.v % 5 < 3) { this.cans.setMatrixAt(n, this.propAt(m, TYPES[m.type].slot ? -.285 : -.27, .628, .13 + (o.v % 4) * .008)); this.cans.setColorAt(n++, c.set(CC[o.v % 7])); } if (TYPES[m.type].slot && m.diff - o.from > 250) { const q = Math.min(3, 1 + Math.floor((m.diff - o.from) / 900)); for (let j = 0; j < q && k < 60; j++) this.trays.setMatrixAt(k++, this.propAt(m, (o.v % 9 - 4) * .008, 1.991 + j * .097, -.09)); } }); void M;
    this.cans.count = n; this.trays.count = k; this.cans.instanceMatrix.needsUpdate = this.trays.instanceMatrix.needsUpdate = true; if (this.cans.instanceColor) this.cans.instanceColor.needsUpdate = true;
  },
  mergeGeo(gs) { if (gs.length === 1) return gs[0]; let nv = 0, ni = 0; gs.forEach(g => { nv += g.attributes.position.count; ni += g.index.count; }); const o = new THREE.BufferGeometry(), I = new Uint32Array(ni); for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const A = new Float32Array(nv * s); let a = 0; for (const g of gs) { A.set(g.attributes[k].array, a); a += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(A, s)); } let a = 0, b = 0; for (const g of gs) { for (let i = 0; i < g.index.count; i++) I[b + i] = g.index.array[i] + a; a += g.attributes.position.count; b += g.index.count; } o.setIndex(new THREE.BufferAttribute(I, 1)); return o; },
  /* データランプの画面。文字の部分は最初に1回だけ描き、数字と折れ線は描画の中で直接出す
     （絵を送り直さないので、全台が毎ゲーム変わっても軽く、台の動きとぴったり同時に変わる）。
     「回数・確率」の面と「折れ線グラフ・当たり履歴3回」の面を、時間で交互に出す */
  lamps(add, ms, at) {
    const cv = document.createElement('canvas'), K = 2.66, CW = 682, HH = 60, BH = 268, HY = Math.ceil((ms.length + 2) / 3) * HH, GH = 76, GW = 400, GY = HY + BH, GC = Math.ceil(GH * K); cv.width = cv.height = 2048; const g = cv.getContext('2d'), FS = 'sans-serif';
    const cell = (x, y, h, f, w = CW) => { g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.scale(K, K); f(); g.restore(); }, head = (i, f) => cell((i % 3) * CW, Math.floor(i / 3) * HH, HH, f), body = (i, f) => cell((i % 3) * CW, HY + Math.floor(i / 3) * BH, BH, f);
    const T = (t, x, y, px, c, al, w) => { g.fillStyle = c; g.font = `bold ${px}px ${FS}`; g.textAlign = al || 'left'; if (w) g.fillText(t, x, y, w); else g.fillText(t, x, y); };
    /* 上の帯：台番号と機種名 */
    ms.forEach((m, i) => head(i, () => { g.fillStyle = '#140804'; g.font = 'bold 19px Oswald, sans-serif'; g.textAlign = 'center'; g.fillText(m.id, 27, 18); T(TYPES[m.type].name, 60, 15.8, 11.5, '#cfe0ff', 'left', 192); }));
    head(ms.length, () => T('大当り中！', 62, 17, 14.5, '#fff2c8')); head(ms.length + 1, () => T('一時離席中', 155, 18, 18, '#1a0d00', 'center'));
    /* 面の文字。0: ジャグラーの回数 1: 龍哮の回数 2: 履歴の種類など */
    const rule = () => { g.fillStyle = '#2b3a5c'; g.fillRect(5, 68, 246, .8); }, low = (p) => { T(p, 5, 89, 12.5, '#a9bbdf'); T('1/', 33, 91, 19, '#7fd4ff'); T('総回転', 131, 89, 12.5, '#a9bbdf'); };
    body(0, () => { T('BB', 34, 33, 11.5, '#ff9c8c', 'center'); T('RB', 94, 33, 11.5, '#ffd98a', 'center'); T('スタート', 192, 33, 11.5, '#9df0b4', 'center'); rule(); low('合成'); });
    body(1, () => { T('大当り', 62, 33, 11.5, '#ff9c8c', 'center'); T('スタート', 186, 33, 11.5, '#9df0b4', 'center'); rule(); low('確率'); });
    body(2, () => { T('BB', 13, 13.5, 13, '#ff6a58', 'center'); T('RB', 13, 33.5, 13, '#ffc83a', 'center'); T('当', 13, 53.5, 13, '#ff6a58', 'center'); T('－', 13, 73.5, 13, '#6a7ea8', 'center'); T('当たり履歴', 120, 12, 11.5, '#a9bbdf', 'center'); T('差枚', 42, 12, 8, '#8fa3cc'); T('差玉', 42, 32, 8, '#8fa3cc'); });
    /* 折れ線の下じき：目盛りは1000きざみ。いちばん出た（へこんだ）所に合わせて ±1000〜±5000 の5種類 */
    for (let r = 1; r <= 5; r++) cell((r - 1) * GW, GY, GC, () => { g.fillStyle = '#04070f'; g.fillRect(31, 2, 117, 73); const st = 33 / r, px = Math.min(9.5, st * 1.15); g.textBaseline = 'middle'; for (let k = -r; k <= r; k++) { const y = 38.5 - k * st; g.fillStyle = k ? '#22304e' : '#7d90b8'; g.fillRect(31, y - .35, 117, k ? .7 : .9); T(String(k * 1000), 29, y + .3, px, k ? '#b4c4e6' : '#f0f4ff', 'right', 27); } g.textBaseline = 'alphabetic'; g.strokeStyle = '#33456b'; g.lineWidth = .8; g.strokeRect(31, 2, 117, 73); }, GW);
    /* 数字：上の段がランプ用、下の段が小さい文字用。10番目は「-」 */
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 11; i++) { g.font = 'bold 120px DSEG, monospace'; g.fillText(i < 10 ? i : '-', i * 128 + 64, 1790); g.font = 'bold 84px sans-serif'; g.fillText(i < 10 ? i : '-', i * 128 + 64, 1954); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.premultiplyAlpha = true; t.anisotropy = this.aniso; const n = ms.length, q = new THREE.PlaneGeometry(.45, .176), at_ = (k, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s); if (k !== 'iI') a.setUsage(THREE.DynamicDrawUsage); q.setAttribute(k, a); return a; }, id = at_('iI', 2); this.dlN = at_('iN', 4); this.dlH = at_('iH', 1); this.dlK = at_('iK', 4); this.dlK.array.fill(-1); ms.forEach((m, i) => id.setXY(i, i, TYPES[m.type].slot ? 1 : 0));
    /* 折れ線：1台1行、64点（0: 点なし、1〜255: 高さ） */
    this.dlG = new Uint8Array(64 * n); this.dlT = new THREE.DataTexture(this.dlG, 64, n, THREE.RedFormat); this.dlT.unpackAlignment = 1; this.dlT.needsUpdate = true; this.dlS = []; this.dlI = 0;
    const F = (v) => v.toFixed(8), mt = new THREE.ShaderMaterial({ uniforms: { t: { value: t }, uG: { value: this.dlT }, uT: uni.time }, vertexShader: 'attribute vec2 iI; attribute vec4 iN; attribute float iH; attribute vec4 iK; varying vec2 p, id; varying vec4 n; varying float h; varying vec4 kk; void main(){ p = vec2(uv.x, 1. - uv.y) * vec2(256., 100.); id = iI; n = iN; h = iH; kk = iK; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D t, uG; uniform float uT; varying vec2 p, id; varying vec4 n; varying float h; varying vec4 kk; vec2 gx, gy;
        vec4 tx(vec2 o, vec2 q){ return textureGrad(t, (o + q * ${F(K)}) / 2048., gx * ${F(K / 2048)}, gy * ${F(K / 2048)}); }
        vec4 head(float i){ i = floor(i + .5); return tx(vec2(mod(i, 3.) * ${CW}., floor(i / 3. + .001) * ${HH}.), clamp(p, vec2(.6), vec2(255.4, 21.6))); }
        vec4 body(float i, vec2 q){ return tx(vec2(mod(i, 3.) * ${CW}., ${HY}. + floor(i / 3. + .001) * ${BH}.), clamp(q, vec2(.6), vec2(255.4, 99.4))); }
        vec4 grid(float r){ r = floor(r + .5) - 1.; return tx(vec2(r * ${GW}., ${GY}.), clamp(vec2(p.x, p.y - 22.), vec2(.6), vec2(149.4, ${GH - 1}.))); }
        /* c: 真ん中（al .5 なら右端、-.5 なら左端）、z: 文字の高さ、w: 1文字の幅、row: 数字の段の中心。マイナスは「---」 */
        float num(float v, vec2 c, float z, float w, float row, float em, float al){ bool no = v < -.5; v = floor(abs(v) + .5); float d = no ? 3. : v > 9999.5 ? 5. : v > 999.5 ? 4. : v > 99.5 ? 3. : v > 9.5 ? 2. : 1.; float x = (p.x - c.x) / w + d * (.5 + al), y = (p.y - c.y) / z; if (x < 0. || x >= d || abs(y) > .62) return 0.; float k = d - 1. - floor(x), a = no ? 10. : mod(floor(v / pow(10., k) + .002), 10.), s = em / z; return textureGrad(t, vec2(a * 128. + 64. + (fract(x) - .5) * w * s, row + y * em) / 2048., gx * s / 2048., gy * s / 2048.).a; }
        #define SEG(v, c, z, al) num(v, c, z, (z) * .816, 1790., 120., al)
        void main(){ gx = dFdx(p); gy = dFdy(p); float aw = step(1.5, h), hot = step(.5, h) - aw, rb = step(1.1, h) * hot, bk = hot * id.y * step(.5, fract(uT)), y = p.y / 100., pu = .5 + .5 * sin(uT * 7.); vec3 c = mix(mix(vec3(.0033, .0086, .0296), vec3(.0015, .003, .0091), y), mix(vec3(.195, .007, .0024), vec3(.023, .0012, .0006), y) * (.75 + .5 * pu), hot);
          /* 離席中：青みどりの画面に、オレンジの帯と枠をゆっくり光らせる */
          c = mix(c, mix(vec3(.002, .045, .05), vec3(.001, .012, .016), y), aw); float am = aw * max(step(p.y, 23.), max(max(step(p.x, 3.), step(253., p.x)), step(97., p.y))); c = mix(c, vec3(1., .43, .02) * (.80 + .20 * sin(uT * 3.2)), am);
          if (p.x < 54. && p.y < 22.) c = mix(vec3(1., .195, .06), vec3(1., .645, .068), hot);
          /* 7秒は回数、5秒はグラフと履歴。台ごとに切り替わる時をずらす。大当り中・離席中・まだ回っていない台は、回数のまま */
          float ph = mod(uT + id.x * 2.63, 12.), B = step(7., ph) * step(h, .5) * step(.5, n.w); vec3 A = vec3(1., .10, .068), Y = vec3(1., .585, .042), G = vec3(.102, 1., .254), C = vec3(.16, .62, 1.), W = vec3(.62, .76, 1.);
          if (p.y < 22.) { vec4 a = head(p.x > 56. && h > .5 ? (aw > .5 ? ${n + 1}. : ${n}.) : id.x); c = c * (1. - a.a) + a.rgb; }
          else if (B < .5) {
            vec4 a = body(id.y > .5 ? 0. : 1., p); c = c * (1. - a.a) + a.rgb; float hit = n.x + n.y;
            if (id.y > .5) { /* ボーナス中は、当たっている方の数字を点滅させる */ c = mix(c, A, SEG(n.x, vec2(34., 53.), 24., 0.) * (1. - bk * (1. - rb))); c = mix(c, Y, SEG(n.y, vec2(94., 53.), 24., 0.) * (1. - bk * rb)); c = mix(c, G, SEG(n.z, vec2(192., 53.), 25., 0.)); }
            else { c = mix(c, A, SEG(n.x, vec2(62., 53.), 25., 0.)); c = mix(c, G, SEG(n.z, vec2(186., 53.), 25., 0.)); }
            /* 合成確率は小数第1位まで */ float pr = floor(n.w / max(hit, 1.) * 10. + .5), ip = floor(pr / 10. + .001), dx = 52. + (ip > 999.5 ? 4. : ip > 99.5 ? 3. : ip > 9.5 ? 2. : 1.) * 13.87;
            if (hit < .5) c = mix(c, C, SEG(-1., vec2(52., 84.), 17., -.5)); else { c = mix(c, C, max(SEG(ip, vec2(52., 84.), 17., -.5), SEG(mod(pr, 10.), vec2(dx + 3.6, 84.), 17., -.5))); vec2 o = abs(p - vec2(dx + 2., 91.3)) - vec2(1.15); float aa = max(length(vec2(gx.x, gy.y)), .01); c = mix(c, C, 1. - smoothstep(-aa * .5, aa * .5, max(o.x, o.y))); } c = mix(c, W, SEG(n.w, vec2(250., 84.), 20., .5));
          } else {
            /* 左：差枚の折れ線（赤）。右：当たり履歴3回（上が新しい） */
            float sl1 = id.y > .5 ? 0. : 1.; vec4 a; if (p.x < 149. && p.y < 97.8) { a = grid(kk.w); c = c * (1. - a.a) + a.rgb; }
            if (p.x > 31.5 && p.x < 147.5 && p.y > 24.5 && p.y < 96.5) { /* いちばん近い線分までの距離で描く（急な上がり下がりでも太さが変わらない） */ float fx = (p.x - 33.) / 113. * 63., d = 99.; int i0 = int(floor(fx)), r = int(id.x + .5);
              for (int j = -1; j < 2; j++) { int i = i0 + j; if (i < 0 || i > 62) continue; float u = texelFetch(uG, ivec2(i, r), 0).r * 255., v = texelFetch(uG, ivec2(i + 1, r), 0).r * 255.; if (u < .5 || v < .5) continue; vec2 s0 = vec2(33. + float(i) * 113. / 63., 93.5 - (u - 1.) / 254. * 66.), s1 = vec2(33. + float(i + 1) * 113. / 63., 93.5 - (v - 1.) / 254. * 66.), e = s1 - s0, o = p - s0; d = min(d, length(o - e * clamp(dot(o, e) / dot(e, e), 0., 1.))); }
              float aa = max(length(vec2(gx.y, gy.y)), .01); c = mix(c, vec3(1., .05, .035), 1. - smoothstep(1.0 - aa * .5, 1.0 + aa, d)); }
            { vec2 q = p - vec2(33., 25.5); if (q.x > 0. && q.x < 22. && q.y > 0. && q.y < 12.) { a = body(2., q + vec2(40., 2.5 + sl1 * 20.)); c = c * (1. - a.a) + a.rgb; } }
            if (p.x > 154. && p.x < 251. && p.y > 24. && p.y < 39.5) { a = body(2., vec2(p.x - 82.5, p.y - 23.5)); c = c * (1. - a.a) + a.rgb; }
            for (int i = 0; i < 3; i++) { float v = i == 0 ? kk.x : i == 1 ? kk.y : kk.z, y0 = 41. + float(i) * 19.; if (p.x < 154. || p.x > 251. || p.y < y0 || p.y > y0 + 17.5) continue; c = vec3(.0105, .0225, .0545); float ty = v < -.5 ? 3. : v > 199999.5 ? 2. : v > 99999.5 ? 1. : 0.; vec2 q = p - vec2(158., y0 + .2); if (q.x > 0. && q.x < 26. && q.y > 0. && q.y < 17.) { a = body(2., vec2(q.x, q.y + ty * 20.)); c = c * (1. - a.a) + a.rgb; }
              if (v > -.5) c = mix(c, G, SEG(mod(v, 100000.), vec2(247., y0 + 8.75), 14., .5)); }
          }
          gl_FragColor = vec4(c * 1.5, 1.); }` });
    const o = add(q, mt, n); ms.forEach((m, i) => o.setMatrixAt(i, at(m))); this.updateLamps();
  },
  updateLamps() {
    const N = this.dlN, H = this.dlH, Q = this.dlK, a = N.array, h = H.array, kk = Q.array; let c = false, d = false, e = false;
    for (const m of HALL.ms) {
      const i = m.i, k = i * 4, b = SEAT.away && m === SEAT.m ? 2 : m.bonus ? m.bonus.t === 'RB' ? 1.25 : 1 : 0; if (a[k] !== m.bb || a[k + 1] !== m.rb || a[k + 2] !== m.since || a[k + 3] !== m.g) { a[k] = m.bb; a[k + 1] = m.rb; a[k + 2] = m.since; a[k + 3] = m.g; c = true; } if (h[i] !== b) { h[i] = b; d = true; }
      /* 当たり履歴：新しい順に3回。BB=そのまま、RB=+10万、龍哮=+20万 */
      const L = m.hist.length, sl = TYPES[m.type].slot; for (let j = 0; j < 3; j++) { const q = m.hist[L - 1 - j], v = q ? Math.min(q.g || 0, 9999) + (sl ? q.t === 'RB' ? 100000 : 0 : 200000) : -1; if (kk[i * 4 + j] !== v) { kk[i * 4 + j] = v; e = true; } }
    }
    if (c) N.needsUpdate = true; if (d) H.needsUpdate = true; if (e) Q.needsUpdate = true;
    /* 折れ線は、1コマに3台ずつ見て、変わった台だけ作り直す */
    for (let z = 0; z < (this.dlS.length ? 3 : HALL.ms.length); z++) {
      const m = HALL.ms[this.dlI]; this.dlI = (this.dlI + 1) % HALL.ms.length; const v = m.graph.concat([Math.round(m.diff)]), key = v.length + '/' + Math.round(m.diff / 10); if (this.dlS[m.i] === key) continue; this.dlS[m.i] = key; let mx = 0; for (const q of v) mx = Math.max(mx, Math.abs(q)); /* 目盛りの幅。±5000をこえた分は、はしで横線になる */ const rg = clamp(Math.ceil(mx / 1000), 1, 5); mx = rg * 1000; if (kk[m.i * 4 + 3] !== rg) { kk[m.i * 4 + 3] = rg; Q.needsUpdate = true; }
      const use = m.g < 1 ? 0 : clamp(Math.ceil(64 * m.g / 800), 2, 64), o = m.i * 64; for (let x = 0; x < 64; x++) { if (x >= use) { this.dlG[o + x] = 0; continue; } const f = x / (use - 1) * (v.length - 1), p = Math.floor(f), y = lerp(v[p], v[Math.min(v.length - 1, p + 1)], f - p); this.dlG[o + x] = 1 + Math.round(clamp(y / mx * .5 + .5, 0, 1) * 254); } this.dlT.needsUpdate = true;
    }
  },

  /* ---------- 看板・のぼり・ドア・空 ---------- */
  boards() {
    const cv = document.createElement('canvas'); cv.width = 680; cv.height = 1020; this.bdCv = cv; const t = this.bdTex = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso; const m = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(.82, .8, .76) });
    for (const [x, y, z, ry, w, h] of this.L.boards) for (const s of [0, 1]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.y = ry + s * Math.PI; o.translateZ(.0195); this.scene.add(o); }
    /* のぼり */
    const fc = document.createElement('canvas'); fc.width = 192; fc.height = 700; const g = fc.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 700); gr.addColorStop(0, '#ff7a3c'); gr.addColorStop(1, '#c0321a'); g.fillStyle = gr; g.fillRect(0, 0, 192, 700); g.fillStyle = '#fff'; g.font = '104px "Dela Gothic One", sans-serif'; g.textAlign = 'center'; [...'クロド'].length; ['ク', 'ロ', '｜', 'ド'].forEach((c, i) => g.fillText(c, 96, 130 + i * 118)); g.font = '40px "Dela Gothic One", sans-serif'; g.fillText('好評', 96, 600); g.fillText('営業中', 96, 652); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(8, 8, 176, 684);
    const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; const fm = new THREE.MeshBasicMaterial({ map: ft, side: THREE.DoubleSide }); fm.onBeforeCompile = (s) => { s.uniforms.uT = uni.time; s.uniforms.uDay = uni.day; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; varying float vSh;').replace('#include <begin_vertex>', `vec3 transformed = position; float k = position.x + .25; float ph = position.y * 3.2 + uT * 2.6 + modelMatrix[3].x * 3.; transformed.z += sin(ph + k * 5.) * .07 * k * 2.; vSh = cos(ph + k * 5.) * k;`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSh; uniform float uDay;').replace('#include <opaque_fragment>', 'outgoingLight *= (mix(.42, 1.25, uDay)) * (1. + vSh * .5);\n#include <opaque_fragment>'); };
    for (const [x, y, z] of this.L.flags) { const o = new THREE.Mesh(new THREE.PlaneGeometry(.5, 1.75, 8, 20), fm); o.position.set(x + .255, y - .885, z); this.scene.add(o); }
  },
  /* 店の前の看板：来店のある日だけ、その日の知らせを出す。明日の予告はしない */
  drawBoard() {
    const g = this.bdCv.getContext('2d'), W = 680, H = 1020, ev = dayInfo(S.day), FD = '"Dela Gothic One", sans-serif', fit = (t, y, px, w) => { do { px -= 2; g.font = `${px}px ${FD}`; } while (g.measureText(t).width > w); g.lineWidth = 14; g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineJoin = 'round'; g.strokeText(t, W / 2, y); g.fillText(t, W / 2, y); };
    g.fillStyle = '#14100e'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; const c = { star: ['#ff6ab0', '#a8125e'], mag: ['#5ac0ff', '#1a3aa0'], pro: ['#58d08a', '#0e5a3a'], boss: ['#ffb020', '#d01a10'] }[ev.k] || ['#8a6a50', '#3a2a22'], gr = g.createLinearGradient(0, 0, 0, 640); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]); g.fillStyle = gr; g.fillRect(24, 24, W - 48, 640); g.fillStyle = '#fff'; g.font = `40px ${FD}`; g.fillText(dateStr(S.day), W / 2, 96);
    if (ev.show) { const p = ev.name.split(' '); if (p.length > 1) { fit(p[0], 260, 92, 580); g.fillStyle = '#ffe98a'; fit(p[1], 390, 110, 580); g.fillStyle = '#fff'; } else fit(ev.name, 310, 100, 580); g.font = 'bold 38px "Noto Sans JP", sans-serif'; ev.text.split('\n').forEach((l, i) => g.fillText(l, W / 2, 500 + i * 58, 600)); }
    else { fit('クロード', 300, 128, 580); g.font = 'bold 40px "Noto Sans JP", sans-serif'; g.fillText('いらっしゃいませ', W / 2, 450); g.fillText('ごゆっくりどうぞ', W / 2, 512); }
    g.fillStyle = '#ffce8a'; g.font = `40px ${FD}`; g.fillText('営業時間', W / 2, 760); g.fillStyle = '#fff'; g.font = `58px ${FD}`; g.fillText('10:00 - 22:45', W / 2, 850); g.font = 'bold 30px sans-serif'; g.fillStyle = '#d8c8b8'; g.fillText('朝の抽選は 9:00 から受付', W / 2, 930); this.bdTex.needsUpdate = true;
  },
  door() { const D = this.L.door, w = (D.x1 - D.x0) / 2, g = new THREE.Group(), fm = new THREE.MeshStandardMaterial({ color: 0x1c1a1a, roughness: .4, metalness: .6 }), gm = this.staticMat('glass', 'lit'); this.dr = []; for (const s of [-1, 1]) { const p = new THREE.Group(); const gl = new THREE.Mesh(new THREE.PlaneGeometry(w - .08, D.h - .1), gm); gl.position.y = D.h / 2; gl.renderOrder = 5; p.add(gl); for (const [x, y, a, b] of [[0, D.h - .03, w, .06], [0, .04, w, .08], [-w / 2 + .025, D.h / 2, .05, D.h], [w / 2 - .025, D.h / 2, .05, D.h]]) { const q = new THREE.Mesh(new THREE.BoxGeometry(a, b, .04), fm); q.position.set(x, y, 0); p.add(q); } p.position.set((D.x0 + D.x1) / 2 + s * w / 2, 0, D.z + s * .025); p.userData.x = p.position.x; p.userData.s = s; g.add(p); this.dr.push(p); } this.scene.add(g); this.doorW = w; this.doorK = 0; },
  sky() { const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { d: uni.day }, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: `varying vec3 v; uniform float d; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); } void main(){ vec3 n = normalize(v); float y = clamp(n.y, 0., 1.); vec3 day = mix(vec3(.75,.88,1.), vec3(.16,.38,.78), pow(y, .55)); vec3 eve = mix(vec3(1.1,.42,.16), vec3(.13,.13,.34), pow(y, .5)); vec3 ngt = mix(vec3(.10,.085,.13), vec3(.012,.018,.05), pow(y, .45)); float cl = 0.; if (n.y > .02) { vec2 q = n.xz / (n.y + .12) * 1.1; float a = .55; for (int i = 0; i < 4; i++) { vec2 i2 = floor(q), f = fract(q); f = f * f * (3. - 2. * f); cl += a * mix(mix(h(i2), h(i2 + vec2(1., 0.)), f.x), mix(h(i2 + vec2(0., 1.)), h(i2 + vec2(1., 1.)), f.x), f.y); q = q * 2.07 + 3.1; a *= .5; } cl = smoothstep(.50, .86, cl) * smoothstep(.02, .20, n.y); } day = mix(day, vec3(1.05), cl * .85); eve = mix(eve, vec3(1.05, .50, .34), cl * .5); ngt = mix(ngt, vec3(.05, .05, .07), cl * .5); vec3 c = d > .5 ? mix(eve, day, (d - .5) * 2.) : mix(ngt, eve, d * 2.); gl_FragColor = vec4(c, 1.); }` }); const o = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 12), m); o.frustumCulled = false; this.scene.add(o); this.skyM = o; },
  dayLight() { const t = S.min; return t < 990 ? 1 : t < 1080 ? lerp(1, .5, (t - 990) / 90) : t < 1140 ? lerp(.5, .06, (t - 1080) / 60) : 0; },

  /* ---------- 店の外側の壁・屋根と、まわりの街 ----------
   * 店の正面と道路は hall.glb にあるので、ここでは横・うしろ・屋根、となりの建物、通りの続きを作る。材質ごとに1つにまとめる */
  outside() {
    const B = {}, V3 = (a) => new THREE.Vector3(...a), R = seeded(77), rr = (a, b) => a + (b - a) * R();
    const quad = (n, a, b, c, d) => { const g = B[n] || (B[n] = { p: [], n: [], u: [], i: [] }), k = g.p.length / 3, N = V3(b).sub(V3(a)).cross(V3(d).sub(V3(a))).normalize(), ax = Math.abs(N.x) > .7 ? 0 : Math.abs(N.y) > .7 ? 1 : 2; for (const q of [a, b, c, d]) { g.p.push(...q); g.n.push(N.x, N.y, N.z); g.u.push(ax === 0 ? q[2] : q[0], 1 - (ax === 1 ? q[2] : q[1])); } g.i.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    /* 面の向き：F=手前(+z) K=奥(-z) L=左(-x) R=右(+x) U=上 D=下 */
    const face = (n, f, x0, x1, y0, y1, z0, z1) => { if (f === 'F') quad(n, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); else if (f === 'K') quad(n, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); else if (f === 'L') quad(n, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); else if (f === 'R') quad(n, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); else if (f === 'U') quad(n, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); else quad(n, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); };
    const box = (n, x0, x1, y0, y1, z0, z1, f) => { for (const q of f || 'FKLRUD') face(n, q, x0, x1, y0, y1, z0, z1); };
    /* お店：横・うしろ・屋根。正面と同じタイルと黒い上部 */
    const X0 = -7.9, X1 = 8.7, Z0 = -7.5, Z1 = 7.8, T = 5.6;
    for (const f of 'LRK') { face('fac_tile', f, X0, X1, 0, 3, Z0, Z1); face('fac_dark', f, X0, X1, 3, T, Z0, Z1); } face('fac_dark', 'U', X0, X1, 3, T, Z0, Z1);
    box('fac_metal', X0 - .05, X0 + .2, T - .06, T + .1, Z0 - .05, Z1 + .05); box('fac_metal', X1 - .2, X1 + .05, T - .06, T + .1, Z0 - .05, Z1 + .05); box('fac_metal', X0 + .2, X1 - .2, T - .06, T + .1, Z1 - .2, Z1 + .05, 'FKUD'); box('fac_metal', X0 + .2, X1 - .2, T - .06, T + .1, Z0 - .05, Z0 + .2, 'FKUD');
    for (const [a, b, f] of [[X0 - .05, X0, 'FKLUD'], [X1, X1 + .05, 'FKRUD']]) { box('fac_metal', a, b, 2.96, 3.14, Z0, Z1 - .02, f); box('trim_dark', a + (f[2] === 'L' ? .02 : 0), b - (f[2] === 'R' ? .02 : 0), 0, .22, Z0, Z1 - .02, f); }
    /* 横の壁の設備：雨どい・室外機・換気口・通用口 */
    for (const z of [6.9, -2.2]) { box('grey', X1 + .05, X1 + .14, 0, T - .06, z, z + .09, 'FKR'); box('grey', X0 - .14, X0 - .05, 0, T - .06, z, z + .09, 'FKL'); }
    for (const [x, z, s] of [[X1 + .12, 3.9, 1], [X1 + .12, 2.75, 1], [X0 - .48, 4.6, -1], [X0 - .48, 3.45, -1], [X0 - .48, 2.3, -1]]) { box('white_gloss', x, x + .36, .08, .86, z, z + .9, 'FKLRU'); box('trim_dark', x + .03, x + .33, 0, .08, z + .08, z + .82, 'FKLR'); const a = s > 0 ? x + .36 : x - .012; for (let i = 0; i < 7; i++) box('trim_dark', a, a + .012, .2 + i * .08, .235 + i * .08, z + .1, z + .66, s > 0 ? 'FKRUD' : 'FKLUD'); }
    for (const z of [5.5, 1.6, -.4]) { box('chrome', X1, X1 + .07, 2.3, 2.62, z, z + .32, 'FKRUD'); box('chrome', X0 - .07, X0, 2.3, 2.62, z - .8, z - .48, 'FKLUD'); }
    box('trim_dark', X1, X1 + .06, 0, 2.16, .2, 1.22, 'FKRU'); box('grey', X1 + .06, X1 + .075, .03, 2.1, .26, 1.16, 'FKRU'); box('chrome', X1 + .075, X1 + .12, .98, 1.02, .36, .5); box('fac_metal', X1, X1 + .6, 2.34, 2.4, .05, 1.37, 'FKRUD'); face('em_street', 'D', X1 + .2, X1 + .42, 2.338, 2.34, .5, .92);
    /* 建物：壁・窓の並ぶ上の階・1階の店。front は通り側 */
    const shop = (x0, x1, h, z, f, k) => { const s = f === 'F' ? 1 : -1, q = (n, a, b, c, d, o) => face(n, f, a, b, c, d, z + s * o, z + s * o); q('bld' + k, x0, x1, 0, h, 0); q('city', x0 + .3, x1 - .3, 2.6, h - .6, .016); q('bld_shop', x0 + .2, x1 - .2, .02, 2.3, .026); q('em_shop' + Math.floor(R() * 3), x0 + .4, x1 - .4, .25, 1.95, .045); box('bld' + (k + 1) % 3, x0 + .1, x1 - .1, 2.34, 2.5, s > 0 ? z + .03 : z - .5, s > 0 ? z + .5 : z - .03, s > 0 ? 'FLRUD' : 'KLRUD'); box('bld' + k, x0 - .04, x1 + .04, h, h + .22, s > 0 ? z - .3 : z - .06, s > 0 ? z + .06 : z + .3); };
    const sides = (x0, x1, h, z0, z1, k, win) => { face('bld' + k, 'L', x0, x1, 0, h, z0, z1); face('bld' + k, 'R', x0, x1, 0, h, z0, z1); if (win) for (const [f, a] of [['L', x0 - .016], ['R', x1 + .016]]) face('city_x', f, a, a, 2.6, h - .6, z0 + .6, z1 - .6); };
    /* 向かいの建物（元からある分）にも横の壁をつけて、その先も街を続ける */
    for (const [a, b, h, z, k] of [[-18,-14.284,10.898,21.385,2],[-14.134,-9.332,6.59,21.207,1],[-9.182,-4.589,7.726,21.559,2],[-4.439,-0.056,11.752,21.275,2],[0.094,5.575,10.709,21.571,2],[5.725,9.221,14.617,21.221,0],[9.371,13.745,12.469,21.639,2],[13.895,18.051,13.208,21.422,0],[18.201,21.524,7.224,21.308,2]]) sides(a, b, h, z, z + 6, k);
    for (const [from, to] of [[21.67, 61], [-61, -18.15]]) for (let x = from; x < to - 2;) { const w = Math.min(rr(3.6, 6.4), to - x), h = rr(6, 15), z = 21.2 + rr(0, .5), k = Math.floor(R() * 3); shop(x, x + w - .15, h, z, 'K', k); sides(x, x + w - .15, h, z, z + 6, k); x += w; }
    /* 店と同じ側：1.7mの路地をはさんで、となりの建物が並ぶ */
    for (const s of [1, -1]) for (let x = s > 0 ? 10.4 : 9.6, i = 0; x < 58; i++) { const w = i ? rr(4, 7) : 6.2, h = i ? rr(6, 14) : s > 0 ? 9.6 : 8.2, z = 7.72 - (i ? rr(0, .3) : 0), k = i ? Math.floor(R() * 3) : s > 0 ? 1 : 0, a = s > 0 ? x : -x - w + .15, b = a + w - .15; shop(a, b, h, z, 'F', k); sides(a, b, h, -12, z, k, !i); x += w; }
    /* 路地の奥と、通りのつきあたり */
    face('bld2', 'F', -14, 15, 0, 11, -13, -11.5); face('city', 'F', -13.6, 14.6, 2.6, 10.4, -13, -11.484); for (const [x, f] of [[61, 'L'], [-61, 'R']]) { face('bld1', f, x, x, 0, 13, -4, 30); face('city_x', f, x + (f === 'L' ? -.05 : .05), x + (f === 'L' ? -.05 : .05), 2.6, 12.4, -3, 29); }
    /* 地面・歩道・縁石・車道・白線・点字ブロックの続き */
    for (const [a, b] of [[-61, X0], [X1, 61]]) face('asphalt', 'U', a, b, 0, -.02, -12, Z1); face('asphalt', 'U', X0, X1, 0, -.02, -12, Z0);
    for (const [a, b, c, d] of [[-61, -14, -61, -18], [16, 61, 20, 61]]) { face('pave', 'U', a, b, 0, -.005, Z1, 12); box('curb', a, b, -.13, .01, 12, 12.2, 'FU'); face('tactile', 'U', a, b, 0, 0, 10.85, 11.15); face('asphalt', 'U', c, d, 0, -.12, 12.2, 19); face('pave', 'U', c, d, 0, 0, 19, 21.9); } box('curb', -61, 61, -.13, .012, 18.9, 19.1, 'FKU');
    for (let i = -30; i < 30; i++) if (i < -9 || i > 10) face('line', 'U', i * 2, i * 2 + 1.1, 0, -.112, 15.5, 15.64);
    /* ガードパイプと街灯の続き */
    const E = (x) => x < -13 || x > 15; for (let x = -60; x < 60; x += 2) if (E(x)) { box('white_gloss', x - .03, x + .03, 0, .8, 11.72, 11.78, 'FKLR'); for (const y of [.42, .74]) box('white_gloss', x, x + 2, y - .02, y + .02, 11.73, 11.77, 'FKUD'); }
    for (let k = -4; k < 4; k++) { const x = 9.2 + 15.7 * k; if (!E(x) || Math.abs(x) > 60) continue; box('trim_dark', x - .05, x + .05, 0, 4.4, 11.55, 11.65, 'FKLR'); box('trim_dark', x - .06, x + .06, 4.39, 4.45, 10.75, 11.65); face('em_street', 'D', x - .05, x + .05, 4.385, 4.39, 10.77, 11.13); }
    for (const n in B) { const b = B[n], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setIndex(b.i); const m = this.staticMat(n, 'out'); if (n === 'tactile' || n === 'line') { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; } const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.name = 'out_' + n; this.scene.add(o); }
  },

  /* ---------- 環境の映り込み ---------- */
  bakeEnv() { const R = this.R, rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(.1, 60, rt), on = uni.refOn.value; uni.refOn.value = 0; cc.position.set(-1.9, 1.45, 1.6); this.scene.environment = null; cc.update(R, this.scene); const p = new THREE.PMREMGenerator(R); this.env = p.fromCubemap(rt.texture).texture; this.scene.environment = this.env; this.scene.environmentIntensity = 1.0; rt.dispose(); p.dispose(); uni.refOn.value = on; },

  /* ---------- お客さん・店員 ---------- */
  async loadPeople() {
    const b = await ASSETS.buf('assets/people/people.bin'), n = new DataView(b).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)).trim()), O = 4 + n, K = 2.2 / 32767, P = this.people; P.geo = {}; P.fr = {};
    for (const k in H) { const h = H[k], g = new THREE.BufferGeometry(), q = new Int16Array(b, O + h.pos, h.n * 4), p = new Float32Array(h.n * 3), nr = new Int8Array(b, O + h.nor, h.n * 4), nn = new Float32Array(h.n * 3), pid = new Float32Array(h.n), pd = new Uint8Array(b, O + h.pid, h.n); for (let i = 0; i < h.n; i++) { for (let j = 0; j < 3; j++) { p[i * 3 + j] = q[i * 4 + j] * K; nn[i * 3 + j] = nr[i * 4 + j] / 127; } pid[i] = pd[i]; } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('aC', new THREE.BufferAttribute(new Uint8Array(b, O + h.col, h.n * 4).slice(), 4, true)); g.setAttribute('aP', new THREE.BufferAttribute(pid, 1)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, O + h.idx, h.t).slice(), 1)); P.geo[k] = g; if (/^[sp]_/.test(k)) this.armWeights(k, g); if (h.f) P.fr[k] = { n: h.f, p: new Int16Array(b, O + h.fp, h.f * h.n * 4).slice(), q: new Int8Array(b, O + h.fn, h.f * h.n * 4).slice() }; }
    /* 部位ごとに色を変えられる材質 */
    const mat = (seat) => { const m = new THREE.MeshStandardMaterial({ roughness: .82, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1.55 }); m.onBeforeCompile = (s) => { s.uniforms.uT = uni.time; 
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${seat ? 'attribute vec3 aH; attribute vec4 iL; attribute vec3 iQ;\n#define aP aH.z\n#define iR iL.w\n' : 'attribute float aP; attribute float iR; varying float vFd;'} attribute vec4 aC; attribute vec3 iT, iB, iH; attribute vec3 iG; attribute vec4 iY; varying vec3 vGl; uniform float uT; float hdA(float y){ return iY.x * (smoothstep(iY.w - .05, iY.w + .05, y) * .80 + smoothstep(iY.w - .42, iY.w - .06, y) * .20); }   varying vec3 vC; varying float vAo; varying float vPid; varying vec3 vOp; varying float vR;`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float hA = hdA(position.y)${seat ? ' * (1. - max(aH.x, aH.y))' : ''}, hC = cos(hA), hS = sin(hA); objectNormal = vec3(objectNormal.x * hC + objectNormal.z * hS, objectNormal.y, objectNormal.z * hC - objectNormal.x * hS);`).replace('#include <begin_vertex>', `vec3 transformed = position; vR = iR; ${seat ? '' : 'vFd = max(0., -iG.x);'} vGl = iG * pow(clamp(normal.z * .92 - normal.y * .12 + .22, 0., 1.), 1.5) * smoothstep(-.25, .30, position.z) * smoothstep(.45, .85, position.y); { vec3 ip = instanceMatrix[3].xyz;   } vAo = aC.a; vPid = aP; vOp = position; vec3 sk = pow(aC.rgb, vec3(2.2)); sk = mix(vec3(dot(sk, vec3(.33))), sk, .80) * vec3(1.30, 1.36, 1.44); vC = aP < .5 ? sk * mix(vec3(1.), vec3(.86,.80,.74), fract(iR * 7.3)) : aP < 1.5 ? iT : aP < 2.5 ? iB : aP < 3.5 ? vec3(.55,.54,.52) * (fract(iR * 3.1) > .5 ? 1. : .12) : aP < 4.5 ? iH : aP < 5.5 ? vec3(.82,.84,.86) : iB * .8 + .03;
        ${seat ? `float up = smoothstep(.62, 1.35, position.y); float hd = smoothstep(1.12, 1.22, position.y); float a = uT * (.5 + fract(iR * 5.) * .4) + iR * 40.; transformed.x += sin(a) * .010 * up + sin(a * .37) * .02 * hd; transformed.z += sin(a * .7 + 1.) * .008 * up + sin(a * .23) * .014 * hd; transformed.y += sin(a * 1.9) * .002 * up; transformed = mix(transformed, position, max(aH.x, aH.y)); transformed += iL.xyz * aH.x + iQ * aH.y;` : ''} { vec2 q = transformed.xz - iY.yz; transformed.xz = iY.yz + vec2(q.x * hC + q.y * hS, q.y * hC - q.x * hS); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vC; varying float vAo; varying float vPid; varying vec3 vOp; varying float vR;  varying vec3 vGl; ${seat ? '' : 'varying float vFd;'}
      float fold = 0.;
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 a = vec4(0., 57., 113., 170.) + dot(i, vec3(1., 57., 113.)); vec4 b = fract(sin(a) * 43758.5453), c = fract(sin(a + 1.) * 43758.5453); vec4 m = mix(b, c, f.x); return mix(mix(m.x, m.y, f.y), mix(m.z, m.w, f.y), f.z); }
      /* 布のしわ：斜めに寄る大きいしわと、細かいしわ */
      float cloth(vec3 p){ vec3 q = p + .035 * n3(p * 9. + vR * 31.); float a = n3(vec3(q.x * 7., q.y * 15. + q.x * 9. * sign(p.x), q.z * 8.) + vR * 50.); float b = n3(vec3(q.x * 16., q.y * 34. - q.x * 12., q.z * 18.)); return (1. - abs(a * 2. - 1.)) * .72 + (1. - abs(b * 2. - 1.)) * .28; }
      float bandA(float v, float w){ float e = fwidth(v) * .75 + .001, f = fract(v); return smoothstep(w - e, w + e, f) * (1. - smoothstep(1. - e, 1. + e, f)) + smoothstep(e, 0., f) * step(.5, w); }`).replace('#include <color_fragment>', `${seat ? '' : 'if (vFd > 0. && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < vFd) discard;'} float wv = 1.; if (vPid > .5 && vPid < 2.5) { wv = .93 + .07 * sin(vOp.x * 900.) * sin(vOp.y * 900.); } if (vPid > 3.5 && vPid < 4.5) wv = .92 + .14 * sin(vOp.x * 520. + sin(vOp.y * 60.) * 2.); vec3 cc = clamp(vC, 0., 1.);
        if (vPid > .5 && vPid < 1.5) { float ax = abs(vOp.x), k = fract(vR * 13.7);
          if (abs(vR - .42) < .0001) { /* 店員：黒いベストと名札 */ float vn = smoothstep(.0, .004, ax - (vOp.y - 1.24) * .32); float ves = step(ax, .165) * step(.70, vOp.y) * vn; cc = mix(cc, vec3(.012, .011, .013), ves); cc = mix(cc, vec3(.75, .72, .68), step(ax, .011) * step(.95, vOp.y) * step(vOp.y, 1.24) * step(.6, fract(vOp.y * 13.)) * step(0., vOp.z)); if (vOp.z > 0. && abs(vOp.x - .092) < .034 && abs(vOp.y - 1.255) < .012) cc = vec3(.85); }
          else if (k < .20) cc = mix(cc, vec3(.80, .78, .74), bandA(vOp.y * 19., .55));
          else if (k < .34) cc *= 1. - .16 * (bandA(vOp.y * 34., .6) + bandA(vOp.x * 34., .6));
          else if (k < .48) /* すそと身ごろの切り替え（腕まで横に切れていたのを、胴だけにする） */ cc = mix(cc, vec3(.05), smoothstep(1.024, 1.018, vOp.y) * smoothstep(.178, .170, ax) * smoothstep(.20, .19, vOp.z) * .75);
          else if (k < .60) cc = mix(cc, vec3(.02, .02, .022), step(ax, .010)); }
        fold = 0.; if (vPid > .5 && vPid < 2.5) { fold = cloth(vOp); cc *= mix(.74, 1.10, smoothstep(.15, .85, fold)); }
        if (vPid > 3.5 && vPid < 4.5) { float st = n3(vec3(atan(vOp.x, vOp.z + .03) * 26., vOp.y * 7., vR * 20.)); cc *= mix(.62, 1.35, st); }
        diffuseColor.rgb = cc * wv;`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n if (vPid > .5 && vPid < 2.5) { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float dt = dot(dx, r1), far = smoothstep(7., 3., length(vViewPosition)); vec3 gr = sign(dt) * (dFdx(fold) * r1 + dFdy(fold) * r2) * .016 * far; normal = normalize(max(abs(dt), 1e-12) * normal - gr); }`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPid > 3.5 && vPid < 4.5 ? .48 : vPid < .5 ? .55 : .9;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n float aoV = clamp(vAo, 0., 1.); float ao = mix(.22, 1., aoV * aoV) * mix(.55, 1., smoothstep(0., .9, vOp.y)); { vec3 b = max(diffuseColor.rgb, vec3(.001)); vec3 ir = reflectedLight.indirectDiffuse / b; ir = mix(ir, vec3(dot(ir, vec3(.3, .5, .2))) * vec3(1.06, 1., .93), .6); reflectedLight.indirectDiffuse = b * (ir + vec3(.17, .16, .15)) * ao; } reflectedLight.indirectSpecular *= ao * ao; reflectedLight.indirectDiffuse += clamp(diffuseColor.rgb, 0., 1.) * max(vGl, vec3(0.)) * mix(.45, 1., aoV);`).replace('#include <opaque_fragment>', '/* 輪郭の1点だけが光る現象の防止 */ outgoingLight = clamp(outgoingLight, vec3(0.), vec3(.9));\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'ppl' + seat; return m; };
    /* 台を見て歩く人は、同じ体を別々に動かせるように複製する */
    for (const [k, q] of [['w_m1b', 'w_m1'], ['w_m1c', 'w_m1'], ['w_f1b', 'w_f1'], ['w_f1c', 'w_f1'], ['w_st2b', 'w_st2'], ['w_st2c', 'w_st2'], ['w_m1d', 'w_m1'], ['w_f1d', 'w_f1'], ['w_st2d', 'w_st2'], ['w_m1e', 'w_m1'], ['w_f1e', 'w_f1'], ['w_st2e', 'w_st2'], ['w_m1f', 'w_m1'], ['w_f1f', 'w_f1'], /* 開店前の列のうしろの方に並ぶ人 */ ['q_m1', 'w_m1'], ['q_f1', 'w_f1'], ['q_st2', 'w_st2']]) { P.geo[k] = P.geo[q].clone(); P.fr[k] = P.fr[q]; }
    P.seatMat = mat(true); P.walkMat = mat(false); P.inst = {};
    const mk = (k, n, mt) => { const g = P.geo[k]; /* 首の位置：頭のてっぺんから測る */ { const p = g.attributes.position; let top = 0, x = 0, z = 0, c = 0; for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i)); for (let i = 0; i < p.count; i++) if (p.getY(i) > top - .13) { x += p.getX(i); z += p.getZ(i); c++; } g.userData.neck = [0, x / c, z / c, top - .25]; } for (const [a, s] of [['iT', 3], ['iB', 3], ['iH', 3], ['iR', 1], ['iG', 3], ['iL', 4], ['iQ', 3], ['iY', 4]]) g.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(n * s), s)); const o = new THREE.InstancedMesh(g, mt, n); o.frustumCulled = false; o.count = 0; this.scene.add(o); return P.inst[k] = o; };
    for (const k in P.geo) mk(k, k[0] === 's' && k[1] === '_' ? 14 : k[0] === 'p' ? 6 : k[0] === 'q' ? 14 : 2, k[0] === 's' && k[1] === '_' || k[0] === 'p' ? P.seatMat : P.walkMat);
    /* 店員（カウンター）と、立って見ているお客さん */
    this.setPerson('t_st1', 0, 6.42, 0, .15, -Math.PI / 2, STAFF); P.inst.t_st1.count = 1;
    P.walk = [
      { k: 'w_st2', look: STAFF, path: [[-1.9, 4.42], [-1.9, -4.9], [-5.6, -5.1], [-5.6, 4.42], [-1.9, 4.42], [2.4, 4.6], [2.9, -4.9], [-1.9, -5.4]], sp: .95 },
      /* お客さん：台を見て探す・座る・席を立つ・店を出入りする・店の前を通りすぎる */
      ...['w_m1', 'w_f1', 'w_m1b', 'w_f1b', 'w_st2b', 'w_m1c', 'w_f1c', 'w_st2c', /* ここから下は、開店の行列で使う */ 'w_m1d', 'w_f1d', 'w_st2d', 'w_m1e', 'w_f1e', 'w_st2e', 'w_m1f', 'w_f1f'].map(k => ({ k, br: true, fm: k[2] === 'f' }))
    ].map(w => Object.assign(w, { i: 0, x: 99, z: 99, ph: 0, a: 0, stop: 0, q: [], m: null, st: 'off', g: 0 }));
    Object.assign(P.walk[0], { st: 'staff', x: -1.9, z: 4.42, sc: 1 }); this.setPerson('w_st2', 0, -1.9, 0, 4.42, 0, STAFF, 1); this.openWalk();
    this.setPerson('t_m2', 0, -7.0, 0, .0, 0, dress(9)); P.inst.t_m2.count = 0;
  },
  _m: new THREE.Matrix4(), _q: new THREE.Quaternion(), _e: new THREE.Euler(), _v: new THREE.Vector3(), _s: new THREE.Vector3(),
  setPerson(k, i, x, y, z, ry, c, sc) { const o = this.people.inst[k], g = o.geometry.attributes; o.setMatrixAt(i, this._m.compose(this._v.set(x, y, z), this._q.setFromEuler(this._e.set(0, ry, 0)), this._s.setScalar(sc || 1))); o.instanceMatrix.needsUpdate = true; if (c) { g.iT.setXYZ(i, ...c.t); g.iB.setXYZ(i, ...c.b); g.iH.setXYZ(i, ...c.h); g.iR.setX(i, c.r); if (g.iL) { g.iL.setXYZW(i, 0, 0, 0, c.r); g.iQ.setXYZ(i, 0, 0, 0); g.iL.needsUpdate = g.iQ.needsUpdate = true; } const q = c.g || [0, 0, 0]; g.iG.setXYZ(i, q[0], q[1], q[2]); g.iY.setXYZW(i, ...o.geometry.userData.neck); for (const a of ['iT', 'iB', 'iH', 'iR', 'iG', 'iY']) g[a].needsUpdate = true; } },
  /* 座っている人の並べ直し（台の空き・入れかわりに合わせる） */
  seatPeople() {
    const P = this.people; P.dirty = false; const SK = ['s_m1', 's_m3', 's_f1', 's_m2', 's_m4', 's_f2'], PK = ['p_m1', 'p_m3', 'p_f1', 'p_m4'], n = {}; [...SK, ...PK].forEach(k => { n[k] = 0; });
    for (const m of HALL.ms) { m.st = null; if (!m.occ) continue; const ks = TYPES[m.type].slot ? SK : PK; let j = m.occ.v % ks.length, g = 0; const f = m.occ.f, ng = (q) => n[ks[q]] >= P.inst[ks[q]].instanceMatrix.count || f !== undefined && g < ks.length && (ks[q][2] === 'f') !== !!f; /* 歩いてきた人は、歩いていた時と同じ性別の体で座る */ while (ng(j) && g++ < ks.length * 2) j = (j + 1) % ks.length; const k = ks[j]; m.fm = k[2] === 'f'; if (n[k] >= P.inst[k].instanceMatrix.count) continue; const G = P.inst[k].geometry, sc = .97 + (m.occ.v % 7) * .01, ry = -Math.PI / 2 * m.d + m.ca * .3; m.st = [G.attributes, n[k], [0, 0, 0], [0, 0, 0]];
      /* 左手はレバー、右手は真ん中の停止ボタンのすぐ手前を基準にする */
      if (G.userData.tip) [[-.165, .966, .206], [.035, .952, .180]].forEach(([mx, y, mz], h) => { const x = m.x + m.d * mz - m.cx - m.d * .015, z = -m.d * mx, C = Math.cos(ry), S1 = Math.sin(ry), t = G.userData.tip[h], o = m.st[2 + h]; if (!t) return; o[0] = (x * C - z * S1) / sc - t[0]; o[1] = y / sc - t[1]; o[2] = (x * S1 + z * C) / sc - t[2]; });
      this.setPerson(k, n[k]++, m.cx + m.d * .015, 0, m.z, ry, Object.assign(dress(m.occ.v), { g: FACE[m.type] }), sc); }
    for (const k in n) P.inst[k].count = n[k]; this.setProps();
  },
  /* 腕の動かしやすさを頂点ごとに決める（手首から先=1、肩に近づくほど0）。x: 左手 y: 右手 */
  armWeights(k, g) {
    const p = g.attributes.position.array, id = g.attributes.aP.array, n = id.length, I = g.index.array, W = new Float32Array(n * 3), ok = (i) => id[i] < 1.5, C = .022, H = new Map(), key = (x, y, z) => Math.floor(x / C) + ',' + Math.floor(y / C) + ',' + Math.floor(z / C), nb = Array.from({ length: n }, () => []);
    for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[I[i], I[i + 1]], [I[i + 1], I[i + 2]], [I[i + 2], I[i]]]) if (ok(a) && ok(b)) { nb[a].push(b); nb[b].push(a); }
    /* 手の皮ふと袖は別の部品なので、近い点どうしをつなぐ */
    for (let i = 0; i < n; i++) if (id[i] < .5) { const q = key(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); if (!H.has(q)) H.set(q, []); H.get(q).push(i); }
    const D = (a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
    for (let i = 0; i < n; i++) if (id[i] > .5 && ok(i)) { const x = Math.floor(p[i * 3] / C), y = Math.floor(p[i * 3 + 1] / C), z = Math.floor(p[i * 3 + 2] / C); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of H.get((x + a) + ',' + (y + b) + ',' + (z + c)) || []) if (D(i, j) < C) { nb[i].push(j); nb[j].push(i); } }
    for (const sd of [0, 1]) {
      /* 指先＝その側でいちばん前にある皮ふの点（顔より下） */
      let t = -1; for (let i = 0; i < n; i++) if (id[i] < .5 && p[i * 3 + 1] < 1.14 && (sd ? p[i * 3] < (k[0] === 's' ? .055 : 0) : p[i * 3] > (k[0] === 's' ? .055 : 0)) && (t < 0 || p[i * 3 + 2] > p[t * 3 + 2])) t = i; if (t < 0) continue;
      const d = new Float32Array(n).fill(9), B = Array.from({ length: 90 }, () => []); d[t] = 0; B[0].push(t); for (let b = 0; b < 90; b++) for (let h = 0; h < B[b].length; h++) { const i = B[b][h]; if (Math.floor(d[i] * 100) !== b) continue; for (const j of nb[i]) { const e = d[i] + D(i, j); if (e < d[j] - 1e-5 && e < .88) { d[j] = e; B[Math.floor(e * 100)].push(j); } } }
      for (let i = 0; i < n; i++) W[i * 3 + sd] = 1 - smooth((d[i] - .20) / .46);
      /* スロットの右手：親指が停止ボタンの方を向くように、手首から先を前へ倒す */
      if (sd && k[0] === 's') {
        let cx = 0, cy = 0, cz = 0, c = 0; for (let i = 0; i < n; i++) if (d[i] > .165 && d[i] < .195) { cx += p[i * 3]; cy += p[i * 3 + 1]; cz += p[i * 3 + 2]; c++; } if (!c) continue; cy /= c; cz /= c; const N = g.attributes.normal.array;
        for (let i = 0; i < n; i++) { const w = id[i] < .5 ? 1 - smooth((d[i] - .15) / .07) : 0; if (w <= 0) continue; const a = 1.05 * w, C2 = Math.cos(a), S2 = Math.sin(a), y = p[i * 3 + 1] - cy, z = p[i * 3 + 2] - cz; p[i * 3 + 1] = cy + y * C2 - z * S2; p[i * 3 + 2] = cz + y * S2 + z * C2; const ny = N[i * 3 + 1], nz = N[i * 3 + 2]; N[i * 3 + 1] = ny * C2 - nz * S2; N[i * 3 + 2] = ny * S2 + nz * C2; }
      }
      /* パチンコの左手：手のひらを下にして、ももに置く */
      if (!sd && k[0] === 'p') {
        let cx = 0, cy = 0, c = 0; for (let i = 0; i < n; i++) if (d[i] > .165 && d[i] < .195) { cx += p[i * 3]; cy += p[i * 3 + 1]; c++; } cx /= c || 1; cy /= c || 1; const N = g.attributes.normal.array;
        for (let i = 0; i < n; i++) { const w = id[i] < .5 ? 1 - smooth((d[i] - .15) / .07) : 0; if (w <= 0) continue; const a = 1.6 * w, C2 = Math.cos(a), S2 = Math.sin(a), x = p[i * 3] - cx, y = p[i * 3 + 1] - cy; p[i * 3] = cx + x * C2 - y * S2; p[i * 3 + 1] = cy + x * S2 + y * C2; const nx = N[i * 3], ny = N[i * 3 + 1]; N[i * 3] = nx * C2 - ny * S2; N[i * 3 + 1] = nx * S2 + ny * C2; }
      }
      /* 指先の位置（seatPeople で、レバーやボタンにぴったり合わせる） */
      if (k[0] === 's') { let b = -1; for (let i = 0; i < n; i++) if (id[i] < .5 && d[i] < .16 && (b < 0 || p[i * 3 + 2] > p[b * 3 + 2])) b = i; (g.userData.tip = g.userData.tip || [])[sd] = [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]]; }
    }
    for (let i = 0; i < n; i++) W[i * 3 + 2] = id[i]; g.setAttribute('aH', new THREE.BufferAttribute(W, 3));
  },
  /* 手の位置を送る（近くの人だけ） */
  arms() { for (const m of HALL.ms) { const e = m.st, h = m.jg || m.pg; if (!e || !h || !h.hl || m.ds > 7.5) continue; const L = e[0].iL, Q = e[0].iQ, i = e[1], a = e[2], b = e[3]; L.setXYZ(i, h.hl[0] + a[0], h.hl[1] + a[1], h.hl[2] + a[2]); Q.setXYZ(i, h.hr[0] + b[0], h.hr[1] + b[1], h.hr[2] + b[2]); L.needsUpdate = Q.needsUpdate = true; } },
  /* 台の前の通路（0: 龍哮の前、1: 真ん中、2: カウンター側）。0と1はせまいので、見て歩く人は1人ずつ */
  aisle: (m) => { const x = m.x + m.d * 1.3; return x < -4 ? 0 : x < 0 ? 1 : 2; },
  /* ---------- 歩く人の道 ----------
     島の間（x=-5.6 と -1.9）はせまい通路、x>0 は広い通路。島の前と後ろの横道は、向きで通る所を分ける */
  LX: [-5.6, -1.9, 1.95],
  /* 店を開けた時の並び：台を探す人が7人、残りは外 */
  openWalk() {
    const W = this.people.walk.filter(w => w.br); for (const w of W) this.offWalk(w);
    [[2, 2.1], [1, -2.2], [0, .2], [2, -1.2], [2, -3.6], [2, 3.5], [2, .5]].forEach(([l, z], i) => { const w = W[i]; this.wear(w); w.st = 'browse'; w.x = this.LX[l]; w.z = z; w.ln = w.l0 = l; w.stop = i; }); this.people.shut = false; this.ft = 3; this.people.inst[this.people.walk[0].k].count = 1;
  },
  offWalk(w) { Object.assign(w, { st: 'off', x: 99, z: 99, q: [], m: null, sit: null, tr: null, old: null, mv: false, nl: 0, g: 0, fd: 0, bt: 0, gh: 0, stop: 0, rest: false }); this.people.inst[w.k].count = 0; },
  /* 服・背の高さ・歩く速さを決める。v は座っている時の見た目の番号と同じ */
  wear(w, v) { w.v = v === undefined ? Math.floor(rnd() * 1e6) : v; w.look = dress(w.v); w.sc = .97 + (w.v % 7) * .01; w.sp = .8 + (w.v % 11) * .018; w.rest = false; w.bt = 0; w.bd = 99; this.people.inst[w.k].count = 1; this.setPerson(w.k, 0, w.x, 0, w.z, w.a, w.look, w.sc); },
  slim: (w) => w.x < -1 && Math.abs(w.z) < 4.1,
  zone: (x) => x < -4 ? 0 : x < 0 ? 1 : 2,
  /* いまの場所から、通路 l の (x, z) までの道。back: 島の後ろを回る */
  road(w, l, x, z, back) {
    const q = [], X = this.LX, out = w.z > 7.3, at = out ? 2 : this.zone(w.x), mid = Math.abs(w.z) < 4.2; if (out) q.push([2.75, 8.5], [2.75, 6.6]);
    if (l !== at || !mid && (l < 2 || w.z < 0 !== z < 0)) {
      const east = l > at, z1 = back ? -4.55 : 4.42, zz = back ? (east ? -5.5 : -4.75) : east ? 5.6 : 4.42, side = east && !back, add = (...p) => { const e = q[q.length - 1]; if (!e || e[0] !== p[0] || e[1] !== p[1]) q.push(p); };
      if (l !== at) { if (at < 2) { if (mid || side) add(X[at], z1); if (side && at) add(-1, 4.5); add(side ? [-4.75, -1][at] : X[at], zz); } else if (mid || w.z > 0 === !back) add(1.75, zz); if (l === 2) add(1.7, zz); else if (side) { add(-2.6, 5.6); add(-2.6, 4.5); } }
      if (l < 2) add(X[l], z1);
    }
    q.push([x, z]); return q;
  },
  /* 台の横の、立って見る（座る前に立つ）所 */
  spot(m, r) { const l = this.aisle(m); return [l, l === 2 ? m.x + m.d * (1.3 + (r || 0) * .3) : this.LX[l] + Math.sign(m.x - this.LX[l]) * .19, m.z]; },
  /* 近い方の横道を選ぶ。away: プレイヤー（pz）から離れる向き */
  sideOf(w, z, away, pz) { return Math.abs(w.z) >= 4.2 ? w.z < 0 : away ? pz > w.z : Math.abs(w.z - 4.42) + Math.abs(z - 4.42) > Math.abs(w.z + 4.8) + Math.abs(z + 4.8); },
  busy(l, w) { return l < 2 ? this.people.walk.filter(q => q !== w && q.br && q.st !== 'off' && (q.ln === l || this.slim(q) && this.zone(q.x) === l)).length : 0; },
  /* 次に見る台を選ぶ */
  browse(w, away, pz) {
    const o = this.people.walk.filter(q => q !== w && q.br && q.st !== 'off'), near = Math.abs(w.z) < 4.2, at = this.zone(w.x); w.sit = null; let l = at;
    if (rnd() < (away ? .4 : .22) || !near || this.busy(at, w) > 1) { const f = [0, 1, 2].filter(q => q !== l && !this.busy(q, w)); if (f.length) l = pick(f); } if (!near && l < 2 && this.busy(l, w)) l = 2;
    let c = HALL.ms.filter(m => this.aisle(m) === l && m !== w.m && m !== SEAT.m && !o.some(q => { const t = q.sit || q.m; return t && this.aisle(t) === l && Math.abs(t.z - m.z) < (l < 2 ? 1.5 : 1) || q.tr && Math.abs(q.z - m.z) < 1 && this.zone(q.x) === l; }));
    if (l === at && near) { const n = c.filter(m => Math.abs(m.z - w.z) < 2.4 && (!away || (m.z - w.z) * (pz - w.z) <= 0)); if (n.length) c = n; else if (away) { w.stop = 1; return; } } if (!c.length) { w.stop = 2; return; }
    /* 空いている台と、よく当たっている台を見たがる */
    let sum = 0; const v = c.map(m => { let k = m.occ ? 1 : 2.4; if (m.g > 300) k *= clamp((m.bb + m.rb) / m.g * 150, .5, 2); sum += k; return k; }); let r = rnd() * sum, k = 0; while (k < c.length - 1 && (r -= v[k]) > 0) k++; const m = c[k], [, sx] = this.spot(m, rnd());
    w.q = this.road(w, l, sx, m.z, this.sideOf(w, m.z, away, pz)); w.m = m; w.ln = l; w.bt = 0; w.bd = 99;
  },
  /* だれかが座りに向かっている台 */
  resv(m) { return !!(this.people.walk && this.people.walk.some(w => w.sit === m)); },
  /* いま台を探している人（座りに行ける人） */
  seeker() { const c = (this.people.walk || []).filter(w => w.st === 'browse' && !w.sit && !w.tr && !w.q.length && w.nl > 0); return c.length ? c.find(w => w.mv) || pick(c) : null; },
  goSit(w, m) { const [l, x, z] = this.spot(m); if (m === w.old || l !== this.zone(w.x) && this.busy(l, w) > 1) return false; w.sit = w.m = m; w.q = this.road(w, l, x, z, this.sideOf(w, z)); w.ln = l; w.stop = 0; w.bt = 0; w.bd = 99; return true; },
  free: (m) => !m.occ && m !== SEAT.m && m !== SEAT.want,
  /* 席を立つ。返り値 1: 立って歩き出した 0: 歩ける人の空きがない -1: 通路に人がいるので少し待つ */
  standUp(m) {
    const P = this.people; if (!P.walk || P.shut || m.fm === undefined) return 0; const [l, x, z] = this.spot(m), o = m.occ; if (P.walk.some(q => q.st !== 'off' && Math.hypot(q.x - x, q.z - z) < .75) || MODE === 'hall' && Math.hypot(PLAYER.x - x, PLAYER.z - z) < .7 || this.busy(l) > 2) return performance.now() - (o.bw = o.bw || performance.now()) > 9000 ? 0 : -1;
    const w = P.walk.find(q => q.br && q.st === 'off' && q.fm === !!m.fm); if (!w) return 0; w.x = m.cx + m.d * .015; w.z = z; w.a = -Math.PI / 2 * m.d; this.wear(w, o.v); w.st = o.mv ? 'browse' : 'out'; w.mv = !!o.mv; w.m = w.old = m; w.ln = l; w.nl = 0; w.tr = { t: 0, up: true, x0: w.x, x1: x }; w.stop = .3; return 1;
  },
  /* 店を出て、道のどちらかへ帰る */
  leave(w) { const e = rnd() < .5 ? -1 : 1, q = []; w.sit = null; w.st = 'out'; w.mv = false; w.stop = 0; const at = this.zone(w.x), back = this.sideOf(w, 5.6); if (at < 2 || w.z < -4.2) q.push(...this.road(w, 2, 1.65, 5.6, back)); else q.push([1.65, 5.6]); q.push([1.65, 6.6], [1.65, 8.5], ...this.street(e)); w.q = q; w.ln = 2; w.bt = 0; w.bd = 99; },
  /* 道のはし（e: -1 左 1 右）まで。左へ行く人は店側、右へ行く人は車道側を歩く */
  street(e) { return e < 0 ? [[-13.5, 8.75 + rnd() * .25]] : [[2.2, 10.2], [15.5, 10.2 + rnd() * .3]]; },
  atDoor() { const W = this.people.walk, D = this.L.door; return !!W && !this.people.shut && W.some(w => w.br && (w.st === 'in' || w.st === 'out' || w.st === 'browse') && Math.abs(w.z - D.z) < 1.5 && w.x > D.x0 && w.x < D.x1); },
  /* 人の出入り：店内で台を探す人は8人くらい、店の前は1〜2人が通る */
  flow(dt) {
    if (MORN.on) { MORN.step(dt); return; } if ((this.ft -= dt) > 0) return; this.ft = 1 + rnd(); const C = this.people.walk.filter(w => w.br), t = S.min, off = C.filter(w => w.st === 'off').slice(C.filter(w => w.st !== 'off').length >= 11 ? 99 : 0), br = C.filter(w => w.st === 'browse' || w.st === 'in'), want = t > 1350 ? 0 : t > 1320 ? 2 : 8;
    const come = (st) => { const w = pick(off), e = rnd() < .5 ? -1 : 1; w.x = e < 0 ? -13.5 : 15.5; w.z = e < 0 ? 10.2 + rnd() * .3 : 8.75 + rnd() * .25; w.a = -e * Math.PI / 2; w.fd = 1; this.wear(w); w.sp += .2; w.st = st; w.ln = 2; w.q = st === 'street' ? [[e < 0 ? 15.5 : -13.5, w.z]] : e < 0 ? [[2.3, w.z], [2.75, 8.5], [2.75, 6.6], [2.5 + rnd(), 4.4]] : [[2.75, 8.6], [2.75, 6.6], [2.5 + rnd(), 4.4]]; };
    if (br.length > want) { const l = br.filter(w => w.st === 'browse' && !w.sit && !w.tr && (!w.mv || want < 8)).sort((a, b) => b.nl - a.nl)[0]; if (l && rnd() < .5) this.leave(l); } else if (br.length < want && off.length && rnd() < .3) come('in'); else if (off.length > 1 && C.filter(w => w.st === 'street').length < 2 && rnd() < .12) come('street');
    /* 人が多くなったら、いちばんハマっている人があきらめる */
    if (CROWD.run() && HALL.need() < -.6 && rnd() < .14) { const c = HALL.ms.filter(m => m.occ && !m.occ.bye && m !== SEAT.m && m.diff < m.occ.from).sort((a, b) => b.since - a.since)[0]; if (c) { c.occ.bye = 1; c.occ.mv = HALL.moves(c); } }
  },
  /* 目的地に着いた時 */
  arrive(w) {
    if (w.st === 'street' || w.st === 'out') { this.offWalk(w); return; } if (w.st === 'line') return; if (w.st === 'in') { w.st = 'browse'; w.nl = 0; w.stop = 0; return; }
    if (w.sit) { w.stop = .25; return; } w.stop = 3 + rnd() * 7;
  },
  /* 立ち止まって見おわった時：この台に決めるか、次を見るか */
  decide(w) {
    const m = w.m; if (w.st === 'line') { w.stop = .2; return; } if (w.st === 'out') { this.leave(w); return; } if (w.sit) { const a = w.a - Math.atan2(m.x - w.x, 0); if (!this.free(w.sit) || !CROWD.run() || S.min > 1335) { w.sit = null; this.browse(w); } else if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < .25) { w.tr = { t: 0, up: false, x0: w.x, x1: m.cx + m.d * .015 }; } return; }
    w.nl++; if (m && m !== w.old && this.slimOk(w, m) && CROWD.run() && this.free(m) && !this.resv(m) && S.min < 1320) { const n = HALL.need(); if (rnd() < (HALL.zone(m) ? .85 : w.mv ? .6 : n > 3 ? .5 : clamp(.07 + n * .1, 0, .4))) { w.sit = m; const [, x, z] = this.spot(m); w.q = [[x, z]]; w.bt = 0; w.bd = 99; return; } }
    if (w.nl > 9 && !w.mv && rnd() < .15) { this.leave(w); return; } this.browse(w);
  },
  slimOk(w, m) { return Math.abs(w.z - m.z) < .5 && this.aisle(m) === this.zone(w.x); },
  /* 人が通れない所（壁・島・看板・カウンター・のぼり） */
  wall(x, z) { const r = .2; for (const b of this.wb || (this.wb = PLAYER.boxes().filter(b => b[1] < 7.45 || b[3] < 10))) if (x > b[0] - r && x < b[2] + r && z > b[1] - r && z < b[3] + r) return true; return z > 7.45 && z < 7.95 && this.doorK < .4 && x > this.L.door.x0 - .2 && x < this.L.door.x1 + .2; },
  shift(w, dx, dz) { if (w.gh > 0 && w.bg > 1 || !this.wall(w.x + dx, w.z + dz) || this.wall(w.x, w.z)) { w.x += dx; w.z += dz; } else if (!this.wall(w.x + dx, w.z)) w.x += dx; else if (!this.wall(w.x, w.z + dz)) w.z += dz; },
  walkers(dt, px, pz) {
    const P = this.people, W = P.walk, open = S.min < CLOSE && (S.min >= OPEN || MORN.on || MODE === 'title'); if (!open) { if (!P.shut) { P.shut = true; for (const w of W) { if (w.br) this.offWalk(w); P.inst[w.k].count = 0; } MORN.draw(); } this.shW.count = 0; return; } if (P.shut) { this.openWalk(); P.inst[W[0].k].count = 1; }
    this.flow(dt); const n = Math.ceil(dt / .06); for (let i = 0; i < n; i++) this.stepWalk(dt / n, px, pz); this.shW.count = W.length;
    W.forEach((w, i) => { if (w.st === 'off') { this.shW.setMatrixAt(i, this._m.makeScale(0, 0, 0)); return; }
      /* 立ち止まっている人と、うしろの見えない人は、体の形を作り直さない */ const c = this.cam, bx = w.x - c.position.x, bz = w.z - c.position.z, e = c.matrixWorld.elements, back = bx * e[8] + bz * e[10] > 1.2; if (w.g > .01) w.rest = false; if (!w.rest && !back) { this.poseWalk(w); w.rest = w.g <= .01; }
      const y = w.tr ? -.40 * smooth(w.tr.up ? 1 - w.tr.t : w.tr.t) : 0; this.setPerson(w.k, 0, w.x, y, w.z, w.a, null, w.sc); if (w.fd !== w.fd0) { w.fd0 = w.fd; const a = P.inst[w.k].geometry.attributes.iG; a.setXYZ(0, -(w.fd || 0), 0, 0); a.needsUpdate = true; }
      const k = (w.tr ? .6 : 1) * (1 - (w.fd || 0)); this.shW.setMatrixAt(i, this._m.compose(this._v.set(w.x, .005, w.z), this._q.setFromEuler(this._e.set(0, w.a, 0)), this._s.set(.80 * k, 1, 1.05 * k))); }); MORN.draw(); this.shW.instanceMatrix.needsUpdate = true;
  },
  stepWalk(dt, px, pz) {
    const P = this.people, W = P.walk, X = this.LX, slim = this.slim;
    for (const w of W) {
      if (w.st === 'off' || w.st === 'line') continue;   // 列の人は MORN が動かす
      /* 座る・立つ途中 */
      if (w.tr) { const t = w.tr; t.t = Math.min(1, t.t + dt / .6); w.x = lerp(t.x0, t.x1, smooth(t.t)); w.g = 0; if (!t.up && t.t < 1 && !this.free(w.sit)) { w.tr = { t: 1 - t.t, up: true, x0: t.x1, x1: t.x0 }; w.sit = null; continue; } if (t.t < 1) continue; w.tr = null; if (!t.up) { const m = w.sit; m.occ = { v: w.v, f: w.fm ? 1 : 0, from: m.diff, budget: 350 + rnd() * 1600 * (TYPES[m.type].slot ? 1 : 3) }; P.dirty = true; this.offWalk(w); continue; } }
      if (w.br) w.fd = w.st === 'browse' ? 0 : clamp(Math.max(-12.1 - w.x, w.x - 14.1) / 1.2, 0, 1);
      w.stop -= dt; w.gh = Math.max(0, (w.gh || 0) - dt); if (w.br && !w.q.length && w.stop <= 0) { this.decide(w); if (w.tr) continue; }
      const p = w.br ? w.q[0] : w.path[w.i]; let go = !!p && w.stop <= 0, dx = 0, dz = 0, d = 9; if (p) { dx = p[0] - w.x; dz = p[1] - w.z; d = Math.hypot(dx, dz); }
      let ta = p ? Math.atan2(dx, dz) : w.st === 'line' ? Math.PI / 2 : w.m ? Math.atan2(w.m.x - w.x, w.sit ? 0 : w.m.z - w.z) : w.a, slow = 1; const S1 = slim(w), lane = this.zone(w.x);
      const pd = Math.hypot(px - w.x, pz - w.z), ahead = (px - w.x) * Math.sin(ta) + (pz - w.z) * Math.cos(ta); let hold = false, near = false;
      if (S1) {
        /* せまい通路：歩いてくるプレイヤーには、台の側へ寄って道をあける */
        const yl = Math.abs(px - w.x) < 1 && pd < 1.9 && PLAYER.vx * (w.x - px) + PLAYER.vz * (w.z - pz) > .25 * pd;
        if (yl) { const c = X[lane]; if (!w.sd) w.sd = Math.abs(px - c) > .04 ? -Math.sign(px - c) : w.br && w.m ? Math.sign(w.m.x - c) || 1 : 1; go = false; hold = true; ta = w.sd * Math.PI / 2; w.x += clamp(c + w.sd * .2 - w.x, -dt * .9, dt * .9); } else w.sd = 0;
        if (!yl && pd < 1.05 && (ahead > -.1 || w.br && !p && pd < .85)) { go = false; hold = true; w.wait = (w.wait || 0) + dt; if (w.wait > 1.1) { w.wait = -2.5; w.stop = 0; if (!w.br) { w.i = (w.i + w.path.length - 1) % w.path.length; w.jump = true; } else if (w.st === 'out') w.q = [[X[lane], pz > w.z ? -4.55 : 4.42], ...(pz > w.z ? [[X[lane], -5.5], [1.75, -5.5]] : [[X[lane] + .85, 5.6]]), [1.65, 5.6], [1.65, 6.6], [1.65, 8.5], ...this.street(rnd() < .5 ? -1 : 1)]; else this.browse(w, true, pz); w.bt = 0; w.bd = 99; } } else w.wait = Math.min(0, (w.wait || 0) + dt);
        /* すれ違い：片方が台の方を向いて止まり、もう片方が反対側に寄って通る */
        if (!hold) { let f = null, fz = 1.5; for (const q of W) if (q !== w && q.st !== 'off' && slim(q) && this.zone(q.x) === lane && Math.abs(q.z - w.z) < fz) { f = q; fz = Math.abs(q.z - w.z); }
          if (f) { const mw = !!p && w.stop <= 0, mf = !f.tr && (f.br ? !!f.q.length : true) && f.stop <= 0, pf = mf ? f.br ? f.q[0] : f.path[f.i] : null, sw = mw ? Math.sign(p[1] - w.z) : 0, sf = pf ? Math.sign(pf[1] - f.z) : 0, rel = Math.sign(f.z - w.z);
            if (mw && mf && sw === sf) { if (rel === sw && fz < .9) go = false; }                                                  // 同じ向き：うしろの人が間をあける
            else if (mw && (rel === sw || fz < .45)) { const first = !mf || !w.br || f.br && W.indexOf(w) < W.indexOf(f), a = first ? f : w, sd = a.m && this.aisle(a.m) === lane ? Math.sign(a.m.x - X[lane]) : a.sy || (a.sy = Math.sign(a.x - X[lane]) || 1); if (first) w.x += clamp(X[lane] - sd * .2 - w.x, -dt * .5, dt * .5); else if (w.gh <= 0) { go = false; hold = true; if ((w.yt = (w.yt || 0) + dt) > 7) { w.yt = 0; w.gh = 2; } ta = sd * Math.PI / 2; w.x += clamp(X[lane] + sd * .2 - w.x, -dt * .4, dt * .4); } }
          } else w.sy = w.yt = 0; }
      } else if (p && w.stop <= 0) {
        /* 広い所：前に人がいたら、早めに片側へふくらんで通る。回りこむ向きは、よけ終わるまで変えない */
        const fx = Math.sin(ta), fz = Math.cos(ta); let b = null, bf = 1.5; const see = (x, z, g, q) => { const ex = x - w.x, ez = z - w.z, f = ex * fx + ez * fz, l = ex * fz - ez * fx; if (f > -.05 && f < bf && f < d + .2 && Math.abs(l) < .55) { bf = f; b = { l, g, q }; } };
        if (w.gh <= 0 && w.st !== 'line') for (const q of W) if (q !== w && q.st !== 'line' && q.st !== 'off' && !slim(q)) see(q.x, q.z, q.g * Math.cos(q.a - ta), q); see(px, pz, 0, null);
        if (b && b.g > .5) { if (bf < .8) slow = .45; } else if (b) { if (!w.av) w.av = Math.abs(b.l) > .06 ? -Math.sign(b.l) : -1; w.at = .5; } if (w.av) { ta += w.av * (b ? bf < .55 ? 1.4 : .95 * smooth((1.6 - bf) / .9) : 0); if ((w.at -= dt) < 0) w.av = 0; }
        near = !!b;
      }
      /* 着いたかどうか。途中の曲がり角は、近くを通れば次へ進む */
      if (p && d < (w.br && w.q.length > 1 || !w.br ? near ? .75 : .32 : .12)) { w.bd = 99; w.bt = w.bg = 0; if (w.br) { w.q.shift(); if (!w.q.length) { this.arrive(w); if (w.st === 'off') continue; } } else if (w.jump) { /* 店員：通路がふさがっていたら、広い通路を先に回る */ w.jump = false; w.rev = w.z < 0; w.i = w.rev ? 6 : 5; } else if (w.rev) { w.rev = w.i !== 5; w.i = w.rev ? 5 : 6; } else w.i = (w.i + 1) % w.path.length; }
      /* 進めていない時：少しの間すり抜け、それでもだめなら行き先を変える */
      else if (p && w.stop <= 0 && !hold) { if (d < (w.bd || 99) - .12) { w.bd = d; w.bt = 0; } else if ((w.bt = (w.bt || 0) + dt) > 2.2 && w.gh <= 0) { w.gh = 1.6; w.bg = (w.bg || 0) + 1; w.av = -(w.av || 1); w.at = 1.2; w.bt = 0; w.bd = 99; if (w.bg > 2) { w.bg = 0; if (!w.br) w.i = (w.i + 1) % w.path.length; else if (w.st === 'browse') this.browse(w); } } }
      let da = ta - w.a; da = Math.atan2(Math.sin(da), Math.cos(da)); if (go || Math.abs(da) > .3 && w.stop <= 0 || w.br || hold) w.a += da * Math.min(1, dt * (go ? 5 : 3.2));
      /* 向きがずれている間はゆっくり。行き先のまわりを回り続けない */
      w.g = lerp(w.g || 0, go && Math.abs(da) < 1.3 ? slow : 0, Math.min(1, dt * 7)); const v = w.sp * (w.br ? 1.25 : 1) * w.g * clamp(Math.cos(da) * 1.15, .1, 1) * (w.br && w.q.length === 1 && w.st === 'browse' ? clamp(d / .35, .35, 1) : 1); this.shift(w, Math.sin(w.a) * v * dt, Math.cos(w.a) * v * dt); w.ph += v * dt / 1.32;
      /* 島や壁に入りこんでいたら、通路へ戻す */ if (w.gh <= 0 && this.wall(w.x, w.z)) { if (Math.abs(w.z) < 4.15) w.x += Math.sign(X[this.zone(w.x + (w.x < .5 ? 0 : .5))] - w.x) * dt * .6; else if (Math.abs(w.z) < 4.4) w.z += Math.sign(w.z) * dt * .6; }
    }
    /* 重なった時だけ、まっすぐ離す（止まっている人は動かさない） */
    for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) { const a = W[i], b = W[j]; if (a.st === 'off' || b.st === 'off' || a.st === 'line' || b.st === 'line' || slim(a) || slim(b) || a.tr || b.tr || a.gh > 0 || b.gh > 0) continue; const ex = a.x - b.x, ez = a.z - b.z, d = Math.hypot(ex, ez); if (d > .46 || d < .01) continue; const ma = a.g > .1, mb = b.g > .1, still = !ma && !mb, fa = ma || still ? 1 : 0, fb = mb || still ? 1 : 0, k = Math.min(dt * .8, .46 - d) / d / (fa + fb); this.shift(a, ex * k * fa, ez * k * fa); this.shift(b, -ex * k * fb, -ez * k * fb); }
  },
  /* 歩くコマ（16コマ）をなめらかにつなぐ。止まる時は、左右の足がすれ違う2コマ（1と9）から作った立ち姿へ寄せる */
  poseWalk(w) {
    const F = this.people.fr[w.k], g = this.people.geo[w.k], n = g.attributes.position.count, K = 2.2 / 32767, rest = w.g < .5 ? 1 - w.g * 2 : 0, P = g.attributes.position.array, N = g.attributes.normal.array;
    if (!F.sp) {
      F.sp = new Float32Array(n * 3); F.sn = new Float32Array(n * 3); const A = n * 4, B = 9 * n * 4, y = (o, i) => F.p[o + i * 4 + 1] * K, mx = (i) => (F.p[A + i * 4] + F.p[B + i * 4]) * .5 * K, h = [[0, 0], [0, 0]];
      /* 左右それぞれ、床に着いてまっすぐ立っている方のコマを足に使う */
      for (let i = 0; i < n; i++) if (y(A, i) + y(B, i) < .5) { const q = mx(i) > 0 ? 1 : 0; h[q][0] += y(A, i); h[q][1] += y(B, i); }
      for (let i = 0; i < n; i++) { const m = (y(A, i) + y(B, i)) * .5, q = h[mx(i) > 0 ? 1 : 0], w1 = 1 - smooth((m - .55) / .4), a = q[0] < q[1] ? .5 + w1 * .5 : .5 - w1 * .5; for (let j = 0; j < 3; j++) { F.sp[i * 3 + j] = (F.p[A + i * 4 + j] * a + F.p[B + i * 4 + j] * (1 - a)) * K; F.sn[i * 3 + j] = (F.q[A + i * 4 + j] * a + F.q[B + i * 4 + j] * (1 - a)) / 127; } }
    }
    if (rest > .97) { w.ph = (w.ph % 1 < .5 ? 1 : 9) / F.n; P.set(F.sp); N.set(F.sn); } else {
      const f = (w.ph % 1) * F.n, a = Math.floor(f) % F.n, b = (a + 1) % F.n, t = f - Math.floor(f), A = a * n * 4, B = b * n * 4, u = (1 - rest) * (1 - t) * K, v = (1 - rest) * t * K, u2 = (1 - rest) * (1 - t) / 127, v2 = (1 - rest) * t / 127, S = F.sp, Q = F.sn;
      /* 毎コマ通るので、配列を手元に置いて、くり返しを1重にしてある。普通に歩いている時（rest=0）は立ち姿を混ぜない */
      const fp = F.p, fq = F.q; if (rest > 0) for (let i = 0, k = 0, x = A, y = B; i < n; i++, k += 3, x += 4, y += 4) {
        P[k] = fp[x] * u + fp[y] * v + S[k] * rest; P[k + 1] = fp[x + 1] * u + fp[y + 1] * v + S[k + 1] * rest; P[k + 2] = fp[x + 2] * u + fp[y + 2] * v + S[k + 2] * rest;
        N[k] = fq[x] * u2 + fq[y] * v2 + Q[k] * rest; N[k + 1] = fq[x + 1] * u2 + fq[y + 1] * v2 + Q[k + 1] * rest; N[k + 2] = fq[x + 2] * u2 + fq[y + 2] * v2 + Q[k + 2] * rest;
      } else for (let i = 0, k = 0, x = A, y = B; i < n; i++, k += 3, x += 4, y += 4) {
        P[k] = fp[x] * u + fp[y] * v; P[k + 1] = fp[x + 1] * u + fp[y + 1] * v; P[k + 2] = fp[x + 2] * u + fp[y + 2] * v;
        N[k] = fq[x] * u2 + fq[y] * v2; N[k + 1] = fq[x + 1] * u2 + fq[y + 1] * v2; N[k + 2] = fq[x + 2] * u2 + fq[y + 2] * v2;
      }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  },

  /* ---------- 台の動き（リール・ランプ・液晶） ---------- */
  anim(dt, t) {
    const c = this._c || (this._c = new THREE.Color()), E = CROWD.js; let ch = 0; if (!E.length) return;
    /* ジャグラー：状態を絵に写す。変わった時だけ送る */
    const set4 = (A, i, x, y, z, w) => { const v = A.array, k = i * 4; if (v[k] !== x || v[k + 1] !== y || v[k + 2] !== z || v[k + 3] !== w) { v[k] = x; v[k + 1] = y; v[k + 2] = z; v[k + 3] = w; A.needsUpdate = true; } }, fps = 1 / Math.max(dt, 1 / 60);
    for (let i = 0; i < E.length; i++) {
      const j = E[i], m = j.m, p = this.reelPos.array, v = this.reelSpin.array, k = i * 3;
      for (let q = 0; q < 3; q++) { const x = j21(j.pos[q] + 1), y = j.md[q] ? Math.min(.75, Math.abs(j.md[q] === 2 ? JV : j.v[q]) / fps * .9) : 0; if (p[k + q] !== x) { p[k + q] = x; ch |= 1; } if (v[k + q] !== y) { v[k + q] = y; ch |= 2; } }
      /* 点滅：0.2秒ごと（ファンキー2の777は0.05秒ごと） */
      const on = j.bl ? (j.blF ? (j.blT % .1 < .05 ? 3 : 2) : j.blT % .4 >= .2 ? 1 : 0) : 0, W = this.reelWin.array; if (W[i * 2] !== j.bl || W[i * 2 + 1] !== on) { W[i * 2] = j.bl; W[i * 2 + 1] = on; ch |= 4; }
      const lv = j.lampF > 0 ? (j.rare && j.lampF === 1 ? 2.01 + (t / 1.4 % 1) * .97 : j.lampF * (j.lampF === 1 ? 1 + .16 * Math.sin(t * 6.283 + i) : 1)) : 0; if (this.lampA.array[i * 2 + 1] !== lv) { this.lampA.array[i * 2 + 1] = lv; ch |= 8; }
      if (m.ds < 9 || (this.an4 = (this.an4 || 0) + 1) % 7 === 0) {
        const act = m.occ && S.min < CLOSE, bk = t % .4 < .2, st = (j.idle && (j.bet || j.rep) && act ? 1 : 0) + (j.repL ? 2 : 0) + (j.wait ? 4 : 0) + (j.insB && j.cnt < 0 && bk ? 8 : 0); set4(this.pnA, i, j.betL, st, j.crS, j.payS); const T = j.countText(), g = (n) => { const x = T.charCodeAt(T.length - n); return n > T.length ? 14 : x === 45 ? 10 : x === 83 ? 11 : x - 48; }; set4(this.pnB, i, g(3), g(2), g(1), 0);
        set4(this.btA, i, j.lev, 0, 0, act && j.idle && !j.bet && !j.rep && j.cr > 0 && bk ? .45 : 0); set4(this.btB, i, j.btn[0], j.btn[1], j.btn[2], j.can[0] + j.can[1] * 2 + j.can[2] * 4);
      }
      if (m.bonus || j.hot) { const h = !!m.bonus; if (h) c.setHSL((t * .9 + i * .13) % 1, 1, .55); else c.set(TYPES[m.type].led); this.sLed.setColorAt(i, c); this.sLed.instanceColor.needsUpdate = true; j.hot = h; }
    }
    if (ch & 1) this.reelPos.needsUpdate = true; if (ch & 2) this.reelSpin.needsUpdate = true; if (ch & 4) this.reelWin.needsUpdate = true; if (ch & 8) this.lampA.needsUpdate = true; this.arms();
    for (const m of this.pach) { if (m.pg) { const A = m.pg.cs.led.avg; if (!m.show3) { c.copy(A).multiplyScalar(.9); this.pLed.setColorAt(m.pi, c); this.pLed.instanceColor.needsUpdate = true; if (m.an) m.an.hot = true; } continue; } const a = m.an || (m.an = { t: rnd() * 6, f: 0 }); a.t -= dt; const run = m.occ && S.min < CLOSE; if (a.t <= 0) { let f; if (m.bonus) { f = pick([12, 13, 14, 15, 13, 14]); a.t = 1.1; } else if (!run) { f = m.i % 4; a.t = 3; } else { a.k = ((a.k || 0) + 1) % 7; const sp = a.k % 2; f = sp ? 7 : pick([0, 1, 2, 3]); a.t = sp ? .9 : 2.6; if (rnd() < .06) { f = pick([4, 5]); a.t = 3; } else if (rnd() < .035) { f = pick([6, 8, 9, 10, 11]); a.t = 4; } } if (f !== a.f) { a.f = f; this.lcdF.setX(m.pi, f); this.lcdF.needsUpdate = true; } }
      if (m.bonus || a.hot) { const h = !!m.bonus; if (h) c.setHSL((t * .7 + m.pi * .2) % 1, 1, .55); else c.set(0x2a50ff); this.pLed.setColorAt(m.pi, c); this.pLed.instanceColor.needsUpdate = true; a.hot = h; } }
    /* データランプの上の光 */
    for (const m of HALL.ms) { const h = SEAT.away && m === SEAT.m ? 2 : m.bonus ? 1 : 0; if (h || m.dh) { if (h === 2) c.set(0xffa020).multiplyScalar(.62 + .38 * Math.sin(t * 3.2)); else if (h) c.setHSL((t * 1.3 + m.i * .09) % 1, 1, Math.sin(t * 9 + m.i) > 0 ? .62 : .35); else c.set(0xff6a30); this.dLed.setColorAt(m.i, c); this.dLed.instanceColor.needsUpdate = true; m.dh = h; } }
  },

  /* 龍哮：動いている台の、止め絵の液晶や筐体をかくす */
  pachShow(m, rig, in3d) { const Z = this._z0 || (this._z0 = new THREE.Matrix4().makeScale(0, 0, 0)), T = this.pachO; for (const o of T) { const k = m.pi * 16, b = o.userData.base || (o.userData.base = o.instanceMatrix.array.slice()), hide = o === this.lcd ? rig : in3d; const a = o.instanceMatrix.array; for (let i = 0; i < 16; i++) a[k + i] = hide ? Z.elements[i] : b[k + i]; o.instanceMatrix.needsUpdate = true; } },
  sees(m) { const v = this._sv || (this._sv = new THREE.Vector3()); v.set(m.x + m.d * .05, 1.05, m.z).applyMatrix4(this.cam.matrixWorldInverse); if (v.z > .3) return false; const t = Math.tan(this.cam.fov * Math.PI / 360), w = Math.max(.05, -v.z); return Math.abs(v.x) < w * t * this.cam.aspect + .5 && Math.abs(v.y) < w * t + .7; },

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
  /* 着席中の後ろ用：ぼかすので細かさを落として軽くする */
  LOW: { dpr: .8, aa: 0, ref: 0, bloom: 4 }, low: false,
  setLow(on) { if (this.low === on) return; this.low = on; this.resize(); },
  setQuality(first) { const q = S.set.quality; if (q !== 'auto') this.lv = { high: 0, mid: 1, low: 3 }[q] ?? 1; else if (first) this.lv = 1; this.q = this.LV[this.lv]; this.resize(); },
  resize() {
    frozen = 0; const W = innerWidth, H = innerHeight; if (!W || !H || !this.q) return; const q = this.low ? this.LOW : this.q, d = Math.min(devicePixelRatio || 1, q.dpr), R = this.R; R.setPixelRatio(d); R.setSize(W, H, false); const w = Math.max(2, Math.round(W * d)), h = Math.max(2, Math.round(H * d)); this.w = w; this.h = h;
    const D = (r) => r && r.dispose(), hf = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; D(this.rt); D(this.rr); (this.bl || []).forEach(D); this.rt = new THREE.WebGLRenderTarget(w, h, { ...hf, samples: q.aa }); this.bl = []; let a = w >> 1, b = h >> 1; for (let i = 0; i < q.bloom && a > 4 && b > 4; i++) { this.bl.push(new THREE.WebGLRenderTarget(a, b, { ...hf, depthBuffer: false })); a >>= 1; b >>= 1; }
    uni.refOn.value = q.ref ? 1 : 0; this.rr = q.ref ? new THREE.WebGLRenderTarget(Math.round(w * q.ref), Math.round(h * q.ref), { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, samples: 0 }) : null; uni.refTex.value = this.rr ? this.rr.texture : null;
    this.cam.aspect = W / H; this.cam.updateProjectionMatrix(); this.pOut.uniforms.px.value.set(1 / w, 1 / h);
  },
  /* 店内の画像（テクスチャ）と描画用の下書きを、端末の描画メモリから降ろす。次に店内を描く時に、自動で作り直される */
  dropGpu() {
    const T = new Set(), D = (r) => r && r.dispose && r.dispose(), add = (v) => { if (Array.isArray(v)) v.forEach(add); else if (v && v.isTexture && !v.isRenderTargetTexture) T.add(v); };
    for (const s of [this.scene, RYU.cab && RYU.cab.scene]) if (s) s.traverse(o => { for (const m of [].concat(o.material || [])) { for (const k in m) add(m[k]); for (const k in m.uniforms || {}) add(m.uniforms[k].value); } });
    for (const k in uni) add(uni[k].value);
    T.forEach(D); D(this.rt); D(this.rr); (this.bl || []).forEach(D); this.dropped = [...T];
    for (const r of RYU.rigs) if (r.lcd) for (const k of ['rt', 'b1', 'b2', 'b3', 'b4', 'out', 'crt']) D(r.lcd[k]);
  },
  /* 降ろした画像を戻す。閉じた台のメモリが空くのを少し待ってから、数コマに分けて読み直す（一度に読むと、スマホが落ちることがある）。
     終わるまでは画面を暗くする。返り値 true: 戻し終わった */
  restore(dt) {
    const f = $('fade'); let q = this.back_; if (!q) { f.classList.add('hold'); q = this.back_ = { t: 0 }; }
    if ((q.t += dt) < .8) return false;
    let n = 0; const L = this.dropped || []; while (L.length && n < 3e6) { const t = L.pop(), im = t.image; try { this.R.initTexture(t); } catch (e) { /* 使う時に読み込まれる */ } n += im && im.width * im.height || 1e6; }
    if (L.length) return false; this.back_ = null; /* 重い最初の1コマは暗いまま描いて、その後にふわっと明るくする */ requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('hold'))); return true;
  },
  watch(dt) { const f = this.fps; if (S.set.quality !== 'auto' || document.hidden) return; f.cool -= dt; if (f.cool > 0) { f.t = f.n = 0; return; } f.t += dt; f.n++; if (f.t > 3) { const v = f.n / f.t; f.t = f.n = 0; if (v < 40 && this.lv < 3) { this.lv++; f.cool = 4; this.q = this.LV[this.lv]; this.resize(); } } },
  pass(m, rt) { this.fsq.material = m; this.R.setRenderTarget(rt); this.R.render(this.fsS, this.fsC); },
  render(blur) {
    const R = this.R, c = this.cam, s = this.scene; R.info.reset(); c.updateMatrixWorld(); RYU.prep();
    if (this.rr && c.position.z < 8.2) { const v = this.vcam, p = c.position, d = new THREE.Vector3(); c.getWorldDirection(d); v.position.set(p.x, -p.y, p.z); const u = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion); v.up.set(u.x, -u.y, u.z); v.matrixAutoUpdate = true; v.lookAt(p.x + d.x, -p.y - d.y, p.z + d.z); v.projectionMatrix.copy(c.projectionMatrix); v.projectionMatrixInverse.copy(c.projectionMatrixInverse); v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert(); uni.refMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse); const fl = this.floorM || (this.floorM = this.statics.children.filter(o => o.userData.zone === 'hall' && /^floor/.test(o.userData.mat))); fl.forEach(o => { o.visible = false; }); /* 床との境目に空の色がにじまないよう、映り込みでは空を描かない */ this.skyM.visible = false; this.skirt.visible = p.z < 7.55; uni.refTex.value = null; R.setRenderTarget(this.rr); R.clear(); v.near = c.near; v.matrixAutoUpdate = false; R.render(s, v); fl.forEach(o => { o.visible = true; }); this.skyM.visible = true; this.skirt.visible = false; uni.refTex.value = this.rr.texture; uni.refOn.value = 1; } else uni.refOn.value = 0;
    R.setRenderTarget(this.rt); R.clear(); R.render(s, c); RYU.draw(R, c);
    const B = this.bl, D = this.pDown.uniforms, U = this.pUp.uniforms, ac = R.autoClear; R.autoClear = false; let src = this.rt; B.forEach((b, i) => { D.t.value = src.texture; D.p.value.set(1 / src.width, 1 / src.height); D.first.value = i ? 0 : 1; this.pass(this.pDown, b); src = b; }); for (let i = B.length - 1; i > 0; i--) { U.t.value = B[i].texture; U.p.value.set(1 / B[i].width, 1 / B[i].height); U.k.value = .82; this.pass(this.pUp, B[i - 1]); }
    const O = this.pOut.uniforms; O.t.value = this.rt.texture; O.b.value = B[0].texture; O.seed.value = (uni.time.value * 60) % 100; O.blur.value = blur || 0; O.bl.value = c.position.z > 7.8 ? lerp(.45, .26, uni.day.value) : .40; this.pass(this.pOut, null); R.autoClear = ac;
  }
};
/* ============================================================
 * 06b. 自動販売機（27本の見本・ボタン・売切ランプ。商品はすべて架空）
 * ============================================================ */
/* 形: p6 大きいペットボトル / p5 ペットボトル / c3 350ml缶 / c2 小さい缶 / bc ボトル缶 */
const DRINK = [
  { n: 'ルビーコーラ', y: 160, hp: 26, s: 'p5' }, { n: '緑茶 朝つゆ', y: 160, hp: 30, s: 'p6' }, { n: 'ブルーラン', y: 180, hp: 36, s: 'p6' }, { n: 'ゴールドボルト', y: 220, hp: 40, s: 'c3' },
  { n: 'こがね麦茶', y: 150, hp: 28, s: 'p6' }, { n: '天然水 しずく', y: 120, hp: 22, s: 'p5' }, { n: 'マスカットソーダ', y: 140, hp: 24, s: 'c3' }, { n: '黒豆珈琲 ブラック', y: 130, hp: 22, s: 'bc' },
  { n: 'ほっと緑茶', y: 150, hp: 28, s: 'p5', hot: 1 }, { n: 'はちみつレモン', y: 150, hp: 28, s: 'p5', hot: 1 }, { n: 'カフェラテ', y: 140, hp: 24, s: 'bc', hot: 1 }, { n: '微糖珈琲', y: 120, hp: 20, s: 'c2', hot: 1 }
];
/* 同じ飲み物が2〜3本ずつ並ぶ（上・中：つめた〜い、下：あったか〜い） */
const VROW = [[[0, 0, 1, 1, 1, 2, 2, 3, 3], [4, 4, 5, 5, 6, 6, 6, 7, 7], [8, 8, 9, 9, 10, 10, 10, 11, 11]], [[2, 2, 2, 4, 4, 0, 0, 5, 5], [1, 1, 7, 7, 7, 3, 3, 6, 6], [9, 9, 8, 8, 11, 11, 11, 10, 10]], [[1, 1, 5, 5, 0, 0, 0, 4, 4], [3, 3, 6, 6, 2, 2, 7, 7, 7], [10, 10, 11, 11, 8, 8, 8, 9, 9]]];
const VSHAPE = {
  p6: [[.0, 0], [.029, 0], [.034, .006], [.034, .060], [.0325, .066], [.034, .072], [.034, .140], [.031, .158], [.019, .183], [.0145, .191], [.0145, .195], [.0165, .196], [.0165, .214], [0, .215]],
  p5: [[.0, 0], [.028, 0], [.0325, .006], [.0325, .048], [.030, .054], [.0325, .060], [.0325, .124], [.028, .146], [.017, .170], [.0140, .178], [.0140, .181], [.0160, .182], [.0160, .199], [0, .200]],
  c3: [[.0, .003], [.024, .001], [.027, 0], [.033, .010], [.033, .108], [.027, .119], [.0275, .122], [.025, .122], [.024, .118], [0, .118]],
  c2: [[.0, .003], [.021, .001], [.023, 0], [.0265, .007], [.0265, .094], [.023, .102], [.0235, .105], [.021, .105], [.020, .101], [0, .101]],
  bc: [[.0, 0], [.027, 0], [.033, .008], [.033, .092], [.028, .108], [.019, .117], [.0185, .119], [.0205, .120], [.0205, .137], [0, .138]]
};
const VX = (c) => -.384 + c * .096, VY = (r) => 1.475 - r * .31;      // 見本の列と段（機械の中の位置）
const VEND = {
  on: false, at: 0, box: [{ x: 7.0, z: -6.48, ry: 0, c: '#a3101c' }, { x: -6.88, z: 6.35, ry: Math.PI / 2, c: '#a3101c' }, { x: -6.88, z: 5.25, ry: Math.PI / 2, c: '#d9d4ca' }], cans: {}, sig: '', t: 0, k: 0, drop: null, last: '',
  /* 見本のラベル（6×2枚。正面から見た時にまっすぐ写る） */
  atlas() {
    const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 1024; const g = cv.getContext('2d'), FD = '"Dela Gothic One", "Hiragino Kaku Gothic StdN", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    DRINK.forEach((d, i) => {
      g.save(); g.translate(i % 6 * 256, Math.floor(i / 6) * 512); g.beginPath(); g.rect(0, 0, 256, 512); g.clip(); const H = VSHAPE[d.s].at(-1)[1], Y = (m) => 512 - m / H * 512, lg = (a, b, ...c) => { const q = g.createLinearGradient(0, a, 0, b); c.forEach((v, j) => q.addColorStop(j / (c.length - 1), v)); return q; }, pet = d.s[0] === 'p', R = (c, a, b) => { g.fillStyle = c; g.fillRect(0, a, 256, b - a); }, T = (s, y, px, c, o, w) => { g.font = `${px}px ${FD}`; while (g.measureText(s).width > (w || 190) && px > 8) g.font = `${--px}px ${FD}`; if (o) { g.lineWidth = px * .22; g.lineJoin = 'round'; g.strokeStyle = o; g.strokeText(s, 128, y); } g.fillStyle = c; g.fillText(s, 128, y); }, V = (s, y, px, c, o) => { const a = [...s]; a.forEach((ch, j) => T(ch, y + (j - (a.length - 1) / 2) * px * 1.04, px, c, o)); };
      const liq = [['#3a0d08', '#571408'], ['#a9b53c', '#c9cf62'], ['#dfeaf2', '#f6fbff'], 0, ['#8a4410', '#b4641c'], ['#cfe8f6', '#eefaff'], 0, 0, ['#b3a538', '#d2c65a'], ['#f0c63a', '#ffe27a'], 0, 0][i], cap = ['#d9141c', '#2f8a3c', '#1348b0', 0, '#c9781a', '#bfe2f4', 0, '#1a1a1c', '#e0802a', '#e0802a', '#c9a878', 0][i];
      if (pet) { const a = Y(d.s === 'p6' ? .142 : .126), b = Y(d.s === 'p6' ? .058 : .046); R(lg(0, 512, liq[1], liq[0], liq[1]), 0, 512); /* 首のくびれとすじ */ g.fillStyle = '#ffffff38'; for (let k = 0; k < 5; k++) g.fillRect(0, b + 14 + k * 17, 256, 4); R('#0002', Y(H - .024), Y(H - .021)); R(cap, 0, Y(H - .0195)); g.fillStyle = '#0003'; for (let x = 0; x < 256; x += 9) g.fillRect(x, 0, 3, Y(H - .0195)); d.a = a; d.b = b; }
      const a = d.a, b = d.b, m = (a + b) / 2;
      if (i === 0) { R(lg(a, b, '#e8202a', '#b50d18'), a, b); g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.moveTo(-10, m + 46); g.bezierCurveTo(70, m - 4, 150, m + 92, 270, m + 30); g.stroke(); T('RUBY', m - 34, 62, '#fff', '#7a0410'); T('COLA', m + 18, 44, '#ffe9c8', '#7a0410'); }
      if (i === 1 || i === 8) { R(lg(a, b, '#4f9a38', '#1f6a2c'), a, b); g.fillStyle = '#9fd46a'; for (let k = 0; k < 7; k++) { g.save(); g.translate(26 + k * 36, b - 20 - (k % 2) * 14); g.rotate(-.7 + k * .22); g.beginPath(); g.ellipse(0, 0, 25, 9, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = '#f7f6e2'; g.fillRect(84, a + 8, 88, b - a - 46); V(i === 1 ? '朝つゆ' : '緑茶', m - 18, i === 1 ? 50 : 62, '#1c4a22'); if (i === 8) { g.fillStyle = '#d4481e'; g.fillRect(0, a, 256, 20); } }
      if (i === 2) { R(lg(a, b, '#1a56c8', '#0a2f8a'), a, b); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, b - 46); g.lineTo(256, a + 92); g.lineTo(256, a + 118); g.lineTo(0, b - 14); g.fill(); T('BLUE', m - 42, 58, '#fff'); T('RUN', m + 6, 58, '#8fe0ff', '#0a2f8a'); }
      if (i === 3) { R(lg(0, 512, '#6a5210', '#ffe483', '#c8961c', '#ffe99a', '#7a5a10'), 0, 512); g.fillStyle = '#9a1020'; g.fillRect(0, 130, 256, 240); g.fillStyle = '#ffd93a'; g.beginPath(); g.moveTo(150, 120); g.lineTo(70, 262); g.lineTo(122, 262); g.lineTo(98, 392); g.lineTo(190, 226); g.lineTo(136, 226); g.fill(); T('GOLD', 196, 56, '#fff', '#3a0408'); T('BOLT', 300, 56, '#fff', '#3a0408'); }
      if (i === 4) { R(lg(a, b, '#f3b43c', '#d88016'), a, b); g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(128, m, 76, 0, 7); g.fill(); V('麦茶', m, 64, '#7a3608'); T('こがね', a + 16, 26, '#5a2604'); }
      if (i === 5) { R(lg(a, b, '#e8f8ff', '#62b8e6'), a, b); g.fillStyle = '#2a7ac0'; g.beginPath(); g.moveTo(0, b); g.lineTo(60, b - 66); g.lineTo(104, b - 26); g.lineTo(168, b - 92); g.lineTo(256, b); g.fill(); V('しずく', m - 16, 46, '#11508a', '#fff'); }
      if (i === 6) { R(lg(0, 512, '#dff2b4', '#a8d658', '#6fae2c'), 0, 512); g.fillStyle = '#e9f9b6'; for (const [x, y] of [[92, 330], [128, 330], [164, 330], [110, 362], [146, 362], [128, 394]]) { const q = g.createRadialGradient(x - 7, y - 8, 2, x, y, 21); q.addColorStop(0, '#fbffe0'); q.addColorStop(1, '#7fb834'); g.fillStyle = q; g.beginPath(); g.arc(x, y, 20, 0, 7); g.fill(); } T('マスカット', 168, 46, '#fff', '#3a6a10', 214); T('SODA', 228, 54, '#fff', '#3a6a10'); }
      if (i === 7) { R(lg(0, 512, '#2a2a2e', '#08080a'), 0, 512); R('#1c1c20', 0, Y(H - .019)); g.strokeStyle = '#c9a04a'; g.lineWidth = 5; g.strokeRect(-9, 176, 274, 240); T('BLACK', 246, 56, '#f2e2b8'); T('黒豆珈琲', 322, 40, '#c9a04a'); T('無糖', 378, 28, '#fff'); }
      if (i === 9) { R(lg(a, b, '#fff1a8', '#f7c12c'), a, b); g.fillStyle = '#fff7c8'; g.beginPath(); g.arc(128, b - 46, 46, 0, 7); g.fill(); g.strokeStyle = '#eab01e'; g.lineWidth = 6; g.stroke(); for (let k = 0; k < 8; k++) { g.beginPath(); g.moveTo(128, b - 46); g.lineTo(128 + Math.cos(k * .785) * 40, b - 46 + Math.sin(k * .785) * 40); g.stroke(); } T('はちみつ', a + 32, 40, '#a4520a', '#fff'); T('レモン', a + 74, 44, '#a4520a', '#fff'); g.fillStyle = '#d4481e'; g.fillRect(0, a - 2, 256, 12); }
      if (i === 10) { R(lg(0, 512, '#e9d3ae', '#b98c58', '#5a3418'), 0, 512); R('#e7d2b0', 0, Y(H - .019)); g.fillStyle = '#fffaf0'; g.beginPath(); g.ellipse(128, 300, 86, 92, 0, 0, 7); g.fill(); T('CAFE', 268, 50, '#5a3418'); T('LATTE', 320, 46, '#a8642a'); T('まろやかミルク', 424, 30, '#fff3dc'); }
      if (i === 11) { R(lg(0, 512, '#8a1e14', '#c23a20', '#5a0e0a'), 0, 512); g.fillStyle = '#f0cf7a'; g.fillRect(0, 108, 256, 9); g.fillRect(0, 392, 256, 9); g.fillStyle = '#2c0a06'; g.beginPath(); g.ellipse(128, 250, 92, 116, 0, 0, 7); g.fill(); V('微糖', 250, 84, '#ffdf9a'); }
      if (!pet && d.s !== 'bc') { R(lg(0, 24, '#f4f4f4', '#8b8d92'), 0, 22); R(lg(488, 512, '#8b8d92', '#e4e4e6'), 492, 512); }
      /* 丸みの陰と、蛍光灯の縦の映り込み */
      const sh = g.createLinearGradient(0, 0, 256, 0); [[0, '#000000a0'], [.16, '#00000030'], [.3, '#ffffff00'], [.72, '#ffffff00'], [.86, '#00000030'], [1, '#000000a0']].forEach(q => sh.addColorStop(...q)); g.fillStyle = sh; g.fillRect(0, 0, 256, 512); g.fillStyle = '#ffffff4a'; g.fillRect(42, 0, 11, 512); g.fillStyle = '#ffffff26'; g.fillRect(206, 0, 7, 512); g.restore();
    });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = WORLD.aniso; return t;
  },
  /* 見本のうしろの絵（上2段は氷、下の段はあたたかい光） */
  ice() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024; const g = cv.getContext('2d'), r = seeded(77); let q = g.createLinearGradient(0, 0, 0, 660); q.addColorStop(0, '#9fd4f6'); q.addColorStop(1, '#4f9fdc'); g.fillStyle = q; g.fillRect(0, 0, 1024, 680);
    for (let i = 0; i < 520; i++) { const x = r() * 1024, y = r() * 690, s = 18 + r() * 42, n = 5 + Math.floor(r() * 3), a = r() * 7; g.beginPath(); for (let k = 0; k < n; k++) g.lineTo(x + Math.cos(a + k / n * 6.28) * s * (.7 + r() * .4), y + Math.sin(a + k / n * 6.28) * s * (.7 + r() * .4)); g.closePath(); const l = r(); g.fillStyle = l < .4 ? `rgba(235,250,255,${.12 + r() * .3})` : l < .75 ? `rgba(70,150,220,${.12 + r() * .25})` : `rgba(20,90,180,${.10 + r() * .2})`; g.fill(); g.strokeStyle = `rgba(255,255,255,${.15 + r() * .4})`; g.lineWidth = 1.5; g.stroke(); }
    q = g.createLinearGradient(0, 680, 0, 1024); q.addColorStop(0, '#ffdf9a'); q.addColorStop(.5, '#ffb04e'); q.addColorStop(1, '#e8702a'); g.fillStyle = q; g.fillRect(0, 680, 1024, 344); g.lineWidth = 16; for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(255,246,214,${.12 + r() * .2})`; g.beginPath(); const x = 60 + i * 115; g.moveTo(x, 1024); g.bezierCurveTo(x + 60, 930, x - 60, 820, x + 20, 690); g.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  },
  /* 商品の下の帯（つめた〜い・値段・売切）と、下の操作パネル */
  strip(i) {
    const b = this.box[i], g = b.cv.getContext('2d'), FD = '"Dela Gothic One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let r = 0; r < 3; r++) { const y = r * 128; g.fillStyle = '#15161a'; g.fillRect(0, y, 1296, 128); g.fillStyle = r === 2 ? '#cf2016' : '#1456c4'; g.fillRect(0, y, 1296, 42); for (let c = 0; c < 9; c++) { const x = 72 + c * 144, d = DRINK[VROW[i][r][c]], s = this.sold(i, r, c); g.fillStyle = '#fff'; g.font = `24px ${FD}`; g.fillText(r === 2 ? 'あったか〜い' : 'つめた〜い', x, y + 22, 132); g.fillStyle = s ? '#2a0806' : '#f4f2ea'; g.fillRect(x - 58, y + 47, 116, 30); g.fillStyle = s ? '#ff4a34' : '#c01a12'; g.font = s ? `25px ${FD}` : '700 27px Oswald, sans-serif'; g.fillText(s ? '売切' : `¥${d.y}`, x, y + 63); g.fillStyle = '#ffffff22'; g.fillRect(x + 71, y + 44, 2, 84); } }
    b.tex.needsUpdate = true;
  },
  sold(i, r, c) { const q = seeded(S.seed + S.day * 1319 + i * 997 + (r * 9 + c) * 7717); q(); return q() < .05 + .12 * clamp((S.min - OPEN) / 765, 0, 1); },
  build() {
    /* 前の機械（絵をはっただけの箱）を片づける */
    const old = new Set(['red_gloss', 'white_gloss', 'black_gloss', 'black_matte', 'chrome', 'art_em']); WORLD.statics.children.forEach(o => { if (!old.has(o.userData.mat)) return; const P = o.geometry.attributes.position; let n = 0; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); if (y < 1.9 && (x > 6.49 && x < 7.51 && z > -7.2 && z < -6.43 || x > -7.6 && x < -6.83 && z > 4.74 && z < 6.86)) { P.setXYZ(i, 0, -3, 0); n++; } } if (n) P.needsUpdate = true; });
    const tmp = new THREE.Matrix4(), mm = this.mm = this.box.map(b => new THREE.Matrix4().compose(new THREE.Vector3(b.x, 0, b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.ry, 0)), new THREE.Vector3(1, 1, 1))), inst = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; WORLD.scene.add(o); return o; };
    /* 箱を集めて1つの形にする。[x0,x1,y0,y1,z0,z1,色,ざらつき,金属,光] */
    const solid = (L) => { const P = [], N = [], C = [], A = [], I = []; for (const [x0, x1, y0, y1, z0, z1, c, ro, me, em] of L) { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), k = hx(c), b = P.length / 3; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < 24; i++) { C.push(k.r, k.g, k.b); A.push(ro, me, em || 0); } for (const v of g.index.array) I.push(v + b); } const G = new THREE.BufferGeometry(); for (const [n, a] of [['position', P], ['normal', N], ['color', C], ['aM', A]]) G.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); G.setIndex(I); return G; };
    const sm = WORLD.solidMat(1.3), D = '#101114', W = '#f3f6f8', S1 = '#b9bdc4';
    this.box.forEach((b, i) => { const c = b.c, c2 = '#' + new THREE.Color(c).multiplyScalar(.55).getHexString(), o = new THREE.Mesh(solid([
      /* 本体：見本の窓だけ、13cmほど奥へくぼませる */
      [-.5, -.452, .06, 1.86, -.68, 0, c, .35, .1], [.452, .5, .06, 1.86, -.68, 0, c, .35, .1], [-.452, .452, 1.718, 1.86, -.68, 0, c, .35, .1], [-.452, .452, .06, .762, -.68, -.002, c, .35, .1], [-.452, .452, .762, 1.718, -.68, -.135, D, .8, 0], [-.48, .48, 0, .06, -.66, -.03, D, .9, 0], [-.505, .505, 1.86, 1.875, -.685, .004, c2, .4, .2],
      /* 窓のふち・中の白い壁と照明 */
      [-.456, -.446, .758, 1.722, -.134, .006, S1, .25, .9], [.446, .456, .758, 1.722, -.134, .006, S1, .25, .9], [-.446, .446, 1.712, 1.722, -.134, .006, S1, .25, .9], [-.446, .446, .758, .766, -.134, .006, S1, .25, .9], ...[0, 1, 2].map(r => [-.440, .440, VY(r) + .2215, VY(r) + .2275, -.05, -.02, W, .5, 0, 2.2]), ...[0, 1, 2].map(r => [-.446, .446, VY(r) - .014, VY(r), -.132, -.004, W, .4, 0, .25]),
      /* 操作パネル */
      [-.43, .43, .470, .738, -.002, .008, '#2a2c31', .45, .4], [.13, .40, .630, .710, .008, .013, D, .3, 0], [.315, .395, .500, .600, .008, .020, S1, .25, .9], [.351, .358, .535, .585, .020, .0225, '#050505', .9, 0], [.13, .27, .535, .595, .008, .024, '#3a3d44', .35, .5], [.145, .255, .562, .568, .024, .0255, '#050505', .9, 0], [.145, .255, .5725, .5775, .024, .0255, '#39ff7a', .5, 0, 1.6], [.12, .16, .485, .515, .008, .030, S1, .2, 1], [.20, .285, .480, .520, .008, .014, '#050505', .9, 0],
      /* 取り出し口 */
      [-.37, .37, .130, .420, -.002, .010, '#25272c', .5, .4], [-.33, .33, .160, .385, .010, .0125, '#060607', .95, 0], [-.325, .325, .300, .383, .0125, .018, '#4a4d55', .22, .5], [-.09, .09, .304, .314, .018, .026, S1, .2, 1]]), sm); o.applyMatrix4(mm[i]); o.matrixAutoUpdate = false; o.updateMatrix(); WORLD.scene.add(o); });
    const im = new THREE.MeshBasicMaterial({ map: this.ice(), color: new THREE.Color(.86, .86, .86) }), back = inst(new THREE.PlaneGeometry(.892, .946).translate(0, 1.239, -.1335), im, 3); mm.forEach((m, i) => back.setMatrixAt(i, m));
    /* 上の看板・広告 */
    { const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 400; const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; let q = g.createLinearGradient(0, 0, 1024, 0); q.addColorStop(0, '#0f3fa8'); q.addColorStop(.5, '#2a8ae0'); q.addColorStop(1, '#0f3fa8'); g.fillStyle = q; g.fillRect(0, 0, 1024, 140); g.fillStyle = '#fff'; g.font = '84px "Dela Gothic One", sans-serif'; g.fillText('DRINK SPOT', 512, 76); g.fillStyle = '#f5efe2'; g.fillRect(0, 140, 1024, 260); g.fillStyle = '#c9341c'; g.fillRect(0, 140, 1024, 16); g.font = '64px "Dela Gothic One", sans-serif'; g.fillText('のどが渇く前に', 512, 232); g.fillStyle = '#3a2a22'; g.font = 'bold 42px sans-serif'; g.fillText('ひと休み、ひと口。', 512, 320); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(.9, .9, .9) }), pl = (w, h, x, y, z, v0, v1) => { const G = new THREE.PlaneGeometry(w, h).translate(x, y, z), u = G.attributes.uv; for (let i = 0; i < 4; i++) u.setY(i, lerp(v0, v1, u.getY(i))); return G; }; for (const G of [pl(.88, .118, 0, 1.789, .003, .65, 1), pl(.50, .22, -.155, .604, .0105, 0, .65)]) { const o = inst(G, m, 3); mm.forEach((a, i) => o.setMatrixAt(i, a)); } }
    /* 値段の帯 */
    this.box.forEach((b, i) => { b.cv = document.createElement('canvas'); b.cv.width = 1296; b.cv.height = 384; b.tex = new THREE.CanvasTexture(b.cv); b.tex.colorSpace = THREE.SRGBColorSpace; b.tex.anisotropy = WORLD.aniso; const m = new THREE.MeshBasicMaterial({ map: b.tex, color: new THREE.Color(.95, .95, .95) }); for (let r = 0; r < 3; r++) { const G = new THREE.PlaneGeometry(.864, .085).translate(0, VY(r) - .0425, -.002), u = G.attributes.uv; for (let k = 0; k < 4; k++) u.setY(k, (2 - r + u.getY(k)) / 3); const o = new THREE.Mesh(G, m); o.applyMatrix4(mm[i]); WORLD.scene.add(o); } });
    /* ボタン（台座と、光るふた） */
    const bg = new THREE.BoxGeometry(.066, .027, .012), rg = new THREE.BoxGeometry(.074, .033, .006); this.btn = inst(bg, new THREE.MeshBasicMaterial(), 81); const ring = inst(rg, new THREE.MeshStandardMaterial({ color: 0xb9bdc4, metalness: .9, roughness: .25 }), 81);
    mm.forEach((m, i) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) { const k = i * 27 + r * 9 + c; this.btn.setMatrixAt(k, tmp.makeTranslation(VX(c), VY(r) - .0685, .005).premultiply(m)); ring.setMatrixAt(k, tmp.makeTranslation(VX(c), VY(r) - .0685, .0012).premultiply(m)); } });
    /* 見本：形ごとにまとめて描く。最後の1本は、買った時に出てくる飲み物 */
    const map = this.atlas(), cm = new THREE.MeshStandardMaterial({ map, roughness: .22, metalness: 0, envMapIntensity: .55, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .5 }); cm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aU;').replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = (uv + aU) * vec2(1. / 6., .5); vEmissiveMapUv = vMapUv;'); }; cm.customProgramCacheKey = () => 'drink';
    const uo = (d) => [d % 6, d < 6 ? 1 : 0];
    for (const k in VSHAPE) { const V = VSHAPE[k], H = V.at(-1)[1], R = Math.max(...V.map(v => v[0])), G = new THREE.LatheGeometry(V.map(v => new THREE.Vector2(v[0], v[1])), 20, -Math.PI * .5, Math.PI * 2), P = G.attributes.position, u = G.attributes.uv; for (let i = 0; i < P.count; i++) u.setXY(i, clamp(P.getX(i) / R * .5 + .5, .02, .98), clamp(P.getY(i) / H, .004, .996)); const L = []; this.box.forEach((b, i) => VROW[i].forEach((a, r) => a.forEach((d, c) => { if (DRINK[d].s === k) L.push([i, r, c, d]); }))); const o = inst(G, cm, L.length + 1), a = new Float32Array((L.length + 1) * 2); L.forEach(([i, r, c, d], n) => { o.setMatrixAt(n, tmp.makeTranslation(VX(c), VY(r) + .0005, -.058).premultiply(mm[i])); a.set(uo(d), n * 2); }); o.setMatrixAt(L.length, tmp.makeScale(0, 0, 0)); G.setAttribute('aU', new THREE.InstancedBufferAttribute(a, 2)); this.cans[k] = o; }
    /* 窓のガラス */
    const gl = inst(new THREE.PlaneGeometry(.886, .222).translate(0, .1105, -.008), new THREE.MeshStandardMaterial({ color: 0x000000, roughness: .04, metalness: 0, transparent: true, opacity: .07, envMapIntensity: 1.3, depthWrite: false }), 9); gl.renderOrder = 5; mm.forEach((m, i) => [0, 1, 2].forEach(r => gl.setMatrixAt(i * 3 + r, tmp.makeTranslation(0, VY(r), 0).premultiply(m)))); this.refresh();
  },
  /* 売切の表示と、ボタンの色をそろえる */
  refresh() {
    let g = ''; for (let i = 0; i < 3; i++) for (let k = 0; k < 27; k++) g += this.sold(i, Math.floor(k / 9), k % 9) ? 1 : 0; if (g === this.sig) return; this.sig = g; const c = new THREE.Color(); [...g].forEach((v, k) => this.btn.setColorAt(k, v === '1' ? c.setRGB(1.1, .05, .03) : k % 27 > 17 ? c.setRGB(1.15, .42, .10) : c.setRGB(.16, .55, 1.15))); this.btn.instanceColor.needsUpdate = true; for (let i = 0; i < 3; i++) this.strip(i);
  },
  near() { let b = -1, bd = 9; this.box.forEach((v, i) => { const fx = Math.sin(v.ry), fz = Math.cos(v.ry), d = Math.hypot(v.x + fx * .9 - PLAYER.x, v.z + fz * .9 - PLAYER.z); if (d < bd) { bd = d; b = i; } }); return [b, bd]; },
  /* 機械の前に立つ（見本が画面にちょうど入る所までカメラを寄せる） */
  open(i) { if (this.on) return; this.on = true; document.body.dataset.vend = 1; this.at = i === undefined ? this.near()[0] : i; this.k = 0; const C = WORLD.cam; this.a = C.position.clone(); this.qa = C.quaternion.clone(); PLAYER.vx = PLAYER.vz = 0; PLAYER.joy = PLAYER.look = null; PLAYER.keys = {}; PLAYER.jx = PLAYER.jy = 0; stick(null); this.refresh(); this.say('ほしい飲み物の下のボタンを押してね'); },
  close() { if (!this.on) return; this.on = false; delete document.body.dataset.vend; this.hide(); $('prompt').classList.remove('mini'); FOCUS.key = '-'; FOCUS.set(null); FOCUS.t = .2; },
  hide() { if (this.drop) { const o = this.cans[this.drop.s]; o.setMatrixAt(o.count - 1, WORLD._m.makeScale(0, 0, 0)); o.instanceMatrix.needsUpdate = true; this.drop = null; } },
  say(t) { const e = $('prompt'); e.classList.add('on', 'mini'); $('pT').textContent = t; $('pD').textContent = ''; $('pA').textContent = 'もどる'; $('pA').style.display = ''; $('pA').classList.remove('dis'); $('pB').style.display = 'none'; },
  /* 低い横画面では、機械を画面の高さいっぱいに右へ寄せ、案内は左下に出す。返り値: 距離・高さ・横のずれ */
  view() {
    const H = innerHeight, W = innerWidth, C = WORLD.cam, low = H <= 520 && W > H; let top, bot, pm, dx = 0;
    if (low) { top = 5; bot = H - 5; pm = (bot - top) / .99; dx = Math.min(W * .62, W - 66 - pm * .5) - W / 2; }
    else { top = $('hud').getBoundingClientRect().bottom + 6; bot = H - $('prompt').getBoundingClientRect().height - 26; pm = Math.min((W - 16) / .94, (bot - top) / .97); }
    return [H / 2 / (pm * Math.tan(C.fov * Math.PI / 360)), 1.243 + ((top + bot) / 2 - H / 2) / pm, -dx / pm];
  },
  update(dt) {
    const b = this.box[this.at], C = WORLD.cam, [d, y, sx] = this.view(); this.k = Math.min(1, this.k + dt / .45); const e = smooth(this.k), p = this._p || (this._p = new THREE.Vector3()), q = this._q || (this._q = new THREE.Quaternion()); p.set(b.x + Math.sin(b.ry) * d + Math.cos(b.ry) * sx, y, b.z + Math.cos(b.ry) * d - Math.sin(b.ry) * sx); q.setFromEuler(WORLD._e.set(0, b.ry, 0)); C.position.lerpVectors(this.a, p, e); C.quaternion.slerpQuaternions(this.qa, q, e); if ((this.t -= dt) < 0) { this.t = 1; this.refresh(); }
    /* 買った飲み物：取り出し口から手元へ上がって、かたむけて飲む */
    const D = this.drop; if (!D) return; D.t += dt; if (D.t > 1.9) { this.hide(); return; } const o = this.cans[D.s], H = VSHAPE[D.s].at(-1)[1], up = smooth(D.t / .7), tip = smooth((D.t - .85) / .35), out = smooth((D.t - 1.55) / .35), z = lerp(.05, d * .52, up), m = WORLD._m.compose(WORLD._v.set(0, lerp(.2, y - H * .5, up) + tip * .02 + out * .5, z), WORLD._q.setFromEuler(WORLD._e.set(tip * 1.0, 0, 0)), WORLD._s.setScalar(1.15)); o.setMatrixAt(o.count - 1, m.premultiply(this.mm[this.at])); o.instanceMatrix.needsUpdate = true;
  },
  /* 画面のタップ → 何段目の何番目か */
  tap(px, py) {
    if (this.k < .9) return; const C = WORLD.cam, b = this.box[this.at], r = new THREE.Raycaster(); C.updateMatrixWorld(); r.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), C); const inv = this.mm[this.at].clone().invert(), o = r.ray.origin.clone().applyMatrix4(inv), v = r.ray.direction.clone().transformDirection(inv), t = -o.z / v.z, x = o.x + v.x * t, y = o.y + v.y * t, c = Math.floor((x + .432) / .096); if (c < 0 || c > 8) return; for (let w = 0; w < 3; w++) { const h = y - VY(w); if (h > -.10 && h < -.012) { this.buy(w, c); return; } if (h >= -.012 && h < .21) { const q = DRINK[VROW[this.at][w][c]]; this.say(`${q.n}　${q.y}円　体力+${q.hp}`); SND.beep('tick'); return; } }
  },
  buy(r, c) {
    if (this.drop) return; const d = VROW[this.at][r][c], q = DRINK[d], k = this.at * 27 + r * 9 + c; if (this.sold(this.at, r, c)) { this.say(`${q.n}は売り切れ…`); SND.beep('ng'); return; } if (S.cash < q.y) { this.say(`お金が足りない（${q.y}円）`); SND.beep('ng'); return; } if (S.hp > 98) { this.say('いまは、のどが渇いていない'); SND.beep('ng'); return; }
    S.cash -= q.y; const up = Math.min(100 - S.hp, q.hp); S.hp += up; LIFE.warn = Math.min(LIFE.warn, LIFE.lv()); store(); UI.hud(); SND.beep('ok'); setTimeout(() => SND.beep('drop'), 260); if (navigator.vibrate) navigator.vibrate(12);
    const o = this.cans[q.s], n = o.count - 1, a = o.geometry.attributes.aU; a.setXY(n, d % 6, d < 6 ? 1 : 0); a.needsUpdate = true; this.drop = { s: q.s, t: 0 }; this.say(`${q.n}を飲んだ！ 体力+${Math.round(up)}`);
  }
};

/* ============================================================
 * 06b2. ペカった台の方を見る人（近くの一部の人だけ。慣れていない人ほど見る）
 * ============================================================ */
const GAZE = {
  L: [], R: 4.2,
  /* v: 見た目の番号。同じ人はいつも同じ性格（3割が、すぐ見てしまう人） */
  curious: (v) => { const q = seeded(v * 17 + 3)(); return q < .3 ? .85 : q < .55 ? .35 : .05; },
  /* 台 m がペカった */
  peka(m) {
    if (!WORLD.ready || MODE !== 'hall' && MODE !== 'seat' || S.min >= CLOSE) return; const P = WORLD.people, l = WORLD.aisle(m), x = m.x + m.d * .1, z = m.z;
    for (const q of HALL.ms) { if (q === m || !q.occ || !q.st || WORLD.aisle(q) !== l) continue; const d = Math.hypot(q.cx - x, q.z - z); if (d > this.R || rnd() > this.curious(q.occ.v) * (d < 2.4 ? 1 : .65) * (q.bonus ? .4 : 1)) continue; this.add({ m: q, o: q.occ, x, z }, d); }
    for (const w of P.walk) { if (w.st === 'off' || w.st === 'line' || w.tr || WORLD.zone(w.x) !== l || Math.abs(w.z) > 5.2) continue; const d = Math.hypot(w.x - x, w.z - z); if (d > this.R + .8 || !w.br || rnd() > .25 + this.curious(w.v) * .7) continue; this.add({ w, x, z }, d); }
  },
  add(e, d) { if (this.L.some(q => e.m ? q.m === e.m : q.w === e.w)) return; e.t = -.25 - rnd() * .8 - d * .06; e.d = 1.5 + rnd() * 1.3; e.y = 0; this.L.push(e); },
  update(dt) {
    for (let i = this.L.length - 1; i >= 0; i--) {
      const e = this.L[i], w = e.w, m = e.m; e.t += dt; const a = w ? WORLD.people.inst[w.k].geometry.attributes.iY : m.st && m.st[0].iY, k = w ? 0 : m.st ? m.st[1] : 0; if (!a || (w ? w.st === 'off' || w.tr : m.occ !== e.o) || e.t > e.d + .6) { if (a && (w || m.occ === e.o || !m.occ)) { a.setX(k, 0); a.needsUpdate = true; } this.L.splice(i, 1); continue; }
      const px = w ? w.x : m.cx, pz = w ? w.z : m.z, ry = w ? w.a : -Math.PI / 2 * m.d + m.ca * .3; let r = Math.atan2(e.x - px, e.z - pz) - ry; r = Math.atan2(Math.sin(r), Math.cos(r)); if (Math.abs(r) > 2.3) { if (e.t < 0) { this.L.splice(i, 1); continue; } r = e.r || 0; } e.r = r;
      const g = smooth(clamp(e.t / .38, 0, 1)) * (1 - smooth(clamp((e.t - e.d) / .55, 0, 1))); a.setX(k, clamp(r, -1.32, 1.32) * g); a.needsUpdate = true;
    }
  }
};

/* ============================================================
 * 06c. 体力（0になるとゲームオーバー）と、朝の抽選・開店の行列
 * ============================================================ */
const LIFE = {
  warn: 0, dead: false, RATE: 100 / 480,      // 何もしなくても8時間で空になる
  /* お知らせの段階。0: 余裕 1: 30以下 2: 20以下（ゲージが赤くなる所） */
  lv: () => S.hp <= 20 ? 2 : S.hp <= 30 ? 1 : 0,
  drain(min, k) { S.hp = clamp(S.hp - min * this.RATE * (k || 1), 0, 100); const w = this.lv(); if (w > this.warn) { UI.toast(w > 1 ? '体力がもう限界！ すぐに飲み物を！' : 'のどが渇いてきた…。自販機で何か飲もう'); SND.beep('ng'); } this.warn = w; },
  /* 表示：残りで色が変わる */
  show() { const p = Math.ceil(S.hp), c = p <= 20 ? 'l2' : p < 50 ? 'l1' : ''; document.querySelectorAll('.hp').forEach(e => { const k = p + c; if (e.dataset.k === k) return; e.dataset.k = k; e.className = 'hp ' + c; e.querySelector('i').style.width = p + '%'; e.querySelector('b').textContent = p; }); },
  check() {
    if (this.dead || S.hp > 0 || UI.open || UI.out || SEAT.busy || JOB.on || !['hall', 'seat', 'home'].includes(MODE)) return; this.dead = true; VEND.close(); if (SEAT.m) SEAT.leave(true); const a = assets(), hall = a - S.dayStart - S.worked + S.log.reduce((q, l) => q + l.play, 0), best = Math.max(S.best, a), rows = [['生き残った日数', `${S.day}日`], ['最後の資産（貯玉こみ）', fmt(a) + '円'], ['最高資産', fmt(best) + '円'], ['ホールの収支（通算）', sgn(hall) + '円'], ['バイト代（通算）', fmt(S.worktotal) + '円'], ['まわした回数', fmt(S.playtotal) + '回転']];
    /* 結果を見ている間に閉じても、次は最初から。設定だけ引きつぐ */
    const f = Object.assign(freshSave(), { set: S.set, jug: S.jug, ryu: S.ryu, seen: S.seen, guide: S.guide, guideR: S.guideR }); saveLock = true; try { localStorage.setItem(SAVE_KEY, JSON.stringify(f)); } catch (e) { /* 無視 */ } SND.beep('over'); const again = () => location.reload(); setTimeout(() => UI.modal('ゲームオーバー', `<p class="ctr">体力が尽きて、倒れてしまった…</p><div class="big over">${S.day}<small>日目で力尽きた</small></div><dl class="kv">${rows.map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('')}</dl><p class="sub ctr">飲み物は、店内の自動販売機で買えます。</p>`, [['最初からやり直す', () => { again(); return false; }]], again), 60);
  }
};
const MORN = {
  on: false, k: 0, n: 0, i: 0, t: 0, called: false, L: [], GAP: .62, pq: [],
  /* 抽選の人数と番号。同じ日は引き直せない */
  ticket() { if (!S.tick || S.tick.day !== S.day) { const n = 21 + Math.floor(rnd() * 7) + [0, 8, 17][dayInfo(S.day).crowd]; S.tick = { day: S.day, n: n + 1, k: 1 + Math.floor(rnd() * (n + 1)) }; store(); } return S.tick; },
  /* 列の道。店の入口のすぐ左から左へのび、のぼりの前後で3回おり返す（s: 先頭からの長さ）。返り値は [x, z, 前の向き] */
  path(s) {
    const A = 6.82, r1 = .30, B = 6.47, r2 = .50, a1 = Math.PI * r1, a2 = Math.PI * r2, xl = .35 - A; if (s < A) return [.35 - s, 8.45, Math.PI / 2]; s -= A;
    if (s < a1) { const t = s / r1; return [xl - Math.sin(t) * r1, 8.75 - Math.cos(t) * r1, Math.PI / 2 + t]; } s -= a1; if (s < B) return [xl + s, 9.05, -Math.PI / 2]; s -= B;
    if (s < a2) { const t = s / r2; return [xl + B + Math.sin(t) * r2, 9.55 - Math.cos(t) * r2, -Math.PI / 2 - t]; } s -= a2; if (s < B) return [xl + B - s, 10.05, Math.PI / 2]; s -= B;
    if (s < a1) { const t = s / r1; return [xl - Math.sin(t) * r1, 10.35 - Math.cos(t) * r1, Math.PI / 2 + t]; } return [xl + s - a1, 10.65, -Math.PI / 2];
  },
  /* 自分も、番号の所に並ぶ。歩く体は16人ぶんなので、うしろの人は列だけの体で立ち、前が空いたら歩く体に替わる */
  begin() {
    const T = S.tick, P = WORLD.people; Object.assign(this, { on: true, k: T.k, n: T.n, t: 1.2, i: 0, called: false, L: [], pq: [] });
    /* 開店まで待つ間ものどは渇くが、待っているだけで倒れることはない */ if (S.min < OPEN - 3) { const h = S.hp; LIFE.drain(OPEN - 3 - S.min); S.hp = Math.max(S.hp, Math.min(h, 5)); S.min = OPEN - 3; } HALL.acc = 0;
    P.shut = false; P.inst[P.walk[0].k].count = 1; P.walk.forEach(w => { if (w.br) WORLD.offWalk(w); }); const W = shuffle(P.walk.filter(w => w.br), rnd), Q = shuffle(['q_m1', 'q_f1', 'q_st2', 'q_m1', 'q_f1', 'q_st2', 'q_m1', 'q_f1', 'q_st2', 'q_m1', 'q_f1', 'q_st2'], rnd);
    for (let i = 0, j = 0; i < T.n; i++) { const e = { s: 0, me: i === T.k - 1, w: null, g: 0, dl: 0, z: (rnd() - .5) * .07 }; if (!e.me) { e.v = Math.floor(rnd() * 1e6); if (j < W.length) this.body(e, W[j]); else e.q = Q[j % Q.length]; if (e.q) { e.look = dress(e.v); e.sc = .97 + (e.v % 7) * .01; } j++; } this.L.push(e); }
    this.L.forEach((e, i) => { e.s = this.at(i); this.put(e); }); const f = this.L.find(e => e.w); if (dayInfo(S.day).k === 'star' && f) WORLD.wear(f.w, STARV); /* 来店の演者は、列の先頭 */
    this.P = {}; for (const k of ['q_m1', 'q_f1', 'q_st2']) { this.P[k] = { k, ph: rnd(), g: 0 }; WORLD.poseWalk(this.P[k]); }
    const me = this.L[T.k - 1], p = this.path(me.s); Object.assign(PLAYER, { x: p[0], z: p[1], yaw: p[2] - Math.PI, pitch: -.02, vx: 0, vz: 0 }); this.ha = p[2];
  },
  /* 自分の前だけ、少し間をあける（前の人で目の前がふさがらないように） */
  at(i) { const m = this.L.findIndex(e => e.me); return i * this.GAP + (m > 0 && i >= m ? .28 : 0); },
  body(e, w) { e.q = null; e.w = w; const p = this.path(e.s); w.x = p[0]; w.z = p[1]; w.a = p[2]; WORLD.wear(w, e.v); w.sp += .25; w.st = 'line'; w.ln = 2; w.fd = 0; w.ph = rnd(); },
  put(e) { const p = this.path(e.s); e.x = p[0]; e.y = p[1] + (e.me ? 0 : e.z); e.a = p[2]; if (e.w) { e.w.x = e.x; e.w.z = e.y; e.w.a = e.a; } },
  /* 自分が列の中にいるか、列から店の中へ歩いている途中（自由には歩けない） */
  hold() { return this.on && (!this.called || this.pq.length > 0); },
  /* まだ入れない（開店前か、自分の番の前） */
  lock() { return this.on && !this.called; },
  stop() { if (!this.on) return; this.on = false; this.L = []; this.pq = []; WORLD.people.walk.forEach(w => { if (w.st === 'line') WORLD.offWalk(w); }); this.draw(); },
  /* 列が進まない場面（龍哮を打っている間など）でも、30分たてばみんな入ったことにする */
  late() { if (this.on && this.called && !this.pq.length && S.min > OPEN + 30) { this.stop(); HALL.fill(); WORLD.people.dirty = true; } },
  step(dt) {
    const L = this.L; if (!L.length) { if (this.pq.length) return; this.on = false; WORLD.ft = 6; return; }
    /* 前から順に、少しずつ遅れて進む */
    for (let i = 0; i < L.length; i++) {
      const e = L[i], ts = this.at(i), d = e.s - ts; if (d > .02) { if ((e.dl += dt) > (e.q ? .5 : Math.min(i, 12) * .04)) { const v = clamp(Math.min(d, dt * 1.05 * clamp(d / .2, .35, 1)), 0, i ? Math.max(0, e.s - L[i - 1].s - this.GAP * .86) : 9); e.s -= v; e.g = Math.min(1, e.g + dt * 7); if (e.w) e.w.ph += v / 1.32; this.put(e); } } else { e.dl = 0; e.g = Math.max(0, e.g - dt * 6); } if (e.w) { e.w.g = e.g; e.w.stop = .2; e.w.q = []; }
    }
    /* 歩く体が空いたら、列の前の方の人から替わる */
    const o = WORLD.people.walk.filter(w => w.br && w.st === 'off'); for (const w of o) { const e = L.find((q, i) => q.q && (i === 0 || w.k.startsWith('w' + q.q.slice(1)))); if (e) { const g = e.g; this.body(e, w); w.g = g; } }
    if (S.min < OPEN || (this.t -= dt) > 0) return; const e = L[0]; if (e.s > .12) return;
    if (e.me) { this.i++; this.called = true; L.shift(); this.pq = [[1.5, 8.5], [2.55, 8.25], [2.7, 7.4], [2.7, 6.3]]; this.t = 1.9; UI.toast(`${this.k}番の方、どうぞ！`); SND.beep('ok'); return; }
    if (!e.w) return; this.i++; L.shift(); this.t = .95 + rnd() * .35; this.enter(e.w);
  },
  /* 自分の動き。見回すのは自由で、曲がり角では体の向きに合わせて視線も回る */
  me(dt) {
    const P = PLAYER; let v = 0, a = this.ha; if (!this.called) { const e = this.L.find(q => q.me); if (!e) return; const d = Math.hypot(e.x - P.x, e.y - P.z); v = d / Math.max(dt, .001); P.x = e.x; P.z = e.y; a = e.a; } else { const q = this.pq[0], dx = q[0] - P.x, dz = q[1] - P.z, d = Math.hypot(dx, dz), m = Math.min(d, dt * 1.25); v = 1.25; if (d > .001) { P.x += dx / d * m; P.z += dz / d * m; a = Math.atan2(dx, dz); } if (d < .06) { this.pq.shift(); if (!this.pq.length) UI.toast('入店！ ここからは自由に歩けます'); } }
    let r = a - this.ha; r = Math.atan2(Math.sin(r), Math.cos(r)); r *= 1 - Math.exp(-dt * 5); this.ha += r; P.yaw += r; P.vx = P.vz = 0; return Math.min(v, 1.3);
  },
  /* 列だけの体を描く */
  draw() {
    const I = WORLD.people.inst, n = { q_m1: 0, q_f1: 0, q_st2: 0 }, W = WORLD.people.walk.length; let c = 0; for (const e of this.L) { if (!e.q || n[e.q] >= 14) continue; const i = n[e.q]++; WORLD.setPerson(e.q, i, e.x, 0, e.y, e.a, e.look, e.sc); const p = this.P[e.q]; p.g2 = Math.max(p.g2 || 0, e.g); WORLD.shW.setMatrixAt(W + c++, WORLD._m.compose(WORLD._v.set(e.x, .005, e.y), WORLD._q.setFromEuler(WORLD._e.set(0, e.a, 0)), WORLD._s.set(.8, 1, 1.05))); }
    for (const k in n) { I[k].count = n[k]; const p = this.P && this.P[k]; if (!p) continue; const g = p.g2 || 0; p.g2 = 0; if (n[k] && (g > .01 || p.g > .01)) { p.g = g; p.ph += g * .016; WORLD.poseWalk(p); } } WORLD.shW.count = W + c;
  },
  /* 1人入店。台を決めている人はまっすぐ座りに行き、残りは見て回る */
  enter(w) {
    w.st = 'browse'; w.nl = 0; w.stop = 0; w.bt = 0; w.bd = 99; const br = WORLD.people.walk.filter(q => q !== w && q.st === 'browse' && !q.sit).length; if (w.v !== STARV && br < 5 && rnd() < .22) { w.st = 'in'; w.q = [[2.75, 8.5], [2.75, 6.6], [2.3 + rnd(), 4.4]]; return; }
    const f = HALL.ms.filter(m => WORLD.free(m) && !WORLD.resv(m) && WORLD.busy(WORLD.aisle(m), w) < 4), ev = dayInfo(S.day), sf = w.v === STARV ? f.filter(q => q.type === ev.type) : [], m = f.length ? HALL.choose(sf.length ? sf : f, ev) : null; if (!m) { w.st = 'in'; w.q = [[2.75, 8.5], [2.75, 6.6], [2.3 + rnd(), 4.4]]; return; } const [l, x, z] = WORLD.spot(m); w.sit = w.m = m; w.q = WORLD.road(w, l, x, z, false); w.ln = l;
  }
};

/* 服の色 */
const lin = (h) => { const c = hx(h); return [c.r, c.g, c.b]; };
const TOPS = ['#2c3f66', '#34343a', '#8d9198', '#e2dfd8', '#74282c', '#33593f', '#b99868', '#5278a8', '#1d1d20', '#9a5834', '#d0c2aa', '#75608a', '#5f6a76', '#e8e4da', '#3a6f7a', '#c98a9a'], BOTS = ['#1c2433', '#23242a', '#3a4458', '#6a6256', '#101114', '#4a4038', '#2c3648'], HAIRS = ['#0d0b0a', '#15100d', '#2a1a10', '#3a2416', '#0a0a0c', '#6b665f', '#8a857d'];
const dress = (v) => { if (v === STARV) return { t: lin('#ff3f9a'), b: lin('#f4f1ea'), h: lin('#e8c25a'), r: .37 }; const r = seeded(v * 31 + 7); return { t: lin(pick(TOPS, r)), b: lin(pick(BOTS, r)), h: lin(pick(HAIRS, r)), r: r() }; };
/* 台の画面から、座っている人の顔や手に当たる光 */
const FACE = { aime: [.62, .16, .12], gogo: [.62, .18, .38], funky2: [.50, .36, .14], god: [.62, .48, .16], ryu4: [.12, .24, .70], ryu1: [.12, .24, .70] };
const STAFF = { t: lin('#c4552c'), b: lin('#15151a'), h: lin('#120d0a'), r: .42 };

/* ============================================================
 * 07. 音（店内のざわめき・近くの台の音）
 * ============================================================ */
/* 音量の統一：ジャグラーの mp3 151個の聞こえる大きさ（LUFS）を測って、種類ごとにそろえる補正（dB）。
   目標は 曲・ファンファーレ -16 ／ 操作音 -18 ／ 払い出し -17 ／ ペカ -14。音のファイルは変えない */
const JGAIN = {
  ImJ: { '777': -8, BB: -1, BBD9: -1.5, BBFinish: 0, BBFinishD9: -4.5, BBFinishSP: -2.5, BBFinishUnmei: -3, BBFinishX: -6.5, BBFinishX_2nd: -6.5, BBSP: -4, BBUnmei: -5.5, BBX1: -9, BBX2: -8.5, BBX_2nd: -9, BBhit1: -1, BBhit2: -0.5, BBhitD9: -6, BBhitSP: -4, BBhitUnmei: -5, BBhitX: -5.5, BBhitX_2nd: -6.5, GOGOCHANCE_X: -5, RB: 1, Bet: 1.5, Credit: 0.5, GOGOCHANCE: 0.5, Get1: -4, Get1Finish: -4.5, GetCherry2: 4, GetClown10: 0, GetGrape14: 0, GetGrape14SP: -2, GetGrape8: 0, Lever: -1.5, LeverSP: -4, MaxBet2: 0, MaxBet3: -1, Replay: 4.5, Replay1: 4.5, Replay2: 4, Replay3: 3.5, Stop: 0, Stop7: -0.5, Wait: -0.5 },
  GoJ: { BBFinish: 5, BBFinishSP1: 6.5, BBFinishSP2: 6.5, BBFinishSP3: 6.5, BBFinishSP_A: 6, BBFinishSP_B: 7.5, BBSP1: 5, BBSP2: 5.5, BBSP2_Intro: 5.5, BBSP3: 5.5, BBSP3_Intro: 5.5, BBSP_A: 5.5, BBSP_B: 5, BB_A: 5.5, BB_B: 7, BBhit1: 2.5, BBhit2: 3.5, BBhitSP_A: 4.5, BBhitSP_B: 3.5, BBhit_SP1: 3.5, BBhit_SP2: 3.5, BBhit_SP3: 4, RB: 5.5, Credit: 0.5, Bet: 7, Get1: 5, Get1Finish: 6.5, GetCherry2: 4, GetClown10: 4, GetGrape14: 4, GetGrape14SP_A: -2, GetGrape14SP_B: 2.5, GetGrape8: 3, Lever: 3.5, LeverSP_A: -4, LeverSP_B: 9, MaxBet2: 6.5, MaxBet3: 3.5, Replay: 3, Stop: 5, Stop7: 4.5, Wait: 4 },
  FunJ: { BBFinish: -0.5, BBFinishSP: -0.5, BBFinishStar: 6, BBFinishUnmei: -1, BBSP: 0.5, BBStar: 7, BBUnmei: -1.5, BB_A: -0.5, BB_B: -0.5, BBhit1: 0, BBhit2: 0, BBhitSP: 0.5, BBhitStar: 6, BBhitUnmei: -1, RB: 0, Bet: 2, Credit: 0.5, GOGOCHANCE: 0.5, Get1: 2.5, Get1Finish: 0.5, GetCherry2: -0.5, GetGrape14: -4, GetGrape8: -4, Lever: -2, MaxBet2: 0, MaxBet3: -0.5, Replay: 1.5, Stop: 3, Stop7: -2, Wait: -2 },
  GODJ: { BB: -1, BBD9: -1.5, BBFinish: 0, BBFinishD9: -4.5, BBFinishSP: -2.5, BBFinishUnmei: -3, BBSP: -4, BBUnmei: -5.5, BBhit1: -1, BBhit2: -0.5, BBhitD9: -6, BBhitSP: -4, BBhitUnmei: -5, RB: 1, Bet: 1.5, Credit: 0.5, GOGOCHANCE: 0.5, Get1: -4, Get1Finish: -4.5, GetCherry2: 4, GetClown10: 0, GetGrape14: 0, GetGrape14SP: -2, GetGrape8: 0, Lever: -1.5, LeverSP: -4, MaxBet2: 0, MaxBet3: -1, Replay: 4.5, Replay1: 4.5, Replay2: 4, Replay3: 3.5, Stop: 0, Stop7: -0.5, Wait: -0.5 }
};
const jgain = (path) => { const a = /(ImJ|GoJ|FunJ|GODJ)\/(?:.*\/)?([^/]+)\.mp3/.exec(path), g = a && JGAIN[a[1]][a[2]]; return g ? Math.pow(10, g / 20) : 1; };
/* 読みこんだ音そのものに補正をかける */
const level = (b, path) => { const g = jgain(path); if (b && g !== 1) for (let c = 0; c < b.numberOfChannels; c++) { const a = b.getChannelData(c); for (let i = 0; i < a.length; i++) a[i] *= g; } return b; };
const SND = {
  ctx: null, buf: {},
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; try { const c = this.ctx = new AC(); this.comp = c.createDynamicsCompressor(); this.comp.connect(c.destination); this.master = c.createGain(); this.master.connect(this.comp); this.amb = c.createGain(); this.amb.gain.value = 0; this.muf = c.createBiquadFilter(); this.muf.type = 'lowpass'; this.muf.frequency.value = 9000; this.amb.connect(this.muf); this.muf.connect(this.master); this.sfx = c.createGain(); this.sfx.connect(this.master); this.mg = c.createGain(); this.mg.connect(c.destination); /* 目の前の台の音は、店内のざわめきとは別の通り道で大きく出す */ this.nc = c.createDynamicsCompressor(); this.nc.threshold.value = -9; this.nc.knee.value = 8; this.nc.ratio.value = 5; this.nc.attack.value = .004; this.nc.release.value = .18; this.nc.connect(c.destination); this.nb = c.createGain(); this.nb.gain.value = 0; this.nf = c.createBiquadFilter(); this.nf.type = 'lowpass'; this.nf.frequency.value = 20000; this.nb.connect(this.nf); this.nf.connect(this.nc); this.vol(); this.bed(); this.load(); } catch (e) { this.ctx = null; }
  },
  vol() { if (!this.ctx) return; this.master.gain.value = 1; this.sfx.gain.value = S.set.se; this.bgv = S.set.bgm; this.mg.gain.value = S.set.mus ** 1.5 * .8; },
  /* 自作の音（tools/src/snd.py）。数字はくり返しの長さ（秒）。ファイルの前後には0.25秒ののりしろがあるので、途中どうしをつないで切れ目をなくす */
  LEN: { title: 64 * 60 / 108, home: 64 * 60 / 88, job: 96 * 60 / 138 },
  loop(n, out) {
    const c = this.ctx; return ASSETS.get('./assets/snd/' + n + '.mp3?v=1').then(r => r.arrayBuffer()).then(b => new Promise((ok, ng) => { const p = c.decodeAudioData(b, ok, ng); if (p && p.then) p.then(ok, ng); })).then(b => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = .12; s.loopEnd = .12 + this.LEN[n]; s.connect(out); return s; });
  },
  /* ざわめき：ノイズと、遠くの台の電子音・玉の音を混ぜた8秒のくり返し */
  bed() {
    const c = this.ctx, sr = c.sampleRate, L = 8 * sr, b = c.createBuffer(2, L, sr); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch), r = seeded(5 + ch); let p = 0, q = 0, z = 0; for (let i = 0; i < L; i++) { const w = r() * 2 - 1; p += (w - p) * .02; q += (w - q) * .22; z = q - p; d[i] = p * .74 + z * .07; }
      for (let k = 0; k < 520; k++) { const s = Math.floor(r() * L), f = 2600 + r() * 4200, a = .012 + r() * .03; for (let i = 0; i < sr * .018; i++) d[(s + i) % L] += Math.sin(i / sr * f * 6.283) * a * Math.exp(-i / (sr * .004)); }
      const sc = [523, 587, 659, 784, 880, 1047, 1175, 1319]; for (let k = 0; k < 46; k++) { const s = Math.floor(r() * L), n = 3 + Math.floor(r() * 5), a = .006 + r() * .012; for (let j = 0; j < n; j++) { const f = pick(sc, r) * (r() < .3 ? 2 : 1), len = sr * .11; for (let i = 0; i < len; i++) { const t = i / sr; d[(s + Math.floor(j * len) + i) % L] += (Math.sin(t * f * 6.283) + .4 * Math.sin(t * f * 12.566)) * a * Math.exp(-t * 16); } } } }
    const n = c.createBufferSource(); n.buffer = b; n.loop = true; const g = this.bedG = c.createGain(); g.gain.value = .8; n.connect(g); g.connect(this.amb); n.start();
  },
  /* BGM：タイトル・ホーム・バイト。場面が変わったら、なめらかに入れかえる */
  tune() {
    const n = !LIFE.dead && this.LEN[MODE] ? MODE : null; if (n === this.tn) return; const c = this.ctx, now = c.currentTime, o = this.to; this.tn = n; this.to = null;
    if (o) { o.g.gain.cancelScheduledValues(now); o.g.gain.setTargetAtTime(0, now, .22); o.off = true; if (o.s) try { o.s.stop(now + 1.3); } catch (e) { /* 済み */ } }
    if (!n) return; const q = this.to = { g: c.createGain(), s: null, off: false }; q.g.gain.value = 0; q.g.connect(this.mg);
    this.loop(n, q.g).then(s => { if (q.off) return; q.s = s; const t = c.currentTime; s.start(t, .12); q.g.gain.setTargetAtTime(1, t, .12); }).catch(() => { /* 無ければ鳴らさない */ });
  },
  /* 台の音のファイル。使う時に読み、古い曲から忘れる */
  DIR: { aime: 'ImJ', gogo: 'GoJ', funky2: 'FunJ', god: 'GODJ' },
  load() { for (const n of ['Lever', 'Stop', 'MaxBet3']) this.file('aime', 'SE/' + n); },
  file(t, n) {
    const k = this.DIR[t] + '/' + n, o = this.buf[k]; if (o) { o.t = performance.now(); return o.b; } const e = this.buf[k] = { b: null, t: performance.now(), bgm: n[0] === 'B' };
    ASSETS.buf('machines/juggler/' + k + '.mp3').then(b => new Promise((ok, ng) => { const p = this.ctx.decodeAudioData(b, ok, ng); if (p && p.then) p.then(ok, ng); })).then(b => { e.b = level(b, k + '.mp3'); if (!e.bgm) return; const l = Object.entries(this.buf).filter(q => q[1].bgm && q[1].b).sort((x, y) => y[1].t - x[1].t); let sec = 0; for (const [i, [q, v]] of l.entries()) { sec += v.b.duration; if (i > 2 && sec > 190) delete this.buf[q]; } }).catch(() => { /* 無い音は鳴らさない */ }); return null;
  },
  pan(x, z) { const P = PLAYER, dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || 1; return clamp((dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw)) / d * .8, -1, 1); },
  /* 短い合成音（ボタンなど） */
  beep(k) { const c = this.ctx; if (!c || c.state !== 'running') return; const T = { ui: [[880, 0, .05, .05]], ok: [[660, 0, .08, .07], [990, .07, .14, .07]], ng: [[220, 0, .16, .08], [180, .1, .2, .08]], cash: [[1319, 0, .07, .06], [1760, .06, .07, .06], [2093, .12, .25, .06]], add: [[180, 0, .05, .12]], perfect: [[1047, 0, .09, .07], [1319, .08, .09, .07], [1568, .16, .09, .07], [2093, .24, .3, .07]], door: [[784, 0, .3, .05], [622, .28, .5, .05]], perfect2: [[1047, 0, .08, .07], [1319, .07, .08, .07], [1568, .14, .08, .07], [2093, .21, .16, .07], [1568, .33, .08, .06], [2093, .40, .10, .07], [2637, .48, .45, .07]], tick: [[1500, 0, .03, .04]], drop: [[120, 0, .10, .30], [74, .06, .16, .30], [210, .20, .05, .12]], over: [[392, 0, .35, .07], [330, .3, .35, .07], [262, .6, .9, .08]] }[k]; if (!T) return; for (const [f, t, d, v] of T) { const o = c.createOscillator(), g = c.createGain(), a = c.currentTime + t; o.type = k === 'ng' ? 'sawtooth' : 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + .006); g.gain.exponentialRampToValueAtTime(.0001, a + d); o.connect(g); g.connect(this.sfx); o.start(a); o.stop(a + d + .02); } },
  /* 台までの距離で決まる大きさ。真ん前（1.1m）で、これまでの約3倍 */
  dist: (m) => Math.hypot(m.x - PLAYER.x, m.z - PLAYER.z),
  seV(d) { return d > 6.5 ? 0 : 1.4 / (1 + (d / 1.1) ** 2) * smooth((6.5 - d) / 2); },
  bgV(d) { return d > 8 ? 0 : 1.0 / (1 + (d / 1.35) ** 2) * smooth((8 - d) / 2.5); },
  /* ジャグラーの音は、歩いている時は遠くまで通り、近づくともう少し大きい。座っている時のまわりの音は今までどおり */
  seJ(d) { return MODE !== 'hall' ? this.seV(d) : d > 9 ? 0 : 1.5 / (1 + (d / 1.5) ** 2) * smooth((9 - d) / 3); },
  bgJ(d) { return MODE !== 'hall' ? this.bgV(d) : d > 11 ? 0 : 1.08 / (1 + (d / 1.9) ** 2) * smooth((11 - d) / 3.5); },
  goJ(d) { return MODE !== 'hall' ? 1.5 / (1 + (d / 1.7) ** 2) * smooth((9 - d) / 2.5) : 1.8 / (1 + (d / 2.2) ** 2) * smooth((11.5 - d) / 3); },
  near(m, n, v) {
    const c = this.ctx; if (!c) return; const d = this.dist(m), k = (n === 'GOGOCHANCE' ? this.goJ(d) : this.seJ(d)) * (v || 1);   // ペカの「ガコッ」は遠くまで通る
    if (k < .012) return; const b = this.file(m.type, 'SE/' + n); if (!b || c.state !== 'running') return;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = k; s.connect(g); let o = g; if (c.createStereoPanner) { o = c.createStereoPanner(); o.pan.value = this.pan(m.x, m.z); g.connect(o); } o.connect(this.nb); s.start();
  },
  /* ウェイト中の音（鳴り続ける） */
  hum() {
    const c = this.ctx, w = this.wv || (this.wv = new Map()); for (const j of CROWD.js) { const m = j.m, k = j.wait && m.ds < 9.5 ? this.seJ(this.dist(m)) : 0; let o = w.get(m.id); if (k > .02 && !o) { const b = this.file(m.type, 'SE/Wait'); if (b) { o = { s: c.createBufferSource(), g: c.createGain() }; o.s.buffer = b; o.s.loop = true; o.g.gain.value = k; o.s.connect(o.g); o.g.connect(this.nb); o.s.start(); w.set(m.id, o); } } else if (o && k <= .02) { try { o.s.stop(); } catch (e) { /* 済み */ } w.delete(m.id); } }
  },
  /* ボーナス中の曲：その台のいまの場面に合わせて、当選音→曲→終了音とつなぐ */
  voices: new Map(),
  music(on) {
    const c = this.ctx, now = c.currentTime, V = this.voices, L = on ? CROWD.js.filter(j => j.mus && j.m !== SEAT.m).map(j => [this.dist(j.m), j]).filter(a => a[0] < (MODE === 'hall' ? 11 : 8)).sort((a, b) => a[0] - b[0]).slice(0, MODE === 'hall' ? 4 : 3) : [], keep = new Set(L.map(a => a[1]));
    const kill = (j, o, f) => { o.g.gain.cancelScheduledValues(now); o.g.gain.setTargetAtTime(0, now, f / 3); for (const s of o.src) try { s.stop(now + f + .02); } catch (e) { /* 済み */ } V.delete(j); };
    for (const [j, o] of V) if (!keep.has(j)) kill(j, o, j.mus ? .5 : .02); else if (o.n !== j.mus.n) kill(j, o, .02);
    for (const [d, j] of L) {
      const m = j.m, u = j.mus; let o = V.get(j); if (!o) { o = { n: u.n, src: [], i: 0, at: 0, g: c.createGain(), p: c.createStereoPanner ? c.createStereoPanner() : null, t0: now - u.t }; o.g.gain.value = 0; if (o.p) { o.g.connect(o.p); o.p.connect(this.nb); } else o.g.connect(this.nb); V.set(j, o); }
      o.g.gain.setTargetAtTime(this.bgJ(d), now, .08); if (o.p) o.p.pan.setTargetAtTime(this.pan(m.x, m.z), now, .06); if (Math.abs(now - u.t - o.t0) > .35) { kill(j, o, .05); continue; }
      /* つぎの区切りを、少し前もって予約する */
      while (o.i < u.seq.length) {
        const [n, len] = u.seq[o.i], last = o.i === u.seq.length - 1 && u.loop, st = o.t0 + o.at; if (!n || (!last && now >= st + len)) { o.i++; o.at += len; continue; } const b = this.file(m.type, 'BGM/' + n); if (st > now + .4 || !b) break;
        const s = c.createBufferSource(); s.buffer = b; const off = Math.max(0, now - st); if (last) { s.loop = true; s.loopEnd = b.duration; } s.connect(o.g); s.start(Math.max(now, st), last ? off % b.duration : off); o.src.push(s); o.i++; o.at += len;
      }
    }
  },
  /* 龍哮の音を作る係（全部の台で1つ）。音を出せない間は null */
  synth() {
    const c = this.ctx, X = RYU.X; if (!c || !X || c.state !== 'running') return null;
    if (!this.re) { const q = this.re = new X.AudioEngine({ data: { set: { bgm: 1, se: 1 } } }); q.ctx = c; q.idleGap = 30; q.build().catch(() => { /* 音なしで続ける */ }); } return this.re;
  },
  /* 龍哮の音（合成）。1台ごとに、距離と向きをつけて鳴らす */
  rig(r) {
    const A = this, o = { e: null, want: null, get() { const c = A.ctx; if (!A.synth()) return null; if (!this.e) { const e = this.e = Object.create(A.re); e.last = {}; e.cur = null; e.want = null; e.pq = []; e.spinS = null; this.p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); this.p.connect(A.nb); e.bg = c.createGain(); e.sg = c.createGain(); e.bg.gain.value = e.sg.gain.value = 0; e.bg.connect(this.p); e.sg.connect(this.p); } return this.e; },
      se(n, q) { if (this.sv > .015) { const e = this.get(); if (e && e.ready) e.se(n, q); } }, stopSpin() { if (this.e) this.e.stopSpin(); }, physics(e) { if (this.sv > .05 && this.e) this.e.physics(e); }, bgm(n) { this.want = n; }, sv: 0,
      at(m) { const c = A.ctx; if (!c) return; const d = A.dist(m), now = c.currentTime; this.sv = MODE === 'hall' ? A.seV(d) : 0; const bv = MODE === 'hall' && RYU.near2(m) ? A.bgV(d) : 0; if (!this.sv && !this.e) return; const e = this.get(); if (!e) return; e.sg.gain.setTargetAtTime(this.sv * .55, now, .08); e.bg.gain.setTargetAtTime(bv * .42, now, .15); if (this.p.pan) this.p.pan.setTargetAtTime(A.pan(m.x, m.z), now, .06); const w = bv > .02 ? this.want : null; if (e.want !== w && e.ready) { e.bgm(w, .4); if (w) A.songs(w); } },
      off() { if (this.e) { this.e.bgm(null, .3); this.e.stopSpin(); this.e.sg.gain.setTargetAtTime(0, A.ctx.currentTime, .05); } this.want = null; this.sv = 0; } }; return o;
  },
  /* 曲は4つまで覚えておく */
  songs(n) { const u = this.su = [n, ...(this.su || []).filter(x => x !== n)]; while (u.length > 4) { const k = u.pop(); delete this.re.songs[k]; } },
  update(dt) {
    const c = this.ctx; if (!c) return; if (c.state === 'running') this.tune(); const hall = MODE === 'hall', seat = MODE === 'seat', inside = PLAYER.z < 7.7, now = c.currentTime;
    /* 外：ガラスごしに、こもった店内の音がもれる。ドアが開くと、大きくはっきり聞こえる（ドアから離れるほど小さい） */
    const D = WORLD.L && WORLD.L.door, far = D ? Math.hypot(PLAYER.x - (D.x0 + D.x1) / 2, PLAYER.z - D.z) : 9, nearD = clamp(1.15 - far / 9, .45, 1), op = hall && !inside && S.min >= OPEN ? smooth(WORLD.doorK || 0) * nearD : 0, shut = S.min < OPEN ? .4 : 1;
    const want = (hall ? (inside ? 1 : lerp(.55 * nearD * shut, .95, op)) : seat ? .34 : MODE === 'home' ? .16 : 0) * this.bgv * (S.min < CLOSE ? 1 : .12) * PA.duck(); this.amb.gain.setTargetAtTime(want, now, hall && !inside ? .18 : .35); this.muf.frequency.setTargetAtTime(hall && inside ? 11000 : hall ? 900 + 6600 * op * op : seat ? 2600 : 700, now, hall && !inside ? .12 : .3);
    /* 目の前の台の音。座っている時は、まわりの台の音を少しこもらせて控えめに鳴らす */
    const leak = hall && !inside && S.min >= OPEN, nw = (hall || seat) && (inside || leak) && S.min < CLOSE ? Math.round(this.bgv * (seat ? .47 : leak ? .5 + 1.0 * op : 1.8) * PA.duck() * 50) / 50 : 0; if (nw !== this.nw) { this.nw = nw; this.nb.gain.setTargetAtTime(nw, now, hall ? .12 : .05); } const nq = seat ? 5200 : leak ? Math.round((1000 + 7000 * op * op) / 200) * 200 : 20000; if (nq !== this.nq) { this.nq = nq; this.nf.frequency.setTargetAtTime(nq, now, .1); } if (c.state === 'running') { this.music((hall || seat) && (inside || leak)); this.hum(); }
  }
};

/* ============================================================
 * 07b. 店内アナウンス（チャイムは自作の音、声はスマホ・ブラウザの読み上げ機能）
 * ============================================================ */
const PA = {
  t: 14, gap: 0, last: -1, day: 0, done: {}, timer: 0, ready: false, talk: 0,
  LINES: [
    'いらっしゃいませ。本日も、クロードへご来店いただきまして、誠にありがとうございます。どうぞごゆっくり、お楽しみくださいませ。',
    '18歳未満のお客様のご入場、およびご遊技は、法律により固く禁じられております。また、お車の中に小さなお子様を残したままのご遊技は、絶対におやめください。',
    'お客様にお願い申し上げます。遊技台のガラス面、およびボタン・レバーへの強打はご遠慮ください。台の故障の原因となりますほか、周りのお客様のご迷惑となりますので、ご理解とご協力をお願いいたします。',
    'お客様にお願い申し上げます。店内での置き引き、盗難には、くれぐれもご注意ください。貴重品は、お手元から離さず、お客様ご自身で管理くださいますよう、お願いいたします。',
    'お客様にご案内申し上げます。お食事やご休憩などで、お席を離れる際は、お近くの係員までお声がけください。長時間の離席は、他のお客様のご迷惑となりますので、ご遠慮くださいますよう、お願いいたします。',
    'お客様にお願い申し上げます。当店の遊技フロアは、全席禁煙となっております。おタバコをお吸いになるお客様は、店内の喫煙ブースをご利用くださいますよう、ご協力をお願いいたします。',
    'お客様にご案内申し上げます。ご遊技を終了される際は、カードや景品のお取り忘れがございませんよう、今一度、お手元をご確認くださいませ。'
  ],
  END: 'お客様にご案内申し上げます。まもなく閉店の時刻となります。お取り忘れ、お忘れ物などございませんよう、お足元にお気をつけてお帰りくださいませ。なお、延長遊技は承っておりませんので、あらかじめご了承ください。皆様のまたのご来店を、スタッフ一同、心よりお待ちしております。',
  ok: () => S.set.pa !== false && !!window.speechSynthesis && !!window.SpeechSynthesisUtterance,
  /* iPhoneは、画面をさわった時に一度だけ空の声を出しておかないと、あとで話せない */
  prime() { if (this.ready || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return; this.ready = true; try { const u = new SpeechSynthesisUtterance(' '); u.lang = 'ja-JP'; u.volume = 0; speechSynthesis.speak(u); speechSynthesis.getVoices(); } catch (e) { /* 話せない端末 */ } },
  voice() { const v = (speechSynthesis.getVoices() || []).filter(q => /^ja/i.test(q.lang)); for (const k of [/O-?ren|Kyoko/i, /Nanami|Haruka|Ayumi|Sayaka/i, /Google/i]) { const f = v.find(q => k.test(q.name)); if (f) return f; } return v[0] || null; },
  /* ピンポンパンポン */
  chime(up) { const c = SND.ctx; if (!c || c.state !== 'running') return; const g0 = c.createGain(); g0.gain.value = this.vol() * .26; g0.connect(c.destination); (up ? [659, 523, 587, 784] : [784, 659, 523, 392]).forEach((f, i) => { const a = c.currentTime + .03 + i * .36; for (const [m, v] of [[1, 1], [2, .22], [3, .08]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + .008); g.gain.exponentialRampToValueAtTime(.001, a + 1.3); o.connect(g); g.connect(g0); o.start(a); o.stop(a + 1.35); } }); },
  vol: () => clamp(S.set.paVol, 0, 1) * (MODE === 'seat' ? .9 : 1),
  /* 流れている間は、店内の音を少し下げて聞き取りやすくする（talk: 残りの秒数の上限） */
  duck() { return this.talk > 0 ? .45 : 1; },
  /* 長い文は途中で切れる端末があるので、1文ずつ順に話す */
  say(t) {
    if (!this.ok() || this.vol() < .02) return false; const L = t.match(/[^。！]+[。！]?/g) || [t]; this.talk = 4 + t.length * .24; this.gap = this.talk + 12; this.chime(true); clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = 0; if (!this.here() || !this.ok()) { this.talk = 0; return; }
      try { const v = this.voice(), U = this.u = L.map(q => { const u = new SpeechSynthesisUtterance(q); u.lang = 'ja-JP'; if (v) u.voice = v; u.rate = .96; u.pitch = 1.12; u.volume = this.vol(); return u; }); U[U.length - 1].onend = () => { if (this.u === U) { this.u = null; this.talk = 0; } }; speechSynthesis.cancel(); U.forEach(u => speechSynthesis.speak(u)); } catch (e) { this.talk = 0; /* 話せない端末 */ }
    }, 1750); return true;
  },
  stop() { clearTimeout(this.timer); this.timer = 0; this.talk = 0; if (this.u) { this.u = null; try { speechSynthesis.cancel(); } catch (e) { /* 無視 */ } } },
  /* 店の中にいる時だけ流す */
  here: () => (MODE === 'hall' && PLAYER.z < 7.7 || MODE === 'seat') && S.min >= OPEN && S.min < CLOSE && !document.hidden && !LIFE.dead,
  update(dt) {
    if (!this.here()) { if (this.u || this.timer) this.stop(); this.t = Math.max(this.t, 8); return; } this.gap -= dt; this.t -= dt; this.talk = Math.max(0, this.talk - dt); if (this.day !== S.day) { this.day = S.day; this.done = {}; }
    if (this.gap > 0) return;
    if (S.min > CLOSE - 20 && !this.done.end) { this.done.end = 1; this.t = 60; this.say(this.END); return; }
    if (this.t > 0) return; this.t = 75 + rnd() * 75; const ev = dayInfo(S.day), g = ev.who && ev.k !== 'mag'; if (g && (!this.done.ev || rnd() < .2)) { this.done.ev = 1; this.say(`お客様にご案内申し上げます。本日は、${ev.who}さんが、当店にご来店中でございます。どうぞごゆっくり、お楽しみくださいませ。`); return; }
    let i = this.done.hi ? Math.floor(rnd() * this.LINES.length) : 0; this.done.hi = 1; if (i === this.last) i = (i + 1) % this.LINES.length; this.last = i; this.say(this.LINES[i]);
  }
};
for (const t of ['touchend', 'click', 'keydown']) document.addEventListener(t, () => PA.prime(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) PA.stop(); });

/* ============================================================
 * 08. 歩く・見る
 * ============================================================ */
let last = 0, frozen = 0;
let MODE = 'boot';           // boot / title / home / hall / seat / job
const PLAYER = {
  x: 2.2, z: 9.6, yaw: 0, pitch: 0, vx: 0, vz: 0, bob: 0, eye: 1.58, keys: {}, joy: null, look: null, jx: 0, jy: 0, tw: null, step: 0, zoom: false,
  reset() { this.x = 2.2; this.z = 9.9; this.yaw = 0; this.pitch = .03; this.vx = this.vz = this.jx = this.jy = 0; this.joy = this.look = null; this.keys = {}; stick(null); },
  boxes() { if (this.bx) return this.bx; const b = WORLD.L.colliders.slice(); const R = [[-6.9, -6.05, 3.96, -3.96], [-5.15, -4.3, 3.96, 3.96 - .66 * 9], [-3.2, -2.35, 3.96, 3.96 - .66 * 9], [-1.45, -.6, 3.96, -3.96], [.5, 1.35, 3.96, -3.96]]; for (const [x0, x1, z1, z0] of R) b.push([x0, z0, x1, z1]); return this.bx = b; },
  block(x, z) { const r = .24; for (const b of this.boxes()) if (x > b[0] - r && x < b[2] + r && z > b[1] - r && z < b[3] + r) return true; const D = WORLD.L.door; if (MORN.lock() && z > 7.2 && z < 8.15 && x > D.x0 - .4 && x < D.x1 + .4) return true; if (Math.abs(z - D.z) < .3 && WORLD.doorK < .55 && x > D.x0 - .3 && x < D.x1 + .3) return true; return z > 11.3 || x < -7.8 || x > 9.4; },
  update(dt) {
    if (MORN.hold()) { this.look2(MORN.me(dt) || 0, dt); return; }
    const k = this.keys; let ax = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.jx, az = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - this.jy; const l = Math.hypot(ax, az); if (l > 1) { ax /= l; az /= l; } const sp = (k.ShiftLeft || k.ShiftRight || l > .97 && this.joy ? 2.9 : 2.1), s = Math.sin(this.yaw), c = Math.cos(this.yaw), tx = (ax * c - az * s) * sp, tz = (-ax * s - az * c) * sp, q = 1 - Math.exp(-dt * 10); this.vx += (tx - this.vx) * q; this.vz += (tz - this.vz) * q;
    if (S.min < CLOSE) for (const w of WORLD.people.walk) { if (w.tr || w.st === 'off') continue; const ex = this.x - w.x, ez = this.z - w.z, d = Math.hypot(ex, ez); if (d < (w.x < -1 && Math.abs(w.z) < 4.1 ? .36 : .5) && d > .001 && this.vx * ex + this.vz * ez < 0) { const k2 = (this.vx * ex + this.vz * ez) / d / d; this.vx -= ex * k2; this.vz -= ez * k2; } }
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; if (!this.block(nx, this.z)) this.x = nx; else this.vx = 0; if (!this.block(this.x, nz)) this.z = nz; else this.vz = 0;
    this.look2(Math.hypot(this.vx, this.vz), dt);
  },
  /* カメラを目の位置に合わせる（v: 歩く速さ） */
  look2(v, dt) {
    this.bob += v * dt * 4.3; const C = WORLD.cam, w = Math.min(1, v / 2); C.position.set(this.x + Math.cos(this.yaw) * Math.sin(this.bob) * .010 * w, this.eye + Math.abs(Math.sin(this.bob)) * .018 * w, this.z - Math.sin(this.yaw) * Math.sin(this.bob) * .010 * w); C.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.v = v;
  },
  turn(dx, dy) { const k = .0042 * S.set.sens * (this.zoom ? .42 : 1); this.yaw -= dx * k; this.pitch = clamp(this.pitch - dy * k * (S.set.invert ? -1 : 1), -1.1, 1.0); }
};
function stick(p) { const e = $('stick'); if (!p) { e.classList.remove('on'); return; } e.classList.add('on'); e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; e.firstElementChild.style.transform = `translate(${p.dx}px, ${p.dy}px)`; }
/* キー操作をホールの画面へ戻す（台の画面に残ったままだと、WASDもEscも届かない） */
function takeKeys() { PLAYER.keys = {}; const a = document.activeElement; if (a && a !== document.body) try { a.blur(); } catch (e) { /* 無視 */ } try { window.focus(); } catch (e) { /* 無視 */ } }
/* ボタンは「指を離した時」に必ず反応させる。
   iPhoneは、長めに押す・指が少しずれる・直前に別の所を押した・ほかの指が触れている時に click を出さないことがあるため */
function tapFix(doc, sel) {
  const hit = (n) => (n && n.closest ? n.closest(sel) : null);
  doc.addEventListener('touchstart', (e) => {
    const b = hit(e.target); if (!b) return; const o = e.target, t = e.changedTouches[0], id = t.identifier, x = t.clientX, y = t.clientY, lim = b.closest('.scr, .body, .sub-overlay, .modal-overlay') ? 16 : 34;
    const end = (v) => {
      const q = [...v.changedTouches].find(k => k.identifier === id); if (!q) return; o.removeEventListener('touchend', end); o.removeEventListener('touchcancel', end);
      if (v.type === 'touchcancel' || !v.cancelable) return; v.preventDefault(); if (Math.hypot(q.clientX - x, q.clientY - y) > lim) return;
      /* 押している間に中身が書きかわった時は、同じ場所の新しいボタンを押す */
      const c = b.isConnected ? b : hit(doc.elementFromPoint(q.clientX, q.clientY)); if (c && !c.disabled) c.click();
    };
    o.addEventListener('touchend', end, { passive: false }); o.addEventListener('touchcancel', end);
  }, { passive: true, capture: true });
}
function bindPlayer() {
  const v = $('pad'); let tap = null; const down = (e) => {
    if (MODE !== 'hall' || UI.open) return; e.preventDefault(); if (VEND.on) { SND.unlock(); VEND.tap(e.clientX, e.clientY); return; } if (document.activeElement === $('machine')) takeKeys(); SND.unlock(); try { v.setPointerCapture(e.pointerId); } catch (x) { /* 古い端末 */ }
    if (e.button !== 2) tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth * .45 && !PLAYER.joy) { PLAYER.joy = { id: e.pointerId, x: e.clientX, y: e.clientY }; stick({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); } else if (!PLAYER.look) PLAYER.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e) => {
    const J = PLAYER.joy, L = PLAYER.look; if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 10) tap = null;
    if (J && J.id === e.pointerId) { let dx = e.clientX - J.x, dy = e.clientY - J.y; const l = Math.hypot(dx, dy), m = 52; if (l > m) { dx *= m / l; dy *= m / l; } const dz = l < 7 ? 0 : 1; PLAYER.jx = dx / m * dz; PLAYER.jy = dy / m * dz; stick({ x: J.x, y: J.y, dx, dy }); }
    else if (L && L.id === e.pointerId) { PLAYER.turn((e.clientX - L.x) * (e.pointerType === 'mouse' ? 1 : 1.25), (e.clientY - L.y) * (e.pointerType === 'mouse' ? 1 : 1.1)); L.x = e.clientX; L.y = e.clientY; }
  };
  const up = (e) => { if (PLAYER.joy && PLAYER.joy.id === e.pointerId) { PLAYER.joy = null; PLAYER.jx = PLAYER.jy = 0; stick(null); } if (PLAYER.look && PLAYER.look.id === e.pointerId) PLAYER.look = null; if (tap && tap.id === e.pointerId && performance.now() - tap.t < 700) tapAt(e.clientX, e.clientY); tap = null; };
  /* PC：右クリックを押している間だけ、のぞき込むように拡大する */
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(t, (e) => { if (e.pointerType === 'mouse') PLAYER.zoom = (e.buttons & 2) > 0 && MODE === 'hall' && !UI.open && !VEND.on; }, true);
  v.addEventListener('pointerdown', down, { passive: false }); v.addEventListener('pointermove', move); v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
  addEventListener('blur', () => { PLAYER.zoom = false; PLAYER.keys = {}; PLAYER.joy = PLAYER.look = null; PLAYER.jx = PLAYER.jy = 0; stick(null); });
  addEventListener('keydown', (e) => { if (e.target && /INPUT|SELECT/.test(e.target.tagName)) return; if (e.code === 'Escape') { if (SHEET.on) SHEET.close(); else if (UI.open) UI.close(); else if (VEND.on) VEND.close(); else if (MODE === 'hall') UI.menu(); return; } if (MODE === 'job') { JOB.key(e); return; } if (MODE !== 'hall' || UI.open) return; if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) { if (VEND.on) return; PLAYER.keys[e.code] = true; e.preventDefault(); } if ((e.code === 'KeyE' || e.code === 'Enter') && !e.repeat) { e.preventDefault(); FOCUS.act(); } });
  addEventListener('keyup', (e) => { PLAYER.keys[e.code] = false; });
/* デバッグ機能：メニューを開いた状態で D→E→B→U→G（再読み込みすると無効に戻る） */
let dbgKeys = '';
addEventListener('keydown', (e) => { if (!UI.open || $('mT').textContent !== 'メニュー') { dbgKeys = ''; return; } if (e.repeat || e.ctrlKey || e.metaKey || !/^Key[A-Z]$/.test(e.code)) return; dbgKeys = (dbgKeys + e.code[3]).slice(-5); if (dbgKeys === 'DEBUG' && !DEBUG) { DEBUG = true; UI.toast('デバッグ機能を有効にしました'); } });
}
/* 画面をタップした場所にある台・窓口を選ぶ */
function tapAt(px, py) { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), WORLD.cam); const ro = r.ray, hitB = (x0, y0, z0, x1, y1, z1) => { const q = ro.intersectBox(new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)), new THREE.Vector3()); return q ? q.distanceTo(ro.origin) : 99; };
  /* 台データ端末の画面、自動販売機は、そのものをタップで開く */
  for (const q of WORLD.L.spots) if (q.k === 'robo' && hitB(q.x - .27, 1.16, 4.0, q.x + .27, 1.72, 4.2) < 3.2 && ro.direction.z < 0) { SND.beep('ui'); UI.tapT = performance.now(); UI.allData(); return; }
  for (let i = 0; i < 3; i++) { const b = VEND.box[i], d = b.ry ? hitB(-7.5, .1, b.z - .5, b.x, 1.86, b.z + .5) : hitB(b.x - .5, .1, -7.1, b.x + .5, 1.86, b.z); if (d < 3.2) { SND.beep('ui'); VEND.open(i); return; } }
  let best = null, bd = 3.2; const B = new THREE.Box3(), p = new THREE.Vector3(); for (const m of HALL.ms) { B.min.set(m.x - .15, .6, m.z - .3); B.max.set(m.x + .15, 1.9, m.z + .3); if (r.ray.intersectBox(B, p)) { const d = p.distanceTo(r.ray.origin); if (d < bd) { bd = d; best = m; } } } if (best && r.ray.direction.x * best.d < 0) { FOCUS.set({ m: best }); FOCUS.hold = 3; UI.tapT = performance.now(); UI.machine(best); } }

/* 目の前の台・窓口 */
const SPOT = {
  counter: { t: '景品カウンター', b: '交換する', f: () => UI.counter() }, exchange: { t: '景品交換所', b: '換金する', f: () => UI.exchange() }, event: { t: 'お知らせ看板', b: '読む', f: () => UI.event() }, robo: { t: '台データ端末', d: '画面をタップすると、全台のデータが見られます', b: '', f: () => UI.allData() },
  vend: { t: '自動販売機', b: '飲み物を買う', f: () => VEND.open() }, wc: { t: 'お手洗い', b: '入る', f: async () => { if (UI.wc) return; UI.wc = true; $('fade').classList.add('on'); await wait(320); HALL.skip(5); UI.hud(); store(); await wait(200); $('fade').classList.remove('on'); UI.wc = false; UI.toast('スッキリした！（5分経過）'); } }, smoke: { t: '喫煙ブース', b: 'のぞく', f: () => UI.toast('ガラスの向こうで、お客さんが休憩中') }, staff: { t: '関係者用ドア', b: '開ける', f: () => UI.toast('鍵がかかっている') }, home: { t: 'お店の外', b: '帰る', f: () => UI.goHome() }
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
    if (!best && P.z > 10.2) best = { k: 'home' }; if (!best && this.hold > 0) return; this.set(best); if (best && best.m) { const m = best.m, g = [m.bb, m.rb, m.g, m.since, !!m.occ, SEAT.away].join(); if (g !== this.sg) { this.sg = g; this.draw(); } }
  },
  draw() {
    const e = $('prompt'), c = this.cur; if (!c) { e.classList.remove('on'); return; } e.classList.add('on');
    if (c.m) { const m = c.m, T = TYPES[m.type]; $('pT').innerHTML = `<b>${m.id}</b>${T.short}${m.occ && m.occ.v === STARV ? `<em>★${dayInfo(S.day).who} 実戦中</em>` : ''}`; $('pD').innerHTML = T.slot ? `BB <i class="r">${m.bb}</i> RB <i class="y">${m.rb}</i> スタート <i class="g">${m.since}</i> 総 <i>${m.g}</i> 合成 <i>${probStr(m)}</i>` : `大当り <i class="r">${m.bb}</i> 総 <i>${m.g}</i> スタート <i class="g">${m.since}</i>`; const w = SEAT.word(m); $('pA').textContent = w[0]; $('pA').classList.toggle('dis', !w[1]); $('pA').style.display = $('pB').style.display = ''; }
    else { const s = SPOT[c.k]; $('pT').textContent = s.t; $('pD').textContent = s.d || ''; $('pA').textContent = s.b; $('pA').style.display = s.b ? '' : 'none'; $('pA').classList.remove('dis'); $('pB').style.display = 'none'; }
  },
  act() { if (VEND.on) { VEND.close(); return; } const c = this.cur; if (!c) return; SND.beep('ui'); if (c.m) { if (c.m.occ) { UI.toast('ほかのお客さんが遊技中です'); return; } SEAT.go(c.m); } else SPOT[c.k].f(); }
};

/* ============================================================
 * 09. 着席（台のページを開いて、お金・時間・データをつなぐ）
 * ============================================================ */
const SEAT = {
  m: null, want: null, br: null, t0: null, busy: false, blur: 0, away: false, freed: false, wt: 0, rt: 0, gap: .08, dr: false, da: .017, dn: .017,
  /* 台の前のボタン：[文字, 押せるか] */
  word(m) { return m.occ ? ['遊技中', false] : !this.away ? ['座る', true] : m === this.m ? ['再開する', true] : [`${this.m.id}番台を離席中`, false]; },
  go(m) { if (!this.away) this.sit(m); else if (m === this.m) this.back(); else UI.toast(`${this.m.id}番台を離席中です。ほかの台では遊べません`); },
  /* 一時離席：台のページは開いたまま隠して、店の中を歩けるようにする。クレジットは台に残す */
  step() {
    const m = this.m, b = this.br; if (!b || !b.away || this.busy || this.away) return; const c = b.canLeave(); if (!c.ok) { UI.toast(c.why); return; }
    const r = b.away(); this.sync(); this.away = true; S.medal = r.mochi; S.held = r.rest; $('tip').classList.remove('on'); $('machine').classList.remove('on'); takeKeys(); setTimeout(takeKeys, 60); if (m.jg) m.jg.reset(); this.blur = 0; this.cam = null; this.stand(m); FOCUS.set(null); FOCUS.t = .3; MODE = 'hall'; document.body.dataset.mode = 'hall'; UI.hud(); store(); UI.toast(`${m.id}番台を取ったまま席を離れました`);
  },
  /* 取っておいた台に戻る */
  async back() {
    const m = this.m, b = this.br; if (!this.away || this.busy) return; if (S.min >= CLOSE - 5) { UI.toast('まもなく閉店です'); return; } this.busy = true; FOCUS.set(null); MODE = 'seat'; document.body.dataset.mode = 'seat'; fitMachine(); this.aim(m); this.away = false; S.held = 0; b.back(S.medal); await wait(950); $('machine').classList.add('on'); this.blur = 1; this.busy = false; try { $('machine').contentWindow.focus(); } catch (e) { /* 無視 */ }
  },
  /* 立っている所から台の前へ、目線を動かす */
  aim(m) { const C = WORLD.cam, b = new THREE.Vector3(m.x + m.d * .80, 1.24, m.z), o = new THREE.Object3D(); o.position.copy(b); o.lookAt(m.x - m.d * 10, 1.24 - 2.6, m.z); o.rotateY(Math.PI); this.cam = { a: C.position.clone(), qa: C.quaternion.clone(), b, qb: o.quaternion.clone(), t: 0 }; },
  stand(m) { PLAYER.x = clamp(m.x + m.d * 1.28, -7, 9); PLAYER.z = m.z; PLAYER.yaw = m.d > 0 ? Math.PI / 2 : -Math.PI / 2; PLAYER.pitch = -.15; PLAYER.vx = PLAYER.vz = 0; },
  async sit(m) {
    if (this.busy || this.freed || this.m || m.occ || S.min >= CLOSE - 5) { if (S.min >= CLOSE - 5) UI.toast('まもなく閉店です。また明日！'); return; } this.busy = true; this.want = m; FOCUS.set(null); MODE = 'seat'; document.body.dataset.mode = 'seat'; $('seatName').innerHTML = `<b>${m.id}番台</b>${TYPES[m.type].short}`; $('btnAuto').style.display = TYPES[m.type].slot ? '' : 'none'; $('btnAuto').textContent = 'オート'; $('btnAuto').classList.remove('on');
    const T = performance.now(); const fr = $('machine'); this.m = m; this.ready_ = false; this.snap = { cash: S.cash, stock: S[stockKey(m.type)] };
    fitMachine(); $('tip').classList.remove('on');
    fr.classList.remove('on'); /* 台番号を付けない：番号ごとに別のページとして取り直さず、前に読んだものを使えるように */ fr.src = `machines/${TYPES[m.type].slot ? 'juggler' : 'ryukou'}/index.html`;
    this.aim(m); this.t0 = T; for (let i = 0; i < 400 && !this.ready_; i++) await wait(50); await wait(Math.max(0, 950 - (performance.now() - T)));
    if (!this.ready_) { UI.toast('台の準備ができませんでした。もう一度座ってね'); this.close(); return; } fr.classList.add('on'); this.blur = 1; this.busy = false; this.want = null; try { fr.contentWindow.focus(); } catch (e) { /* 無視 */ }
    /* はじめての案内は、台の中（各台の bridge.js）が出す */
  },
  /* オートの表示は、台の実際の状態に合わせる（メダル切れで止まった時など） */
  label() { const b = this.br; if (!b || b.kind !== 'slot') return; const n = b.autoOn, t = n ? 'オート×' + n : 'オート', e = $('btnAuto'); if (e.textContent !== t) { e.textContent = t; e.classList.toggle('on', !!n); } },
  camUpdate(dt) { const k = this.cam; if (!k) return; k.t = Math.min(1, k.t + dt / .95); const e = smooth(k.t); WORLD.cam.position.lerpVectors(k.a, k.b, e); WORLD.cam.quaternion.slerpQuaternions(k.qa, k.qb, e); },
  ask() { if (!this.br || this.busy) return; const c = this.br.canLeave(); if (!c.ok) { UI.toast(c.why); return; } if (c.warn) UI.confirm('席を立つ？', c.warn, () => this.out()); else this.out(); },
  /* 店の画像を降ろしている時（スマホの龍哮）は、台の画面が見えているうちに、ふわっと暗くしてから立つ。明るく戻すのは WORLD.restore() */
  async out() { if (this.busy) return; if (this.freed && this.br) { const m = this.m; this.busy = true; if (this.br.pause) this.br.pause(true); $('fade').classList.add('hold'); await wait(340); if (this.m !== m) return; this.busy = false; } this.leave(); },
  leave(force) {
    const m = this.m, stay = this.away; if (!m) return; if (stay) { this.away = false; S.held = 0; try { this.br.back(S.medal, true); } catch (e) { /* 無視 */ } } let r = null; try { if (this.br) r = this.br.leave(!!force); } catch (e) { r = null; } if (r && r.rem) m.rem = r.rem; if (r && Number.isFinite(r.stock)) S[stockKey(m.type)] = Math.max(0, Math.floor(r.stock)); this.sync(); if (TYPES[m.type].slot) m.bonus = null; this.close(stay); store(); if (r && !force) UI.toast(`席を立ちました（持ち${TYPES[m.type].slot ? 'メダル' : '玉'} ${fmt(r.stock)}${unitOf(stockKey(m.type))}）${r.rem ? `。台に${[r.rem.cr && `CREDIT ${r.rem.cr}枚`, r.rem.rep ? 'リプレイ' : r.rem.bet && `BET ${r.rem.bet}枚`].filter(Boolean).join('と')}が残っています` : ''}`);
  },
  /* stay: 離席中に台を手放した時（歩いている場所はそのまま） */
  close(stay) { const fr = $('machine'), m = this.m; $('tip').classList.remove('on'); fr.classList.remove('on'); takeKeys(); fr.src = 'about:blank'; setTimeout(takeKeys, 60); if (m && m.jg) m.jg.reset(); this.br = null; this.m = null; this.want = null; this.busy = false; this.blur = 0; this.cam = null; if (m) { if (!stay) this.stand(m); m.bonus = null; } MODE = 'hall'; document.body.dataset.mode = 'hall'; UI.hud(); },
  /* 台の回転数・当たり回数を、店のデータへ写す */
  sync() {
    const m = this.m, b = this.br; if (!m || !b) return; if (b.kind === 'slot') { const s = b.state, n = s.bonusLog.length; if (this.log0 === undefined) this.log0 = n; m.bb = s.counts.bb; m.rb = s.counts.rb; m.g = s.counts.total; m.since = s.counts.start; m.hist = s.bonusLog.slice(-90); m.diff = this.diff0 + (s.totalOut - s.totalIn) - this.net0; m.sz = s.szNext || 0; } else { const d = b.data; m.bb = d.hits; m.g = d.total; if (b.mstate !== 'bonus') m.since = d.spins; m.diff = this.diff0 + (d.paid - d.fired) - this.net0; const h = d.history || []; if (h.length > (this.h0 || 0)) { for (let i = h.length - this.h0 - 1; i >= 0; i--) m.hist.push({ t: 'BB', g: h[i].g }); this.h0 = h.length; } }
  }
};
let DEBUG = false;   // デバッグ機能（メニューで D→E→B→U→G）
/* 台の横に置いてある「遊技・スペック説明」の紙（画像は assets/spec/） */
const SHEET = {
  on: false, el: null,
  make() {
    const el = this.el = document.createElement('div'); el.id = 'sheet';
    el.innerHTML = '<div class="sh-bar"><b>遊技・スペック説明</b><span>タップで拡大</span><button>とじる</button></div><div class="scr"><img alt="遊技・スペック説明" draggable="false"></div>';
    document.body.appendChild(el);
    const sc = el.lastElementChild, img = sc.firstElementChild, hint = el.querySelector('span');
    el.querySelector('button').addEventListener('click', () => { SND.beep('ui'); this.close(); });
    img.addEventListener('load', () => el.classList.remove('err'));
    img.addEventListener('error', () => { el.classList.add('err'); hint.textContent = '読み込めませんでした。とじて、もう一度開いてね'; img.removeAttribute('src'); });
    /* タップした所を中心に、拡大と元の大きさを切りかえる */
    img.addEventListener('click', (e) => {
      /* 全体表示の時は左右に余白があるので、絵の部分の位置を出す */
      const box = () => { const r = img.getBoundingClientRect(), k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h }; };
      const r = box(), fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      hint.textContent = el.classList.toggle('zoom') ? 'タップで戻る' : 'タップで拡大';
      const n = box(); sc.scrollLeft += n.left + fx * n.width - e.clientX; sc.scrollTop += n.top + fy * n.height - e.clientY;
    });
  },
  open(type) {
    if (!this.el) this.make();
    const el = this.el, img = el.querySelector('img'), src = `./assets/spec/${TYPES[type].slot ? type : 'ryu'}.webp?v=${APP_VERSION}`;
    el.classList.remove('zoom', 'err'); el.querySelector('span').textContent = 'タップで拡大'; if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    el.classList.add('on'); el.lastElementChild.scrollTo(0, 0); this.on = true;
    if (SEAT.br && SEAT.br.pause) SEAT.br.pause(true);
    window.focus();
  },
  close() {
    if (!this.on) return; this.on = false; this.el.classList.remove('on');
    if (MODE === 'seat' && SEAT.br && !SEAT.busy && !UI.open) { if (SEAT.br.pause) SEAT.br.pause(false); try { $('machine').contentWindow.focus(); } catch (e) { /* 無視 */ } }
  }
};
/* 台のページから呼ばれる窓口 */
window.PLHall = {
  /* 台のページのブドウ確率を、店の台データと同じにする */
  grapes: (id) => TYPES[id] && TYPES[id].set && TYPES[id].set.map(s => s[2]),
  dim: (on) => { document.body.classList.toggle('slotpop', !!on); },
  sheet: () => { if (SEAT.m && !SEAT.busy) { SND.unlock(); SND.beep('ui'); SHEET.open(SEAT.m.type); } },
  level: (b, path) => level(b, path),
  /* 龍哮の音（PCだけ）。台が店のものを使い回す */
  ryuSound: () => LOWMEM ? null : SND.synth(),
  cached: async (u) => { if (!ASSETS.cache) return null; const r = await ASSETS.cache.match(u.split('?')[0]); return r || null; },
  debug: () => DEBUG,
  opt: (k) => Object.assign({}, JSET, S.jug)[k], tapFix,
  /* カメラの穴をよけるための左右の余白（台の画面の中での長さ） */
  inset: () => { const c = getComputedStyle(document.documentElement), v = (k) => parseFloat(c.getPropertyValue(k)) || 0, f = $('machine'), k = f.getBoundingClientRect().width / (f.offsetWidth || 1) || 1; return Math.max(v('--sal'), v('--sar')) / k; },
  seatInfo: () => ({ id: SEAT.m.id, type: SEAT.m.type, rate: TYPES[SEAT.m.type].rate || 0 }),
  /* 台のセーブを組み立てて渡す */
  machineLoad(k) {
    const m = SEAT.m; if (!m) return undefined;
    if (k === 'juggler_machine') return m.type;
    if (k.startsWith('imjuggler_ex_6_save_v1')) {
      const p = Object.assign({}, JSET, S.jug), v = m.save || {}, R = m.rem || { cr: 0, rep: 0 }, base = { setting: m.setting, credit: R.cr, mochi: S.medal, medalSplit: true, investYen: 0, kaishuYen: 0, totalIn: 0, totalOut: 0, counts: { bb: m.bb, rb: m.rb, total: m.g, start: m.since }, hadBonus: m.bb + m.rb > 0, bonusLog: m.hist.map(h => ({ t: h.t, g: h.g })), history: m.hist.slice(-9).reverse().map(h => ({ g: h.g, t: h.t })), szNext: m.sz || 0, bonusFlag: v.bonusFlag || null, lampLit: !!v.lampLit, rareLamp: !!v.rareLamp, bbWinG: v.bbWinG || 0, bonusVer: v.bonusVer || 'NORMAL', replayPending: R.rep, replayLamp: R.rep > 0, reelSpeed: 1, autoTurbo: false, autoSpeed: 1, dataMode: false, diffLog: [], diffBase: 0 };
      for (const q in JSET) base[q] = p[q]; SEAT.diff0 = m.diff; SEAT.net0 = 0; return JSON.stringify(base);
    }
    if (k === 'ryukou_pachinko_v1') { const R = TYPES[m.type].rate, sk = R === 1 ? 'b1' : 'b4'; SEAT.diff0 = m.diff; SEAT.net0 = 0; SEAT.h0 = 0; return JSON.stringify({ v: 1, spec: 'm319', nail: m.nail, balls: S[sk], invest: 0, fired: 0, paid: 0, spins: m.since, total: m.g, hits: m.bb, rushIn: 0, ltIn: 0, history: [], graph: [0], seenGuide: true, set: Object.assign({}, RSET, S.ryu, { quality: S.set.quality }) }); }
    return undefined;
  },
  machineStore(k, v) { const m = SEAT.m; if (!m) return; try { const d = JSON.parse(v); if (k.startsWith('imjuggler_ex_6_save_v1')) { /* 台のセーブに無い項目（店だけの設定）は、今の値を残す */ S.jug = Object.assign({}, S.jug); for (const q in JSET) if (d[q] !== undefined) S.jug[q] = d[q]; m.save = { bonusFlag: d.bonusFlag, lampLit: d.lampLit, rareLamp: d.rareLamp, bbWinG: d.bbWinG, bonusVer: d.bonusVer }; } else if (k === 'ryukou_pachinko_v1') S.ryu = d.set; } catch (e) { /* 壊れた値は捨てる */ } },
  /* 台に残っていたBETとCREDIT。席に着けたら台の中へ移す */
  rem: () => SEAT.m && SEAT.m.rem,
  ready(b) { document.body.classList.remove('slotpop'); const m = SEAT.m; SEAT.br = b; SEAT.ready_ = true; if (m && b.kind === 'slot' && m.rem) { m.rem = null; S.medal = b.state.mochi + b.state.credit + (b.state.replayPending ? 0 : b.state.bet); UI.hud(); store(); } },
  /* はじめての案内を出すかどうか。閉じるか最後まで進めたら、もう出さない */
  guide: () => !S.guide, guideDone() { S.guide = 1; store(); },
  /* 龍哮の案内を、どこまで見たか */
  guideR: () => S.guideR, guideRSet(v) { S.guideR = v; store(); },
  /* 掛けた枚数を数える。返り値は増える回転数（3枚で1回転） */
  coin: (n) => SEAT.m ? HALL.coin(SEAT.m, n) : 1,
  pay(y) { if (S.cash < y) return false; S.cash -= y; UI.hud(); store(); return true; },
  cash: () => S.cash,
  /* 打った回数を記録する。時計は回数に関係なく、現実の3秒=1分で進む（loop） */
  played(n) { const m = SEAT.m, b = SEAT.br; if (!m || !b) return; S.playtotal += n; SEAT.sync(); if (b.kind === 'slot') { if (!SEAT.away) S.medal = b.state.mochi + b.state.credit + (b.state.replayPending ? 0 : b.state.bet); if (n) { HALL.gr = (HALL.gr || 0) + n; if (HALL.gr >= 50) { HALL.gr = 0; m.graph.push(Math.round(m.diff)); } } } else S[stockKey(m.type)] = b.data.balls; if ((SEAT.sv = (SEAT.sv || 0) + 1) % 8 === 0) store(); UI.hud(); },
  tick() { const m = SEAT.m, b = SEAT.br; if (m && b && b.kind === 'pachi') S[stockKey(m.type)] = b.data.balls; UI.hud(); },
  /* ボーナスが始まった時・終わった時（ペカっただけでは呼ばない） */
  lamp(on, t) { const m = SEAT.m; if (m && !on) m.fc = 0; if (m) m.bonus = on ? { t: t === 'RB' ? 'RB' : 'BB', left: 99 } : null; },
  /* ペカった時（まわりのお客さんが見る） */
  peka() { if (SEAT.m) GAZE.peka(SEAT.m); },
  /* PCの右側に出すデータ用：座るまでの差枚と、その折れ線 */
  base: () => ({ diff: SEAT.diff0 || 0, g: SEAT.m ? SEAT.m.g : 0, graph: SEAT.m ? SEAT.m.graph.slice() : [0] }),
  askLeave: () => SEAT.ask(), stepAway: () => SEAT.step(), menu: (set) => { if (SHEET.on) SHEET.close(); else if (UI.open) UI.close(); else if (SEAT.m && !SEAT.busy) { SND.unlock(); if (set) UI.settings('vol'); else UI.menu(); } }, toast: (t) => UI.toast(t)
};

/* ============================================================
 * 10. アルバイト（まごころ精肉店：量り売り）
 * ============================================================ */
const MEAT = [
  { n: '豚バラ', y: 238, g: 24, v: .30, s: 5, z: .56 }, { n: '牛うす切り', y: 498, g: 32, v: .28, s: 7, z: .46 }, { n: '鶏もも', y: 148, g: 58, v: .30, s: 14, z: .38 }, { n: '合いびき肉', y: 168, g: 40, v: .34, s: 9, z: .36 }, { n: '豚こま', y: 158, g: 17, v: .38, s: 4, z: .32 }
];
const TALK = [['{m}を{g}グラムお願い', 'ありがとう、また来るね'], ['{m} {g}gちょうだい！', 'さすがプロやね！'], ['えーと…{m}を{g}グラムで', 'ありがとうございます'], ['今日はカレーやねん。{m}{g}gで', 'おおきに！'], ['{m}、{g}グラムください', 'どうも〜'], ['お弁当用に{m}を{g}gね', '助かるわぁ']];
const JOB = {
  on: false, im: {}, tier: ['', '', ''], T: 60, WAIT: 12,
  async load() { if (this.im.l) return; const [l, p, m, c, j] = await Promise.all([ASSETS.img('assets/job/bg_l.webp'), ASSETS.img('assets/job/bg_p.webp'), ASSETS.img('assets/job/meat.webp'), ASSETS.img('assets/job/cust.webp'), ASSETS.get('./assets/job/job.json').then(r => r.json())]); this.im = { l, p, m, c }; this.J = j; },
  async start() {
    await this.load(); MODE = 'job'; document.body.dataset.mode = 'job'; this.on = true; this.left = this.T; this.pay = 0; this.n = 0; this.combo = 0; this.maxc = 0; this.res = { s: 0, p: 0, g: 0, o: 0, x: 0 }; this.items = []; this.phase = 'ready'; this.fx = []; this.cx = 0; this.layout(); this.buttons(); $('jobMsg').textContent = ''; $('jobPay').textContent = '0'; this.show = 0; this.next(true); this.last = performance.now();
    /* 遊び方は毎回出す。閉じるまで時間は進まない */
    { this.pause = true; UI.modal('精肉店のバイト', `<p>お客さんの注文どおりに、お肉を量って渡そう！</p><ul class="how"><li><b>お肉のトレー</b>をタップで1枚のせる（<b>長押し</b>で続けてのせる）</li><li><b>少しだけ</b>：小さいひと切れで微調整</li><li><b>戻す</b>：最後にのせた分を戻す</li><li><b>包む</b>：決定！ 注文に近いほど<b>ボーナス</b></li></ul><p class="sub"><b>パーフェクト！（1gもちがわない）+200円</b><br>上出来（±1%）+120円 ／ いい感じ（±3%）+80円 ／ まあまあ（±8%）+30円<br>ちがうお肉を包むと -50円 ／ 注文より30%以上多いと -30円<br>制限時間は${this.T}秒。お客さんは1人<b>${this.WAIT}秒</b>まで待ってくれます。<br>1回で3時間ぶん、時給1,100円で3,300円です（成功が2人以下だと2,475円、1人も成功しないと0円）。体力を30使います。</p>`, [['はじめる', () => { this.pause = false; this.last = performance.now(); }]], () => { this.pause = false; this.last = performance.now(); }); }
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
    if (!same) { k = 'x'; y = -50; t = `「${MEAT[o.m].n}」を頼んだのに…`; } else if (this.w === o.g) { k = 's'; y = 200; t = 'パーフェクト！'; } else if (e <= .0101) { k = 'p'; y = 120; t = '上出来！！'; } else if (e <= .03) { k = 'g'; y = 80; t = 'いい感じ！'; } else if (e <= .08) { k = 'o'; y = 30; t = 'まあまあ'; } else { k = 'x'; if (this.w >= o.g * 1.3) { y = -30; t = '多すぎる！'; } else t = this.w > o.g ? 'ちょっと多すぎ…' : 'ちょっと足りない…'; }
    this.res[k]++; if (k === 's' || k === 'p' || k === 'g') this.combo++; else this.combo = 0; this.maxc = Math.max(this.maxc, this.combo); const cb = this.combo >= 3 ? Math.min(100, (this.combo - 2) * 20) : 0; y += y > 0 ? cb : 0; this.pay += y; $('jobPay').textContent = fmt(this.pay); this.msg(t, `${fmt(this.w)}g ／ 注文 ${o.g}g${y ? `　${sgn(y)}円` : ''}${cb ? `（${this.combo}連続！）` : ''}`, k); SND.beep(k === 's' ? 'perfect2' : k === 'p' ? 'perfect' : k === 'x' ? 'ng' : 'ok'); this.phase = 'out'; this.pt = 0; $('order').textContent = k === 'x' ? '…うーん' : o.t[1];
  },
  msg(a, b, k) { const e = $('jobMsg'); e.className = 'k-' + k; e.innerHTML = `<b>${a}</b><small>${b}</small>`; void e.offsetWidth; e.classList.add('on'); },
  layout() { const c = $('jobCv'), W = innerWidth, H = innerHeight, d = Math.min(2, devicePixelRatio || 1); c.width = W * d; c.height = H * d; this.d = d; const p = H > W; this.key_ = p ? 'p' : 'l'; const im = this.im[this.key_]; if (!im) return; const s = Math.max(W / im.width, H / im.height); this.s = s; this.ox = (W - im.width * s) / 2; this.oy = p ? (H - im.height * s) * .55 : (H - im.height * s) * .6;
    /* 背の低い横画面：はかりの皿が操作ボタンに隠れない位置へずらす */
    const J = this.J[this.key_]; this.low = !p && this.oy + (J.lcd[1] + J.lcd[3]) * s > H - 70; if (this.low) this.oy = Math.min(0, H - 84 - (J.pan[1] + J.pan[2] * .24) * s); },
  pt_(x, y) { return [this.ox + x * this.s, this.oy + y * this.s]; },
  update(dt) {
    if (!this.on) return; if (!this.pause) { this.pt += dt; if (this.phase !== 'ready') this.left -= dt; }
    if (this.phase === 'in' && this.pt > .55) { this.phase = 'order'; const o = this.o; const e = $('order'); e.innerHTML = o.t[0].replace('{m}', `<b>${MEAT[o.m].n}</b>`).replace('{g}', `<b>${o.g}</b>`); e.insertAdjacentHTML('beforeend', '<span class="wt"><i></i></span>'); this.bar = e.querySelector('.wt i'); this.wt = this.WAIT; e.classList.add('on'); $('meats').children[o.m].classList.add('want'); }
    /* お客さんが待ってくれる時間 */
    if (this.phase === 'order' && !this.pause) { this.wt -= dt; this.bar.style.width = clamp(this.wt / this.WAIT, 0, 1) * 100 + '%'; this.bar.parentElement.classList.toggle('low', this.wt < 5); if (this.wt <= 0) { this.n++; this.res.x++; this.combo = 0; this.hold = null; this.msg('時間切れ…', 'お客さんが帰ってしまった', 'x'); SND.beep('ng'); this.phase = 'out'; this.pt = 0; $('order').textContent = 'もういいです…'; } }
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
    this.on = false; this.hold = null; const good = this.res.s + this.res.p + this.res.g + this.res.o, base = good >= 3 ? 3300 : good >= 1 ? 2475 : 0, tot = Math.max(0, base + this.pay);   // 1人も成功しなければ基本給なし。給料は0円より下にはならない
    const nb = tot > S.jobBest && S.jobBest > 0; S.jobBest = Math.max(S.jobBest, tot); S.cash += tot; S.worked += tot; S.worktotal += tot; HALL.advance(180); S.hp = Math.max(0, S.hp - 30); LIFE.warn = LIFE.lv(); store(); SND.beep('cash');
    UI.modal('おつかれさま！', `<div class="big">+${fmt(tot)}<small>円</small></div><dl class="kv"><div><dt>基本給（3時間）</dt><dd>${fmt(base)}円</dd></div><div><dt>${this.pay < 0 ? 'ミスの差し引き' : 'ボーナス'}</dt><dd>${fmt(this.pay)}円</dd></div><div><dt>パーフェクト！</dt><dd>${this.res.s}人</dd></div><div><dt>上出来</dt><dd>${this.res.p}人</dd></div><div><dt>いい感じ／まあまあ</dt><dd>${this.res.g}／${this.res.o}人</dd></div><div><dt>まちがい</dt><dd>${this.res.x}人</dd></div><div><dt>最高連続</dt><dd>${this.maxc}人</dd></div></dl>${nb ? '<p class="gold">自己ベスト更新！</p>' : ''}<p class="sub">いまの時刻は ${timeStr(S.min)} ／ 体力は ${Math.ceil(S.hp)}（-30）</p>`, [['バイトを終える', () => UI.home()]], () => UI.home());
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
  modal(t, html, btns, onx) { SHEET.close(); if ($('tabs')) $('tabs').remove(); document.querySelector('.win').classList.remove('set'); $('mT').textContent = t; $('mB').innerHTML = html; const f = $('mF'); f.innerHTML = ''; (btns || []).forEach(([l, fn, c], i) => { const b = document.createElement('button'); b.textContent = l; b.className = c || (i === 0 ? 'pri' : ''); b.onclick = () => { SND.unlock(); SND.beep('ui'); if (fn && fn() === false) return; if (!b.dataset.keep && this.cur === tok) this.close(true); }; f.appendChild(b); }); f.style.display = btns && btns.length ? '' : 'none'; const tok = this.cur = {}; this.onx = onx || null; this.open = true; this.live = null; if (SEAT.br && SEAT.br.pause) SEAT.br.pause(true); $('modal').classList.add('on'); $('mB').scrollTop = 0; this.fade(); PLAYER.keys = {}; PLAYER.joy = PLAYER.look = null; PLAYER.jx = PLAYER.jy = 0; stick(null); },
  close(q) { if (!this.open) return; this.open = false; this.live = null; $('modal').classList.remove('on'); if (MODE === 'seat' && SEAT.br && !SEAT.busy) { if (SEAT.br.pause) SEAT.br.pause(false); try { $('machine').contentWindow.focus(); } catch (e) { /* 無視 */ } } const f = this.onx; this.onx = null; if (!q && f) f(); },
  fade() { const b = $('mB'), f = () => b.classList.toggle('more', b.scrollHeight - b.scrollTop - b.clientHeight > 8); b.onscroll = f; requestAnimationFrame(f); },
  /* 開いている台データを、台の動きに合わせて書きかえる */
  track(sig, html, bind) { this.live = { sig, html, bind, k: sig(), t: 0 }; },
  tick(dt) { const l = this.live; if (!this.open || !l || (l.t -= dt) > 0) return; l.t = .15; const k = l.sig(); if (k === l.k) return; l.k = k; const b = $('mB'), y = b.scrollTop, h = l.html(); if (h === null) return; b.innerHTML = h; b.scrollTop = y; if (l.bind) l.bind(); },
  toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), 2600); },
  tip(t) { const e = $('tip'); e.firstElementChild.textContent = t; e.classList.add('on'); clearTimeout(this.tp); this.tp = setTimeout(() => e.classList.remove('on'), 9000); },
  confirm(t, m, f) { this.modal(t, `<p class="ctr">${m}</p>`, [['はい', f], ['やめる', null, 'sec']]); },
  hud() { const set = (i, v) => { const e = $(i); if (e.textContent !== v) e.textContent = v; }; const t = timeStr(S.min); set('hDay', `${S.day}日目 ${dateStr(S.day)}`); set('hTime', t); set('hCash', fmt(S.cash)); set('hMedal', fmt(S.medal)); $('hAway').style.display = SEAT.away ? '' : 'none'; if (SEAT.away) set('hAwayN', String(SEAT.m.id)); set('hB4', fmt(S.b4)); set('hB1', fmt(S.b1)); $('hB4').parentElement.style.display = S.b4 ? '' : 'none'; $('hB1').parentElement.style.display = S.b1 ? '' : 'none'; $('hPrize').parentElement.style.display = S.prize ? '' : 'none'; set('hPrize', fmt(S.prize)); set('sTime', t); set('sCash', fmt(S.cash) + '円'); LIFE.show(); $('hTick').style.display = MORN.lock() ? '' : 'none'; if (MORN.lock()) { set('hTickN', String(MORN.k)); set('hTickI', S.min < OPEN ? '10:00 開店' : `いま${MORN.i}番`); } },

  /* ---- 1日のすごし方 ---- */
  home() {
    MORN.stop(); if (S.min <= OPEN) HALL.ms.forEach(m => { m.occ = null; WORLD.people.dirty = true; });   // 開店前の店内は無人
    LIFE.show(); MODE = 'home'; document.body.dataset.mode = 'home'; this.close(true); WORLD.drawBoard(); const late = S.min >= CLOSE - 15, jobNg = S.min > 1080; $('oDate').textContent = dateStr(S.day); $('oDay').textContent = `${S.day}日目`; $('oTime').textContent = timeStr(S.min); $('oCash').textContent = fmt(S.cash); const st = []; if (S.medal) st.push(`メダル ${fmt(S.medal)}枚`); if (S.b4) st.push(`4円玉 ${fmt(S.b4)}玉`); if (S.b1) st.push(`1円玉 ${fmt(S.b1)}玉`); if (S.prize) st.push(`特殊景品 ${fmt(S.prize)}円ぶん`); $('oStock').textContent = st.length ? '貯玉カード：' + st.join('・') : '';
    $('bHall').disabled = late; $('bHall').querySelector('small').textContent = late ? '本日の営業は終了しました' : S.min <= OPEN ? '朝の抽選に並ぶ ／ 10:00 開店' : '22:45 まで営業中'; $('bJob').disabled = jobNg; $('bJob').querySelector('small').textContent = jobNg ? '今日のシフトは終わり（18時まで）' : '3時間 3,300円〜\n体力 -30'; store();
  },
  /* 朝の抽選 */
  lottery() {
    return new Promise(ok => {
      const had = S.tick && S.tick.day === S.day, T = MORN.ticket(), ev = dayInfo(S.day), show = () => { const k = T.k, r = k / T.n; this.modal('朝の抽選', `<p class="ctr">あなたの入場番号は</p><div class="tkt"><small>入場整理券</small><b>${k}</b><span>番 ／ ${T.n}人中</span></div><p class="ctr">${r <= .2 ? '大当たり！ 狙い台はほぼ取れるよ' : r <= .5 ? 'なかなか良い番号。狙いを決めておこう' : r <= .8 ? 'まあまあ。第2候補も考えておこう' : 'かなり後ろ…。残った台から選ぼう'}</p><p class="sub ctr">10:00 に開店。番号順に入ります。</p>`, [['店の前に並ぶ', () => ok(true)], ['やめる', () => ok(false), 'sec']], () => ok(false)); };
      if (had) { show(); return; } this.modal('朝の抽選', `<p class="ctr">開店前のクロードに、<b>${T.n - 1}人</b>が並んでいる。<br>抽選で、店に入る順番が決まります。</p>${ev.show ? `<p class="gold">本日は「${ev.name}」！</p>` : ''}`, [['抽選を引く', () => { const t0 = performance.now(), f = $('mF'); f.style.display = 'none'; $('mB').innerHTML = '<p class="ctr">抽選中…</p><div class="tkt"><small>入場整理券</small><b id="tkN">-</b><span>番</span></div>'; const sp = () => { const e = $('tkN'); if (!e) { ok(false); return; } if (performance.now() - t0 > 1300) { SND.beep(T.k / T.n <= .5 ? 'perfect' : 'ok'); show(); return; } e.textContent = 1 + Math.floor(rnd() * T.n); SND.beep('tick'); setTimeout(sp, 70); }; sp(); return false; }], ['やめる', () => ok(false), 'sec']], () => ok(false));
    });
  },
  async enter() {
    const early = S.min <= OPEN; if (early && !await this.lottery()) return; this.close(true); if (early || !S.halls || S.rolled !== S.day) { HALL.roll(S.day); S.rolled = S.day; for (let t = OPEN; t < S.min; t += 1) HALL.step(1, t, S.day, true); } if (!early) HALL.fill(); WORLD.people.dirty = true; $('fade').classList.add('on'); await wait(320); await RYU.warm(); PLAYER.reset(); if (early) MORN.begin(); MODE = 'hall'; document.body.dataset.mode = 'hall'; this.hud(); $('fade').classList.remove('on'); if (!early) SND.beep('door'); else this.toast(MORN.k > 1 ? `${MORN.k}番目に並んだ。10:00 に開店！` : '先頭に並んだ！ 10:00 に開店！'); if (!S.seen.hall) { S.seen.hall = 1; setTimeout(() => this.tip(matchMedia('(pointer:coarse)').matches ? '左側をドラッグで歩く・右側をドラッグで見回す。台に近づくと「座る」が出るよ' : 'WASDで歩く・ドラッグで見回す・Eで決定。台に近づくと「座る」が出るよ'), 700); } },
  async goHome() {
    if (SEAT.away) { const m = SEAT.m; this.confirm('台を離席中です', `外へ出ると、${m.id}番台は手放すことになります。<br>メダルは手元に残ります。`, () => { SEAT.leave(true); setTimeout(() => this.goHome(), 0); }); return; }
    if (this.out) return; this.out = true; /* 帰る途中に、閉店の小窓などがもう一度出ないように */ store(); $('fade').classList.add('on'); await wait(320); PLAYER.reset(); this.home(); this.cl = this.out = false; $('fade').classList.remove('on'); },
  sleep() {
    const go = async () => { $('fade').classList.add('on'); await wait(400); if (S.rolled === S.day) { for (let t = S.min; t < CLOSE; t += 1) HALL.step(1, t, S.day, true); } else { HALL.roll(S.day); for (let t = OPEN; t < CLOSE; t += 2) HALL.step(2, t, S.day, true); } HALL.closeDay(S.day);
      const a = assets(), df = a - S.dayStart, pl = df - S.worked; S.log.unshift({ day: S.day, play: pl, work: S.worked, total: a }); S.log.length = Math.min(S.log.length, 60); S.best = Math.max(S.best, a); const w = S.worked; S.day++; S.min = MORNING; LIFE.warn = LIFE.lv(); S.dayStart = a; S.worked = 0; S.rolled = 0; HALL.acc = 0; this.home(); $('fade').classList.remove('on'); this.modal(`${S.day - 1}日目の結果`, `<div class="big ${pl >= 0 ? 'plus' : 'minus'}"><i>ホールの収支</i>${sgn(pl)}<small>円</small></div><dl class="kv"><div><dt>バイト代</dt><dd>+${fmt(w)}円</dd></div><div><dt>いまの資産（貯玉こみ）</dt><dd>${fmt(a)}円</dd></div></dl>`, [['新しい朝へ', null]]); };
    if (S.min < CLOSE - 60) this.confirm('今日はもう寝る？', `まだ ${timeStr(S.min)} です。次の日の朝9時まで進みます。<br>体力は回復せず、いまの <b>${Math.ceil(S.hp)}</b> のまま次の日へ。`, () => { go(); }); else go();
  },
  /* 閉店 */
  closing() { if (this.cl || this.out) return; this.cl = true; VEND.close(); if (SEAT.m) { if (SEAT.br && !SEAT.br.canLeave().ok) { this.cl = false; return; } SEAT.leave(true); } SND.beep('door'); this.modal('蛍の光…', '<p class="ctr">本日の営業は終了しました。<br>ご来店ありがとうございました！</p><p class="sub ctr">貯玉カードの中身は、次の日も使えます。</p>', [['店を出る', () => { this.cl = false; this.goHome(); }]], () => { this.cl = false; this.goHome(); }); },

  /* ---- 交換 ---- */
  counter() {
    const rows = [['medal', 'メダル', '枚', '4.7枚'], ['b4', '4円パチンコの玉', '玉', '25.5玉'], ['b1', '1円パチンコの玉', '玉', '102玉']].filter(r => S[r[0]] > 0); const tot = rows.reduce((a, r) => a + exYen(r[0], S[r[0]]), 0);
    if (!rows.length) { this.modal('景品カウンター', '<p class="ctr">「いらっしゃいませ！<br>メダルや玉を景品に交換できますよ」</p><p class="sub ctr">いまは持ちメダル・持ち玉がありません</p>', [['とじる', null]]); return; }
    this.modal('景品カウンター', `<p class="ctr">「ありがとうございます！ 特殊景品に交換しますね」</p><dl class="kv">${rows.map(r => `<div><dt>${r[1]} <b>${fmt(S[r[0]])}</b>${r[2]}<small>（100円＝${r[3]}）</small></dt><dd>${fmt(exYen(r[0], S[r[0]]))}円ぶん</dd></div>`).join('')}</dl><div class="big">${fmt(tot)}<small>円ぶん</small></div><p class="sub ctr">100円に満たない分はカードに残ります。景品は、店を出て右の<b>景品交換所</b>で現金にできます。</p>`, [['全部交換する', () => { if (tot <= 0) { this.toast('100円ぶんに足りません'); return; } for (const r of rows) { const k = r[0], y = exYen(k, S[k]); S[k] = Math.max(0, Math.floor(S[k] - y / 100 * EX[k] + 1e-6)); S.prize += y; } HALL.advance(2); this.hud(); store(); SND.beep('ok'); setTimeout(() => this.toast(`特殊景品（${fmt(tot)}円ぶん）を受け取った！ 外の交換所へ`), 50); }], ['やめる', null, 'sec']]);
  },
  exchange() { if (!S.prize) { this.modal('景品交換所', '<p class="ctr">「特殊景品を出してください」</p><p class="sub ctr">店内の景品カウンターで、メダルや玉を特殊景品に換えてから来よう</p>', [['とじる', null]]); return; } const y = S.prize; this.modal('景品交換所', `<p class="ctr">「はい、確認しました」</p><div class="big plus">${fmt(y)}<small>円</small></div>`, [['現金を受け取る', () => { S.cash += y; S.prize = 0; HALL.advance(1); this.hud(); store(); SND.beep('cash'); setTimeout(() => this.toast(`${fmt(y)}円を受け取った！`), 50); }], ['やめる', null, 'sec']]); },
  event() { const e = dayInfo(S.day); this.modal('クロードからのお知らせ', e.show ? `<p class="evc ${e.k}"><small>${dateStr(S.day)}</small><b>${e.name}</b><span>${e.text.replace('\n', '<br>')}</span></p><p class="sub ctr">${e.hint}</p>` : `<p class="ctr">今日のお知らせは、とくにありません。<br>ごゆっくりお楽しみください。</p>`, [['とじる', null]]); },

  /* ---- 台データ ---- */
  /* list: 台データ端末の一覧から開いた時（座るボタンは出さず、一覧へ戻れる） */
  machine(m, list) {
    const T = TYPES[m.type], sl = T.slot; const tile = (l, v, c) => `<div><small>${l}</small><b class="${c || ''}">${v}</b></div>`;
    const occ = !!m.occ, body = () => { const h = m.hist.slice(-10).reverse(); return `<div class="tiles">${sl ? tile('BB', m.bb, 'r') + tile('RB', m.rb, 'y') : tile('大当り', m.bb, 'r')}${tile('総回転', fmt(m.g))}${tile('スタート', m.since, 'g')}${sl ? tile('BB確率', m.bb ? '1/' + Math.round(m.g / m.bb) : '---') + tile('RB確率', m.rb ? '1/' + Math.round(m.g / m.rb) : '---') : ''}${tile('合成', probStr(m))}</div><div class="grw">${graphSVG(m.graph.concat([Math.round(m.diff)]), 300, 90)}</div>
      <h4>当たり履歴（新しい順）</h4><div class="hist">${h.length ? h.map(x => `<span class="${x.t}">${sl ? (x.t === 'BB' ? 'BB' : 'RB') : '当'}<b>${x.g}</b></span>`).join('') : '<em>まだありません</em>'}</div><h4>過去のデータ</h4><table><tr><th></th><th>${sl ? 'BB' : '大当り'}</th>${sl ? '<th>RB</th>' : ''}<th>総回転</th><th>差${sl ? '枚' : '玉'}</th></tr>${m.log.map((l, i) => `<tr><td>${i + 1}日前</td><td>${l.bb}</td>${sl ? `<td>${l.rb}</td>` : ''}<td>${fmt(l.g)}</td><td class="${l.diff >= 0 ? 'plus' : 'minus'}">${sgn(l.diff)}</td></tr>`).join('')}</table>`; };
    const wd = SEAT.word(m); this.modal(`${m.id}番台　${T.short}`, body(), list ? [['一覧へ戻る', () => { setTimeout(() => this.allData(list), 0); }], ['とじる', null, 'sec']] : MODE === 'hall' ? [[m.occ ? 'ほかのお客さんが遊技中' : wd[0] === '座る' ? 'この台に座る' : wd[0], () => { if (!wd[1]) return false; const near = Math.hypot(m.x + m.d * .9 - PLAYER.x, m.z - PLAYER.z) < 3.4; if (!near) { this.toast('台の近くまで行ってから座ろう'); return; } setTimeout(() => SEAT.go(m), 0); }, wd[1] ? 'pri' : 'dis'], ['とじる', null, 'sec']] : [['とじる', null]]);
    this.track(() => [m.bb, m.rb, m.g, m.since, !!m.occ].join(), () => { if (!!m.occ !== occ && MODE === 'hall') { this.machine(m, list); return null; } return body(); });
  },
  allData(tab) { tab = tab || 'aime'; const G = { aime: 'ネオアイム', gogo: 'ゴーゴー3', funky2: 'ファンキー2', god: 'ゴッド', ryu: '龍哮' }, l = HALL.ms.filter(m => tab === 'ryu' ? !TYPES[m.type].slot : m.type === tab), sl = tab !== 'ryu', body = () => `<div class="tabs">${Object.entries(G).map(([k, v]) => `<button data-k="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div><table class="all"><tr><th>台</th><th>${sl ? 'BB' : '大当り'}</th>${sl ? '<th>RB</th>' : ''}<th>総回転</th><th>合成</th><th>昨日</th></tr>${l.map(m => `<tr data-id="${m.id}"><td><b>${m.id}</b>${m.occ ? '<i>●</i>' : ''}</td><td>${m.bb}</td>${sl ? `<td>${m.rb}</td>` : ''}<td>${fmt(m.g)}</td><td>${probStr(m)}</td><td class="${(m.log[0] || { diff: 0 }).diff >= 0 ? 'plus' : 'minus'}">${sgn((m.log[0] || { diff: 0 }).diff)}</td></tr>`).join('')}</table><p class="sub">● は遊技中。行をタップすると、くわしいデータが見られます</p>`, bind = () => { $('mB').querySelectorAll('.tabs button').forEach(b => { b.onclick = () => this.allData(b.dataset.k); }); $('mB').querySelectorAll('tr[data-id]').forEach(r => { r.onclick = () => this.machine(HALL.by.get(+r.dataset.id), tab); }); }; this.modal('台データ端末', body(), [['とじる', null]]); bind(); this.track(() => l.map(m => [m.bb, m.rb, m.g, !!m.occ].join()).join(), body, bind); },

  /* ---- メニュー ---- */
  menu() {
    const h = MODE === 'hall', seat = MODE === 'seat' && SEAT.br, sl = seat && SEAT.br.kind === 'slot', L = [];
    if (seat) { L.push(['xSet', '設定'], ...(sl ? [['xM_help', 'リール配列・小役一覧'], ['xM_sound', 'サウンドルーム']] : [['xM_guide', '龍哮の遊び方'], ['xM_data', '龍哮の信頼度・出玉データ']]), ['xMine', 'この台のデータ'], ['xLog', '収支の記録'], ['xHow', 'パチライフの遊び方'], ['xLeave', '席を立つ']); }
    else L.push(...(h ? [['xHome', '今日は帰る（外へ）'], ['xData', '全台のデータ']] : []), ['xLog', '収支の記録'], ['xHow', '遊び方'], ['xSet', '設定'], ...(h ? [] : [['xNews', '更新履歴'], ['xTitle', 'タイトル画面へ']]));
    this.modal('メニュー', `<div class="list">${L.map(([i, t]) => `<button id="${i}">${t}</button>`).join('')}</div>`, [['とじる', null, 'sec']]);
    const F = { xHome: () => { this.close(true); this.goHome(); }, xData: () => this.allData(), xLog: () => this.log(), xHow: () => this.how(), xSet: () => this.settings(), xNews: () => this.news(), xTitle: () => { this.close(true); this.toTitle(); }, xMine: () => { SEAT.sync(); this.machine(SEAT.m); }, xLeave: () => { this.close(true); SEAT.ask(); } };
    for (const [i] of L) $(i).onclick = () => { SND.beep('ui'); if (F[i]) F[i](); else { this.close(true); SEAT.br.open(i.slice(3)); } };
  },
  log() { const p = S.log.reduce((a, l) => a + l.play, 0), w = S.log.reduce((a, l) => a + l.work, 0), g = [0]; S.log.slice().reverse().forEach(l => g.push(g[g.length - 1] + l.play)); this.modal('収支の記録', `<div class="tiles"><div><small>ホール収支（通算）</small><b class="${p >= 0 ? 'plus' : 'minus'}">${sgn(p)}</b></div><div><small>バイト代（通算）</small><b>${fmt(w)}</b></div><div><small>最高資産</small><b>${fmt(Math.max(S.best, assets()))}</b></div></div><div class="grw">${graphSVG(g, 300, 90)}</div><table><tr><th>日</th><th>ホール</th><th>バイト</th><th>資産</th></tr>${S.log.slice(0, 30).map(l => `<tr><td>${dateStr(l.day)}</td><td class="${l.play >= 0 ? 'plus' : 'minus'}">${sgn(l.play)}</td><td>${l.work ? '+' + fmt(l.work) : '-'}</td><td>${fmt(l.total)}</td></tr>`).join('') || '<tr><td colspan="4">まだ記録がありません</td></tr>'}</table>`, [['とじる', null]]); },
  how() { this.modal('遊び方', `<h4>目的</h4><p>バイトで軍資金を稼いで、ホール「クロード」で良い台を見つけよう。終わりのないエンドレスモードです。</p><h4>1日の流れ</h4><ul class="how"><li>朝9時に起きて、10時に開店、22:45に閉店。現実の3秒で、ゲームの1分が進みます</li><li>開店前に店へ行くと<b>朝の抽選</b>。自分の番号の所に並んで、番号順に入ります。若い番号ほど好きな台を取れます</li><li>バイトは1回3時間で、体力を30使う。終わってから店に行ってもOK</li><li>寝ると次の日。台の設定が入れかわります。<b>体力は回復せず</b>、前の日のまま</li></ul><h4>体力</h4><p>時間がたつと少しずつ減り、歩くと少し早く減ります。店内の<b>自動販売機</b>で飲み物を買って回復しよう（寝ても回復しません）。ゲージは50より下で黄色、20以下で赤。<b>0になるとゲームオーバー</b>で、最初からやり直しです。</p><h4>店内の操作</h4><ul class="how"><li><b>スマホ</b>：左側をドラッグで歩く／右側をドラッグで見回す／台をタップでデータ</li><li><b>PC</b>：WASD・矢印で歩く／ドラッグで見回す／<b>右クリックを押している間はズーム</b>／Eで決定／Escでメニュー</li></ul><h4>台選びのコツ</h4><ul class="how"><li><b>ジャグラー</b>は設定1〜6。高い設定ほど、とくに<b>RBが軽い</b></li><li><b>龍哮</b>は台ごとに釘がちがう。1,000円で何回まわるかを見よう</li><li>データランプ・台データ端末・過去3日のグラフがヒント</li><li>ときどき<b>来店・取材</b>などの日がある。当日の店の看板と、朝の抽選で分かります</li><li>お知らせがなくても、<b>日付</b>によっては期待できるらしい…</li></ul><h4>レート</h4><table><tr><th></th><th>貸出</th><th>交換</th></tr><tr><td>スロット</td><td>1,000円 46枚</td><td>4.7枚=100円</td></tr><tr><td>4円パチンコ</td><td>500円 125玉</td><td>25.5玉=100円</td></tr><tr><td>1円パチンコ</td><td>200円 200玉</td><td>102玉=100円</td></tr></table><h4>換金</h4><p>店内の<b>景品カウンター</b>で特殊景品に換えて、店の外の<b>景品交換所</b>で現金に。</p><p class="sub">ゲーム内のお金はすべて架空のもので、本物のお金は一切かかりません。</p>`, [['とじる', null]]); },
  /* ---- 設定：店・ジャグラー・龍哮をひとつにまとめた画面 ---- */
  /* only: 'vol' はジャグラーの音量だけ（台の♪ボタン） */
  settings(only) {
    const s = S.set, J = S.jug = Object.assign({}, JSET, S.jug), Y = S.ryu = Object.assign({}, RSET, S.ryu), kind = SEAT.br && !SEAT.away ? SEAT.br.kind : '';
    const rg = (o, k, t, a, b) => `<label class="row">${t}<input type="range" data-o="${o}" data-k="${k}" min="${a || 0}" max="${b || 100}" value="${Math.round({ s, j: J, y: Y }[o][k] * 100)}"></label>`, ck = (o, k, t, n) => `<label class="row"><span>${t}${n ? `<small>${n}</small>` : ''}</span><input type="checkbox" data-o="${o}" data-k="${k}" ${{ s, j: J, y: Y }[o][k] ? 'checked' : ''}></label>`;
    const vol = `${ck('j', 'bgmOn', 'BGM')}${rg('j', 'bgmVol', 'BGMの音量')}${ck('j', 'seOn', '効果音')}${rg('j', 'seVol', '効果音の音量')}`, sec = (t, h) => `<section><h4>${t}</h4>${h}</section>`, wide = only !== 'vol';
    const P = [['gen', '一般', sec('音', rg('s', 'mus', 'BGM') + rg('s', 'bgm', '店内の音') + rg('s', 'se', '効果音')) + sec('店内アナウンス', ck('s', 'pa', 'アナウンスを流す', 'スマホやブラウザの読み上げ機能で話します') + rg('s', 'paVol', 'アナウンスの音量')) + sec('視点', rg('s', 'sens', '見回す速さ', 40, 220) + ck('s', 'invert', '上下の視点を逆にする')) + sec('画面（店内・龍哮 共通）', `<div class="row">画質<span class="seg" id="sQ">${[['auto', '自動'], ['high', '高'], ['mid', '中'], ['low', '軽い']].map(q => `<button data-q="${q[0]}" class="${s.quality === q[0] ? 'on' : ''}">${q[1]}</button>`).join('')}</span></div>`)],
      ['slot', 'ジャグラー', sec('音', vol) + sec('遊び方', ck('j', 'autoStopPeka', 'ペカったらオートを止める', 'オート中にGOGO!CHANCEが光ったら、自分で打てるようにオートを切ります') + ck('j', 'autoCredit', '貸出でクレジットに自動で入れる', 'オフの時は、投入口（PCはEnter）で入れます') + ck('j', 'gogo1Bet', 'GOGO!CHANCE中は1枚掛けにする', '光っている間は、MAX BETでも1枚だけ入ります') + ck('j', 'easyLever', '簡単レバーモード', 'メダルを掛ける前にレバーを引くと、MAX BETもまとめてやります') + ck('j', 'msgBarOn', 'メッセージの帯を出す') + '<div class="row"><span>はじめての案内<small>押す順番を、丸と矢印で教えます</small></span><span class="seg"><button id="sGuide">もう一度見る</button></span></div>')],
      ['pachi', '龍哮', sec('音', rg('y', 'bgm', 'BGMの音量') + rg('y', 'se', '効果音の音量')) + sec('遊び方', '<div class="row"><span>はじめての案内<small>押す順番と見る所を、丸と矢印で教えます</small></span><span class="seg"><button id="sGuideR">もう一度見る</button></span></div>') + sec('演出', ck('y', 'zoom', 'リーチ中に液晶を拡大', '熱い場面で液晶に近づきます') + ck('y', 'senbare', '先雷カスタム', '入賞した瞬間に光と音で知らせます') + ck('y', 'reba', '振動', '対応しているスマホだけ') + ck('y', 'flash', '強いフラッシュ', 'まぶしい時はオフにしてください'))]];
    const cur = P.some(p => p[0] === kind) ? kind : this.tabN || 'gen';
    this.modal(wide ? '設定' : 'ジャグラーの音量', wide ? P.map(p => `<div class="pane" data-p="${p[0]}">${p[2]}</div>`).join('') : vol, [['とじる', null]]);
    if (wide) { const w = document.querySelector('.win'), t = document.createElement('div'); w.classList.add('set'); t.id = 'tabs'; t.innerHTML = P.map(p => `<button data-t="${p[0]}">${p[1]}</button>`).join(''); w.insertBefore(t, $('mB')); const show = (k) => { if (!kind) this.tabN = k; t.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === k)); $('mB').querySelectorAll('.pane').forEach(e => e.classList.toggle('on', e.dataset.p === k)); $('mB').scrollTop = 0; this.fade(); }; t.querySelectorAll('button').forEach(b => { b.onclick = () => { SND.beep('ui'); show(b.dataset.t); }; }); show(cur); }
    /* 座っている台には、その場で反映する */
    const send = (o, k, end) => { const b = SEAT.br; if (o === 's') SND.vol(); else if (b && b.apply && (o === 'j') === (b.kind === 'slot')) b.apply(o === 'j' ? J : Y, k, end); };
    $('mB').querySelectorAll('input[data-k]').forEach(e => { const O = { s, j: J, y: Y }[e.dataset.o], k = e.dataset.k, rng = e.type === 'range', set = (end) => { O[k] = rng ? e.value / 100 : e.checked; send(e.dataset.o, k, end); }; e.oninput = () => set(false); e.onchange = () => { set(true); store(); if (e.dataset.o === 's' && k === 'se') SND.beep('ok'); if (k === 'pa' && !e.checked) PA.stop(); if (k === 'paVol') PA.chime(true); }; });
    if ($('sGuide')) $('sGuide').onclick = () => { SND.beep('ui'); S.guide = 0; store(); const b = SEAT.br; if (b && !SEAT.away && b.kind === 'slot') { this.close(true); b.guide(); } else this.toast('次にジャグラーに座った時に出ます'); };
    if ($('sGuideR')) $('sGuideR').onclick = () => { SND.beep('ui'); S.guideR = 0; store(); const b = SEAT.br; if (b && !SEAT.away && b.kind === 'pachi') { this.close(true); b.guide(); } else this.toast('次に龍哮に座った時に出ます'); };
    if ($('sQ')) $('sQ').querySelectorAll('button').forEach(b => { b.onclick = () => { s.quality = b.dataset.q; WORLD.setQuality(); if (SEAT.br && SEAT.br.quality) SEAT.br.quality(s.quality); $('sQ').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); store(); }; });
  },
  /* 今日の店の中を、いまの時刻まで進めておく */
  fill() { if (S.rolled !== S.day) { const k = S.min; HALL.roll(S.day); S.rolled = S.day; for (let t = OPEN; t < k; t++) HALL.step(1, t, S.day, true); HALL.step(.5, Math.max(k, OPEN + 1), S.day); } WORLD.people.dirty = true; },
  restart() { S = Object.assign(freshSave(), { set: S.set, jug: S.jug, ryu: S.ryu, guide: S.guide, guideR: S.guideR }); HALL.wipe(); HALL.prehistory(); S.rolled = 0; WORLD.drawBoard(); this.fill(); },
  news() { this.modal('更新履歴', '<h4>v1.22.3</h4><ul class="how"><li>スマホで龍哮の席を立つ時の暗転を、ふわっと暗くなって明るくなる形に</li></ul><h4>v1.22.2</h4><ul class="how"><li>龍哮に座る時に、画面が長く止まるのを軽減</li><li>PCで、龍哮に座ってから曲が鳴り始めるまでを速くしました</li></ul><h4>v1.22.1</h4><ul class="how"><li>PCで、龍哮の席を立った時の暗転をなくして、止まる時間を短くしました</li></ul><h4>v1.22.0</h4><ul class="how"><li>龍哮にも、はじめての案内を追加。押す場所と見る所を丸と矢印で教えます（PUSH・大当り・RUSHは、初めての時に一言。設定の龍哮から、もう一度見られます）</li></ul><h4>v1.21.0</h4><ul class="how"><li>龍哮の席を立つ時にブラウザが落ちることがある不具合への対策（立つ時に少し暗転します）</li><li>龍哮を打っている間、ほかのお客さんの台が止まっていたのを修正</li></ul><h4>v1.20.0</h4><ul class="how"><li>店内を歩いていると一瞬止まることがある不具合を修正</li><li>空いている台にお客さんが座らなくなっていたのを修正</li><li>1度閉店まで遊ぶと、次の日から閉店時間になっても閉店しないことがあるのを修正</li><li>お客さんのゴッドジャグラーで、S-ZONEが正しく動かず、データがおかしくなることがあるのを修正</li></ul><h4>v1.19.0</h4><ul class="how"><li>台に座ってから画面が出るまでを速くした</li><li>龍哮に座るとブラウザが再読み込みすることがある不具合への対策（使うメモリを減らした）</li></ul><h4>v1.18.0</h4><ul class="how"><li>遊技・スペック説明の打ち方を元の形に戻し、リール配列はメニューの「リール配列・小役一覧」に</li><li>台の小窓の見た目を、店のメニューにそろえた</li></ul><h4>v1.17.0</h4><ul class="how"><li>ジャグラー3機種のブドウ確率を、解析の推定値に変更</li><li>遊技・スペック説明を1画面で全部見られるように。リール配列を追加し、出玉率はメーカーの予測値に</li><li>ゴッドの追加ゲームが、お客さんの台データでも続くように</li></ul><h4>v1.16.0</h4><ul class="how"><li>台に「遊技・スペック説明」ボタンを追加（全機種）。押すと、その台の説明の紙が見られます</li></ul><h4>v1.15.1</h4><ul class="how"><li>精肉店のバイトは、始めるたびに遊び方を表示するように</li></ul><h4>v1.15.0</h4><ul class="how"><li>はじめてジャグラーに座ると、押す場所と順番を丸と矢印で案内（ジャグラーの設定から、もう一度見られます）</li><li>台の中のデータの、BB・RB・スタートの数字の大きさをそろえました</li></ul><h4>v1.14.1</h4><ul class="how"><li>スマホの横画面で、ジャグラーのスタート回転数が3桁・4桁になると枠からはみ出るのを修正</li><li>ジャグラーのCREDITボタンは、台にメダルが入っていれば押せるように。長押しでCREDITとBETの両方を払い出します</li></ul><h4>v1.14.0</h4><ul class="how"><li>ジャグラーは、席を立ってもBETとCREDITのメダルが台に残るように。忘れたままだと、次に座ったお客さんが使います（閉店と、店を出る時に手放した台のぶんは手元に戻ります）</li><li>ジャグラーの回転数は、3枚で1回転に（1枚掛けなら3回、2枚掛けなら2〜3回目で1回転）</li><li>台の上のデータカウンターは、左に折れ線グラフ、右に当たり履歴</li><li>ゴーゴージャグラー3で、CREDITの払い出し音が鳴らなかったのを修正</li><li>お客さんの歩く速さを少し速く</li></ul><h4>v1.13.0</h4><ul class="how"><li>ホーム画面のメニューに「タイトル画面へ」を追加</li><li>店内の「BIG・REG」の表示を「BB・RB」に変更</li><li>台の上のデータカウンターを見やすく変更。機種名は正式な名前、合成確率は小数第1位まで、差枚の折れ線は赤い線と1000枚ごとの目盛り（最大±5000枚）、当たり履歴はグラフの下に3回分</li><li>ジャグラーのボーナス中は、データカウンターの当たっている方の数字（BBかRB）が点滅</li><li>店内アナウンスの内容を入れ替え。声を大きくし、流れている間は店内の音を少し下げます。設定でアナウンスの音量を変えられます</li><li>打っている人、台を選んで歩く人、朝の列に並ぶ人を増やしました</li></ul><h4>v1.12.0</h4><ul class="how"><li>朝の抽選のあと、自分も番号の所に並んで、列と一緒に入店するように</li><li>台の上のデータカウンターを見やすく。BIG・REG・合成確率・スタート・総回転と、折れ線グラフ・当たり履歴3回を交互に表示</li><li>PCのジャグラーは、左に大きな台、右に差枚のグラフと確率などのデータを表示</li><li>PCは、右クリックを押している間ズーム</li><li>ペカると、近くのお客さんの一部がそちらを見るように</li><li>お客さんは、ボーナス後100G以内で空いたジャグラーや、REGの多い台をねらって座るように</li><li>店内アナウンスを追加（設定でオフにできます）</li><li>外にいても店内の音がもれて聞こえ、ドアが開くと大きくなるように</li><li>バイトに「パーフェクト！」（1gもちがわないと+200円）を追加。「ぴったり」は「上出来」に。お客さんが待つのは12秒まで</li><li>寝ても体力は回復しないように。ゲージの色は50と20で変わります</li><li>大当り中の龍哮に近づくと、ちがう数字が表示されることがあるのを修正</li></ul><h4>v1.11.1</h4><ul class="how"><li>店内のざわめきを、前の音に戻しました</li></ul><h4>v1.11.0</h4><ul class="how"><li>タイトルを「つづきから」と「はじめから」に。設定の「最初からやり直す」はなくなりました</li><li>設定を一般・ジャグラー・龍哮のタブに分けて、横長の画面では横に広く</li><li>タイトル・ホーム・バイト中にBGMを追加</li><li>店内のざわめきを、玉の流れる音や話し声が聞こえる音に作り直し</li><li>お店の横の壁や屋根、となりの建物、通りの続きを追加</li></ul><h4>v1.10.0</h4><ul class="how"><li>時計・体力・お金・ボタンなどの表示を、全体に大きく見やすく</li><li>PCのホーム画面は、右にボタン、左から中央にお店が映るように</li><li>機種の日をやめて、演者の来店・雑誌の取材・実戦ライター・店長おすすめの日を追加</li><li>予定の表示はなくなり、当日の看板と朝の抽選で分かるように</li></ul><h4>v1.9.0</h4><ul class="how"><li>体力を追加。時間や移動、バイトで減り、0になるとゲームオーバー</li><li>自動販売機を作り直し。27本の見本の下のボタンで、飲み物を買えます（売り切れもあり）</li><li>開店前に行くと朝の抽選。10時に番号順で入店し、お客さんも列から入ってきます</li><li>ゲームの1分が現実の3秒に</li><li>お手洗いの間も、ほかの台の回転数・当たり・お客さんの入れかわりが進むように</li><li>バイトは1回3時間・時給1,100円。お客さんは1人15秒まで待ちます</li><li>台データ端末は、画面を直接タップで開くように</li></ul><h4>v1.8.0</h4><ul class="how"><li>歩いているお客さんが、選んだ台に座るように。ハマった人は席を立って、別の台を探したり帰ったりします</li><li>お客さんが店に出入りし、店の前の道も人が通るように</li><li>お客さんが集まってぐるぐる回り続けるのを修正</li><li>ジャグラーの音量をそろえて、店内で遠くからも聞こえるように</li><li>精肉店のバイトを1回1時間・時給1,200円・60秒に変更。ミスの差し引きも追加</li></ul><h4>v1.7.0</h4><ul class="how"><li>ジャグラーの設定に「ペカったらオートを止める」を追加</li><li>♪ボタンは、ジャグラーの音量だけを表示</li><li>ボーナス中に、投入口から1枚だけ入れてレバーが引けるのを修正</li><li>このゲームではジャグラーのミッションを廃止</li></ul><h4>v1.6.0</h4><ul class="how"><li>一時離席中の台は、データカウンターに「一時離席中」と表示</li><li>スマホで、メニューなどのボタンが反応しない時があるのを修正</li><li>ジャグラーを打っている時も、後ろのお客さんや台が動くように</li><li>横画面のジャグラーを中央に寄せて、カメラの穴と重ならないように</li><li>縦画面の上がぼやけるのを対策</li><li>メニューボタンをピンクに統一、まわりの音を少し小さく</li></ul><h4>v1.5.0</h4><ul class="how"><li>ジャグラーに「一時離席」を追加。台を取ったまま店内を歩けます（ほかの台では遊べません）</li><li>台を見ながら歩いて探すお客さんが3人増え、そのぶんジャグラーで打つ人を減らしました</li><li>スマホで、メニューが指を離すと閉じてしまうのを修正</li><li>スマホの横画面で「席を立つ」が反応しにくいのを対策</li><li>打っている時のまわりの音を小さく</li></ul><h4>v1.4.0</h4><ul class="how"><li>全部の台のデータが、どれだけ離れていてもリアルタイムで1ずつ増えるように</li><li>スタートは、ボーナスが終わった時に0へ戻るように</li><li>お客さんの人数を少し減らしました</li><li>ジャグラーで財布の金額が点滅していたのを修正</li><li>ジャグラーと龍哮の設定を、パチライフの設定にまとめました</li><li>ジャグラーと、打っている時のまわりの音を大きく（まわりの台の本当の音が聞こえます）</li><li>天井のふちのチラつき、床の帯、服のしわや柄、向かいの街、龍哮の横画面の見た目を改善</li></ul><h4>v1.3.0</h4><ul class="how"><li>龍哮：ステージで玉がよく揺れて、左・中・右に落ちるように</li><li>龍哮：釘の跳ね返りを少し強く（釘も調整）</li><li>龍哮：リーチが外れたら曲が元に戻るように</li><li>お客さんもペカったら1枚掛けに（3枚のままの人もいる）</li><li>着席中の店内の音を少し大きく</li></ul><h4>v1.2.0</h4><ul class="how"><li>ボーナス中の枚数表示が14枚多かったのを修正</li><li>ペカっただけで「大当り中」になるのを修正（7が揃ってから）</li><li>たまに固まる不具合を修正</li><li>近づいてもお客さんが消えないように</li><li>第3停止ボタンをネジネジしてペカを楽しむお客さんが登場</li><li>歩いている時のペカの音を少し大きく</li></ul><h4>v1.1.1</h4><ul class="how"><li>店内のざわめきを少し小さく（台の音が聞き取りやすく）</li></ul><h4>v1.1.0</h4><ul class="how"><li>お客さんの台が、自分で打つ台と同じ動き・演出・音で動くように</li><li>お客さんの手が、レバーやボタン、ハンドルを本当に操作するように</li><li>近くの台の音を大きく</li><li>PCで席を立ったあと動けなくなる不具合を修正</li></ul><h4>v1.0.0</h4><ul class="how"><li>ホール「クロード」グランドオープン！</li><li>ジャグラー4機種40台＋e 龍哮10台</li><li>精肉店のバイト、イベント日、台データ、景品交換</li></ul>', [['とじる', null]]); }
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
const fixView = () => { fitMachine(); const h = innerHeight; document.documentElement.style.setProperty('--vh', h + 'px'); window.scrollTo(0, 0); if (WORLD.R) { WORLD.resize(); SEAT.rt = 1; } if (JOB.im.l) JOB.layout(); if (UI.open) UI.fade(); };
let fvT = []; const refit = () => { fvT.forEach(clearTimeout); fixView(); fvT = [120, 350, 800].map(t => setTimeout(fixView, t)); };
async function boot() {
  const had = loadSave(); fixView(); const msg = (t) => { $('ldM').textContent = t; }, bar = (p) => { $('ldB').style.width = (p * 100).toFixed(1) + '%'; };
  /* PCなど大きい画面では、文字とボタンをまとめて大きくする（スマホは1倍） */
  const scale = () => { const W = innerWidth, H = innerHeight, u = W >= 900 && H >= 560 ? clamp(Math.min(W / 1380, H / 690), 1, 3) : 1; document.documentElement.style.setProperty('--ui', u.toFixed(3)); }; scale(); addEventListener('resize', scale);
  addEventListener('resize', refit); addEventListener('orientationchange', refit); if (window.visualViewport) visualViewport.addEventListener('resize', refit);
  document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault(), { passive: false }); document.addEventListener('touchmove', e => { if (e.touches.length > 1 || !(e.target.closest && e.target.closest('.scr, input[type=range]'))) e.preventDefault(); }, { passive: false }); let lt = 0; document.addEventListener('touchend', e => { const n = Date.now(); if (n - lt < 320 && !(e.target.closest && e.target.closest('button, input, a, label, tr'))) e.preventDefault(); lt = n; }, { passive: false });
  try {
    msg('お店の準備をしています'); const mf = await (await fetch('./assets/manifest.json', { cache: 'no-cache' })).json(); await ASSETS.open(mf.v); await ASSETS.all(mf.files, mf.total, (p) => { bar(p * .86); msg(`素材をダウンロード中 ${Math.round(p * mf.total / 1048576)} / ${Math.round(mf.total / 1048576)}MB`); });
    await Promise.race([Promise.all(['40px "Dela Gothic One"', 'bold 20px DSEG', 'bold 20px Oswald'].map(f => document.fonts.load(f, 'クロド0123開'))), wait(4000)]);
    const L = JSON.parse(await (await ASSETS.get('./assets/hall/layout.json')).text()); HALL.init(L); if (!(had && HALL.restore(S.halls))) { HALL.prehistory(); S.rolled = 0; }
    let q = .88; await WORLD.build((t) => { msg(t); bar(q += .025); }); bar(1);
  } catch (e) { console.error(e); msg('起動できませんでした：' + (e && e.message || e)); $('ldR').style.display = ''; return; }
  bindPlayer(); bindJob(); const clk = (i, f) => { $(i).addEventListener('click', () => { SND.unlock(); SND.beep('ui'); f(); }); };
  const begin = () => { S.begun = 1; store(); $('title').classList.add('off'); UI.home(); }; let has = had && !!(S.begun || S.day > 1 || S.min > MORNING || S.worktotal);
  /* タイトル画面を出す（起動した時と、ホーム画面のメニューから戻る時） */
  const showTitle = () => { $('btnCont').disabled = !has; $('title').classList.toggle('has', has); $('tSub').textContent = has ? `${S.day}日目 ／ 所持金 ${fmt(S.cash)}円` : ''; MODE = 'title'; document.body.dataset.mode = 'title'; WORLD.drawBoard(); UI.fill(); };
  UI.toTitle = async () => { $('fade').classList.add('on'); await wait(320); has = true; store(); PLAYER.reset(); showTitle(); $('title').classList.remove('off'); $('fade').classList.remove('on'); };
  /* はじめから：データがある時は、確かめてから上書きする。音や操作の設定は残す */
  clk('btnCont', () => { if (has) begin(); }); clk('btnNew', () => { if (!has) { begin(); return; } UI.modal('はじめからやり直しますか？', `<p class="ctr warn">いまのデータは<b>上書きされて、元に戻せません</b></p><div class="big">${S.day}<small>日目</small>　${fmt(S.cash)}<small>円</small></div><p class="ctr sub">音量などの設定は、そのまま残ります</p>`, [['上書きしてはじめる', () => { UI.restart(); begin(); }, 'danger'], ['やめる', null, 'sec']]); }); clk('bHall', () => UI.enter());   /* 店内のタップで小窓が開いた直後、指を離した時のクリックが小窓の中身に当たらないようにする */
  $('modal').addEventListener('click', (e) => { if (performance.now() - (UI.tapT || -1e9) < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
  clk('bJob', () => { if (S.hp > 30) JOB.start(); else UI.confirm('体力が足りない…', 'バイトは体力を30使います。<br>このまま働くと<b>ゲームオーバー</b>になります。それでも行く？', () => { JOB.start(); }); }); clk('bSleep', () => UI.sleep()); clk('bMenu', () => UI.menu()); clk('hMenu', () => UI.menu()); clk('tHow', () => UI.how()); clk('tSet', () => UI.settings()); clk('tNews', () => UI.news()); clk('mX', () => UI.close()); clk('pA', () => FOCUS.act()); clk('pB', () => { if (FOCUS.cur && FOCUS.cur.m) UI.machine(FOCUS.cur.m); }); clk('btnLeave', () => SEAT.ask()); clk('btnSData', () => { if (SEAT.m) { SEAT.sync(); UI.machine(SEAT.m); } }); clk('btnUpd', () => UPDATE.go()); $('tip').addEventListener('click', () => $('tip').classList.remove('on')); $('ldR').onclick = () => location.reload();
  clk('btnAuto', () => { const b = SEAT.br; if (!b || !b.auto) return; const n = b.autoOn, nx = n === 0 ? 1 : n === 1 ? 2 : n === 2 ? 3 : n === 3 ? 5 : 0; b.auto(nx); SEAT.label(); }); /* 小窓の外側をタップで閉じる。開く前から置いていた指を離しただけの時は閉じない */ let bd = false; $('modal').addEventListener('pointerdown', (e) => { bd = e.target === $('modal'); }); $('modal').addEventListener('click', (e) => { if (bd && e.target === $('modal')) UI.close(); bd = false; });
  tapFix(document, 'button, tr[data-id]');
  document.addEventListener('pointerdown', () => SND.unlock(), { passive: true }); document.addEventListener('touchend', () => SND.unlock(), { passive: true });
  const back = () => { if (document.hidden) { store(); if (SND.ctx) SND.ctx.suspend().catch(() => {}); } else { last = performance.now(); if (SND.ctx) SND.ctx.resume().catch(() => {}); if (SEAT.br && !SEAT.away) SEAT.br.resume(); refit(); UPDATE.check(); } }; document.addEventListener('visibilitychange', back); addEventListener('pagehide', store);
  $('tVer').textContent = 'v' + APP_VERSION; showTitle(); $('loading').classList.add('off'); setTimeout(() => $('loading').remove(), 800); UPDATE.check(); last = performance.now(); requestAnimationFrame(loop);
}
function loop(t) {
  requestAnimationFrame(loop); let dt = (t - last) / 1000; last = t; if (!(dt > 0)) return; const rt = Math.min(dt, 1); dt = Math.min(dt, .1); UI.tick(dt); uni.time.value += dt; uni.day.value = MODE === 'title' ? 0 : WORLD.dayLight(); SND.update(dt); PA.update(dt); if (MODE === 'job') { JOB.update(dt); return; }
  if (MODE === 'hall' && S.min >= CLOSE && !UI.cl) UI.closing(); if (MODE === 'seat' && S.min >= CLOSE && SEAT.br && !UI.cl) UI.closing();
  LIFE.check();
  /* 時計：現実の3秒で1分。小窓を開いている間は止まる。歩いている間は、体力が少し早く減る */
  if (!UI.open && !UI.wc && !UI.out && !LIFE.dead && (MODE === 'hall' || MODE === 'seat' && SEAT.br && !SEAT.busy)) { const m = rt * RATE; HALL.advance(m); if (!(MORN.hold() && S.hp <= 5)) LIFE.drain(m, MODE === 'hall' && !VEND.on && PLAYER.v > .2 ? 1.35 : 1); }
  if (MODE === 'seat' && (HALL.hu = (HALL.hu || 0) - dt) < 0) { HALL.hu = .5; UI.hud(); }
  if (MODE === 'hall') { if (VEND.on) { if (!UI.open) VEND.update(dt); } else if (!UI.open) { PLAYER.update(dt); if (MORN.hold()) FOCUS.set(null); else FOCUS.update(dt); } if ((HALL.hu = (HALL.hu || 0) - dt) < 0) { HALL.hu = .3; UI.hud(); } }
  /* 台の準備を待つ間（目線が台の前に着いた後）は、店内の描き直しを減らして、読み込みに力を回す。
     龍哮は着席中に店内が見えないので、描き直しを止める。スマホ・タブレットは、店の画像と描画用のメモリもいったん返す（再読み込み対策） */
  { const seat = MODE === 'seat' && SEAT.m, pachi = seat && !TYPES[SEAT.m.type].slot, load = seat && SEAT.busy && !SEAT.br && SEAT.cam && SEAT.cam.t >= 1;
    if (pachi && (load || SEAT.freed || !SEAT.busy && SEAT.br)) { if (LOWMEM && !SEAT.freed) { SEAT.freed = true; WORLD.dropGpu(); } /* 描かないだけで、ほかの台は動かし続ける */ if (!SEAT.busy && SEAT.br) try { CROWD.update(dt); } catch (e) { console.warn(e); } return; }
    if (!pachi && SEAT.freed) { if (!WORLD.restore(dt)) return; SEAT.freed = false; WORLD.fps.cool = 3; }
    if (load) { WORLD.fps.cool = 2; if ((SEAT.wt += dt) < .25) return; dt = Math.min(SEAT.wt, .25); SEAT.wt = 0; } }
  try { CROWD.update(dt); } catch (e) { console.warn(e); }
  /* 座っている間、後ろの店内は台に力を回すため控えめに。ジャグラー：1秒に12コマまで（重い端末ではさらに減らす）。龍哮：後ろが見えないので止め絵 */
  let sit = false; if (MODE === 'seat') { SEAT.label(); SEAT.camUpdate(dt); sit = SEAT.blur > 0 && !SEAT.busy && !!SEAT.br; }
  if (sit && SEAT.br.kind === 'slot') { SEAT.rt += dt; /* 後ろを描いた直後のコマが、描かないコマよりどれだけ遅れたか */ if (SEAT.dr) SEAT.da = lerp(SEAT.da, dt, .2); else SEAT.dn = lerp(SEAT.dn, dt, .1); SEAT.dr = false; if (WORLD.low && SEAT.rt < SEAT.gap) return; SEAT.dr = true; WORLD.setLow(true); dt = Math.min(SEAT.rt, .25); SEAT.rt = 0; } else { WORLD.setLow(false); if (sit) { if (frozen > 2) return; frozen++; } else frozen = 0; } const t0 = performance.now();
  const C = WORLD.cam, port = innerWidth < innerHeight; let fv = port ? 74 : 60, wide = false;
  if (MODE === 'title') { const a = uni.time.value * .10; fv = port ? 66 : 52; C.position.set(-1.9 + Math.sin(a) * .22, 1.42 + Math.sin(a * .7) * .05, 4.6 - (Math.sin(a * .5) * .5 + .5) * 2.2); C.rotation.set(-.03, Math.sin(a * .8) * .10, 0, 'YXZ'); }
  else if (MODE === 'home') { const a = uni.time.value * .07; wide = !port && innerHeight > 520; fv = port ? 78 : wide ? Math.min(80, Math.atan(.577 * Math.max(1, 2.116 * innerHeight / innerWidth)) * 360 / Math.PI) : 56; C.position.set((port ? .5 : 2.6) + Math.sin(a) * .5, 1.6, port ? 17.6 : wide ? 17.4 : 16.6); C.rotation.set(port ? .02 : .10, Math.sin(a) * .03 + (port ? 0 : .16), 0, 'YXZ'); }
  { const sh = wide ? Math.round(innerWidth * .13) : 0, key = sh ? `${innerWidth}x${innerHeight}` : ''; if (key !== WORLD.shK) { WORLD.shK = key; if (sh) C.setViewOffset(innerWidth, innerHeight, sh, 0, innerWidth, innerHeight); else C.clearViewOffset(); } }
  if (MODE !== 'hall' || UI.open) PLAYER.zoom = false; if (PLAYER.zoom) fv *= .40;
  if (Math.abs(C.fov - fv) > .1) { C.fov = lerp(C.fov, fv, MODE === 'hall' ? 1 - Math.exp(-dt * 11) : 1); C.updateProjectionMatrix(); }
  if (WORLD.people.dirty) WORLD.seatPeople(); const D = WORLD.L.door, me = MODE === 'hall' && Math.abs(PLAYER.z - D.z) < 2.3 && PLAYER.x > D.x0 - 1 && PLAYER.x < D.x1 + 1, near = (me && !MORN.lock() || WORLD.atDoor()) && (S.min >= OPEN || MODE === 'title'), dk = WORLD.doorK; WORLD.doorK = clamp(dk + (near ? dt * 2.2 : -dt * 1.6), 0, 1); { const g = me && !MORN.lock(); if (g && !WORLD.meD) SND.beep('door'); WORLD.meD = g; } if (dk !== WORLD.doorK) WORLD.dr.forEach(p => { p.position.x = p.userData.x + p.userData.s * smooth(WORLD.doorK) * (WORLD.doorW - .1); });
  WORLD.anim(dt, uni.time.value); WORLD.walkers(dt, MODE === 'hall' ? PLAYER.x : 99, PLAYER.z); WORLD.updateLamps(); GAZE.update(dt); WORLD.render(MODE === 'seat' && !SEAT.busy ? WORLD.low ? .5 : 1 : 0); if (WORLD.low) { SEAT.gap = lerp(SEAT.gap, clamp(Math.max((performance.now() - t0) * .009, (SEAT.da - SEAT.dn) * 8), .08, .6), .15); WORLD.fps.cool = 2; } else if (MODE !== 'title') WORLD.watch(dt); else WORLD.fps.cool = 2;
}
window.__PL = { get S() { return S; }, CROWD, Jug, RYU, HALL, WORLD, PLAYER, UI, SEAT, JOB, FOCUS, SND, PA, GAZE, VEND, LIFE, MORN, dayInfo, uni, get mode() { return MODE; }, set mode(v) { MODE = v; document.body.dataset.mode = v; }, dayInfo };
boot();
