// Decision 11 — Node test suite (no dependencies). Run: node tests/run.js
const load = require('./load.js');
const c = load(['js/core/manage.js', 'js/core/iconic.js']);
const D11 = c.D11, HE = c.HE;
let pass = 0, fail = 0;
const ok = (cond, name, info) => { if (cond) pass++; else { fail++; console.log('FAIL', name, info === undefined ? '' : JSON.stringify(info)); } };

function play(seed, opts) {
  opts = opts || {};
  const G = new D11.Game({ seed, home: opts.home || 'KES', away: opts.away || 'TID', overs: opts.overs || 20 });
  G.toss(); G.start();
  const r = HE.rng(seed * 31 + 7);
  let n = 0;
  while (!G.book.result && n < 800) {
    const I = G.book.cur();
    if (I.done) { G.book.startInnings(); continue; }
    if (G.role() === 'BEU' && I.legalInOver >= 6) { G.book.callOver('user'); continue; }
    const P = G.nextBall(opts.force && n % 7 === 3 ? opts.force[n % opts.force.length] : undefined); n++;
    const calls = D11.perfectCalls(P);
    if (opts.noise && r() < opts.noise) { calls.wide = !calls.wide; if (P.ball.appeal) calls.decision = calls.decision === 'out' ? 'notout' : 'out'; }
    const e = G.decide(calls);
    G.maybePlayerReview(e);
    if (opts.each) opts.each(G, P, e);
  }
  return G;
}

// 1. Full matches with a perfect umpire: books balance, the result exists, resume reproduces it, Law accuracy 100
for (let seed = 1; seed <= 12; seed++) {
  const G = play(seed, { home: D11.TEAMS[seed % 6].id, away: D11.TEAMS[(seed + 2) % 6].id });
  ok(!!G.book.result, 'result exists seed ' + seed);
  for (const k of [0, 1]) { const v = G.book.verify(k); ok(v.ok, 'books balance seed ' + seed + ' inn ' + k, v.errs); }
  for (const I of G.book.inns) {
    ok(Number.isFinite(I.total) && I.total >= 0 && I.total < 400, 'sane total seed ' + seed, I.total);
    ok(I.wkts <= 10, 'wickets ≤ 10 seed ' + seed, I.wkts);
    ok(I.overs <= 20, 'overs ≤ 20 seed ' + seed, I.overs);
    for (const [id, s] of Object.entries(I.bowl)) ok(s.overs <= 4, 'bowler max 4 overs seed ' + seed, { id, o: s.overs });
  }
  const sum = D11.summarise(G);
  ok(sum.law === 100, 'perfect umpire scores 100 seed ' + seed, sum);
  const R = D11.resume(G.save());
  ok(JSON.stringify(R.book.inns.map(I => [I.total, I.wkts, I.overs])) === JSON.stringify(G.book.inns.map(I => [I.total, I.wkts, I.overs])), 'resume identical seed ' + seed);
  ok(R.book.result && R.book.result.text === G.book.result.text, 'resume result seed ' + seed);
}

// 2. Forced incidents in rotation: nothing breaks, books still balance
const kinds = ['lbw', 'caughtBehind', 'runout', 'frontFoot', 'wide', 'beamer', 'bouncer2', 'boundaryCatch', 'bumpCatch', 'legbyeNoShot', 'shortRun', 'tamper', 'saliva', 'lostBall', 'fieldIllegal', 'stumping', 'protected', 'dissent', 'batterSlow', 'helmet', 'keeperEncroach', 'hitWicket', 'obstruct', 'nonStriker', 'ballDamaged', 'injury', 'rain'];
for (let seed = 100; seed < 106; seed++) {
  let threw = null, G;
  try { G = play(seed, { force: kinds }); } catch (e) { threw = e.stack; }
  ok(!threw, 'forced incidents run seed ' + seed, threw);
  if (G) for (const k of [0, 1]) { const v = G.book.verify(k); ok(v.ok, 'forced books seed ' + seed + ' inn ' + k, v.errs); }
}

// 3. A noisy umpire: books still balance (the book follows the calls), and the score drops below 100
for (let seed = 200; seed < 204; seed++) {
  const G = play(seed, { noise: 0.15 });
  for (const k of [0, 1]) { const v = G.book.verify(k); ok(v.ok, 'noisy books seed ' + seed, v.errs); }
  ok(D11.summarise(G).law < 100, 'noisy umpire loses marks seed ' + seed);
}

// 4. Rules engine unit checks
ok(D11.dismissalAllowed('lbw', { nb: true }) === false, 'no LBW off a no ball');
ok(D11.dismissalAllowed('runout', { nb: true }) === true, 'run out allowed off a no ball');
ok(D11.dismissalAllowed('stumped', { wide: true }) === true, 'stumped allowed off a wide');
ok(D11.dismissalAllowed('caught', { wide: true }) === false, 'not caught off a wide');
ok(D11.dismissalAllowed('bowled', { freeHit: true }) === false, 'not bowled on a free hit');
ok(D11.maxOutside(D11.defaultRules(), 3) === 2, 'powerplay: 2 outside');
ok(D11.maxOutside(D11.defaultRules(), 10) === 5, 'after powerplay: 5 outside');
ok(D11.maxOutside(D11.defaultRules(), 19, { overRatePenalty: true }) === 4, 'over-rate penalty: 4 outside');

// every ball: correct calls must be self-consistent with scoring (wide and no ball never both, a no ball gives a free hit)
{
  let n = 0;
  play(301, { each: (G, P, e) => {
    n++;
    const cc = P.cc.calls;
    ok(!((cc.nbB || cc.nbS) && cc.wide), 'never wide and no ball together', P.ball.id);
    if (e.calls.nbB || e.calls.nbS) ok(e.o.freeHitNext, 'free hit follows a no ball', P.ball.id);
    if (e.calls.wide) ok(e.o.wd >= 1 && !e.o.legal, 'wide is not a legal ball', P.ball.id);
    if (e.o.wicket && (e.calls.nbB || e.calls.nbS)) ok(['runout', 'obstruct'].includes(e.o.wicket.type), 'only run out / obstruction off a no ball', e.o.wicket);
  } });
  ok(n > 150, 'enough balls checked', n);
}

// 5. Over miscount stands (Law 17.5)
{
  const G = new D11.Game({ seed: 5, home: 'KES', away: 'RAM', overs: 20 }); G.toss(); G.start();
  for (let i = 0; i < 5 && G.role() === 'BEU'; i++) { const P = G.nextBall(); G.decide(D11.perfectCalls(P)); }
  const before = G.book.cur().overs;
  G.book.callOver('user');
  ok(G.book.cur().overs === before + 1, 'over called early still counts');
  ok(G.book.timeline.some(t => t.kind === 'miscount'), 'miscount noted');
}

// 6. Pre-match: a perfect form grades all correct
for (let seed = 1; seed <= 8; seed++) {
  const G = new D11.Game({ seed, home: 'KES', away: 'RAM' }); G.toss();
  const T = G.M.prematch, S = D11.SPEC;
  const form = { creases: { A: T.creaseFault && T.creaseEnd === 'A' ? 'fault' : 'ok', B: T.creaseFault && T.creaseEnd === 'B' ? 'fault' : 'ok' }, boundary: T.boundary.short ? 'fault' : 'ok', balls: {}, bats: [], sheets: {}, interval: G.M.rules.inningsInterval.minutes, pitchHazard: T.pitch.hazard ? 'fault' : 'ok', light: T.light.lux >= (G.M.venue.lights ? 1400 : 900) ? 'fit' : 'unfit' };
  T.balls.forEach(b => form.balls[b.id] = b.mass >= S.ball.massMin && b.mass <= S.ball.massMax && b.circ >= S.ball.circMin && b.circ <= S.ball.circMax && b.seam === 'proud' ? 'accept' : 'reject');
  form.bats = T.bats.map(b => b.gauge && b.length <= S.bat.lengthMax && b.width <= S.bat.widthMax && b.depth <= S.bat.depthMax && b.edge <= S.bat.edgeMax);
  for (const side of ['home', 'away']) form.sheets[side] = D11.teamSheet(G, side).fault ? 'fault' : 'ok';
  const res = D11.gradePrematch(G, form);
  ok(res.every(r => r.ok), 'perfect prematch seed ' + seed, res.filter(r => !r.ok).map(r => r.title));
}

// 7. Every management situation: its own correct answer is graded correct
{
  const G = new D11.Game({ seed: 9, home: 'KES', away: 'RAM' }); G.toss(); G.start();
  const samples = {
    tamper: [{ kind: 'tamper', illegal: true, variant: 'nail' }, { kind: 'tamper', illegal: false, variant: 'sweat' }],
    protected: [{ kind: 'protected', footmarks: 3 }], batterSlow: [{ seconds: 70 }], dissent: [{ severity: 'serious' }, { severity: 'mild' }],
    injury: [{ concussion: true }, { concussion: false }], rain: [{ thumbMm: 16, heavy: true }, { thumbMm: 6 }], ballDamaged: [{ outOfShape: true }, { outOfShape: false }],
    timedOut: [{ seconds: 140, appeal: true }, { seconds: 140, appeal: false }, { seconds: 90, appeal: true }], stopClock: [{ seconds: 70 }, { seconds: 50 }], overRate: [{}]
  };
  for (const [kind, list] of Object.entries(samples)) for (const inc of list) {
    let threw = null, res;
    try { const corr = D11.SITUATIONS[kind].correct(G, inc); res = D11.judgeSituation(G, kind, inc, corr); } catch (e) { threw = e.message; }
    ok(!threw && res && res.ok, 'situation ' + kind + ' ' + JSON.stringify(inc), threw || (res && res.correct));
    ok(res && res.why && res.law, 'situation has Law and explanation ' + kind);
  }
}

// 8. Iconic incidents and exam data are well formed
for (const s of D11.ICONIC) {
  ok(!!D11.HISTORIC_RULESETS[s.ruleset], 'iconic ruleset exists ' + s.id);
  for (const st of s.steps.concat(s.variations)) ok(st.answer >= 0 && st.answer < st.options.length && st.why, 'iconic step ok ' + s.id, st.q);
}
for (const q of D11.LAWS_EXAM) ok(q.a >= 0 && q.a < q.o.length && q.why && q.law, 'exam q ok', q.q);

// 9. Lost-ball box spans new to old
{
  const G = new D11.Game({ seed: 3, home: 'KES', away: 'RAM' }); G.toss(); G.start();
  const box = D11.ballBox(G, 12);
  ok(box.length === 12, 'box of 12');
  ok(Math.min(...box.map(b => b.overs)) <= 1 && Math.max(...box.map(b => b.overs)) >= 18, 'box spans wear');
}

// 10. Short matches (2 and 5 overs) do not hang and finish
for (const overs of [2, 5]) { const G = play(77, { overs }); ok(!!G.book.result, 'short match finishes ' + overs); }


// 11. National sides: names from the country's pool; real-case incidents
{
  const aus = D11.TEAMS.find(t => t.id === 'aus');
  const sq = D11.makeSquad(aus, 9);
  ok(sq.players.every(p => aus.names.first.includes(p.name.split(' ')[0])), 'Australian first names from the pool');
  let planAusSa = 0, planOther = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const M = D11.newMatch({ seed, home: seed % 2 ? 'aus' : 'ind', away: seed % 2 ? 'rsa' : 'aus', overs: 20 });
    for (const inn of [0, 1]) for (const k of D11.planInnings(M, inn).plan.values()) if (k === 'sandpaper') (seed % 2 ? planAusSa++ : planOther++);
  }
  ok(planAusSa > 10 && planOther === 0, 'sandpaper planned only for Aus v SA', planAusSa, planOther);
  const seen = {}; let wrongSide = 0;
  for (let seed = 1; seed <= 16; seed++) {
    play(seed, { home: seed % 2 ? 'rsa' : 'ind', away: 'aus', each: (G, P) => {
      for (const inc of P.ball.incidents) {
        const k = inc.variant || inc.kind; seen[k] = (seen[k] || 0) + 1;
        if (inc.variant === 'sandpaper' && !(G.M[G.book.cur().bowlSide].id === 'aus' && G.M[G.book.cur().batSide].id === 'rsa')) wrongSide++;
      }
      if (P.ball.res.zing) seen.zingRes = (seen.zingRes || 0) + 1;
    } });
  }
  ok(seen.sandpaper > 0 && wrongSide === 0, 'sandpaper only when Australia field against South Africa', JSON.stringify(seen));
  for (const k of ['zing', 'fakeField', 'suspectAction', 'mint']) ok(seen[k] > 0, 'real-case incident happens: ' + k, JSON.stringify(seen));
  ok(D11.SITUATIONS.fakeField && D11.SITUATIONS.keeperGloves && D11.SITUATIONS.suspectAction, 'new situations exist');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
