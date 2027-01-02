/* 店「クロード」と e 龍哮 をつなぐ */
(() => {
  'use strict';
  const H = window.HALL, info = H.seatInfo(), { App, Save } = window.RY, $ = (id) => document.getElementById(id);
  H.tapFix(document, 'button');
  const R = info.rate === 1 ? { yen: 1, cost: 200, balls: 200 } : { yen: 4, cost: 500, balls: 125 };
  App.yen = R.yen;
  /* 席を立つ時に、画像用のキャンバスをすぐ手放せるように覚えておく（iPhoneは、閉じたページのぶんをなかなか空けないことがある） */
  const made = [], _ce = document.createElement.bind(document); document.createElement = (t, o) => { const e = _ce(t, o); if (String(t).toLowerCase() === 'canvas') made.push(e); return e; };
  /* 店用の釘：渋い=約12回・普通=約15回・甘い=約18回（1,000円あたり） */
  const NS = window.RY.NAIL_SETS; NS.tight.opt = { heso: 11.3, jump: 0.2, yori: 2.4, warpCut: 4.6 }; NS.normal.opt = { heso: 11.6, jump: 0.3, yori: 1.4, warpCut: 3.2 }; NS.sweet.opt = { heso: 11.9, jump: 0.4, yori: 1.2, warpCut: 1.2 };
  const css = document.createElement('style'); css.textContent = `
    body[data-lay="land"] .pane{border:0!important;box-shadow:none!important}
    #m-gallery,#mTitle,#mGal,#btnReset,#nails,#specs{display:none!important}
    label.tg:has(#s-autoLend){display:none!important}
    #title,.title,[data-scene=title] .ttl{visibility:hidden}
    html,body{overflow:hidden}
    #btnSpec{line-height:1.2}
    body[data-lay="land"] #top #btnSpec{order:9;flex-basis:100%}
    body[data-lay="land"] #btnSpec br{display:none}
  `; document.head.appendChild(css);
  App.lend = function () {
    const d = Save.data; if (!H.pay(R.cost)) { this.toast('お金が足りません…', 1800); return; }
    d.balls += R.balls; d.invest += R.cost; this.audio.se('lend'); this.noBallT = 0; $('btnLend').classList.remove('need'); Save.store(); this.toast(`${R.balls}玉 貸し出し（${R.cost}円）`, 1200);
  };
  /* 開店の画面は出さず、座ったらすぐ打てる */
  App.showTitle = function () { this.mode = 'title'; this.titleK = 0; };
  App.start = function () { this.audio.unlock(); this.mode = 'play'; document.body.dataset.scene = 'play'; this.last = performance.now(); if (!Save.data.seenGuide) { Save.data.seenGuide = true; Save.store(); this.open('guide'); } };
  App.setSpec = App.setNail = App.playDemo = function () {};
  /* 横画面：PUSHとハンドルのまわりに出ていた黒い四角（台の下皿の一部）を消して、部品だけを見せる */
  const _layout = App.layout; App.layout = function (...a) { const r = _layout.apply(this, a), c = this.cab; if (c && c.deck) c.deck.children.forEach(o => { if (o !== c.push && o !== c.handle) o.visible = !(this.lay === 'land' && this.views.length); }); return r; };
  /* その2つを描く時に黒く塗りつぶさず、うしろの背景を残す */
  const _aim = App.aim; App.aim = function (cam, w, ...a) { if (this.lay === 'land' && this.views.length) this.r.autoClear = w !== this.views[0].w; return _aim.call(this, cam, w, ...a); };
  /* メニューと設定は、店のものにまとめた */
  const _open = App.open; App.open = function (id) { if (id === 'menu' || id === 'set') { this.holding = false; H.menu(id === 'set'); return; } _open.call(this, id); };
  /* 店の時計・データランプへ */
  let lastTotal = null, clock = 0, sp = null;
  const _frame = App.frame; App.frame = function (t) {
    const a = this.time; _frame.call(this, t); if (this.mode !== 'play' || this.paused) return; const dt = Math.max(0, this.time - a); clock += dt * this.speed;
    if (clock > 0.5) { H.tick(clock); clock = 0; }
    const d = Save.data; if (lastTotal === null) lastTotal = d.total; if (d.total !== lastTotal) { H.played(d.total - lastTotal); lastTotal = d.total; }
    H.lamp(this.machine.state !== 'normal');
    /* スタートは、大当りが終わるまで0にしない（店のデータランプと同じ） */
    if (this.machine.state === 'normal') sp = d.spins; else if (this.machine.rushLike) sp = 0; else if (sp !== null) { const e = $('dSpin'); if (e.textContent !== String(sp)) e.textContent = sp; }
  };
  /* ---- はじめての人向けの案内：丸と矢印で、次に押す所・見る所を指す ----
     基本は 貸玉 → 打つ → START の順で、3回まわったら終わり。PUSH・大当り・RUSHは、初めてその場面になった時に1回ずつ出す。
     H.guideR() はどこまで見たか（1 基本／2 PUSH／4 大当り／8 RUSH。15 で全部おわり） */
  const gcss = document.createElement('style'); gcss.textContent = `
    #gRing,#gArrow,#gBox{position:fixed;z-index:35;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}#gRing[hidden],#gArrow[hidden],#gBox[hidden],#gBox [hidden]{display:none!important}
    #gRing,#gArrow{pointer-events:none}#gRing{box-sizing:border-box;border:3px solid #ffe14a;box-shadow:0 0 0 2px rgba(0,0,0,.65),0 0 16px 5px rgba(255,225,74,.85),inset 0 0 10px rgba(255,225,74,.7);animation:gPulse .9s ease-in-out infinite}@keyframes gPulse{50%{transform:scale(1.1);opacity:.65}}
    #gArrow{z-index:36;display:flex;flex-direction:column;align-items:flex-start;animation:gBob .7s ease-in-out infinite}@keyframes gBob{50%{translate:0 -6px}}
    #gArrow b{background:#ffe14a;color:#221800;font:900 13px/1 sans-serif;padding:6px 10px;border-radius:99px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.6)}
    #gArrow i{width:0;height:0;border:9px solid transparent;border-top:12px solid #ffe14a;border-bottom:0;margin-left:calc(var(--tx,20px) - 9px)}
    #gArrow.below{flex-direction:column-reverse;animation-direction:reverse}#gArrow.below i{border-top:0;border-bottom:12px solid #ffe14a}
    #gBox{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px;background:#fff8e8;color:#3a2410;border:3px solid #ffb21e;border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,.6);text-align:center}
    #gBox strong{font-size:15px;line-height:1.3}#gBox small{font-size:11px;line-height:1.35;color:#7a5a38}
    #gBox ol{display:flex;gap:3px;margin:0;padding:0;list-style:none;width:100%}#gBox li{flex:1;min-width:0;padding:3px 0;border-radius:6px;background:#eadfc8;color:#8a7250;font-size:10px;font-weight:bold;white-space:nowrap}#gBox li.on{background:#e8481c;color:#fff}
    #gBox button{border:0;background:#d8c8a8;color:#4a3418;font:bold 11px sans-serif;border-radius:99px;padding:5px 14px;touch-action:manipulation}
    #gBox.mini{gap:2px;padding:4px 6px}#gBox.mini strong{font-size:12px}#gBox.mini small{font-size:10px}#gBox.mini ol{display:none}#gBox.mini button{padding:3px 12px;font-size:10px}
  `; document.head.appendChild(gcss);
  const STEPS = ['①貸玉', '②打つ', '③START'], ALL = 15;
  let gd = null;
  const endGuide = () => { if (!gd) return; clearInterval(gd.t); for (const e of [gd.ring, gd.arrow, gd.box]) e.remove(); gd = null; };
  /* 台の上の位置(mm) → 画面の四角。横画面で、PUSHとハンドルを左右に大きく出している時は、そちらを指す */
  const onBoard = (x, y, rad) => {
    const v = App.views.find(q => q.wx === x && q.wy === y); if (v) return { left: v.x, top: v.y, width: v.w, height: v.h };
    const c = y < -250 && App.camDeck || App.camNow; if (!c) return null; const r = rad * c.s; return { left: innerWidth / 2 + (x - c.cx) * c.s - r, top: innerHeight / 2 - (y - c.cy) * c.s - r, width: r * 2, height: r * 2 };
  };
  const box = (e) => () => e.getBoundingClientRect();
  const HINTS = {
    push: { bit: 2, on: () => App.dir.waitPush, sec: 30, title: '光った！ PUSHを押そう', sub: '押さなくても、結果は変わらないよ', pill: 'ここ', round: true, at: () => { const e = $('pushHint'); return e.classList.contains('on') && e.offsetWidth ? e.getBoundingClientRect() : onBoard(0, -324, 47); } },
    bonus: { bit: 4, on: () => App.machine.state === 'bonus', sec: 9, title: '大当り！「右打ち」で打とう', sub: 'オートなら、自動で右に切りかわるよ', pill: 'ここ', at: box($('btnRight')) },
    rush: { bit: 8, on: () => App.machine.rushLike, sec: 9, title: 'RUSH中は、そのまま右打ち', sub: '右打ちのまま打ち続けよう', pill: 'ここ', at: box($('btnRight')) }
  };
  const nextStep = () => {
    const m = App.machine, d = Save.data; if (m.state !== 'normal') return null;
    if (d.balls <= 0 && !App.world.balls.length) return H.cash() >= R.cost ? { n: 0, pill: '① ここ', title: '「貸玉」で玉を借りよう', sub: `${R.cost}円で${R.balls}玉`, at: box($('btnLend')) } : null;
    if (!App.auto && !App.holding) return { n: 1, pill: '② ここ', title: '「オート発射」で打ち出そう', sub: '右下のハンドルを時計回りに回してもOK', at: box($('btnAuto')) };
    return { n: 2, pill: '③ START', title: '玉がSTARTに入ると抽選', sub: '入るまで打ち続けよう。数字が3つそろえば大当り', round: true, at: () => onBoard(0, -108.5, 22) };
  };
  const drawGuide = () => {
    const g = gd; if (!g) return;
    const off = App.mode !== 'play' || App.paused || App.dir.demo || !!document.querySelector('.modal.on'), now = performance.now(); let s = null;
    if (!off) {
      let seen = H.guideR();
      if (g.h && (!g.h.on() || now > g.until)) g.h = null;
      if (!g.h) for (const k in HINTS) { const q = HINTS[k]; if (!(seen & q.bit) && q.on()) { g.h = q; g.until = now + q.sec * 1000; H.guideRSet(seen |= q.bit); break; } }
      if (!(seen & 1) && Save.data.total - g.total >= 3) { H.guideRSet(seen |= 1); g.fin = now + 8000; }
      if (g.h) s = g.h; else if (g.fin > now) s = { title: 'これで基本はOK！ あとはくり返し', sub: 'やめる時は、上の「席を立つ」' }; else if (!(seen & 1)) s = nextStep();
      if ((seen & ALL) === ALL && !s) { endGuide(); return; }
    }
    g.now = s; g.box.hidden = !s; g.ring.hidden = g.arrow.hidden = !(s && s.at); if (!s) return;
    const key = s.title; if (g.key !== key) { g.key = key; g.title.textContent = s.title; g.sub.textContent = s.sub; g.list.hidden = s.n === undefined; [...g.list.children].forEach((e, i) => e.classList.toggle('on', i === s.n)); g.close.textContent = s.n === undefined ? '閉じる' : '案内を閉じる'; }
    /* 説明の箱：縦は上の段のすぐ下、横は盤の上の方（スマホの横は小さくする） */
    const W = innerWidth, H_ = innerHeight, lay = App.lay, top = $('top').getBoundingClientRect(), mini = lay === 'land' || lay === 'port' && H_ < 700;
    g.box.classList.toggle('mini', mini); const w = Math.min(lay === 'land' ? 290 : 320, W - 20); Object.assign(g.box.style, { width: w + 'px', left: (W - w) / 2 + 'px', top: (lay === 'port' ? top.bottom + 4 : 6) + 'px' });
    if (!s.at) return; const r = s.at(); if (!r) { g.ring.hidden = g.arrow.hidden = true; return; }
    const pad = 5, h0 = r.height, w0 = r.width;
    Object.assign(g.ring.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: w0 + pad * 2 + 'px', height: h0 + pad * 2 + 'px', borderRadius: s.round ? '50%' : '12px' });
    g.pill.textContent = s.pill; const aw = g.arrow.offsetWidth, ah = g.arrow.offsetHeight, below = r.top - ah - pad - 8 < 0, cx = r.left + w0 / 2, x = Math.max(2, Math.min(W - aw - 2, cx - aw / 2));
    g.arrow.classList.toggle('below', below); g.arrow.style.left = x + 'px'; g.arrow.style.top = (below ? r.top + h0 + pad + 4 : r.top - ah - pad - 4) + 'px'; g.arrow.style.setProperty('--tx', cx - x + 'px');
  };
  const startGuide = () => {
    endGuide(); if ((H.guideR() & ALL) === ALL) return;
    const mk = (id, html) => { const e = document.createElement('div'); e.id = id; e.innerHTML = html || ''; e.hidden = true; document.body.appendChild(e); return e; };
    const ring = mk('gRing'), arrow = mk('gArrow', '<b></b><i></i>'), b = mk('gBox', `<strong></strong><small></small><ol>${STEPS.map(t => `<li>${t}</li>`).join('')}</ol><button type="button" id="gClose"></button>`);
    gd = { ring, arrow, box: b, pill: arrow.firstChild, title: b.querySelector('strong'), sub: b.querySelector('small'), list: b.querySelector('ol'), close: b.querySelector('button'), total: Save.data.total, h: null, fin: 0, key: '', now: null };
    /* 順番の案内を閉じたら、この先の案内も出さない。場面ごとの一言は、その一言だけ閉じる */
    gd.close.addEventListener('click', () => { if (gd.h) gd.h = null; else if (gd.fin) gd.fin = 0; else { H.guideRSet(ALL); endGuide(); return; } drawGuide(); });
    gd.t = setInterval(drawGuide, 80); drawGuide();
  };
  const BR = {
    kind: 'pachi',
    guide: () => startGuide(),
    get data() { return Save.data; }, get mstate() { return App.machine ? App.machine.state : 'normal'; },
    canLeave() {
      if (!App.machine) return { ok: true }; const m = App.machine;
      if (m.state !== 'normal') return { ok: false, why: m.state === 'bonus' ? '大当り中は席を立てません' : 'RUSH中です。終わるまで打とう！' };
      if (m.spin || m.holds.length) return { ok: true, warn: 'まだ図柄が変動中（保留あり）です。本当に席を立つ？' };
      return { ok: true };
    },
    leave() { endGuide(); App.auto = App.holding = false; const n = App.world ? App.world.balls.length : 0; Save.data.fired = Math.max(0, Save.data.fired - n); const m = Save.data.balls + n; Save.store(); cancelAnimationFrame(App.raf); try { const c = App.audio && (App.audio.ctx || App.audio.ac); c && c.close && c.close(); } catch (e) { /* 無視 */ } try { App.r.dispose(); App.r.forceContextLoss(); } catch (e) { /* 無視 */ } try { App.audio.songs = {}; App.audio.buf = {}; for (const c of [...made, ...document.querySelectorAll('canvas')]) c.width = c.height = 0; made.length = 0; } catch (e) { /* 無視 */ } return { stock: m }; },
    pause(on) { if (on) { App.holding = false; App.paused = true; } else App.close(); },
    /* 店の設定画面から：その場で反映する */
    apply(p, k, end) { const s = Save.data.set; s[k] = p[k]; if (k === 'bgm' || k === 'se') { App.audio.volumes(); if (end && k === 'se') App.audio.se('hold'); } else if (k === 'senbare') App.machine.senbare = p[k]; else if (k === 'flash') App.lcd.soft = !p[k]; if (end) Save.store(); },
    quality(q) { Save.data.set.quality = q; App.fps.lv = 0; App.setQuality(); Save.store(); },
    open(id) { App.open(id); },
    resume() { try { App.audio.unlock(); } catch (e) { /* 無視 */ } }
  };
  window.BR = BR;
  /* 上の段の「データ」の右に、台の説明の紙を開くボタン（タップの扱いは、上の tapFix で全ボタン共通） */
  const sb = document.createElement('button'); sb.id = 'btnSpec'; sb.setAttribute('aria-label', '遊技・スペック説明'); sb.innerHTML = '遊技・<br>スペック'; $('btnData').after(sb);
  sb.addEventListener('click', () => { App.holding = false; H.sheet(); });
  $('btnLend').innerHTML = `<b>貸玉</b><small>${R.cost}円 ${R.balls}玉</small>`;
  /* 座る時に画面が止まらないように：起動の最初の描画では、描かずにシェーダーの準備だけを頼む。
     ブラウザが裏で並行して準備している間は待ち、できてから液晶・筐体の順に分けて描く */
  const nap = (ms) => new Promise(r => setTimeout(r, ms)); let dry = null;
  const _bind = App.bind; App.bind = function (...a) { const r = this.r, real = r.render; dry = { real }; r.render = (s, c) => { /* 見えている物だけを準備する */ s.traverse = (f) => s.traverseVisible(o => { if (o.layers.test(c.layers)) f(o); }); try { r.compile(s, c); } finally { delete s.traverse; } }; return _bind.apply(this, a); };
  const _play = App.frame; App.frame = function (t) { if (dry) { this.last = t; return; } _play.call(this, t); };
  const warm = async () => {
    if (!dry) return; const r = App.r, t0 = performance.now();
    try {
      while (performance.now() - t0 < 8000 && !r.info.programs.every(p => p.isReady())) await nap(30);
      /* 仕上げの確認も1本ずつ。まとめてやると、そこで止まる */
      let t = performance.now(); for (const p of [...r.info.programs]) { p.getUniforms(); p.getAttributes(); if (performance.now() - t > 10) { await nap(0); t = performance.now(); } }
    } catch (e) { /* 調べられない時は、そのまま描く */ }
    r.render = dry.real; App.lcd.render(.02); await nap(20); App.draw(); await nap(20); dry = null;
  };
  /* PC：店がもう作ってある龍哮の音を、台でも使い回す（座るたびに作り直さない） */
  const _unlock = App.start; App.start = function () {
    const A = this.audio, q = H.ryuSound && H.ryuSound();
    if (q && A) { const build = A.build; A.build = async function () {
      for (let i = 0; i < 120 && !q.ready; i++) await nap(50); if (!q.ready) { delete this.build; return build.call(this); }
      Object.assign(this.buf, q.buf); this.song = (n) => q.song(n); this.ready = true; if (this.want) this.startSong(this.want, .3);
      for (const n of ['moon', 'reach', 'dawn', 'sp1', 'zone', 'bonus', 'sp2', 'sp3', 'rush', 'lt']) { if (!this.ctx || this.ctx.state === 'closed') return; await q.song(n); await nap(120); }
    }; }
    _unlock.call(this);
  };
  App.boot().then(async () => {
    if (!App.machine) { H.ready(BR); return; }
    await warm();
    App.start();
    H.ready(BR);
    startGuide();
  });
})();
