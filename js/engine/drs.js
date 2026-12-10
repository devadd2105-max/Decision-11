/* Decision 11 engine (from Hawk-Eye Lab) — delivery set-up, LBW evaluation and the ball-tracking uncertainty model.
 * LBW review logic follows the ICC DRS playing conditions:
 *  - PITCHING: judged on the centre of the ball. No umpire's call. Pitching outside leg is not out.
 *  - IMPACT and WICKETS: at least half the ball inside the zone is a clear call; some of the ball but
 *    less than half is umpire's call (the on-field decision stands); none of the ball is a clear miss.
 *  - Wicket zone: outer edge of off stump to outer edge of leg stump, ground to the top of the bails.
 */
(function (root) {
  'use strict';
  const HE = root.HE;
  const C = HE.C;
  const { add, mul, len } = HE.vec;

  HE.DEFAULTS = {
    speedKmh: 135, releaseHeight: 2.15, releaseX: -0.35,
    length: 4.5, line: 0.05,
    swingCs: 0.10, swingDir: -1, ballOld: false,
    spinType: 'none', spinRpm: 0,
    seamDeg: 0, bounceE: 0.50, friction: 0.30,
    handed: 'R', impactDist: 2.0, padLine: 0.05, shot: false, edge: 'none',
    onField: 'notout', trackErrMm: 3
  };

  // ---------- geometry helpers ----------
  /** Fraction of a circle (centre xc, radius r) lying between x = a and x = b. */
  function stripFrac(xc, r, a, b) {
    const F = X => {
      const u = Math.max(-1, Math.min(1, (X - xc) / r));
      return (Math.PI / 2 + Math.asin(u) + u * Math.sqrt(1 - u * u)) / Math.PI;
    };
    return Math.max(0, F(b) - F(a));
  }
  /** Fraction of a circle lying inside the rectangle [x0,x1] x [y0,y1] (numerical, 64 x 64 grid). */
  function rectFrac(xc, yc, r, x0, x1, y0, y1) {
    const N = 64;
    let inC = 0, inR = 0;
    for (let i = 0; i < N; i++) {
      const x = xc - r + (2 * r) * (i + 0.5) / N;
      for (let j = 0; j < N; j++) {
        const y = yc - r + (2 * r) * (j + 0.5) / N;
        if ((x - xc) * (x - xc) + (y - yc) * (y - yc) > r * r) continue;
        inC++;
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) inR++;
      }
    }
    return inC ? inR / inC : 0;
  }
  /** Does the circle touch the rectangle at all? */
  function circleHitsRect(xc, yc, r, x0, x1, y0, y1) {
    const dx = Math.max(x0 - xc, 0, xc - x1);
    const dy = Math.max(y0 - yc, 0, yc - y1);
    return dx * dx + dy * dy <= r * r;
  }
  HE.geom = { stripFrac, rectFrac, circleHitsRect };

  /** Linear interpolation of a sampled path at a given z. */
  function crossAt(pts, z) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (a.p[2] < z && b.p[2] >= z) {
        const f = (z - a.p[2]) / (b.p[2] - a.p[2]);
        return { t: a.t + f * (b.t - a.t), p: add(a.p, mul([b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], f)), v: add(a.v, mul([b.v[0] - a.v[0], b.v[1] - a.v[1], b.v[2] - a.v[2]], f)) };
      }
    }
    return null;
  }
  HE.crossAt = crossAt;

  // ---------- the three LBW checks ----------
  function evalPitching(bounce, off) {
    if (!bounce) return { code: 'full', label: 'Full toss', x: null };
    const x = bounce.p[0];
    if (Math.abs(x) <= C.stumpHalfW) return { code: 'inline', label: 'In line', x };
    return x * off > 0 ? { code: 'off', label: 'Outside off', x } : { code: 'leg', label: 'Outside leg', x };
  }
  function evalImpact(p, off) {
    const frac = stripFrac(p[0], C.r, -C.stumpHalfW, C.stumpHalfW);
    const side = p[0] * off > 0 ? 'off' : 'leg';
    if (frac >= 0.5) return { code: 'inline', label: 'In line', frac, side };
    if (frac > 0) return { code: 'uc', label: "Umpire's call", frac, side };
    return { code: side, label: side === 'off' ? 'Outside off' : 'Outside leg', frac, side };
  }
  function evalWickets(x, y) {
    const frac = rectFrac(x, y, C.r, -C.stumpHalfW, C.stumpHalfW, 0, C.bailTop);
    const touch = circleHitsRect(x, y, C.r, -C.stumpHalfW, C.stumpHalfW, 0, C.bailTop);
    if (frac >= 0.5) return { code: 'hitting', label: 'Hitting', frac };
    if (touch) return { code: 'uc', label: "Umpire's call", frac };
    return { code: 'missing', label: 'Missing', frac };
  }
  HE.evalWickets = evalWickets;

  /** Combine the three checks into a DRS verdict. */
  function decide(pit, imp, wk, P) {
    const steps = [];
    const onFieldOut = P.onField === 'out';
    if (P.shot && P.edge === 'bat-first') return { out: false, uc: false, why: 'Sound and tracking show an inside edge: the ball hit the bat before the pad.' };
    if (pit.code === 'leg') return { out: false, uc: false, why: 'Pitched outside leg stump.' };
    if (imp.code === 'leg') return { out: false, uc: false, why: 'Struck outside the line of leg stump.' };
    if (imp.code === 'off' && P.shot) return { out: false, uc: false, why: 'Struck outside off while playing a shot.' };
    if (wk.code === 'missing') return { out: false, uc: false, why: 'Ball tracking shows it missing the stumps.' };
    // impact umpire's call only matters if being outside off would save the batter (a shot was played)
    // or if the ball is partly outside leg
    const impUC = imp.code === 'uc' && (P.shot || imp.side === 'leg');
    if (impUC) steps.push('impact');
    if (wk.code === 'uc') steps.push('wickets');
    if (steps.length) {
      return { out: onFieldOut, uc: true, why: "Umpire's call on " + steps.join(' and ') + ': the on-field decision stands.' };
    }
    const why = imp.code === 'off' ? 'Struck outside off with no shot offered, and hitting the stumps.' : 'Pitching, impact and wickets all clear.';
    return { out: true, uc: false, why };
  }

  // ---------- seeded random numbers (mulberry32 + Box-Muller) ----------
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  HE.rng = rng;
  function gauss(r) {
    const u = Math.max(1e-12, r()), v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Project from the impact point to the stumps. */
  function predict(state, env) {
    const f = HE.fly(state.p, state.v, state.w, env, { maxZ: C.zBat + 0.6, maxT: 1.5, every: 2, maxBounces: 2 });
    const t0 = state.t || 0; // keep the clock running on from the impact
    for (const q of f.pts) q.t += t0;
    for (const b of f.bounces) b.t += t0;
    const at = crossAt(f.pts, C.zBat);
    return { pts: f.pts, at, bounces: f.bounces };
  }

  /** Monte Carlo of the tracking error: jitter the measured impact position by sigma and the
   *  measured direction by about sqrt(2) sigma / L, where L is how far the ball was tracked after
   *  pitching. A short tracked distance means a less certain direction, so a wider spread. */
  function uncertainty(state, env, sigmaM, trackLen, n, seed) {
    const r = rng(seed || 12345);
    const sDir = Math.SQRT2 * sigmaM / Math.max(0.3, trackLen);
    const sp = len(state.v);
    const res = { hitting: 0, uc: 0, missing: 0, pts: [], n, sDir };
    for (let i = 0; i < n; i++) {
      const p = [state.p[0] + gauss(r) * sigmaM, state.p[1] + gauss(r) * sigmaM, state.p[2]];
      const ax = gauss(r) * sDir, ay = gauss(r) * sDir;
      const v = [state.v[0] + ax * sp, state.v[1] + ay * sp, state.v[2]];
      const pr = predict({ p, v, w: state.w }, env);
      if (!pr.at) { res.missing++; continue; }
      const wk = evalWickets(pr.at.p[0], pr.at.p[1]);
      res[wk.code === 'uc' ? 'uc' : wk.code]++;
      res.pts.push([pr.at.p[0], pr.at.p[1], wk.code]);
    }
    return res;
  }

  /** Run one delivery and return everything the views need. */
  HE.deliver = function (Pin) {
    const P = Object.assign({}, HE.DEFAULTS, Pin);
    const off = HE.offSign(P.handed);
    const env = HE.envFor(P);
    const w0 = HE.spinVector(P.spinType, P.spinRpm, P.handed);
    const p0 = [P.releaseX, P.releaseHeight, C.crease];
    const speed = P.speedKmh / 3.6;
    const xb = P.line * off, zb = C.zBat - P.length;
    const v0 = HE.aim(p0, speed, w0, env, xb, zb);
    const zPad = C.zBat - P.impactDist;
    const padX = -P.padLine * off; // padLine is measured towards leg

    const full = HE.fly(p0, v0, w0, env, { planeZ: zPad, maxZ: C.zBat + 1.5, maxT: 3, every: 4 });
    const pl = full.plane;
    let struck = false;
    if (pl) {
      const dx = Math.abs(pl.p[0] - padX);
      struck = dx <= C.padHalfW + C.r && pl.p[1] - C.r <= C.bodyTop;
    }

    const out = { P, off, env, p0, v0, w0, zPad, padX, struck, xb, zb };
    out.bouncesAll = full.bounces;
    const firstBounce = full.bounces[0] || null;

    if (struck) {
      const pre = full.pts.filter(q => q.t < pl.t);
      pre.push({ t: pl.t, p: pl.p.slice(), v: pl.v.slice() });
      // the ball pops off the pad: a short deflected arc for the animation
      const dv = [-0.15 * pl.v[0] + 0.6 * (pl.p[0] - padX >= 0 ? 1 : -1), 1.2, -0.12 * pl.v[2]];
      const defl = [];
      for (let k = 1; k <= 30; k++) {
        const t = k * 0.02;
        let y = pl.p[1] + dv[1] * t - 0.5 * C.g * t * t;
        if (y < C.r) y = C.r;
        defl.push({ t: pl.t + t, p: [pl.p[0] + dv[0] * t, y, pl.p[2] + dv[2] * t], v: dv, after: true });
      }
      out.actual = pre.concat(defl);
      out.impact = { t: pl.t, p: pl.p, v: pl.v, w: pl.w };
      const bouncesBefore = full.bounces.filter(b => b.t < pl.t);
      out.bounce = bouncesBefore[0] || null;
      const last = bouncesBefore[bouncesBefore.length - 1];
      out.trackLen = last ? Math.hypot(pl.p[0] - last.p[0], pl.p[2] - last.p[2]) : Math.hypot(pl.p[0] - p0[0], pl.p[2] - p0[2]);
      const pr = predict(out.impact, env);
      out.predicted = pr.pts;
      out.atStumps = pr.at;
      out.pitching = evalPitching(out.bounce, off);
      out.impactEval = evalImpact(pl.p, off);
      out.wickets = pr.at ? evalWickets(pr.at.p[0], pr.at.p[1]) : { code: 'missing', label: 'Missing', frac: 0 };
      out.edgeEval = !P.shot || P.edge === 'none' ? { code: 'none', label: 'No bat' }
        : P.edge === 'bat-first' ? { code: 'bat', label: 'Bat first' } : { code: 'padfirst', label: 'Pad first' };
      out.verdict = decide(out.pitching, out.impactEval, out.wickets, P);
      out.mc = uncertainty(out.impact, env, (P.trackErrMm || 0) / 1000, out.trackLen, 240, 777);
    } else {
      out.actual = full.pts;
      out.bounce = firstBounce;
      const at = crossAt(full.pts, C.zBat);
      out.atStumps = at;
      out.bowled = !!(at && circleHitsRect(at.p[0], at.p[1], C.r, -C.stumpHalfW - C.stumpR * 0, C.stumpHalfW, 0, C.bailTop));
      out.verdict = out.bowled
        ? { out: true, uc: false, why: 'The ball beat the batter and hit the stumps: bowled, no review needed.', bowled: true }
        : { out: false, uc: false, why: 'The ball missed the batter, so there is no LBW to review.', missed: true };
    }
    out.stats = stats(out);
    return out;
  };

  // ---------- numbers for the physics panel ----------
  function stats(D) {
    const P = D.P, off = D.off;
    const s = {};
    s.release = len(D.v0);
    s.releaseAngle = Math.atan2(D.v0[1], Math.hypot(D.v0[0], D.v0[2])) * 180 / Math.PI;
    const b = D.bounce;
    if (b) {
      s.bounceIn = len(b.vIn); s.bounceOut = len(b.vOut);
      s.vyIn = b.vIn[1]; s.vyOut = b.vOut[1];
      const eIn = HE.energy(b.vIn, b.wIn), eOut = HE.energy(b.vOut, b.wOut);
      s.keIn = eIn.trans + eIn.rot; s.keOut = eOut.trans + eOut.rot;
      s.keLoss = 1 - s.keOut / s.keIn;
      const angIn = Math.atan2(b.vIn[0], b.vIn[2]), angOut = Math.atan2(b.vOut[0], b.vOut[2]);
      s.deviationDeg = (angOut - angIn) * 180 / Math.PI * off; // + = towards off
      s.bounceT = b.t; s.bounceZ = b.p[2]; s.lengthM = C.zBat - b.p[2];
      // movement in the air: compare with the same release and no swing, spin or seam
      const plain = HE.fly(D.p0, D.v0, [0, 0, 0], Object.assign({}, D.env, { Cs: 0 }), { maxZ: C.zBat + 1, every: 2 });
      const q = crossAt(plain.pts, b.p[2]);
      if (q) s.airMoveCm = (b.p[0] - q.p[0]) * off * 100;
      // off the pitch, measured where the ball reaches the batter
      const zRef = D.struck ? D.zPad : C.zBat;
      if (zRef > b.p[2]) {
        const dz = zRef - b.p[2];
        const straightX = b.p[0] + b.vIn[0] / b.vIn[2] * dz;
        const real = D.struck ? D.impact.p : (D.atStumps ? D.atStumps.p : null);
        if (real) s.pitchMoveCm = (real[0] - straightX) * off * 100;
      }
    }
    const ref = D.struck ? D.impact : D.atStumps;
    if (ref) { s.arrive = len(ref.v); s.tArrive = ref.t; s.arriveH = ref.p[1]; }
    let maxH = 0;
    for (const q of D.actual) if (!q.after) maxH = Math.max(maxH, q.p[1]);
    s.maxH = maxH;
    const q0 = 0.5 * C.rho * C.A * s.release * s.release;
    s.weight = C.m * C.g;
    s.dragN = q0 * C.Cd;
    s.swingN = q0 * (P.swingCs || 0);
    const wl = len(D.w0);
    s.magnusN = wl > 0 ? q0 * Math.min(C.maxCL, C.kMagnus * C.r * wl / s.release) : 0;
    s.spinParam = wl > 0 ? C.r * wl / s.release : 0;
    s.reverse = !!(P.ballOld && s.release > 35 && P.swingCs > 0);
    return s;
  }

  // ---------- presets (named by delivery type; the verdict is whatever the physics gives) ----------
  HE.PRESETS = [
    { name: 'Inswinging yorker', p: { speedKmh: 142, releaseX: -0.30, length: 0.9, line: 0.04, swingCs: 0.16, swingDir: -1, impactDist: 0.6, padLine: 0.04 } },
    { name: 'Outswinger, full on off stump', p: { speedKmh: 136, releaseX: -0.40, length: 3.2, line: -0.10, swingCs: 0.14, swingDir: 1, impactDist: 1.6, padLine: 0.10, shot: true } },
    { name: 'Nip-backer off the seam', p: { speedKmh: 132, releaseX: -0.45, length: 6.0, line: 0.22, swingCs: 0.02, seamDeg: -2.2, impactDist: 2.2, padLine: 0.06, friction: 0.35 } },
    { name: 'Off-break turning in', p: { speedKmh: 88, releaseX: -0.40, releaseHeight: 2.05, length: 3.6, line: 0.30, swingCs: 0, spinType: 'off', spinRpm: 1900, impactDist: 1.4, padLine: -0.08, friction: 0.40, bounceE: 0.48 } },
    { name: 'Leg-break from round the wicket', p: { speedKmh: 82, releaseX: 0.70, releaseHeight: 2.0, length: 3.8, line: -0.30, swingCs: 0, spinType: 'leg', spinRpm: 2100, impactDist: 1.6, padLine: 0.04, friction: 0.42 } },
    { name: 'Top-spinner skidding on', p: { speedKmh: 90, releaseX: -0.35, releaseHeight: 2.05, length: 3.0, line: 0.02, swingCs: 0, spinType: 'top', spinRpm: 1800, impactDist: 1.2, padLine: 0.05, friction: 0.35 } },
    { name: 'Reverse swing, old ball', p: { speedKmh: 146, releaseX: -0.50, length: 2.2, line: 0.12, swingCs: 0.15, swingDir: 1, ballOld: true, impactDist: 1.2, padLine: 0.05 } },
    { name: 'Short ball, over the top', p: { speedKmh: 140, releaseX: -0.20, length: 8.0, line: 0.12, swingCs: 0.03, impactDist: 0.9, padLine: 0.08, bounceE: 0.56 } },
    { name: 'Inside edge onto the pad', p: { speedKmh: 134, releaseX: -0.35, length: 4.0, line: 0.02, swingCs: 0.08, swingDir: -1, impactDist: 1.8, padLine: 0.05, shot: true, edge: 'bat-first', onField: 'out' } },
    { name: 'Angled in from wide of the crease', p: { speedKmh: 138, releaseX: -0.95, length: 5.0, line: 0.10, swingCs: 0.06, swingDir: -1, impactDist: 2.4, padLine: 0.10 } }
  ];

  /** A random delivery that strikes the batter, for the third-umpire challenge. */
  HE.randomDelivery = function (r) {
    r = r || Math.random;
    const pick = a => a[Math.floor(r() * a.length)];
    for (let tries = 0; tries < 80; tries++) {
      const spinner = r() < 0.35;
      const P = Object.assign({}, HE.DEFAULTS, {
        handed: r() < 0.25 ? 'L' : 'R',
        onField: r() < 0.5 ? 'out' : 'notout',
        shot: r() < 0.4,
        trackErrMm: 3
      });
      if (spinner) {
        Object.assign(P, {
          speedKmh: 78 + r() * 18, releaseHeight: 1.95 + r() * 0.15,
          releaseX: pick([-0.4, -0.3, 0.6, 0.7]),
          spinType: pick(['off', 'leg', 'googly', 'top']), spinRpm: 1500 + r() * 900,
          swingCs: 0, length: 2.2 + r() * 2.8, line: -0.35 + r() * 0.8,
          friction: 0.35 + r() * 0.12, bounceE: 0.45 + r() * 0.08, impactDist: 0.8 + r() * 1.8
        });
      } else {
        Object.assign(P, {
          speedKmh: 125 + r() * 25, releaseHeight: 2.05 + r() * 0.25,
          releaseX: pick([-0.5, -0.35, -0.25, 0.6, 0.8]),
          swingCs: r() * 0.16, swingDir: r() < 0.5 ? 1 : -1, ballOld: r() < 0.2,
          seamDeg: (r() - 0.5) * 3, length: 0.6 + r() * 6, line: -0.3 + r() * 0.6,
          bounceE: 0.46 + r() * 0.1, friction: 0.25 + r() * 0.12, impactDist: 0.6 + r() * 2.2
        });
      }
      P.padLine = -0.05 + r() * 0.2;
      const er = r();
      P.edge = P.shot ? (er < 0.25 ? 'bat-first' : er < 0.42 ? 'pad-first' : 'none') : 'none';
      const D = HE.deliver(P);
      if (D.struck) return D;
    }
    return HE.deliver(HE.DEFAULTS);
  };
})(typeof window !== 'undefined' ? window : globalThis);
