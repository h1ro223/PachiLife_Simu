/* 店「クロード」から台を開いた時の下ごしらえ（台のプログラムより先に読み込む）
   ・台のセーブを、店のセーブへつなぐ（公開中のジャグラーシミュレーター等のデータには触らない）
   ・素材は店が先に読み込んだもの（キャッシュ）を使う                                        */
(() => {
  'use strict';
  let H = null; try { H = window.parent && window.parent !== window ? window.parent.PLHall : null; } catch (e) { H = null; }
  if (!H) { document.documentElement.innerHTML = '<body style="background:#111;color:#eee;font:16px sans-serif;padding:40px">この台は、お店の中からしか遊べません。<br><br><a style="color:#ff9a6a" href="../../index.html">パチライフの入口へ</a></body>'; throw new Error('hall only'); }
  window.HALL = H;
  const mem = new Map();
  const shim = {
    getItem: (k) => { k = String(k); const v = H.machineLoad(k); return v !== undefined ? v : (mem.has(k) ? mem.get(k) : null); },
    setItem: (k, v) => { k = String(k); v = String(v); mem.set(k, v); H.machineStore(k, v); },
    removeItem: (k) => { mem.delete(String(k)); }, clear: () => mem.clear(), key: (i) => [...mem.keys()][i] || null, get length() { return mem.size; }
  };
  try { Object.defineProperty(window, 'localStorage', { value: shim, configurable: true }); } catch (e) { /* 使えない環境では下の判定で止める */ }
  if (window.localStorage !== shim) throw new Error('storage bridge failed');
  /* 先読み済みの素材を使う */
  const of = window.fetch.bind(window);
  window.fetch = async (u, o) => { try { const r = await H.cached(new URL(typeof u === 'string' ? u : u.url, location.href).href); if (r) return r; } catch (e) { /* 通常の読み込みへ */ } return of(u, o); };
  /* 音のタグは、本当に鳴らす時だけ作る（スマホのメモリ節約） */
  const RA = window.Audio;
  window.Audio = function (src) {
    if (!src) return new RA();
    let el = null; const p = { loop: false, volume: 1, currentTime: 0, preload: 'none', onended: null, onerror: null };
    const mk = () => { if (!el) { el = new RA(src); } return el; };
    const o = { src, play() { const e = mk(); e.loop = p.loop; e.volume = p.volume; try { e.currentTime = p.currentTime; } catch (x) { /* 読み込み前 */ } e.onended = p.onended; e.onerror = p.onerror; return e.play(); }, pause() { if (el) el.pause(); }, cloneNode() { return new window.Audio(src); }, load() {}, addEventListener(t, f) { mk().addEventListener(t, f); }, removeEventListener(t, f) { if (el) el.removeEventListener(t, f); }, get duration() { return el ? el.duration : NaN; }, get paused() { return el ? el.paused : true; } };
    for (const k of Object.keys(p)) Object.defineProperty(o, k, { get: () => (el && k !== 'onended' && k !== 'onerror' ? el[k] : p[k]), set: (v) => { p[k] = v; if (el) { try { el[k] = v; } catch (x) { /* 無視 */ } } } });
    return o;
  };
})();
