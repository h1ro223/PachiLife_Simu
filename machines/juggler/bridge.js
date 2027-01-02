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
    /* 台の小窓（ヘルプ・リール配列・小役一覧・サウンドルームなど）は、店の小窓と同じ見た目にする */
    @font-face{font-family:"Dela Gothic One";src:url("../../assets/font/dela.woff2") format("woff2");font-display:swap}
    .sub-overlay,#payOverlay{background:#0009;padding:10px 12px}
    .sub-overlay .sub-modal,#payOverlay #payModal{width:100%;max-width:470px!important;max-height:100%;padding:0 16px 16px;color:#fff3e6;background:linear-gradient(#2c1c16,#1a110e);border:1px solid #ffb98a44;border-radius:20px;box-shadow:0 20px 60px #000b;overscroll-behavior:contain}
    .sub-modal h2,#payModal h2{position:sticky;top:0;z-index:2;flex:none;margin:0 -16px 12px;padding:14px 58px 10px 18px;text-align:left;font:400 19px/1.3 "Dela Gothic One","Hiragino Kaku Gothic StdN",sans-serif;letter-spacing:0;color:#fff3e6;background:linear-gradient(90deg,#c4482a88,#c4482a00),#2c1c16}
    .pop-x{position:absolute;right:8px;top:5px;width:42px;height:42px;font-size:25px;font-family:sans-serif;line-height:1;color:#fff3e6;background:none;border:0}
    .sub-modal .menu-btn{min-height:48px;text-align:center;background:#3a2a24;border:1px solid rgba(255,190,140,.22);border-radius:12px;color:#fff3e6}
    .sub-modal .menu-btn::after{content:none}
    .sub-modal .menu-btn small{color:#cdb8a6}
    .sub-modal .sub-close,#payModal #btnClosePay{min-height:48px;font-size:15px;color:#fff3e6;background:#4a3730;border:0;border-radius:13px;box-shadow:0 3px 0 #1f1512}
    .sub-modal .sr-btn,.sub-modal .sr-mtab,.sub-modal .sr-track{background:#3a2a24;border-color:rgba(255,190,140,.22)}
    .sub-modal .sr-btn.on{border-color:var(--seg-green)}.sub-modal .sr-mtab.on{border-color:var(--gold)}.sub-modal .sr-track.playing{border-color:var(--seg-green)}
    #payModal #payTable td,.sub-modal .rg-head{border-color:rgba(255,190,140,.22)}
    #payModal .pay-note{color:#cdb8a6}
    .dp-grid .dp-label{letter-spacing:0}.dp-grid .dp-item{min-width:0;padding-left:1px!important;padding-right:1px!important}
    /* スタートは4桁まで入るように、BB・RBより広く。せまい画面では、3つの数字を同じ大きさのまま縮める */
    .dp-grid{flex:1.15;container-type:inline-size}#app.wide .bg-cell{width:6px}.dp-side .dp-item{padding:2px 4px;gap:2px}.dp-grid .dp-item{flex:1 1 0}.dp-grid .dp-item:nth-child(3){flex:1.8 1 0}.dp-grid .dp-num{font-size:min(16px,12cqw);letter-spacing:.5px}
    html,body{height:100%;overflow:hidden;background:transparent!important;background-image:none!important}
    body{display:flex;align-items:center;justify-content:center}#app{padding-bottom:6px;width:100%;margin:0}
    #missionToast,#footer,#dpAuto,#modalOverlay,#btnCatModel,#btnCatMinigame,#btnCatMission,#btnCatMachine,#btnCatReset,.modal-credit{display:none!important}
    body:not(.pc) #dataSide,.ds-item.off{display:none!important}
    @media (pointer:coarse){#keyGuide{display:none}}
    #gRing,#gArrow,#gBox{position:fixed;z-index:900;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}#gRing[hidden],#gArrow[hidden],#gBox[hidden],#gBox [hidden]{display:none!important}
    #gRing,#gArrow{pointer-events:none}#gRing{box-sizing:border-box;border:3px solid #ffe14a;box-shadow:0 0 0 2px rgba(0,0,0,.65),0 0 16px 5px rgba(255,225,74,.85),inset 0 0 10px rgba(255,225,74,.7);animation:gPulse .9s ease-in-out infinite}@keyframes gPulse{50%{transform:scale(1.1);opacity:.65}}
    #gArrow{z-index:901;display:flex;flex-direction:column;align-items:flex-start;animation:gBob .7s ease-in-out infinite}@keyframes gBob{50%{translate:0 -6px}}
    #gArrow b{background:#ffe14a;color:#221800;font:900 13px/1 sans-serif;padding:6px 10px;border-radius:99px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.6)}
    #gArrow i{width:0;height:0;border:9px solid transparent;border-top:12px solid #ffe14a;border-bottom:0;margin-left:calc(var(--tx,20px) - 9px)}
    #gArrow.below{flex-direction:column-reverse;animation-direction:reverse}#gArrow.below i{border-top:0;border-bottom:12px solid #ffe14a}
    #gBox{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:8px 8px;background:#fff8e8;color:#3a2410;border:3px solid #ffb21e;border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,.6);text-align:center}
    #gBox strong{font-size:15px;line-height:1.3}#gBox small{font-size:11px;color:#7a5a38}
    #gBox ol{display:flex;gap:3px;margin:0;padding:0;list-style:none;width:100%}#gBox li{flex:1;min-width:0;padding:3px 0;border-radius:6px;background:#eadfc8;color:#8a7250;font-size:10px;font-weight:bold;white-space:nowrap}#gBox li em{display:block;font-style:normal;font-size:12px}#gBox li.on{background:#e8481c;color:#fff}
    #gBox button{border:0;background:#d8c8a8;color:#4a3418;font:bold 11px sans-serif;border-radius:99px;padding:5px 14px;touch-action:manipulation}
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
  /* ブドウ確率は、店の台データ（TYPES）の値を使う（元の台のファイルは変えない） */
  for (const id in MACHINES) { const g = H.grapes(id); if (g) MACHINES[id].settings.forEach((s, i) => { s.grape = 1 / g[i]; }); }
/* ボタンは指を離した時に反応させる（置いた時に開くと、離した時のタップで閉じてしまう） */
  for (const [id, f] of [['btnMenu', () => H.menu()], ['btnVolPop', () => H.menu(true)], ['btnPayback', () => H.stepAway()]]) { const v = document.getElementById(id); if (v) for (const t of ['pointerdown', 'click']) v.addEventListener(t, e => { e.stopImmediatePropagation(); e.preventDefault(); if (t === 'click') { audio.ensure(); f(); } }, true); }
  H.tapFix(document, '#btnMenu, #btnVolPop, #btnPayback, #btnSpec, #bonusGraph, .sub-overlay button');
  document.addEventListener('keydown', e => { if (e.code === 'Escape' && !e.repeat) { const o = [...document.querySelectorAll('.sub-overlay')].reverse().find(q => !q.hidden); if (o) o.click(); else H.menu(); } });

  /* ---- はじめての人向けの案内：台の状態を見て、次に押す所を丸と矢印で指す ----
     貸出 → 投入口 → MAX BET → レバー → 停止。MAX BETまで使うか、3ゲーム回したら終わり */
  const STEPS = ['貸出', '投入口', 'MAX BET', 'レバー', '停止'];
  let gd = null;
  const endGuide = () => { if (!gd) return; clearInterval(gd.t); for (const e of [gd.ring, gd.arrow, gd.box]) e.remove(); gd = null; };
  const nextStep = () => {
    if (state.autoMode || state.betLock || state.payoutLock || state.xLock || state.freezeLock || !el.modalOverlay.hidden || [...document.querySelectorAll('.sub-overlay')].some(o => !o.hidden)) return null;
    const lit = state.lampLit;
    if (state.gamePhase === 'spinning') { const i = reels.findIndex(r => r.mode === 'spin'); return i < 0 ? null : { n: 4, at: el.stopBtns[i], pill: 'ここ', title: lit ? '光った！ 図柄を狙って止めよう' : '停止ボタンで止めよう', sub: '左・中・右の順に3つ' }; }
    if (state.gamePhase !== 'idle') return null;
    const cap = betCapNow(), lever = (title) => ({ n: 3, at: el.lever, pill: 'ここ', title, sub: 'レバーを押すとリールが回る' }), max = { n: 2, at: el.btnMaxBet, pill: 'ここ', title: `「MAX BET」で${cap}枚かけよう`, sub: 'CREDITのメダルがまとめて入る' };
    if (state.replayPending) return lever('リプレイ！ そのままレバーを引こう');
    if (state.bet >= cap) return lever(lit ? '光った！ レバーを引こう' : 'レバーを引こう');
    if (state.credit + state.bet >= cap) return max;
    if (state.mochi > 0) return { n: 1, at: el.btnInsert, pill: '長押し', title: '投入口を長押しして、メダルを入れよう', sub: `先に${cap}枚がBET、残りはCREDITにたまる` };
    if (state.credit > 0) return max;
    if (H.cash() >= 1000) return { n: 0, at: el.btnRent, pill: 'ここ', title: '「貸出」でメダルを借りよう', sub: '1000円で46枚' };
    return state.bet > 0 ? lever('レバーを引こう') : null;
  };
  const drawGuide = () => {
    const g = gd; if (!g || off) return;
    const spin = state.gamePhase === 'spinning'; if (spin && !g.spin) g.games++; g.spin = spin;
    if (g.last === 2 && state.bet >= betCapNow()) g.max = true;
    if (!g.fin && state.gamePhase === 'idle' && !state.payoutLock && (g.max && g.games > 0 || g.games >= 3)) { g.fin = performance.now(); H.guideDone(); g.close.textContent = '閉じる'; g.title.textContent = 'これで基本はOK！ あとはくり返し'; g.sub.textContent = '上の「オート」を押すと、自動でも打てるよ'; g.list.hidden = true; g.ring.hidden = g.arrow.hidden = true; }
    const d = document.getElementById('dataPanel').getBoundingClientRect(), place = () => { Object.assign(g.box.style, { left: d.left + 'px', top: d.top + 'px', width: d.width + 'px', minHeight: d.height + 'px' }); };
    if (g.fin) { g.box.hidden = false; place(); if (performance.now() - g.fin > 9000) endGuide(); return; }
    const s = nextStep(); g.last = s ? s.n : g.last; g.ring.hidden = g.arrow.hidden = g.box.hidden = !s; if (!s) return;
    const key = s.n + s.title; if (g.key !== key) { g.key = key; g.title.textContent = s.title; g.sub.textContent = s.sub; g.pill.textContent = '①②③④⑤'[s.n] + ' ' + s.pill; [...g.list.children].forEach((e, i) => e.classList.toggle('on', i === s.n)); }
    place();
    const r = s.at.getBoundingClientRect(), pad = 5, round = Math.abs(r.width - r.height) < 12 || s.n === 2;
    Object.assign(g.ring.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px', borderRadius: round ? '50%' : '12px' });
    const w = g.arrow.offsetWidth, h = g.arrow.offsetHeight, below = r.top - h - pad - 8 < 0, cx = r.left + r.width / 2, x = Math.max(2, Math.min(innerWidth - w - 2, cx - w / 2));
    g.arrow.classList.toggle('below', below); g.arrow.style.left = x + 'px'; g.arrow.style.top = (below ? r.bottom + pad + 4 : r.top - h - pad - 4) + 'px'; g.arrow.style.setProperty('--tx', cx - x + 'px');
  };
  const startGuide = () => {
    endGuide();
    const mk = (id, html) => { const e = document.createElement('div'); e.id = id; e.innerHTML = html || ''; document.body.appendChild(e); return e; };
    const ring = mk('gRing'), arrow = mk('gArrow', '<b></b><i></i>'), box = mk('gBox', `<strong></strong><small></small><ol>${STEPS.map((t, i) => `<li><em>${'①②③④⑤'[i]}</em>${t}</li>`).join('')}</ol><button type="button" id="gClose">案内を閉じる</button>`);
    gd = { ring, arrow, box, pill: arrow.firstChild, title: box.querySelector('strong'), sub: box.querySelector('small'), list: box.querySelector('ol'), close: box.querySelector('button'), games: 0, max: false, spin: state.gamePhase === 'spinning', last: -1, fin: 0, key: '' };
    gd.close.addEventListener('click', () => { H.guideDone(); endGuide(); }); H.tapFix(document, '#gClose');
    gd.t = setInterval(drawGuide, 80); drawGuide();
  };

  const ready = () => {
    document.querySelector('.dp-unit').textContent = info.id + '番台'; document.querySelector('.dp-name').textContent = MACHINE.name;
    document.getElementById('btnRent').innerHTML = '貸出<small>1000円 46枚</small>'; document.getElementById('btnPayback').innerHTML = '一時離席';
    /* 一時離席の右に、台の説明の紙を開くボタン */
    const sb = document.createElement('button'); sb.className = 'sub-btn'; sb.id = 'btnSpec'; sb.innerHTML = '遊技・スペック<small>説明</small>'; document.getElementById('btnPayback').after(sb);
    for (const t of ['pointerdown', 'click']) sb.addEventListener(t, e => { e.stopImmediatePropagation(); e.preventDefault(); if (t === 'click') { audio.ensure(); H.sheet(); } }, true);
    /* 小窓の見出し・右上の×・下の「とじる」も、店の小窓にそろえる */
    document.querySelector('#helpModal h2').textContent = 'リール配列・小役一覧';
    for (const m of document.querySelectorAll('.sub-modal, #payModal')) {
      const h = m.querySelector('h2'), c = m.querySelector(':scope > .sub-close:last-child, :scope > #btnClosePay');
      if (!h || !c) continue; if (c.textContent === '閉じる') c.textContent = 'とじる';
      const x = document.createElement('button'); x.className = 'pop-x'; x.textContent = '×'; x.setAttribute('aria-label', 'とじる'); x.addEventListener('click', () => c.click()); h.appendChild(x);
    }
    /* 小窓を開いている間は、店の上の段も暗くする（店の小窓と同じ） */
    const pops = [...document.querySelectorAll('.sub-overlay, #payOverlay')], mo = new MutationObserver(() => H.dim(pops.some(o => !o.hidden)));
    for (const o of pops) mo.observe(o, { attributes: true, attributeFilter: ['hidden'] });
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
    if (H.guide()) startGuide();
  };
  const _pay = updateUI; updateUI = function () { _pay(); const b = document.getElementById('btnPayback'); if (b) { const ng = !BR.canLeave().ok; b.disabled = false; b.classList.toggle('disabled', ng); } };

  let off = false;   // 一時離席中
  const BR = {
    kind: 'slot',
    guide: () => startGuide(),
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
