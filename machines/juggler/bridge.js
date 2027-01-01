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
  /* このゲームではジャグラーのミッションは使わない（達成の判定も通知も出さない） */
  MACHINE.noMission = true;
  /* ---- 音：よく使う音だけ先に準備し、特別な曲はボーナスが決まってから準備する（メモリ節約） ---- */
  const CORE = new Set(['BB', 'BB_A', 'BB_B', 'RB', 'BBFINISH', 'BBHIT1', 'BBHIT2']);
  const lateLoad = [];
  /* 曲ごとの音量は、店の補正表（JGAIN）でそろえる */
  for (const k in BGM_VOL_MULT) BGM_VOL_MULT[k] = 1;
  audio.init = function () {
    if (MACHINE_ID === 'gogo') SE_FILES.CREDIT = SE_FILES.CREDIT.replace('/SE/Credit', '/Credit');   // ゴーゴー3だけ、音のファイルが1つ上のフォルダにある
    delete SE_FILES.GRAPE14X;                                 // 廃止された音（ファイルが無いので読みに行かない）
    try { for (const k in SE_FILES) this.se[k] = new Audio(SE_FILES[k]); for (const k in BGM_FILES) this.bgm[k] = new Audio(BGM_FILES[k]); } catch (e) { /* 音なしで続行 */ }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    /* 大きめの音量で重なっても割れないように、最後に軽くおさえる */ const lm = this.ctx.createDynamicsCompressor(); lm.threshold.value = -6; lm.knee.value = 6; lm.ratio.value = 8; lm.attack.value = .003; lm.release.value = .16; lm.connect(this.ctx.destination); this.seGain = this.ctx.createGain(); this.seGain.connect(lm); this.bgmGain = this.ctx.createGain(); this.bgmGain.connect(lm); this.applyVolumes();
    const load = (k, u) => fetch(u).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => new Promise((ok, ng) => { const p = this.ctx.decodeAudioData(b, ok, ng); if (p && p.then) p.then(ok, ng); })).then(b => { this.buffers[k] = H.level(b, u); }).catch(() => {});
    for (const k in SE_FILES) if (assetUsable(k)) load(k, SE_FILES[k]);
    for (const k in BGM_FILES) if (assetUsable(k)) { if (CORE.has(k)) load(k, BGM_FILES[k]); else lateLoad.push(() => load(k, BGM_FILES[k])); }
  };
  const flushLate = async () => { while (lateLoad.length) await lateLoad.shift()(); };
  const _light = lightLamp; lightLamp = function (...a) {
    const was = state.lampLit, r = _light.apply(this, a); flushLate(); if (!was) H.peka();
    /* 設定「ペカったらオートを止める」。光った瞬間だけ（光ったままオートを入れ直した時は止めない） */
    if (!was && state.autoMode && H.opt('autoStopPeka')) { setAutoMode(false); H.toast('ペカった！オートを止めたよ'); }
    return r;
  };
  /* ボーナス中は2枚掛け。投入口から1枚だけ入れた状態では、レバーを引けない */
  const short = () => state.inBonus && !state.replayPending && state.bet > 0 && state.bet < betCapNow();
  const _can = canPullLever; canPullLever = function () { return !short() && _can(); };
  const _lever = leverOn; leverOn = function (...a) {
    if (short() && state.gamePhase === 'idle') {
      if (state.autoMode) { /* オート中は足りないぶんを入れて、次の番で引く。メダルが無ければ貸出 */ if (state.credit + state.mochi < 1) rentCoins(); else setMaxBet(); }
      else message('あと1枚入れてください（MAXBETか投入口）');
      return;
    }
    return _lever.apply(this, a);
  };
  /* CREDITボタンは、台にメダルが入っていれば押せる（CREDITもBETも持ちメダルへ戻す。リプレイの分は戻さない） */
  canCreditOut = () => state.gamePhase === 'idle' && !state.betLock && !state.payoutLock && !state.xLock && !state.freezeLock && !taUiOn() && (state.credit > 0 || state.bet > 0) && !coTimer;
  const _co = startCreditOut; startCreditOut = function () { if (canCreditOut() && state.bet > 0) { stopWinBlink(); state.credit += state.bet; state.totalIn -= state.bet; state.bet = 0; syncMedalDisplay(); } return _co.apply(this, arguments); };
  /* 回転数は、掛けた枚数3枚で1回転。足りない時は、元の「1ゲーム=+1」を先に打ち消しておく */
  const _sg = startGame; startGame = function (...a) { if (!state.inBonus && !H.coin(state.bet || 3)) { state.counts.start--; state.counts.total--; } return _sg.apply(this, a); };
  /* 店の「大当り中」は、7が揃ってボーナスが始まってから（ペカっただけでは出さない） */
  const _sb = startBonus; startBonus = function (...a) { const r = _sb.apply(this, a); H.lamp(true, a[0]); return r; };
  /* スタートが0に戻るのは、COUNTが「---」に変わった時。店の「大当り中」もそこで終わる */
  let keep = null; const zero = () => { if (keep === null || state.bonusCountHold) return; keep = null; state.counts.start = 0; H.lamp(false); };
  const _eb = endBonus; endBonus = function (...a) { const g = state.counts.start, r = _eb.apply(this, a); if (state.bonusCountHold) { keep = g; state.counts.start = g; el.dpStart.textContent = String(g); } else H.lamp(false); return r; };
  const _rg = renderGraph; renderGraph = function (...a) { zero(); return _rg.apply(this, a); };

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
  const _save = saveGame; saveGame = function () { zero(); _save(); if (lastTotal === null) lastTotal = state.counts.total; const n = state.counts.total - lastTotal; lastTotal = state.counts.total; H.played(Math.max(0, n)); };

  const css = document.createElement('style'); css.textContent = `
    .dp-grid .dp-label{letter-spacing:0}.dp-grid .dp-item{min-width:0;padding-left:1px!important;padding-right:1px!important}
    /* スタートは4桁まで入るように、BB・RBより広く。枠がせまい画面では、数字を枠に合わせて縮める */
    .dp-grid{flex:1.15}#app.wide .bg-cell{width:6px}.dp-side .dp-item{padding:2px 4px;gap:2px}.dp-grid .dp-item{flex:1 1 0;container-type:inline-size}.dp-grid .dp-item:nth-child(3){flex:1.8 1 0}.dp-grid .dp-num{font-size:min(16px,27cqw)}
    html,body{height:100%;overflow:hidden;background:transparent!important;background-image:none!important}
    body{display:flex;align-items:center;justify-content:center}#app{padding-bottom:6px;width:100%;margin:0}
    #missionToast,#footer,#dpAuto,#modalOverlay,#btnCatModel,#btnCatMinigame,#btnCatMission,#btnCatMachine,#btnCatReset,.modal-credit{display:none!important}
    body:not(.pc) #dataSide,.ds-item.off{display:none!important}
    @media (pointer:coarse){#keyGuide{display:none}}
    #app.wide{max-width:none;width:min(100%,920px);display:grid;grid-template-columns:var(--c1,52%) 1fr;gap:6px 8px;align-content:center;height:100%}
    #app.wide #machine{display:contents}
    #app.wide #topBanner,#app.wide #footer,#app.wide #msgBar{display:none!important}
    #app.wide #reelSection{grid-column:1;grid-row:1/4;align-self:center;margin:0}
    #app.wide #dataPanel{grid-column:2;grid-row:1;margin:0}#app.wide #walletBar{grid-column:2;grid-row:2;margin:0}
    #app.wide #controlPanel{grid-column:2;grid-row:3;margin:0;background:linear-gradient(#e4e4ea,#a9a9b3);border-radius:12px;padding:6px}
    /* PC：左にリールとボタンをまとめて大きく、右にデータ */
    #app.pc{max-width:none;width:100%;height:100%;padding:0;display:flex;align-items:center;justify-content:center;gap:clamp(12px,2vw,34px)}
    #app.pc #machine{width:440px;flex:none;zoom:var(--zl,1)}#app.pc #pcSide{width:440px;flex:none;zoom:var(--zr,1);display:flex;flex-direction:column;gap:10px}
    #pcSide:empty{display:none}#app.pc #dataPanel{margin:0}#app.pc #dataSide{display:flex!important;flex:none;max-width:none;padding:0}
    #app.pc .ds-label{font-size:11px;color:#b6b6c6}#app.pc .ds-num{font-size:19px}.ds-item:has(#dsDiff){grid-column:1/-1}#app.pc .ds-title{font-size:12px}#app.pc #graphRange{font-size:12px}
  `; document.head.appendChild(css);

  /* ---- PCの右側：差枚の折れ線と、確率などのデータ（設定・ミッション・判別チャレンジは出さない） ---- */
  const side = document.createElement('div'); side.id = 'pcSide'; let pc = false, B0 = null;
  for (const k of ['dsSetting', 'dsMission', 'dsChallenge']) { const e = document.getElementById(k); if (e) e.closest('.ds-item').classList.add('off'); }
  /* 座る前の、この台の今日の動きから続けて描く */
  const loadLog = () => { B0 = H.base(); const q = B0.graph.concat([Math.round(B0.diff)]), n = q.length - 1; state.diffLog = B0.g > 0 ? q.map((d, i) => [Math.round(B0.g * i / n), d]) : [[0, 0]]; const g = B0.g; if (g > 1000 || ![100, 200, 300, 500, 1000].includes(state.graphMinG)) state.graphMinG = 1000; document.getElementById('graphRange').value = String(state.graphMinG); };
  const diffNow = () => (B0 ? B0.diff : 0) + state.totalOut - state.totalIn;
  logDiff = function () { if (!B0) return; const g = state.counts.total, d = Math.round(diffNow()), L = state.diffLog; if (L.length && L[L.length - 1][0] === g) L[L.length - 1][1] = d; else L.push([g, d]); if (L.length > 2400) state.diffLog = L.filter((_, i) => i % 2 === 0 || i === L.length - 1); };
  let dsT = 0; renderDataPanel = function (force) {
    if (!pc || !B0) return; const now = performance.now(); if (!force && now - dsT < 400) { clearTimeout(renderDataPanel.t); renderDataPanel.t = setTimeout(() => renderDataPanel(true), 420); return; } dsT = now;
    const c = state.counts, b = c.bb + c.rb, d = Math.round(diffNow()), set = (k, v) => { document.getElementById(k).textContent = v; }, rate = (n) => n > 0 ? '1/' + (c.total / n).toFixed(1) : '1/---';
    set('dsBB', rate(c.bb)); set('dsRB', rate(c.rb)); set('dsRate', c.total > 0 ? ((c.total * 3 + d) / (c.total * 3) * 100).toFixed(1) + '%' : '---%'); set('dsAvgG', b > 0 ? Math.round(c.total / b) + 'G' : '---'); set('dsDiff', (d >= 0 ? '+' : '') + d.toLocaleString()); document.getElementById('dsDiff').classList.toggle('minus', d < 0); drawDiffGraph();
  };
  /* 拡大している時も、リールの大きさを正しく測る */
  const _lr = layoutReels; layoutReels = function () { if (!pc) return _lr(); const r = document.getElementById('reel0'), w = r.offsetWidth, h = Math.round(w * 470 / 1280), g = Math.round(h * CELL_GAP_RATIO), p = Math.round(h * PEEK_RATIO), st = document.documentElement.style; st.setProperty('--cellH', h + 'px'); st.setProperty('--cellGap', g + 'px'); st.setProperty('--windowH', (h * 3 + g * 2 + p * 2) + 'px'); reels.forEach(q => q.resize(h + g, p)); };

  /* ---- 画面に合わせる（ページはスクロールさせない） ---- */
  function fit() {
    const a = document.getElementById('app'), W = innerWidth, V = innerHeight; if (!W || !V) return;
    const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches, on = mouse && W > V * 1.15 && W >= 760 && V >= 420, wide = !on && W > V * 1.15 && V < 720; a.classList.toggle('wide', wide);
    if (on !== pc) { pc = on; const dp = document.getElementById('dataPanel'), ds = document.getElementById('dataSide'); a.classList.toggle('pc', on); document.body.classList.toggle('pc', on); ds.hidden = !on; if (on) { a.appendChild(side); side.append(dp, ds); } else { a.prepend(dp); a.after(ds); side.remove(); } }
    if (on) {
      /* 左はできるだけ大きく。右は残りの幅と高さに入る大きさ */
      const m = document.getElementById('machine'), gap = 34; a.style.maxWidth = ''; a.style.setProperty('--zl', 1); a.style.setProperty('--zr', 1); layoutReels(); const zl = Math.min((V - 12) / m.offsetHeight, (W * .60 - gap) / 440, 2.2); a.style.setProperty('--zl', zl.toFixed(3)); const zr = Math.min((V - 12) / side.offsetHeight, (W - 440 * zl - gap * 2) / 440, zl, 1.6); a.style.setProperty('--zr', zr.toFixed(3)); layoutReels(); renderDataPanel(true);
    } else if (wide) { const n = H.inset(); a.style.maxWidth = n ? Math.min(920, W - n * 2) + 'px' : ''; for (let c = 54; c >= 30; c -= 2) { a.style.setProperty('--c1', c + '%'); layoutReels(); if (document.getElementById('reelSection').offsetHeight <= V - 12) break; } }
    else { let w = Math.min(440, W); for (;;) { a.style.maxWidth = w + 'px'; layoutReels(); if (a.scrollHeight <= V || w <= 280) break; w -= 8; } }
    window.scrollTo(0, 0);
  }
  let ft; const refit = () => { clearTimeout(ft); fit(); ft = setTimeout(fit, 260); setTimeout(fit, 700); };

  /* 三本線のメニューは、店のメニューにまとめた */
  openModal = function () { H.menu(); };
/* ボタンは指を離した時に反応させる（置いた時に開くと、離した時のタップで閉じてしまう） */
  for (const [id, f] of [['btnMenu', () => H.menu()], ['btnVolPop', () => H.menu(true)], ['btnPayback', () => H.stepAway()]]) { const v = document.getElementById(id); if (v) for (const t of ['pointerdown', 'click']) v.addEventListener(t, e => { e.stopImmediatePropagation(); e.preventDefault(); if (t === 'click') { audio.ensure(); f(); } }, true); }
  H.tapFix(document, '#btnMenu, #btnVolPop, #btnPayback, #bonusGraph, .sub-overlay button');
  document.addEventListener('keydown', e => { if (e.code === 'Escape' && !e.repeat) { const o = [...document.querySelectorAll('.sub-overlay')].reverse().find(q => !q.hidden); if (o) o.click(); else H.menu(); } });

  const ready = () => {
    document.querySelector('.dp-unit').textContent = info.id + '番台'; document.querySelector('.dp-name').textContent = MACHINE.name;
    document.getElementById('btnRent').innerHTML = '貸出<small>1000円 46枚</small>'; document.getElementById('btnPayback').innerHTML = '一時離席';
    const w = document.querySelectorAll('.wallet-item'); w[1].querySelector('.w-label').textContent = 'この台の投資';
    if (w[2]) w[2].querySelector('.w-label').textContent = '財布'; if (w[3]) w[3].style.display = 'none';
    /* 元の画面更新が同じ欄に「回収 0」を書いて点滅していたので、書き先を分ける */
    const e = document.getElementById('wKaishu'); el.wKaishu = document.createElement('span');
    const show = () => { if (e) { const t = H.cash().toLocaleString(); if (e.textContent !== t) e.textContent = t; } }; show(); setInterval(show, 200);
    /* 台に残っていたBET（CREDITとリプレイは、台のセーブで受け取り済み） */ const rem = H.rem(); if (rem && !rem.rep) state.bet = rem.bet; syncMedalDisplay(); updateUI();
    if (state.lampLit) flushLate(); loadLog();
    addEventListener('resize', refit); addEventListener('orientationchange', refit); if (window.visualViewport) visualViewport.addEventListener('resize', refit); refit();
    /* 長押し・ダブルタップで拡大やコピーが出ないように */
    document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
    H.ready(BR);
  };
  const _pay = updateUI; updateUI = function () { _pay(); const b = document.getElementById('btnPayback'); if (b) { const ng = !BR.canLeave().ok; b.disabled = false; b.classList.toggle('disabled', ng); } };

  let off = false;   // 一時離席中
  const BR = {
    kind: 'slot',
    get state() { return state; },
    canLeave() {
      if (state.gamePhase !== 'idle') return { ok: false, why: 'リールが止まってから席を立ってね' };
      if (state.inBonus) return { ok: false, why: 'ボーナス中は席を立てません' };
      if (state.betLock || state.payoutLock || state.xLock || state.freezeLock) return { ok: false, why: '払い出しが終わるまで待ってね' };
      return { ok: true, warn: state.lampLit ? 'GOGO!CHANCEが光っています。本当に席を立つ？' : (MACHINE.godZone && state.szNext > 0 ? '何か起きそうな気がする…。本当に席を立つ？' : '') };
    },
    /* 一時離席：この台はこのまま止めておく。持ちメダルだけ持って歩き、BETとCREDITは台に残す */
    away() { setAutoMode(false); saveGame(); off = true; try { audio.stopSELoop(); audio.ctx && audio.ctx.suspend(); } catch (e) { /* 無視 */ } return { mochi: state.mochi, rest: state.credit + (state.replayPending ? 0 : state.bet) }; },
    back(n, end) { /* end: 席に戻らずに台を手放す時（音は鳴らさない） */ off = false; state.mochi = n; if (end) return; this.pause(false); this.resume(); saveGame(); updateUI(); refit(); setTimeout(refit, 60); },
    /* 席を立つ：BETとCREDITは台に残す（rem）。閉店などで店が終わらせる時（all）は、全部持ちメダルへ戻す */
    leave(all) { if (keep !== null) { state.bonusCountHold = false; zero(); } setAutoMode(false); const rem = !all && (state.credit || state.bet || state.replayPending) ? { cr: state.credit, bet: state.replayPending ? 0 : state.bet, rep: state.replayPending || 0 } : null; if (!rem) { if (!state.replayPending && state.bet > 0) { state.mochi += state.bet; state.totalIn -= state.bet; state.bet = 0; } state.mochi += state.credit; state.credit = 0; } saveGame(); const m = state.mochi; try { audio.stopBGM(); audio.stopSELoop(); audio.ctx && audio.ctx.close(); } catch (e) { /* 無視 */ } return { stock: m, rem }; },
    auto(n) { if (n) { state.autoTurbo = n > 1; state.autoSpeed = n; if (!state.autoMode) setAutoMode(true); } else setAutoMode(false); syncAutoBtn(); },
    get autoOn() { return state.autoMode ? state.autoSpeed : 0; },
    /* 店の小窓を開いている間は、オートとキー操作を止める（元のメニューと同じ） */
    pause(on) { el.modalOverlay.hidden = !on; },
    /* 店の設定画面から：その場で反映する */
    apply(p, k, end) { if (k === 'bgmOn') applyBgmToggle(p.bgmOn); else if (k === 'seOn') applySeToggle(p.seOn); else state[k] = p[k]; if (k === 'bgmVol' || k === 'seVol') { audio.applyVolumes(); syncSoundControls(); if (end && k === 'seVol' && !off) audio.playSE('BET'); } if (k === 'msgBarOn') { applyMsgBar(); refit(); } if (end) { saveGame(); updateUI(); } },
    open(id) { audio.ensure(); document.getElementById(id === 'sound' ? 'btnCatSound' : 'btnCatHelp').click(); },
    resume() { if (off) return; try { audio.ctx && audio.ctx.resume(); } catch (e) { /* 無視 */ } }
  };
  window.BR = BR;
  document.addEventListener('DOMContentLoaded', () => setTimeout(ready, 0));
})();
