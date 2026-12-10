/* Decision 11 — the game controller.
 * Ties together the simulation (truth), the rules engine (correct calls and scoring),
 * the AI partner, reviews, management incidents and the scorebook.
 * No rendering here: the same controller runs in the browser and in the Node tests.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});
  const HE = root.HE;

  function Game(setup) {
    this.setup = Object.assign({}, setup);
    this.M = D11.newMatch(setup);
    this.book = null;
    this.pending = null;     // the ball in play, awaiting decisions
    this.assess = [];        // one entry per judged decision
    this.manage = [];        // management actions and their grading
    this.reviewsLog = [];
    this.lastBall = null;
    this.lastBallRecord = {}; // ball condition at the last inspection (for tampering comparisons)
    this.ballCondition = { shine: 1, scuffs: 0, seam: 1, shape: 1, wet: 0, id: 'B1', tampered: false };
    this.phase = 'prematch';
  }
  D11.Game = Game;

  Game.prototype.toss = function () {
    const t = D11.doToss(this.M);
    this.book = new D11.Book(this.M);
    this.book.note('toss', this.M.squads[t.winner].team.name + ' won the toss and chose to ' + t.choice + '.');
    return t;
  };

  Game.prototype.start = function () {
    if (!this.book) this.toss();
    this.book.startInnings();
    this.phase = 'live';
  };

  Game.prototype.role = function () { const I = this.book.cur(); return I.bowlEnd === this.M.userEnd ? 'BEU' : 'SEU'; };

  /** Generate the next ball (truth) without deciding it. */
  Game.prototype.nextBall = function (force) {
    const I = this.book.cur();
    if (I.done) return null;
    const ctx = this.book.ctx();
    const ball = D11.genBall(this.M, ctx, force);
    if (force) ball.forced = force;
    this.ageBall(ball, ctx);
    const cc = D11.correctCalls(this.M, ball, ctx);
    const r = HE.rng(D11.hash(this.M.seed, 'partner', ctx.inn, ctx.idx));
    const role = ctx.role;
    const partner = D11.partnerCalls(this.M, ball, cc, role, r);
    this.pending = { ball, ctx, cc, partner, role, consultAsked: cc.items.filter(it => it.partnerAsk).map(it => it.key) };
    return this.pending;
  };

  /** Ball condition: wear with each delivery, faster on abrasive pitches. Tampering changes it. */
  Game.prototype.ageBall = function (ball, ctx) {
    const bc = this.ballCondition;
    const wear = 0.006 * (this.M.pitch.type === 'dry' || this.M.pitch.type === 'dusty' ? 1.6 : 1);
    bc.shine = Math.max(0.1, bc.shine - wear * 0.8);
    bc.scuffs = Math.min(1, bc.scuffs + wear);
    bc.seam = Math.max(0.3, bc.seam - wear * 0.25);
    for (const inc of ball.incidents) {
      if (inc.kind === 'tamper' && inc.illegal) { bc.tampered = true; bc.tamperVariant = inc.variant; bc.scuffs = Math.min(1, bc.scuffs + (inc.variant === 'ground' || inc.variant === 'nail' ? 0.25 : 0.05)); if (inc.variant === 'substance' || inc.variant === 'saliva') bc.gloss = (bc.gloss || 0) + 0.3; if (inc.variant === 'nail') bc.seamLifted = true; }
      if (inc.kind === 'ballDamaged' && inc.outOfShape) bc.shape = 0.8;
    }
  };

  /**
   * The user's calls for the pending ball, merged with the partner's in its jurisdiction.
   * user: { nb: kind|null (for whichever end), wide, decision, boundary, extras, deadBall, shortRuns, penalty, consultAnswer }
   */
  Game.prototype.decide = function (user, opts) {
    opts = opts || {};
    const P = this.pending; if (!P) return null;
    const { ball, ctx, cc, role, partner } = P;
    const calls = Object.assign({}, partner);
    const mine = it => it.juris === role;
    for (const it of cc.items) {
      if (!mine(it)) continue;
      switch (it.key) {
        case 'nbB': case 'nbS': calls[it.key] = user.nb || null; break;
        case 'shortRun': calls.shortRuns = user.shortRuns || 0; break;
        default: calls[it.key] = user[it.key] !== undefined ? user[it.key] : (it.key === 'boundary' ? 0 : it.key === 'decision' ? (ball.appeal ? 'notout' : null) : it.key === 'wide' || it.key === 'deadBall' ? false : null);
      }
    }
    // a decision on an appeal that does not exist is not a decision
    if (!ball.appeal) calls.decision = null;
    // the partner's call can be changed by a consultation (the partner asked the user)
    if (user.consultAnswer && P.consultAsked.length) calls.decision = user.consultAnswer;
    if (calls.boundary == null) calls.boundary = 0;
    // a wide and a no ball together: the no ball stands (Law 21.14)
    if ((calls.nbB || calls.nbS) && calls.wide) calls.wide = false;

    // grade every item in the user's jurisdiction (and partner items the user changed by consultation)
    const graded = [];
    for (const it of cc.items) {
      if (it.silent && !mine(it)) continue;
      const callKey = it.key === 'shortRun' ? 'shortRuns' : it.key;
      const made = calls[callKey];
      const ok = sameCall(it.key, made, it.correct);
      const owner = mine(it) ? 'user' : (it.key === 'decision' && user.consultAnswer && P.consultAsked.length ? 'user (consulted)' : 'partner');
      if (it.silent && ok) continue;
      if (owner === 'partner' && ok) continue;
      graded.push({ key: it.key, owner, made, correct: it.correct, ok, close: it.close, law: it.law, why: it.why, signal: it.signal,
        category: ok ? 'correct' : classify(it, made), ballId: ball.id, over: ctx.over, ballInOver: ctx.legalInOver + 1, appealType: it.appealType });
    }
    const o = D11.scoreBall(this.M, ball, ctx, calls);
    const rec = this.book.apply(ball, calls, o, { role, user });
    const entry = { ball, ctx, calls, o, graded, role, rec, signals: D11.signalSequence(calls), review: null };
    this.assess.push(entry);
    this.lastBall = entry;
    this.pending = null;
    // the partner calls "Over" at their end; the user calls it at theirs
    const I = this.book.cur();
    if (!I.done && role === 'SEU' && I.legalInOver >= this.M.rules.ballsPerOver) {
      this.book.callOver('partner');
      entry.partnerCalledOver = true;
    }
    return entry;
  };

  function sameCall(key, a, b) {
    if (key === 'nbB' || key === 'nbS') return !!a === !!b;
    if (key === 'wide' || key === 'deadBall') return !!a === !!b;
    if (key === 'shortRun') return (a || 0) === (b || 0);
    if (key === 'boundary') return (a || 0) === (b || 0);
    return (a || null) === (b || null);
  }

  /** Wrong call: missed (should have called, did not), incorrect (clear), or reasonable (close evidence). */
  function classify(it, made) {
    const shouldCall = it.correct && it.correct !== 'notout';
    const didCall = made && made !== 'notout';
    if (it.close) return 'reasonable';
    if (shouldCall && !didCall) return 'missed';
    return 'incorrect';
  }

  /**
   * After an on-field decision on LBW or caught, the side that lost the decision may review it.
   * Returns null or the review result. The decision changes only through this process.
   */
  Game.prototype.maybePlayerReview = function (entry, force) {
    const { ball, calls, ctx } = entry;
    if (!ball.appeal || !calls.decision) return null;
    if (ball.appeal.type !== 'lbw' && ball.appeal.type !== 'caught') return null;
    if (ball.appeal.bump || (ball.res.catch && ball.res.catch.boundaryCatch)) return null;
    const I = this.book.cur() && this.book.cur().k === ctx.inn ? this.book.cur() : this.book.inns[ctx.inn];
    const side = calls.decision === 'out' ? ctx.batSide : ctx.fieldSide;
    if (I.reviews[side] <= 0 && !force) return null;
    const t = D11.appealTruth(ball);
    const truthOut = t.happened && D11.dismissalAllowed(ball.appeal.type, { nb: !!(calls.nbB || calls.nbS), wide: !!calls.wide, freeHit: ctx.freeHit });
    const wrong = (calls.decision === 'out') !== truthOut;
    const capType = D11.CAPTAIN_TYPES[this.M.squads[side].captainType];
    const r = HE.rng(D11.hash(this.M.seed, 'review', ball.id));
    const p = (wrong ? 0.8 : 0.12) * capType.review;
    if (!force && r() > p) return null;
    // the third umpire's technology
    let overturn = false, uc = false, tech = '';
    if (ball.appeal.type === 'lbw' && ball.res.lbw) {
      const D = ball.D, l = ball.res.lbw;
      if (l.batFirst) { overturn = calls.decision === 'out'; tech = 'UltraEdge: spike as the ball passes the bat, before it reaches the pad. Bat first.'; }
      else {
        const v = D.verdict;
        uc = !!v.uc;
        const techOut = !!v.out && D11.dismissalAllowed('lbw', { nb: !!(calls.nbB || calls.nbS), wide: false, freeHit: ctx.freeHit });
        if (uc) overturn = false;
        else overturn = (calls.decision === 'out') !== techOut;
        tech = 'Ball tracking — pitching: ' + l.pitching.label + '; impact: ' + l.impact.label + '; wickets: ' + l.wickets.label + (uc ? ' (umpire’s call)' : '') + '.';
      }
    } else {
      overturn = wrong;
      tech = ball.res.edge && ball.res.edge.touched === false ? 'UltraEdge: flat line as the ball passes the bat. No edge.' : ball.res.edge && ball.res.edge.touched ? 'UltraEdge: clear spike as the ball passes the outside edge.' : 'Replays show the catch was clean.';
    }
    const res = { side, by: this.M.squads[side].team.short, overturn, uc, tech, original: calls.decision, final: overturn ? (calls.decision === 'out' ? 'notout' : 'out') : calls.decision };
    if (!overturn && !uc) I.reviews[side]--;
    this.book.log.push({ t: 'review', ballId: ball.id, side, overturn });
    this.book.note('review', res.by + ' reviewed: ' + (overturn ? 'decision overturned' : uc ? 'umpire’s call, decision stands (review retained)' : 'decision stands (review lost)') + '. ' + tech, { idx: entry.rec.idx });
    entry.review = res;
    if (overturn) {
      // rescore the ball with the corrected decision: undo and reapply through a rebuild
      const g = entry.graded.find(x => x.key === 'decision');
      if (g) g.category = 'overturned';
      this.correctDecision(entry, res.final);
    }
    this.reviewsLog.push(res);
    return res;
  };

  /** Change a decision through the third umpire: rebuild the book from the log with the new decision. */
  Game.prototype.correctDecision = function (entry, final) {
    const idx = entry.rec.idx, inn = entry.ctx.inn;
    const log = this.book.log;
    // find the ball entry for this innings and index
    let innNo = 0, target = -1;
    for (let i = 0; i < log.length; i++) {
      const e = log[i];
      if (e.t === 'innings') innNo = e.k;
      if (e.t === 'ball' && e.idx === idx && e.inn === inn) target = i;
    }
    if (target < 0) return;
    log[target].calls = Object.assign({}, log[target].calls, { decision: final });
    if (final === 'out') { log[target].calls.boundary = log[target].calls.boundary && entry.ball.appeal.type === 'caught' ? 0 : log[target].calls.boundary; }
    this.rebuild();
    // refresh the entry's recorded outcome
    entry.calls = log[target].calls;
    entry.o = D11.scoreBall(this.M, entry.ball, entry.ctx, entry.calls);
  };

  /** Rebuild the scorebook from the log (also used by resume). */
  Game.prototype.rebuild = function () {
    const old = this.book;
    const log = old.log.slice();
    const tl = old.timeline.filter(e => e.kind === 'review' || e.kind === 'manage');
    const b = new D11.Book(this.M);
    b.inns = [];
    this.book = b;
    replay(this, log);
    // keep review notes from before
    for (const e of tl) if (!b.timeline.includes(e)) b.timeline.push(e);
    b.timeline.sort((x, y) => x.clock - y.clock);
  };

  function replay(G, log) {
    const b = G.book;
    for (const e of log) {
      if (e.t === 'innings') { b.startInnings(); continue; }
      if (e.t === 'ball') {
        const ctx = b.ctx();
        const ball = D11.genBall(G.M, ctx, e.force || null);
        if (e.force) ball.forced = e.force;
        const o = D11.scoreBall(G.M, ball, ctx, e.calls);
        b.apply(ball, e.calls, o, e.meta);
        continue;
      }
      if (e.t === 'over') { b.callOver(e.by); continue; }
      if (e.t === 'penalty') { b.penalty(e.to, e.runs, e.reason); continue; }
      if (e.t === 'warn') { b.warn(e.kind, 'Warning'); continue; }
      if (e.t === 'retire') { b.retire(e.id, e.how); continue; }
      if (e.t === 'informOverRate') { b.cur().overRateInformed = true; b.log.push(e); continue; }
      b.log.push(e);
    }
  }
  D11.replayLog = replay;

  /** Resume from saved JSON. */
  D11.resume = function (json) {
    const S = typeof json === 'string' ? JSON.parse(json) : json;
    const G = new Game(S.setup);
    D11.doToss(G.M);
    G.book = new D11.Book(G.M);
    G.book.inns = [];
    replay(G, S.log);
    G.phase = G.book.result ? 'post' : 'live';
    if (S.extra) { G.assessSummary = S.extra.assessSummary || null; }
    return G;
  };

  Game.prototype.save = function () {
    return JSON.stringify({ v: 1, setup: this.setup, log: this.book ? this.book.log : [], extra: { assessSummary: D11.summarise(this) } });
  };

  // ------------------------------------------------------------------------------------------
  // Assessment
  // ------------------------------------------------------------------------------------------
  const WEIGHTS = { decision: 4, nbB: 2, nbS: 2, wide: 1.5, boundary: 1, extras: 1, deadBall: 1.5, shortRun: 1.5, penalty: 1.5 };
  D11.summarise = function (G) {
    const all = [];
    for (const e of G.assess) for (const g of e.graded) if (g.owner !== 'partner') all.push(g);
    const by = { correct: 0, reasonable: 0, incorrect: 0, missed: 0, overturned: 0 };
    let score = 0, max = 0;
    for (const g of all) {
      const w = WEIGHTS[g.key] || 1;
      by[g.category] = (by[g.category] || 0) + 1;
      max += w;
      score += g.category === 'correct' ? w : g.category === 'reasonable' ? w * 0.5 : g.category === 'overturned' ? w * 0.25 : 0;
    }
    let mScore = 0, mMax = 0;
    for (const m of G.manage) { mMax += m.weight || 1; mScore += (m.ok ? 1 : m.partial ? 0.5 : 0) * (m.weight || 1); }
    const law = max ? Math.round(100 * score / max) : 100;
    const mgmt = mMax ? Math.round(100 * mScore / mMax) : 100;
    return { decisions: all.length, by, law, mgmt, overall: Math.round(0.7 * law + 0.3 * mgmt), lawPts: +score.toFixed(1), lawMax: max, mgmtPts: +mScore.toFixed(1), mgmtMax: mMax, weights: WEIGHTS };
  };

  /** A perfect umpire for tests and for the "show me the correct calls" replay. */
  D11.perfectCalls = function (P) {
    const c = P.cc.calls;
    return { nb: P.role === 'BEU' ? c.nbB : c.nbS, wide: c.wide, decision: c.decision, boundary: c.boundary, extras: c.extras, deadBall: c.deadBall, shortRuns: c.shortRuns, penalty: c.penalty };
  };
})(typeof window !== 'undefined' ? window : globalThis);
