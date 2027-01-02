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
  const BR = {
    kind: 'pachi',
    get data() { return Save.data; }, get mstate() { return App.machine ? App.machine.state : 'normal'; },
    canLeave() {
      if (!App.machine) return { ok: true }; const m = App.machine;
      if (m.state !== 'normal') return { ok: false, why: m.state === 'bonus' ? '大当り中は席を立てません' : 'RUSH中です。終わるまで打とう！' };
      if (m.spin || m.holds.length) return { ok: true, warn: 'まだ図柄が変動中（保留あり）です。本当に席を立つ？' };
      return { ok: true };
    },
    leave() { App.auto = App.holding = false; const n = App.world ? App.world.balls.length : 0; Save.data.fired = Math.max(0, Save.data.fired - n); const m = Save.data.balls + n; Save.store(); cancelAnimationFrame(App.raf); try { const c = App.audio && (App.audio.ctx || App.audio.ac); c && c.close && c.close(); } catch (e) { /* 無視 */ } try { App.r.dispose(); App.r.forceContextLoss(); } catch (e) { /* 無視 */ } try { App.audio.songs = {}; App.audio.buf = {}; for (const c of [...made, ...document.querySelectorAll('canvas')]) c.width = c.height = 0; made.length = 0; } catch (e) { /* 無視 */ } return { stock: m }; },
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
  App.boot().then(() => {
    if (!App.machine) { H.ready(BR); return; }
    App.start();
    H.ready(BR);
  });
})();
