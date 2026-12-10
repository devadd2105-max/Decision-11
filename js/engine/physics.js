/* Decision 11 engine (from Hawk-Eye Lab) — ball flight physics.
 * Units are SI throughout (m, s, kg, rad).
 * Axes: z runs down the pitch from the bowler's stumps (z = 0) to the batter's stumps (z = 20.12),
 * y is up, and x is across the pitch (+x is to the right when looking from behind the bowler).
 * Plain script: attaches everything to the global HE object so it runs from file:// and in Node tests.
 */
(function (root) {
  'use strict';
  const HE = root.HE || (root.HE = {});

  const C = {
    g: 9.81,          // gravitational field strength, N/kg
    rho: 1.20,        // air density, kg/m^3
    m: 0.160,         // ball mass, kg (Law 4: 155.9 g to 163 g)
    r: 0.0360,        // ball radius, m (circumference about 22.6 cm)
    Cd: 0.36,         // drag coefficient (rough sphere at these speeds)
    kMagnus: 0.30,    // lift coefficient per unit spin parameter (rw/v)
    maxCL: 0.25,      // cap on the Magnus lift coefficient
    pitchLen: 20.12,  // stump to stump, m (22 yards)
    crease: 1.22,     // popping crease in front of the stumps, m
    pitchHalfW: 1.525,// half the pitch width, m
    stumpHalfW: 0.1143, // half of 22.86 cm, outer edge to outer edge
    stumpH: 0.7112,   // top of the stumps, m (28 in)
    bailTop: 0.7239,  // top of the bails, m (stumps + 1.27 cm)
    stumpR: 0.018,    // stump radius, m
    padHalfW: 0.16,   // half the width of the batter's legs and pads seen by the ball, m
    bodyTop: 1.55,    // highest point of the body the ball can strike, m
    dt: 0.0005        // integration step, s
  };
  C.A = Math.PI * C.r * C.r;          // cross-sectional area
  C.I = 0.4 * C.m * C.r * C.r;        // moment of inertia of a solid sphere, 2/5 m r^2
  C.zBat = C.pitchLen;
  HE.C = C;

  // ---------- small vector helpers ----------
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.sqrt(dot(a, a));
  HE.vec = { add, sub, mul, dot, cross, len };

  /** +1 or -1: the sign of x on the batter's off side. A right-hander's off side is on the
   *  bowler's left, which is -x in these axes. */
  HE.offSign = handed => (handed === 'L' ? 1 : -1);

  /** Spin vector (rad/s) for a delivery type. Sidespin about the z axis makes the ball turn
   *  off the pitch; spin about the x axis is top or back spin and makes the ball dip or float. */
  HE.spinVector = function (type, rpm, handed) {
    const w = (rpm || 0) * 2 * Math.PI / 60;
    const off = HE.offSign(handed);
    // Contact point velocity from w_z is +x r w_z, so friction turns the ball towards -sign(w_z).
    // Turning to leg (towards -off) needs sign(w_z) = off.
    switch (type) {
      case 'off':    return [0.40 * w, 0, 0.92 * w * off];   // off-break: turns in to the batter
      case 'leg':    return [0.40 * w, 0, -0.92 * w * off];  // leg-break: turns away
      case 'googly': return [0.55 * w, 0, 0.83 * w * off];   // leg-spinner's ball that turns in
      case 'top':    return [w, 0, 0];                       // top-spin: dips, skids on
      case 'back':   return [-w, 0, 0];                      // back-spin (seam up): floats, stays low after bounce
      default:       return [0, 0, 0];
    }
  };

  /** Forces on the ball in flight, returned as acceleration. */
  function accel(v, w, env) {
    const speed = len(v);
    let a = [0, -C.g, 0];
    if (speed < 1e-6) return a;
    const q = 0.5 * C.rho * C.A * speed * speed; // dynamic pressure times area
    const vhat = mul(v, 1 / speed);
    // Drag: opposite to the velocity, F = 1/2 rho Cd A v^2
    a = add(a, mul(vhat, -q * C.Cd / C.m));
    // Swing: sideways force from the seam and the shine, F = 1/2 rho Cs A v^2, horizontal and
    // perpendicular to the velocity. Reverse swing: an old ball above about 35 m/s swings the other way.
    if (env.Cs) {
      const vh = Math.hypot(v[0], v[2]);
      if (vh > 1e-6) {
        let s = env.swingSign;
        if (env.ballOld && speed > 35) s = -s;
        const perp = [v[2] / vh, 0, -v[0] / vh]; // +x for a ball travelling down +z
        a = add(a, mul(perp, s * q * env.Cs / C.m));
      }
    }
    // Magnus: F = 1/2 rho CL A v^2 along (w x v), CL grows with the spin parameter rw/v
    const wl = len(w);
    if (wl > 1e-6) {
      const wxv = cross(w, v);
      const n = len(wxv);
      if (n > 1e-9) {
        const CL = Math.min(C.maxCL, C.kMagnus * C.r * wl / speed);
        a = add(a, mul(wxv, (q * CL / C.m) / n));
      }
    }
    return a;
  }
  HE.accel = accel;

  /** One fourth-order Runge-Kutta step. Spin is taken as constant in flight. */
  function rk4(p, v, w, env, h) {
    const k1v = accel(v, w, env), k1p = v;
    const v2 = add(v, mul(k1v, h / 2));
    const k2v = accel(v2, w, env), k2p = v2;
    const v3 = add(v, mul(k2v, h / 2));
    const k3v = accel(v3, w, env), k3p = v3;
    const v4 = add(v, mul(k3v, h));
    const k4v = accel(v4, w, env), k4p = v4;
    const np = add(p, mul(add(add(k1p, mul(k2p, 2)), add(mul(k3p, 2), k4p)), h / 6));
    const nv = add(v, mul(add(add(k1v, mul(k2v, 2)), add(mul(k3v, 2), k4v)), h / 6));
    return [np, nv];
  }

  /** Bounce with an impulse model.
   *  Normal: vy' = -e vy (coefficient of restitution).
   *  Tangential: friction acts against the slip of the contact point, up to mu times the normal
   *  impulse. For a solid sphere, the impulse that stops the slip completely is (2/7) m |u|.
   *  Then the seam deviates the ball by a set angle (positive towards the off side). */
  function bounce(v, w, env) {
    const vy = v[1];
    const Jn = C.m * (1 + env.e) * Math.abs(vy);
    const rc = [0, -C.r, 0]; // from centre to contact point
    const u = add(v, cross(w, rc));
    const ut = [u[0], 0, u[2]];
    const slip = len(ut);
    let nv = [v[0], -env.e * vy, v[2]];
    let nw = w.slice();
    let Jt = [0, 0, 0];
    if (slip > 1e-9) {
      const need = (2 / 7) * C.m * slip;
      const mag = Math.min(env.mu * Jn, need);
      Jt = mul(ut, -mag / slip);
      nv = add(nv, mul(Jt, 1 / C.m));
      nw = add(nw, mul(cross(rc, Jt), 1 / C.I));
    }
    if (env.seamRad) {
      const c = Math.cos(env.seamRad), s = Math.sin(env.seamRad) * env.offSignV;
      const vx = nv[0], vz = nv[2];
      nv = [vx * c + vz * s, nv[1], vz * c - vx * s];
    }
    return { v: nv, w: nw, Jn, Jt: len(Jt) };
  }
  HE.bounce = bounce;

  /** Integrate a flight.
   *  opts.maxZ   stop once the ball passes this z
   *  opts.maxT   stop after this long
   *  opts.stopAtFirstBounce
   *  opts.planeZ record the interpolated state where the ball crosses z = planeZ
   *  opts.maxBounces bounces allowed before the ball is treated as rolling (default 3)
   *  Returns { pts:[{t,p,v}], bounces:[{t,p,vIn,vOut,wIn,wOut}], plane, end } */
  function fly(p0, v0, w0, env, opts) {
    opts = opts || {};
    const maxZ = opts.maxZ != null ? opts.maxZ : C.zBat + 2;
    const maxT = opts.maxT || 4;
    const h = opts.dt || C.dt;
    const every = opts.every || 4;
    let p = p0.slice(), v = v0.slice(), w = w0.slice(), t = 0;
    const pts = [{ t, p: p.slice(), v: v.slice() }];
    const bounces = [];
    let plane = null, n = 0;
    const maxB = opts.maxBounces != null ? opts.maxBounces : 3;
    while (t < maxT && p[2] < maxZ) {
      let [np, nv] = rk4(p, v, w, env, h);
      let nt = t + h;
      // crossing the recording plane
      if (opts.planeZ != null && !plane && p[2] < opts.planeZ && np[2] >= opts.planeZ) {
        const f = (opts.planeZ - p[2]) / (np[2] - p[2]);
        plane = { t: t + f * h, p: add(p, mul(sub(np, p), f)), v: add(v, mul(sub(nv, v), f)), w: w.slice(), bounced: bounces.length };
      }
      // ground contact
      if (np[1] - C.r <= 0 && nv[1] < 0) {
        const f = Math.max(0, Math.min(1, (p[1] - C.r) / ((p[1] - C.r) - (np[1] - C.r))));
        const cp = add(p, mul(sub(np, p), f));
        cp[1] = C.r;
        const cv = add(v, mul(sub(nv, v), f));
        const ct = t + f * h;
        if (bounces.length >= maxB || Math.abs(cv[1]) < 0.3) {
          // rolling: stop the vertical motion and let the ball run on
          p = cp; v = [cv[0] * 0.98, 0, cv[2] * 0.98]; t = ct;
          pts.push({ t, p: p.slice(), v: v.slice() });
          if (len(v) < 0.2) break;
          // simple rolling step
          while (t < maxT && p[2] < maxZ && len(v) > 0.2) {
            const sp = len(v);
            const dec = 0.6; // rolling resistance, m/s^2
            const nsp = Math.max(0, sp - dec * h * 10);
            const np2 = add(p, mul(v, h * 10));
            if (opts.planeZ != null && !plane && p[2] < opts.planeZ && np2[2] >= opts.planeZ) {
              const f2 = (opts.planeZ - p[2]) / (np2[2] - p[2]);
              plane = { t: t + f2 * h * 10, p: add(p, mul(sub(np2, p), f2)), v: v.slice(), w: w.slice(), bounced: bounces.length };
            }
            v = mul(v, nsp / sp); p = np2; t += h * 10;
            pts.push({ t, p: p.slice(), v: v.slice() });
          }
          break;
        }
        const b = bounce(cv, w, env);
        bounces.push({ t: ct, p: cp.slice(), vIn: cv, vOut: b.v, wIn: w.slice(), wOut: b.w, Jn: b.Jn, Jt: b.Jt });
        p = cp; v = b.v; w = b.w; t = ct;
        pts.push({ t, p: p.slice(), v: v.slice(), bounce: true });
        if (opts.stopAtFirstBounce) break;
        continue;
      }
      p = np; v = nv; t = nt;
      if (++n % every === 0) pts.push({ t, p: p.slice(), v: v.slice() });
    }
    const last = pts[pts.length - 1];
    if (last.t !== t) pts.push({ t, p: p.slice(), v: v.slice() });
    return { pts, bounces, plane, end: { t, p, v, w } };
  }
  HE.fly = fly;

  /** Build the physics environment for a set of delivery parameters. */
  HE.envFor = function (P) {
    const off = HE.offSign(P.handed);
    return {
      Cs: P.swingCs || 0,
      swingSign: (P.swingDir || 1) * off, // +1 swing = away from the batter, towards the off side
      ballOld: !!P.ballOld,
      e: P.bounceE != null ? P.bounceE : 0.5,
      mu: P.friction != null ? P.friction : 0.3,
      seamRad: (P.seamDeg || 0) * Math.PI / 180,
      offSignV: off
    };
  };

  /** Find the release angles that make the ball land at (xb, zb): Newton's method with a
   *  finite-difference Jacobian. This is the bowler "aiming" at a spot. */
  HE.aim = function (p0, speed, w, env, xb, zb) {
    // drag-free first guess
    const dz = zb - p0[2], dx = xb - p0[0], dy = C.r - p0[1];
    const T0 = Math.hypot(dz, dx) / speed;
    let phi = Math.atan2(dy + 0.5 * C.g * T0 * T0, Math.hypot(dz, dx)) ;
    let psi = Math.atan2(dx, dz);
    const land = (ph, ps) => {
      const v0 = [speed * Math.sin(ps) * Math.cos(ph), speed * Math.sin(ph), speed * Math.cos(ps) * Math.cos(ph)];
      const f = fly(p0, v0, w, env, { stopAtFirstBounce: true, maxZ: 80, maxT: 6, dt: 0.001, every: 1000 });
      const b = f.bounces[0];
      const q = b ? b.p : f.end.p;
      return [q[0] - xb, q[2] - zb];
    };
    for (let it = 0; it < 30; it++) {
      const F = land(phi, psi);
      if (Math.abs(F[0]) < 1e-4 && Math.abs(F[1]) < 1e-4) break;
      const d = 1e-5;
      const Fa = land(phi + d, psi), Fb = land(phi, psi + d);
      const J = [[(Fa[0] - F[0]) / d, (Fb[0] - F[0]) / d], [(Fa[1] - F[1]) / d, (Fb[1] - F[1]) / d]];
      const det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
      if (Math.abs(det) < 1e-12) break;
      let dphi = -(J[1][1] * F[0] - J[0][1] * F[1]) / det;
      let dpsi = -(-J[1][0] * F[0] + J[0][0] * F[1]) / det;
      const lim = 0.05;
      dphi = Math.max(-lim, Math.min(lim, dphi));
      dpsi = Math.max(-lim, Math.min(lim, dpsi));
      phi += dphi; psi += dpsi;
    }
    return [speed * Math.sin(psi) * Math.cos(phi), speed * Math.sin(phi), speed * Math.cos(psi) * Math.cos(phi)];
  };

  /** Kinetic energy split: translational 1/2 m v^2 and rotational 1/2 I w^2. */
  HE.energy = (v, w) => ({ trans: 0.5 * C.m * dot(v, v), rot: 0.5 * C.I * dot(w, w) });
})(typeof window !== 'undefined' ? window : globalThis);
