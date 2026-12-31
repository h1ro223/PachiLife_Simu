/* 店「クロード」と e 龍哮 をつなぐ */
(() => {
  'use strict';
  const H = window.HALL, info = H.seatInfo(), { App, Save } = window.RY, $ = (id) => document.getElementById(id);
  const R = info.rate === 1 ? { yen: 1, cost: 200, balls: 200 } : { yen: 4, cost: 500, balls: 125 };
  App.yen = R.yen;
  /* 店用の釘：渋い=約12回・普通=約15回・甘い=約18回（1,000円あたり） */
  const NS = window.RY.NAIL_SETS; NS.tight.opt = { heso: 11.3, jump: 0.2, yori: 2.4, warpCut: 4.6 }; NS.normal.opt = { heso: 11.6, jump: 0.3, yori: 1.4, warpCut: 3.2 }; NS.sweet.opt = { heso: 11.9, jump: 0.4, yori: 1.2, warpCut: 1.2 };
  const css = document.createElement('style'); css.textContent = `
    #m-gallery,#mTitle,#mGal,#btnReset,#nails,#specs{display:none!important}
    label.tg:has(#s-autoLend){display:none!important}
    #title,.title,[data-scene=title] .ttl{visibility:hidden}
    html,body{overflow:hidden}
  `; document.head.appendChild(css);
  App.lend = function () {
    const d = Save.data; if (!H.pay(R.cost)) { this.toast('お金が足りません…', 1800); return; }
    d.balls += R.balls; d.invest += R.cost; this.audio.se('lend'); this.noBallT = 0; $('btnLend').classList.remove('need'); Save.store(); this.toast(`${R.balls}玉 貸し出し（${R.cost}円）`, 1200);
  };
  /* 開店の画面は出さず、座ったらすぐ打てる */
  App.showTitle = function () { this.mode = 'title'; this.titleK = 0; };
  App.start = function () { this.audio.unlock(); this.mode = 'play'; document.body.dataset.scene = 'play'; this.last = performance.now(); if (!Save.data.seenGuide) { Save.data.seenGuide = true; Save.store(); this.open('guide'); } };
  App.setSpec = App.setNail = App.playDemo = function () {};
  /* 店の時計・データランプへ */
  let lastTotal = null, clock = 0;
  const _frame = App.frame; App.frame = function (t) {
    const a = this.time; _frame.call(this, t); if (this.mode !== 'play' || this.paused) return; const dt = Math.max(0, this.time - a); clock += dt * this.speed;
    if (clock > 0.5) { H.tick(clock); clock = 0; }
    const d = Save.data; if (lastTotal === null) lastTotal = d.total; if (d.total !== lastTotal) { H.played(d.total - lastTotal); lastTotal = d.total; }
    H.lamp(this.machine.state !== 'normal');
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
    leave() { App.auto = App.holding = false; const n = App.world ? App.world.balls.length : 0; Save.data.fired = Math.max(0, Save.data.fired - n); const m = Save.data.balls + n; Save.store(); cancelAnimationFrame(App.raf); try { const c = App.audio && (App.audio.ctx || App.audio.ac); c && c.close && c.close(); } catch (e) { /* 無視 */ } try { App.r.dispose(); App.r.forceContextLoss(); } catch (e) { /* 無視 */ } return { stock: m }; },
    resume() { try { App.audio.unlock(); } catch (e) { /* 無視 */ } }
  };
  window.BR = BR;
  $('btnLend').innerHTML = `<b>貸玉</b><small>${R.cost}円 ${R.balls}玉</small>`;
  App.boot().then(() => {
    if (!App.machine) { H.ready(BR); return; }
    App.start();
    const mm = $('m-menu').querySelector('.body'); const b = document.createElement('button'); b.textContent = '席を立つ'; b.onclick = () => { App.close(); H.askLeave(); }; mm.prepend(b);
    H.ready(BR);
  });
})();
