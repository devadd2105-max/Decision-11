/* Decision 11 engine (from Hawk-Eye Lab) — 3D view on a 2D canvas: a pinhole camera, near-plane clipping and painter's sorting. */
(function (root) {
  'use strict';
  const HE = root.HE;
  const C = HE.C;

  const VIEWS = {
    hawk:      { t: [0, 0.4, 13.2], yaw: 0.22, pitch: 0.30, dist: 16.5, fov: 0.8 },
    broadcast: { t: [0, 0.5, 16],   yaw: 0.0,  pitch: 0.12, dist: 22, fov: 0.8 },
    side:      { t: [0, 0.7, 11],   yaw: Math.PI / 2, pitch: 0.06, dist: 16, fov: 0.8 },
    top:       { t: [0, 0, 10.6],   yaw: 0.0,  pitch: 1.50, dist: 25, fov: 0.8 },
    batter:    { t: [0, 0.5, 15.5], yaw: Math.PI, pitch: 0.07, dist: 9.5, fov: 0.8 },
    ground:    { t: [0, 0, 12],     yaw: 0.5,  pitch: 0.62, dist: 95, fov: 0.8 }
  };
  HE.VIEWS = VIEWS;

  function View3D(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = JSON.parse(JSON.stringify(VIEWS.hawk));
    this.goal = null;
    this.D = null;
    this.people = 'full';     // 'full', 'ghost' (batter only, see-through) or 'none'
    this.hideId = null;       // the person whose eyes the camera is using
    this.showTrack = true;    // draw the tracked path
    this.umpOut = false;      // the umpire's finger goes up
    this.time = Infinity;     // seconds of ball flight shown
    this.showPred = true;     // draw the predicted path (after impact)
    this.showCloud = true;
    this.cloudOn = false;     // the review has finished, so show the error cloud
    this.dirty = true;
    this.bindInput();
  }
  HE.View3D = View3D;

  View3D.prototype.setView = function (name) {
    const v = VIEWS[name];
    if (!v) return;
    const g = JSON.parse(JSON.stringify(v));
    if (g.fov == null) g.fov = 0.8;
    // pick the shorter way round for yaw
    while (g.yaw - this.cam.yaw > Math.PI) g.yaw -= 2 * Math.PI;
    while (this.cam.yaw - g.yaw > Math.PI) g.yaw += 2 * Math.PI;
    this.goal = g;
    this.dirty = true;
  };

  /** Camera at a person's eyes: convert eye + target into the orbit parameters. */
  View3D.prototype.setEye = function (e, instant) {
    const d = [e.eye[0] - e.target[0], e.eye[1] - e.target[1], e.eye[2] - e.target[2]];
    const dist = Math.hypot(d[0], d[1], d[2]);
    const g = { t: e.target.slice(), dist, pitch: Math.asin(d[1] / dist), yaw: Math.atan2(d[0], -d[2]), fov: e.fov || 0.6 };
    while (g.yaw - this.cam.yaw > Math.PI) g.yaw -= 2 * Math.PI;
    while (this.cam.yaw - g.yaw > Math.PI) g.yaw += 2 * Math.PI;
    if (instant) { this.cam = g; this.goal = null; } else this.goal = g;
    this.dirty = true;
  };

  View3D.prototype.step = function (dt) {
    if (!this.goal) return false;
    const k = 1 - Math.pow(0.0008, dt);
    const c = this.cam, g = this.goal;
    let done = true;
    for (const key of ['yaw', 'pitch', 'dist', 'fov']) {
      c[key] += (g[key] - c[key]) * k;
      if (Math.abs(g[key] - c[key]) > 1e-3) done = false;
    }
    for (let i = 0; i < 3; i++) {
      c.t[i] += (g.t[i] - c.t[i]) * k;
      if (Math.abs(g.t[i] - c.t[i]) > 1e-3) done = false;
    }
    if (done) { this.goal = null; }
    this.dirty = true;
    return true;
  };

  View3D.prototype.bindInput = function () {
    const cv = this.cv;
    let drag = null;
    const pts = new Map();
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      drag = { x: e.clientX, y: e.clientY };
      cv.classList.add('drag');
      this.goal = null;
    });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (this._pinch) { if (!(this.onZoom && this.onZoom(this._pinch / d))) this.zoom(this._pinch / d); }
        this._pinch = d;
        return;
      }
      if (!drag) return;
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      if (this.onDrag && this.onDrag(dx, dy)) { this.dirty = true; return; }
      this.cam.yaw -= dx * 0.008;
      this.cam.pitch = Math.max(-0.4, Math.min(1.52, this.cam.pitch + dy * 0.006));
      this.dirty = true;
      if (this.onUserMove) this.onUserMove();
    });
    const up = e => {
      pts.delete(e.pointerId);
      if (pts.size < 2) this._pinch = null;
      if (!pts.size) { drag = null; cv.classList.remove('drag'); }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); const f = Math.exp(e.deltaY * 0.001); if (!(this.onZoom && this.onZoom(f))) this.zoom(f); }, { passive: false });
  };
  View3D.prototype.zoom = function (f) {
    this.goal = null;
    this.cam.dist = Math.max(2.5, Math.min(60, this.cam.dist * f));
    this.dirty = true;
    if (this.onUserMove) this.onUserMove();
  };

  // ---------- camera ----------
  View3D.prototype.setupCamera = function () {
    const c = this.cam;
    const cp = Math.cos(c.pitch);
    const eye = [c.t[0] + c.dist * cp * Math.sin(c.yaw), c.t[1] + c.dist * Math.sin(c.pitch), c.t[2] - c.dist * cp * Math.cos(c.yaw)];
    let f = [c.t[0] - eye[0], c.t[1] - eye[1], c.t[2] - eye[2]];
    const fl = Math.hypot(f[0], f[1], f[2]); f = f.map(x => x / fl);
    // right = up x forward, so +x is on the right when looking down +z
    let r = [f[2], 0, -f[0]];
    const rl = Math.hypot(r[0], r[2]) || 1; r = r.map(x => x / rl);
    const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    this.eye = eye; this.f = f; this.r = r; this.u = u;
    this.F = (this.H / 2) / Math.tan((c.fov || 0.8) / 2);
  };
  View3D.prototype.toCam = function (p) {
    const d = [p[0] - this.eye[0], p[1] - this.eye[1], p[2] - this.eye[2]];
    return [d[0] * this.r[0] + d[1] * this.r[1] + d[2] * this.r[2],
      d[0] * this.u[0] + d[1] * this.u[1] + d[2] * this.u[2],
      d[0] * this.f[0] + d[1] * this.f[1] + d[2] * this.f[2]];
  };
  View3D.prototype.proj = function (c) {
    return [this.W / 2 + c[0] / c[2] * this.F, this.H / 2 - c[1] / c[2] * this.F];
  };
  const NEAR = 0.08;
  /** Project a world polygon, clipping it against the near plane. */
  View3D.prototype.poly = function (P) {
    const cs = P.map(p => this.toCam(p));
    const out = [];
    for (let i = 0; i < cs.length; i++) {
      const a = cs[i], b = cs[(i + 1) % cs.length];
      const ain = a[2] > NEAR, bin = b[2] > NEAR;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (NEAR - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]);
      }
    }
    return out.map(c => this.proj(c));
  };
  View3D.prototype.fillPoly = function (P, style, stroke) {
    const s = this.poly(P);
    if (s.length < 3) return;
    const g = this.ctx;
    g.beginPath();
    g.moveTo(s[0][0], s[0][1]);
    for (let i = 1; i < s.length; i++) g.lineTo(s[i][0], s[i][1]);
    g.closePath();
    if (style) { g.fillStyle = style; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.stroke(); }
  };
  /** World segment as screen points, clipped to the near plane. Returns null if hidden. */
  View3D.prototype.seg = function (a, b) {
    let ca = this.toCam(a), cb = this.toCam(b);
    if (ca[2] <= NEAR && cb[2] <= NEAR) return null;
    if (ca[2] <= NEAR) { const t = (NEAR - ca[2]) / (cb[2] - ca[2]); ca = ca.map((v, i) => v + (cb[i] - v) * t); }
    if (cb[2] <= NEAR) { const t = (NEAR - cb[2]) / (ca[2] - cb[2]); cb = cb.map((v, i) => v + (ca[i] - v) * t); }
    return { a: this.proj(ca), b: this.proj(cb), za: ca[2], zb: cb[2] };
  };
  View3D.prototype.line = function (a, b, style, w) {
    const s = this.seg(a, b);
    if (!s) return;
    const g = this.ctx;
    g.strokeStyle = style; g.lineWidth = w || 1;
    g.beginPath(); g.moveTo(s.a[0], s.a[1]); g.lineTo(s.b[0], s.b[1]); g.stroke();
  };

  // ---------- scene ----------
  View3D.prototype.resize = function () {
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const w = this.cv.clientWidth, h = this.cv.clientHeight;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) {
      this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
      this.dirty = true;
    }
    this.dpr = dpr; this.W = w; this.H = h;
  };

  View3D.prototype.setDelivery = function (D) { this.D = D; this.dirty = true; };

  /** Position along a sampled path at time t. */
  function at(pts, t) {
    if (!pts || !pts.length) return null;
    if (t <= pts[0].t) return pts[0].p;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].t >= t) {
        const a = pts[i - 1], b = pts[i];
        const f = (t - a.t) / ((b.t - a.t) || 1);
        return [a.p[0] + (b.p[0] - a.p[0]) * f, a.p[1] + (b.p[1] - a.p[1]) * f, a.p[2] + (b.p[2] - a.p[2]) * f];
      }
    }
    return pts[pts.length - 1].p;
  }
  HE.pathAt = at;

  View3D.prototype.render = function () {
    this.resize();
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.setupCamera();
    const W = this.W, H = this.H;

    // sky and stands
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0c1d33'); sky.addColorStop(1, '#0a2418');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);

    // stands and sight screens beyond the boundary
    this.drawStadium();
    // outfield with mowing stripes, inside an oval boundary
    const RX = 68, RZ = 74, ZC = C.zBat / 2;
    const ovalX = z => { const u = (z - ZC) / RZ; return u * u >= 1 ? 0 : RX * Math.sqrt(1 - u * u); };
    this.fillPoly(this.ovalPts(RX + 16, RZ + 16, ZC, 0), '#1a5a2c');
    for (let k = 0; k < 37; k++) {
      const z0 = ZC - RZ + k * 4, z1 = z0 + 4;
      const xa = ovalX(z0), xb = ovalX(z1);
      if (xa === 0 && xb === 0) continue;
      this.fillPoly([[-xa, 0, z0], [xa, 0, z0], [xb, 0, z1], [-xb, 0, z1]], k % 2 ? '#1f6b34' : '#237a3b');
    }
    // boundary rope
    const rope = this.ovalPts(RX, RZ, ZC, 0.02);
    for (let i = 0; i < rope.length; i++) this.line(rope[i], rope[(i + 1) % rope.length], 'rgba(255,255,255,.75)', 2);
    // 30-yard circle, dotted
    const ring = this.ovalPts(27.4, 27.4 + C.zBat / 2, ZC, 0.003);
    for (let i = 0; i < ring.length; i += 2) this.line(ring[i], ring[(i + 1) % ring.length], 'rgba(255,255,255,.35)', 1.5);
    // pitch
    const pw = C.pitchHalfW;
    this.fillPoly([[-pw, 0, -1.8], [pw, 0, -1.8], [pw, 0, C.zBat + 1.8], [-pw, 0, C.zBat + 1.8]], '#c8b07a');
    // worn areas near the creases
    for (const zc of [1.6, C.zBat - 1.6]) {
      this.fillPoly([[-0.9, 0.0005, zc - 1.2], [0.9, 0.0005, zc - 1.2], [0.9, 0.0005, zc + 1.2], [-0.9, 0.0005, zc + 1.2]], 'rgba(150,120,70,.25)');
    }
    // pitching zone between the outer edges of the stumps
    const hw = C.stumpHalfW;
    this.fillPoly([[-hw, 0.001, 0], [hw, 0.001, 0], [hw, 0.001, C.zBat], [-hw, 0.001, C.zBat]], 'rgba(110,160,255,.30)');
    // creases
    const white = 'rgba(255,255,255,.92)';
    for (const end of [0, 1]) {
      const zs = end ? C.zBat : 0, sgn = end ? -1 : 1;
      const zp = zs + sgn * C.crease;
      this.line([-1.32, 0.002, zs], [1.32, 0.002, zs], white, 1.5);
      this.line([-pw - 0.3, 0.002, zp], [pw + 0.3, 0.002, zp], white, 1.5);
      for (const sx of [-1.32, 1.32]) this.line([sx, 0.002, zp], [sx, 0.002, zs - sgn * 1.22], white, 1.5);
    }

    const D = this.D;
    const items = []; // depth-sorted drawables: { z, draw }
    const self = this;
    const addStumps = (zS) => {
      const c = this.toCam([0, 0.35, zS]);
      items.push({ z: c[2], draw: () => self.drawStumps(zS) });
    };
    addStumps(0); addStumps(C.zBat);

    if (D) {
      const t = this.time;
      const tImp = D.struck ? D.impact.t : Infinity;
      // bounce marks
      for (const b of D.bouncesAll) {
        if (b.t > t || b.t > tImp || !this.showTrack) continue;
        this.groundMark(b.p, '#ffffff', 0.09);
      }
      // the tracked path
      const actual = D.actual.filter(q => !q.after && q.t <= t);
      const curReal = at(D.actual.filter(q => !q.after), Math.min(t, tImp));
      if (curReal && actual.length) actual.push({ t: Math.min(t, tImp), p: curReal });
      if (this.showTrack) this.pushPath(items, actual, 'rgba(255,90,74,0.95)', 1);
      // shadow under the ball path
      for (let i = 1; this.showTrack && i < actual.length; i += 2) {
        const a = actual[i - 1].p, b = actual[i].p;
        this.line([a[0], 0.003, a[2]], [b[0], 0.003, b[2]], 'rgba(0,0,0,.18)', 2);
      }
      // the prediction
      if (D.struck && this.showPred && t > tImp) {
        const pred = D.predicted.filter(q => q.t <= t);
        const cur = at(D.predicted, t);
        if (cur) pred.push({ t, p: cur });
        this.pushPath(items, pred, 'rgba(89,168,255,0.75)', 1);
        if (cur) items.push({ z: this.toCam(cur)[2], draw: () => self.drawBall(cur, 'rgba(120,185,255,.85)', true) });
        // impact ring
        const ip = D.impact.p;
        items.push({ z: this.toCam(ip)[2] - 0.01, draw: () => self.ring(ip, '#ffd84a') });
      }
      // players
      this.pushPeople(items);
      // ball: in the bowler's hand before release
      let ballP = null;
      if (t < 0 && HE.bowlerHand) ballP = HE.bowlerHand(D, t);
      else if (t <= tImp) ballP = at(D.actual.filter(q => !q.after), t);
      else ballP = at(D.actual, t);
      if (ballP) {
        const pos = ballP;
        if (t >= 0) this.groundMark([pos[0], 0, pos[2]], 'rgba(0,0,0,.35)', C.r * 1.2, true);
        const faded = t > tImp && this.showPred;
        items.push({ z: this.toCam(pos)[2] - 0.02, draw: () => self.drawBall(pos, faded ? 'rgba(220,60,50,.55)' : '#d8352a', false) });
      }
      // error cloud at the stump plane
      if (D.struck && D.mc && this.showCloud && this.cloudOn) {
        const cz = this.toCam([0, 0.4, C.zBat - 0.01]);
        items.push({ z: cz[2] - 0.05, draw: () => self.drawCloud(D) });
      }
    }

    items.sort((a, b) => b.z - a.z);
    for (const it of items) it.draw();

    // labels
    if (D && this.showTrack) this.labels(D);
    this.dirty = false;
  };

  View3D.prototype.ovalPts = function (rx, rz, zc, y) {
    const P = [];
    for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2; P.push([Math.cos(a) * rx, y, zc + Math.sin(a) * rz]); }
    return P;
  };

  View3D.prototype.drawStadium = function () {
    const ZC = C.zBat / 2, N = 40;
    const faces = [];
    for (let i = 0; i < N; i++) {
      const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
      const p = (a, R, y) => [Math.cos(a) * R * 1.0, y, ZC + Math.sin(a) * R * 1.08];
      const quad = [p(a0, 80, 0), p(a1, 80, 0), p(a1, 96, 16), p(a0, 96, 16)];
      const c = this.toCam(p((a0 + a1) / 2, 88, 6));
      faces.push({ z: c[2], quad, shade: i % 2 });
    }
    faces.sort((a, b) => b.z - a.z);
    for (const f of faces) this.fillPoly(f.quad, f.shade ? '#25324a' : '#2b3954', 'rgba(10,16,28,.6)');
    // crowd speckle bands
    for (const f of faces) {
      const q = f.quad;
      const mid0 = [(q[0][0] + q[3][0]) / 2, 8, (q[0][2] + q[3][2]) / 2], mid1 = [(q[1][0] + q[2][0]) / 2, 8, (q[1][2] + q[2][2]) / 2];
      this.line(mid0, mid1, 'rgba(180,190,215,.18)', 3);
    }
    // sight screens behind each end
    for (const z of [-60, C.zBat + 60]) this.fillPoly([[-9, 0, z], [9, 0, z], [9, 9, z], [-9, 9, z]], '#e9ece8', 'rgba(0,0,0,.2)');
  };

  /** People: one depth-sorted item each, capsules sorted inside. */
  View3D.prototype.pushPeople = function (items) {
    const D = this.D;
    if (!D || this.people === 'none' || !HE.people) return;
    const list = HE.people(D, Math.min(this.time, 3), { out: this.umpOut });
    for (const pp of list) {
      if (pp.id === this.hideId) continue;
      if (this.people === 'ghost' && pp.id !== 'batter') continue;
      const c = this.toCam(pp.pos);
      if (c[2] < -2) continue;
      const self = this;
      const alpha = this.people === 'ghost' ? 0.4 : 1;
      items.push({ z: c[2], draw: () => self.drawPerson(pp, alpha) });
    }
  };
  View3D.prototype.drawPerson = function (pp, alpha) {
    const g = this.ctx;
    const segs = [];
    for (const cp of pp.caps) {
      const s = this.seg(cp[0], cp[1]);
      if (!s) continue;
      const zm = (s.za + s.zb) / 2;
      segs.push({ s, zm, w: Math.max(1, 2 * cp[2] * this.F / zm), col: cp[3] });
    }
    segs.sort((a, b) => b.zm - a.zm);
    g.globalAlpha = alpha; g.lineCap = 'round';
    for (const q of segs) {
      g.strokeStyle = 'rgba(20,24,32,.55)'; g.lineWidth = q.w + 1.6;
      g.beginPath(); g.moveTo(q.s.a[0], q.s.a[1]); g.lineTo(q.s.b[0] + 0.01, q.s.b[1]); g.stroke();
      g.strokeStyle = q.col; g.lineWidth = q.w;
      g.beginPath(); g.moveTo(q.s.a[0], q.s.a[1]); g.lineTo(q.s.b[0] + 0.01, q.s.b[1]); g.stroke();
    }
    g.globalAlpha = 1; g.lineCap = 'butt';
  };

  View3D.prototype.pushPath = function (items, pts, color, alpha) {
    const self = this;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1].p, b = pts[i].p;
      const s = this.seg(a, b);
      if (!s) continue;
      const zm = (s.za + s.zb) / 2;
      items.push({ z: zm, draw: () => {
        const g = self.ctx;
        const w = Math.max(2, 2 * C.r * self.F / zm);
        g.strokeStyle = color; g.globalAlpha = alpha; g.lineWidth = w; g.lineCap = 'round';
        g.beginPath(); g.moveTo(s.a[0], s.a[1]); g.lineTo(s.b[0], s.b[1]); g.stroke();
        g.globalAlpha = 1; g.lineCap = 'butt';
      } });
    }
  };

  View3D.prototype.groundMark = function (p, color, rad, filled) {
    const N = 18, P = [];
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; P.push([p[0] + Math.cos(a) * rad, 0.004, p[2] + Math.sin(a) * rad * 1.6]); }
    if (filled) this.fillPoly(P, color);
    else { this.fillPoly(P, 'rgba(255,255,255,.25)', color); }
  };

  View3D.prototype.ring = function (p, color) {
    const c = this.toCam(p);
    if (c[2] <= NEAR) return;
    const s = this.proj(c), rr = Math.max(5, 2.2 * C.r * this.F / c[2]);
    const g = this.ctx;
    g.strokeStyle = color; g.lineWidth = 2;
    g.beginPath(); g.arc(s[0], s[1], rr, 0, Math.PI * 2); g.stroke();
  };

  View3D.prototype.drawBall = function (p, color, ghost) {
    const c = this.toCam(p);
    if (c[2] <= NEAR) return;
    const s = this.proj(c), rr = Math.max(2.5, C.r * this.F / c[2]);
    const g = this.ctx;
    const grd = g.createRadialGradient(s[0] - rr * 0.35, s[1] - rr * 0.35, rr * 0.1, s[0], s[1], rr);
    grd.addColorStop(0, ghost ? 'rgba(220,240,255,.95)' : '#ff8a7a');
    grd.addColorStop(1, color);
    g.fillStyle = grd;
    g.beginPath(); g.arc(s[0], s[1], rr, 0, Math.PI * 2); g.fill();
    if (!ghost && rr > 5) { // seam
      g.strokeStyle = 'rgba(255,240,220,.7)'; g.lineWidth = Math.max(1, rr * 0.12);
      g.beginPath(); g.ellipse(s[0], s[1], rr * 0.25, rr * 0.95, 0.4, 0, Math.PI * 2); g.stroke();
    }
  };

  View3D.prototype.drawStumps = function (zS) {
    const g = this.ctx;
    const xs = [-C.stumpHalfW + C.stumpR, 0, C.stumpHalfW - C.stumpR];
    for (const x of xs) {
      const s = this.seg([x, 0, zS], [x, C.stumpH, zS]);
      if (!s) continue;
      const w = Math.max(1.5, 2 * C.stumpR * this.F / ((s.za + s.zb) / 2));
      g.strokeStyle = '#f1e6c8'; g.lineWidth = w; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(s.a[0], s.a[1]); g.lineTo(s.b[0], s.b[1]); g.stroke();
    }
    for (const [x0, x1] of [[xs[0], xs[1]], [xs[1], xs[2]]]) {
      const s = this.seg([x0, C.stumpH + 0.006, zS], [x1, C.stumpH + 0.006, zS]);
      if (!s) continue;
      g.strokeStyle = '#e8c766'; g.lineWidth = Math.max(1, 0.012 * this.F / s.za);
      g.beginPath(); g.moveTo(s.a[0], s.a[1]); g.lineTo(s.b[0], s.b[1]); g.stroke();
    }
  };

  View3D.prototype.drawCloud = function (D) {
    const g = this.ctx;
    for (const q of D.mc.pts) {
      const c = this.toCam([q[0], q[1], C.zBat - 0.02]);
      if (c[2] <= NEAR) continue;
      const s = this.proj(c);
      g.fillStyle = q[2] === 'hitting' ? 'rgba(255,90,74,.75)' : q[2] === 'uc' ? 'rgba(242,165,49,.8)' : 'rgba(80,220,140,.75)';
      g.fillRect(s[0] - 1.5, s[1] - 1.5, 3, 3);
    }
  };

  View3D.prototype.labels = function (D) {
    const g = this.ctx;
    g.font = '600 12px system-ui, sans-serif';
    const tag = (p, text, col, left) => {
      const c = this.toCam(p);
      if (c[2] <= NEAR) return;
      const s = this.proj(c);
      const w = g.measureText(text).width + 10;
      const x = left ? s[0] - 8 - w : s[0] + 8;
      g.fillStyle = 'rgba(6,12,22,.8)'; g.fillRect(x, s[1] - 22, w, 18);
      g.fillStyle = col; g.fillText(text, x + 5, s[1] - 9);
    };
    const tImp = D.struck ? D.impact.t : Infinity;
    if (D.bounce && D.bounce.t <= Math.min(this.time, tImp)) tag(D.bounce.p, 'Pitched ' + (C.zBat - D.bounce.p[2]).toFixed(1) + ' m', '#fff');
    if (D.struck && this.time >= tImp) tag(D.impact.p, 'Impact', '#ffd84a', true);
  };
})(typeof window !== 'undefined' ? window : globalThis);
