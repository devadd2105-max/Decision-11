'use strict';
// Decision 11 umpire bridge for the Wobble engine.
// Loaded after Wobble's own scripts, inside the match frame. Wobble's files are not changed: the ball,
// bat, batter, running and fielding all run exactly as in Wobble Cricket. This file adds
//   - a computer batter that presses the same shot, footwork and run controls a player would,
//   - the umpire's view from behind the bowler's stumps,
//   - appeals that wait for the umpire (bowled, caught, run out, LBW, caught behind),
//   - LBW, wides and no balls on top of Wobble's rules, with the truth kept for grading and reviews.
(function () {
  const UMP = window.UMP = { on: null, state: 'idle', ball: null, cfg: null };
  const emit = (type, data) => { try { UMP.on && UMP.on(type, data || {}); } catch (e) { console.error(e); } };
  const R = (a, b) => a + Math.random() * (b - a);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  const BALL_R = 0.036, POPPING = 1.22, WIDE_OFF = 0.89;
  const STUMP_W = SIM.stumps.half + BALL_R, STUMP_H = SIM.stumps.height + BALL_R;

  // ---------- look and feel inside the frame ----------
  const css = document.createElement('style');
  css.textContent = `html,body{margin:0;height:100%;overflow:hidden;background:#101923}
    body>*:not(#stage){display:none!important}
    #stage{position:absolute;inset:0;width:100%!important;max-width:none!important;min-width:0!important;margin:0}
    #stage>*:not(canvas){display:none!important}
    canvas{width:100%!important;height:100%!important;object-fit:cover;border-radius:0!important;box-shadow:none!important;pointer-events:none;cursor:default}`;
  document.head.appendChild(css);

  prefs.controls = 'buttons'; prefs.level = 'normal'; prefs.replays = false; prefs.radar = false; prefs.guide = false; prefs.trail = 'short';
  play3.camera = 'broadcast';

  // The striker's batting HUD (timing meter, pitch marker, aim line, Wobble's score bar) is the
  // batter's, not the umpire's: Decision 11 draws its own broadcast graphics outside the frame.
  hud = function () {};
  pitchMarker = function () {};
  drawAim = function () {};

  // The umpire's eyes: behind the bowler's stumps, a little to one side so the bowler runs past.
  const plainCamera = battingCamera;
  UMP.view = 'umpire';
  battingCamera = function (eye, target) {
    if (aerial) return plainCamera(eye, target);
    if (UMP.view === 'umpire') return look([603, 68, 4], [89, 22, 0]);
    if (UMP.view === 'tv') return look([1030, 315, 0], [200, 5, 0]);
    if (UMP.view === 'side') return look([330, 120, 900], [330, 20, 0]);
    return plainCamera(eye, target);
  };

  // ---------- kits and names ----------
  const kitIndex = {};
  function useKit(k, slot) {
    const name = 'D11 ' + k.name + ' ' + slot;
    const outfit = { name, shirt: k.shirt, trousers: k.trousers || k.shirt, pads: k.pads || '#f4f5f7', trim: k.trim, slash: k.slash || null, band: k.band || k.trim, helmet: k.helmet, cap: k.cap || k.shirt };
    if (kitIndex[name] === undefined) { kitIndex[name] = KITS.length; KITS.push(outfit); } else Object.assign(KITS[kitIndex[name]], outfit);
    return kitIndex[name];
  }
  function dress(batKit, fieldKit) {
    const b = useKit(batKit, 'bat');
    wearing[0] = wearing[1] = b;
    // Wobble dresses the fielders in the first of kits 1, 4 and 8 that nobody is batting in
    const f = { ...fieldKit, name: 'D11 ' + fieldKit.name + ' field' };
    Object.assign(KITS[1], { name: f.name, shirt: f.shirt, trousers: f.trousers || f.shirt, pads: f.pads || f.shirt, trim: f.trim, slash: f.slash || null, band: f.band || f.trim, helmet: f.helmet, cap: f.cap || f.shirt });
  }
  UMP.setNames = (bat0, bat1, bowler) => {
    // Wobble's name tags hold a set number of letters, so long names go to initial + surname, then surname
    const fit = n => { n = (n || '').trim(); if (n.length <= NAME_LENGTH) return n; const p = n.split(' '); const sur = p.slice(1).join(' ') || p[0]; const ini = p[0][0] + '. ' + sur; return ini.length <= NAME_LENGTH ? ini : sur; };
    names.bat[0] = cleanName(fit(bat0)); names.bat[1] = cleanName(fit(bat1)); names.bowler = cleanName(fit(bowler));
  };

  // ---------- starting an innings ----------
  UMP.start = function (cfg) {
    UMP.cfg = cfg;
    if (cfg.venue && VENUES[cfg.venue]) venue = VENUES[cfg.venue];
    dress(cfg.batKit, cfg.fieldKit);
    fielderCount = 9;
    if (typeof stopReplay === 'function') stopReplay();
    setMode('duo', true);
    duoNew({ solo: true, wickets: cfg.wickets || 10, overs: cfg.overs || 2, target: cfg.target || undefined, name: 'Decision 11' });
    UMP.setNames(...(cfg.names || []));
    paused = false; UMP.state = 'ready'; UMP.ball = null;
    emit('ready', summary());
  };

  const summary = () => duo ? { score: duo.score, wickets: duo.wickets, balls: duo.balls, striker: duo.striker, faced: duo.strikerAtStart ?? duo.striker, outEnd: duo.outEnd, phase: duo.phase, target: duo.cfg.target || 0, overs: duo.cfg.overs, card: duo.card.map(c => ({ ...c })), marks: duo.marks.slice(-12) } : {};
  UMP.summary = summary;

  // ---------- one ball ----------
  UMP.bowl = function () {
    if (!duo || paused || replay) return false;
    if (duo.phase === 'result') { duo.phase = 'ready'; duo.walk = null; duoReset(); }
    if (duo.phase !== 'ready') return false;
    UMP.ball = {
      plan: null, nb: false, footCm: 0, wideLine: 0, bounce: null, cross: null, contact: false, pad: null,
      near: 9, appeal: null, calls: { wide: false, nb: false }, lastDone: -9, done: 0
    };
    duoClick();
    UMP.state = 'ball';
    return true;
  };

  // A few deliveries go too wide, as real ones do
  const plainChoose = chooseDelivery;
  chooseDelivery = function () {
    const d = plainChoose();
    const r = Math.random();
    if (UMP.ball && r < 0.035) { d.line = R(95, 118); UMP.ball.wideLine = 1; }
    else if (UMP.ball && r < 0.055) { d.line = -R(60, 80); UMP.ball.wideLine = -1; }
    return d;
  };

  // The front foot lands as the ball is let go: now and then over the line
  const plainRelease = release;
  release = function () {
    plainRelease();
    const b = UMP.ball; if (!b) return;
    const over = Math.random() < (UMP.cfg && UMP.cfg.nbRate || 0.045);
    // centimetres of the heel behind (+) or beyond (-) the popping crease
    b.footCm = over ? -R(0.5, 7) : Math.random() < 0.2 ? R(0.5, 5) : R(5, 32);
    b.nb = b.footCm < 0;
    emit('release', { footCm: b.footCm, kind: duo.delivery.kind, name: duo.delivery.name, speed: Math.round(duo.delivery.speed) });
  };

  // ---------- the computer batter ----------
  function plan() {
    const d = duo.delivery, at = arrival3(ball, d, contactPlane(stance));
    const len = d.bounceAt, want = len < 220 ? 'front' : len > 360 ? 'back' : (Math.random() < 0.6 ? 'front' : 'back');
    let kind = Math.random() < 0.12 ? (want === 'front' ? 'back' : 'front') : want;
    if (at.x > 0.36 && Math.random() < 0.7) kind = 'leave';
    if (at.y > 1.35 && Math.random() < 0.55) kind = 'leave';
    if (UMP.ball.wideLine && Math.random() < 0.8) kind = 'leave';
    if (kind !== 'leave' && Math.random() < 0.04) kind = 'leave';
    const late = duo.balls / Math.max(6, ballLimit(duo.cfg));
    const r = Math.random();
    return {
      kind, err: gauss() * (UMP.cfg && UMP.cfg.skill || 0.036),
      aim: clamp((at.x > 0.05 ? 0.7 : at.x < -0.12 ? -0.9 : 0) + gauss() * 1.1, -2.6, 2.6),
      intent: r < 0.28 ? 'soft' : 'normal', loft: r > 0.86 - late * 0.2
    };
  }
  function shuffle() {
    // before the ball some batters step across towards off stump
    if (!UMP.ball.move) UMP.ball.move = Math.random() < 0.45 ? R(-0.16, 0.06) : null;
    const goal = UMP.ball.move;
    if (goal === null) { walkPad = null; return; }
    const gap = goal - stance.x;
    walkPad = Math.abs(gap) < 0.02 ? null : [gap > 0 ? -1 : 1, 0];
  }
  function bat() {
    if (!duo || paused || replay || !UMP.ball) return;
    const B = UMP.ball;
    if (duo.phase === 'runup') { shuffle(); return; }
    if (duo.phase === 'bowl' && ball) {
      walkPad = null;
      if (!B.plan) B.plan = plan();
      const p = B.plan;
      if (stance.used) return;
      opts.aim = p.aim; play3.intent = p.intent; opts.loft = p.loft;
      if (p.kind === 'leave') { if (toContact() < 0.3) playShot('leave'); return; }
      if (toContact() <= SWING_LEAD + p.err) playShot(p.kind);
      return;
    }
    if (duo.phase === 'live' && duo.map && !duo.cfg.fielding) {
      if (duo.done > B.done) { B.done = duo.done; B.lastDone = duo.clock; }
      const risk = runRisk();
      B.think = (B.think || 0) - 1;
      if (B.think > 0) return;
      B.think = 6;
      if (duo.clock < 0.35) return;
      if (!duo.running && duo.done < 4) {
        if (risk === 'safe' || (risk === 'tight' && Math.random() < 0.08)) { call(0, 1); return; }
      }
      if (duo.running && !duo.returning && risk === 'out') {
        if (duo.progress < 0.3) turnBack();
        else if (duo.progress > 0.72 && !duo.dived) cancelRun();
      }
    }
  }
  walkPad = null;

  // ---------- watching the delivery: crease, pads, the edge ----------
  function legs(s) {
    const foot_ = s.swing && play3.foot !== 'none' ? ease(Math.min(1, s.swing.t / 0.12)) : 0;
    const front = play3.foot === 'front' ? foot_ : 0, back = play3.foot === 'back' ? foot_ : 0;
    return [-1, 1].map(side => {
      const stepZ = side > 0 ? front * 0.34 : -back * 0.3, stepX = side < 0 ? back * 0.12 : front * 0.08;
      return [[s.x + stepX, 0.06, s.z + side * 0.25 + stepZ], [s.x + 0.08 + stepX * 0.6, 0.52, s.z + side * 0.19 + stepZ * 0.65], [s.x + 0.04, 0.86, s.z + side * 0.08]];
    });
  }
  const segDist = (p, a, b) => {
    const ab = v3.sub(b, a), t = clamp(v3.dot(v3.sub(p, a), ab) / Math.max(1e-9, v3.dot(ab, ab)), 0, 1);
    return Math.hypot(...v3.sub(p, v3.add(a, v3.mul(ab, t))));
  };
  function padHit(b) {
    const p = [b.x, b.y, b.z];
    for (const [foot, knee, hip] of legs(stance)) {
      if (segDist(p, foot, knee) < 0.105 || segDist(p, knee, hip) < 0.095) return true;
    }
    return false;
  }
  function edgeGap(s, b) {
    if (!s.swing || Math.abs(s.phi) > 1.6) return 9;
    const P = s.swing.pose, dir = batDir(P, s.phi), rel = v3.sub([b.x, b.y, b.z], P.hands);
    const along = v3.dot(rel, dir);
    if (along < SIM.bat.from - 0.05 || along > SIM.bat.to + 0.05) return 9;
    return Math.hypot(...v3.sub(rel, v3.mul(dir, along)));
  }
  // Where the ball would have gone after the pad, by Wobble's own flight
  function project(from) {
    const b = { ...from };
    let t = 0;
    while (b.z > 0 && t < 2) { const was = b.bounced; flight3(b, duo.delivery, 1 / 600); t += 1 / 600; if (!was && b.bounced && !UMP.ball.bounce) UMP.ball.projBounce = { x: b.x, z: b.z }; }
    return { x: b.x, y: b.y };
  }

  const plainStep = stepDelivery;
  stepDelivery = function (dt) {
    const B = UMP.ball;
    if (!B) return plainStep(dt);
    if (B.pad) return padded(dt);
    const before = { ...ball };
    plainStep(dt);
    if (duo.phase !== 'bowl' || !ball) { B.contact = duo.phase === 'live'; return; }
    if (!B.bounce && ball.bounced) B.bounce = { x: ball.x, z: ball.z };
    if (!B.cross && before.z > POPPING && ball.z <= POPPING) B.cross = { x: ball.x, y: ball.y };
    B.near = Math.min(B.near, edgeGap(stance, ball));
    if (ball.z < 2.4 && ball.z > -0.3 && padHit(ball)) {
      // the pad stops it: decide what it would have done, then let it drop
      const impact = { x: ball.x, y: ball.y, z: ball.z };
      const proj = project(before);
      const pitchedLeg = !!(B.bounce && B.bounce.x < -STUMP_W);
      const inLine = Math.abs(impact.x) <= STUMP_W, outsideOff = impact.x > STUMP_W;
      const shot = stance.used && !duo.left;
      const hits = Math.abs(proj.x) < STUMP_W && proj.y < STUMP_H && proj.y > 0;
      const out = !B.nb && !pitchedLeg && (inLine || (outsideOff && !shot)) && hits;
      B.pad = { t: 0, impact, proj, bounce: B.bounce, pitchedLeg, inLine, outsideOff, shot, hits, out,
        close: hits || (Math.abs(proj.x) < STUMP_W + 0.12 && proj.y < STUMP_H + 0.15) };
      ball.vz = Math.abs(ball.vz) * 0.12; ball.vx = ball.vx * 0.25 + R(-0.6, 0.6); ball.vy = R(0.4, 1.2);
    }
  };
  function padded(dt) {
    const B = UMP.ball, P = B.pad;
    P.t += dt;
    ball.vy -= SIM.g * dt; ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
    if (ball.y < SIM.ball) { ball.y = SIM.ball; ball.vy = Math.abs(ball.vy) * 0.3; ball.vx *= 0.8; ball.vz *= 0.8; }
    if (P.t < 0.55) return;
    if (P.close || P.out) return appeal('lbw', P.out, () => wicket('LBW'), () => deadBall('Not out: off the pad'), { lbw: lbwFacts(P) });
    return deadBall('Off the pad: no run');
  }
  const lbwFacts = P => ({
    pitched: P.bounce ? (P.bounce.x < -STUMP_W ? 'outside leg' : P.bounce.x > STUMP_W ? 'outside off' : 'in line') : 'full toss',
    impact: P.inLine ? 'in line' : P.outsideOff ? 'outside off' : 'outside leg',
    wickets: P.hits ? 'hitting' : 'missing', shot: P.shot, nb: UMP.ball.nb,
    bounce: P.bounce, impactAt: P.impact, proj: P.proj
  });

  // ---------- appeals ----------
  UMP.resolving = false;
  function appeal(type, truthOut, give, keep, extra) {
    const B = UMP.ball;
    if (!B || B.appeal) { return (truthOut ? give : keep)(); }
    B.appeal = { type, truthOut, give, keep, extra: extra || {} };
    paused = true; UMP.state = 'appeal';
    emit('appeal', { type, truthOut, nb: B.nb, footCm: B.footCm, ...extra, summary: summary() });
  }
  UMP.decide = function (out) {
    const B = UMP.ball;
    if (!B || !B.appeal || UMP.state !== 'appeal') return;
    const A = B.appeal;
    A.given = out; paused = false; UMP.state = 'ball';
    UMP.resolving = true;
    try { (out ? A.give : A.keep)(); } finally { UMP.resolving = false; }
  };

  const plainWicket = wicket;
  wicket = function (why) {
    if (UMP.resolving || !UMP.ball) return plainWicket(why);
    const type = /^Bowled/.test(why) ? 'bowled' : /^Caught/.test(why) ? 'caught' : /^Run out/.test(why) ? 'runout' : 'other';
    const nb = UMP.ball.nb && type !== 'runout';
    const keeper = type === 'caught' && duo.map && duo.map.held && duo.map.held.role === 'keeper';
    const done = duo.done;
    appeal(type, !nb, () => plainWicket(why), () => { duo.done = type === 'caught' ? 0 : done; deadBall(type === 'bowled' ? 'Not out' : done ? `${done} run${done > 1 ? 's' : ''}` : 'Not out'); }, { keeper });
  };

  const plainDead = deadBall;
  deadBall = function (why) {
    const B = UMP.ball;
    if (UMP.resolving || !B || B.appeal) return plainDead(why);
    // a close miss past the edge: the keeper and bowler go up
    if (/^Missed|^Left/.test(why) && B.near < 0.17 && !B.pad && Math.random() < 0.65) {
      return appeal('caughtBehind', false, () => { duo.done = 0; plainWicket('Caught!'); }, () => plainDead(why), { gap: Math.round(B.near * 100) });
    }
    // a throw that just failed to beat the batter home
    const m = duo.map;
    if (m && m.throwTo && !m.back && duo.done > 0 && duo.clock - B.lastDone < 0.3 && /run/.test(why)) {
      return appeal('runout', false, () => plainWicket('Run out!'), () => plainDead(why), { margin: Math.round((duo.clock - B.lastDone) * 1000) });
    }
    return plainDead(why);
  };

  const plainFinish = finishBall;
  finishBall = function (why) {
    const B = UMP.ball, runs = duo.score - (duo.before || 0);
    plainFinish(why);
    if (!B) return;
    const wide = !B.contact && !B.pad && !!B.cross && (B.cross.x > WIDE_OFF || B.cross.x < -0.33 || B.cross.y > 1.95);
    B.truth = { wide: wide && !B.nb, nb: B.nb, four: /^FOUR/.test(why), six: /^SIX/.test(why), out: /^(Bowled|Caught|Run out|LBW)/.test(why) };
    if (/^LBW/.test(why)) {                   // Wobble marks bowled, caught and run out; LBW is ours
      duo.marks[duo.marks.length - 1] = 'W';
      const faced = duo.strikerAtStart ?? duo.striker;
      duo.outEnd = faced; duo.walk = { who: faced, len: 6, from: faced === duo.striker ? [105, 0] : [540, -38], stand: `${duo.stand.r} (${duo.stand.b})` };
      duo.t = duo.phase === 'over' ? 3.2 : 6;
    }
    UMP.state = 'after';
    emit('ballEnd', { why, runs, truth: B.truth, appeal: B.appeal && { type: B.appeal.type, truthOut: B.appeal.truthOut, given: B.appeal.given }, nb: B.nb, footCm: B.footCm, cross: B.cross, contact: B.contact, summary: summary() });
  };

  // The umpire's extras: one run, and the ball is bowled again
  UMP.extra = function (kind) {
    if (!duo) return;
    duo.score += 1; duo.before = duo.score; duo.recent[duo.recent.length - 1] = kind === 'wide' ? 'wd' : 'nb';
    const overEnded = duo.balls % 6 === 0;
    duo.balls -= 1;
    duo.marks[duo.marks.length - 1] = kind === 'wide' ? 'wd' : 'nb';
    if (overEnded) duo.striker = 1 - duo.striker;
    if (duo.phase === 'over' && duo.wickets < duo.cfg.wickets && !(duo.cfg.target && duo.score >= duo.cfg.target)) { duo.phase = 'result'; duo.verdict = null; }
    if (duo.cfg.target && duo.score >= duo.cfg.target) { duo.phase = 'over'; duo.verdict = matchResult(); }
    emit('score', summary());
  };
  // Five penalty runs, or runs corrected after a review
  UMP.addRuns = n => { if (duo) { duo.score += n; duo.before = duo.score; emit('score', summary()); } };

  // ---------- replays for the third umpire ----------
  let reviewing = null;
  UMP.replay = function (view) {
    return new Promise(resolve => {
      if (!duo) return resolve(false);
      const mid = UMP.state === 'appeal';
      if (mid) {
        if (!rec.length) return resolve(false);
        duo.last = { frames: rec.concat([snapshot()]), why: '', field: duo.field.map(f => ({ ...f })), trail: duo.trail.slice(), delivery: duo.delivery, shot: duo.shot, contact: duo.contact, runup: duo.runup };
      }
      const phase = duo.phase;
      if (mid) duo.phase = 'result';
      UMP.view = view || 'tv';
      if (!startReplay()) { duo.phase = phase; UMP.view = 'umpire'; return resolve(false); }
      reviewing = { resolve, phase, mid };
      paused = false;
    });
  };
  const plainStop = stopReplay;
  stopReplay = function () {
    const was = !!replay;
    plainStop();
    if (was && reviewing) {
      const r = reviewing; reviewing = null;
      UMP.view = 'umpire';
      if (r.mid) { duo.phase = r.phase; paused = true; }
      r.resolve(true);
    }
  };
  UMP.skipReplay = () => { if (replay) stopReplay(); };
  UMP.setView = v => { UMP.view = v; };

  // ---------- the clock ----------
  const plainUpdate = duoUpdate;
  duoUpdate = function (dt) {
    bat();
    const before = duo && duo.phase;
    plainUpdate(dt);
    if (duo && before !== 'ready' && duo.phase === 'ready' && UMP.state === 'after') { UMP.state = 'ready'; emit('ready', summary()); }
    if (duo && duo.phase === 'over' && UMP.state !== 'over' && duo.t <= 0) { UMP.state = 'over'; emit('inningsOver', { ...summary(), verdict: duo.verdict }); }
  };

  emit('loaded');
  if (window.parent && window.parent.D11Wobble) window.parent.D11Wobble.loaded(window);
})();
