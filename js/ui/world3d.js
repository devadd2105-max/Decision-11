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

  const PITCH_COL = { flat: '#d3bd8c', green: '#b8b77a', damp: '#b9a377', dry: '#dcc390', cracked: '#d5b984', dusty: '#dfc59a' };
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
  function buildGround(M, cols, night) {
    const G = D11.GL;
    const v = M ? M.venue : { id: 'x', boundary: { straight: 70, square: 65 }, pitch: 'flat', capacity: 30000, lights: true };
    const RX = v.boundary.square, RZ = v.boundary.straight;
    const vi = Math.max(0, parseInt(String(v.id).replace(/\D/g, ''), 10) - 1 || 0) % SEATS.length;
    const around = (a, g, y) => [Math.cos(a) * RX * g, y || 0, ZC + Math.sin(a) * RZ * g];
    const grass = night ? '#2a7a3a' : '#3f8f3a';
    // the land beyond the stands
    G.face([[-900, -0.05, -900], [900, -0.05, -900], [900, -0.05, 900], [-900, -0.05, 900]], night ? '#141a22' : '#6f7d63');
    // mown grass in rings and wedges
    const bands = [0, 0.18, 0.34, 0.5, 0.66, 0.82, 1, 1.075], N = 72;
    for (let b = 0; b < bands.length - 1; b++) for (let i = 0; i < N; i++) {
      const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
      const tone = (b % 2 ? 1.06 : 1) * (Math.floor(i / 3) % 2 ? 1.03 : 0.975) * (b === bands.length - 2 ? 0.88 : 1);
      if (bands[b] === 0) G.face([around(a0, 0), around(a0, bands[1]), around(a1, bands[1])], shade(grass, tone));
      else G.face([around(a0, bands[b]), around(a0, bands[b + 1]), around(a1, bands[b + 1]), around(a1, bands[b])], shade(grass, tone));
    }
    // the boundary rope: a padded roll
    for (let i = 0; i < 120; i++) G.limb(around(i / 120 * Math.PI * 2, 1, 0.09), around((i + 1) / 120 * Math.PI * 2, 1, 0.09), 0.18, i % 6 < 3 ? '#ffffff' : (night ? '#d62828' : '#1d3557'), false);
    // advertising cushions just inside the rope... and boards along the fence
    const BOARDS = [cols.bat, cols.field, '#1750c4', '#e8a200', '#12652f', '#d81e28', '#0d8fa8'];
    // 30-yard circle: dashes along two semicircles joined by straight lines
    const R = D11.SPEC.circleRadius, path = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI + i / 24 * Math.PI; path.push([Math.cos(a) * R, Math.sin(a) * R]); }
    for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI; path.push([Math.cos(a) * R, L + Math.sin(a) * R]); }
    path.push(path[0]);
    for (let i = 0; i + 1 < path.length; i++) {
      const p = path[i], q = path[i + 1], d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(d[0], d[1]) || 1, n = [-d[1] / l * 0.06, d[0] / l * 0.06];
      for (let s = 0; s < l; s += 2.4) {
        const e = Math.min(l, s + 1.2), A = [p[0] + d[0] * s / l, p[1] + d[1] * s / l], B = [p[0] + d[0] * e / l, p[1] + d[1] * e / l];
        G.face([[A[0] - n[0], 0.012, A[1] - n[1]], [B[0] - n[0], 0.012, B[1] - n[1]], [B[0] + n[0], 0.012, B[1] + n[1]], [A[0] + n[0], 0.012, A[1] + n[1]]], '#eef3ee');
      }
    }
    // the square: a lighter, closely mown strip either side of the pitch
    G.face([[-9, 0.006, -3], [9, 0.006, -3], [9, 0.006, L + 3], [-9, 0.006, L + 3]], shade(grass, 1.07));
    // the pitch, worn ends and footmarks
    const pc = PITCH_COL[v.pitch] || PITCH_COL.flat, pw = C.pitchHalfW;
    G.face([[-pw, 0.02, -1.8], [pw, 0.02, -1.8], [pw, 0.02, L + 1.8], [-pw, 0.02, L + 1.8]], pc);
    for (const [z0, z1, k] of [[-1.6, 2.6, 0.9], [L - 2.6, L + 1.6, 0.9], [5, 9, 0.95], [L - 9, L - 5, 0.95]]) G.face([[-0.95, 0.024, z0], [0.95, 0.024, z0 + 0.2], [0.95, 0.024, z1], [-0.95, 0.024, z1 - 0.2]], shade(pc, k));
    if (v.pitch === 'green') for (let z = 2; z < L - 2; z += 1.3) G.face([[-1.2, 0.025, z], [1.2, 0.025, z + 0.3], [1.2, 0.025, z + 0.7], [-1.2, 0.025, z + 0.4]], 'rgba(120,150,70,0.35)');
    if (v.pitch === 'cracked') for (let k = 0; k < 18; k++) { const x = -1.2 + (k * 0.37) % 2.4, z = 3 + (k * 4.3) % (L - 6); G.face([[x, 0.026, z], [x + 0.5, 0.026, z + 0.05], [x + 0.5, 0.026, z + 0.075], [x, 0.026, z + 0.02]], '#8d7451'); }
    // creases
    const W = '#ffffff', y = 0.032, t = 0.025;
    const lineX = (x0, x1, z) => G.face([[x0, y, z - t], [x1, y, z - t], [x1, y, z + t], [x0, y, z + t]], W);
    const lineZ = (x, z0, z1) => G.face([[x - t, y, z0], [x + t, y, z0], [x + t, y, z1], [x - t, y, z1]], W);
    for (const end of [0, 1]) {
      const zs = end ? L : 0, sgn = end ? -1 : 1, zp = zs + sgn * C.crease;
      lineX(-1.32, 1.32, zs);
      lineX(-pw - 0.3, pw + 0.3, zp);
      for (const sx of [-1.32, 1.32]) lineZ(sx, Math.min(zp, zs - sgn * 1.22), Math.max(zp, zs - sgn * 1.22));
      if (end) for (const sx of [-0.89, 0.89]) lineZ(sx, zp - 0.6, zp);
    }

    // stands: a slice of seating per wedge, with fans in the two teams' colours
    const tall = 6 + Math.min(1, (v.capacity || 30000) / 45000) * 7;
    const seat = SEATS[vi];
    const fan = (n, k, i) => {
      const h = (n * 7 + k * 13 + i * 5) % 10;
      return h < 3 ? cols.bat : h < 6 ? cols.field : FANS[(n + k + i) % FANS.length];
    };
    const count = 44, step = Math.PI * 2 / count;
    const pav = Math.PI / 2;            // the pavilion stands behind the striker's end
    for (let i = 0; i < count; i++) {
      const a0 = i * step, a1 = a0 + step, mid = a0 + step / 2;
      const nearPav = Math.abs(Math.atan2(Math.sin(mid - pav), Math.cos(mid - pav))) < 0.2;
      const nearScreen = Math.abs(Math.atan2(Math.sin(mid + pav), Math.cos(mid + pav))) < 0.1;
      // boards along the fence
      for (let k = 0; k < 3; k++) {
        const b0 = a0 + step * (k + 0.03) / 3, b1 = a0 + step * (k + 0.97) / 3;
        const col = BOARDS[(i * 3 + k) % BOARDS.length];
        G.face([around(b0, 1.045, 0.05), around(b1, 1.045, 0.05), around(b1, 1.045, 0.95), around(b0, 1.045, 0.95)], col);
        G.face([around(b0, 1.0445, 0.4), around(b1, 1.0445, 0.4), around(b1, 1.0445, 0.6), around(b0, 1.0445, 0.6)], '#f4f5f7');
      }
      if (nearPav || nearScreen) continue;
      G.face([around(a0, 1.08), around(a1, 1.08), around(a1, 1.08, 0.8), around(a0, 1.08, 0.8)], '#263042');
      const ROWS = 6;
      for (let k = 0; k < ROWS; k++) {
        const g0 = 1.08 + 0.2 * k / ROWS, g1 = 1.08 + 0.2 * (k + 1) / ROWS, y0 = 0.8 + (tall - 0.8) * k / ROWS, y1 = 0.8 + (tall - 0.8) * (k + 1) / ROWS;
        G.face([around(a0, g0, y0), around(a1, g0, y0), around(a1, g0, y1), around(a0, g0, y1)], k === 3 ? '#2a9d9f' : '#555b66');
        G.face([around(a0, g0, y1), around(a1, g0, y1), around(a1, g1, y1), around(a0, g1, y1)], seat[(i + k) % 2]);
        for (let n = 0; n < 8; n++) {
          if ((n * 5 + k * 3 + i) % 7 === 0) continue;                       // a few empty seats
          const p = lerp(around(a0, (g0 + g1) / 2, y1), around(a1, (g0 + g1) / 2, y1), (n + 0.5) / 8);
          G.box(p[0] - 0.21, p[0] + 0.21, p[1], p[1] + 0.52, p[2] - 0.21, p[2] + 0.21, fan(n, k, i));
          G.box(p[0] - 0.14, p[0] + 0.14, p[1] + 0.54, p[1] + 0.84, p[2] - 0.14, p[2] + 0.14, SKIN[(n + k * 2 + i) % SKIN.length]);
        }
      }
      G.face([around(a0, 1.28, 0), around(a1, 1.28, 0), around(a1, 1.28, tall + 0.6), around(a0, 1.28, tall + 0.6)], '#3d4658');
      if ((v.capacity || 0) >= 30000) {                                       // a roof over the bigger stands
        G.limb(around(a0, 1.285, tall), around(a0, 1.285, tall + 3.2), 0.3, '#8d99ae', false);
        G.face([around(a0, 1.17, tall + 2.4), around(a1, 1.17, tall + 2.4), around(a1, 1.33, tall + 3.4), around(a0, 1.33, tall + 3.4)], night ? '#5d6f88' : '#e8edf1');
      }
    }
    // sight screen behind the bowler (the far end from the pavilion)
    {
      const p = around(-pav, 1.06), q = around(-pav, 1.03);
      G.box(-9, 9, 0, 7.5, Math.min(p[2], q[2]), Math.max(p[2], q[2]), '#f1f3f5', '#d8dcdf');
      for (const x of [-8, 8]) G.limb([x, 0, p[2] - 0.6], [x, 7.5, p[2] - 0.6], 0.25, '#8d99ae', false);
    }
    // the pavilion: red brick with balconies and two towers, behind the striker
    {
      const z = ZC + RZ * 1.1, zb = z + 9;
      G.box(-16, 16, 0, 11, z, zb, '#a4472f', '#6c7078');
      for (let level = 0; level < 3; level++) {
        const yy = 2 + level * 3;
        for (let x = -14; x <= 14; x += 2.3) G.box(x - 0.6, x + 0.6, yy, yy + 1.8, z - 0.1, z + 0.05, '#2b2f38');
        G.box(-16.5, 16.5, yy - 0.5, yy - 0.15, z - 0.8, z, '#f1ede4');
      }
      G.face([[-15, 11, z - 0.6], [15, 11, z - 0.6], [15, 14, zb - 3], [-15, 14, zb - 3]], '#7d838c');
      for (const x of [-15, 15]) {
        G.box(x - 2.5, x + 2.5, 0, 14.5, z - 0.5, z + 4.5, '#b5523a', '#6c7078');
        G.box(x - 1.6, x + 1.6, 14.5, 16.2, z + 0.4, z + 3.6, '#f1ede4', '#d8d4ca');
        G.sphere([x, 16.2, z + 2], 1.6, '#8d939c', [1, 0.8, 1]);
        G.limb([x, 17.2, z + 2], [x, 19.5, z + 2], 0.18, '#d8d4ca');
      }
      // members in the balconies
      for (let x = -13; x <= 13; x += 1.1) { const yy = 2 + ((x * 7 | 0) & 1) * 3; G.box(x - 0.18, x + 0.18, yy, yy + 0.5, z - 0.6, z - 0.3, FANS[(x * 3 | 0) & 3]); G.box(x - 0.12, x + 0.12, yy + 0.52, yy + 0.78, z - 0.55, z - 0.35, SKIN[(x * 5 | 0) % 5 & 3]); }
    }
    // the scoreboard, above the sight screen
    {
      const z = ZC - RZ * 1.16;
      G.box(-12, 12, 6, 15, z - 1.2, z, '#1b2230');
      G.face([[-11, 7, z + 0.02], [11, 7, z + 0.02], [11, 14, z + 0.02], [-11, 14, z + 0.02]], '#0b0f16', true);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r * 3 + c) % 4) G.face([[-10 + c * 2.6, 8 + r * 2, z + 0.04], [-8.4 + c * 2.6, 8 + r * 2, z + 0.04], [-8.4 + c * 2.6, 9.3 + r * 2, z + 0.04], [-10 + c * 2.6, 9.3 + r * 2, z + 0.04]], r ? '#ffd166' : '#7bd389', true);
      for (const x of [-10, 10]) G.limb([x, 0, z - 0.6], [x, 6, z - 0.6], 0.5, '#8d99ae', false);
    }
    // floodlights
    if (v.lights) for (const a of [0.7, 2.44, -0.7, -2.44]) {
      const base = around(a, 1.42), top = [base[0], 38, base[2]];
      G.limb(base, top, 0.9, '#c9ced6', false);
      const toward = unit([-base[0], 0, ZC - base[2]]), side = [-toward[2], 0, toward[0]];
      const at = (s, yy, f) => [top[0] + side[0] * s + toward[0] * (f || 0), yy, top[2] + side[2] * s + toward[2] * (f || 0)];
      G.face([at(-3.2, 37), at(3.2, 37), at(3.2, 41), at(-3.2, 41)], '#5c677d');
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
        const s = -2.6 + c * 1.05, yy = 37.6 + r * 1.2;
        G.face([at(s - 0.38, yy - 0.4, 0.15), at(s + 0.38, yy - 0.4, 0.15), at(s + 0.38, yy + 0.4, 0.15), at(s - 0.38, yy + 0.4, 0.15)], night ? '#fffbe0' : '#dfe3e6', night);
      }
    }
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
  function drawPerson(caps, f, opts) {
    const G = D11.GL;
    opts = opts || {};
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
      G.loft(base, neck, side, [[0, 0.165 * R, 0.115 * R], [0.25, 0.15 * R, 0.105 * R], [0.62, 0.19 * R, 0.12 * R], [0.86, 0.2 * R, 0.11 * R], [1, 0.1 * R, 0.07 * R]], far ? kit.shirt : paint, far ? 8 : 14, f);
      if (head) G.limb(neck, lerp(neck, head[0], 0.55), 0.09 * R, (by.helmet ? '#8d5b3f' : head[3]), false);
      if (!far) G.limb(add(neck, mul(side, -0.06 * R)), add(neck, mul(side, 0.06 * R)), 0.035 * R, kit.trim);     // collar
    }
    if (shoulders) for (const p of [shoulders[0], shoulders[1]]) G.sphere(p, shoulders[2] * 0.95, shoulders[3], null, G.JOINT);
    for (const c of caps) {
      const tag = c[4], a = c[0], b = c[1], r = c[2], col = c[3];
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
          G.sphere(a, r, col);
          if (!by.cap && !by.umpHat) G.dome(add(a, [0, r * 0.12, 0]), r * 1.04, HAIR, [0, 1, 0], 0.85);
          if (!far) features(a, r, face, col);
          break;
        }
        case 'helmet': {
          G.sphere(add(a, mul(face, r * 0.08)), r * 0.86, opts.skin || '#8d5b3f');
          G.dome(add(a, [0, r * 0.05, 0]), r * 1.08, col, add([0, 1, 0], mul(face, -0.15)), 1.05);
          G.blade(add(add(a, mul(face, r * 0.95)), [0, r * 0.32, 0]), add(add(a, mul(face, r * 1.35)), [0, r * 0.24, 0]), r * 1.3, r * 0.08, col, [0, 1, 0]);
          if (!far) {
            features(add(a, mul(face, r * 0.04)), r * 0.86, face, opts.skin || '#8d5b3f');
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
  }
  function features(h, r, face, skin) {
    const G = D11.GL, s = unit(cross([0, 1, 0], face));
    for (const k of [-1, 1]) {
      G.sphere(add(add(h, mul(face, r * 0.9)), add(mul(s, k * r * 0.36), [0, r * 0.12, 0])), r * 0.13, '#15171c', null, G.JOINT);
      G.sphere(add(h, mul(s, k * r * 0.98)), r * 0.2, shade(skin, 0.92), [0.6, 1, 1], G.JOINT);
    }
    G.sphere(add(add(h, mul(face, r * 0.98)), [0, -r * 0.08, 0]), r * 0.14, shade(skin, 0.9), null, G.JOINT);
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

  /** Everyone on the field at time t, as { caps, f, opts }. */
  GLWorld.prototype.cast = function (t) {
    const b = this.ball, out = [];
    if (!b) return out;
    const cols = this.colours, off = b.off, leg = -off;
    const recol = (caps, team) => caps.map(c => [c[0], c[1], c[2], c[3] === HE.COL.whites ? team : c[3] === HE.COL.whitesDark ? shade(team, 0.85) : c[3], c[4]]);
    // bowler
    const tb = b.nonStriker ? Math.min(t, -0.3) : t;
    const bw = HE.bowlerFig(b.D, tb);
    out.push({ caps: recol(bw.caps, cols.field), f: bw.f || [0, 0, 1], opts: { skin: '#8d5b3f' }, at: bw.pos });
    // striker
    const rS = this.runnerZ('S', t);
    if (!rS.running && rS.z === L - C.crease - 0.2 && !(b.res.runTiming && (b.res.runs || b.res.runout) && t > b.tContact + 0.5)) {
      const st = HE.batterFig(b.D, Math.min(t, (b.D.struck ? b.D.impact.t : b.tContact) + 0.6));
      const caps = recol(st.caps, cols.bat).map(c => (c[4] === 'helmet' ? [c[0], c[1], c[2], shade(cols.bat, 0.6), c[4]] : c));
      const fw = st.G && st.T ? unit(cross(sub(st.T, st.G), [0, 1, 0])) : [0, 0, -1];
      if (fw[2] > 0) { fw[0] = -fw[0]; fw[2] = -fw[2]; }
      out.push({ caps, f: st.f || [off, 0, 0], opts: { batFace: fw, skin: '#6b4430' }, at: st.pos });
    } else out.push(this.runnerFig([off * 0.35, 0, rS.z], rS, cols.bat, t));
    // non-striker
    let rN = this.runnerZ('N', t);
    if (b.nonStriker) { const zz = C.crease + (b.nonStriker.outOfGround ? 0.35 : -0.25); rN = { z: zz - 0.75, running: false, dir: 1 }; }
    out.push(this.runnerFig([-off * 1.1, 0, rN.z], rN, cols.bat, t, true));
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
      const lk = fd.keeper
        ? { legs: HE.COL.pads, shirt: cols.field, hands: HE.COL.keeperGloves, bigHands: true, head: '#1d2b5c' }
        : { legs: cols.field, shirt: cols.field, hat: 'cap', head: SKIN[(j * 3) % SKIN.length] };
      const fig = HE.figure(pose, p, f, 1.0, lk);
      const caps = fd.keeper ? fig.caps.map(c => (c[4] === 'shin' ? [c[0], c[1], c[2] * 1.05, c[3], 'pad'] : c[4] === 'cap' ? [c[0], c[1], c[2], shade(cols.field, 0.6), c[4]] : c)) : fig.caps.map(c => (c[4] === 'cap' ? [c[0], c[1], c[2], shade(cols.field, 0.6), c[4]] : c));
      out.push({ caps, f, opts: { skin: '#c58c63', gloveTrim: shade(cols.field, 0.7) }, at: p });
    });
    // umpires (the one whose eyes we use is hidden)
    const ump = { legs: '#2b2b30', shirt: '#f2f2f2', hat: 'umpire' };
    if (!(this.camMode === 'eyes' && this.role === 'BEU')) {
      const u = HE.figure(this.showOut && this.role === 'BEU' ? HE.POSES.umpireOut : HE.POSES.umpire, [0.15, 0, -1.6], [0, 0, 1], 1, Object.assign({ head: '#8d5b3f' }, ump));
      out.push({ caps: u.caps, f: [0, 0, 1], at: u.J.hip });
    }
    if (!(this.camMode === 'eyes' && this.role === 'SEU')) {
      const u = HE.figure(this.showOut && this.role === 'SEU' ? HE.POSES.umpireOut : HE.POSES.umpire, [leg * 19.5, 0, L - C.crease], [-leg, 0, 0], 1, Object.assign({ head: '#c58c63' }, ump));
      out.push({ caps: u.caps, f: [-leg, 0, 0], at: u.J.hip });
    }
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
  function stumps3(z, broken, t, tBreak) {
    const G = D11.GL, xs = [-C.stumpHalfW + C.stumpR, 0, C.stumpHalfW - C.stumpR];
    const back = z > ZC ? 1 : -1;
    const s = broken ? smooth((t - tBreak) / 0.25) : 0;
    xs.forEach((x, i) => {
      const lean = broken ? s * (i === 1 ? 0.28 : i === 0 ? 0.12 : 0.18) : 0;
      const top = [x + (broken ? (i - 1) * 0.03 * s : 0), C.stumpH * Math.cos(lean), z + back * C.stumpH * Math.sin(lean)];
      G.limb([x, 0, z], top, C.stumpR * 2, '#f1e6c8', false);
      G.sphere(top, C.stumpR, '#f1e6c8', null, G.JOINT);
      G.limb(lerp([x, 0, z], top, 0.72), lerp([x, 0, z], top, 0.8), C.stumpR * 2.05, '#1d3557', false);   // a painted band
    });
    const bail = (x0, x1, k) => {
      if (!broken) { G.limb([x0, C.stumpH + 0.007, z], [x1, C.stumpH + 0.007, z], 0.012, '#e8c766'); return; }
      const fly = clamp01((t - tBreak) / 0.6), up = Math.sin(Math.PI * fly) * 0.6;
      const d = back * (0.4 + 1.6 * fly) * (k ? 1.2 : 0.8), sx = (k ? 0.5 : -0.4) * fly;
      const y = Math.max(0.03, (C.stumpH + 0.007) * (1 - fly) + up);
      const c = [(x0 + x1) / 2 + sx, y, z + d], spin = fly * 9 + k;
      const hw = 0.055, dx = Math.cos(spin) * hw, dy = Math.sin(spin) * hw * (1 - fly);
      G.limb([c[0] - dx, c[1] - dy, c[2]], [c[0] + dx, c[1] + dy, c[2]], 0.012, '#e8c766');
    };
    bail(xs[0], xs[1], 0); bail(xs[1], xs[2], 1);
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

  function sky2d(w, g) {
    const W = w.W, H = w.H, f = w.f, night = w._night;
    const horizon = H / 2 + (f[1] / Math.hypot(f[0], f[2])) * w.F;
    const fade = g.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
    if (night) { fade.addColorStop(0, '#050b18'); fade.addColorStop(1, '#1b2a48'); }
    else if (w._dull) { fade.addColorStop(0, '#6f7c8c'); fade.addColorStop(1, '#c3ccd5'); }
    else { fade.addColorStop(0, '#1d3f6e'); fade.addColorStop(1, '#a9d6f5'); }
    g.fillStyle = fade; g.fillRect(0, 0, W, H);
    // a few clouds that turn with the view
    if (!night) {
      const yaw = Math.atan2(f[0], f[2]);
      g.fillStyle = w._dull ? 'rgba(235,238,242,.35)' : 'rgba(255,255,255,.55)';
      for (let k = 0; k < 9; k++) {
        const bear = k * 0.7 + 0.3, d = Math.atan2(Math.sin(bear - yaw), Math.cos(bear - yaw));
        if (Math.abs(d) > 1.2) continue;
        const x = W / 2 + Math.tan(d) * w.F, y = horizon - (18 + (k * 37) % 70) * (w.F / 600);
        const s = (30 + (k * 23) % 40) * Math.min(2, w.F / 500);
        for (let j = 0; j < 4; j++) { g.beginPath(); g.ellipse(x + (j - 1.5) * s * 0.55, y + (j % 2) * s * 0.12, s * 0.5, s * 0.22, 0, 0, Math.PI * 2); g.fill(); }
      }
    }
    return horizon;
  }

  GLWorld.prototype.render = function () {
    const G = D11.GL;
    if (!G || !G.ok) return D11.World.prototype.render.call(this);
    this.resize();
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.followCam();
    this.setupCamera();
    const M = this.M, b = this.ball, t = this.time;
    const night = !!(M && M.venue.lights && M.weather && M.weather.light === 'floodlit');
    this._night = night; this._dull = !night && M && M.weather && M.weather.cloud > 60;
    sky2d(this, g);
    const cols = this.colours || { bat: '#1d2b5c', field: '#7a1f2b' };
    const key = (M ? M.venue.id : 'none') + '|' + cols.bat + '|' + cols.field + '|' + night;
    const ground = G.scenery(key, () => buildGround(M, cols, night));

    this._t0 = performance.now();
    G.begin();
    const broken = this.brokenAt(t);
    stumps3(0, broken.A, t, this.breakTime('A'));
    stumps3(L, broken.B, t, this.breakTime('B'));
    if (this.showProtected) {
      const z0 = C.crease + 1.52, z1 = L - C.crease - 1.52;
      for (const x of [-0.305, 0.305]) for (let z = z0; z < z1; z += 0.8) G.face([[x - 0.015, 0.03, z], [x + 0.015, 0.03, z], [x + 0.015, 0.03, Math.min(z1, z + 0.4)], [x - 0.015, 0.03, Math.min(z1, z + 0.4)]], '#ffd878', true);
    }
    let bp = null;
    if (b) {
      for (const p of this.cast(t)) {
        const d = Math.hypot(p.at[0] - this.eye[0], p.at[2] - this.eye[2]);
        const opts = Object.assign({ far: d > 40 }, p.opts || {});
        drawPerson(p.caps, p.f, opts);
      }
      if (b.res.helmet) { G.dome([0.4, 0, L + 17], 0.14, '#20263a', [0.3, 1, 0], 1.1); }
      bp = this.ballPos(t);
      if (bp) {
        const red = b.planned === 'tamper' ? '#b8261e' : '#c1121f';
        G.sphere(bp, C.r, red);
        G.sphere(bp, C.r * 1.04, '#f3efe6', [1, 0.14, 1], G.COARSE);
        if (t >= -0.05) {
          const h = Math.max(0, bp[1]), a = 0.38 * Math.max(0.12, 1 - h / 5), rr = C.r * (1.2 + h * 0.08);
          const ring = [];
          for (let k = 0; k < 12; k++) ring.push([bp[0] + Math.cos(k / 12 * Math.PI * 2) * rr, 0.036, bp[2] + Math.sin(k / 12 * Math.PI * 2) * rr]);
          G.face(ring, 'rgba(0,0,0,' + a.toFixed(3) + ')', true);
        }
      }
    }
    const light = night
      ? { sun: [0.62, 0.66, 0.72], sky: [0.5, 0.56, 0.7], ground: [0.34, 0.36, 0.4], haze: '#16233d' }
      : this._dull ? { sun: [0.36, 0.36, 0.38], sky: [0.74, 0.77, 0.82], ground: [0.44, 0.43, 0.4], haze: '#c3ccd5' }
        : { sun: [0.66, 0.62, 0.55], sky: [0.62, 0.68, 0.76], ground: [0.42, 0.4, 0.36], haze: '#a9d6f5' };
    // centre the sun's shadow map on what we are looking at, near the middle
    const focus = this.camMode === 'eyes' || this.camMode.startsWith('tv:') ? (bp && b.hit && t > b.tContact + 0.3 ? [bp[0], 0, bp[2]] : [0, 0, ZC]) : [this.cam.t[0], 0, this.cam.t[2]];
    const q = Math.min(this.dpr, G.isLow() ? 1 : 1.75);
    const w = Math.max(2, Math.round(this.W * q)), h = Math.max(2, Math.round(this.H * q));
    this._buildMs = performance.now() - this._t0;
    if (G.render([ground], { eye: this.eye, r: this.r, u: this.u, f: this.f, F: this.F, W: this.W, H: this.H }, light, focus, w, h)) G.blit(g, w, h, this.W, this.H);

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
