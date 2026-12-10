/* Decision 11 engine (from Hawk-Eye Lab) — the people on the field: batter, bowler, wicketkeeper, fielders and umpires.
 * Each figure is a set of capsules (two end points and a radius) in world space, built from a
 * simple skeleton. Time t is seconds from the moment of release (negative during the run-up).
 */
(function (root) {
  'use strict';
  const HE = root.HE;
  const C = HE.C;

  const COL = {
    whites: '#f1f0ea', whitesDark: '#d9d7cc', pads: '#fbfbf7', skin: '#8d5b3f', skin2: '#c58c63',
    helmet: '#1d2b5c', cap: '#1d2b5c', bat: '#e2c086', grip: '#20232a', gloves: '#f4f4f0',
    umpShirt: '#f5f5f5', umpTrousers: '#2b2b30', umpHat: '#f0ede2', keeperGloves: '#e9e2c8', shoes: '#ececec'
  };
  HE.COL = COL;

  const clamp01 = x => Math.max(0, Math.min(1, x));
  const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const lerp = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
  const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

  // ---------- local poses (x = person's right, y = up, z = forward) ----------
  const POSES = {
    stand:  { fL: [-0.12, 0, 0], fR: [0.12, 0, 0], kL: [-0.11, 0.5, 0.03], kR: [0.11, 0.5, 0.03], hip: [0, 0.95, 0], chest: [0, 1.35, 0], head: [0, 1.66, 0],
      sL: [-0.2, 1.43, 0], sR: [0.2, 1.43, 0], eL: [-0.25, 1.17, 0.02], eR: [0.25, 1.17, 0.02], hL: [-0.25, 0.92, 0.07], hR: [0.25, 0.92, 0.07] },
    ready:  { fL: [-0.22, 0, 0], fR: [0.22, 0, 0], kL: [-0.2, 0.45, 0.15], kR: [0.2, 0.45, 0.15], hip: [0, 0.83, -0.05], chest: [0, 1.2, 0.17], head: [0, 1.48, 0.3],
      sL: [-0.19, 1.28, 0.2], sR: [0.19, 1.28, 0.2], eL: [-0.23, 1.0, 0.26], eR: [0.23, 1.0, 0.26], hL: [-0.17, 0.74, 0.3], hR: [0.17, 0.74, 0.3] },
    slip:   { fL: [-0.26, 0, 0], fR: [0.26, 0, 0], kL: [-0.27, 0.42, 0.18], kR: [0.27, 0.42, 0.18], hip: [0, 0.68, -0.08], chest: [0, 1.05, 0.2], head: [0, 1.3, 0.33],
      sL: [-0.18, 1.12, 0.22], sR: [0.18, 1.12, 0.22], eL: [-0.2, 0.86, 0.38], eR: [0.2, 0.86, 0.38], hL: [-0.08, 0.66, 0.5], hR: [0.08, 0.66, 0.5] },
    crouch: { fL: [-0.26, 0, 0], fR: [0.26, 0, 0], kL: [-0.31, 0.34, 0.22], kR: [0.31, 0.34, 0.22], hip: [0, 0.5, -0.12], chest: [0, 0.88, 0.1], head: [0, 1.12, 0.24],
      sL: [-0.18, 0.96, 0.14], sR: [0.18, 0.96, 0.14], eL: [-0.16, 0.7, 0.36], eR: [0.16, 0.7, 0.36], hL: [-0.06, 0.46, 0.46], hR: [0.06, 0.46, 0.46] },
    umpire: { fL: [-0.14, 0, 0], fR: [0.14, 0, 0], kL: [-0.13, 0.5, 0.05], kR: [0.13, 0.5, 0.05], hip: [0, 0.93, -0.02], chest: [0, 1.32, 0.06], head: [0, 1.62, 0.1],
      sL: [-0.2, 1.4, 0.05], sR: [0.2, 1.4, 0.05], eL: [-0.22, 1.12, 0.14], eR: [0.22, 1.12, 0.14], hL: [-0.05, 0.98, 0.22], hR: [0.05, 0.98, 0.22] }
  };
  POSES.umpireOut = Object.assign({}, POSES.umpire, { eR: [0.24, 1.75, 0.08], hR: [0.16, 2.12, 0.14] });
  POSES.keeperUp = Object.assign({}, POSES.slip, { hip: [0, 0.78, -0.05], chest: [0, 1.15, 0.15], head: [0, 1.42, 0.28], sL: [-0.18, 1.22, 0.18], sR: [0.18, 1.22, 0.18] });

  function blendPose(a, b, s) {
    const o = {};
    for (const k in a) o[k] = lerp(a[k], b[k], s);
    return o;
  }

  /** Turn a local pose into capsules. base: feet position; f: facing (unit, horizontal). */
  function figure(pose, base, f, scale, look) {
    const r = [f[2], 0, -f[0]];
    const W = p => [base[0] + (r[0] * p[0] + f[0] * p[2]) * scale, base[1] + p[1] * scale, base[2] + (r[2] * p[0] + f[2] * p[2]) * scale];
    const J = {};
    for (const k in pose) J[k] = W(pose[k]);
    const hipL = W([pose.hip[0] - 0.1, pose.hip[1], pose.hip[2]]), hipR = W([pose.hip[0] + 0.1, pose.hip[1], pose.hip[2]]);
    const neck = lerp(J.chest, J.head, 0.45);
    const s = scale;
    const legC = look.legs, top = look.shirt;
    const caps = [
      [J.fL, J.kL, 0.06 * s, legC, 'shin'], [J.fR, J.kR, 0.06 * s, legC, 'shin'],
      [J.kL, hipL, 0.075 * s, legC, 'thigh'], [J.kR, hipR, 0.075 * s, legC, 'thigh'],
      [J.hip, J.chest, 0.15 * s, top, 'torso'], [J.chest, neck, 0.13 * s, top, 'chest'],
      [J.sL, J.eL, 0.045 * s, top, 'arm'], [J.sR, J.eR, 0.045 * s, top, 'arm'],
      [J.eL, J.hL, 0.04 * s, look.forearm || top, 'fore'], [J.eR, J.hR, 0.04 * s, look.forearm || top, 'fore'],
      [J.sL, J.sR, 0.07 * s, top, 'shoulders'],
      [J.fL, addv(J.fL, sc(f, 0.1 * s)), 0.045 * s, look.shoes || COL.shoes, 'shoe'], [J.fR, addv(J.fR, sc(f, 0.1 * s)), 0.045 * s, look.shoes || COL.shoes, 'shoe'],
      [J.hL, J.hL, (look.bigHands ? 0.06 : 0.04) * s, look.hands || COL.skin, look.bigHands ? 'glove' : 'hand'], [J.hR, J.hR, (look.bigHands ? 0.06 : 0.04) * s, look.hands || COL.skin, look.bigHands ? 'glove' : 'hand'],
      [J.head, J.head, 0.11 * s, look.head || COL.skin, look.head === COL.helmet || look.head === '#20263a' || look.head === '#1d2b5c' ? 'helmet' : 'head']
    ];
    if (look.hat === 'cap') caps.push([addv(J.head, [0, 0.06 * s, 0]), addv(J.head, addv([0, 0.05 * s, 0], sc(f, 0.13 * s))), 0.07 * s, COL.cap, 'cap']);
    if (look.hat === 'umpire') caps.push([addv(J.head, [0, 0.08 * s, 0]), addv(J.head, [0, 0.1 * s, 0]), 0.17 * s, COL.umpHat, 'umpHat']);
    return { caps, J, r, f };
  }

  // ---------- field placings (dx = metres towards the off side, dz = metres behind the batter's stumps) ----------
  const FIELD_PACE = [
    { id: 'keeper', name: 'Wicketkeeper', dx: 0.45, dz: 14, pose: 'crouch', keeper: true },
    { id: 'slip1', name: '1st slip', dx: 1.9, dz: 14.3, pose: 'slip' },
    { id: 'slip2', name: '2nd slip', dx: 3.5, dz: 13.8, pose: 'slip' },
    { id: 'gully', name: 'Gully', dx: 12, dz: 7.5, pose: 'ready' },
    { id: 'point', name: 'Point', dx: 24, dz: 0.5, pose: 'ready' },
    { id: 'cover', name: 'Cover', dx: 24, dz: -15, pose: 'ready' },
    { id: 'midoff', name: 'Mid-off', dx: 10, dz: -24, pose: 'ready' },
    { id: 'midon', name: 'Mid-on', dx: -10, dz: -24, pose: 'ready' },
    { id: 'sqleg', name: 'Square leg', dx: -30, dz: 3, pose: 'ready' },
    { id: 'fineleg', name: 'Fine leg', dx: -24, dz: 50, pose: 'ready' }
  ];
  const FIELD_SPIN = [
    { id: 'keeper', name: 'Wicketkeeper', dx: 0.35, dz: 0.75, pose: 'crouch', keeper: true },
    { id: 'slip1', name: 'Slip', dx: 1.2, dz: 1.9, pose: 'slip' },
    { id: 'shortleg', name: 'Short leg', dx: -2.4, dz: -1.3, pose: 'slip' },
    { id: 'point', name: 'Point', dx: 18, dz: 0.5, pose: 'ready' },
    { id: 'cover', name: 'Cover', dx: 20, dz: -12, pose: 'ready' },
    { id: 'midoff', name: 'Mid-off', dx: 9, dz: -22, pose: 'ready' },
    { id: 'midon', name: 'Mid-on', dx: -9, dz: -22, pose: 'ready' },
    { id: 'midwicket', name: 'Midwicket', dx: -22, dz: -9, pose: 'ready' },
    { id: 'sqleg', name: 'Square leg', dx: -30, dz: 2, pose: 'ready' },
    { id: 'fineleg', name: 'Fine leg', dx: -22, dz: 45, pose: 'ready' }
  ];

  HE.isSpin = D => D.P.speedKmh < 100;
  HE.preRoll = D => (HE.isSpin(D) ? 1.3 : 1.1);

  /** Field placings for this delivery, mirrored for a left-hander. */
  HE.fieldFor = function (D) {
    const off = D.off;
    return (HE.isSpin(D) ? FIELD_SPIN : FIELD_PACE).map(p => ({
      id: p.id, name: p.name, pose: p.pose, keeper: !!p.keeper,
      x: p.dx * off, z: C.zBat + p.dz
    }));
  };

  /** Where each person's eyes are, for the umpire and fielder cameras. */
  HE.eyeFor = function (D, id) {
    if (id === 'umpire') return { eye: [0.22, 1.66, -1.6], target: [0, 0.55, C.zBat - 0.6], fov: 0.40 };
    if (id === 'sqlegUmp') {
      const leg = -D.off;
      return { eye: [leg * 21, 1.62, C.zBat - C.crease], target: [0, 0.5, C.zBat - 1.0], fov: 0.5 };
    }
    const f = HE.fieldFor(D).find(p => p.id === id);
    if (!f) return null;
    const h = f.pose === 'crouch' ? 0.95 : f.pose === 'slip' ? 1.2 : 1.55;
    const near = Math.hypot(f.x, f.z - C.zBat) < 5;
    return { eye: [f.x, h, f.z], target: [0, 0.5, C.zBat - (near ? 1.4 : 1.0)], fov: near ? 0.85 : 0.5 };
  };

  // ---------- the batter ----------
  function batter(D, t) {
    const P = D.P, off = D.off, leg = -off;
    const f = [off, 0, 0];             // faces the off side
    const r = [0, 0, -off];            // right hand side: towards the keeper for a right-hander
    const tImp = D.struck ? D.impact.t : (D.atStumps ? D.atStumps.t : 0.5);
    const zPad = D.zPad, padX = D.padX;
    // front foot (the struck pad) strides from the stance to the impact point
    const F0 = [padX, 0, C.zBat - 1.35];
    const F1 = [padX, 0, zPad];
    const sStride = smooth((t - (tImp - 0.42)) / 0.32);
    const front = lerp(F0, F1, sStride);
    const backZ = Math.min(C.zBat - 0.1, Math.max(C.zBat - 0.75, front[2] + 0.45));
    const back = [padX + leg * 0.06, 0, backZ];
    const crouch = 0.06 + 0.06 * sStride;
    const mid = lerp(front, back, 0.5);
    const hip = addv(mid, [-off * 0.04, 0.93 - crouch, 0]);
    const hipF = addv(hip, sc(r, -0.1)), hipB = addv(hip, sc(r, 0.1));
    const knee = (foot, h) => addv(lerp(foot, h, 0.5), addv(sc(f, 0.1), [0, 0.02, 0]));
    const kF = knee(front, hipF), kB = knee(back, hipB);
    const lean = 0.06 + 0.1 * sStride;
    const chest = addv(hip, addv([0, 0.44, 0], addv(sc(f, 0.06), sc(r, -lean))));
    const neck = addv(chest, [0, 0.13, 0]);
    const head = addv(neck, addv([0, 0.14, 0], sc(r, -0.05)));
    const shF = addv(chest, addv([0, 0.08, 0], sc(r, -0.19)));
    const shB = addv(chest, addv([0, 0.08, 0], sc(r, 0.19)));

    // the bat: grip G and toe T
    const stanceG = addv(hip, addv(sc(f, 0.26), [0, 0.02, 0]));
    const stanceT = addv(back, addv(sc(f, 0.3), addv(sc(r, -0.05), [0, 0.03, 0])));
    const liftG = addv(shB, addv(sc(f, 0.18), [0, 0.02, 0]));
    const liftT = addv(liftG, addv([0, 0.55, 0], sc(r, 0.55)));
    const near = P.edge === 'bat-first' ? 0.13 : 0.3;
    const shotG = addv(front, addv(sc(f, near), addv([0, 0.78, 0], sc(r, -0.14))));
    const shotT = addv(shotG, addv([0, -0.74, 0], sc(r, -0.3)));
    const padG = addv(shB, addv([0, 0.28, 0], sc(r, 0.08)));
    const padT = addv(padG, addv([0, 0.62, 0], sc(r, 0.35)));
    const sLift = smooth((t - (tImp - 0.5)) / 0.25);
    let G = lerp(stanceG, liftG, sLift), T = lerp(stanceT, liftT, sLift);
    if (P.shot) {
      const sDown = smooth((t - (tImp - 0.2)) / 0.18);
      G = lerp(G, shotG, sDown); T = lerp(T, shotT, sDown);
    } else {
      const sUp = smooth((t - (tImp - 0.3)) / 0.2);
      G = lerp(G, padG, sUp); T = lerp(T, padT, sUp);
    }
    const elbow = sh => addv(lerp(sh, G, 0.5), addv([0, -0.07, 0], sc(f, 0.06)));
    const eF = elbow(shF), eB = elbow(shB);
    const dir = [T[0] - G[0], T[1] - G[1], T[2] - G[2]];
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const u = sc(dir, 1 / dl);
    const bladeA = addv(G, sc(u, 0.28)), bladeB = addv(G, sc(u, 0.86));
    const caps = [
      [front, kF, 0.075, COL.pads, 'pad'], [back, kB, 0.075, COL.pads, 'pad'],
      [kF, hipF, 0.08, COL.whites, 'thigh'], [kB, hipB, 0.08, COL.whites, 'thigh'],
      [hip, chest, 0.16, COL.whites, 'torso'], [chest, neck, 0.13, COL.whites, 'chest'], [shF, shB, 0.07, COL.whites, 'shoulders'],
      [shF, eF, 0.048, COL.whites, 'arm'], [shB, eB, 0.048, COL.whites, 'arm'],
      [eF, G, 0.042, COL.whitesDark, 'fore'], [eB, G, 0.042, COL.whitesDark, 'fore'],
      [front, addv(front, sc(f, 0.12)), 0.05, COL.shoes, 'shoe'], [back, addv(back, sc(f, 0.12)), 0.05, COL.shoes, 'shoe'],
      [G, bladeA, 0.018, COL.grip, 'grip'], [bladeA, bladeB, 0.052, COL.bat, 'flat'],
      [G, G, 0.055, COL.gloves, 'glove'],
      [head, head, 0.125, COL.helmet, 'helmet'], [addv(head, sc(r, -0.1)), addv(addv(head, sc(r, -0.11)), [0, -0.06, 0]), 0.05, '#9aa4b8', 'grille']
    ];
    return { id: 'batter', caps, pos: hip, f, G, T };
  }

  // ---------- the bowler ----------
  function bowler(D, t) {
    const P = D.P;
    const spin = HE.isSpin(D);
    const vRun = spin ? 3.2 : 6.2;
    const th0 = 0.55;                          // arm angle at release, radians forward of vertical
    const armL = 0.68;
    const scale = Math.max(0.85, Math.min(1.2, (P.releaseHeight - armL * Math.cos(th0)) / 1.43));
    const shoulderZ = C.crease - armL * Math.sin(th0);
    const side = P.releaseX >= 0 ? 1 : -1;     // follow-through drifts away from the stumps
    let bz, bx = P.releaseX - 0.2 * scale;
    if (t <= 0) bz = shoulderZ + vRun * t;
    else bz = shoulderZ + vRun * 0.45 * (1 - Math.exp(-t / 0.45));
    if (t > 0) bx += side * 2.8 * smooth(t / 0.7);   // peel off the pitch, out of the umpire's line of sight
    const f = [0, 0, 1];
    // running legs
    const phase = (t < -0.35 ? t * vRun * 1.6 : 0);
    let pose = blendPose(POSES.stand, POSES.stand, 0);
    pose = JSON.parse(JSON.stringify(pose));
    if (t < -0.3) {
      const sw = Math.sin(phase);
      pose.fL = [-0.12, Math.max(0, -sw) * 0.18, 0.38 * sw];
      pose.fR = [0.12, Math.max(0, sw) * 0.18, -0.38 * sw];
      pose.kL = [-0.11, 0.5, 0.18 * sw + 0.08];
      pose.kR = [0.11, 0.5, -0.18 * sw + 0.08];
      pose.chest = [0, 1.33, 0.08]; pose.head = [0, 1.63, 0.14];
    } else {
      // delivery stride: front (left) leg braced ahead, back leg behind
      const s = smooth((t + 0.3) / 0.25);
      pose.fL = lerp([-0.12, 0, 0.2], [-0.08, 0, 0.55], s);
      pose.kL = lerp([-0.11, 0.5, 0.2], [-0.09, 0.5, 0.5], s);
      pose.fR = lerp([0.12, 0.05, -0.2], [0.14, 0.15, -0.55], s);
      pose.kR = lerp([0.11, 0.5, -0.1], [0.13, 0.45, -0.3], s);
      pose.chest = [0, 1.34, 0.12]; pose.head = [0, 1.64, 0.2];
    }
    const fig = figure(pose, [bx, 0, bz], f, scale, { legs: COL.whites, shirt: COL.whites, hat: null, head: COL.skin });
    // bowling (right) arm: rotates through the vertical plane
    const shR = fig.J.sR, shL = fig.J.sL;
    let th;
    if (t < -0.35) th = -2.4 + 0.25 * Math.sin(phase);
    else if (t <= 0) th = -2.4 + (2.4 + th0) * smooth((t + 0.35) / 0.35);
    else th = th0 + (2.6 - th0) * smooth(t / 0.3);
    const armDir = [0, Math.cos(th), Math.sin(th)];
    const hand = addv(shR, sc(armDir, armL * scale));
    const elb = addv(shR, sc(armDir, armL * 0.5 * scale));
    const ph = th + 2.9;
    const lDir = [0, Math.cos(ph), Math.sin(ph)];
    const handL = addv(shL, sc(lDir, 0.6 * scale)), elbL = addv(shL, sc(lDir, 0.3 * scale));
    // replace the arm capsules
    const caps = fig.caps.filter((c, i) => ![6, 7, 8, 9, 13, 14].includes(i));
    caps.push([shR, elb, 0.045 * scale, COL.whites, 'arm'], [elb, hand, 0.04 * scale, COL.whites, 'fore'], [hand, hand, 0.04 * scale, COL.skin, 'hand']);
    caps.push([shL, elbL, 0.045 * scale, COL.whites, 'arm'], [elbL, handL, 0.04 * scale, COL.whites, 'fore'], [handL, handL, 0.04 * scale, COL.skin, 'hand']);
    return { id: 'bowler', caps, pos: fig.J.hip, hand, f };
  }
  HE.bowlerHand = (D, t) => bowler(D, t).hand;
  HE.figure = figure;
  HE.POSES = POSES;
  HE.blendPose = blendPose;
  HE.batterFig = batter;
  HE.bowlerFig = bowler;

  /** Everyone on the field at time t. opts.out: the umpire gives it out. */
  HE.people = function (D, t, opts) {
    opts = opts || {};
    const list = [];
    list.push(batter(D, t));
    list.push(bowler(D, t));
    const off = D.off;
    const tImp = D.struck ? D.impact.t : 0.5;
    for (const p of HE.fieldFor(D)) {
      // fielders walk in as the bowler runs up
      const walk = p.keeper || p.pose !== 'ready' ? 0 : 1.6 * smooth((t + 1.0) / 1.0);
      const dx = 0 - p.x, dz = (C.zBat - 1) - p.z, dl = Math.hypot(dx, dz) || 1;
      const base = [p.x + dx / dl * walk, 0, p.z + dz / dl * walk];
      const f = [dx / dl, 0, dz / dl];
      let pose = POSES[p.pose];
      if (p.keeper && !HE.isSpin(D)) pose = blendPose(POSES.crouch, POSES.keeperUp, smooth((t - (tImp - 0.35)) / 0.3));
      const look = p.keeper
        ? { legs: COL.pads, shirt: COL.whites, hands: COL.keeperGloves, bigHands: true, head: COL.helmet }
        : { legs: COL.whites, shirt: COL.whites, hat: 'cap', head: COL.skin2 };
      const fig = figure(pose, base, f, 1.0, look);
      list.push({ id: p.id, caps: fig.caps, pos: fig.J.hip });
    }
    // umpire at the bowler's end, behind the stumps
    const umpPose = opts.out ? POSES.umpireOut : POSES.umpire;
    const u1 = figure(umpPose, [0.15, 0, -1.6], [0, 0, 1], 1.0, { legs: COL.umpTrousers, shirt: COL.umpShirt, hat: 'umpire', head: COL.skin });
    list.push({ id: 'umpire', caps: u1.caps, pos: u1.J.hip });
    // square-leg umpire
    const leg = -off;
    const u2 = figure(POSES.umpire, [leg * 21, 0, C.zBat - C.crease], [-leg, 0, 0], 1.0, { legs: COL.umpTrousers, shirt: COL.umpShirt, hat: 'umpire', head: COL.skin2 });
    list.push({ id: 'sqlegUmp', caps: u2.caps, pos: u2.J.hip });
    return list;
  };
})(typeof window !== 'undefined' ? window : globalThis);
