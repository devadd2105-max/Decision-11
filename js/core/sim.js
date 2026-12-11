/* Decision 11 — the match simulation.
 * Generates each ball from the bowler, batter, pitch, ball condition, field and match situation,
 * runs it through the ball-flight physics, and records the GROUND TRUTH: what actually happened
 * (front foot position, where the ball went, who touched it, when the stumps were broken).
 * The truth is never shown to the umpire directly. The umpire sees evidence (the 3D replay from
 * their position, the sound trace, the field map) and makes calls; the scorebook follows the calls.
 *
 * Everything is seeded: ball i of innings k always uses the same random stream, so a saved match
 * replays identically from its seed and the log of umpire decisions.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});
  const HE = root.HE;
  const C = HE.C;
  const L = C.zBat;
  const F = () => D11.FIELD;

  function hash() {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < arguments.length; i++) {
      const s = String(arguments[i]);
      for (let j = 0; j < s.length; j++) { h ^= s.charCodeAt(j); h = Math.imul(h, 16777619) >>> 0; }
      h ^= 0x9e3779b9; h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }
  D11.hash = hash;
  D11.rng = HE.rng;
  const gauss = r => { const u = Math.max(1e-12, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const pick = (r, a) => a[Math.floor(r() * a.length)];

  // ---------------------------------------------------------------------------------------------
  // Match setup
  // ---------------------------------------------------------------------------------------------
  /** Create a match. opts: { seed, home, away, venue, rules, difficulty, mode, overs } */
  D11.newMatch = function (opts) {
    const seed = (opts.seed >>> 0) || (Date.now() >>> 0);
    const rules = Object.assign({}, opts.rules || D11.defaultRules());
    if (opts.overs) rules.overs = opts.overs;
    const home = D11.TEAMS.find(t => t.id === opts.home) || D11.TEAMS[0];
    const away = D11.TEAMS.find(t => t.id === opts.away) || D11.TEAMS[1];
    const venue = D11.VENUES.find(v => v.id === (opts.venue || home.home)) || D11.VENUES[0];
    const r = HE.rng(hash(seed, 'setup'));
    const squads = { home: D11.makeSquad(home, hash(seed, home.id)), away: D11.makeSquad(away, hash(seed, away.id)) };
    const M = {
      v: 1, seed, rules, venue, home, away, squads,
      pitch: Object.assign({ type: venue.pitch }, D11.PITCH[venue.pitch]),
      weather: { cloud: Math.round(r() * 80), temp: Math.round(22 + r() * 12), rainRisk: r() < 0.35, light: venue.lights ? 'floodlit' : 'natural' },
      difficulty: opts.difficulty || 'professional',
      officials: {
        partner: pick(r, D11.OFFICIALS.partners), third: pick(r, D11.OFFICIALS.third),
        fourth: pick(r, D11.OFFICIALS.fourth), referee: pick(r, D11.OFFICIALS.referee), scorers: pick(r, D11.OFFICIALS.scorers)
      },
      userEnd: 'A', // the user's end for the whole match; roles swap as the bowling end changes each over
      toss: null,
      plan: null
    };
    M.prematch = D11.prematchTruth(M);
    return M;
  };

  /** Pre-match ground truth: the faults the umpire is meant to find (or not). */
  D11.prematchTruth = function (M) {
    const r = HE.rng(hash(M.seed, 'prematch'));
    const S = D11.SPEC;
    // creases: one end may be mis-marked
    const creaseFault = r() < 0.55 ? pick(r, ['popping', 'return', 'stumps']) : null;
    const creaseEnd = r() < 0.5 ? 'A' : 'B';
    const crease = { A: { popping: 1.22, returnHalf: 1.32, stumpHeight: 71.12 }, B: { popping: 1.22, returnHalf: 1.32, stumpHeight: 71.12 } };
    if (creaseFault === 'popping') crease[creaseEnd].popping = +(1.22 + (r() < 0.5 ? 0.06 : -0.05)).toFixed(2);
    if (creaseFault === 'return') crease[creaseEnd].returnHalf = +(1.32 - 0.07).toFixed(2);
    if (creaseFault === 'stumps') crease[creaseEnd].stumpHeight = +(71.12 + 2.4).toFixed(2);
    // boundary: maybe one segment brought in too far
    const b = M.venue.boundary;
    const shortSide = r() < 0.3 ? pick(r, ['square leg side', 'cover side', 'straight']) : null;
    const boundary = { straight: b.straight, square: b.square, short: shortSide, shortDist: shortSide ? 57.8 : null };
    // match balls: the manufacturer's box of 12 new balls; some out of spec. The umpires pick the
    // ball for each innings from the box (Law 4.2).
    const balls = [];
    for (let i = 0; i < 12; i++) {
      let mass = +(157 + r() * 5).toFixed(1), circ = +(22.45 + r() * 0.4).toFixed(2), seam = 'proud';
      if (i === 1 || (i === 4 && r() < 0.5) || i === 8) mass = +(r() < 0.5 ? 154.6 : 164.1).toFixed(1);
      if (i === 3 || (i === 10 && r() < 0.5)) circ = +(r() < 0.5 ? 22.98 : 22.31).toFixed(2);
      if (i === 5 && r() < 0.5) seam = 'split stitch';
      balls.push({ id: 'B' + (i + 1), mass, circ, seam });
    }
    // shuffle so the faulty ones are not always in the same slot
    for (let i = balls.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [balls[i], balls[j]] = [balls[j], balls[i]]; }
    // bats of the openers
    const bats = [];
    const sides = ['home', 'away'];
    const badBat = Math.floor(r() * 5); // 0..3 a bat is illegal, 4 = none
    for (let i = 0; i < 4; i++) {
      const sq = M.squads[sides[i >> 1]];
      const p = D11.player(sq, sq.xi[i & 1]);
      const bat = { owner: p.name, team: sq.team.short, length: +(85.5 + r() * 3).toFixed(1), width: +(10.4 + r() * 0.35).toFixed(2), depth: +(6.0 + r() * 0.6).toFixed(2), edge: +(3.4 + r() * 0.5).toFixed(2), handleFrac: +(0.33 + r() * 0.04).toFixed(2), gauge: true };
      if (i === badBat) {
        const k = pick(r, ['width', 'depth', 'edge']);
        if (k === 'width') bat.width = 10.96;
        if (k === 'depth') bat.depth = 6.86;
        if (k === 'edge') bat.edge = 4.18;
        bat.gauge = false;
      }
      bats.push(bat);
    }
    // team sheets: one may have a mistake
    const sheetFault = r() < 0.5 ? { side: r() < 0.5 ? 'home' : 'away', kind: pick(r, ['twelve', 'nokeeper', 'nocaptain']) } : null;
    // pitch moisture / ground
    const pitch = { moistureEndA: +(0.4 + r() * 0.5).toFixed(1), moistureEndB: +(0.4 + r() * 0.5).toFixed(1), hazard: r() < 0.35 ? pick(r, ['sprinkler cover lifted at deep midwicket', 'loose rope at long-off', 'sightscreen gap at the pavilion end']) : null };
    const light = { lux: M.venue.lights ? Math.round(1800 + r() * 600) : Math.round(900 + r() * 900) };
    return { crease, creaseFault, creaseEnd, boundary, balls, bats, sheetFault, pitch, light, S };
  };

  /** Toss: the home captain tosses, the visiting captain calls. Returns the truth. */
  D11.doToss = function (M) {
    const r = HE.rng(hash(M.seed, 'toss'));
    const call = r() < 0.5 ? 'heads' : 'tails';
    const result = r() < 0.5 ? 'heads' : 'tails';
    const winner = call === result ? 'away' : 'home';
    const wsq = M.squads[winner];
    // captains on dew-prone floodlit grounds tend to bowl first
    const bowl = r() < (M.venue.lights ? 0.62 : 0.45);
    M.toss = { tosser: 'home', caller: 'away', call, result, winner, choice: bowl ? 'bowl' : 'bat', captain: D11.player(wsq, wsq.captain).name };
    return M.toss;
  };

  // ---------------------------------------------------------------------------------------------
  // Incident plan for an innings: rarer events scheduled so each innings has a full workload.
  // Natural events (no-balls, wides, appeals, run outs) also come from the physics on every ball.
  // ---------------------------------------------------------------------------------------------
  D11.planInnings = function (M, inn) {
    const r = HE.rng(hash(M.seed, 'plan', inn));
    const overs = M.rules.overs;
    const total = overs * 6;
    const plan = new Map();
    const put = (kind, lo, hi) => {
      for (let k = 0; k < 40; k++) {
        const i = Math.floor(lo * total + r() * (hi - lo) * total);
        if (!plan.has(i)) { plan.set(i, kind); return; }
      }
    };
    // forced natural incidents so short matches still cover the workload
    put('lbw', 0.05, 0.35); put('lbw', 0.45, 0.9);
    put('caughtBehind', 0.1, 0.5); put('caughtBehind', 0.55, 0.95);
    put('runout', 0.2, 0.6); put('runout', 0.6, 0.98);
    put('frontFoot', 0.05, 0.5); put('frontFoot', 0.5, 0.95);
    put('wide', 0.1, 0.9); put('beamer', 0.3, 0.95); put('bouncer2', 0.2, 0.9);
    put('boundaryCatch', 0.3, 0.98); put('bumpCatch', 0.2, 0.8);
    put('legbyeNoShot', 0.1, 0.9); put('shortRun', 0.2, 0.95);
    put('tamper', 0.3, 0.9); put('lostBall', 0.35, 0.95); put('fieldIllegal', 0.0, 0.3); put('fieldIllegal', 0.4, 0.95);
    put('stumping', 0.3, 0.9); put('protected', 0.1, 0.8); put('dissent', 0.2, 0.9);
    put('batterSlow', 0.2, 0.9);
    if (r() < 0.6) put('helmet', 0.2, 0.9);
    if (r() < 0.5) put('saliva', 0.1, 0.9);
    if (r() < 0.45) put('keeperEncroach', 0.2, 0.9);
    if (r() < 0.4) put('hitWicket', 0.2, 0.9);
    if (r() < 0.35) put('obstruct', 0.3, 0.9);
    if (r() < 0.35) put('nonStriker', 0.3, 0.95);
    if (r() < 0.4) put('ballDamaged', 0.4, 0.9);
    if (r() < 0.5) put('injury', 0.2, 0.9);
    if (inn === 0 && M.weather.rainRisk) put('rain', 0.3, 0.7);
    if (inn === 1) put('timedOutRisk', 0.15, 0.85);
    // incidents from real matches, drawn from a separate stream so they come and go at random
    const r2 = HE.rng(hash(M.seed, 'plan-real', inn));
    const put2 = (kind, lo, hi) => {
      for (let k = 0; k < 40; k++) {
        const i = Math.floor(lo * total + r2() * (hi - lo) * total);
        if (!plan.has(i)) { plan.set(i, kind); return; }
      }
    };
    const ids = [M.home && M.home.id, M.away && M.away.id];
    // Cape Town 2018: only Australia, only against South Africa (fires only while Australia are fielding)
    if (ids.includes('aus') && ids.includes('rsa') && r2() < 0.8) put2('sandpaper', 0.3, 0.85);
    if (r2() < 0.3) put2('mint', 0.15, 0.9);
    if (r2() < 0.5) { put2('zing', 0.05, 0.9); put2('zing', 0.05, 0.9); }
    if (r2() < 0.35) put2('fakeField', 0.15, 0.95);
    if (r2() < 0.25) put2('keeperGloves', 0.15, 0.95);
    if (r2() < 0.25) put2('suspectAction', 0.05, 0.9);
    const stopClockOvers = new Set();
    const nStop = Math.min(overs - 1, 1 + Math.floor(r() * 3));
    while (stopClockOvers.size < nStop) stopClockOvers.add(1 + Math.floor(r() * (overs - 1)));
    return { plan, stopClockOvers, overRateLate: r() < 0.5 };
  };

  // ---------------------------------------------------------------------------------------------
  // Geometry helpers in the delivery frame
  // ---------------------------------------------------------------------------------------------
  function ropeAt(M, x, z) {
    const b = M.venue.boundary;
    const u = x / b.square, w = (z - L / 2) / b.straight;
    return u * u + w * w; // >= 1 means on or beyond the rope
  }
  D11.ropeAt = ropeAt;

  /** Flight of a struck ball: drag, bounces on grass, then rolling. */
  function hitFlight(M, p0, v0) {
    const pts = [{ t: 0, p: p0.slice() }];
    let p = p0.slice(), v = v0.slice(), t = 0;
    const k = 0.5 * C.rho * C.Cd * C.A / C.m;
    const h = 0.01;
    let landing = null, rope = null, bounces = 0;
    for (let i = 0; i < 1400; i++) {
      const sp = Math.hypot(v[0], v[1], v[2]);
      const air = p[1] > C.r + 1e-3 || v[1] > 0;
      if (air) {
        v = [v[0] - k * sp * v[0] * h, v[1] - (C.g + k * sp * v[1]) * h, v[2] - k * sp * v[2] * h];
      } else {
        const gs = Math.hypot(v[0], v[2]);
        const dec = 2.6 * h;
        const ns = Math.max(0, gs - dec);
        v = [v[0] * (gs ? ns / gs : 0), 0, v[2] * (gs ? ns / gs : 0)];
      }
      const np = [p[0] + v[0] * h, p[1] + v[1] * h, p[2] + v[2] * h];
      t += h;
      if (np[1] < C.r && v[1] < 0) {
        np[1] = C.r;
        if (!landing) landing = { t, p: np.slice() };
        bounces++;
        v = [v[0] * 0.72, -v[1] * 0.38, v[2] * 0.72];
        if (Math.abs(v[1]) < 0.8) v[1] = 0;
      }
      if (!rope && ropeAt(M, np[0], np[2]) >= 1) {
        rope = { t, p: np.slice(), airborne: np[1] > C.r + 0.02 && !landing, height: np[1] };
      }
      p = np;
      pts.push({ t, p: p.slice() });
      if (rope && t > rope.t + 0.4) break;
      if (!air && Math.hypot(v[0], v[2]) < 0.05) break;
    }
    return { pts, landing, rope, end: { t, p } };
  }
  D11.hitFlight = hitFlight;

  function posAt(pts, t) {
    if (t <= pts[0].t) return pts[0].p.slice();
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].t >= t) {
        const a = pts[i - 1], b = pts[i], f = (t - a.t) / ((b.t - a.t) || 1);
        return [a.p[0] + (b.p[0] - a.p[0]) * f, a.p[1] + (b.p[1] - a.p[1]) * f, a.p[2] + (b.p[2] - a.p[2]) * f];
      }
    }
    return pts[pts.length - 1].p.slice();
  }
  D11.posAt = posAt;

  // ---------------------------------------------------------------------------------------------
  // The ball
  // ---------------------------------------------------------------------------------------------
  /**
   * Generate one ball. ctx (from the scorebook) gives: inn, idx (ball number in the innings,
   * counting every delivery), over (0-based, as called by the umpire), legalInOver (true count),
   * striker, nonStriker, bowler (player objects), off (striker's off side sign), end ('A'|'B'),
   * fieldKeys, bouncersThisOver, freeHit, ballAge (overs), target, needed, wickets.
   * force: optional incident kind for the academy and developer tools.
   */
  D11.genBall = function (M, ctx, force) {
    const r = HE.rng(hash(M.seed, 'ball', ctx.inn, ctx.idx));
    const planned = force || (M.plan && M.plan[ctx.inn] && M.plan[ctx.inn].plan.get(ctx.idx)) || null;
    const diff = { beginner: 1.8, professional: 1.0, elite: 0.55 }[M.difficulty] || 1;
    const bw = ctx.bowler, st = ctx.striker;
    const spin = bw.bowlType === 'off' || bw.bowlType === 'leg';
    const off = HE.offSign(st.hand);
    const pitch = M.pitch;
    const ball = { id: ctx.inn + ':' + ctx.idx, inn: ctx.inn, idx: ctx.idx, over: ctx.over, end: ctx.end, planned, spin, off,
      bowlerId: bw.id, strikerId: st.id, nonStrikerId: ctx.nonStriker.id, freeHit: !!ctx.freeHit, incidents: [], appeal: null, needs: [] };

    // ----- the field at the instant of delivery -----
    const keys = ctx.fieldKeys.slice();
    ball.fieldKeys = keys;
    const jit = keys.map(() => ({ a: gauss(r) * 0.04, d: gauss(r) * 1.2 }));
    ball.field = keys.map((k, i) => F().place(k, off, jit[i]));
    ball.fieldCheck = F().check(ball.field, off, M.rules, ctx.over, { overRatePenalty: ctx.overRatePenaltyTruth });

    // ----- the delivery: intent, then execution -----
    const ctl = bw.attr.control / 100;
    const P = Object.assign({}, HE.DEFAULTS, { handed: st.hand, trackErrMm: 3 });
    const roundWicket = r() < (spin ? 0.25 : 0.18);
    const armSide = bw.bowlArm === 'L' ? 1 : -1; // release side relative to the stumps (+x right)
    P.releaseX = (roundWicket ? -armSide : armSide) * (spin ? 0.45 : 0.4) * -1;
    if (spin) {
      Object.assign(P, { speedKmh: 80 + bw.attr.pace * 0.18 + gauss(r) * 2.5, releaseHeight: 2.0 + r() * 0.1, swingCs: 0,
        spinType: bw.bowlType === 'off' ? (r() < 0.15 ? 'top' : 'off') : (r() < 0.2 ? 'googly' : 'leg'),
        spinRpm: 1400 + bw.attr.spin * 10 * pitch.turn * 0.7, friction: 0.33 + 0.08 * pitch.turn, bounceE: 0.47 });
    } else {
      Object.assign(P, { speedKmh: (118 + bw.attr.pace * 0.32) * pitch.pace + gauss(r) * 3, releaseHeight: 2.05 + r() * 0.25,
        swingCs: Math.max(0, (bw.attr.swing / 100) * 0.12 * (ctx.ballAge < 6 ? 1 : 0.4) + gauss(r) * 0.02), swingDir: r() < 0.5 ? 1 : -1,
        seamDeg: gauss(r) * 1.1 * pitch.seam, bounceE: 0.5 + 0.03 * pitch.pace + gauss(r) * 0.02 * pitch.bounceVar, friction: 0.28 });
    }
    // intent: length (metres from the striker's stumps) and line (metres towards off)
    let lenI, lineI;
    const death = ctx.over >= M.rules.overs - 4;
    const vr = r();
    if (spin) { lenI = 3.6 + gauss(r) * 0.6; lineI = 0.05 + gauss(r) * 0.12; }
    else if (death && vr < 0.35) { lenI = 0.6 + r() * 0.5; lineI = 0.0 + gauss(r) * 0.1; }        // yorker
    else if (vr < 0.12) { lenI = 8.5 + r() * 1.5; lineI = 0.1 + gauss(r) * 0.15; }                 // short ball
    else if (death && vr < 0.55) { lenI = 5 + r() * 2; lineI = 0.55 + r() * 0.2; }                  // wide-ish slower ball
    else { lenI = 5.0 + gauss(r) * 1.0; lineI = 0.12 + gauss(r) * 0.12; }                         // good length, off stump
    const err = (1.25 - ctl) * 0.9;
    P.length = clamp(lenI + gauss(r) * err, -1.0, 12);
    P.line = lineI + gauss(r) * err * 0.25;

    // planned incidents shape the delivery
    if (planned === 'wide') P.line = (r() < 0.6 ? 0.98 + r() * 0.25 : -(0.62 + r() * 0.18));
    if (planned === 'beamer') { P.length = -3.5 - r() * 2; P.line = 0.05; }
    if (planned === 'bouncer2') { P.length = 9.5 + r(); P.line = 0.1; }
    if (planned === 'lbw') { P.length = spin ? 2.6 + r() : 3 + r() * 2.5; P.line = (r() - 0.45) * 0.28; }
    if (planned === 'caughtBehind') { P.length = 5 + r(); P.line = 0.24 + r() * 0.1; }
    if (planned === 'stumping' && !spin) { /* stumping only happens to spinners; falls back to a normal ball */ }
    if (planned === 'legbyeNoShot') { P.length = 4 + r(); P.line = -0.18 - r() * 0.08; }

    // ----- feet: front foot behind the popping crease? back foot inside the return crease? -----
    const ffMean = planned === 'frontFoot' ? (r() < 0.5 ? -1.6 - r() * 2.5 : 0.4 + r() * 1.0) : 7 + ctl * 4;
    const ffSd = planned === 'frontFoot' ? 0.3 : 5 * (1.3 - ctl);
    const frontBehindCm = +(ffMean + gauss(r) * ffSd).toFixed(1); // some part of the foot this far behind the line; < 0 = no ball
    const backFootInside = !(r() < 0.004);
    ball.feet = { frontBehindCm, backFootInside, close: Math.abs(frontBehindCm) < 2.5 };

    // ----- the flight from the hand -----
    const env = HE.envFor(P);
    const w0 = HE.spinVector(P.spinType, P.spinRpm, P.handed);
    const p0 = [P.releaseX, P.releaseHeight, C.crease];
    const v0 = HE.aim(p0, P.speedKmh / 3.6, w0, env, P.line * off, L - P.length);
    const fl = HE.fly(p0, v0, w0, env, { maxZ: L + 1.2, maxT: 3, every: 6 });
    const atCrease = HE.crossAt(fl.pts, L - C.crease);
    const atStumps = HE.crossAt(fl.pts, L);
    const firstB = fl.bounces[0] || null;
    const bouncesBeforePopping = fl.bounces.filter(b => b.p[2] < L - C.crease).length;
    ball.flight = { P, p0, v0, pts: fl.pts, bounces: fl.bounces, atCrease, atStumps };

    // height checks at the striker (upright striker: waist about 1.0 m, shoulder 1.45 m, head 1.75 m)
    const hAt = atCrease ? atCrease.p[1] : 0;
    const fullToss = !firstB || firstB.p[2] > L - C.crease;
    const waist = 1.0 + (st.attr.technique % 7) * 0.01;
    ball.height = { atCrease: +hAt.toFixed(2), fullToss, waist, shoulder: 1.45, head: 1.75 };
    const aboveShoulder = !fullToss && hAt > 1.45 && P.length > 6.5 && !spin;
    const overHead = !fullToss && hAt > 1.85 && !spin;

    // ----- illegal delivery truth -----
    const nb = [];
    if (frontBehindCm < 0) nb.push({ kind: 'frontFoot', law: '21.5', text: 'Front foot: no part behind the popping crease (' + (-frontBehindCm).toFixed(1) + ' cm over)' });
    if (!backFootInside) nb.push({ kind: 'backFoot', law: '21.5', text: 'Back foot touching the return crease' });
    if (fullToss && hAt > waist) nb.push({ kind: 'height', law: '41.7', text: 'Full toss above waist height (' + hAt.toFixed(2) + ' m, waist ' + waist.toFixed(2) + ' m)', dangerous: P.speedKmh > 115 });
    if (aboveShoulder && !overHead && ctx.bouncersThisOver >= M.rules.bouncersPerOver) nb.push({ kind: 'bouncer', law: '41.6', text: 'Second fast short-pitched ball above shoulder height in the over' });
    if (bouncesBeforePopping > 1) nb.push({ kind: 'bounces', law: '21.7', text: 'Bounced more than once before the popping crease' });
    if (!ball.fieldCheck.legal) nb.push({ kind: 'field', law: '28.4', text: 'Fielding restriction: ' + ball.fieldCheck.violations.map(v => v.text).join('; ') });
    if (planned === 'keeperEncroach' && keys[0] === 'keeperUp') nb.push({ kind: 'keeper', law: '27.3', text: 'Wicket-keeper’s gloves in front of the stumps before the ball was released' });
    ball.keeperEncroach = nb.some(n => n.kind === 'keeper');
    ball.bouncer = aboveShoulder && !overHead;
    // wide: judged on the line relative to the striker's legs at delivery (October 2026)
    const xCross = atCrease ? atCrease.p[0] : (atStumps ? atStumps.p[0] : 0);
    const offX = xCross * off;            // + towards off
    const legsX = -0.05;                  // centre of the legs at delivery, metres towards off (about middle and leg)
    let wide = null;
    if (overHead) wide = { reason: 'over head height', margin: hAt - 1.85 };
    else if (offX > 0.89) wide = { reason: 'outside the off-side guideline', margin: offX - 0.89 };
    else if (offX < legsX - 0.42) wide = { reason: 'down the leg side, behind the striker’s legs', margin: (legsX - 0.42) - offX };
    ball.offX = offX;
    ball.wideTruth = wide ? Object.assign({ law: '22' }, wide) : null;
    ball.nbTruth = nb;
    ball.illegal = nb.length > 0 || !!wide;

    // ----- what the striker does -----
    const tech = st.attr.technique / 100, agg = clamp(st.attr.aggression / 100 + (death ? 0.2 : 0) + (ctx.needed && ctx.ballsLeft ? clamp(ctx.needed / ctx.ballsLeft - 1.3, -0.3, 0.6) * 0.3 : 0), 0, 1.2);
    const lineStraight = Math.abs(offX - 0.03) < 0.16;
    const goodLength = P.length > 3.5 && P.length < 7;
    const hitsStumps = !!(atStumps && Math.abs(atStumps.p[0]) < C.stumpHalfW + C.r && atStumps.p[1] < C.bailTop + C.r);
    let contact = 'bat';
    let shotPlayed = true, evade = false;
    const qa = (goodLength && Math.abs(offX - 0.1) < 0.25 ? 0.55 : 0.2) / (tech + 0.4);
    const ru = r();
    if (wide) { contact = ru < 0.35 ? 'bat' : 'none'; shotPlayed = contact === 'bat' || ru < 0.6; }
    else if (fullToss && hAt > waist + 0.15) { contact = ru < 0.6 ? 'bat' : 'body'; evade = contact === 'body'; }
    else if (overHead || (aboveShoulder && ru < 0.4)) { contact = 'none'; shotPlayed = false; evade = true; }
    else if (ru < qa * 0.1 && lineStraight) contact = 'pad';
    else if (ru < qa * 0.1 + 0.035) contact = 'edge';
    else if (ru < qa * 0.1 + 0.035 + qa * (hitsStumps ? 0.05 : 0.2)) contact = hitsStumps ? 'stumps' : 'none';
    if (planned === 'lbw') { contact = 'pad'; shotPlayed = r() < 0.6; }
    if (planned === 'caughtBehind') contact = r() < 0.7 ? 'edge' : 'nearMiss';
    if (planned === 'legbyeNoShot') { contact = 'pad'; shotPlayed = false; evade = false; }
    if (planned === 'stumping' && spin) contact = 'none';
    if (planned === 'zing' && hitsStumps) contact = 'stumps';
    if (planned === 'helmet') contact = 'none';
    if (planned === 'runout' || planned === 'shortRun' || planned === 'obstruct' || planned === 'boundaryCatch' || planned === 'lostBall' || planned === 'bumpCatch') contact = 'bat';
    if (contact === 'none' && !wide && !overHead && !evade) shotPlayed = r() < 0.8;
    ball.contact = contact;
    ball.shot = { played: shotPlayed, evade };

    // ----- the outcome of contact -----
    const out = { runs: 0, kind: 'dot', boundary: 0, byes: 0, legByes: 0, wicket: null, appeal: null, dead: 'settled', events: [] };
    ball.res = out;
    const addAppeal = (type, a) => { ball.appeal = Object.assign({ type }, a); };

    const tContact = atCrease ? atCrease.t + 0.03 : 0.55;
    ball.tContact = tContact;
    // HE delivery object for the batter and bowler animations and LBW tracking
    let Dlbw = null;
    if (contact === 'pad' || contact === 'body') {
      const impactDist = clamp(1.2 + (P.length < 3 ? 0.4 : 0.9) + gauss(r) * 0.4, 0.5, 2.6);
      const padLine = clamp(-offX * 0.6 + gauss(r) * 0.06, -0.2, 0.25);
      const Pp = Object.assign({}, P, { impactDist, padLine, shot: shotPlayed, edge: 'none', onField: 'notout' });
      if (planned === 'lbw' && r() < 0.25 && shotPlayed) Pp.edge = r() < 0.5 ? 'bat-first' : 'pad-first';
      Dlbw = HE.deliver(Pp);
      if (!Dlbw.struck) { // re-aim so the pad is hit
        Pp.padLine = -(Dlbw.atStumps ? Dlbw.atStumps.p[0] * off : 0) - 0.02;
        Dlbw = HE.deliver(Pp);
      }
      ball.D = Dlbw;
    } else {
      ball.D = HE.deliver(Object.assign({}, P, { impactDist: 0.3, padLine: 1.6, shot: shotPlayed && contact !== 'none', edge: 'none' }));
    }

    const fielders = ball.field;
    const keeperI = 0;
    const keeper = fielders[keeperI];

    if (contact === 'pad' || contact === 'body') {
      const D = Dlbw;
      if (D && D.struck) {
        const batFirst = D.P.shot && D.P.edge === 'bat-first';
        const pitchedLeg = D.pitching.code === 'leg';
        const impOut = D.impactEval.frac > 0 ? 'in' : D.impactEval.side;
        const hit = D.atStumps && HE.geom.circleHitsRect(D.atStumps.p[0], D.atStumps.p[1], C.r, -C.stumpHalfW, C.stumpHalfW, 0, C.bailTop);
        const inLineOk = impOut === 'in' || (impOut === 'off' && !D.P.shot);
        const truthOut = !batFirst && !pitchedLeg && inLineOk && !!hit; // physical truth; whether it can be out (no ball, free hit) is the rules engine's job
        const closeness = Math.min(
          D.pitching.x != null ? Math.abs(Math.abs(D.pitching.x) - C.stumpHalfW) : 1,
          Math.abs(D.impactEval.frac - 0.5) < 0.5 ? Math.abs(D.impactEval.frac - 0.5) * 0.2 : 1,
          D.wickets.frac > 0 && D.wickets.frac < 1 ? Math.min(D.wickets.frac, 1 - D.wickets.frac) * 0.2 : 1);
        const lbw = { law: '36', truthOut, batFirst, pitching: D.pitching, impact: D.impactEval, wickets: D.wickets, hit, shot: D.P.shot, uc: D.verdict.uc, close: closeness < 0.06, legal: !ball.illegal };
        out.lbw = lbw;
        const appealP = (truthOut ? 0.97 : lbw.close ? 0.8 : 0.35) * D11.CAPTAIN_TYPES[ctx.fieldCapType].appeal * (planned === 'lbw' ? 1.4 : 1);
        if (r() < appealP) addAppeal('lbw', { by: 'bowler and keeper' });
        if (!truthOut || !ball.appeal) {
          // leg byes if the ball runs away
          const lbRuns = r() < 0.35 ? 1 : 0;
          out.legByes = lbRuns; out.kind = lbRuns ? 'legbyes' : 'dot';
          out.legByeAllowed = shotPlayed || evade;
          if (planned === 'legbyeNoShot') { out.legByes = 1; out.kind = 'legbyes'; out.legByeAllowed = false; }
        }
        ball.tEnd = D.impact.t + 1.6;
      }
    } else if (contact === 'stumps' && planned === 'zing') {
      // 2019 World Cup: the ball hits the stumps, the LED bails flash, but neither bail comes off
      out.zing = { law: '29.1', speedKph: Math.round(110 + r() * 35) };
      out.kind = 'dot';
      ball.appeal = { type: 'bowled', by: 'bowler', zing: true };
      ball.incidents.push({ kind: 'zing', law: '29.1', text: 'The ball clips the stumps and the bails light up, but they stay in their grooves.' });
    } else if (contact === 'stumps') {
      out.wicket = { type: 'bowled', batter: st.id, law: '32', obvious: true };
      out.kind = 'bowled';
      ball.appeal = { type: 'bowled', by: 'bowler', obvious: true };
      ball.tEnd = (atStumps ? atStumps.t : 0.6) + 1.5;
    } else if (contact === 'none' || contact === 'nearMiss') {
      // beaten: through to the keeper
      ball.tEnd = (atStumps ? atStumps.t : 0.6) + 1.3;
      const keeperMiss = r() < (wide ? 0.12 : 0.03);
      if (keeperMiss && !planned) { out.byes = r() < 0.3 ? 4 : 1; out.kind = 'byes'; if (out.byes === 4) out.boundary = 4; }
      if (contact === 'nearMiss') {
        // the "caught behind" appeal where the bat passes close but does not touch
        out.edge = { touched: false, gapMm: Math.round(8 + r() * 30), law: '33' };
        addAppeal('caught', { by: 'keeper and slips', behind: true });
      }
      if (planned === 'stumping' && spin) {
        const marginCm = +(gauss(r) * 6).toFixed(1); // + = bat grounded behind the line when the bails came off
        out.stumping = { marginCm, out: marginCm < 0, close: Math.abs(marginCm) < 4, law: '39' };
        addAppeal('stumped', { by: 'keeper' });
        ball.tEnd += 0.6;
      }
      if (planned === 'helmet') {
        out.helmet = true; out.dead = 'helmet';
        ball.incidents.push({ kind: 'helmet', law: '28.3', text: 'The ball ran past the keeper and struck the fielding side’s helmet on the ground behind the wicket.' });
      }
    } else {
      // bat or edge: the ball goes into the field
      const isEdge = contact === 'edge';
      if (isEdge) {
        out.edge = { touched: true, thick: r() < 0.35, law: '33' };
      }
      // launch
      let speed, elev, az;
      const sideSign = () => (r() < 0.55 ? 1 : -1);
      if (isEdge && !out.edge.thick) { speed = 18 + r() * 8; elev = 4 + r() * 8; az = (3 + r() * 10) * (r() < 0.75 ? 1 : -0.6); az = 180 - az; }
      else if (isEdge) { speed = 14 + r() * 8; elev = 2 + r() * 10; az = 180 - (25 + r() * 25); }
      else {
        const loft = r() < (0.05 + agg * 0.17);
        speed = 13 + agg * 11 + tech * 5 + gauss(r) * 4;
        elev = loft ? 22 + r() * 18 : -2 + r() * 8;
        // look for a gap: the better the batter, the more of the field they see
        let bestAz = 0, bestGap = -1;
        const tries = 1 + Math.round(tech * 2);
        for (let k = 0; k < tries; k++) {
          const cand = (r() < 0.5 ? 20 + r() * 110 : 130 + r() * 50) * sideSign();
          const cr = cand * Math.PI / 180;
          let gap = 180;
          for (const f of fielders) {
            if (f.keeper) continue;
            const fa = Math.atan2(f.x * off, -(f.z - L)) * 180 / Math.PI; // same convention as az
            const dd = Math.abs(((fa - cand) % 360 + 540) % 360 - 180);
            gap = Math.min(gap, dd);
          }
          if (gap > bestGap) { bestGap = gap; bestAz = cand; }
        }
        az = bestAz;   // 0 = straight back past the bowler
      }
      if (planned === 'boundaryCatch' || planned === 'lostBall') { speed = 34 + r() * 4; elev = 34 + r() * 6; az = (planned === 'lostBall' ? 0 : 40 + r() * 30) * sideSign(); }
      if (planned === 'bumpCatch') { speed = 20; elev = -8 - r() * 4; az = 160 * sideSign(); }
      if (planned === 'runout' || planned === 'shortRun' || planned === 'obstruct') { speed = 16 + r() * 6; elev = -1 + r() * 2; az = (55 + r() * 70) * sideSign(); }
      const azR = az * Math.PI / 180, elR = elev * Math.PI / 180;
      // az measured from the line back towards the bowler (-z), positive towards the striker's off side
      const dir = [Math.sin(azR) * off, 0, -Math.cos(azR)];
      const contactP = atCrease ? [atCrease.p[0], clamp(atCrease.p[1], 0.25, 1.4), L - C.crease - 0.15] : [0, 0.6, L - 1.4];
      const vv = [dir[0] * speed * Math.cos(elR), speed * Math.sin(elR), dir[2] * speed * Math.cos(elR)];
      const hf = hitFlight(M, contactP, vv);
      ball.hit = { contactP, v: vv, speed, elev, az, flight: hf, tStart: tContact };
      resolveField(M, ctx, ball, r, planned);
    }
    ball.tEnd = ball.tEnd || 2.5;
    // Law 22.4: not a wide if the ball touches the striker's bat or person
    if (ball.wideTruth && contact !== 'none' && contact !== 'nearMiss') ball.wideTruth = null;
    ball.illegal = ball.nbTruth.length > 0 || !!ball.wideTruth;

    // planned incidents that are not about where the ball went
    if (planned === 'tamper' || planned === 'saliva' || planned === 'mint') ball.incidents.push(makeTamper(M, ctx, r, planned));
    if (planned === 'sandpaper' && M[ctx.fieldSide].id === 'aus' && M[ctx.batSide].id === 'rsa') ball.incidents.push(makeTamper(M, ctx, r, 'sandpaper'));
    if (planned === 'fakeField' && ball.intercept && ball.hit && !ball.res.catch && !(ball.res.runs >= 4 && !ball.res.runTiming)) {
      const it = ball.intercept;
      let j = -1, best = 1e9;
      ball.field.forEach((f, k) => { if (k === it.j || f.keeper) return; const d = Math.hypot(f.x - it.p[0], f.z - it.p[2]); if (d < best) { best = d; j = k; } });
      if (j >= 0 && best < 40) {
        const deliberate = r() < 0.75;
        ball.fake = { j, deliberate, t: ball.tContact + it.t * 0.8 };
        ball.incidents.push({ kind: 'fakeField', law: '41.5', post: true, deliberate, j, text: deliberate ? 'As the ball goes past him, a second fielder dives, gets up and pretends to throw to the striker’s end. The batters check their run.' : 'A second fielder dives at the ball, misses it and gets up shaping to throw out of habit, without looking at the batters.' });
      }
    }
    if (planned === 'keeperGloves' && ball.intercept && ball.hit && !ball.field[ball.intercept.j].keeper && !ball.res.catch) {
      ball.gloves = { j: ball.intercept.j };
      ball.incidents.push({ kind: 'keeperGloves', law: '28.1', post: true, j: ball.intercept.j, text: 'The fielder who stops the ball is wearing the wicket-keeper’s spare gloves: he was carrying them out to the keeper.' });
    }
    if (planned === 'suspectAction') {
      const bent = r() < 0.7;
      ball.suspect = { bent, deg: bent ? 22 + Math.floor(r() * 12) : 6 + Math.floor(r() * 6) };
      ball.incidents.push({ kind: 'suspectAction', law: 'ICC illegal bowling action regulations', post: true, bent, text: bent ? 'From side on, the bowler’s arm looked bent at the elbow in the delivery stride and then snapped straight as he let go.' : 'The batters mutter about the bowler’s action. From where you stand the arm looked straight through the delivery.' });
    }
    if (planned === 'protected') ball.incidents.push({ kind: 'protected', law: '41.14', text: 'In the follow-through the bowler ran down the middle of the pitch, inside the protected area.', footmarks: 2 + Math.floor(r() * 3) });
    if (planned === 'batterSlow') ball.incidents.push({ kind: 'batterSlow', law: '41.10', pre: true, seconds: 28 + Math.floor(r() * 25), text: 'The striker walks away towards square leg to adjust gloves and is not ready to face as the bowler reaches the top of the mark.' });
    if (planned === 'dissent') ball.incidents.push({ kind: 'dissent', law: '42', post: true, severity: r() < 0.6 ? 'minor' : 'serious', text: '' });
    if (planned === 'injury') ball.incidents.push({ kind: 'injury', post: true, concussion: r() < 0.45, text: 'The striker is struck on the helmet grille and goes down.' });
    if (planned === 'rain') ball.incidents.push({ kind: 'rain', pre: true, heavy: r() < 0.5, thumbMm: +(r() < 0.5 ? 16 : 6).toFixed(0), text: 'Rain starts to fall.' });
    if (planned === 'ballDamaged') ball.incidents.push({ kind: 'ballDamaged', law: '4.5', post: true, outOfShape: r() < 0.7, text: 'The fielders show you the ball: they say it has gone out of shape after hitting the advertising boards.' });
    if (planned === 'nonStriker') {
      const beforeRelease = r() < 0.6, outOfGround = r() < 0.8;
      ball.nonStriker = { beforeRelease, outOfGround, law: '38.3', out: beforeRelease && outOfGround };
      ball.appeal = { type: 'nonStriker', by: 'bowler' };
      ball.incidents.push({ kind: 'nonStriker', law: '38.3', pre: true, text: 'The bowler stops in the delivery stride and breaks the wicket at their end. The non-striker is backing up.' });
    }
    if (planned === 'hitWicket') {
      const balance = r() < 0.6;
      ball.hitWicket = { out: balance, law: '35', text: balance ? 'Playing back to a short ball, the striker loses balance and the back foot clips the stumps while still completing the stroke.' : 'After the ball is dead and the batters have stopped, the striker walks across and knocks a bail off with the bat.' };
      ball.appeal = ball.appeal || { type: 'hitwicket', by: 'keeper' };
    }
    return ball;

  };

  /** Ball tampering or saliva scenario, with a ground truth and ball-condition evidence. */
  function makeTamper(M, ctx, r, kind) {
    if (kind === 'sandpaper') return { kind: 'tamper', variant: 'sandpaper', illegal: true, law: '41.3', scene: 'sandpaper', where: 'cover', text: 'A fielder at cover has the ball in both hands, low in front of his body, and is rubbing one side of it with something small and yellow. He then pushes the yellow object down the front of his trousers.', ballChange: 'fresh scratches across the rough side, in neat parallel lines', bigScreen: true };
    if (kind === 'mint') return { kind: 'tamper', variant: 'mint', illegal: true, law: '41.3', scene: 'mouth', where: 'midoff', text: 'Mid-off is chewing a sweet. He puts his fingers in his mouth, then rubs the sticky saliva into the shiny side of the ball.', ballChange: 'a sugary, tacky shine on one side' };
    if (kind === 'saliva') return { kind: 'tamper', variant: 'saliva', illegal: true, law: '41.3', scene: 'mouth', where: 'midoff', text: 'Between balls, the mid-off fielder licks his fingers and then rubs them on the shiny side of the ball.', ballChange: 'slight extra shine on one side' };
    const v = pick(r, ['sweat', 'polish', 'nail', 'substance', 'ground', 'sweat']);
    const T = {
      sweat: { illegal: false, scene: 'rub', where: 'cover', text: 'A fielder at cover wipes his forehead and polishes the ball hard on his trousers.', ballChange: 'one side shinier: normal polishing' },
      polish: { illegal: false, text: 'The bowler dries the ball on the towel tucked in his waistband, then polishes it on his shirt.', ballChange: 'dry, no new marks' },
      nail: { illegal: true, scene: 'thumb', where: 'squareleg', text: 'At the end of the over, the square leg fielder has the ball close to his body and seems to work at the seam with his thumb.', ballChange: 'seam lifted on one side, fresh scratch marks on the rough side' },
      substance: { illegal: true, text: 'The bowler reaches into his trouser pocket at the top of his mark, then rubs one side of the ball.', ballChange: 'tacky residue and unusual gloss on one side' },
      ground: { illegal: true, text: 'A fielder throws the ball in on the bounce onto the hard pitch square, deliberately, three times in an over.', ballChange: 'new scuffs on the rough side, beyond normal wear' }
    }[v];
    return Object.assign({ kind: 'tamper', variant: v, law: '41.3' }, T);
  }

  /** Where the struck ball goes, who fields it, how many runs, and what can be appealed. */
  function resolveField(M, ctx, ball, r, planned) {
    const hf = ball.hit.flight, out = ball.res;
    const t0 = ball.tContact;
    const fielders = ball.field;
    // reaction and running speed for each fielder
    const sq = M.squads[ctx.fieldSide];
    const fp = sq.xi.map(id => D11.player(sq, id)).filter(p => p.id !== ctx.bowler.id);
    const stats = fielders.map((f, i) => {
      const pl = fp[i % fp.length];
      return { pl, react: f.keeper ? 0.12 : 0.32, speed: 6.2 + (pl.attr.fielding / 100) * 1.6, catching: pl.attr.catching / 100, throwing: pl.attr.throwing / 100 };
    });
    // earliest intercept
    let best = null;
    for (let i = 0; i < hf.pts.length; i += 2) {
      const q = hf.pts[i];
      if (hf.rope && q.t > hf.rope.t) break;
      if (q.t < 0.1) continue;
      for (let j = 0; j < fielders.length; j++) {
        const f = fielders[j], s = stats[j];
        if (f.keeper && ball.contact === 'bat' && Math.abs(Math.abs(ball.hit.az) - 180) > 25) continue;
        const reach = q.p[1] < 2.4 ? (q.p[1] > C.r + 0.05 ? 1.6 : 1.0) : 0;
        if (!reach) continue;
        const dist = Math.hypot(q.p[0] - f.x, q.p[2] - f.z);
        const tRun = Math.max(0, q.t - s.react) * s.speed + reach;
        if (dist <= tRun) { if (!best || q.t < best.t) best = { t: q.t, p: q.p.slice(), j, airborne: q.p[1] > C.r + 0.05, dist }; break; }
      }
      if (best) break;
    }
    ball.intercept = best;
    // runs while the ball travels
    const runSpeed = (pl) => 5.8 + (pl.attr.running / 100) * 1.8;
    const st = ctx.striker, ns = ctx.nonStriker;
    const vb = Math.min(runSpeed(st), runSpeed(ns));
    const leg = L - 2 * C.crease; // crease to crease
    const tRun = n => 0.45 + n * (leg / vb) + (n - 1) * 0.55;  // time to complete n runs
    out.runTiming = { start: t0 + 0.45, leg, vb, turn: 0.55 };
    let tFielded, throwEnd = null;

    // ---- caught? ----
    const nearRope = best && ropeAt(M, best.p[0], best.p[2]) > 0.86;
    if (best && best.airborne) {
      const s = stats[best.j];
      const diffc = clamp(best.dist / 8 + (best.p[1] > 2 || best.p[1] < 0.4 ? 0.3 : 0), 0, 1);
      const caught = r() < clamp(s.catching * 0.85 - diffc * 0.6, 0.1, 0.92) || planned === 'boundaryCatch';
      if (caught) {
        const c = { fielder: fielders[best.j].name, fielderIdx: best.j, t: t0 + best.t, p: best.p, law: '33', nearRope };
        if (planned === 'boundaryCatch' || nearRope) {
          c.boundaryCatch = true;
          const v = pick(r, ['clean', 'footOnRope', 'relayOk', 'relayLate', 'clean']);
          c.variant = v;
          c.fair = v === 'clean' || v === 'relayOk';
          c.text = { clean: 'Takes it a stride inside the rope and stays inside.', footOnRope: 'Takes it, but his back heel brushes the rope as he steadies himself.', relayOk: 'Catches it, steps over, tosses it up while airborne beyond the rope (one touch), lands outside, and a teammate inside completes the catch.', relayLate: 'Juggles: touches it in the air beyond the rope, lands outside, then flicks it back while still grounded beyond the rope.' }[v];
          c.ropeGapCm = v === 'footOnRope' ? 0 : Math.round(4 + r() * 25);
          out.boundaryIfNotCaught = 6;
        }
        out.catch = c;
        out.wicket = c.boundaryCatch && !c.fair ? null : { type: 'caught', batter: st.id, law: '33' };
        if (c.boundaryCatch && !c.fair) { out.boundary = 6; out.kind = 'six'; }
        if (!c.boundaryCatch) out.kind = 'caught';
        if (ball.res.edge && ball.res.edge.touched) addCaughtBehind(ball, c);
        ball.appeal = ball.appeal || { type: 'caught', by: 'fielders', obvious: !c.boundaryCatch && !ball.res.edge };
        ball.tEnd = t0 + best.t + 2.2;
        if (!c.boundaryCatch || c.fair) return;
      }
    }
    if (planned === 'bumpCatch' && best) {
      // the ball pitches just in front of the fielder who scoops it up and claims it
      out.bump = { fielder: fielders[best.j].name, groundedFirst: r() < 0.65, law: '33' };
      ball.appeal = { type: 'caught', by: fielders[best.j].name, bump: true };
      if (!out.bump.groundedFirst) out.wicket = { type: 'caught', batter: st.id, law: '33' };
      ball.tEnd = t0 + best.t + 2;
      return;
    }
    // ---- boundary? ----
    if (hf.rope && (!best || hf.rope.t < best.t)) {
      const six = hf.rope.airborne || (hf.landing && ropeAt(M, hf.landing.p[0], hf.landing.p[2]) >= 1);
      out.boundary = six ? 6 : 4; out.kind = six ? 'six' : 'four';
      out.runsCompleted = Math.max(0, Math.floor((hf.rope.t - 0.45) / (leg / vb + 0.55)));
      if (six && planned === 'lostBall') { out.lostBall = true; ball.incidents.push({ kind: 'lostBall', law: '4.5', post: true, text: 'The ball sails out of the ground. The stewards cannot find it.' }); }
      ball.tEnd = t0 + hf.rope.t + 1.4;
      return;
    }
    // ---- fielded ----
    if (!best) { out.kind = 'dot'; ball.tEnd = t0 + 2; return; }
    tFielded = best.t + 0.35;
    const f = fielders[best.j], s = stats[best.j];
    // throw to the end the batters are running towards on the decisive run
    const distTo = z => Math.hypot(best.p[0], best.p[2] - z);
    const throwSpeed = 22 + s.throwing * 10;
    let n = 0;
    for (let k = 1; k <= 3; k++) {
      const endZ = k % 2 ? L : 0; // the striker reaches the bowler's end on runs 1 and 3; the non-striker the striker's end
      const tBall = tFielded + Math.min(distTo(0), distTo(L)) / throwSpeed + 0.35;
      const risk = (1.05 - ctx.striker.attr.judgement / 100) * 0.6;
      if (tRun(k) + risk < tBall + gauss(r) * 0.25) n = k; else break;
    }
    if (planned === 'runout' || planned === 'shortRun' || planned === 'obstruct') n = Math.max(n, planned === 'shortRun' ? 2 : 1);
    out.runs = n; out.kind = n ? 'runs' : 'dot';
    // run out on the attempted extra run, or the planned close one
    let attempt = planned === 'runout' || (n >= 0 && r() < 0.012);
    if (attempt) {
      const k = n + 1;
      const toEnd = k % 2 ? 'bowler' : 'striker';
      const endZ = toEnd === 'bowler' ? 0 : L;
      const tBall = tFielded + distTo(endZ) / throwSpeed + (r() < 0.35 ? 0 : 0.28);
      let margin = (tRun(k) - tBall);     // > 0 means the ball arrived before the bat was grounded: out
      if (planned === 'runout') margin = gauss(r) * 0.06;
      const who = toEnd === 'bowler' ? (k % 2 ? st.id : ns.id) : (k % 2 ? ns.id : st.id);
      const atUserEnd = (toEnd === 'bowler' ? ctx.end : other(ctx.end)) === M.userEnd;
      const ro = { k, end: toEnd, batter: who, marginS: +margin.toFixed(3), cm: +(margin * vb * 100).toFixed(1), out: margin > 0 && !(margin * vb * 100 < 0.5), close: Math.abs(margin) < 0.07, direct: tBall - tFielded - distTo(endZ) / throwSpeed < 0.01, thrower: f.name, law: '38', atUserEnd, tBreak: t0 + tBall };
      // complete control in the hand that breaks the wicket (2026 edition)
      if (!ro.direct && r() < 0.12) { ro.fumbled = true; ro.out = false; }
      out.runout = ro;
      out.runs = n; // completed runs stand; the run in progress does not count if out
      ball.appeal = { type: 'runout', by: 'fielders' };
      ball.tEnd = t0 + tBall + 1.6;
      if (planned === 'obstruct') {
        const deliberate = r() < 0.5;
        out.obstruct = { deliberate, law: '37', text: deliberate ? 'The non-striker, running to the bowler’s end, changes direction and runs into the line of the throw, which hits him.' : 'The throw hits the batter in the back as he runs straight down his line, without changing direction.' };
        out.runout.out = false;
        ball.appeal = { type: 'obstruct', by: 'fielders' };
      }
    } else {
      ball.tEnd = t0 + Math.max(tRun(Math.max(1, n)), tFielded + 1.2) + 1.2;
    }
    if (planned === 'shortRun' && n >= 2) {
      const which = 1;
      out.shortRun = { run: which, batter: st.id, shortCm: Math.round(8 + r() * 20), end: which % 2 ? 'bowler' : 'striker', law: '18.5', deliberate: false };
      out.shortRun.atUserEnd = (out.shortRun.end === 'bowler' ? ctx.end : other(ctx.end)) === M.userEnd;
    }
    ball.throwFrom = best;
  }

  function addCaughtBehind(ball, c) {
    if (c.fielderIdx <= 1) ball.appeal = { type: 'caught', by: 'keeper and slips', behind: true };
  }

  function other(end) { return end === 'A' ? 'B' : 'A'; }
  D11.otherEnd = other;
})(typeof window !== 'undefined' ? window : globalThis);
