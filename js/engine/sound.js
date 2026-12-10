/* Decision 11 engine (from Hawk-Eye Lab) — sound detection (an UltraEdge-style trace) and the sounds themselves.
 * Events: the bowler's front foot landing, the ball on the pad (a low, slower thud), the ball on the
 * bat (a sharp, very short spike), and the bat knocking the pad after a shot (a smaller click).
 */
(function (root) {
  'use strict';
  const HE = root.HE;

  /** Sound events for a delivery, in seconds from release. */
  HE.soundEvents = function (D) {
    const ev = [{ t: -0.06, kind: 'foot', amp: 0.28 }];
    if (D.struck) {
      const ti = D.impact.t;
      ev.push({ t: ti, kind: 'pad', amp: 0.55 });
      if (D.P.shot && D.P.edge === 'bat-first') ev.push({ t: ti - 0.0045, kind: 'bat', amp: 0.95 });
      else if (D.P.shot && D.P.edge === 'pad-first') ev.push({ t: ti + 0.0065, kind: 'bat', amp: 0.85 });
      else if (D.P.shot) ev.push({ t: ti + 0.045, kind: 'click', amp: 0.3 });
    } else if (D.bowled && D.atStumps) {
      ev.push({ t: D.atStumps.t, kind: 'stumps', amp: 0.8 });
    }
    return ev;
  };

  /** Signal value at time t (deterministic noise from a hash). */
  function noise(t, seed) {
    const x = Math.sin((t * 12.9898 + seed) * 43758.5453);
    return (x - Math.floor(x)) * 2 - 1;
  }
  HE.soundAt = function (ev, t, seed) {
    let v = noise(t, seed || 1) * 0.035 + Math.sin(t * 2 * Math.PI * 7) * 0.01;
    for (const e of ev) {
      const d = t - e.t;
      if (d < 0) continue;
      if (e.kind === 'pad') v += e.amp * Math.exp(-d / 0.011) * Math.sin(2 * Math.PI * 170 * d) + e.amp * 0.4 * Math.exp(-d / 0.002) * noise(d, 7);
      else if (e.kind === 'bat') v += e.amp * Math.exp(-d / 0.0012) * Math.sin(2 * Math.PI * 2300 * d + 0.5);
      else if (e.kind === 'click') v += e.amp * Math.exp(-d / 0.003) * Math.sin(2 * Math.PI * 900 * d);
      else if (e.kind === 'foot') v += e.amp * Math.exp(-d / 0.02) * Math.sin(2 * Math.PI * 60 * d);
      else if (e.kind === 'stumps') v += e.amp * Math.exp(-d / 0.006) * Math.sin(2 * Math.PI * 1400 * d);
    }
    return v;
  };

  /** Draw the trace. window [t0, t1]; tNow cuts off what has not happened yet. */
  HE.drawSound = function (cv, D, t0, t1, tNow, opts) {
    opts = opts || {};
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const w = cv.clientWidth || 300, h = cv.clientHeight || 90;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#05101d'; g.fillRect(0, 0, w, h);
    const mid = h / 2;
    g.strokeStyle = '#173052'; g.lineWidth = 1;
    for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(0, h * k / 4); g.lineTo(w, h * k / 4); g.stroke(); }
    const ev = D._sound || (D._sound = HE.soundEvents(D));
    const seed = (D.P.speedKmh * 13 + D.P.length * 7) % 97;
    const span = t1 - t0;
    // time ticks
    g.fillStyle = '#5d7397'; g.font = '10px system-ui'; g.textAlign = 'center';
    const tick = span > 0.3 ? 0.1 : span > 0.06 ? 0.01 : 0.005;
    for (let tt = Math.ceil(t0 / tick) * tick; tt <= t1; tt += tick) {
      const x = (tt - t0) / span * w;
      g.strokeStyle = '#10243f'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
    // impact marker (the frame where the ball reaches the batter)
    if (opts.markImpact && D.struck) {
      const x = (D.impact.t - t0) / span * w;
      g.strokeStyle = 'rgba(255,216,74,.7)'; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ffd84a'; g.textAlign = 'left'; g.fillText('ball at pad', x + 4, 11);
    }
    // the trace: max and min of the signal in each pixel column
    const end = Math.min(t1, tNow);
    const cols = Math.floor((end - t0) / span * w);
    const sub = Math.max(6, Math.ceil(span * 12000 / w));
    g.fillStyle = '#3ddc84';
    for (let x = 0; x < cols; x++) {
      let lo = 0, hi = 0;
      for (let k = 0; k < sub; k++) {
        const tt = t0 + (x + k / sub) / w * span;
        const v = HE.soundAt(ev, tt, seed);
        if (v < lo) lo = v; if (v > hi) hi = v;
      }
      const a = Math.min(1, hi), b = Math.max(-1, lo);
      const big = Math.max(a, -b);
      g.fillStyle = big > 0.6 ? '#ff5a4a' : big > 0.25 ? '#f2c94c' : '#3ddc84';
      g.fillRect(x, mid - a * (mid - 4), 1, (a - b) * (mid - 4) + 1);
    }
    g.fillStyle = '#93a1bd'; g.textAlign = 'left';
    g.fillText(opts.label || 'Sound', 6, h - 6);
  };

  // ---------- real audio (Web Audio), played as the replay passes each event ----------
  let ac = null;
  HE.audioOn = true;
  function ctx() {
    if (!ac) { try { ac = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume();
    return ac;
  }
  HE.unlockAudio = () => { ctx(); };
  HE.playSound = function (kind) {
    if (!HE.audioOn) return;
    const a = ctx();
    if (!a) return;
    const now = a.currentTime;
    const out = a.createGain();
    out.connect(a.destination);
    if (kind === 'pad' || kind === 'foot') {
      const o = a.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(kind === 'pad' ? 190 : 80, now);
      o.frequency.exponentialRampToValueAtTime(kind === 'pad' ? 70 : 40, now + 0.12);
      out.gain.setValueAtTime(kind === 'pad' ? 0.6 : 0.25, now);
      out.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      o.connect(out); o.start(now); o.stop(now + 0.16);
    } else {
      // short noise burst through a band-pass: the crack of the bat, or the stumps
      const len = Math.floor(a.sampleRate * 0.05);
      const buf = a.createBuffer(1, len, a.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * (kind === 'click' ? 0.004 : 0.007)));
      const src = a.createBufferSource(); src.buffer = buf;
      const bp = a.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.value = kind === 'bat' ? 2400 : kind === 'stumps' ? 1500 : 1000; bp.Q.value = 2.5;
      out.gain.value = kind === 'click' ? 0.35 : 0.9;
      src.connect(bp); bp.connect(out); src.start(now);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
