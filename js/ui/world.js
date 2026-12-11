/* Decision 11 — the 3D match world seen from the umpire's position.
 * Built on the engine's View3D (canvas 2D projection). Everything is drawn in the delivery frame
 * (bowler's stumps at z = 0, striker's at z = L), and the camera is placed wherever the user is
 * standing for this over: behind the bowler's stumps or at square leg.
 */
(function (root) {
  'use strict';
  const D11 = root.D11, HE = root.HE, C = HE.C;
  const L = C.zBat;
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const lerp = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];

  function World(canvas) {
    HE.View3D.call(this, canvas);
    this.ball = null; this.M = null;
    this.time = -1.5;
    this.camMode = 'eyes';     // 'eyes' (where the umpire stands), 'free', 'tv:<name>'
    this.role = 'BEU';
    this.followBall = true;
    this.trail = false;        // optional visual aid: the ball's path
    this.showOut = false;
    this.signal = null;        // umpire signal being shown
    this.colours = { bat: '#1d2b5c', field: '#7a1f2b' };
    // the umpire's head: null = the eyes follow the play; {yaw, pitch} = where the user has turned to look
    this.head = null;
    this.zoomK = 1;           // binocular-style zoom of the umpire's view (pinch / wheel)
    this.introT = null;       // seconds into the walk-out (null when not playing the walk-out)
    this.walkOff = null;      // { who: 'S'|'N', t } a dismissed batter walking off
    const self = this;
    this.onDrag = function (dx, dy) {
      if (self.camMode !== 'eyes') return false;
      if (!self.head) {
        const f = self.f || [0, 0, 1];
        self.head = { yaw: Math.atan2(f[0], f[2]), pitch: Math.asin(Math.max(-1, Math.min(1, f[1]))) };
      }
      const k = 0.0045 * Math.max(0.35, (self.cam.fov || 0.6) / 0.6);
      self.head.yaw -= dx * k;
      self.head.pitch = Math.max(-1.25, Math.min(1.2, self.head.pitch + dy * k));
      if (self.onLook) self.onLook();
      return true;
    };
    this.onZoom = function (f) {
      if (self.camMode !== 'eyes') return false;
      self.zoomK = Math.max(0.25, Math.min(2.2, self.zoomK * f));
      self.dirty = true;
      return true;
    };
  }
  World.prototype = Object.create(HE.View3D.prototype);
  World.prototype.constructor = World;
  D11.World = World;
  /** Turn the umpire's head by an angle (radians), e.g. from the on-screen arrows. */
  World.prototype.turnHead = function (dYaw, dPitch) {
    const f = this.f || [0, 0, 1];
    if (!this.head) this.head = { yaw: Math.atan2(f[0], f[2]), pitch: Math.asin(Math.max(-1, Math.min(1, f[1]))) };
    this.head.yaw += dYaw; this.head.pitch = Math.max(-1.25, Math.min(1.2, this.head.pitch + (dPitch || 0)));
    // turning round with the buttons: bring the eyes up to the horizon so you see the ground, not your feet
    if (Math.abs(dYaw) > 0.3) this.head.pitch = Math.abs(dYaw) > 2 ? -0.03 : Math.max(-0.1, Math.min(0.15, this.head.pitch));
    this._turnGoal = null;
    this.dirty = true;
  };
  /** Back to following the play with your eyes. */
  World.prototype.recentre = function () { this.head = null; this.zoomK = 1; this.camMode = 'eyes'; this.dirty = true; };
  /** Which side of the pitch the bowler runs in on (+1 or -1). */
  World.prototype.bowlSide = function () { const b = this.ball; const rx = b && b.D ? b.D.P.releaseX : 0.4; return rx >= 0 ? 1 : -1; };
  /** Running lanes: the batters run either side of the pitch, clear of the umpire's line of sight. */
  World.prototype.lane = function (who) { const s = this.bowlSide(); return who === 'N' ? -s * 1.45 : s * 1.2; };
  /** Where the pavilion gate is (the batters walk off and on through it). */
  World.prototype.gate = function () { const bnd = this.M ? this.M.venue.boundary : { straight: 70 }; return [0, 0, L / 2 + bnd.straight * 1.02]; };

  World.prototype.setBall = function (ball, M, role, colours) {
    this.ball = ball; this.M = M; this.role = role; this.D = ball ? ball.D : null; this._chaser = null;
    if (colours) this.colours = colours;
    this.dirty = true;
  };

  /** Where the user's eyes are. */
  World.prototype.eyes = function () {
    const b = this.ball;
    const off = b ? b.off : -1, leg = -off;
    if (this.role === 'BEU') {
      // stand just to the side of the stumps, away from the bowler's run-up
      const rx = b && b.D ? b.D.P.releaseX : 0.4;
      const ex = rx >= 0 ? -0.22 : 0.22;
      return { eye: [ex, 1.68, -2.1], target: [0, 0.5, L - 0.6], fov: 0.46 };
    }
    return { eye: [leg * 19.5, 1.62, L - C.crease], target: [0, 0.6, L - 1.4], fov: 0.62 };
  };

  World.prototype.tvCam = function (name) {
    const b = this.ball, off = b ? b.off : -1;
    const ro = b && b.res.runout;
    const zEnd = ro ? (ro.end === 'bowler' ? C.crease : L - C.crease) : (b && b.res.stumping ? L - C.crease : C.crease);
    const cams = {
      sideOn: { eye: [off * 24, 0.9, zEnd], target: [0, 0.4, zEnd], fov: 0.18 },
      frontFoot: { eye: [-off * 6, 0.35, C.crease + 0.02], target: [0, 0.05, C.crease], fov: 0.22 },
      behindBowler: { eye: [0, 3.4, -14], target: [0, 0.6, L], fov: 0.28 },
      keeperEnd: { eye: [0.2, 2.2, L + 20], target: [0, 0.6, 0], fov: 0.3 },
      high: { eye: [0, 70, L / 2 + 0.01], target: [0, 0, L / 2], fov: 1.1 },
      rope: null
    };
    if (name === 'rope' && b && b.res.catch) { const p = b.res.catch.p; cams.rope = { eye: [p[0] * 0.8, 1.5, p[2] * 0.8 + L * 0.1], target: [p[0], 1.0, p[2]], fov: 0.35 }; }
    if (name === 'rope' && !cams.rope && b && b.hit) { const e = b.hit.flight.end.p; cams.rope = { eye: [e[0] * 0.75, 2, e[2] * 0.75 + L * 0.12], target: [e[0], 0.5, e[2]], fov: 0.4 }; }
    return cams[name] || cams.behindBowler;
  };

  World.prototype.applyCamera = function (instant) {
    if (this.camMode === 'eyes') this.setEye(this.eyes(), instant);
    else if (this.camMode.startsWith('tv:')) this.setEye(this.tvCam(this.camMode.slice(3)), instant);
  };

  // ---------------------------------------------------------------------------------------------
  // What is where at time t
  // ---------------------------------------------------------------------------------------------
  World.prototype.ballPos = function (t) {
    const b = this.ball; if (!b) return null;
    if (b.nonStriker) return null;
    if (t < 0) return HE.bowlerHand(b.D, t);
    const tc = b.tContact;
    if (b.contact === 'pad' || b.contact === 'body') return HE.pathAt(b.D.actual, Math.min(t, b.D.actual[b.D.actual.length - 1].t));
    if (b.hit && t >= tc) {
      const h = b.hit, tt = t - tc;
      const it = b.intercept;
      if (it && tt >= it.t) {
        // in the fielder's hands, then thrown
        const thr = this.throwPath();
        if (thr && t >= thr.t0) {
          const s = clamp01((t - thr.t0) / (thr.t1 - thr.t0));
          const p = lerp(thr.a, thr.b, s);
          p[1] += Math.sin(Math.PI * s) * thr.arc;
          return p;
        }
        return this.fielderPos(it.j, t).map((v, i) => i === 1 ? 1.0 : v);
      }
      return D11.posAt(h.flight.pts, tt);
    }
    const pts = b.flight.pts;
    const last = pts[pts.length - 1];
    if (t <= last.t) return HE.pathAt(pts, t);
    // past the stumps: into the keeper's gloves
    const kp = b.field[0];
    const s = clamp01((t - last.t) / 0.25);
    return lerp(last.p, [kp.x * 0.4, 0.7, Math.min(kp.z, L + 12)], s);
  };

  World.prototype.throwPath = function () {
    const b = this.ball, it = b.intercept;
    if (!it) return null;
    const tc = b.tContact;
    const from = [it.p[0], 1.6, it.p[2]];
    const ro = b.res.runout;
    if (ro) {
      const z = ro.end === 'bowler' ? 0 : L;
      return { t0: tc + it.t + 0.35, t1: ro.tBreak, a: from, b: [0.05, 0.4, z], arc: 1.5 };
    }
    if (b.res.catch) return null;
    const dist = Math.hypot(from[0], from[2] - L);
    const t0 = tc + it.t + 0.6;
    return { t0, t1: t0 + dist / 24, a: from, b: [0.3, 0.8, L + 0.4], arc: Math.min(6, dist / 9) };
  };

  World.prototype.fielderPos = function (j, t) {
    const b = this.ball, f = b.field[j];
    let p = [f.x, 0, f.z];
    // walk in with the bowler
    if (!f.keeper && Math.hypot(f.x, f.z - L) > 12) {
      const w = 1.4 * smooth((t + 1.0) / 1.0);
      const dx = -f.x, dz = (L - 1) - f.z, dl = Math.hypot(dx, dz) || 1;
      p = [f.x + dx / dl * w, 0, f.z + dz / dl * w];
    }
    if (b.intercept && b.intercept.j === j && b.hit) {
      const it = b.intercept, tc = b.tContact;
      const s = clamp01((t - tc - 0.25) / Math.max(0.2, it.t - 0.25));
      const goal = [it.p[0], 0, it.p[2]];
      p = lerp(p, goal, smooth(s));
    } else if (b.hit && !b.intercept && j !== 0) {
      // chase towards the rope if this fielder is nearest the ball's end point
      const e = b.hit.flight.end.p;
      if (this._chaser == null) {
        let best = 1e9;
        b.field.forEach((g, k) => { if (k === 0) return; const d = Math.hypot(g.x - e[0], g.z - e[2]); if (d < best) { best = d; this._chaser = k; } });
      }
      if (this._chaser === j) {
        const s = clamp01((t - b.tContact - 0.3) / 3);
        p = lerp(p, [e[0] * 0.97, 0, L / 2 + (e[2] - L / 2) * 0.97], smooth(s) * 0.9);
      }
    }
    return p;
  };

  /** Batters' positions along the pitch during running. side 'S' (striker) or 'N' (non-striker). */
  World.prototype.runnerZ = function (who, t) {
    const b = this.ball, rt = b.res.runTiming;
    const base = who === 'S' ? L - C.crease - 0.2 : C.crease - 0.5;
    if (!rt) return { z: base, running: false };
    let n = b.res.runs || 0;
    const ro = b.res.runout;
    const attempt = ro ? ro.k : n;
    if (!attempt) return { z: base, running: false };
    const tt = t - (b.tContact + rt.start - 0.45) - 0.45;
    if (tt < 0) return { z: base, running: false };
    const legT = rt.leg / rt.vb;
    const zA = L - C.crease, zB = C.crease;      // striker runs zA -> zB first
    const shortCm = b.res.shortRun ? b.res.shortRun.shortCm : 0;
    let z = who === 'S' ? zA : zB, dir = who === 'S' ? -1 : 1;
    let time = tt;
    for (let k = 1; k <= attempt; k++) {
      const target = dir < 0 ? zB : zA;
      let tgt = target - dir * 0.75; // the body stops short; the bat reaches over the line
      if (who === 'S' && k === 1 && shortCm) tgt = target - dir * (0.75 + shortCm / 100);
      if (time < legT) { z = z + (tgt - z) * (time / legT); return { z, running: true, dir }; }
      time -= legT; z = tgt;
      if (k === attempt) {
        // run-out: the attempted run ends where the margin says
        if (ro && k === ro.k) {
          const wrongMan = (who === 'S') === (ro.batter === b.strikerId);
          if (wrongMan) { const late = ro.marginS * rt.vb; z = tgt - dir * Math.max(-0.3, late); }
        }
        return { z, running: false, dir };
      }
      if (time < rt.turn) return { z, running: true, dir, turning: true };
      time -= rt.turn; dir = -dir;
    }
    return { z, running: false };
  };

  // ---------------------------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------------------------
  const look = (shirt, legs, extra) => Object.assign({ legs: legs || shirt, shirt, head: '#8d5b3f' }, extra || {});

  /** Follow the ball with the umpire's eyes (and the glance down at the front foot). */
  World.prototype.followCam = function () {
    // the walk-out: a sweep round the ground that settles at your position
    if (this.camMode === 'intro' && this.introT != null) {
      const T = this.introT, D = 9;
      const bnd = this.M ? this.M.venue.boundary : { straight: 70, square: 65 };
      const s = smooth(T / (D - 2));
      const a = 2.2 + T * 0.32;
      const R = (bnd.square + 30) * (1 - s) + 34 * s, y = 48 * (1 - s) + 9 * s;
      let e = { eye: [Math.sin(a) * R, y, L / 2 - Math.cos(a) * R], target: [0, 1.2, L / 2 + 6 * (1 - s)], fov: 0.9 - 0.25 * s };
      const k = smooth((T - (D - 2.2)) / 2.2);
      if (k > 0) { const u = this.eyes(); e = { eye: lerp(e.eye, u.eye, k), target: lerp(e.target, u.target, k), fov: e.fov + (u.fov - e.fov) * k }; }
      this.setEye(e, true);
      return;
    }
    // follow the ball with the eyes
    if (this.camMode === 'eyes' && this.followBall && this.ball) {
      const e = this.eyes();
      const bp = this.ballPos(this.time);
      // pre-delivery routine at the bowler's end: eyes down to the front foot at the crease, then up
      if (this.role === 'BEU' && this.time < 0.3) {
        const down = smooth((this.time + 0.9) / 0.4) * (1 - smooth((this.time - 0.04) / 0.22));
        if (down > 0) { e.target = lerp(e.target, [0, 0.02, C.crease + 0.6], down); e.fov = e.fov + (0.95 - e.fov) * down; }
      }
      if (bp && this.ball.hit && this.time > this.ball.tContact + 0.15) {
        const w = smooth((this.time - this.ball.tContact - 0.15) / 0.5);
        e.target = lerp(e.target, bp, w);
        e.fov = e.fov + (0.9 - e.fov) * w;
      }
      // a dismissed batter walking off: the eyes go with him
      if (this.walkOff && this.walkOff.at) {
        const w = smooth(this.walkOff.t / 1.2);
        e.target = lerp(e.target, [this.walkOff.at[0], 1.1, this.walkOff.at[2]], w);
        e.fov = e.fov + (0.55 - e.fov) * w;
      }
      // something catches your eye between balls: the eyes go to the fielder
      if (this.scene && this.ball && !this.head) {
        const at = this.fielderPos(this.scene.j, this.time);
        const w = smooth(this.scene.t / 0.9);
        e.target = lerp(e.target, [at[0], 1.0, at[2]], w);
        const d = Math.hypot(at[0] - e.eye[0], at[2] - e.eye[2]);
        e.fov = e.fov + (Math.max(0.05, Math.min(0.5, (this.scene.big ? 1.8 : 3.4) / Math.max(1, d))) - e.fov) * w;
      }
      // the user has turned their head: look that way from where you stand
      if (this.head) {
        const h = this.head, cp = Math.cos(h.pitch);
        e.target = [e.eye[0] + Math.sin(h.yaw) * cp * 25, e.eye[1] + Math.sin(h.pitch) * 25, e.eye[2] + Math.cos(h.yaw) * cp * 25];
        e.fov = Math.max(e.fov, 0.62);
      }
      e.fov = Math.max(0.08, Math.min(1.6, e.fov * this.zoomK));
      this.setEye(e, true);
    }
  };

  /** Which sets of stumps are broken at the current time. */
  World.prototype.brokenAt = function (t) {
    const b = this.ball, broken = { A: false, B: false };
    if (b) {
      if (b.contact === 'stumps' && b.flight.atStumps && t >= b.flight.atStumps.t) broken.B = true;
      if (b.res.runout && t >= b.res.runout.tBreak && !b.res.runout.fumbled) broken[b.res.runout.end === 'bowler' ? 'A' : 'B'] = true;
      if (b.res.stumping && t >= b.tContact + 0.25) broken.B = true;
      if (b.hitWicket && b.hitWicket.out && t >= b.tContact + 0.15) broken.B = true;
      if (b.nonStriker && t >= -0.3) broken.A = true;
    }
    return broken;
  };

  World.prototype.render = function () {
    this.resize();
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.followCam();
    this.setupCamera();
    const W = this.W, H = this.H;
    const M = this.M;
    const night = M && M.venue.lights && M.weather && M.weather.light === 'floodlit';
    const sky = g.createLinearGradient(0, 0, 0, H);
    if (night) { sky.addColorStop(0, '#050b18'); sky.addColorStop(1, '#0b1d14'); }
    else { sky.addColorStop(0, '#8fb6d9'); sky.addColorStop(0.55, '#c9dbe6'); sky.addColorStop(1, '#3e6b3e'); }
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    this.drawStands(night);
    const bnd = M ? M.venue.boundary : { straight: 70, square: 65 };
    const RX = bnd.square, RZ = bnd.straight, ZC = L / 2;
    this.fillPoly(this.ovalPts(RX + 8, RZ + 8, ZC, 0), '#2d6b37');
    const ovalX = z => { const u = (z - ZC) / RZ; return u * u >= 1 ? 0 : RX * Math.sqrt(1 - u * u); };
    for (let k = 0; k < Math.ceil(2 * RZ / 5); k++) {
      const z0 = ZC - RZ + k * 5, z1 = Math.min(ZC + RZ, z0 + 5);
      const xa = ovalX(z0), xb = ovalX(z1);
      this.fillPoly([[-xa, 0, z0], [xa, 0, z0], [xb, 0, z1], [-xb, 0, z1]], k % 2 ? '#2f7d3c' : '#348844');
    }
    const rope = this.ovalPts(RX, RZ, ZC, 0.05);
    for (let i = 0; i < rope.length; i++) this.line(rope[i], rope[(i + 1) % rope.length], 'rgba(255,255,255,.9)', 2.5);
    // fielding circle: 27.43 m from the line between the middle stumps
    const R = D11.SPEC.circleRadius, circ = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI + i / 24 * Math.PI; circ.push([Math.cos(a) * R, 0.004, Math.sin(a) * R]); }
    for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI; circ.push([Math.cos(a) * R, 0.004, L + Math.sin(a) * R]); }
    for (let i = 0; i < circ.length; i += 2) this.line(circ[i], circ[(i + 1) % circ.length], 'rgba(255,255,255,.55)', 1.6);
    // pitch, wear and creases
    const pw = C.pitchHalfW;
    this.fillPoly([[-pw, 0, -1.8], [pw, 0, -1.8], [pw, 0, L + 1.8], [-pw, 0, L + 1.8]], '#cdb98a');
    for (const zc of [1.0, L - 1.0]) this.fillPoly([[-0.9, 0.0006, zc - 1.0], [0.9, 0.0006, zc - 1.0], [0.9, 0.0006, zc + 1.0], [-0.9, 0.0006, zc + 1.0]], 'rgba(140,110,70,.28)');
    // protected area: dashed guides (umpires' reference only; not marked on a real pitch)
    if (this.showProtected) {
      const z0 = C.crease + 1.52, z1 = L - C.crease - 1.52;
      for (const x of [-0.305, 0.305]) for (let z = z0; z < z1; z += 0.8) this.line([x, 0.002, z], [x, 0.002, Math.min(z1, z + 0.4)], 'rgba(255,220,120,.6)', 1);
    }
    const white = 'rgba(255,255,255,.95)';
    for (const end of [0, 1]) {
      const zs = end ? L : 0, sgn = end ? -1 : 1, zp = zs + sgn * C.crease;
      this.line([-1.32, 0.002, zs], [1.32, 0.002, zs], white, 1.6);
      this.line([-pw - 0.3, 0.002, zp], [pw + 0.3, 0.002, zp], white, 1.6);
      for (const sx of [-1.32, 1.32]) this.line([sx, 0.002, zp], [sx, 0.002, zs - sgn * 1.22], white, 1.6);
      // wide guidelines at the striker's end (Oct 2026: judged against the legs at delivery; guides still marked)
      if (end) for (const sx of [-0.89, 0.89]) this.line([sx, 0.002, zp], [sx, 0.002, zp - 0.6], white, 1.2);
    }

    const items = [];
    const self = this;
    const b = this.ball, t = this.time;
    const broken = this.brokenAt(t);
    items.push({ z: this.toCam([0, 0.35, 0])[2], draw: () => self.stumps(0, broken.A) });
    items.push({ z: this.toCam([0, 0.35, L])[2], draw: () => self.stumps(L, broken.B) });
    if (b) {
      const off = b.off, leg = -off;
      const cols = this.colours;
      // bowler (stops in the delivery stride for a run-out attempt at the non-striker)
      const tb = b.nonStriker ? Math.min(t, -0.3) : t;
      const bw = HE.bowlerFig(b.D, tb);
      this.pushFig(items, bw.caps.map(c => [c[0], c[1], c[2], c[3] === HE.COL.whites ? cols.field : c[3], c[4]]), bw.pos);
      // striker
      const rS = this.runnerZ('S', t);
      if (!rS.running && rS.z === L - C.crease - 0.2 && !(b.res.runTiming && (b.res.runs || b.res.runout) && t > b.tContact + 0.5)) {
        const st = HE.batterFig(b.D, Math.min(t, (b.D.struck ? b.D.impact.t : b.tContact) + 0.6));
        this.pushFig(items, st.caps.map(c => [c[0], c[1], c[2], c[3] === HE.COL.whites ? cols.bat : c[3], c[4]]), st.pos);
      } else this.runner(items, [off * 0.35, 0, rS.z], rS, cols.bat, t);
      // non-striker
      let rN = this.runnerZ('N', t);
      if (b.nonStriker) {
        const zz = C.crease + (b.nonStriker.outOfGround ? 0.35 : -0.25);
        rN = { z: zz - 0.75, running: false, dir: 1 };
      }
      this.runner(items, [-off * 1.1, 0, rN.z], rN, cols.bat, t);
      // fielders
      b.field.forEach((f, j) => {
        const p = this.fielderPos(j, t);
        const face = [-(p[0]), 0, (L - 1) - p[2]];
        const fl = Math.hypot(face[0], face[2]) || 1;
        let pose = f.keeper ? HE.POSES.crouch : (Math.hypot(f.x, f.z - L) < 18 ? HE.POSES.slip : HE.POSES.ready);
        if (b.res.catch && b.res.catch.fielderIdx === j && t > b.tContact + b.intercept.t + 0.4) pose = HE.POSES.umpireOut;
        const lk = f.keeper ? look(cols.field, HE.COL.pads, { hands: HE.COL.keeperGloves, bigHands: true, head: '#20263a' }) : look(cols.field, cols.field, { hat: 'cap', head: '#c58c63' });
        const fig = HE.figure(pose, p, [face[0] / fl, 0, face[2] / fl], 1.0, lk);
        this.pushFig(items, fig.caps, fig.J.hip);
      });
      // helmet on the ground behind the keeper
      if (b.res.helmet) { const hp = [0.4, 0.1, L + 17]; items.push({ z: this.toCam(hp)[2], draw: () => self.blob(hp, 0.16, '#20263a') }); }
      // umpires (the one whose eyes we are using is hidden)
      const outSig = this.showOut;
      if (!(this.camMode === 'eyes' && this.role === 'BEU')) {
        const u = HE.figure(outSig && this.role === 'BEU' ? HE.POSES.umpireOut : HE.POSES.umpire, [0.15, 0, -1.6], [0, 0, 1], 1, look('#f2f2f2', '#2b2b30', { hat: 'umpire' }));
        this.pushFig(items, u.caps, u.J.hip);
      }
      if (!(this.camMode === 'eyes' && this.role === 'SEU')) {
        const u = HE.figure(HE.POSES.umpire, [leg * 19.5, 0, L - C.crease], [-leg, 0, 0], 1, look('#f2f2f2', '#2b2b30', { hat: 'umpire', head: '#c58c63' }));
        this.pushFig(items, u.caps, u.J.hip);
      }
      // ball
      const bp = this.ballPos(t);
      if (bp) {
        if (t >= 0) items.push({ z: this.toCam([bp[0], 0, bp[2]])[2] + 0.01, draw: () => self.groundMark([bp[0], 0, bp[2]], 'rgba(0,0,0,.3)', C.r * 1.3, true) });
        items.push({ z: this.toCam(bp)[2] - 0.02, draw: () => self.drawBall(bp, b.planned === 'tamper' ? '#c62f25' : '#d8352a') });
        if (this.trail && t > 0) {
          const pts = [];
          for (let s = 0; s <= t; s += 0.03) { const q = this.ballPos(s); if (q) pts.push({ p: q }); }
          this.pushPath(items, pts, 'rgba(255,230,120,.7)', 0.8);
        }
      }
    }
    items.sort((a, c) => c.z - a.z);
    for (const it of items) it.draw();
    this.dirty = false;
  };

  World.prototype.pushFig = function (items, caps, pos) {
    const c = this.toCam(pos);
    if (c[2] < -1) return;
    const self = this;
    items.push({ z: c[2], draw: () => self.drawPerson({ caps }, 1) });
  };

  World.prototype.runner = function (items, base, r, col, t) {
    const dir = r.dir || 1;
    const P = JSON.parse(JSON.stringify(HE.POSES.stand));
    if (r.running) {
      const ph = t * 9;
      const sw = Math.sin(ph);
      P.fL = [-0.12, Math.max(0, -sw) * 0.2, 0.4 * sw]; P.fR = [0.12, Math.max(0, sw) * 0.2, -0.4 * sw];
      P.kL = [-0.11, 0.5, 0.2 * sw + 0.1]; P.kR = [0.11, 0.5, -0.2 * sw + 0.1];
      P.chest = [0, 1.3, 0.15]; P.head = [0, 1.58, 0.24];
      P.hR = [0.15, 0.9, 0.55]; P.eR = [0.22, 1.1, 0.3];
    }
    const lk = { legs: HE.COL.pads, shirt: col, head: '#1d2b5c', hands: HE.COL.gloves };
    const f = [0, 0, dir];
    const fig = HE.figure(P, base, f, 1, lk);
    // the bat, carried forward (grounded and stretched when the batter reaches the crease)
    const h = fig.J.hR;
    const toe = [h[0], r.running ? 0.25 : 0.05, h[2] + dir * 0.75];
    fig.caps.push([h, toe, 0.04, HE.COL.bat]);
    this.pushFig(items, fig.caps, fig.J.hip);
  };

  World.prototype.stumps = function (z, broken) {
    this.drawStumps(z);
    if (broken) {
      // bails on the ground
      const g = this.ctx;
      for (const dx of [-0.25, 0.3]) { const s = this.seg([dx, 0.01, z + 0.3], [dx + 0.1, 0.01, z + 0.32]); if (s) { g.strokeStyle = '#e8c766'; g.lineWidth = 3; g.beginPath(); g.moveTo(s.a[0], s.a[1]); g.lineTo(s.b[0], s.b[1]); g.stroke(); } }
    }
  };
  World.prototype.drawStumps = function (zS, broken) {
    HE.View3D.prototype.drawStumps.call(this, zS);
  };

  World.prototype.blob = function (p, r, col) {
    const c = this.toCam(p); if (c[2] <= 0.1) return;
    const s = this.proj(c), rr = Math.max(2, r * this.F / c[2]);
    const g = this.ctx; g.fillStyle = col; g.beginPath(); g.arc(s[0], s[1], rr, 0, Math.PI * 2); g.fill();
  };

  World.prototype.drawStands = function (night) {
    const M = this.M, bnd = M ? M.venue.boundary : { straight: 70, square: 65 };
    const ZC = L / 2, N = 48, faces = [];
    for (let i = 0; i < N; i++) {
      const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
      const p = (a, k, y) => [Math.cos(a) * (bnd.square + k), y, ZC + Math.sin(a) * (bnd.straight + k)];
      const quad = [p(a0, 12, 0), p(a1, 12, 0), p(a1, 30, 18), p(a0, 30, 18)];
      faces.push({ z: this.toCam(p((a0 + a1) / 2, 20, 8))[2], quad, i });
    }
    faces.sort((a, b) => b.z - a.z);
    for (const f of faces) {
      this.fillPoly(f.quad, night ? (f.i % 2 ? '#1c2537' : '#212c42') : (f.i % 2 ? '#5b6577' : '#646f83'), 'rgba(10,16,28,.4)');
      const q = f.quad;
      for (const y of [5, 9, 13]) {
        const k = y / 18;
        this.line(lerp(q[0], q[3], k), lerp(q[1], q[2], k), night ? 'rgba(200,210,230,.18)' : 'rgba(240,235,220,.35)', 3);
      }
    }
    for (const z of [ZC - bnd.straight - 6, ZC + bnd.straight + 6]) this.fillPoly([[-10, 0, z], [10, 0, z], [10, 9, z], [-10, 9, z]], '#eef0ec', 'rgba(0,0,0,.25)');
    if (night) for (const a of [0.6, 2.5, 3.8, 5.6]) {
      const p = [Math.cos(a) * (bnd.square + 30), 45, ZC + Math.sin(a) * (bnd.straight + 30)];
      const c = this.toCam(p); if (c[2] > 0.1) { const s = this.proj(c); const g = this.ctx; const grd = g.createRadialGradient(s[0], s[1], 1, s[0], s[1], 30); grd.addColorStop(0, 'rgba(255,255,240,.95)'); grd.addColorStop(1, 'rgba(255,255,240,0)'); g.fillStyle = grd; g.fillRect(s[0] - 30, s[1] - 30, 60, 60); }
    }
  };

  // ---------------------------------------------------------------------------------------------
  // 2D field map: positions only. In assisted (beginner) mode it also counts.
  // ---------------------------------------------------------------------------------------------
  D11.drawFieldMap = function (cv, ball, M, opts) {
    opts = opts || {};
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const w = cv.clientWidth || 260, h = cv.clientHeight || 280;
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const bnd = M.venue.boundary;
    const sc = Math.min(w / (2 * bnd.square + 10), h / (2 * bnd.straight + 10));
    // the striker's end at the bottom of the map, bowler at the top
    const X = x => w / 2 + x * sc, Y = z => h / 2 + (z - L / 2) * sc;
    g.save(); g.beginPath(); g.ellipse(w / 2, h / 2, bnd.square * sc, bnd.straight * sc, 0, 0, Math.PI * 2); g.fillStyle = '#1d4a31'; g.fill(); g.clip();
    for (let k = -12; k < 12; k++) { if (k % 2) continue; g.fillStyle = 'rgba(255,255,255,.035)'; g.fillRect(0, h / 2 + k * 9 * sc, w, 9 * sc); }
    g.restore();
    g.beginPath(); g.ellipse(w / 2, h / 2, bnd.square * sc, bnd.straight * sc, 0, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(241,240,233,.85)'; g.lineWidth = 1.5; g.stroke();
    const R = D11.SPEC.circleRadius;
    g.setLineDash([3, 4]); g.strokeStyle = 'rgba(241,240,233,.45)'; g.lineWidth = 1;
    g.beginPath(); g.arc(X(0), Y(0), R * sc, Math.PI, 0); g.lineTo(X(R), Y(L)); g.arc(X(0), Y(L), R * sc, 0, Math.PI); g.closePath(); g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#b9a57a'; g.fillRect(X(-1.5), Y(-1), 3 * sc, (L + 2) * sc);
    if (!ball) return;
    const off = ball.off;
    // label the off and leg sides
    g.fillStyle = 'rgba(168,180,191,.9)'; g.font = '600 10px "IBM Plex Mono", ui-monospace, monospace'; g.textAlign = 'center';
    g.fillText('OFF', X(off * bnd.square * 0.55), Y(L / 2) );
    g.fillText('LEG', X(-off * bnd.square * 0.55), Y(L / 2));
    g.fillText('BOWLER', X(0), Y(-3.5)); g.fillText('STRIKER', X(0), Y(L + 5));
    if (opts.assist) {
      // square line through the popping crease at the striker's end
      g.strokeStyle = 'rgba(255,220,120,.6)'; g.beginPath(); g.moveTo(X(-bnd.square), Y(L - C.crease)); g.lineTo(X(bnd.square), Y(L - C.crease)); g.stroke();
    }
    const placed = [];
    ball.field.forEach((f, i) => {
      g.fillStyle = f.keeper ? '#C6F36B' : '#F1F0E9';
      g.beginPath(); g.arc(X(f.x), Y(f.z), 4.5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(16,25,35,.9)'; g.lineWidth = 1.5; g.stroke();
      if (opts.labels) {
        // labels only where they do not collide with one already drawn
        const tx = f.name.replace('Wicketkeeper', 'WK').replace(/ \(up\)/, ''), x = X(f.x), y = Y(f.z) - 8;
        g.font = '500 9px Inter, system-ui, sans-serif';
        const tw = g.measureText(tx).width;
        if (placed.every(r => Math.abs(r[0] - x) > (r[2] + tw) / 2 + 2 || Math.abs(r[1] - y) > 10)) { placed.push([x, y, tw]); g.fillStyle = 'rgba(241,240,233,.85)'; g.fillText(tx, x, y); }
      }
    });
    // the bowler
    g.fillStyle = '#9fd3ff'; g.beginPath(); g.arc(X(0.4), Y(-0.5), 4, 0, Math.PI * 2); g.fill();
    if (opts.assist) {
      const ck = ball.fieldCheck;
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(4, h - 44, w - 8, 40);
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = '11px system-ui, sans-serif';
      g.fillText('Outside circle: ' + ck.outside + ' (max ' + ck.maxOut + ')', 10, h - 28);
      g.fillText('Leg side: ' + ck.onSide + ' (max 5) • behind square leg: ' + ck.behindOn + ' (max 2)', 10, h - 12);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
