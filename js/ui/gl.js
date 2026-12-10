/* Decision 11 — a small WebGL 2 renderer in the style of Wobble Cricket: lit solid shapes,
 * a depth buffer, a sun shadow map, sky/ground fill light, rim light and distance haze.
 * Units are metres. One hidden GL canvas is shared by every view; each view draws its picture
 * there and copies it into its own 2D canvas, so opening many replay windows never leaks contexts.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});
  if (typeof document === 'undefined') return;

  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

  const SUN = unit([0.35, 0.78, 0.52]);
  const NEAR = 0.1, FAR = 1500, SHADOW = 2048, STRIDE = 10;
  const canvas = document.createElement('canvas');
  canvas.width = 2; canvas.height = 2;
  let gl = null;
  try { gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (e) { gl = null; }

  // ---------- geometry ----------
  const colours = {};
  function rgba(c) {
    if (colours[c]) return colours[c];
    if (c[0] === '#') {
      const h = c.length === 4 ? '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : c;
      return colours[c] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).concat(1);
    }
    const v = c.match(/[\d.]+/g).map(Number);
    return colours[c] = [v[0] / 255, v[1] / 255, v[2] / 255, v[3] == null ? 1 : v[3]];
  }
  const builder = size => ({ data: new Float32Array(size), n: 0 });
  function vert(b, p, n, c) {
    if (b.n + STRIDE > b.data.length) { const more = new Float32Array(b.data.length * 2); more.set(b.data); b.data = more; }
    const d = b.data, i = b.n;
    d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = n[0]; d[i + 4] = n[1]; d[i + 5] = n[2];
    d[i + 6] = c[0]; d[i + 7] = c[1]; d[i + 8] = c[2]; d[i + 9] = c[3];
    b.n += STRIDE;
  }
  const solid = builder(1 << 19), glass = builder(1 << 14);
  let target = solid;
  const pick = c => (c[3] < 1 && target === solid ? glass : target);
  const FLAT = [0, 0, 0];               // a zero normal means "do not light"

  function tri(a, b, c, colour, unlit) {
    const col = rgba(colour), out = pick(col), n = unlit ? FLAT : unit(cross(sub3(b, a), sub3(c, a)));
    vert(out, a, n, col); vert(out, b, n, col); vert(out, c, n, col);
  }
  function face(points, colour, unlit) { for (let i = 2; i < points.length; i++) tri(points[0], points[i - 1], points[i], colour, unlit); }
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
  const FINE = ballMesh(10, 14), COARSE = ballMesh(6, 8), JOINT = ballMesh(4, 7), HALF = ballMesh(10, 14).filter(v => v[1] >= -0.01);
  function sphere(at, radius, colour, scale, mesh) {
    scale = scale || [1, 1, 1]; mesh = mesh || FINE;
    const col = rgba(colour), out = pick(col);
    for (const v of mesh) vert(out, [at[0] + v[0] * radius * scale[0], at[1] + v[1] * radius * scale[1], at[2] + v[2] * radius * scale[2]],
      unit([v[0] / scale[0], v[1] / scale[1], v[2] / scale[2]]), col);
  }
  // a dome (top half of a sphere) tilted so its pole points along `upv`
  function dome(at, radius, colour, upv, squash) {
    const u = unit(upv), s = unit(cross(u, Math.abs(u[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0])), o = cross(s, u);
    const col = rgba(colour), out = pick(col), k = squash || 1;
    const rows = 6, cols = 14;
    const p = (i, j) => {
      const a = i / rows * Math.PI / 2, b = j / cols * Math.PI * 2;
      const l = [Math.sin(a) * Math.cos(b), Math.cos(a) * k, Math.sin(a) * Math.sin(b)];
      return { p: [0, 1, 2].map(q => at[q] + (s[q] * l[0] + u[q] * l[1] + o[q] * l[2]) * radius), n: unit([0, 1, 2].map(q => s[q] * l[0] + u[q] * l[1] / k + o[q] * l[2])) };
    };
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const A = p(i, j), B = p(i + 1, j), Cc = p(i + 1, j + 1), Dd = p(i, j + 1);
      for (const q of [A, B, Cc, A, Cc, Dd]) vert(out, q.p, q.n, col);
    }
  }
  // a rounded limb: cylinder with ball ends
  function limb(a, b, width, colour, ends) {
    if (ends === undefined) ends = true;
    const col = rgba(colour), out = pick(col), r = width / 2;
    const ax = sub3(b, a);
    if (Math.hypot(ax[0], ax[1], ax[2]) < 1e-5) { sphere(a, r, colour, null, JOINT); return; }
    const axis = unit(ax);
    const side = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), other = cross(axis, side);
    const sides = 10;
    const ring = i => { const t = i / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [0, 1, 2].map(k => side[k] * c + other[k] * s); };
    for (let i = 0; i < sides; i++) {
      const n0 = ring(i), n1 = ring(i + 1), at = (p, n) => [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
      for (const [p, n] of [[a, n0], [b, n0], [b, n1], [a, n0], [b, n1], [a, n1]]) vert(out, at(p, n), n, col);
    }
    if (ends) { sphere(a, r, colour, null, JOINT); sphere(b, r, colour, null, JOINT); }
  }
  // a tapered part with oval cross-sections; colour may be a function of (side, front, height)
  function loft(a, b, wideWay, rings, colour, sides, frontWay) {
    sides = sides || 14;
    const axis = unit(sub3(b, a));
    const d = dot3(wideWay, axis);
    let wide = sub3(wideWay, [axis[0] * d, axis[1] * d, axis[2] * d]);
    if (Math.hypot(wide[0], wide[1], wide[2]) < 1e-4) wide = cross(axis, [0, 0, 1]);
    wide = unit(wide);
    let deep = unit(cross(axis, wide));
    if (frontWay && dot3(deep, frontWay) < 0) deep = deep.map(v => -v);
    const circle = Array.from({ length: sides + 1 }, (_, i) => [Math.cos(i / sides * Math.PI * 2), Math.sin(i / sides * Math.PI * 2)]);
    const point = (r, c) => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * r[0] + wide[k] * c[0] * r[1] + deep[k] * c[1] * r[2]);
    const normal = (r, c) => unit([0, 1, 2].map(k => wide[k] * c[0] / Math.max(r[1], 0.005) + deep[k] * c[1] / Math.max(r[2], 0.005)));
    for (let i = 0; i + 1 < rings.length; i++) {
      const r0 = rings[i], r1 = rings[i + 1];
      for (let j = 0; j < sides; j++) {
        const c0 = circle[j], c1 = circle[j + 1];
        const paint = typeof colour === 'function' ? colour((c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2, (r0[0] + r1[0]) / 2) : colour;
        const col = rgba(paint), out = pick(col);
        for (const [r, c] of [[r0, c0], [r1, c0], [r1, c1], [r0, c0], [r1, c1], [r0, c1]]) vert(out, point(r, c), normal(r, c), col);
      }
    }
    for (const r of [rings[0], rings[rings.length - 1]]) {
      const paint = typeof colour === 'function' ? colour(0, -1, r[0]) : colour;
      for (let j = 1; j + 1 < sides; j++) face([point(r, circle[0]), point(r, circle[j]), point(r, circle[j + 1])], paint);
    }
  }
  // a flat blade from a to b: `deep` thick along `facing`, `wide` the other way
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
  }

  // ---------- shaders ----------
  const VS = `#version 300 es
  layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm; layout(location=2) in vec4 col;
  uniform vec3 eye, right, up, fwd, lRight, lUp, lFwd, centre; uniform vec2 scale; uniform vec2 depth; uniform float extent; uniform bool shadowPass;
  out vec3 vN, vP, vS; out vec4 vC;
  void main() {
    vec3 q = pos - centre;
    vec3 light = vec3(dot(q, lRight) / extent, dot(q, lUp) / extent, dot(q, lFwd) / 220.0);
    if (shadowPass) { gl_Position = vec4(light, 1.0); return; }
    vec3 d = pos - eye; float z = dot(d, fwd);
    gl_Position = vec4(dot(d, right) * scale.x, dot(d, up) * scale.y, depth.x * z + depth.y, z);
    vN = nrm; vP = d; vS = light * 0.5 + 0.5; vC = col;
  }`;
  const FS = `#version 300 es
  precision highp float; precision highp sampler2DShadow;
  in vec3 vN, vP, vS; in vec4 vC; out vec4 colour;
  uniform vec3 sun, sunColour, skyColour, groundColour, haze; uniform float mist, texel; uniform sampler2DShadow map; uniform bool shadowPass, shadows;
  void main() {
    if (shadowPass) { colour = vec4(1.0); return; }
    vec3 c = vC.rgb;
    if (dot(vN, vN) > 0.1) {
      vec3 n = normalize(vN);
      if (dot(n, vP) > 0.0) n = -n;
      float lit = max(dot(n, sun), 0.0), s = 1.0;
      if (shadows && vS.x > 0.0 && vS.x < 1.0 && vS.y > 0.0 && vS.y < 1.0) {
        s = 0.0;
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture(map, vec3(vS.xy + vec2(i, j) * texel, vS.z - 0.0006));
        s /= 9.0;
      }
      vec3 fill = mix(groundColour, skyColour, n.y * 0.5 + 0.5);
      c *= fill + sunColour * lit * s;
      float rim = pow(1.0 - clamp(dot(n, -normalize(vP)), 0.0, 1.0), 4.0);
      c += skyColour * rim * 0.16 * (1.0 - abs(n.y));
      c += sunColour * pow(max(dot(reflect(-sun, n), -normalize(vP)), 0.0), 28.0) * 0.12 * s;
    }
    float far = clamp((length(vP) - mist) / 480.0, 0.0, 0.55);
    c = mix(c, haze, far);
    colour = vec4(c * vC.a, vC.a);
  }`;

  let prog, uni = {}, dynamic, clear, shadowTex, shadowFbo, statics = {}, ok = false;
  function mesh() {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    [[0, 3, 0], [1, 3, 3], [2, 4, 6]].forEach(([i, n, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off * 4); });
    gl.bindVertexArray(null);
    return { vao, buf };
  }
  function upload(m, b, usage) { gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.n), usage); }
  function init() {
    const compile = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    for (const n of ['eye', 'right', 'up', 'fwd', 'lRight', 'lUp', 'lFwd', 'centre', 'scale', 'depth', 'extent', 'shadowPass', 'shadows', 'texel', 'sun', 'sunColour', 'skyColour', 'groundColour', 'haze', 'mist', 'map']) uni[n] = gl.getUniformLocation(prog, n);
    dynamic = mesh(); clear = mesh(); statics = {};
    shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    ok = true;
  }

  // Scenery that never moves is built once per ground and colour set
  function scenery(key, make) {
    if (statics[key]) return statics[key];
    const keys = Object.keys(statics);
    if (keys.length > 6) forget(keys[0]);
    const b = builder(1 << 20), before = target;
    target = b; make(); target = before;
    const m = mesh(); upload(m, b, gl.STATIC_DRAW);
    return statics[key] = Object.assign(m, { count: b.n / STRIDE });
  }
  function forget(key) {
    const m = statics[key]; if (!m) return;
    try { gl.deleteBuffer(m.buf); gl.deleteVertexArray(m.vao); } catch (e) { /* context gone */ }
    delete statics[key];
  }

  let low = false;
  function begin() { solid.n = glass.n = 0; target = solid; }

  /**
   * Draw the frame into the shared canvas at w × h device pixels.
   * view: { eye, r, u, f, F (pixels per unit at depth 1, CSS px), W, H (CSS px) }
   * light: { sun, sky, ground, haze } colours (arrays of 0..1, haze '#rrggbb'); focus: shadow map centre.
   */
  function render(scene, view, light, focus, w, h) {
    if (!ok) return false;
    if (canvas.width < w) canvas.width = w;
    if (canvas.height < h) canvas.height = h;
    const reach = Math.hypot(view.eye[0] - focus[0], view.eye[1] - focus[1], view.eye[2] - focus[2]);
    const extent = Math.max(26, Math.min(reach * 0.9, 150));
    const lf = SUN.map(v => -v), lr = unit(cross(lf, [0, 1, 0])), lu = cross(lr, lf);
    gl.useProgram(prog);
    gl.uniform3fv(uni.eye, view.eye); gl.uniform3fv(uni.right, view.r); gl.uniform3fv(uni.up, view.u); gl.uniform3fv(uni.fwd, view.f);
    gl.uniform3fv(uni.lRight, lr); gl.uniform3fv(uni.lUp, lu); gl.uniform3fv(uni.lFwd, lf); gl.uniform3fv(uni.centre, focus);
    gl.uniform2f(uni.scale, view.F / (view.W / 2), view.F / (view.H / 2));
    gl.uniform2f(uni.depth, (FAR + NEAR) / (FAR - NEAR), -2 * FAR * NEAR / (FAR - NEAR));
    gl.uniform1f(uni.extent, extent);
    gl.uniform1f(uni.texel, 1 / SHADOW);
    gl.uniform3fv(uni.sun, SUN);
    gl.uniform3fv(uni.sunColour, light.sun); gl.uniform3fv(uni.skyColour, light.sky); gl.uniform3fv(uni.groundColour, light.ground);
    gl.uniform3fv(uni.haze, rgba(light.haze).slice(0, 3));
    gl.uniform1i(uni.map, 0);
    gl.uniform1i(uni.shadows, low ? 0 : 1);
    gl.uniform1f(uni.mist, Math.max(110, reach + 60));
    upload(dynamic, solid, gl.STREAM_DRAW); upload(clear, glass, gl.STREAM_DRAW);
    const drawAll = () => {
      for (const s of scene) { gl.bindVertexArray(s.vao); gl.drawArrays(gl.TRIANGLES, 0, s.count); }
      gl.bindVertexArray(dynamic.vao); gl.drawArrays(gl.TRIANGLES, 0, solid.n / STRIDE);
    };
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    // 1: depth from the sun
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (!low) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.viewport(0, 0, SHADOW, SHADOW); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
      gl.uniform1i(uni.shadowPass, 1);
      drawAll();
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    // 2: the picture, in the bottom-left w × h of the shared canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
    gl.uniform1i(uni.shadowPass, 0);
    drawAll();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.bindVertexArray(clear.vao); gl.drawArrays(gl.TRIANGLES, 0, glass.n / STRIDE);
    gl.depthMask(true); gl.bindVertexArray(null);
    return true;
  }
  /** Copy the last frame (w × h device pixels) into a 2D context, filling W × H CSS pixels. */
  function blit(ctx, w, h, W, H) { ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, W, H); }

  if (gl) {
    try { init(); } catch (e) { ok = false; if (root.console) console.warn('WebGL 2 renderer unavailable:', e.message); }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ok = false; });
    canvas.addEventListener('webglcontextrestored', () => { try { init(); } catch (e) { ok = false; } });
  }

  D11.GL = {
    get ok() { return ok; }, canvas, begin, render, blit, scenery, forget,
    face, box, sphere, dome, limb, loft, blade, COARSE, FINE, HALF, JOINT,
    setLow(on) { low = !!on; }, isLow: () => low,
    stats: () => ({ triangles: (solid.n + glass.n) / STRIDE / 3, statics: Object.keys(statics).length })
  };
})(typeof window !== 'undefined' ? window : globalThis);
