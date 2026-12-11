/* Decision 11 — the match world drawn with the WebGL renderer (D11.GL), in the style of
 * Wobble Cricket: lit, shadowed players with kits, helmets, caps and pads; a striped oval;
 * stands full of people in team colours; floodlights, sightscreens and a pavilion.
 * Positions and timings all come from D11.World (the same truth as the 2D view), so every
 * decision, replay and test sees exactly the same ball. Falls back to the 2D view without WebGL 2.
 */
(function (root) {
  'use strict';
  const D11 = root.D11, HE = root.HE, C = HE.C;
  if (!D11.World) return;
  const L = C.zBat, ZC = L / 2;
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const lerp = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
  const len = v => Math.hypot(v[0], v[1], v[2]);
  const unit = v => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const toHex = v => '#' + v.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  const shade = (c, k) => (c[0] === '#' ? toHex(hex(c).map(x => x * k)) : c);
  const mixHex = (a, b, t) => toHex(hex(a).map((x, i) => x + (hex(b)[i] - x) * t));

  const PITCH_COL = { flat: '#b39d72', green: '#9c9a68', damp: '#9a8662', dry: '#bba274', cracked: '#b39969', dusty: '#bfa67c' };
  const PITCH_KIND = { flat: 0, green: 1, damp: 2, dry: 3, cracked: 4, dusty: 5 };
  const SEATS = [['#2a3b55', '#3b4f6e'], ['#7a2e2e', '#94403c'], ['#24524f', '#2f6b66'], ['#5a4a1e', '#76612a'], ['#3d2d5e', '#53407a'], ['#1f4a2d', '#2b6440']];
  const FANS = ['#f1faee', '#ffb703', '#2b2d42', '#e63946', '#457b9d', '#adb5bd'];
  const SKIN = ['#8d5b3f', '#c58c63', '#6b4430', '#e0ac84', '#a86f4a'];
  const HAIR = '#20160f';

  function GLWorld(canvas) { D11.World.call(this, canvas); }
  GLWorld.prototype = Object.create(D11.World.prototype);
  GLWorld.prototype.constructor = GLWorld;
  D11.GLWorld = GLWorld;
  /** The world to use: WebGL when the browser has it, otherwise the 2D painter. */
  D11.makeWorld = cv => (D11.GL && D11.GL.ok ? new GLWorld(cv) : new D11.World(cv));

  // ---------------------------------------------------------------------------------------------
  // The ground: built once per venue and pair of kits
  // ---------------------------------------------------------------------------------------------
  const rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  function buildGround(M, cols, night) {
    const G = D11.GL, MAT = G.MAT, A = G.atlas;
    const v = M ? M.venue : { id: 'x', boundary: { straight: 70, square: 65 }, pitch: 'flat', capacity: 30000, lights: true };
    const RX = v.boundary.square, RZ = v.boundary.straight, RM = (RX + RZ) / 2;
    const vi = Math.max(0, parseInt(String(v.id).replace(/\D/g, ''), 10) - 1 || 0) % SEATS.length;
    const around = (a, g, y) => [Math.cos(a) * RX * g, y || 0, ZC + Math.sin(a) * RZ * g];
    const mat = m => G.material(m);
    // the land beyond the stands
    mat(MAT.plain);
    G.face([[-900, -0.05, -900], [900, -0.05, -900], [900, -0.05, 900], [-900, -0.05, 900]], night ? '#1a1f26' : '#5f6b55');
    // the outfield: one surface; mowing stripes, patches and the lighter square come from the grass shader
    mat(MAT.grass);
    const N = 120, grass = '#5f7b45';
    for (let i = 0; i < N; i++) {
      const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
      G.face([[0, 0, ZC], around(a0, 0.5), around(a1, 0.5)], grass);
      G.face([around(a0, 0.5), around(a0, 1.075), around(a1, 1.075), around(a1, 0.5)], grass);
    }
    // the boundary rope: a padded roll
    mat(MAT.cloth);
    for (let i = 0; i < 160; i++) G.limb(around(i / 160 * Math.PI * 2, 1, 0.08), around((i + 1) / 160 * Math.PI * 2, 1, 0.08), 0.16, i % 8 < 4 ? '#f4f4f0' : (night ? '#c1121f' : '#1d3557'), false);
    // 30-yard circle: dashes along two semicircles joined by straight lines
    mat(MAT.paint);
    const R = D11.SPEC.circleRadius, path = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI + i / 24 * Math.PI; path.push([Math.cos(a) * R, Math.sin(a) * R]); }
    for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI; path.push([Math.cos(a) * R, L + Math.sin(a) * R]); }
    path.push(path[0]);
    for (let i = 0; i + 1 < path.length; i++) {
      const p = path[i], q = path[i + 1], d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(d[0], d[1]) || 1, n = [-d[1] / l * 0.05, d[0] / l * 0.05];
      for (let s = 0; s < l; s += 2.4) {
        const e = Math.min(l, s + 0.9), P = [p[0] + d[0] * s / l, p[1] + d[1] * s / l], B = [p[0] + d[0] * e / l, p[1] + d[1] * e / l];
        G.face([[P[0] - n[0], 0.012, P[1] - n[1]], [B[0] - n[0], 0.012, B[1] - n[1]], [B[0] + n[0], 0.012, B[1] + n[1]], [P[0] + n[0], 0.012, P[1] + n[1]]], '#e8eee8');
      }
    }
    // the pitch: one strip; grain, wear, footholes and cracks are drawn by the pitch shader
    mat(MAT.pitch);
    const pc = PITCH_COL[v.pitch] || PITCH_COL.flat, pw = C.pitchHalfW;
    G.face([[-pw, 0.02, -1.8], [pw, 0.02, -1.8], [pw, 0.02, L + 1.8], [-pw, 0.02, L + 1.8]], pc);
    // creases, painted on
    mat(MAT.paint);
    const W = '#f7f7f2', y = 0.026, t = 0.025;
    const lineX = (x0, x1, z) => G.face([[x0, y, z - t], [x1, y, z - t], [x1, y, z + t], [x0, y, z + t]], W);
    const lineZ = (x, z0, z1) => G.face([[x - t, y, z0], [x + t, y, z0], [x + t, y, z1], [x - t, y, z1]], W);
    for (const end of [0, 1]) {
      const zs = end ? L : 0, sgn = end ? -1 : 1, zp = zs + sgn * C.crease;
      lineX(-1.32, 1.32, zs);
      lineX(-pw - 0.3, pw + 0.3, zp);
      for (const sx of [-1.32, 1.32]) lineZ(sx, Math.min(zp, zs - sgn * 1.22), Math.max(zp, zs - sgn * 1.22));
      if (end) for (const sx of [-0.89, 0.89]) lineZ(sx, zp - 0.6, zp);
    }

    // stands: concrete tiers with seat rows, a crowd in team colours, aisles and roofs
    const cap = v.capacity || 30000;
    const ROWS = Math.round(9 + Math.min(1, cap / 60000) * 9), twoTier = cap >= 40000;
    const rise = 0.42, depth = 0.85, base = 1.4;
    const seat = SEATS[vi];
    const count = 48, step = Math.PI * 2 / count;
    const pav = Math.PI / 2;            // the pavilion stands behind the striker's end
    const tierGap = twoTier ? Math.floor(ROWS / 2) : -1;
    const g0 = 1.1;                      // where the stands start (fraction of the boundary)
    const rowR = k => g0 + (k * depth + (twoTier && k > tierGap ? 2.5 : 0)) / RM;
    const rowY = k => base + k * rise + (twoTier && k > tierGap ? 3.2 : 0);
    const topY = rowY(ROWS), backR = rowR(ROWS);
    for (let i = 0; i < count; i++) {
      const a0 = i * step, a1 = a0 + step, mid = a0 + step / 2;
      const nearPav = Math.abs(Math.atan2(Math.sin(mid - pav), Math.cos(mid - pav))) < 0.24;
      const nearScreen = Math.abs(Math.atan2(Math.sin(mid + pav), Math.cos(mid + pav))) < 0.12;
      // advertising boards along the fence: textured panels with fictional sponsors
      for (let k = 0; k < 3; k++) {
        const b0 = a0 + step * (k + 0.02) / 3, b1 = a0 + step * (k + 0.98) / 3;
        G.quad([around(b1, 1.045, 0.02), around(b0, 1.045, 0.02), around(b0, 1.045, 0.92), around(b1, 1.045, 0.92)], A.board(i * 3 + k + vi * 5), '#ffffff', MAT.tex);
        mat(MAT.plain);
        G.face([around(b0, 1.049, 0), around(b1, 1.049, 0), around(b1, 1.049, 0.95), around(b0, 1.049, 0.95)], '#20242c');
      }
      if (nearPav || nearScreen) continue;
      // the wall in front of the stand
      mat(MAT.paint);
      G.face([around(a0, g0), around(a1, g0), around(a1, g0, base), around(a0, g0, base)], night ? '#2c3442' : '#3b4556');
      const aisle = i % 4 === 0;
      for (let k = 0; k < ROWS; k++) {
        const r0 = rowR(k), r1 = rowR(k + 1) - (twoTier && k === tierGap ? 2.5 / RM : 0), y0 = rowY(k), y1 = y0 + rise;
        mat(MAT.paint);
        G.face([around(a0, r0, y0), around(a1, r0, y0), around(a1, r0, y1), around(a0, r0, y1)], '#6b717b');                // riser
        mat(MAT.plain);
        G.face([around(a0, r0, y1), around(a1, r0, y1), around(a1, r1, y1), around(a0, r1, y1)], seat[(k + (i >> 1)) % 2]); // tread and seats
        if (twoTier && k === tierGap) {
          // the upper tier's fascia: a dark band with a strip of light
          const fr = rowR(k + 1) - 0.02 / RM;
          mat(MAT.paint);
          G.face([around(a0, fr, y1), around(a1, fr, y1), around(a1, fr, rowY(k + 1)), around(a0, fr, rowY(k + 1))], '#1c2230');
          mat(night ? MAT.lamp : MAT.paint);
          G.face([around(a0, fr - 0.01 / RM, rowY(k + 1) - 0.5), around(a1, fr - 0.01 / RM, rowY(k + 1) - 0.5), around(a1, fr - 0.01 / RM, rowY(k + 1) - 0.35), around(a0, fr - 0.01 / RM, rowY(k + 1) - 0.35)], night ? '#6a6550' : '#d9dde2');
          continue;
        }
        // spectators: strips of six people at a time, picked from the crowd sprites
        const arc = step * RM * (r0 + r1) / 2, n = Math.max(1, Math.round(arc / 3.3));
        for (let s = 0; s < n; s++) {
          if (aisle && s === 0) continue;                                       // a stairway
          const h = rnd(i * 31 + k, s);
          if (h < 0.08 + (k > ROWS * 0.8 ? 0.15 : 0)) continue;                   // empty seats, more at the back
          const s0 = a0 + step * s / n, s1 = a0 + step * (s + 1) / n, rr = (r0 + r1) / 2;
          const start = Math.floor(rnd(k * 7 + s, i) * (A.CROWD_N - 6));
          G.quad([around(s1, rr, y1 - 0.05), around(s0, rr, y1 - 0.05), around(s0, rr, y1 + 1.1), around(s1, rr, y1 + 1.1)], A.crowd(h < 0.55 ? 0 : 1, start, 6), '#ffffff', MAT.crowd);
        }
        if (aisle) {
          mat(MAT.metal);
          const s1 = a0 + step / n;
          G.limb(around(s1, r0, y1 + 0.9), around(s1, r1, y1 + 0.9), 0.04, '#9aa3ad', false);
        }
      }
      // the back wall and a roof on the bigger grounds
      mat(MAT.paint);
      G.face([around(a0, backR, 0), around(a1, backR, 0), around(a1, backR, topY + 2), around(a0, backR, topY + 2)], night ? '#252c38' : '#4a5363');
      if (cap >= 30000) {
        const ry = topY + 6, front = g0 + (backR - g0) * 0.25;
        mat(MAT.metal);
        if (i % 2 === 0) {
          G.limb(around(a0, backR, topY + 2), around(a0, backR, ry + 1.5), 0.5, '#aeb6c0', false);
          G.limb(around(a0, backR, ry + 1.5), around(a0, front, ry), 0.32, '#aeb6c0', false);      // cantilever truss
          G.limb(around(a0, backR, topY + 2), around(a0, (backR + front) / 2, ry + 0.8), 0.2, '#aeb6c0', false);
        }
        mat(MAT.plain);
        G.face([around(a0, front, ry), around(a1, front, ry), around(a1, backR, ry + 1.5), around(a0, backR, ry + 1.5)], night ? '#4d5b70' : '#dfe5ea');
        if (night) { mat(MAT.lamp); G.face([around(a0, front + 0.002, ry - 0.1), around(a1, front + 0.002, ry - 0.1), around(a1, front + 0.002, ry - 0.25), around(a0, front + 0.002, ry - 0.25)], '#5a5440'); }
      }
    }
    // sight screen behind the bowler (the far end from the pavilion)
    {
      const p = around(-pav, 1.06);
      mat(MAT.paint);
      G.box(-9, 9, 0, 7.5, p[2] - 0.6, p[2], '#f3f4f2', '#d8dcdf');
      mat(MAT.metal);
      for (const x of [-8, 0, 8]) G.limb([x, 0, p[2] - 0.9], [x, 7.2, p[2] - 0.9], 0.2, '#8d99ae', false);
    }
    // the pavilion: red brick with balconies and two towers, behind the striker
    {
      const z = ZC + RZ * 1.12, zb = z + 10;
      mat(MAT.plain);
      G.box(-17, 17, 0, 12, z, zb, '#9b4430', '#6c7078');
      for (let level = 0; level < 3; level++) {
        const yy = 2.2 + level * 3.2;
        mat(MAT.gloss);
        for (let x = -15; x <= 15; x += 2.3) G.box(x - 0.7, x + 0.7, yy, yy + 2, z - 0.1, z + 0.05, '#1e2430');
        mat(MAT.paint);
        G.box(-17.5, 17.5, yy - 0.55, yy - 0.2, z - 1, z, '#f1ede4');
        for (let x = -17; x <= 17; x += 1.2) G.limb([x, yy - 0.2, z - 0.95], [x, yy + 0.8, z - 0.95], 0.04, '#f1ede4', false);
        // members on the balconies
        for (let x = -16; x <= 16; x += 2.2) if (rnd(x, level) > 0.35) G.quad([[x + 1.1, yy - 0.2, z - 0.55], [x - 1.1, yy - 0.2, z - 0.55], [x - 1.1, yy + 0.95, z - 0.55], [x + 1.1, yy + 0.95, z - 0.55]], A.crowd(0, Math.floor(rnd(x, level + 9) * 40), 4), '#ffffff', MAT.crowd);
      }
      mat(MAT.plain);
      G.face([[-16, 12, z - 0.8], [16, 12, z - 0.8], [16, 15, zb - 3], [-16, 15, zb - 3]], '#6f757e');
      for (const x of [-16, 16]) {
        G.box(x - 2.6, x + 2.6, 0, 15, z - 0.5, z + 4.5, '#ab4c35', '#6c7078');
        mat(MAT.paint);
        G.box(x - 1.7, x + 1.7, 15, 16.8, z + 0.4, z + 3.6, '#f1ede4', '#d8d4ca');
        mat(MAT.metal);
        G.sphere([x, 16.8, z + 2], 1.7, '#7f8a8f', [1, 0.8, 1]);
        G.limb([x, 17.8, z + 2], [x, 20.3, z + 2], 0.16, '#d8d4ca');
        mat(MAT.plain);
      }
      // dugouts either side of the pavilion gate
      for (const x of [-11, 11]) {
        const zz = ZC + RZ * 1.06;
        mat(MAT.plain); G.box(x - 4, x + 4, 0, 2.2, zz, zz + 2.2, '#2b3240');
        mat(MAT.gloss); G.face([[x - 4, 2.2, zz - 0.4], [x + 4, 2.2, zz - 0.4], [x + 4, 2.4, zz + 2.2], [x - 4, 2.4, zz + 2.2]], 'rgba(170,200,220,1)');
      }
    }
    // the big screen above the sight screen: shows the live score
    {
      const z = ZC - RZ * 1.18;
      mat(MAT.plain);
      G.box(-13, 13, 6.5, 16.5, z - 1.4, z, '#1b2230');
      G.quad([[12, 7.2, z + 0.03], [-12, 7.2, z + 0.03], [-12, 15.8, z + 0.03], [12, 15.8, z + 0.03]], A.screen, '#ffffff', MAT.screen);
      mat(MAT.metal);
      for (const x of [-10, 10]) G.limb([x, 0, z - 0.7], [x, 6.5, z - 0.7], 0.6, '#8d99ae', false);
      // broadcast camera platform on top
      mat(MAT.plain); G.box(-2, 2, 16.5, 17, z - 1.4, z + 1.6, '#3a4252');
      mat(MAT.gloss); G.box(-0.3, 0.3, 17, 17.6, z + 0.4, z + 1.4, '#14161b');
    }
    // floodlights
    if (v.lights) for (const p of towers(M)) {
      const top = p.top, base = [top[0], 0, top[2]];
      mat(MAT.metal);
      G.limb(base, [top[0], top[1] - 2, top[2]], 1.0, '#c9ced6', false);
      const toward = unit([-top[0], 0, ZC - top[2]]), side = [-toward[2], 0, toward[0]];
      const at = (s, yy, f) => [top[0] + side[0] * s + toward[0] * (f || 0), yy, top[2] + side[2] * s + toward[2] * (f || 0)];
      mat(MAT.plain);
      G.face([at(-3.4, top[1] - 1.5), at(3.4, top[1] - 1.5), at(3.4, top[1] + 3), at(-3.4, top[1] + 3)], '#4a5568');
      mat(night ? MAT.lamp : MAT.gloss);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
        const s = -2.7 + c * 1.08, yy = top[1] - 0.9 + r * 1.3;
        G.face([at(s - 0.42, yy - 0.45, 0.15), at(s + 0.42, yy - 0.45, 0.15), at(s + 0.42, yy + 0.45, 0.15), at(s - 0.42, yy + 0.45, 0.15)], night ? '#fff6dc' : '#d6dbe0');
      }
    }
    mat(MAT.plain);
  }
  /** The four floodlight towers, as { top }. */
  function towers(M) {
    const v = M ? M.venue : { boundary: { straight: 70, square: 65 } };
    const RX = v.boundary.square, RZ = v.boundary.straight;
    return [0.7, 2.44, -0.7, -2.44].map(a => ({ top: [Math.cos(a) * RX * 1.5, 42, ZC + Math.sin(a) * RZ * 1.5] }));
  }

  // ---------------------------------------------------------------------------------------------
  // People: the engine's capsules become Wobble-style bodies with kits
  // ---------------------------------------------------------------------------------------------
  const KITS = {};
  function kitFor(shirt) {
    if (KITS[shirt]) return KITS[shirt];
    let trim = '#ffffff';
    for (const t of (D11.TEAMS || [])) if (t.colour === shirt) trim = t.alt;
    if (shirt === '#f2f2f2' || shirt === HE.COL.whites) trim = '#1d3557';
    return KITS[shirt] = { shirt, trim, dark: shade(shirt, 0.55) };
  }

  /** Draw one person from tagged capsules. f: the way the body faces; face: the way the head looks. */
  const SKINSET = new Set(SKIN.concat(['#8d5b3f', '#c58c63', '#6b4430']));
  function drawPerson(caps, f, opts) {
    const G = D11.GL, MAT = G.MAT;
    opts = opts || {};
    const was = G.material(MAT.cloth);
    const by = {};
    for (const c of caps) (by[c[4] || 'x'] = by[c[4] || 'x'] || []).push(c);
    const head = (by.head || by.helmet || [])[0];
    const shoulders = (by.shoulders || [])[0];
    const torso = (by.torso || [])[0], chest = (by.chest || [])[0];
    const side = shoulders ? unit(sub(shoulders[1], shoulders[0])) : unit(cross([0, 1, 0], f));
    const far = opts.far;
    let face = f;
    if (by.grille && head) face = unit(sub(by.grille[0][0], head[0]).map((v, i) => (i === 1 ? 0 : v)));
    else if (by.cap && head) face = unit(sub(by.cap[0][1], by.cap[0][0]).map((v, i) => (i === 1 ? 0 : v)));
    if (torso) {
      const kit = kitFor(torso[3]);
      const R = torso[2] / 0.15;
      const neck = chest ? chest[1] : add(torso[1], [0, 0.18, 0]);
      const base = add(torso[0], [0, -0.07 * R, 0]);
      const paint = (c, s, h) => (h < 0.08 ? kit.dark : (h > 0.7 && h < 0.78) || Math.abs(c) > 0.9 ? kit.trim : (s > 0.55 && c > 0.25 && h > 0.6 && h < 0.7 ? kit.trim : kit.shirt));
      G.material(MAT.cloth);
      G.loft(base, neck, side, [[0, 0.165 * R, 0.115 * R], [0.25, 0.15 * R, 0.105 * R], [0.62, 0.19 * R, 0.12 * R], [0.86, 0.2 * R, 0.11 * R], [1, 0.1 * R, 0.07 * R]], far ? kit.shirt : paint, far ? 8 : 14, f);
      if (head) { G.material(MAT.skin); G.limb(neck, lerp(neck, head[0], 0.55), 0.09 * R, (by.helmet ? (opts.skin || '#8d5b3f') : head[3]), false); G.material(MAT.cloth); }
      if (!far) G.limb(add(neck, mul(side, -0.06 * R)), add(neck, mul(side, 0.06 * R)), 0.035 * R, kit.trim);     // collar
      // shirt number on the back
      if (!far && opts.number != null) {
        const digits = String(opts.number).split('');
        const back = mul(f, -0.128 * R), c0 = add(lerp(base, neck, 0.72), back);
        const rr = unit([f[2], 0, -f[0]]), w = 0.085 * R, hgt = 0.13 * R;
        digits.forEach((d, k) => {
          const cx = add(c0, mul(rr, (k - (digits.length - 1) / 2) * w * 1.05));
          const p0 = add(cx, add(mul(rr, -w / 2), [0, -hgt / 2, 0])), p1 = add(cx, add(mul(rr, w / 2), [0, -hgt / 2, 0]));
          G.quad([p0, p1, add(p1, [0, hgt, 0]), add(p0, [0, hgt, 0])], G.atlas.digit(+d), kit.trim, MAT.tex);
        });
      }
    }
    if (shoulders) for (const p of [shoulders[0], shoulders[1]]) G.sphere(p, shoulders[2] * 0.95, shoulders[3], null, G.JOINT);
    const MATS = { head: MAT.skin, hand: MAT.skin, helmet: MAT.gloss, flat: MAT.wood, runbat: MAT.wood, shoe: MAT.plain, pad: MAT.plain, grip: MAT.cloth };
    for (const c of caps) {
      const tag = c[4], a = c[0], b = c[1], r = c[2], col = c[3];
      G.material(SKINSET.has(col) ? MAT.skin : (MATS[tag] != null ? MATS[tag] : MAT.cloth));
      switch (tag) {
        case 'torso': case 'chest': case 'shoulders': case 'grille': break;
        case 'arm': G.limb(a, b, r * 2.1, col); break;
        case 'fore': G.limb(a, b, r * 2, col); if (!far) G.limb(lerp(a, b, 0.86), lerp(a, b, 0.97), r * 2.2, kitFor(col).trim, false); break;
        case 'thigh': G.limb(a, b, r * 2.1, col); break;
        case 'shin': G.limb(a, b, r * 2, col); break;
        case 'pad': {
          G.limb(a, b, r * 2.5, col);
          if (!far) {
            G.sphere(lerp(a, b, 0.62), r * 1.45, col, [1, 0.8, 1], G.JOINT);          // knee roll
            const fr = mul(f, r * 0.9);
            for (const s of [-0.5, 0, 0.5]) G.limb(add(add(lerp(a, b, 0.1), fr), mul(side, s * r)), add(add(lerp(a, b, 0.95), fr), mul(side, s * r)), r * 0.5, shade(col, 0.92), false);
            G.limb(lerp(a, b, 0.9), b, r * 2.6, '#dfe3e8', false);                    // the top flap
          }
          break;
        }
        case 'shoe': G.limb(add(a, [0, 0.02, 0]), add(b, [0, 0.02, 0]), r * 1.8, col); if (!far) G.limb(a, b, r * 1.6, '#30343c', false); break;
        case 'hand': G.sphere(a, r, col, null, G.JOINT); break;
        case 'glove': G.sphere(a, r * 1.05, col, [1.15, 1, 1.15], G.JOINT); if (!far) G.limb(add(a, [0, -r * 0.4, 0]), add(a, [0, r * 0.4, 0]), r * 1.1, opts.gloveTrim || '#1d3557', false); break;
        case 'head': {
          G.sphere(a, r, col, [0.94, 1.06, 1], far ? G.COARSE : G.FINE);
          G.material(MAT.hair);
          if (!by.cap && !by.umpHat) G.dome(add(add(a, [0, r * 0.14, 0]), mul(face, -r * 0.06)), r * 1.03, opts.hair || HAIR, add([0, 1, 0], mul(face, -0.25)), 0.82, 1.15);
          G.material(MAT.skin);
          if (!far) features(a, r, face, col, opts.beard);
          break;
        }
        case 'helmet': {
          G.material(MAT.skin);
          G.sphere(add(a, mul(face, r * 0.08)), r * 0.86, opts.skin || '#8d5b3f');
          G.material(MAT.gloss);
          G.dome(add(a, [0, r * 0.05, 0]), r * 1.08, col, add([0, 1, 0], mul(face, -0.15)), 1.05);
          G.blade(add(add(a, mul(face, r * 0.95)), [0, r * 0.32, 0]), add(add(a, mul(face, r * 1.35)), [0, r * 0.24, 0]), r * 1.3, r * 0.08, col, [0, 1, 0]);
          if (!far) {
            G.material(MAT.skin);
            features(add(a, mul(face, r * 0.04)), r * 0.86, face, opts.skin || '#8d5b3f');
            G.material(MAT.metal);
            const fs = unit(cross([0, 1, 0], face));
            for (const yy of [0.12, -0.12, -0.38]) G.limb(add(add(a, mul(face, r * 1.02)), add(mul(fs, -r * 0.62), [0, r * yy, 0])), add(add(a, mul(face, r * 1.02)), add(mul(fs, r * 0.62), [0, r * yy, 0])), r * 0.07, '#b8c0cc', false);
            G.limb(add(a, add(mul(face, r * 1.02), [0, r * 0.12, 0])), add(a, add(mul(face, r * 1.02), [0, -r * 0.55, 0])), r * 0.07, '#b8c0cc', false);
          }
          break;
        }
        case 'cap': {
          const h = head ? head[0] : a, hr = head ? head[2] : 0.11;
          G.dome(add(h, [0, hr * 0.18, 0]), hr * 1.07, col, [0, 1, 0], 0.8);
          G.blade(add(add(h, mul(face, hr * 0.85)), [0, hr * 0.38, 0]), add(add(h, mul(face, hr * 1.55)), [0, hr * 0.3, 0]), hr * 1.2, hr * 0.06, shade(col, 0.85), [0, 1, 0]);
          break;
        }
        case 'umpHat': {
          G.loft(add(a, [0, -0.012, 0]), add(a, [0, 0.008, 0]), [1, 0, 0], [[0, r, r], [1, r * 0.98, r * 0.98]], col, 16);
          G.dome(a, r * 0.6, col, [0, 1, 0], 0.9);
          G.loft(add(a, [0, 0.008, 0]), add(a, [0, 0.03, 0]), [1, 0, 0], [[0, r * 0.62, r * 0.62], [1, r * 0.61, r * 0.61]], '#20263a', 14);
          break;
        }
        case 'grip': G.limb(a, b, r * 2, col); break;
        case 'flat': case 'runbat': {
          const fw = opts.batFace || [0, 0, -1];
          G.blade(a, b, 0.108, 0.035, col, fw);
          G.blade(lerp(a, b, 0.3), b, 0.05, 0.06, shade(col, 0.88), fw);           // the spine
          break;
        }
        default: G.limb(a, b, r * 2, col);
      }
    }
    // soft contact shadows: one under each shoe and a wider one under the body
    G.material(was);
    if (!opts.noShadow) {
      for (const c of (by.shoe || [])) {
        const m = lerp(c[0], c[1], 0.5), hgt = Math.max(0, m[1] - 0.04);
        if (hgt < 0.35) G.contact([m[0], 0.034, m[2]], 0.17, 0.12, 0.62 * (1 - hgt / 0.35), Math.atan2(c[1][2] - c[0][2], c[1][0] - c[0][0]));
      }
      if (opts.at) G.contact([opts.at[0], 0.033, opts.at[2]], 0.42, 0.42, 0.28);
    }
  }
  function features(h, r, face, skin, beard) {
    const G = D11.GL, MAT = G.MAT, s = unit(cross([0, 1, 0], face)), up = [0, 1, 0];
    const at = (fw, sd, uy) => add(h, add(mul(face, r * fw), add(mul(s, r * sd), mul(up, r * uy))));
    for (const k of [-1, 1]) {
      G.sphere(at(0.86, k * 0.34, 0.1), r * 0.12, '#f2efe8', null, G.TINY);                    // eye white
      G.material(MAT.gloss);
      G.sphere(at(0.95, k * 0.34, 0.1), r * 0.065, '#1a120d', null, G.TINY);                   // iris
      G.material(MAT.skin);
      G.limb(at(0.9, k * 0.18, 0.27), at(0.86, k * 0.5, 0.25), r * 0.07, shade(skin, 0.45), false, 6);   // brow
      G.sphere(at(0, k * 0.97, 0), r * 0.2, shade(skin, 0.92), [0.55, 1, 0.8], G.JOINT);      // ear
    }
    G.limb(at(0.93, 0, 0.08), at(1.08, 0, -0.18), r * 0.16, shade(skin, 0.95), true, 8);      // nose
    G.limb(at(0.92, -0.2, -0.42), at(0.92, 0.2, -0.42), r * 0.07, shade(skin, 0.7), false, 6); // mouth
    if (beard) { G.material(MAT.hair); G.dome(at(0.3, 0, -0.35), r * 0.85, beard, mul(add(face, [0, -0.6, 0]), 1), 0.7, 0.9); G.material(MAT.skin); }
  }

  // ---------------------------------------------------------------------------------------------
  // Running: the same legs and arms as Wobble's chasers, cycling with distance covered
  // ---------------------------------------------------------------------------------------------
  function runPose(base, phase, amp) {
    const P = JSON.parse(JSON.stringify(base));
    const sw = Math.sin(phase) * amp, lift = a => Math.max(0, a) * 0.22;
    P.fL = [-0.12, lift(-Math.sin(phase)) * amp, 0.42 * sw]; P.fR = [0.12, lift(Math.sin(phase)) * amp, -0.42 * sw];
    P.kL = [-0.11, 0.5, 0.22 * sw + 0.12 * amp]; P.kR = [0.11, 0.5, -0.22 * sw + 0.12 * amp];
    P.hip = [0, 0.93, 0]; P.chest = [0, 1.32, 0.12 * amp]; P.head = [0, 1.6, 0.2 * amp];
    P.sL = [-0.2, 1.4, 0.08 * amp]; P.sR = [0.2, 1.4, 0.08 * amp];
    P.eL = [-0.24, 1.15, -0.25 * sw]; P.eR = [0.24, 1.15, 0.25 * sw];
    P.hL = [-0.2, 1.05, 0.05 - 0.3 * sw]; P.hR = [0.2, 1.05, 0.05 + 0.3 * sw];
    return P;
  }

  /** Arm positions for something the umpire sees a fielder do between balls (local body frame). */
  function scenePose(kind, t, dur) {
    dur = dur || 5;
    const wob = Math.sin(t * 11) * 0.045;
    const front = { eL: [-0.21, 1.1, 0.14], eR: [0.21, 1.1, 0.14], hL: [-0.04, 1.0, 0.3], hR: [0.05 + wob, 1.0 + wob * 0.4, 0.3] };
    if (kind === 'sandpaper') {
      if (t > dur * 0.72) { const k = smooth((t - dur * 0.72) / 0.5); return Object.assign({}, front, { eR: [0.22, 1.05, 0.08], hR: lerp([0.05, 1.0, 0.3], [0.07, 0.86, 0.13], k) }); }
      return front;
    }
    if (kind === 'rub') return { eL: [-0.25, 1.17, 0.02], eR: [0.24, 1.08, 0.1], hL: [-0.25, 0.92, 0.07], hR: [0.17, 0.86 + wob * 1.5, 0.14] };
    if (kind === 'thumb') return Object.assign({}, front, { hR: [0.04 + wob * 0.3, 1.0, 0.3] });
    if (kind === 'mouth') {
      const ph = (t % 2.4) / 2.4;
      if (ph < 0.4) return { eL: [-0.21, 1.1, 0.14], hL: [-0.04, 1.0, 0.3], eR: [0.22, 1.25, 0.22], hR: [0.03, 1.58, 0.17] };
      return front;
    }
    if (kind === 'fake') {
      const k = smooth(t / 0.4), k2 = smooth((t - 0.4) / 0.25);
      const back = [0.32, 1.7, -0.3], fwd = [0.22, 1.45, 0.55];
      return { eL: [-0.25, 1.25, 0.25], hL: [-0.2, 1.35, 0.45], eR: [0.3, 1.45, -0.1], hR: lerp(lerp([0.25, 0.92, 0.07], back, k), fwd, k2) };
    }
    return {};
  }

  /** Everyone on the field at time t, as { caps, f, opts }. */
  GLWorld.prototype.cast = function (t) {
    const b = this.ball, out = [];
    if (!b) return out;
    const cols = this.colours, off = b.off, leg = -off;
    const recol = (caps, team) => caps.map(c => [c[0], c[1], c[2], c[3] === HE.COL.whites ? team : c[3] === HE.COL.whitesDark ? shade(team, 0.85) : c[3], c[4]]);
    // bowler
    const tb = b.nonStriker ? Math.min(t, -0.3) : t;
    const bw = HE.bowlerFig(b.D, tb);
    // between balls the bowler walks back to his mark, out of the umpire's line of sight
    if (this.scene) bw.caps = bw.caps.map(c => [add(c[0], [0, 0, -14]), add(c[1], [0, 0, -14]), c[2], c[3], c[4]]);
    let bcaps = recol(bw.caps, cols.field);
    if (b.suspect && b.suspect.bent && tb > -0.42 && tb < 0.02) {
      // a suspect action: the bowling arm is bent at the elbow, then snaps straight at release
      const fores = bcaps.filter(c => c[4] === 'fore'), arms = bcaps.filter(c => c[4] === 'arm');
      const k = fores[0] && fores[1] ? (fores[0][1][1] > fores[1][1][1] ? 0 : 1) : -1;
      if (k >= 0 && arms[k]) {
        const sh = arms[k][0], hand = fores[k][1];
        const bend = (b.suspect.deg / 30) * (1 - smooth((tb + 0.1) / 0.1));
        const mid = lerp(sh, hand, 0.5), side = unit(cross(sub(hand, sh), [0, 0, 1]));
        const el = add(mid, mul(side, 0.2 * bend));
        arms[k][1] = el; fores[k][0] = el;
      }
    }
    out.push({ caps: bcaps, f: bw.f || [0, 0, 1], opts: { skin: '#8d5b3f', number: 19, beard: '#17110c' }, at: bw.pos });
    // striker
    const rS = this.runnerZ('S', t);
    if (!rS.running && rS.z === L - C.crease - 0.2 && !(b.res.runTiming && (b.res.runs || b.res.runout) && t > b.tContact + 0.5)) {
      const st = HE.batterFig(b.D, Math.min(t, (b.D.struck ? b.D.impact.t : b.tContact) + 0.6));
      const caps = recol(st.caps, cols.bat).map(c => (c[4] === 'helmet' ? [c[0], c[1], c[2], shade(cols.bat, 0.6), c[4]] : c));
      const fw = st.G && st.T ? unit(cross(sub(st.T, st.G), [0, 1, 0])) : [0, 0, -1];
      if (fw[2] > 0) { fw[0] = -fw[0]; fw[2] = -fw[2]; }
      out.push({ caps, f: st.f || [off, 0, 0], opts: { batFace: fw, skin: '#6b4430' }, at: st.pos });
    } else if (!(this.walkOff && this.walkOff.who === 'S')) out.push(this.runnerFig([this.lane('S'), 0, rS.z], rS, cols.bat, t));
    // non-striker: stands wide of the pitch on the side away from the bowler's run-up
    let rN = this.runnerZ('N', t);
    if (b.nonStriker) { const zz = C.crease + (b.nonStriker.outOfGround ? 0.35 : -0.25); rN = { z: zz - 0.75, running: false, dir: 1 }; }
    const nx = b.nonStriker ? -off * 1.1 : this.lane('N');
    if (!(this.walkOff && this.walkOff.who === 'N')) out.push(this.runnerFig([nx, 0, rN.z], rN, cols.bat, t, true));
    // a dismissed batter walks off to the pavilion, bat under his arm
    if (this.walkOff) {
      const W = this.walkOff;
      if (!W.from) W.from = W.who === 'S' ? (rS.running || rS.z !== L - C.crease - 0.2 ? [this.lane('S'), 0, rS.z] : [off * 0.3, 0, L - C.crease - 0.2]) : [nx, 0, rN.z];
      const gate = this.gate(), d = sub(gate, W.from), dist = len(d), dir = unit([d[0], 0, d[2]]);
      const s = Math.max(0, W.t - 0.6) * 1.45;   // a pause, then a steady walk
      if (s < dist) {
        const at = add(W.from, mul(dir, s));
        W.at = at;
        const P = s > 0 ? runPose(HE.POSES.stand, s * 3.1, 0.28) : HE.POSES.stand;
        const fig = HE.figure(P, at, dir, 1, { legs: cols.bat, shirt: cols.bat, head: shade(cols.bat, 0.6), hands: HE.COL.gloves, bigHands: true });
        const caps = fig.caps.map(c => (c[4] === 'shin' ? [c[0], c[1], 0.075, HE.COL.pads, 'pad'] : c[4] === 'glove' ? [c[0], c[1], 0.05, c[3], 'glove'] : c));
        const h = fig.J.hR, tip = add(h, add(mul(dir, -0.55), [0, -0.35, 0]));
        caps.push([h, lerp(h, tip, 0.3), 0.018, HE.COL.grip, 'grip'], [lerp(h, tip, 0.3), tip, 0.05, HE.COL.bat, 'runbat']);
        out.push({ caps, f: dir, opts: { batFace: [1, 0, 0], skin: '#6b4430' }, at: fig.J.hip });
      } else W.at = null;
    }
    // fielders: they walk in, then chase, pick up and throw with running legs
    b.field.forEach((fd, j) => {
      const p = this.fielderPos(j, t), q = this.fielderPos(j, t - 0.06);
      const vel = [(p[0] - q[0]) / 0.06, 0, (p[2] - q[2]) / 0.06], speed = Math.hypot(vel[0], vel[2]);
      let f = unit([-p[0], 0, (L - 1) - p[2]]);
      const bp = this.ballPos(t);
      if (b.hit && t > b.tContact + 0.2 && bp) f = unit([bp[0] - p[0], 0, bp[2] - p[2]]);
      let pose = fd.keeper ? HE.POSES.crouch : (Math.hypot(fd.x, fd.z - L) < 18 ? HE.POSES.slip : HE.POSES.ready);
      if (fd.keeper && !HE.isSpin(b.D)) {
        const tImp = b.tContact || (b.flight.atCrease ? b.flight.atCrease.t : 0.6);
        pose = HE.blendPose(HE.POSES.crouch, HE.POSES.keeperUp, smooth((t - (tImp - 0.35)) / 0.3));
      }
      if (speed > 0.6 && !fd.keeper) {
        const amp = Math.min(1, speed / 5);
        this._dist = this._dist || {};
        pose = runPose(HE.POSES.stand, (p[0] * 1.3 + p[2] * 1.7 + t * (5 + speed * 1.2)), amp);
        f = unit(vel);
      }
      if (b.intercept && b.intercept.j === j && b.hit) {
        const ti = b.tContact + b.intercept.t;
        const dip = 1 - smooth(Math.abs(t - ti) / 0.25);
        if (dip > 0) pose = HE.blendPose(pose, HE.POSES.slip, dip);
      }
      if (b.res.catch && b.res.catch.fielderIdx === j && t > b.tContact + b.intercept.t + 0.4) pose = HE.POSES.umpireOut;
      let prop = null;
      // fake fielding: a dive, then an empty-handed throwing action
      if (b.fake && b.fake.j === j) {
        const u = t - b.fake.t;
        if (u > -0.3 && u < 0.35) pose = HE.blendPose(pose, HE.POSES.slip, 1 - smooth(Math.abs(u - 0.05) / 0.3));
        else if (u >= 0.35 && u < 1.5) pose = Object.assign({}, HE.POSES.stand, scenePose('fake', u - 0.35));
      }
      const sc = this.scene && this.scene.j === j ? this.scene : null;
      if (sc) {
        const at = this.fielderPos(j, t);
        f = unit([this.eye[0] - at[0], 0, this.eye[2] - at[2]]);
        f = unit(add(f, mul([f[2], 0, -f[0]], 0.6)));       // three-quarters on, so the hands can be seen
        pose = Object.assign({}, HE.POSES.stand, scenePose(sc.kind, sc.t, sc.dur));
        prop = sc.kind;
      }
      const gl = b.gloves && b.gloves.j === j;
      const lk = fd.keeper || gl
        ? { legs: HE.COL.pads, shirt: cols.field, hands: HE.COL.keeperGloves, bigHands: true, head: '#1d2b5c' }
        : { legs: cols.field, shirt: cols.field, hat: 'cap', head: SKIN[(j * 3) % SKIN.length] };
      if (gl && !fd.keeper) Object.assign(lk, { legs: cols.field, shirt: cols.field, hat: 'cap', head: SKIN[(j * 3) % SKIN.length] });
      const fig = HE.figure(pose, p, f, 1.0, lk);
      if (sc) {
        const J = fig.J, side = unit(cross([0, 1, 0], f));
        const hide = sc.kind === 'sandpaper' && sc.t > sc.dur * 0.72;
        this._sceneBall = sc.kind === 'fake' ? null : lerp(J.hL, J.hR, 0.5);
        if (sc.kind === 'sandpaper' && !hide) fig.caps.push([add(J.hR, mul(side, -0.06)), add(J.hR, mul(side, 0.07)), 0.038, '#ffd21f', 'fore']);
        if (sc.kind === 'mouth' && sc.t < sc.dur * 0.45) this._sceneBall = J.hL;
      }
      const caps = fd.keeper ? fig.caps.map(c => (c[4] === 'shin' ? [c[0], c[1], c[2] * 1.05, c[3], 'pad'] : c[4] === 'cap' ? [c[0], c[1], c[2], shade(cols.field, 0.6), c[4]] : c)) : fig.caps.map(c => (c[4] === 'cap' ? [c[0], c[1], c[2], shade(cols.field, 0.6), c[4]] : c));
      const HAIRS = ['#20160f', '#120c08', '#3a2717', '#5b3b22', '#0d0d0d', '#6e5236'];
      out.push({ caps, f, opts: { skin: lk.head && SKINSET.has(lk.head) ? lk.head : '#c58c63', gloveTrim: shade(cols.field, 0.7), number: fd.keeper ? null : [7, 18, 33, 10, 45, 23, 3, 64, 11, 27, 8][j % 11], hair: HAIRS[(j * 5) % HAIRS.length], beard: j % 3 === 1 ? HAIRS[(j * 5) % HAIRS.length] : null }, at: p });
    });
    // umpires (the one whose eyes we use is hidden)
    const ump = { legs: '#2b2b30', shirt: '#f2f2f2', hat: 'umpire' };
    const intro = this.camMode === 'intro' && this.introT != null;
    // in the walk-out both umpires come from the pavilion gate to their positions
    const umpFig = (pos, face, outSig, skin, k) => {
      let P = outSig ? HE.POSES.umpireOut : HE.POSES.umpire, at = pos, f = face;
      if (intro) {
        const g = add(this.gate(), [k * 1.3, 0, -2]);
        const s = smooth((this.introT - 0.3) / 6.2);
        at = lerp(g, pos, s);
        if (s < 1) { f = unit([pos[0] - g[0], 0, pos[2] - g[2]]); if (s > 0) P = runPose(HE.POSES.stand, s * 60, 0.3); }
      }
      const u = HE.figure(P, at, f, 1, Object.assign({ head: skin }, ump));
      out.push({ caps: u.caps, f, at: u.J.hip });
    };
    if (intro || !(this.camMode === 'eyes' && this.role === 'BEU')) umpFig([0.15, 0, -1.6], [0, 0, 1], this.showOut && this.role === 'BEU', '#8d5b3f', -1);
    if (intro || !(this.camMode === 'eyes' && this.role === 'SEU')) umpFig([leg * 19.5, 0, L - C.crease], [-leg, 0, 0], this.showOut && this.role === 'SEU', '#c58c63', 1);
    return out;
  };

  GLWorld.prototype.runnerFig = function (base, r, col, t, nonStriker) {
    const dir = r.dir || 1, b = this.ball;
    let P = HE.POSES.stand;
    if (r.running) P = runPose(P, (base[2] * 2.6), 1);
    else if (nonStriker && b && !b.nonStriker && t > -0.6) {
      // backing up: walks a metre or so down the pitch as the ball is bowled, then back if there is no run
      const tc = b.tContact || 0.6;
      const k = smooth((t + 0.6) / 0.9) * (1 - smooth((t - tc - 0.2) / 0.8));
      if (k > 0.01) {
        base = [base[0], 0, base[2] + 1.0 * k];
        const moving = t < 0.3 || (t > tc + 0.2 && t < tc + 1.0);
        if (moving) P = runPose(P, base[2] * 5, 0.3);
      }
    }
    const f = [0, 0, dir];
    const fig = HE.figure(P, base, f, 1, { legs: col, shirt: col, head: shade(col, 0.6), hands: HE.COL.gloves, bigHands: true });
    const caps = fig.caps.map(c => (c[4] === 'shin' ? [c[0], c[1], 0.075, HE.COL.pads, 'pad'] : c[4] === 'glove' ? [c[0], c[1], 0.05, c[3], 'glove'] : c));
    const h = fig.J.hR;
    const toe = [h[0], r.running ? 0.25 : 0.04, h[2] + dir * 0.75];
    caps.push([h, lerp(h, toe, 0.3), 0.018, HE.COL.grip, 'grip'], [lerp(h, toe, 0.3), toe, 0.05, HE.COL.bat, 'runbat']);
    return { caps, f, opts: { batFace: [off(this), 0, 0], skin: '#6b4430' }, at: fig.J.hip };
  };
  const off = w => (w.ball ? w.ball.off : 1);

  // ---------------------------------------------------------------------------------------------
  // Stumps, ball and the frame
  // ---------------------------------------------------------------------------------------------
  function stumps3(z, broken, t, tBreak, flashT) {
    const lit = flashT != null && flashT >= 0 && flashT < 2.4 && Math.floor(flashT * 8) % 2 === 0;
    const bailCol = lit ? '#ff2b2b' : '#e8c766';
    const G = D11.GL; G.material(G.MAT.paint);
    const xs = [-C.stumpHalfW + C.stumpR, 0, C.stumpHalfW - C.stumpR];
    const back = z > ZC ? 1 : -1;
    const s = broken ? smooth((t - tBreak) / 0.25) : 0;
    xs.forEach((x, i) => {
      const lean = broken ? s * (i === 1 ? 0.28 : i === 0 ? 0.12 : 0.18) : 0;
      const top = [x + (broken ? (i - 1) * 0.03 * s : 0), C.stumpH * Math.cos(lean), z + back * C.stumpH * Math.sin(lean)];
      G.limb([x, 0, z], top, C.stumpR * 2, '#f1e6c8', false);
      G.sphere(top, C.stumpR, lit ? '#ff5a4a' : '#f1e6c8', null, G.JOINT);
      G.limb(lerp([x, 0, z], top, 0.72), lerp([x, 0, z], top, 0.8), C.stumpR * 2.05, '#1d3557', false);   // a painted band
    });
    const bail = (x0, x1, k) => {
      if (!broken) { G.limb([x0, C.stumpH + 0.007, z], [x1, C.stumpH + 0.007, z], lit ? 0.016 : 0.012, bailCol); return; }
      const fly = clamp01((t - tBreak) / 0.6), up = Math.sin(Math.PI * fly) * 0.6;
      const d = back * (0.4 + 1.6 * fly) * (k ? 1.2 : 0.8), sx = (k ? 0.5 : -0.4) * fly;
      const y = Math.max(0.03, (C.stumpH + 0.007) * (1 - fly) + up);
      const c = [(x0 + x1) / 2 + sx, y, z + d], spin = fly * 9 + k;
      const hw = 0.055, dx = Math.cos(spin) * hw, dy = Math.sin(spin) * hw * (1 - fly);
      G.limb([c[0] - dx, c[1] - dy, c[2]], [c[0] + dx, c[1] + dy, c[2]], 0.012, '#e8c766');
    };
    bail(xs[0], xs[1], 0); bail(xs[1], xs[2], 1);
    G.material(G.MAT.plain);
    if (!broken) G.contact([0, 0.034, z + (z > ZC ? 0.12 : -0.12)], 0.2, 0.3, 0.35);
  }

  GLWorld.prototype.breakTime = function (end) {
    const b = this.ball; if (!b) return 0;
    if (end === 'A') return b.res.runout && b.res.runout.end === 'bowler' ? b.res.runout.tBreak : -0.3;
    if (b.contact === 'stumps' && b.flight.atStumps) return b.flight.atStumps.t;
    if (b.res.runout && b.res.runout.end !== 'bowler') return b.res.runout.tBreak;
    if (b.res.stumping) return b.tContact + 0.25;
    if (b.hitWicket) return b.tContact + 0.15;
    return 0;
  };

  /** Lighting for the conditions, in linear light (see D11.GL.render). */
  function environment(M, night, dull) {
    if (night) {
      const T = towers(M).map(p => ({ d: unit(sub(p.top, [0, 0, ZC])), c: [0.5, 0.49, 0.46] }));
      return { night: true, sun: T[0].d, sunCol: [1.25, 1.22, 1.14], extra: T.slice(1), skyCol: [0.05, 0.06, 0.085], gndCol: [0.045, 0.05, 0.04], fogCol: [0.02, 0.025, 0.04], fogK: 0.0016, cloud: 0, exposure: 0.8, sat: 1.02 };
    }
    if (dull) return { night: false, sun: [0.3, 0.9, -0.3], sunCol: [0.75, 0.76, 0.8], skyCol: [0.85, 0.9, 1.0], gndCol: [0.3, 0.32, 0.28], fogCol: [0.62, 0.66, 0.7], fogK: 0.0025, cloud: 0.85, exposure: 0.8, sat: 0.95 };
    return { night: false, sun: [0.46, 0.72, -0.52], sunCol: [2.7, 2.52, 2.25], skyCol: [0.26, 0.34, 0.52], gndCol: [0.14, 0.15, 0.1], fogCol: [0.5, 0.6, 0.75], fogK: 0.0012, cloud: 0.25, exposure: 0.38, sat: 1.0 };
  }
  let atlasKey = '';

  GLWorld.prototype.render = function () {
    const G = D11.GL;
    if (!G || !G.ok) return D11.World.prototype.render.call(this);
    try { return this.render3d(); } catch (e) {
      // the device could not draw the 3D picture: switch to the 2D view for good rather than show nothing
      if (root.console) console.warn('3D view off:', e && e.message);
      G.disable();
      return D11.World.prototype.render.call(this);
    }
  };
  GLWorld.prototype.render3d = function () {
    const G = D11.GL;
    this.resize();
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.followCam();
    this.setupCamera();
    const M = this.M, b = this.ball, t = this.time;
    const night = !!(M && M.venue.lights && M.weather && M.weather.light === 'floodlit');
    this._night = night; this._dull = !night && M && M.weather && M.weather.cloud > 60;
    const cols = this.colours || { bat: '#1d2b5c', field: '#7a1f2b' };
    if (atlasKey !== cols.bat + cols.field || !G.hasAtlas()) { G.buildAtlas([cols.bat, cols.field, shade(cols.bat, 1.3), shade(cols.field, 1.3)]); atlasKey = cols.bat + cols.field; }
    const key = (M ? M.venue.id : 'none') + '|' + cols.bat + '|' + cols.field + '|' + night;
    const ground = G.scenery(key, () => buildGround(M, cols, night));

    this._t0 = performance.now();
    G.begin();
    const broken = this.brokenAt(t);
    stumps3(0, broken.A, t, this.breakTime('A'));
    stumps3(L, broken.B, t, this.breakTime('B'), b && b.res && b.res.zing && b.flight.atStumps ? t - b.flight.atStumps.t : null);
    if (this.showProtected) {
      const z0 = C.crease + 1.52, z1 = L - C.crease - 1.52;
      for (const x of [-0.305, 0.305]) for (let z = z0; z < z1; z += 0.8) G.face([[x - 0.015, 0.03, z], [x + 0.015, 0.03, z], [x + 0.015, 0.03, Math.min(z1, z + 0.4)], [x - 0.015, 0.03, Math.min(z1, z + 0.4)]], '#ffd878', true);
    }
    let bp = null;
    if (b) {
      this._sceneBall = null;
      for (const p of this.cast(t)) {
        const d = Math.hypot(p.at[0] - this.eye[0], p.at[2] - this.eye[2]);
        const opts = Object.assign({ far: d > 40 }, p.opts || {});
        opts.at = p.at;
        drawPerson(p.caps, p.f, opts);
      }
      if (b.res.helmet) { G.dome([0.4, 0, L + 17], 0.14, '#20263a', [0.3, 1, 0], 1.1); }
      bp = this.ballPos(t);
      if (this.scene) bp = this._sceneBall || null;
      if (bp) {
        const red = b.planned === 'tamper' ? '#8f1a14' : '#a3121b';
        G.material(G.MAT.gloss);
        G.sphere(bp, C.r, red, null, G.FINE);
        G.material(G.MAT.cloth);
        G.sphere(bp, C.r * 1.03, '#efe6d2', [1, 0.12, 1], G.COARSE);
        G.material(G.MAT.plain);
        if (t >= -0.05) {
          const h = Math.max(0, bp[1] - C.r), a = 0.7 * Math.max(0.08, 1 - h / 4), rr = C.r * (1.3 + h * 0.25);
          G.contact([bp[0], 0.036, bp[2]], rr, rr, a);
        }
      }
    }
    const env = environment(M, night, this._dull);
    const v = M ? M.venue : null;
    env.field = [ZC, L / 2 + 3, v && v.boundary.straight > 72 ? 3.6 : 3.0, v && (String(v.id).length % 3 === 0) ? 1 : 0];
    env.pitchKind = PITCH_KIND[v ? v.pitch : 'flat'] || 0;
    env.pitchL = L;
    env.time = (performance.now() / 1000) % 1000;
    env.farCentre = [0, 0, ZC];
    // the crowd stands for boundaries and wickets
    let cheer = 0;
    if (b && b.res && b.tContact != null) {
      const big = (b.res.runs >= 4 && !b.res.runTiming) || b.res.catch || b.res.stumping || (b.res.runout && b.res.runout.out !== false) || b.contact === 'stumps' || this.showOut;
      if (big) cheer = smooth((t - (b.tContact + 0.9)) / 0.6);
    }
    env.cheer = cheer;
    // centre the sun's shadow map on what we are looking at, near the middle
    const focus = this.camMode === 'eyes' || this.camMode.startsWith('tv:') ? (bp && b.hit && t > b.tContact + 0.3 ? [bp[0], 0, bp[2]] : [0, 0, ZC]) : [this.cam.t[0], 0, this.cam.t[2]];
    const q = Math.min(this.dpr, G.isLow() ? 1 : G.mobile ? 1.25 : 1.75);
    const w = Math.max(2, Math.round(this.W * q)), h = Math.max(2, Math.round(this.H * q));
    this._buildMs = performance.now() - this._t0;
    if (G.render([ground], { eye: this.eye, r: this.r, u: this.u, f: this.f, F: this.F, W: this.W, H: this.H }, env, focus, w, h)) G.blit(g, w, h, this.W, this.H);

    // 2D on top: the ball is never lost when tiny, and the optional trail
    if (bp) {
      const c = this.toCam(bp);
      if (c[2] > 0.2) {
        const rr = C.r * this.F / c[2];
        if (rr < 1.6) { const s = this.proj(c); g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(s[0], s[1], 1.8, 0, Math.PI * 2); g.fill(); }
      }
    }
    if (this.trail && b && t > 0) {
      const pts = [], items = [];
      for (let s = 0; s <= t; s += 0.03) { const qq = this.ballPos(s); if (qq) pts.push({ p: qq }); }
      this.pushPath(items, pts, 'rgba(255,230,120,.7)', 0.8);
      items.sort((x, y) => y.z - x.z);
      for (const it of items) it.draw();
    }
    // frame timing: drop to the light mode on slow devices
    const now = performance.now();
    if (this._last) {
      const dt = now - this._last;
      if (dt < 200) { this._slow = (this._slow || 0) * 0.95 + (dt > 45 ? 1 : 0) * 0.05; if (this._slow > 0.6 && !G.isLow()) G.setLow(true); }
    }
    this._last = now;
    this.dirty = false;
  };
})(typeof window !== 'undefined' ? window : globalThis);
