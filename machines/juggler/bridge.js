/* 店「クロード」とジャグラーをつなぐ（元の script.js は変えず、上から差し替える） */
(() => {
  'use strict';
  const H = window.HALL, info = H.seatInfo();
  /* ---- 店では使えない機能（設定が見える・当たりを決められる等）を閉じる ---- */
  /* 店のデバッグ機能が有効な時だけ、G→O→G→Oを打ってからレバーでペカる */
  let dbgForce = false;
  consumeSecretCommand = () => { const ok = H.debug() && secretBuf.endsWith('gogo'); secretBuf = ''; if (ok) dbgForce = true; return ok ? 'normal' : null; };
  for (const k of ['forceByBtn', 'lampTapArmed']) { delete state[k]; Object.defineProperty(state, k, { get: () => false, set() {}, enumerable: true, configurable: true }); }
  delete state.forceBonus; Object.defineProperty(state, 'forceBonus', { get: () => dbgForce, set(v) { if (!v) dbgForce = false; }, enumerable: true, configurable: true });
  state.customProb = null;
  /* ---- 音：よく使う音だけ先に準備し、特別な曲はボーナスが決まってから準備する（メモリ節約） ---- */
  const CORE = new Set(['BB', 'BB_A', 'BB_B', 'RB', 'BBFINISH', 'BBHIT1', 'BBHIT2']);
  const lateLoad = [];
  audio.init = function () {
    delete SE_FILES.GRAPE14X;                                 // 廃止された音（ファイルが無いので読みに行かない）
    try { for (const k in SE_FILES) this.se[k] = new Audio(SE_FILES[k]); for (const k in BGM_FILES) this.bgm[k] = new Audio(BGM_FILES[k]); } catch (e) { /* 音なしで続行 */ }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    this.seGain = this.ctx.createGain(); this.seGain.connect(this.ctx.destination); this.bgmGain = this.ctx.createGain(); this.bgmGain.connect(this.ctx.destination); this.applyVolumes();
    const load = (k, u) => fetch(u).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => new Promise((ok, ng) => { const p = this.ctx.decodeAudioData(b, ok, ng); if (p && p.then) p.then(ok, ng); })).then(b => { this.buffers[k] = b; }).catch(() => {});
    for (const k in SE_FILES) if (assetUsable(k)) load(k, SE_FILES[k]);
    for (const k in BGM_FILES) if (assetUsable(k)) { if (CORE.has(k)) load(k, BGM_FILES[k]); else lateLoad.push(() => load(k, BGM_FILES[k])); }
  };
  const flushLate = async () => { while (lateLoad.length) await lateLoad.shift()(); };
  const _light = lightLamp; lightLamp = function (...a) { const r = _light.apply(this, a); flushLate(); return r; };
  /* 店の「大当り中」は、7が揃ってボーナスが始まってから（ペカっただけでは出さない） */
  const _sb = startBonus; startBonus = function (...a) { const r = _sb.apply(this, a); H.lamp(true); return r; };
  const _eb = endBonus; endBonus = function (...a) { H.lamp(false); return _eb.apply(this, a); };

  /* ---- お金：店の財布から借りる（1,000円=46枚） ---- */
  rentCoins = function () {
    if (state.gamePhase !== 'idle' || state.betLock || state.payoutLock || state.xLock) return;
    if (state.autoMode) { setAutoMode(false); H.toast('メダルがなくなったので、オートを止めたよ'); return; }
    if (!H.pay(1000)) { H.toast('お金が足りません…'); return; }
    state.investYen += 1000; state.mochi += 46;
    if (state.autoCredit) { const mv = Math.min(CREDIT_MAX - state.credit, 46); if (mv > 0) { state.credit += mv; state.mochi -= mv; } }
    audio.playSE('BET', true); syncMedalDisplay(); message('メダル46枚 貸出しました'); saveGame(); updateUI();
  };
  payback = function () { H.askLeave(); };
  /* ---- 1ゲームごとに店の時計とデータランプを進める ---- */
  let lastTotal = null;
  const _save = saveGame; saveGame = function () { _save(); if (lastTotal === null) lastTotal = state.counts.total; const n = state.counts.total - lastTotal; lastTotal = state.counts.total; H.played(Math.max(0, n)); };

  const css = document.createElement('style'); css.textContent = `
    html,body{height:100%;overflow:hidden;background:transparent!important;background-image:none!important}
    body{display:flex;align-items:center;justify-content:center}#app{padding-bottom:6px;width:100%;margin:0}
    #footer,#dpAuto,#btnCatModel,#btnCatMinigame,#btnCatMission,#btnCatMachine,#btnCatReset,#dataSide,.modal-credit{display:none!important}
    #systemModal .modal-section:has(#btnCatData),#systemModal .modal-section:has(#btnExportData){display:none!important}
    @media (pointer:coarse){#keyGuide{display:none}}
    #app.wide{max-width:none;width:min(100%,920px);display:grid;grid-template-columns:var(--c1,52%) 1fr;gap:6px 8px;align-content:center;height:100%}
    #app.wide #machine{display:contents}
    #app.wide #topBanner,#app.wide #footer,#app.wide #msgBar{display:none!important}
    #app.wide #reelSection{grid-column:1;grid-row:1/4;align-self:center;margin:0}
    #app.wide #dataPanel{grid-column:2;grid-row:1;margin:0}#app.wide #walletBar{grid-column:2;grid-row:2;margin:0}
    #app.wide #controlPanel{grid-column:2;grid-row:3;margin:0;background:linear-gradient(#e4e4ea,#a9a9b3);border-radius:12px;padding:6px}
  `; document.head.appendChild(css);

  /* ---- 画面に合わせる（ページはスクロールさせない） ---- */
  function fit() {
    const a = document.getElementById('app'), W = innerWidth, V = innerHeight; if (!W || !V) return;
    const wide = W > V * 1.15 && V < 720; a.classList.toggle('wide', wide);
    if (wide) { a.style.maxWidth = ''; for (let c = 58; c >= 30; c -= 2) { a.style.setProperty('--c1', c + '%'); layoutReels(); if (document.getElementById('reelSection').offsetHeight <= V - 12) break; } }
    else { let w = Math.min(440, W); for (;;) { a.style.maxWidth = w + 'px'; layoutReels(); if (a.scrollHeight <= V || w <= 280) break; w -= 8; } }
    window.scrollTo(0, 0);
  }
  let ft; const refit = () => { clearTimeout(ft); fit(); ft = setTimeout(fit, 260); setTimeout(fit, 700); };

  const ready = () => {
    document.querySelector('.dp-unit').textContent = info.id + '番台'; document.querySelector('.dp-name').textContent = MACHINE.name;
    document.getElementById('btnRent').innerHTML = '貸出<small>1000円 46枚</small>'; document.getElementById('btnPayback').innerHTML = '席を立つ';
    const w = document.querySelectorAll('.wallet-item'); w[1].querySelector('.w-label').textContent = 'この台の投資';
    if (w[2]) w[2].querySelector('.w-label').textContent = '財布'; if (w[3]) w[3].style.display = 'none';
    const show = () => { const e = document.getElementById('wKaishu'); if (e) { const t = H.cash().toLocaleString(); if (e.textContent !== t) e.textContent = t; } }; show(); setInterval(show, 200);
    if (state.lampLit) flushLate();
    addEventListener('resize', refit); addEventListener('orientationchange', refit); if (window.visualViewport) visualViewport.addEventListener('resize', refit); refit();
    /* 長押し・ダブルタップで拡大やコピーが出ないように */
    document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
    H.ready(BR);
  };
  const _pay = updateUI; updateUI = function () { _pay(); const b = document.getElementById('btnPayback'); if (b) { const ng = !BR.canLeave().ok; b.disabled = false; b.classList.toggle('disabled', ng); } };

  const BR = {
    kind: 'slot',
    get state() { return state; },
    canLeave() {
      if (state.gamePhase !== 'idle') return { ok: false, why: 'リールが止まってから席を立ってね' };
      if (state.inBonus) return { ok: false, why: 'ボーナス中は席を立てません' };
      if (state.betLock || state.payoutLock || state.xLock || state.freezeLock) return { ok: false, why: '払い出しが終わるまで待ってね' };
      return { ok: true, warn: state.lampLit ? 'GOGO!CHANCEが光っています。本当に席を立つ？' : (MACHINE.godZone && state.szNext > 0 ? '何か起きそうな気がする…。本当に席を立つ？' : '') };
    },
    /* 席を立つ：BETとCREDITも全部、持ちメダルへ戻す */
    leave() { setAutoMode(false); if (!state.replayPending && state.bet > 0) { state.mochi += state.bet; state.totalIn -= state.bet; state.bet = 0; } state.mochi += state.credit; state.credit = 0; saveGame(); const m = state.mochi; try { audio.stopBGM(); audio.stopSELoop(); audio.ctx && audio.ctx.close(); } catch (e) { /* 無視 */ } return { stock: m }; },
    auto(n) { if (n) { state.autoTurbo = n > 1; state.autoSpeed = n; if (!state.autoMode) setAutoMode(true); } else setAutoMode(false); syncAutoBtn(); },
    get autoOn() { return state.autoMode ? state.autoSpeed : 0; },
    resume() { try { audio.ctx && audio.ctx.resume(); } catch (e) { /* 無視 */ } }
  };
  window.BR = BR;
  document.addEventListener('DOMContentLoaded', () => setTimeout(ready, 0));
})();
