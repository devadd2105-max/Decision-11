/* Decision 11 — field placings and the fielding-restriction checker.
 * Positions are in the delivery frame: z = 0 at the bowler's stumps, z = L at the striker's stumps,
 * +x to the right looking from behind the bowler. A position is (angle, distance) from the striker's
 * middle stump: angle 0 is straight behind the keeper, +90 square on the off side, 180 straight
 * down the ground, negative angles on the leg (on) side. Mirrors automatically for a left-hander.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});
  const L = 20.12;
  const POPPING = 1.22;

  const POS = {
    keeper:      { name: 'Wicketkeeper', a: 0, d: 14, keeper: true },
    keeperUp:    { name: 'Wicketkeeper (up)', a: 0, d: 1.0, keeper: true },
    slip1:       { name: 'First slip', a: 7, d: 15 },
    slip2:       { name: 'Second slip', a: 11, d: 15 },
    legslip:     { name: 'Leg slip', a: -9, d: 14 },
    gully:       { name: 'Gully', a: 38, d: 14 },
    shortThird:  { name: 'Short third man', a: 30, d: 24 },
    bkPoint:     { name: 'Backward point', a: 70, d: 24 },
    point:       { name: 'Point', a: 92, d: 24 },
    cover:       { name: 'Cover', a: 118, d: 26 },
    xcover:      { name: 'Extra cover', a: 138, d: 26 },
    midoff:      { name: 'Mid-off', a: 165, d: 24 },
    midon:       { name: 'Mid-on', a: -165, d: 24 },
    midwicket:   { name: 'Midwicket', a: -122, d: 25 },
    sqleg:       { name: 'Square leg', a: -94, d: 24 },
    bkSquare:    { name: 'Backward square leg', a: -62, d: 24 },
    shortFine:   { name: 'Short fine leg', a: -28, d: 20 },
    shortleg:    { name: 'Short leg', a: -84, d: 4.5 },
    silly:       { name: 'Silly point', a: 84, d: 4.5 },
    thirdman:    { name: 'Third man', a: 32, d: 64 },
    deepPoint:   { name: 'Deep point', a: 96, d: 64 },
    deepCover:   { name: 'Deep cover', a: 124, d: 64 },
    longoff:     { name: 'Long-off', a: 168, d: 66 },
    longon:      { name: 'Long-on', a: -168, d: 66 },
    cowCorner:   { name: 'Cow corner', a: -142, d: 66 },
    deepMid:     { name: 'Deep midwicket', a: -124, d: 65 },
    deepSq:      { name: 'Deep square leg', a: -91, d: 64 },
    deepBkSq:    { name: 'Deep backward square', a: -58, d: 64 },
    fineleg:     { name: 'Fine leg', a: -26, d: 64 }
  };

  // ten fielders other than the bowler (the keeper included)
  const TEMPLATES = {
    pacePP:    ['keeper', 'slip1', 'point', 'cover', 'midoff', 'midon', 'midwicket', 'sqleg', 'fineleg', 'thirdman'],
    pacePP2:   ['keeper', 'slip1', 'bkPoint', 'xcover', 'midoff', 'midon', 'midwicket', 'bkSquare', 'fineleg', 'deepPoint'],
    paceMid:   ['keeper', 'bkPoint', 'xcover', 'midoff', 'midwicket', 'longoff', 'longon', 'deepSq', 'fineleg', 'thirdman'],
    paceDeath: ['keeper', 'point', 'xcover', 'midon', 'sqleg', 'deepCover', 'longoff', 'deepMid', 'fineleg', 'deepPoint'],
    spinPP:    ['keeperUp', 'slip1', 'point', 'cover', 'midoff', 'midon', 'midwicket', 'sqleg', 'deepSq', 'longoff'],
    spinMid:   ['keeperUp', 'point', 'xcover', 'midwicket', 'shortFine', 'longoff', 'longon', 'deepMid', 'deepSq', 'deepPoint'],
    spinDeath: ['keeperUp', 'point', 'cover', 'midwicket', 'sqleg', 'longoff', 'longon', 'deepMid', 'deepSq', 'deepCover']
  };

  /** Position in the delivery frame for a striker whose off side has sign `off`. */
  function place(key, off, jitter) {
    const p = POS[key];
    const a = p.a * Math.PI / 180;
    const d = p.d + (jitter ? jitter.d : 0);
    const aj = a + (jitter ? jitter.a : 0);
    return { key, name: p.name, keeper: !!p.keeper, x: off * d * Math.sin(aj), z: L + d * Math.cos(aj) };
  }

  /** Distance from the segment joining the two middle stumps (the 30-yard "circle" is two semicircles joined by lines). */
  function circleDist(x, z) {
    const zc = Math.max(0, Math.min(L, z));
    return Math.hypot(x, z - zc);
  }

  /** Check a field against the restrictions. field: [{x, z, keeper, name}], off: off-side sign. */
  function check(field, off, rules, overIndex, opts) {
    const maxOut = D11.maxOutside(rules, overIndex, opts);
    let outside = 0, onSide = 0, behindOn = 0;
    const flags = field.map(f => {
      const out = circleDist(f.x, f.z) > D11.SPEC.circleRadius;
      const leg = f.x * off < -0.05;          // on (leg) side of the line through the middle stumps
      const behind = f.z > L - POPPING;        // behind the striker's popping crease
      if (out && !f.keeper) outside++;
      if (leg) onSide++;
      if (leg && behind && !f.keeper) behindOn++;
      return { name: f.name, out, leg, behind, keeper: !!f.keeper };
    });
    const v = [];
    if (outside > maxOut) v.push({ rule: 'outside', text: outside + ' fielders outside the 30-yard circle (maximum ' + maxOut + ')', ref: 'PC 28.4 / fielding restrictions' });
    if (onSide > rules.maxOnSide) v.push({ rule: 'onside', text: onSide + ' fielders on the on side (maximum ' + rules.maxOnSide + ')', ref: 'PC 28.4' });
    if (behindOn > rules.maxBehindSquareOnSide) v.push({ rule: 'behind', text: behindOn + ' fielders behind square on the on side (maximum ' + rules.maxBehindSquareOnSide + ')', ref: 'Law 28.4' });
    return { outside, onSide, behindOn, maxOut, flags, violations: v, legal: v.length === 0 };
  }

  /** Pick the captain's intended template for the phase, as keys. */
  function templateFor(overIndex, spin, rules, r) {
    const pp = overIndex < rules.powerplay.overs;
    const death = overIndex >= rules.overs - 4;
    if (spin) return TEMPLATES[pp ? 'spinPP' : death ? 'spinDeath' : 'spinMid'].slice();
    if (pp) return TEMPLATES[r() < 0.5 ? 'pacePP' : 'pacePP2'].slice();
    return TEMPLATES[death ? 'paceDeath' : 'paceMid'].slice();
  }

  /** Mistakes a captain can make with the field. Each turns a legal field illegal. */
  const SLIPS = {
    oneTooManyOut: keys => {           // pull an inside fielder back to the rope
      const swap = { cover: 'deepCover', xcover: 'deepCover', midoff: 'longoff', midon: 'longon', midwicket: 'deepMid', sqleg: 'deepSq', point: 'deepPoint', bkPoint: 'deepPoint', slip1: 'thirdman' };
      const i = keys.findIndex(k => swap[k] && !keys.includes(swap[k]));
      if (i < 0) return null;
      keys[i] = swap[keys[i]];
      return 'outside';
    },
    threeBehindOn: keys => {
      const legIn = keys.findIndex(k => ['midwicket', 'midon', 'sqleg'].includes(k));
      if (legIn < 0) return null;
      const behind = keys.filter(k => ['fineleg', 'bkSquare', 'shortFine', 'legslip', 'deepBkSq', 'deepSq'].includes(k)).length;
      if (behind >= 3) return null;
      const add = ['bkSquare', 'shortFine', 'legslip', 'deepBkSq'].filter(k => !keys.includes(k));
      keys[legIn] = add[0];
      if (behind + 1 < 3) {
        const j = keys.findIndex(k => ['xcover', 'cover', 'midoff'].includes(k));
        if (j >= 0) keys[j] = add[1];
      }
      return 'behind';
    },
    sixOnSide: keys => {
      const offs = keys.map((k, i) => ({ k, i })).filter(o => POS[o.k].a > 20 && POS[o.k].a < 175 && !POS[o.k].keeper);
      let on = keys.filter(k => POS[k].a < -2).length;
      const pool = ['midwicket', 'midon', 'sqleg', 'bkSquare', 'shortFine', 'deepMid', 'longon', 'deepSq', 'cowCorner'].filter(k => !keys.includes(k));
      let n = 0;
      while (on <= 5 && offs.length && pool.length) {
        const o = offs.shift();
        // keep the outside count the same: swap like for like
        const outNow = POS[o.k].d > 40;
        const pi = pool.findIndex(k => (POS[k].d > 40) === outNow);
        if (pi < 0) break;
        keys[o.i] = pool.splice(pi, 1)[0]; on++; n++;
      }
      return on > 5 ? 'onside' : null;
    }
  };

  D11.FIELD = { POS, TEMPLATES, SLIPS, place, check, templateFor, circleDist, POPPING, L };
})(typeof window !== 'undefined' ? window : globalThis);
