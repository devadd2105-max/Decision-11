'use strict';
// Decision 11: more lifelike players for the Wobble engine.
// Loaded after Wobble's own scripts. It only redraws the people (proportions, faces, helmets, caps,
// pads, gloves, shoes and kit details); nothing here touches the ball, bat, fielding or scoring.
(function () {
  const LOOK = window.LOOK = { headwear: null, seed: 0 };
  const mix = (a, b, t) => {
    const p = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    const x = p(a), y = p(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  };
  const shade = (c, t) => c[0] === '#' && c.length === 7 ? mix(c, t > 0 ? '#ffffff' : '#000000', Math.abs(t)) : c;
  const lerp3 = (a, b, t) => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t);
  const len3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // A wider range of real skin tones, and hair and beard styles picked from the skin colour so a
  // player always looks the same.
  SKINS.splice(0, SKINS.length, '#8d5a3b', '#6b4329', '#c98e63', '#a46a44', '#e0b08a', '#5a3622');
  const styleOf = skin => { let h = 0; for (const ch of skin) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

  // Muscled limbs: a little fuller a third of the way down, then tapering.
  const mtube = function (a, b, r0, r1, colour, sides = 12) {
    const m = (r0 + r1) / 2;
    shape(a, b, [1, 0, 0], [[0, r0 * 0.7, r0 * 0.7], [0.1, r0, r0], [0.35, Math.max(r0, m * 1.08), Math.max(r0, m * 1.05)], [0.8, r1 * 1.02, r1], [0.97, r1 * 0.9, r1 * 0.9], [1, r1 * 0.6, r1 * 0.6]], colour, sides);
  };

  // Head in real proportions (about one eighth of the height), with jaw, cheeks, nose, ears, eyes,
  // brows, hair or beard, and a helmet with a grille or a cap when one is worn.
  head3 = function (at, F, R, skin, k = 1, detail = true, helmet = null) {
    k *= 0.8;
    const s = styleOf(skin), wear = helmet ? 'helmet' : LOOK.headwear;
    const to = (r, y, f) => [at[0] + (R[0] * r + F[0] * f) * k, at[1] + y * k, at[2] + (R[2] * r + F[2] * f) * k];
    const lo = detail ? undefined : GL.COARSE, dark = shade(skin, -0.18), hair = ['#17110d', '#2a1b12', '#3b2a1e', '#0e0c0b'][s % 4];
    GL.sphere(to(0, 1, -0.5), 10.6 * k, skin, [0.92, 1.08, 1], lo);                    // cranium
    GL.sphere(to(0, -5.5, 3.2), 7.6 * k, skin, [0.95, 0.85, 1], lo);                   // jaw and chin
    if (!detail) { if (wear) GL.sphere(to(0, 4, -1), 11.4 * k, wear === 'helmet' ? LOOK.helmet || '#1b2a4a' : LOOK.cap || '#1b2a4a', [1, 0.8, 1.05], lo); return; }
    for (const side of [-1, 1]) {
      GL.sphere(to(5.2 * side, -2.6, 6.8), 3.4 * k, skin, [1, 0.8, 0.9], GL.COARSE);    // cheeks
      GL.sphere(to(10 * side, -0.5, -0.5), 2.4 * k, dark, [0.6, 1.2, 0.9], GL.COARSE);  // ears
      GL.sphere(to(3.7 * side, 1.4, 8.9), 1.55 * k, '#f2efe8', [1.2, 0.75, 0.7], GL.COARSE); // eyes
      GL.sphere(to(3.7 * side, 1.35, 9.9), 0.85 * k, '#1c140f', [1, 1, 0.6], GL.COARSE);
      GL.limb(to(1.6 * side, 3.6, 9.7), to(6.2 * side, 3.4, 8.6), 1.1 * k, hair, false);  // brows
    }
    GL.limb(to(0, 2, 10), to(0, -2.4, 11.6), 2.2 * k, skin);                           // nose
    GL.sphere(to(0, -2.9, 11.2), 1.6 * k, dark, [1.3, 0.8, 1], GL.COARSE);
    GL.limb(to(-2.6, -6.2, 9.9), to(2.6, -6.2, 9.9), 1.1 * k, mix(skin, '#7a3b33', 0.55), false);  // mouth
    const beard = s % 3 === 0 && !wear;
    if (s % 3 !== 2) GL.sphere(to(0, -6.2, 3.8), 7.9 * k, beard ? hair : mix(skin, hair, 0.35), [0.98, 0.72, 0.96], GL.COARSE);  // beard or stubble
    if (wear === 'helmet') {
      const shell = LOOK.helmet || '#1b2a4a', grille = '#c9ced4';
      GL.sphere(to(0, 3.2, -1.2), 12.6 * k, shell, [0.98, 0.86, 1.06]);
      GL.loft(to(0, 1, 9), to(0, 3, 15), R, [[0, 10.5 * k, 2.2 * k], [1, 11 * k, 0.9 * k]], shell, 12);   // peak
      for (const side of [-1, 1]) GL.sphere(to(9.6 * side, -1.5, 2), 3.6 * k, shell, [0.5, 1.4, 1.6], GL.COARSE);  // ear guards
      for (const y of [-0.5, -4, -7.5]) GL.limb(to(-8.5, y, 9.6 + y * 0.12), to(8.5, y, 9.6 + y * 0.12), 0.9 * k, grille, false);
      for (const r of [-6, -2, 2, 6]) GL.limb(to(r, 0.8, 10.5), to(r * 0.8, -8, 9.5), 0.8 * k, grille, false);
      GL.limb(to(-8, -9, 3), to(8, -9, 3), 1.2 * k, grille, false);                     // chin bar
      GL.loft(to(0, -6, -9), to(0, -12, -9.5), R, [[0, 8 * k, 2.5 * k], [1, 6.5 * k, 1.8 * k]], shell, 10); // neck guard
      return;
    }
    if (wear === 'cap') {
      const cap = LOOK.cap || '#1b2a4a';
      GL.sphere(to(0, 4.2, -0.6), 11.3 * k, cap, [0.98, 0.72, 1.04]);
      GL.loft(to(0, 3.4, 8.5), to(0, 2.6, 16), R, [[0, 9 * k, 0.9 * k], [1, 7.5 * k, 0.6 * k]], cap, 12);   // brim
      GL.sphere(to(0, 12, -0.5), 1.3 * k, shade(cap, 0.25), [1, 0.6, 1], GL.COARSE);
      return;
    }
    // hair
    const style = (s >> 2) % 3;
    GL.sphere(to(0, 4.6, -1.6), 11 * k, hair, [0.96, style === 1 ? 0.82 : 0.7, 1.04]);
    if (style === 2) GL.sphere(to(0, 9, 2.5), 6.5 * k, hair, [1.2, 0.7, 1]);
    for (const side of [-1, 1]) GL.sphere(to(8.8 * side, 1.5, -2.5), 4 * k, hair, [0.5, 1.1, 1.1], GL.COARSE);
  };

  // Shirt: shoulders, chest and back shaped, a collar, a placket, a fictional chest panel and the stripe.
  torso = function (waist, neck, across, F, k, outfit, detail) {
    const rings = [[0, 12, 8], [0.2, 11.5, 7.6], [0.5, 13.5, 9.2], [0.76, 16.5, 9.6], [0.9, 16.8, 8.6], [0.98, 12, 6.8], [1.03, 5.2, 4.6]].map(([t, w, d]) => [t, w * k, d * k]);
    const base = outfit.shirt, side = shade(base, -0.12);
    const colour = (sw, front, t) => {
      if (outfit.slash && front > 0.15) { const d = t - (0.4 + 0.27 * sw); if (Math.abs(d) < 0.07) return outfit.slash; }
      return Math.abs(sw) > 0.82 ? side : base;                                         // side panels
    };
    GL.loft(waist, neck, across, rings, colour, detail ? 28 : 10, detail ? 24 : 1, F);
    const up = (t, r, f) => [0, 1, 2].map(i => waist[i] + (neck[i] - waist[i]) * t + across[i] * r * k + F[i] * f * k);
    // trousers' waistband and belt line
    GL.loft(up(-0.06, 0, 0), up(0.06, 0, 0), across, [[0, 12.6 * k, 8.4 * k], [1, 12.4 * k, 8.2 * k]], shade(outfit.trousers, -0.1), detail ? 18 : 8);
    if (!detail) return;
    for (const s of [-1, 1]) GL.limb(up(1.0, 5.5 * s, 1), up(0.95, 1 * s, 7.2), 2.2 * k, outfit.trim);   // collar
    GL.limb(up(0.95, 0, 8.6), up(0.78, 0, 9.7), 1.4 * k, shade(base, -0.2), false);               // placket
    GL.sphere(up(0.74, -6.5, 9), 2.2 * k, outfit.trim, [1, 1.1, 0.35], GL.COARSE);                  // crest
    GL.loft(up(0.58, 0, 9.6), up(0.66, 0, 9.8), across, [[0, 7 * k, 0.5 * k], [1, 7 * k, 0.5 * k]], shade(base, base === '#f4f5f7' ? -0.3 : 0.28), 8); // chest panel
    // a number on the back
    const n = (LOOK.seed++ % 89) + 1, back = (t, r) => up(t, r, -9.4);
    const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
    const dig = (d, cx) => {
      const p = { a: [[-2, 0.86], [2, 0.86]], b: [[2, 0.86], [2, 0.7]], c: [[2, 0.7], [2, 0.54]], d: [[-2, 0.54], [2, 0.54]], e: [[-2, 0.54], [-2, 0.7]], f: [[-2, 0.7], [-2, 0.86]], g: [[-2, 0.7], [2, 0.7]] };
      for (const sgm of SEG[d]) { const [[r0, t0], [r1, t1]] = p[sgm]; GL.limb(back(t0, cx - r0), back(t1, cx - r1), 1.3 * k, outfit.trim, false); }
    };
    if (n > 9) { dig(Math.floor(n / 10), -3.2); dig(n % 10, 3.2); } else dig(n, 0);
  };

  // Batting or keeping pads: a padded front with vertical bolsters, a knee roll and straps
  pad = function (knee, foot, F, R, k, colour, detail) {
    const at = (p, r, f, y = 0) => [p[0] + (R[0] * r + F[0] * f) * k, p[1] + y * k, p[2] + (R[2] * r + F[2] * f) * k];
    const low = [foot[0], foot[1] + 5 * k, foot[2]], face = colour === '#f4f5f7' ? '#ffffff' : colour;
    if (!detail) { GL.limb(at(low, 0, 5), at(knee, 0, 5, 9), 14 * k, face); return; }
    for (const r of [-5.2, -1.75, 1.75, 5.2]) GL.limb(at(low, r, 5.2), at(knee, r, 5.6, 10), 4.2 * k, face);
    GL.loft(at(knee, -7.4, 6.5, 13), at(knee, 7.4, 6.5, 13), F, [[0, 3.4 * k, 4 * k], [0.5, 4.2 * k, 4.6 * k], [1, 3.4 * k, 4 * k]], face, 10);   // knee roll
    for (const r of [-7.6, 7.6]) GL.limb(at(low, r, 2.6), at(knee, r, 3, 9), 3.2 * k, shade(face, -0.08));  // wings
    const strap = colour === '#f4f5f7' ? '#c8ccd2' : shade(colour, -0.35);
    for (const t of [0.28, 0.66]) { const p = lerp3(low, knee, t); GL.limb(at(p, -8, 1), at(p, 8, 1), 1.6 * k, strap, false); }
  };

  // Spiked shoes with a sole
  shoe = function (foot, F, k, detail) {
    const at = (f, y, r = 0) => [foot[0] + F[0] * f * k, foot[1] + y * k, foot[2] + F[2] * f * k + r * k];
    GL.loft(at(-4.5, 0.6), at(10.5, -0.6), [0, 1, 0], [[0, 3.6 * k, 3.9 * k], [0.25, 4.4 * k, 4.4 * k], [0.75, 3.6 * k, 4 * k], [1, 1.5 * k, 2.4 * k]], '#f6f7f9', detail ? 12 : 6);
    if (detail) {
      GL.loft(at(-4.6, -3.6), at(10.6, -3.6), [0, 1, 0], [[0, 1 * k, 3.6 * k], [1, 0.8 * k, 2.2 * k]], '#2b2f36', 8);  // sole
      GL.limb(at(0, 1.2), at(6, 2.6), 2.4 * k, '#9aa3ad', false);                                                      // flash
    }
  };

  // Gloves: batting gloves with finger rolls; keepers' gloves big and webbed
  glove = function (at, k, detail, colour = WHITE) {
    const big = LOOK.keeper;
    GL.sphere(at, (big ? 7.6 : 5.6) * k, colour, [1.05, 1.2, 1], detail ? undefined : GL.COARSE);
    if (!detail) return;
    const roll = shade(colour === '#f4f5f7' ? '#e6e9ee' : colour, -0.12);
    for (const d of [-2.6, 0, 2.6]) GL.limb([at[0] + d * k, at[1] + 3.5 * k, at[2] + 3 * k], [at[0] + d * k, at[1] - 3 * k, at[2] + 4.5 * k], 2.2 * k, roll);
    GL.limb([at[0], at[1] - 5 * k, at[2] - 1 * k], [at[0], at[1] - 8 * k, at[2] - 1 * k], 6.5 * k, big ? colour : '#2b2f36', false);   // cuff
  };

  // A standing or running player in real proportions: longer legs and arms, a smaller head.
  const plain = standing;
  standing = function (outfit, pose, pads, gloves, skin, detail) {
    const { swing, lean, crouch, arm, cheer } = pose;
    const F = [1, 0, 0], R = [0, 0, 1], k = 1, down = 26 * crouch;
    const sl = Math.sin(lean), cl = Math.cos(lean);
    const at = (r, up, f) => [f + up * sl, up * cl, r];
    LOOK.keeper = pads && gloves && crouch > 0;
    for (const s of [-1, 1]) {
      const stride = 26 * swing * s, kick = Math.max(0, swing * s) * 18;
      const hip = at(8 * s, 72 - down, -down * 0.4), foot = [stride, 5 + kick * 0.8, 9.5 * s * (1 + crouch * 0.6)];
      const mid = at(9 * s, 39 - down * 0.55, stride * 0.5 + 3 + down * 0.65 + kick * 0.5);
      const knee = [mid[0] * (1 - 0.4 * Math.abs(sl)) + stride * 0.2, mid[1], mid[2]];
      mtube(hip, knee, 8.8, 6.2, outfit.trousers);
      mtube(knee, foot, 6.2, 4.2, outfit.trousers);
      if (pads) pad(knee, foot, F, R, k, outfit.pads, detail);
      shoe(foot, F, k, detail);
      const shoulder = at(17.5 * s, 112 - down, -1);
      let elbow = at(21 * s, 86 - down, -stride * 0.5), hand = at(20 * s, 64 - down + Math.abs(swing) * 14, -stride + 4);
      if (crouch) { elbow = at(18 * s, 84 - down, 14); hand = at(7 * s, 66 - down, 27); }
      if (cheer) { elbow = at(28 * s, 130, 2); hand = at(26 * s, 156, 6); }
      if (arm != null && s === 1) { const h = armReach(arm); hand = at(h.r, h.up - down, h.f); elbow = at(19, (112 + h.up) / 2 - down, h.f / 2); }
      if (arm != null && s === -1) { elbow = at(-23, 108 - down, 15); hand = at(-17, 114 - down + Math.cos(arm) * 14, 34); }
      GL.sphere(shoulder, 7 * k, outfit.shirt, [1, 0.9, 1], detail ? undefined : GL.COARSE);        // deltoid
      const sleeveEnd = lerp3(shoulder, elbow, 0.62);
      mtube(shoulder, sleeveEnd, 6.8, 5.6, outfit.shirt);                                            // short sleeve
      if (detail) GL.limb(lerp3(shoulder, elbow, 0.56), sleeveEnd, 11.6, outfit.trim, false);
      mtube(lerp3(shoulder, elbow, 0.5), elbow, 5, 4.2, skin);                                       // upper arm
      mtube(elbow, hand, 4.4, 3.1, skin);                                                            // forearm
      if (detail && !gloves) GL.limb(lerp3(elbow, hand, 0.78), lerp3(elbow, hand, 0.92), 7, outfit.band);
      if (gloves) glove(hand, k, detail, LOOK.keeper ? (LOOK.keeperGloves || '#e9edf2') : WHITE);
      else { GL.sphere(hand, 3.6, skin, [0.9, 1.25, 0.7], GL.COARSE); if (detail) GL.limb(hand, lerp3(hand, elbow, -0.12), 2.2, skin, false); }
    }
    torso(at(0, 70 - down, -down * 0.4), at(0, 117 - down, -0.5), R, [cl, -sl, 0], k, outfit, detail);
    mtube(at(0, 114 - down, -0.5), at(0, 121 - down, 0.5), 4.6, 4.3, skin, 10);                      // neck
    const was = LOOK.headwear;
    LOOK.headwear = pads && !LOOK.keeper ? 'helmet' : LOOK.keeper ? 'cap' : skin === SKINS[1] ? null : 'cap';
    LOOK.helmet = outfit.helmet || shade(outfit.pads === outfit.shirt ? outfit.shirt : outfit.pads, -0.25);
    LOOK.cap = outfit.cap || outfit.shirt;
    head3(at(0, 131 - down, 0.5), F, R, skin, k, detail);
    LOOK.headwear = was; LOOK.keeper = false;
  };
  LOOK.plainStanding = plain;

  // White ball for T20 cricket: it greys and scuffs as it ages
  LOOK.white = true;
  const redBall = ball3;
  ball3 = function (at, radius = R) {
    if (!LOOK.white) return redBall(at, radius);
    const w = wearOf();
    GL.sphere(at, radius, hexMix('#f4f4f0', '#c9c2b2', w));
    GL.sphere(at, radius * 1.04, hexMix('#9aa0a6', '#7d7a72', w), [1, 0.12, 1]);
    if (w > 0.5) GL.sphere([at[0] + radius * 0.2, at[1] + radius * 0.35, at[2]], radius * 0.62, '#b3a891', [1, 0.7, 1]);
  };

  // The striker always wears a helmet
  const bat3 = batter3d;
  batter3d = function (outfit) {
    LOOK.headwear = 'helmet';
    LOOK.helmet = outfit.helmet || shade(outfit.pads === outfit.shirt ? outfit.shirt : outfit.pads, -0.25);
    try { bat3(outfit); } finally { LOOK.headwear = null; }
  };
})();
