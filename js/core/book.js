/* Decision 11 — match state and the official scorebook.
 * The scorebook is built only from the umpires' decisions, which are kept in an event log.
 * Replaying the log against the same seed rebuilds the match exactly (save, resume, replay).
 * The over ends when the bowler's end umpire calls "Over" (Law 17.5: if the umpire miscounts,
 * the over as counted stands).
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});
  const HE = root.HE;

  function Book(M) {
    this.M = M;
    this.log = [];
    this.inns = [];
    this.timeline = [];
    this.clock = 0;          // match seconds since the first ball
    this.over = null;
    this.result = null;
    this.signed = false;
    M.plan = M.plan || [D11.planInnings(M, 0), D11.planInnings(M, 1)];
  }
  D11.Book = Book;

  const sideOf = (M, team) => (M.home.id === team.id ? 'home' : 'away');

  Book.prototype.note = function (kind, text, extra) {
    const ev = Object.assign({ kind, text, clock: this.clock, inn: this.inns.length - 1, over: this.cur() ? this.cur().overs : 0, ball: this.cur() ? this.cur().legalInOver : 0 }, extra || {});
    this.timeline.push(ev);
    return ev;
  };

  Book.prototype.cur = function () { return this.inns[this.inns.length - 1] || null; };

  /** Start an innings. inn 0: the side batting first from the toss. */
  Book.prototype.startInnings = function () {
    const M = this.M, k = this.inns.length;
    this.log.push({ t: 'innings', k });
    const tossBatFirst = M.toss.choice === 'bat' ? M.toss.winner : (M.toss.winner === 'home' ? 'away' : 'home');
    const batSide = k === 0 ? tossBatFirst : (tossBatFirst === 'home' ? 'away' : 'home');
    const bowlSide = batSide === 'home' ? 'away' : 'home';
    const bsq = M.squads[batSide], fsq = M.squads[bowlSide];
    const I = {
      k, batSide, bowlSide, total: 0, wkts: 0, overs: 0, legalInOver: 0, deliveries: 0, idx: 0,
      extras: { b: 0, lb: 0, wd: 0, nb: 0, pen: 0 },
      bat: {}, bowl: {}, order: bsq.xi.slice(), next: 2, striker: bsq.xi[0], nonStriker: bsq.xi[1],
      fow: [], partnership: { runs: 0, balls: 0, a: bsq.xi[0], b: bsq.xi[1] }, partnerships: [],
      overLog: [], thisOver: [], bowlers: fsq.xi.slice(6, 11), lastBowler: null, bowler: null,
      bowlEnd: 'A', freeHit: false, bouncers: 0, ballNo: 1, ballAge: 0,
      reviews: { [batSide]: M.rules.reviews.unsuccessfulPerInnings, [bowlSide]: M.rules.reviews.unsuccessfulPerInnings },
      warnings: { protected: 0, batterSlow: 0, saliva: 0, stopClock: 0, dissent: 0 }, penalties: [],
      overRatePenalty: false, overRateInformed: false, target: k === 1 ? this.inns[0].total + 1 : null, done: false, ballsRetired: [],
      field: null, fieldTemplate: null
    };
    I.order.forEach(id => { I.bat[id] = { r: 0, b: 0, f4: 0, f6: 0, out: null, in: false }; });
    I.bat[I.striker].in = I.bat[I.nonStriker].in = true;
    I.bowlers.forEach(id => { I.bowl[id] = { balls: 0, r: 0, w: 0, wd: 0, nb: 0, overs: 0, maidens: 0, overRuns: 0 }; });
    this.inns.push(I);
    if (k === 1) { const carry = this.inns[0].penalties.reduce((a, p) => a + p.runs, 0); if (carry) { I.total += carry; I.extras.pen += carry; } }
    this.newOver();
    this.note('innings', (k === 0 ? 'First' : 'Second') + ' innings: ' + bsq.team.name + ' batting.' + (I.target ? ' Target ' + I.target + '.' : ''));
    return I;
  };

  /** Pick the bowler and the captain's field for the next over. */
  Book.prototype.newOver = function () {
    const M = this.M, I = this.cur();
    const r = HE.rng(D11.hash(M.seed, 'over', I.k, I.overs));
    const fsq = M.squads[I.bowlSide];
    const cands = I.bowlers.filter(id => id !== I.lastBowler && I.bowl[id].overs < M.rules.maxOversPerBowler);
    // pace at the ends of the innings, spin in the middle when available
    const isSpin = id => { const p = D11.player(fsq, id); return p.bowlType === 'off' || p.bowlType === 'leg'; };
    const middle = I.overs >= 6 && I.overs < M.rules.overs - 4;
    // keep enough overs for the rest (five bowlers share twenty overs): choose among those with the
    // fewest overs so far, preferring the right type for the phase
    const minO = Math.min(...cands.map(id => I.bowl[id].overs));
    const least = cands.filter(id => I.bowl[id].overs === minO);
    let pool = least.filter(id => isSpin(id) === middle);
    if (!pool.length) pool = least;
    I.bowler = pool[Math.floor(r() * pool.length)] || cands[0] || I.bowlers[0];
    I.bowlEnd = I.overs % 2 === 0 ? 'A' : 'B';
    I.legalInOver = 0; I.thisOver = []; I.bouncers = 0;
    const bw = D11.player(fsq, I.bowler);
    const spin = bw.bowlType === 'off' || bw.bowlType === 'leg';
    I.fieldTemplate = D11.FIELD.templateFor(I.overs, spin, M.rules, r);
    // final-over over-rate penalty (PC 13.8): the side were not in position on time
    I.overRatePenalty = !!(M.plan[I.k].overRateLate && I.overs === M.rules.overs - 1);
    if (I.overRatePenalty) this.note('overRate', 'The fielding side were not in position to bowl the final over by the scheduled time: one fewer fielder is allowed outside the circle (PC 13.8).');
    I.overStartTotal = I.total;
  };

  /** Context the simulation needs to generate the next ball. */
  Book.prototype.ctx = function () {
    const M = this.M, I = this.cur();
    const bsq = M.squads[I.batSide], fsq = M.squads[I.bowlSide];
    const striker = D11.player(bsq, I.striker), nonStriker = D11.player(bsq, I.nonStriker), bowler = D11.player(fsq, I.bowler);
    let keys = I.fieldTemplate.slice();
    const planned = M.plan[I.k].plan.get(I.idx);
    if (planned === 'fieldIllegal') {
      const r = HE.rng(D11.hash(M.seed, 'slip', I.k, I.idx));
      const k = ['oneTooManyOut', 'threeBehindOn', 'sixOnSide'][Math.floor(r() * 3)];
      D11.FIELD.SLIPS[k](keys) || D11.FIELD.SLIPS.oneTooManyOut(keys);
    }
    if (planned === 'keeperEncroach') keys[0] = 'keeperUp';
    if (I.overRatePenalty && I.overRateInformed) {
      // the captain brings one fielder in
      const chk = D11.FIELD.check(keys.map(k => D11.FIELD.place(k, HE.offSign(striker.hand))), HE.offSign(striker.hand), M.rules, I.overs, { overRatePenalty: true });
      if (!chk.legal) D11.FIELD.SLIPS.bringIn ? D11.FIELD.SLIPS.bringIn(keys) : bringIn(keys);
    }
    const ballsLeft = M.rules.overs * 6 - (I.overs * 6 + I.legalInOver);
    return {
      inn: I.k, idx: I.idx, over: I.overs, legalInOver: I.legalInOver, striker, nonStriker, bowler, end: I.bowlEnd,
      fieldKeys: keys, bouncersThisOver: I.bouncers, freeHit: I.freeHit, ballAge: I.ballAge, overRatePenaltyTruth: I.overRatePenalty,
      fieldCapType: fsq.captainType, fieldSide: I.bowlSide, batSide: I.batSide,
      needed: I.target ? I.target - I.total : null, ballsLeft, wickets: I.wkts,
      role: I.bowlEnd === M.userEnd ? 'BEU' : 'SEU'
    };
  };

  function bringIn(keys) {
    const swap = { deepCover: 'cover', deepPoint: 'point', longoff: 'midoff', longon: 'midon', deepMid: 'midwicket', deepSq: 'sqleg', thirdman: 'shortThird', cowCorner: 'midwicket' };
    for (let i = 0; i < keys.length; i++) if (swap[keys[i]] && !keys.includes(swap[keys[i]])) { keys[i] = swap[keys[i]]; return; }
  }

  /** Record a decided ball. o from D11.scoreBall. */
  Book.prototype.apply = function (ball, calls, o, meta) {
    const M = this.M, I = this.cur();
    this.log.push({ t: 'ball', inn: I.k, idx: I.idx, calls: Object.assign({}, calls), meta: meta || null, force: ball && ball.forced || undefined });
    const bw = I.bowl[I.bowler];
    const st = I.bat[I.striker];
    const rec = { idx: I.idx, over: I.overs, ballInOver: I.legalInOver + (o.legal ? 1 : 0), bowler: I.bowler, striker: I.striker, nonStriker: I.nonStriker, calls, o, freeHit: I.freeHit, end: I.bowlEnd, clock: this.clock };
    I.thisOver.push(rec);
    I.overLog.push(rec);
    I.total += o.total;
    I.extras.b += o.b; I.extras.lb += o.lb; I.extras.wd += o.wd; I.extras.nb += o.nb; I.extras.pen += o.pen;
    if (!o.notCounted) {
      if (o.ballFaced) st.b++;
      st.r += o.bat;
      if (o.bat === 4 && calls.boundary === 4) st.f4++;
      if (o.bat === 6) st.f6++;
      bw.r += o.bat + o.wd + o.nb;
      bw.wd += o.wd ? 1 : 0; bw.nb += o.nb;
      if (o.legal) { bw.balls++; I.legalInOver++; I.deliveries++; }
      I.partnership.runs += o.total; if (o.legal) I.partnership.balls++;
    }
    if (ball && ball.bouncer && !calls.wide) I.bouncers++;
    // once the umpire calls a field no ball, the captain fixes the field (and learns of the over-rate penalty)
    if (calls.nbS === 'field' && I.overRatePenalty) I.overRateInformed = true;
    this.clock += 38 + (o.total >= 4 ? 12 : 0) + (o.wicket ? 0 : 0);
    // ends
    if (o.wicket) {
      const w = o.wicket;
      const bat = I.bat[w.batter];
      bat.out = { type: w.type, bowler: w.credit ? I.bowler : null, fielder: w.fielder || null };
      if (w.credit) bw.w++;
      I.wkts++;
      I.fow.push({ wkt: I.wkts, score: I.total, batter: w.batter, over: I.overs + '.' + I.legalInOver });
      I.partnerships.push(Object.assign({}, I.partnership));
      const survivor = w.batter === I.striker ? I.nonStriker : I.striker;
      const nb = I.next < I.order.length ? I.order[I.next++] : null;
      if (nb) {
        I.bat[nb].in = true;
        if (o.newBatterAt === 'striker') { I.striker = nb; I.nonStriker = survivor; } else { I.striker = survivor; I.nonStriker = nb; }
        I.partnership = { runs: 0, balls: 0, a: I.striker, b: I.nonStriker };
      }
      this.note('wicket', this.name(w.batter) + ' ' + D11.howOut(bat.out, this) + '. ' + I.total + '/' + I.wkts, { idx: I.idx });
    } else if (o.swap) {
      const t = I.striker; I.striker = I.nonStriker; I.nonStriker = t;
    }
    I.freeHit = o.freeHitNext;
    I.idx++;
    if (I.wkts >= 10 || (I.target && I.total >= I.target)) this.endInnings();
    return rec;
  };

  /** The bowler's end umpire calls "Over". */
  Book.prototype.callOver = function (by) {
    const M = this.M, I = this.cur();
    if (I.done) return;
    this.log.push({ t: 'over', by: by || 'user', count: I.legalInOver });
    const bw = I.bowl[I.bowler];
    bw.overs++;
    const overRuns = I.thisOver.reduce((s, r) => s + r.o.bat + r.o.wd + r.o.nb, 0);
    if (overRuns === 0 && I.legalInOver >= 6) bw.maidens++;
    if (I.legalInOver !== M.rules.ballsPerOver) this.note('miscount', 'Over called after ' + I.legalInOver + ' legal balls. The over stands as called (Law 17.5).', { error: true });
    this.note('over', 'End of over ' + (I.overs + 1) + ': ' + I.total + '/' + I.wkts);
    I.overs++;
    I.legalInOver = 0;
    I.ballAge += 1;
    I.lastBowler = I.bowler;
    const t = I.striker; I.striker = I.nonStriker; I.nonStriker = t;
    this.clock += 50;
    if (I.overs >= M.rules.overs) { this.endInnings(); return; }
    this.newOver();
  };

  Book.prototype.endInnings = function () {
    const I = this.cur();
    if (I.done) return;
    I.done = true;
    I.partnerships.push(Object.assign({}, I.partnership));
    this.note('inningsEnd', 'Innings closed: ' + I.total + '/' + I.wkts + ' (' + I.overs + '.' + I.legalInOver + ' overs).');
    if (I.k === 1) this.finish();
  };

  Book.prototype.finish = function () {
    const M = this.M, A = this.inns[0], B = this.inns[1];
    const ta = M.squads[A.batSide].team, tb = M.squads[B.batSide].team;
    if (B.total > A.total) this.result = { winner: B.batSide, text: tb.name + ' won by ' + (10 - B.wkts) + ' wicket' + (10 - B.wkts === 1 ? '' : 's') };
    else if (A.total > B.total) this.result = { winner: A.batSide, text: ta.name + ' won by ' + (A.total - B.total) + ' run' + (A.total - B.total === 1 ? '' : 's') };
    else this.result = { winner: null, text: 'Match tied. (A Super Over would follow; Decision 11 does not simulate it yet.)' };
    this.note('result', this.result.text);
  };

  /** Penalty runs (Law 41): to the batting side ('bat') or the fielding side ('field'). */
  Book.prototype.penalty = function (to, runs, reason) {
    const I = this.cur();
    this.log.push({ t: 'penalty', to, runs, reason });
    if (to === 'bat') { I.total += runs; I.extras.pen += runs; }
    else {
      // runs to the fielding side: added to their innings (the previous innings if already over, or the next one)
      if (I.k === 1) { this.inns[0].total += runs; this.inns[0].extras.pen += runs; I.target = this.inns[0].total + 1; }
      else I.penalties.push({ to, runs, reason, pendingFor: I.bowlSide });
    }
    this.note('penalty', runs + ' penalty runs to the ' + (to === 'bat' ? 'batting' : 'fielding') + ' side: ' + reason, { penalty: runs });
    if (I.target && I.total >= I.target) this.endInnings();
  };

  Book.prototype.warn = function (kind, text) {
    const I = this.cur();
    I.warnings[kind] = (I.warnings[kind] || 0) + 1;
    this.log.push({ t: 'warn', kind });
    this.note('warning', text);
    return I.warnings[kind];
  };

  Book.prototype.retire = function (id, how) {
    const I = this.cur();
    this.log.push({ t: 'retire', id, how });
    const b = I.bat[id];
    b.out = { type: how === 'out' ? 'retiredOut' : 'retiredNotOut' };
    if (how === 'out') { I.wkts++; I.fow.push({ wkt: I.wkts, score: I.total, batter: id, over: I.overs + '.' + I.legalInOver }); }
    else I.ballsRetired.push(id);
    const nb = I.next < I.order.length ? I.order[I.next++] : null;
    if (nb) { I.bat[nb].in = true; if (I.striker === id) I.striker = nb; else I.nonStriker = nb; }
    this.note('retired', this.name(id) + (how === 'out' ? ' retired out.' : ' retired hurt (not out). Can resume later in the innings.'));
  };

  Book.prototype.name = function (id) {
    const M = this.M;
    return (D11.player(M.squads.home, id) || D11.player(M.squads.away, id) || { name: id }).name;
  };

  D11.howOut = function (out, book) {
    if (!out) return 'not out';
    const bn = out.bowler ? book.name(out.bowler) : '';
    switch (out.type) {
      case 'bowled': return 'b ' + bn;
      case 'lbw': return 'lbw b ' + bn;
      case 'caught': return 'c ' + (out.fielder || '') + ' b ' + bn;
      case 'stumped': return 'st (wk) b ' + bn;
      case 'hitwicket': return 'hit wicket b ' + bn;
      case 'runout': return 'run out';
      case 'obstruct': return 'obstructing the field';
      case 'timedOut': return 'timed out';
      case 'retiredOut': return 'retired out';
      case 'retiredNotOut': return 'retired hurt';
    }
    return out.type;
  };

  /** Summary line used across the UI. */
  Book.prototype.scoreLine = function () {
    const I = this.cur(); if (!I) return '';
    const t = this.M.squads[I.batSide].team;
    return t.short + ' ' + I.total + '/' + I.wkts + ' (' + I.overs + '.' + I.legalInOver + ')' + (I.target ? ' • need ' + Math.max(0, I.target - I.total) + ' from ' + Math.max(0, this.M.rules.overs * 6 - I.overs * 6 - I.legalInOver) : '');
  };

  /** Check that the batting card, bowling card and extras add up to the total. */
  Book.prototype.verify = function (k) {
    const I = this.inns[k];
    const batR = Object.values(I.bat).reduce((s, b) => s + b.r, 0);
    const ex = I.extras.b + I.extras.lb + I.extras.wd + I.extras.nb + I.extras.pen;
    const bowlR = Object.values(I.bowl).reduce((s, b) => s + b.r, 0);
    const bowlW = Object.values(I.bowl).reduce((s, b) => s + b.w, 0);
    const credited = Object.values(I.bat).filter(b => b.out && D11.BOWLER_CREDIT[b.out.type]).length;
    const ballR = I.overLog.reduce((s, r) => s + r.o.total, 0) + I.extras.pen - I.overLog.reduce((s, r) => s + r.o.pen, 0);
    const errs = [];
    if (batR + ex !== I.total) errs.push('Batting runs + extras (' + (batR + ex) + ') ≠ total (' + I.total + ')');
    if (bowlR !== batR + I.extras.wd + I.extras.nb) errs.push('Bowlers’ runs (' + bowlR + ') ≠ batting runs + wides + no balls (' + (batR + I.extras.wd + I.extras.nb) + ')');
    if (bowlW !== credited) errs.push('Bowlers’ wickets (' + bowlW + ') ≠ dismissals credited to bowlers (' + credited + ')');
    if (ballR !== I.total) errs.push('Ball-by-ball sum (' + ballR + ') ≠ total (' + I.total + ')');
    return { ok: !errs.length, errs, batR, ex, bowlR };
  };

  // ------------------------------------------------------------------------------------------
  // Save and resume: the match is its setup plus the log; everything else is rebuilt.
  // ------------------------------------------------------------------------------------------
  D11.saveState = function (S) {
    return JSON.stringify({ v: 1, setup: S.setup, log: S.book.log, userLog: S.userLog || [], extra: S.extra || {} });
  };
})(typeof window !== 'undefined' ? window : globalThis);
