/* Decision 11 — WebGL 2 renderer for a broadcast-style picture.
 * Linear-light shading with physically based highlights, two sun shadow cascades (a close one
 * that follows the play and a wide one for the stadium), a procedural sky with sun and clouds,
 * procedural grass with view-dependent mowing stripes, a worn pitch, textured boards and crowd,
 * then HDR → bloom → filmic tone mapping. Units are metres.
 * One hidden GL canvas is shared by every view; each view copies its picture into its own 2D canvas.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});
  if (typeof document === 'undefined') return;

  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

  // material ids (the 13th vertex float)
  const MAT = { plain: 0, grass: 1, pitch: 2, tex: 3, screen: 4, skin: 5, cloth: 6, gloss: 7, wood: 8, paint: 9, lamp: 10, crowd: 11, blob: 12, metal: 13, hair: 14, glow: 15 };
  const MOBILE = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent || '') || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || '')));
  const NEAR = 0.1, FAR = 2000, SHADOW = MOBILE ? 1024 : 2048, STRIDE = 13;
  const canvas = document.createElement('canvas');
  canvas.width = 2; canvas.height = 2;
  let gl = null;
  try { gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, premultipliedAlpha: false, powerPreference: 'high-performance' }); } catch (e) { gl = null; }

  // ---------- geometry ----------
  const colours = {};
  const toLin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  function rgba(c) {
    if (colours[c]) return colours[c];
    let out;
    if (c[0] === '#') {
      const h = c.length === 4 ? '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : c;
      out = [1, 3, 5].map(i => toLin(parseInt(h.slice(i, i + 2), 16) / 255)).concat(1);
    } else {
      const v = c.match(/[\d.]+/g).map(Number);
      out = [toLin(v[0] / 255), toLin(v[1] / 255), toLin(v[2] / 255), v[3] == null ? 1 : v[3]];
    }
    return colours[c] = out;
  }
  const builder = size => ({ data: new Float32Array(size), n: 0 });
  let curMat = 0;
  const UV0 = [0, 0];
  function vert(b, p, n, c, uv) {
    if (b.n + STRIDE > b.data.length) { const more = new Float32Array(b.data.length * 2); more.set(b.data); b.data = more; }
    const d = b.data, i = b.n;
    uv = uv || UV0;
    d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = n[0]; d[i + 4] = n[1]; d[i + 5] = n[2];
    d[i + 6] = c[0]; d[i + 7] = c[1]; d[i + 8] = c[2]; d[i + 9] = c[3]; d[i + 10] = uv[0]; d[i + 11] = uv[1]; d[i + 12] = curMat;
    b.n += STRIDE;
  }
  const solid = builder(1 << 20), glass = builder(1 << 15);
  let target = solid;
  const pick = c => (c[3] < 1 && target === solid ? glass : target);

  function tri(a, b, c, colour, unlit) {
    const col = rgba(colour), out = pick(col);
    const was = curMat; if (unlit && curMat === 0) curMat = MAT.glow;
    const n = unit(cross(sub3(b, a), sub3(c, a)));
    vert(out, a, n, col); vert(out, b, n, col); vert(out, c, n, col);
    curMat = was;
  }
  function face(points, colour, unlit) { for (let i = 2; i < points.length; i++) tri(points[0], points[i - 1], points[i], colour, unlit); }
  /** A textured quad: p0 bottom-left, p1 bottom-right, p2 top-right, p3 top-left; uvr [u0, v0(top), u1, v1(bottom)]. */
  function quad(p, uvr, colour, mat) {
    const col = rgba(colour || '#ffffff'), out = (mat === MAT.blob ? glass : pick(col));
    const was = curMat; curMat = mat == null ? MAT.tex : mat;
    const n = unit(cross(sub3(p[1], p[0]), sub3(p[2], p[0])));
    const uv = [[uvr[0], uvr[3]], [uvr[2], uvr[3]], [uvr[2], uvr[1]], [uvr[0], uvr[1]]];
    for (const k of [0, 1, 2, 0, 2, 3]) vert(out, p[k], n, col, uv[k]);
    curMat = was;
  }
  function box(x0, x1, y0, y1, z0, z1, side, top) {
    top = top || side;
    face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], side);
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], side);
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], side);
    face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], side);
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], top);
  }
  function ballMesh(rows, cols) {
    const p = (i, j) => { const a = i / rows * Math.PI, b = j / cols * Math.PI * 2; return [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]; };
    const out = [];
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) out.push(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j), p(i + 1, j + 1), p(i, j + 1));
    return out;
  }
  const FINE = ballMesh(14, 20), COARSE = ballMesh(8, 12), JOINT = ballMesh(6, 10), TINY = ballMesh(4, 6);
  function sphere(at, radius, colour, scale, mesh) {
    scale = scale || [1, 1, 1]; mesh = mesh || COARSE;
    const col = rgba(colour), out = pick(col);
    for (const v of mesh) vert(out, [at[0] + v[0] * radius * scale[0], at[1] + v[1] * radius * scale[1], at[2] + v[2] * radius * scale[2]],
      unit([v[0] / scale[0], v[1] / scale[1], v[2] / scale[2]]), col);
  }
  /** An ellipsoid with its own axes (ax, ay, az unit vectors) and radii. */
  function blob3(at, ax, ay, az, rx, ry, rz, colour, mesh) {
    const col = rgba(colour), out = pick(col);
    for (const v of (mesh || COARSE)) {
      const p = [0, 1, 2].map(k => at[k] + ax[k] * v[0] * rx + ay[k] * v[1] * ry + az[k] * v[2] * rz);
      const n = unit([0, 1, 2].map(k => ax[k] * v[0] / rx + ay[k] * v[1] / ry + az[k] * v[2] / rz));
      vert(out, p, n, col);
    }
  }
  function dome(at, radius, colour, upv, squash, frac) {
    const u = unit(upv), s = unit(cross(u, Math.abs(u[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0])), o = cross(s, u);
    const col = rgba(colour), out = pick(col), k = squash || 1, top = (frac || 1) * Math.PI / 2;
    const rows = 7, cols = 18;
    const p = (i, j) => {
      const a = i / rows * top, b = j / cols * Math.PI * 2;
      const l = [Math.sin(a) * Math.cos(b), Math.cos(a) * k, Math.sin(a) * Math.sin(b)];
      return { p: [0, 1, 2].map(q => at[q] + (s[q] * l[0] + u[q] * l[1] + o[q] * l[2]) * radius), n: unit([0, 1, 2].map(q => s[q] * l[0] + u[q] * l[1] / k + o[q] * l[2])) };
    };
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const A = p(i, j), B = p(i + 1, j), Cc = p(i + 1, j + 1), Dd = p(i, j + 1);
      for (const q of [A, B, Cc, A, Cc, Dd]) vert(out, q.p, q.n, col);
    }
  }
  function limb(a, b, width, colour, ends, sides) {
    if (ends === undefined) ends = true;
    const col = rgba(colour), out = pick(col), r = width / 2;
    const ax = sub3(b, a);
    if (Math.hypot(ax[0], ax[1], ax[2]) < 1e-5) { sphere(a, r, colour, null, JOINT); return; }
    const axis = unit(ax);
    const side = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), other = cross(axis, side);
    const n = sides || 12;
    const ring = i => { const t = i / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [0, 1, 2].map(k => side[k] * c + other[k] * s); };
    for (let i = 0; i < n; i++) {
      const n0 = ring(i), n1 = ring(i + 1), at = (p, q) => [p[0] + q[0] * r, p[1] + q[1] * r, p[2] + q[2] * r];
      for (const [p, q] of [[a, n0], [b, n0], [b, n1], [a, n0], [b, n1], [a, n1]]) vert(out, at(p, q), q, col);
    }
    if (ends) { const m = width > 0.06 ? JOINT : TINY; sphere(a, r, colour, null, m); sphere(b, r, colour, null, m); }
  }
  /** Tapered part with oval cross-sections. rings: [t, wide, deep, (shift along deep)]. colour may be fn(c, s, t). */
  function loft(a, b, wideWay, rings, colour, sides, frontWay, caps) {
    sides = sides || 16;
    const axis = unit(sub3(b, a));
    const d = dot3(wideWay, axis);
    let wide = sub3(wideWay, [axis[0] * d, axis[1] * d, axis[2] * d]);
    if (Math.hypot(wide[0], wide[1], wide[2]) < 1e-4) wide = cross(axis, [0, 0, 1]);
    wide = unit(wide);
    let deep = unit(cross(axis, wide));
    if (frontWay && dot3(deep, frontWay) < 0) deep = deep.map(v => -v);
    const circle = Array.from({ length: sides + 1 }, (_, i) => [Math.cos(i / sides * Math.PI * 2), Math.sin(i / sides * Math.PI * 2)]);
    const point = (r, c) => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * r[0] + wide[k] * c[0] * r[1] + deep[k] * (c[1] * r[2] + (r[3] || 0)));
    const normal = (r, c) => unit([0, 1, 2].map(k => wide[k] * c[0] / Math.max(r[1], 0.003) + deep[k] * c[1] / Math.max(r[2], 0.003)));
    for (let i = 0; i + 1 < rings.length; i++) {
      const r0 = rings[i], r1 = rings[i + 1];
      for (let j = 0; j < sides; j++) {
        const c0 = circle[j], c1 = circle[j + 1];
        const paint = typeof colour === 'function' ? colour((c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2, (r0[0] + r1[0]) / 2) : colour;
        const col = rgba(paint), out = pick(col);
        for (const [r, c] of [[r0, c0], [r1, c0], [r1, c1], [r0, c0], [r1, c1], [r0, c1]]) vert(out, point(r, c), normal(r, c), col);
      }
    }
    if (caps !== false) for (const r of [rings[0], rings[rings.length - 1]]) {
      const paint = typeof colour === 'function' ? colour(0, -1, r[0]) : colour;
      for (let j = 1; j + 1 < sides; j++) face([point(r, circle[0]), point(r, circle[j]), point(r, circle[j + 1])], paint);
    }
    return { wide, deep, axis };
  }
  function blade(a, b, wide, deep, colour, facing) {
    facing = facing || [0, 0, 1];
    const axis = unit(sub3(b, a)), d = dot3(facing, axis);
    let normal = [0, 1, 2].map(i => facing[i] - axis[i] * d);
    if (Math.hypot(normal[0], normal[1], normal[2]) < 1e-4) normal = cross(axis, [0, 1, 0]);
    normal = unit(normal);
    const across = unit(cross(axis, normal));
    const c = (p, s, t) => [0, 1, 2].map(i => p[i] + across[i] * s * wide / 2 + normal[i] * t * deep / 2);
    for (const [s0, t0, s1, t1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) face([c(a, s0, t0), c(b, s0, t0), c(b, s1, t1), c(a, s1, t1)], colour);
    for (const p of [a, b]) face([c(p, -1, -1), c(p, 1, -1), c(p, 1, 1), c(p, -1, 1)], colour);
    return { across, normal, axis };
  }
  /** A soft round shadow on the ground (contact shadow under feet and the ball). */
  function contact(at, rx, rz, strength, yaw) {
    const c = Math.cos(yaw || 0), s = Math.sin(yaw || 0), y = at[1];
    const P = (u, v) => [at[0] + u * rx * c - v * rz * s, y, at[2] + u * rx * s + v * rz * c];
    quad([P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], [-1, -1, 1, 1], 'rgba(0,0,0,' + Math.max(0.01, Math.min(0.99, strength)).toFixed(2) + ')', MAT.blob);
  }
  function withMat(m, fn) { const was = curMat; curMat = m; try { fn(); } finally { curMat = was; } }

  // ---------- the texture atlas: boards, crowd, numbers, screen ----------
  const ATLAS_W = 2048, ATLAS_H = 1024;
  const SPONSORS = [
    ['KESTREL AIR', '#0b3d91', '#ffffff'], ['TIDEWATER BANK', '#0ea5a4', '#ffffff'], ['ORCA MOBILE', '#3b0a75', '#ffd166'], ['HIGHVELD MOTORS', '#111111', '#e3a008'],
    ['LANTERN TEA', '#c1121f', '#fff3d6'], ['REDCLIFF CEMENT', '#5c5f66', '#ffffff'], ['MONSOON PAINTS', '#15803d', '#ffffff'], ['PORT ARDEN TIMES', '#f4f1ea', '#111111'],
    ['EASTGATE ENERGY', '#ff6b00', '#ffffff'], ['SOUTHPORT FERRIES', '#1d3557', '#a8dadc'], ['DECISION 11', '#14213d', '#fca311'], ['SIX ZONE', '#e63946', '#ffffff'],
    ['HARBOUR INSURANCE', '#ffffff', '#0b3d91'], ['KESTREL HILLS WATER', '#4cc9f0', '#03045e'], ['RAMPART FIBRE', '#240046', '#c77dff'], ['FALCON FOODS', '#ffb703', '#023047']
  ];
  const atlas = { boards: SPONSORS.length };
  atlas.board = i => [0, ((i % SPONSORS.length) * 64 + 2) / ATLAS_H, 512 / ATLAS_W, ((i % SPONSORS.length) * 64 + 62) / ATLAS_H];
  atlas.screen = [1024 / ATLAS_W, 512 / ATLAS_H, 1, 1];
  atlas.digit = d => [(512 + d * 64) / ATLAS_W, 256 / ATLAS_H, (512 + d * 64 + 64) / ATLAS_W, 336 / ATLAS_H];
  atlas.crowd = (row, start, n) => [(512 + start * 32) / ATLAS_W, (row * 64) / ATLAS_H, (512 + (start + n) * 32) / ATLAS_W, (row * 64 + 64) / ATLAS_H];
  atlas.CROWD_N = 48;
  let atlasTex = null, atlasCanvas = null, screenDirty = false;
  function shadeHex(c, k) { if (c[0] !== '#') return c; return '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join(''); }
  function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function crowdSprite(g, x, y, k, cheer, teamCols) {
    const rnd = n => { const s = Math.sin(k * 127.1 + n * 311.7) * 43758.5453; return s - Math.floor(s); };
    const SK = ['#8d5b3f', '#c58c63', '#6b4430', '#e0ac84', '#a86f4a', '#f1c8a0', '#5a3825'];
    const pool = teamCols.concat(['#ffffff', '#1d1d1d', '#f4d35e', '#3a86ff', '#ef476f', '#06d6a0', '#8d99ae', '#ff9f1c', '#6c757d']);
    const shirt = rnd(9) < 0.6 ? teamCols[Math.floor(rnd(1) * teamCols.length)] : pool[Math.floor(rnd(1) * pool.length)];
    const skin = SK[Math.floor(rnd(2) * SK.length)];
    const cx = x + 16 + (rnd(3) - 0.5) * 5, base = y + 64, tall = 0.82 + rnd(4) * 0.18;
    const top = base - 54 * tall;
    g.save();
    g.fillStyle = shirt; rrect(g, cx - 10, top + 16, 20, base - top - 14, 6); g.fill();
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(cx + 3, top + 19, 7, base - top - 19);
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(cx - 9, top + 18, 4, base - top - 20);
    g.strokeStyle = skin; g.lineWidth = 4.5; g.lineCap = 'round';
    if (cheer) {
      g.beginPath(); g.moveTo(cx - 8, top + 20); g.lineTo(cx - 13 - rnd(12) * 3, top - 2); g.moveTo(cx + 8, top + 20); g.lineTo(cx + 13 + rnd(13) * 3, top - 2); g.stroke();
      if (rnd(7) < 0.3) { g.fillStyle = teamCols[Math.floor(rnd(14) * teamCols.length)]; g.fillRect(cx + 12, top - 18, 13, 10); }
    } else if (rnd(5) < 0.25) { g.beginPath(); g.moveTo(cx + 8, top + 20); g.lineTo(cx + 5, top + 8); g.stroke(); }
    g.fillStyle = skin; g.beginPath(); g.ellipse(cx, top + 8, 6.5, 7.5, 0, 0, Math.PI * 2); g.fill();
    const hat = rnd(6);
    if (hat < 0.22) { g.fillStyle = pool[Math.floor(rnd(8) * pool.length)]; g.beginPath(); g.ellipse(cx, top + 3, 7.5, 4.5, 0, Math.PI, 0); g.fill(); g.fillRect(cx - 1, top + 2, 10, 2.5); }
    else if (hat < 0.88) { g.fillStyle = rnd(10) < 0.12 ? '#c9b18a' : rnd(10) < 0.3 ? '#3a2a20' : '#17110c'; g.beginPath(); g.ellipse(cx, top + 4, 7, 4.8, 0, Math.PI, 0); g.fill(); }
    if (rnd(11) < 0.14) { g.fillStyle = '#111'; g.fillRect(cx - 5, top + 6, 10, 2.5); }
    g.restore();
  }
  function buildAtlas(teamCols) {
    const cv = atlasCanvas || (atlasCanvas = document.createElement('canvas'));
    cv.width = ATLAS_W; cv.height = ATLAS_H;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, ATLAS_W, ATLAS_H);
    // boards: 16 × (512 × 64) down the left
    SPONSORS.forEach(([name, bg, fg], i) => {
      const y = i * 64;
      const grd = g.createLinearGradient(0, y, 0, y + 64);
      grd.addColorStop(0, shadeHex(bg, 1.08)); grd.addColorStop(1, shadeHex(bg, 0.8));
      g.fillStyle = grd; g.fillRect(0, y, 512, 64);
      g.fillStyle = fg; g.font = '900 36px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(name, 256, y + 34, 470);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, y + 2, 512, 5);
    });
    // crowd: rows 0–1 sitting/watching, rows 2–3 the same people cheering (48 sprites of 32 × 64 each)
    for (let r = 0; r < 2; r++) for (let k = 0; k < 48; k++) {
      crowdSprite(g, 512 + k * 32, r * 64, r * 48 + k, false, teamCols);
      crowdSprite(g, 512 + k * 32, 128 + r * 64, r * 48 + k, true, teamCols);
    }
    // shirt numbers 0–9 (64 × 80) at y 256
    g.font = '900 66px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let d = 0; d < 10; d++) { g.fillStyle = '#ffffff'; g.fillText(String(d), 512 + d * 64 + 32, 256 + 42); }
    drawScreen(screenLines);
    upload();
  }
  let screenLines = ['DECISION 11', 'T20', ''];
  function drawScreen(lines) {
    screenLines = lines;
    if (!atlasCanvas) return;
    const g = atlasCanvas.getContext('2d');
    const x = 1024, y = 512, w = 1024, h = 512;
    const grd = g.createLinearGradient(0, y, 0, y + h);
    grd.addColorStop(0, '#0a2350'); grd.addColorStop(1, '#030814');
    g.fillStyle = grd; g.fillRect(x, y, w, h);
    g.fillStyle = '#fca311'; g.fillRect(x, y, w, 76);
    g.fillStyle = '#071a3a'; g.font = '900 48px "Arial Black", Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(lines[0] || '', x + 30, y + 40, w - 60);
    g.fillStyle = '#ffffff'; g.font = '900 150px "Arial Black", Arial, sans-serif'; g.textAlign = 'center';
    g.fillText(lines[1] || '', x + w / 2, y + 230, w - 60);
    g.fillStyle = '#9ecbff'; g.font = '700 62px Arial, sans-serif';
    g.fillText(lines[2] || '', x + w / 2, y + 385, w - 60);
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let yy = y; yy < y + h; yy += 4) g.fillRect(x, yy, w, 1);
    screenDirty = true;
  }
  function upload() {
    if (!gl || !atlasCanvas) return;
    if (!atlasTex) atlasTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    screenDirty = false;
  }

  // ---------- shaders ----------
  const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
  vec2 cellD(vec2 p) { vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 o = vec2(hash(i + g), hash(i + g + 7.7)); float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    return vec2(d1, d2); }`;

  const VS = `#version 300 es
  layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm; layout(location=2) in vec4 col; layout(location=3) in vec2 uv; layout(location=4) in float mat;
  uniform vec3 eye, right, up, fwd; uniform vec2 scale, depth;
  uniform vec3 lR, lU, lF, cNear, cFar; uniform vec2 ext; uniform int pass; uniform float time, cheer;
  out vec3 vN, vP, vW, vSn, vSf; out vec4 vC; out vec2 vUV; flat out int vM;
  float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec3 w = pos; vec2 t = uv; int m = int(mat + 0.5);
    if (m == 11) {                        // the crowd fidgets, and stands to cheer when something happens
      float h = h1(floor(pos.xz * 0.5));
      w.y += 0.03 * sin(time * (1.1 + h) + h * 40.0) + cheer * 0.14 * max(0.0, sin(time * 8.0 + h * 30.0));
      if (cheer > 0.2 && h > 0.3) t.y += 128.0 / 1024.0;
    }
    vec3 qn = w - cNear, qf = w - cFar;
    vec3 sn = vec3(dot(qn, lR) / ext.x, dot(qn, lU) / ext.x, dot(qn, lF) / 260.0);
    vec3 sf = vec3(dot(qf, lR) / ext.y, dot(qf, lU) / ext.y, dot(qf, lF) / 500.0);
    if (pass == 1) { gl_Position = vec4(sn, 1.0); return; }
    if (pass == 2) { gl_Position = vec4(sf, 1.0); return; }
    vec3 d = w - eye; float z = dot(d, fwd);
    gl_Position = vec4(dot(d, right) * scale.x, dot(d, up) * scale.y, depth.x * z + depth.y, z);
    vN = nrm; vP = d; vW = w; vSn = sn * 0.5 + 0.5; vSf = sf * 0.5 + 0.5; vC = col; vUV = t; vM = m;
  }`;

  const FS = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2DShadow;
  in vec3 vN, vP, vW, vSn, vSf; in vec4 vC; in vec2 vUV; flat in int vM; out vec4 outC;
  uniform int pass; uniform bool shadows, farReady;
  uniform sampler2DShadow mapN, mapF; uniform sampler2D atlas;
  uniform vec3 sun, sunCol, skyCol, gndCol, fogCol; uniform float fogK, texel, night;
  uniform vec3 l2, l2c, l3, l3c, l4, l4c;
  uniform vec4 field;   // x: centre z, y: half-length of the square, z: stripe width, w: pattern (0 bands, 1 checks)
  uniform float pitchKind, pitchL;
  ${NOISE}
  const vec2 POISSON[12] = vec2[](vec2(-0.326,-0.406), vec2(-0.840,-0.074), vec2(-0.696,0.457), vec2(-0.203,0.621), vec2(0.962,-0.195), vec2(0.473,-0.480),
    vec2(0.519,0.767), vec2(0.185,-0.893), vec2(0.507,0.064), vec2(0.896,0.412), vec2(-0.322,-0.933), vec2(-0.792,-0.598));
  float soft(sampler2DShadow m, vec3 s, float bias, float r) {
    float a = hash(gl_FragCoord.xy) * 6.283; mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a)); float o = 0.0;
    for (int i = 0; i < 12; i++) o += texture(m, vec3(s.xy + R * POISSON[i] * texel * r, s.z - bias));
    return o / 12.0;
  }
  float inside(vec3 s) { return step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y) * step(s.y, 1.0) * step(s.z, 1.0); }
  vec3 shadeL(vec3 albedo, vec3 n, vec3 v, vec3 L, vec3 c, float rough, float f0, float wrap, float sh) {
    float nl = max((dot(n, L) + wrap) / (1.0 + wrap), 0.0);
    vec3 h = normalize(L + v); float nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0);
    float F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
    float a2 = rough * rough * rough * rough; float dd = nh * nh * (a2 - 1.0) + 1.0; float D = a2 / (3.14159 * dd * dd);
    float spec = D * F * 0.25 * max(dot(n, L), 0.0) / max(0.2, max(dot(n, v), 0.0) * max(dot(n, L), 0.1));
    return c * sh * (albedo * nl * (1.0 - F) + vec3(min(spec, 24.0)));
  }
  void main() {
    if (pass != 0) { outC = vec4(1.0); return; }
    vec3 albedo = vC.rgb; float alpha = vC.a;
    vec3 v = normalize(-vP); float dist = length(vP);
    vec3 n = normalize(vN); if (dot(n, vP) > 0.0) n = -n;
    float rough = 0.7, f0 = 0.04, wrap = 0.0, ao = 1.0; vec3 emit = vec3(0.0); bool lit = true;
    vec2 xz = vW.xz;
    if (vM == 12) {                                   // contact shadow
      float r2 = dot(vUV, vUV); float a = alpha * pow(clamp(1.0 - r2, 0.0, 1.0), 1.5);
      outC = vec4(0.0, 0.0, 0.0, a); return;
    }
    if (vM == 1) {                                    // grass
      float fade = clamp(dist / 50.0, 0.0, 1.0);
      float patchy = fbm(xz * 0.06), fine = noise(xz * 2.3) * 0.5 + noise(xz * 7.0) * 0.5;
      float band = floor((vW.z - field.x) / field.z + 0.5);
      float side = mod(band, 2.0) * 2.0 - 1.0;
      if (field.w > 0.5) side *= mod(floor(vW.x / field.z + 0.5), 2.0) * 2.0 - 1.0;
      float lean = dot(normalize(vP.xz + vec2(1e-4)), vec2(0.0, side));
      float stripe = 1.0 + 0.13 * lean * smoothstep(1.5, 14.0, dist);
      albedo *= stripe * (0.88 + 0.22 * patchy) * mix(0.9 + 0.2 * fine, 1.0, fade);
      albedo = mix(albedo, albedo * vec3(1.15, 1.05, 0.7), smoothstep(0.6, 0.8, fbm(xz * 0.025 + 3.0)) * 0.55);
      float sq = (1.0 - smoothstep(8.0, 10.0, abs(vW.x))) * (1.0 - smoothstep(field.y, field.y + 2.0, abs(vW.z - field.x)));
      albedo = mix(albedo, albedo * vec3(1.12, 1.08, 0.86), sq * 0.6);
      rough = 0.88; f0 = 0.03; wrap = 0.1;
      n = normalize(vec3((noise(xz * 9.0) - 0.5) * 0.3, 1.0, (noise(xz * 9.0 + 5.0) - 0.5) * 0.3));
    } else if (vM == 2) {                             // pitch
      vec2 p = xz; float L = pitchL;
      float grain = noise(p * 46.0) * 0.5 + noise(p * 15.0) * 0.5;
      float blot = fbm(p * vec2(1.6, 0.5));
      albedo *= 0.88 + 0.16 * grain + 0.16 * (blot - 0.5);
      float ends = max(1.0 - smoothstep(0.0, 2.8, p.y + 0.4), smoothstep(L - 2.8, L + 0.4, p.y));
      float line = 1.0 - smoothstep(0.12, 0.6, abs(p.x));
      float good = max(1.0 - smoothstep(0.0, 2.4, abs(p.y - (L - 6.5))), 1.0 - smoothstep(0.0, 2.4, abs(p.y - 6.5)));
      albedo *= 1.0 - 0.2 * ends * (0.5 + 0.5 * fbm(p * 5.0)) - 0.14 * line * good * (0.4 + fbm(p * 3.0 + 9.0));
      // ball marks on a length
      float marks = smoothstep(0.78, 0.92, noise(p * 9.0 + 2.0)) * line * good;
      albedo *= 1.0 - 0.25 * marks;
      float holes = smoothstep(0.6, 0.85, fbm(p * 4.0 + 1.3)) * max(1.0 - smoothstep(0.0, 1.0, abs(p.y - 1.5)), 1.0 - smoothstep(0.0, 1.0, abs(p.y - (L - 1.5))));
      albedo *= 1.0 - 0.32 * holes * (1.0 - smoothstep(0.4, 1.1, abs(p.x)));
      float guard = (1.0 - smoothstep(0.0, 0.012, abs(p.x))) * (1.0 - smoothstep(0.0, 0.25, abs(p.y - (L - 1.22))));
      albedo *= 1.0 - 0.35 * guard;
      if (pitchKind > 2.5) {
        float k = (pitchKind > 3.5 && pitchKind < 4.5) ? 1.0 : 0.0;
        vec2 c = cellD(p * mix(2.2, 3.4, k));
        float crack = 1.0 - smoothstep(0.0, mix(0.025, 0.06, k), c.y - c.x);
        albedo *= 1.0 - 0.45 * crack * smoothstep(0.25, 0.6, fbm(p * 0.8));
      }
      if (pitchKind > 0.5 && pitchKind < 1.5) albedo = mix(albedo, vec3(0.1, 0.17, 0.05), 0.4 * smoothstep(0.35, 0.75, fbm(p * 6.0)) * (1.0 - ends));
      if (pitchKind > 4.5) albedo *= 1.0 + 0.08 * smoothstep(0.5, 0.8, fbm(p * 2.0));
      // the strip's edges fade into the square
      float edge = smoothstep(1.2, 1.52, abs(p.x));
      albedo = mix(albedo, albedo * vec3(0.75, 0.95, 0.6), edge * 0.5);
      rough = 0.6; f0 = 0.035;
    } else if (vM == 3 || vM == 11 || vM == 4) {      // textured: boards, crowd, numbers, screen
      vec4 t = texture(atlas, vUV);
      if (t.a < 0.5) discard;
      albedo *= t.rgb; rough = 0.7;
      if (vM == 4) { emit = albedo * 2.4; lit = false; }
      if (vM == 11) { rough = 0.95; ao = 0.8; }
    } else if (vM == 5) { rough = 0.5; wrap = 0.4; }
    else if (vM == 6) { rough = 0.9; wrap = 0.15; albedo *= 0.95 + 0.08 * noise(vec2(vW.x + vW.z, vW.y) * 180.0); }
    else if (vM == 7) { rough = 0.22; f0 = 0.06; }
    else if (vM == 8) { rough = 0.48; albedo *= 0.9 + 0.16 * noise(vec2((vW.x + vW.z) * 6.0, vW.y * 120.0)); }
    else if (vM == 9) { rough = 0.6; albedo *= 0.88 + 0.12 * noise(xz * 70.0); }
    else if (vM == 10) { emit = albedo * 16.0; lit = false; }
    else if (vM == 15) { emit = albedo * 1.6; lit = false; }
    else if (vM == 13) { rough = 0.32; f0 = 0.55; }
    else if (vM == 14) { rough = 0.55; f0 = 0.05; albedo *= 0.8 + 0.35 * noise(vW.xy * 260.0 + vW.zy * 260.0); }
    vec3 c;
    if (!lit) c = emit;
    else {
      float sh = 1.0;
      if (shadows) {
        if (inside(vSn) > 0.5) sh = soft(mapN, vSn, 0.0022, 1.5);
        else if (farReady && inside(vSf) > 0.5) sh = soft(mapF, vSf, 0.0028, 1.0);
      }
      float hemi = n.y * 0.5 + 0.5;
      vec3 amb = mix(gndCol, skyCol, hemi) * ao;
      amb *= mix(0.6, 1.0, clamp(vW.y * 1.4 + abs(n.y) * 0.8, 0.0, 1.0));
      c = albedo * amb + shadeL(albedo, n, v, sun, sunCol, rough, f0, wrap, sh);
      if (night > 0.5) {
        c += shadeL(albedo, n, v, l2, l2c, rough, f0, wrap, 1.0);
        c += shadeL(albedo, n, v, l3, l3c, rough, f0, wrap, 1.0);
        c += shadeL(albedo, n, v, l4, l4c, rough, f0, wrap, 1.0);
      }
      if (vM == 6) c += albedo * skyCol * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.4;
      if (vM == 5) c += albedo * vec3(0.9, 0.35, 0.2) * pow(max(dot(-n, sun), 0.0), 2.0) * 0.15 * length(sunCol);
      c += emit;
    }
    float fog = 1.0 - exp(-max(0.0, dist - 30.0) * fogK);
    c = mix(c, fogCol, fog * 0.85);
    outC = vec4(c * alpha, alpha);
  }`;

  const SKY_VS = `#version 300 es
  const vec2 P[3] = vec2[](vec2(-1, -1), vec2(3, -1), vec2(-1, 3));
  out vec2 vNdc; void main() { vNdc = P[gl_VertexID]; gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }`;
  const SKY_FS = `#version 300 es
  precision highp float; precision highp int; in vec2 vNdc; out vec4 outC;
  uniform vec3 right, up, fwd, sun, fogCol; uniform vec2 scale; uniform float time, night, cloud;
  ${NOISE}
  void main() {
    vec3 d = normalize(fwd + right * vNdc.x / scale.x + up * vNdc.y / scale.y);
    float e = d.y; vec3 c;
    if (night > 0.5) {
      vec3 zen = vec3(0.003, 0.006, 0.016), hor = vec3(0.045, 0.045, 0.06);
      c = mix(hor, zen, pow(clamp(e, 0.0, 1.0), 0.45));
      c += vec3(0.18, 0.13, 0.08) * exp(-max(e, 0.0) * 8.0) * 0.5;
      vec2 sp = d.xz / max(d.y, 0.05) * 90.0;
      c += vec3(step(0.9975, hash(floor(sp))) * smoothstep(0.12, 0.4, e)) * 0.7;
    } else {
      vec3 zen = vec3(0.09, 0.22, 0.6), hor = vec3(0.6, 0.72, 0.88);
      c = mix(hor, zen, pow(clamp(e, 0.0, 1.0), 0.5));
      float sd = max(dot(d, sun), 0.0);
      c += vec3(1.0, 0.9, 0.72) * (pow(sd, 1400.0) * 80.0 + pow(sd, 14.0) * 0.4 + pow(sd, 3.0) * 0.08);
      if (e > 0.0) {
        vec2 uv = d.xz / (e + 0.1) * 0.35 + vec2(time * 0.004, time * 0.002);
        float n = fbm(uv * 1.6) * 0.7 + fbm(uv * 5.0) * 0.3;
        float cov = smoothstep(0.6 - cloud * 0.35, 0.88 - cloud * 0.3, n) * smoothstep(0.0, 0.1, e);
        vec3 cc = mix(vec3(1.0, 1.0, 1.02), vec3(0.55, 0.58, 0.64), clamp(n * 1.4 - 0.5 + cloud * 0.45, 0.0, 1.0)) * (1.5 + pow(sd, 6.0) * 1.4);
        c = mix(c, cc, cov * 0.92);
      }
      c = mix(c, fogCol, (1.0 - smoothstep(-0.02, 0.16, e)) * 0.55);
    }
    outC = vec4(c, 1.0);
  }`;

  const POST_VS = `#version 300 es
  const vec2 P[3] = vec2[](vec2(-1, -1), vec2(3, -1), vec2(-1, 3));
  out vec2 vUv; void main() { vUv = P[gl_VertexID] * 0.5 + 0.5; gl_Position = vec4(P[gl_VertexID], 0.0, 1.0); }`;
  const BRIGHT_FS = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D src; uniform vec2 sc; uniform float thresh;
  void main() { vec3 c = texture(src, vUv * sc).rgb; float l = max(c.r, max(c.g, c.b)); o = vec4(min(c, vec3(60.0)) * smoothstep(thresh, thresh * 2.5, l), 1.0); }`;
  const BLUR_FS = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D src; uniform vec2 dir, bsc;
  void main() { vec2 u = vUv * bsc; vec3 s = texture(src, u).rgb * 0.227;
    s += (texture(src, u + dir * 1.385).rgb + texture(src, u - dir * 1.385).rgb) * 0.316;
    s += (texture(src, u + dir * 3.23).rgb + texture(src, u - dir * 3.23).rgb) * 0.070; o = vec4(s, 1.0); }`;
  const FINAL_FS = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D src, bloom; uniform vec2 sc, bsc; uniform float exposure, bloomK, sat;
  vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  void main() {
    vec3 c = texture(src, vUv * sc).rgb + texture(bloom, vUv * bsc).rgb * bloomK;
    c = aces(c * exposure);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, sat);
    vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.3;
    c = pow(c, vec3(1.0 / 2.2));
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    o = vec4(c, 1.0);
  }`;

  let ok = false, floatOK = false, samples = 0;
  let prog, sky, bright, blur, fin;
  const U = {}, US = {}, UB = {}, UL = {}, UF = {};
  let dynamic, clear, statics = {}, mapN, fboN, mapF, fboF, farKey = '';
  let fb = null;
  let low = false;

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(vs, fs, names, into) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    for (const n of names) into[n] = gl.getUniformLocation(p, n);
    return p;
  }
  function mesh() {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    [[0, 3, 0], [1, 3, 3], [2, 4, 6], [3, 2, 10], [4, 1, 12]].forEach(([i, n, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off * 4); });
    gl.bindVertexArray(null);
    return { vao, buf };
  }
  function upload1(m, b, usage) { gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.n), usage); }
  function depthMap() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return [t, f];
  }
  function init() {
    floatOK = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    samples = MOBILE ? 0 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
    prog = program(VS, FS, ['eye', 'right', 'up', 'fwd', 'scale', 'depth', 'lR', 'lU', 'lF', 'cNear', 'cFar', 'ext', 'pass', 'time', 'cheer',
      'shadows', 'farReady', 'mapN', 'mapF', 'atlas', 'sun', 'sunCol', 'skyCol', 'gndCol', 'fogCol', 'fogK', 'texel', 'night', 'l2', 'l2c', 'l3', 'l3c', 'l4', 'l4c', 'field', 'pitchKind', 'pitchL'], U);
    sky = program(SKY_VS, SKY_FS, ['right', 'up', 'fwd', 'sun', 'fogCol', 'scale', 'time', 'night', 'cloud'], US);
    bright = program(POST_VS, BRIGHT_FS, ['src', 'sc', 'thresh'], UB);
    blur = program(POST_VS, BLUR_FS, ['src', 'dir', 'bsc'], UL);
    fin = program(POST_VS, FINAL_FS, ['src', 'bloom', 'sc', 'bsc', 'exposure', 'bloomK', 'sat'], UF);
    gl.useProgram(prog); gl.uniform1i(U.mapN, 0); gl.uniform1i(U.mapF, 1); gl.uniform1i(U.atlas, 2);
    gl.useProgram(fin); gl.uniform1i(UF.src, 0); gl.uniform1i(UF.bloom, 1); gl.useProgram(null);
    dynamic = mesh(); clear = mesh(); statics = {}; fb = null; farKey = '';
    [mapN, fboN] = depthMap(); [mapF, fboF] = depthMap();
    atlasTex = null;
    if (atlasCanvas) upload();
    ok = true;
  }
  function colorTex(w, h, fmt) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f };
  }
  function freeTargets() {
    if (!fb) return;
    gl.deleteTexture(fb.rTex); gl.deleteFramebuffer(fb.rFbo); gl.deleteRenderbuffer(fb.rDepth);
    if (fb.msFbo) { gl.deleteFramebuffer(fb.msFbo); gl.deleteRenderbuffer(fb.msColor); gl.deleteRenderbuffer(fb.msDepth); }
    for (const b of [fb.b1, fb.b2]) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f); }
    fb = null;
  }
  function targets(w, h) {
    const ms = low ? 0 : samples;
    if (fb && fb.w >= w && fb.h >= h && fb.wantMs === ms) return fb;
    const W = Math.max(w, fb ? fb.w : 0), H = Math.max(h, fb ? fb.h : 0);
    freeTargets();
    const fmt = floatOK ? gl.RGBA16F : gl.RGBA8;
    const o = { w: W, h: H, ms, wantMs: ms };
    const r = colorTex(W, H, fmt); o.rTex = r.t; o.rFbo = r.f;
    o.rDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, o.rDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, o.rDepth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      if (floatOK) { floatOK = false; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(o.rTex); gl.deleteFramebuffer(o.rFbo); gl.deleteRenderbuffer(o.rDepth); fb = null; return targets(w, h); }
      throw new Error('render target incomplete');
    }
    if (ms > 1) {
      o.msFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, o.msFbo);
      o.msColor = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, o.msColor);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, fmt, W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, o.msColor);
      o.msDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, o.msDepth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, gl.DEPTH_COMPONENT24, W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, o.msDepth);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) o.ms = 0;
    }
    o.bw = Math.max(1, W >> 2); o.bh = Math.max(1, H >> 2);
    o.b1 = colorTex(o.bw, o.bh, fmt); o.b2 = colorTex(o.bw, o.bh, fmt);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return fb = o;
  }

  function scenery(key, make) {
    if (statics[key]) return statics[key];
    const keys = Object.keys(statics);
    if (keys.length > 5) forget(keys[0]);
    const b = builder(1 << 21), before = target, wasMat = curMat;
    target = b; curMat = 0;
    make();
    target = before; curMat = wasMat;
    const m = mesh(); upload1(m, b, gl.STATIC_DRAW);
    return statics[key] = Object.assign(m, { count: b.n / STRIDE, key });
  }
  function forget(key) {
    const m = statics[key]; if (!m) return;
    try { gl.deleteBuffer(m.buf); gl.deleteVertexArray(m.vao); } catch (e) { /* context gone */ }
    delete statics[key];
    farKey = '';
  }
  function begin() { solid.n = glass.n = 0; target = solid; curMat = 0; }

  const tri3 = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  /**
   * Draw the frame into the shared canvas at w × h device pixels.
   * view: { eye, r, u, f, F, W, H }. env: lighting and surface settings (see world3d.js).
   */
  function render(scene, view, env, focus, w, h) {
    if (!ok) return false;
    if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
    const T = targets(w, h);
    const night = !!env.night;
    const SUN = unit(env.sun);
    const lf = SUN.map(v => -v), lr = unit(cross(lf, [0, 1, 0])), lu = cross(lr, lf);
    const reach = Math.hypot(view.eye[0] - focus[0], view.eye[1] - focus[1], view.eye[2] - focus[2]);
    const extN = Math.max(22, Math.min(reach * 0.75, 55)), extF = 200;
    const cFar = env.farCentre || [0, 0, 10];
    const time = env.time || 0;
    const sc2 = [view.F / (view.W / 2), view.F / (view.H / 2)];

    gl.useProgram(prog);
    gl.uniform3fv(U.eye, view.eye); gl.uniform3fv(U.right, view.r); gl.uniform3fv(U.up, view.u); gl.uniform3fv(U.fwd, view.f);
    gl.uniform2f(U.scale, sc2[0], sc2[1]);
    gl.uniform2f(U.depth, (FAR + NEAR) / (FAR - NEAR), -2 * FAR * NEAR / (FAR - NEAR));
    gl.uniform3fv(U.lR, lr); gl.uniform3fv(U.lU, lu); gl.uniform3fv(U.lF, lf);
    gl.uniform3fv(U.cNear, focus); gl.uniform3fv(U.cFar, cFar); gl.uniform2f(U.ext, extN, extF);
    gl.uniform1f(U.time, time); gl.uniform1f(U.cheer, env.cheer || 0);
    upload1(dynamic, solid, gl.STREAM_DRAW); upload1(clear, glass, gl.STREAM_DRAW);
    const drawStatic = () => { for (const s of scene) { gl.bindVertexArray(s.vao); gl.drawArrays(gl.TRIANGLES, 0, s.count); } };
    const drawDyn = () => { gl.bindVertexArray(dynamic.vao); gl.drawArrays(gl.TRIANGLES, 0, solid.n / STRIDE); };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true);
    for (const u of [0, 1]) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, null); }
    // 1: shadow maps. The wide one holds only the stadium, so it is drawn once per ground and light.
    const fk = scene.map(s => s.key).join('+') + '|' + SUN.join();
    if (!low) {
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
      if (farKey !== fk) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboF); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniform1i(U.pass, 2); drawStatic(); farKey = fk;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboN); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform1i(U.pass, 1); drawStatic(); drawDyn();
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    // 2: the picture, into the HDR target
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms > 1 ? T.msFbo : T.rFbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky);
    gl.uniform3fv(US.right, view.r); gl.uniform3fv(US.up, view.u); gl.uniform3fv(US.fwd, view.f); gl.uniform3fv(US.sun, SUN);
    gl.uniform3fv(US.fogCol, env.fogCol); gl.uniform2f(US.scale, sc2[0], sc2[1]);
    gl.uniform1f(US.time, time); gl.uniform1f(US.night, night ? 1 : 0); gl.uniform1f(US.cloud, env.cloud || 0);
    gl.bindVertexArray(null); tri3();
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(prog);
    gl.uniform1i(U.pass, 0);
    gl.uniform1i(U.shadows, low ? 0 : 1); gl.uniform1i(U.farReady, farKey === fk ? 1 : 0);
    if (screenDirty) upload();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mapN); gl.uniform1i(U.mapN, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mapF); gl.uniform1i(U.mapF, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, atlasTex); gl.uniform1i(U.atlas, 2);
    gl.uniform1f(U.texel, 1 / SHADOW);
    gl.uniform3fv(U.sun, SUN); gl.uniform3fv(U.sunCol, env.sunCol); gl.uniform3fv(U.skyCol, env.skyCol); gl.uniform3fv(U.gndCol, env.gndCol);
    gl.uniform3fv(U.fogCol, env.fogCol); gl.uniform1f(U.fogK, env.fogK); gl.uniform1f(U.night, night ? 1 : 0);
    const ex = env.extra || [];
    for (let i = 0; i < 3; i++) { const e = ex[i] || { d: [0, 1, 0], c: [0, 0, 0] }; gl.uniform3fv(U['l' + (i + 2)], unit(e.d)); gl.uniform3fv(U['l' + (i + 2) + 'c'], e.c); }
    gl.uniform4fv(U.field, env.field || [10, 6, 4, 0]); gl.uniform1f(U.pitchKind, env.pitchKind || 0); gl.uniform1f(U.pitchL, env.pitchL || 20.12);
    drawStatic(); drawDyn();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.bindVertexArray(clear.vao); gl.drawArrays(gl.TRIANGLES, 0, glass.n / STRIDE);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    // 3: resolve, bloom and tone map
    if (T.ms > 1) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.msFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.rFbo);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
    gl.disable(gl.DEPTH_TEST);
    const sc = [w / T.w, h / T.h];
    const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2), bsc = [bw / T.bw, bh / T.bh];
    const bloomOn = !low;
    if (bloomOn) {
      gl.useProgram(bright);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.b1.f); gl.viewport(0, 0, bw, bh);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.rTex); gl.uniform1i(UB.src, 0);
      gl.uniform2f(UB.sc, sc[0], sc[1]); gl.uniform1f(UB.thresh, night ? 1.4 : 2.6);
      tri3();
      gl.useProgram(blur); gl.uniform1i(UL.src, 0); gl.uniform2f(UL.bsc, bsc[0], bsc[1]);
      for (let k = 0; k < 2; k++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, T.b2.f); gl.bindTexture(gl.TEXTURE_2D, T.b1.t); gl.uniform2f(UL.dir, (1 + k * 1.5) / T.bw, 0); tri3();
        gl.bindFramebuffer(gl.FRAMEBUFFER, T.b1.f); gl.bindTexture(gl.TEXTURE_2D, T.b2.t); gl.uniform2f(UL.dir, 0, (1 + k * 1.5) / T.bh); tri3();
      }
    }
    gl.useProgram(fin);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.rTex); gl.uniform1i(UF.src, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.b1.t); gl.uniform1i(UF.bloom, 1);
    gl.uniform2f(UF.sc, sc[0], sc[1]); gl.uniform2f(UF.bsc, bsc[0], bsc[1]);
    gl.uniform1f(UF.exposure, env.exposure || 1); gl.uniform1f(UF.bloomK, bloomOn ? (night ? 0.6 : 0.22) : 0); gl.uniform1f(UF.sat, env.sat || 1.06);
    tri3();
    gl.activeTexture(gl.TEXTURE0);
    return true;
  }
  function blit(ctx, w, h, W, H) { ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, W, H); }

  if (gl) {
    try { init(); } catch (e) { ok = false; if (root.console) console.warn('WebGL 2 renderer unavailable:', e.message); }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ok = false; });
    canvas.addEventListener('webglcontextrestored', () => { try { init(); } catch (e) { ok = false; } });
  }

  D11.GL = {
    get ok() { return ok; }, disable() { ok = false; }, mobile: MOBILE, canvas, begin, render, blit, scenery, forget, MAT, atlas,
    face, quad, box, sphere, blob3, dome, limb, loft, blade, contact, withMat, material(m) { const w = curMat; curMat = m; return w; }, COARSE, FINE, JOINT, TINY,
    buildAtlas, setScreen: lines => drawScreen(lines), hasAtlas: () => !!atlasTex,
    setLow(on) { low = !!on; }, isLow: () => low,
    stats: () => ({ triangles: (solid.n + glass.n) / STRIDE / 3, statics: Object.keys(statics).length, float: floatOK, samples })
  };
})(typeof window !== 'undefined' ? window : globalThis);
