/* Decision 11 — the rules engine.
 * Kept apart from rendering. For each ball it works out:
 *   1. the correct calls (with the Law, the evidence, the signal and who has jurisdiction), and
 *   2. given the calls the umpires actually made, the outcome the scorers record.
 * The scorers follow the umpires' signals. A wrong call stands and is scored as called;
 * it is never silently corrected.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});

  const BEU = 'BEU', SEU = 'SEU';
  D11.JURIS = { BEU, SEU };

  const NB_JURIS = { frontFoot: BEU, backFoot: BEU, height: BEU, bouncer: BEU, bounces: BEU, field: SEU, keeper: SEU };
  const APPEAL_LAW = { lbw: '36', caught: '33', bowled: '32', stumped: '39', runout: '38', obstruct: '37', hitwicket: '35', nonStriker: '38' };
  const BOWLER_CREDIT = { bowled: 1, lbw: 1, caught: 1, stumped: 1, hitwicket: 1 };
  D11.BOWLER_CREDIT = BOWLER_CREDIT;

  /** Can this mode of dismissal happen off this delivery? (Laws 21.18, 22.6, PC free hit) */
  D11.dismissalAllowed = function (type, f) {
    if (type === 'runout' || type === 'obstruct' || type === 'nonStriker') return true;
    if (f.nb || f.freeHit) return false;
    if (f.wide) return type === 'stumped' || type === 'hitwicket';
    return true;
  };

  function appealJuris(ball) {
    const a = ball.appeal;
    if (!a) return BEU;
    if (a.type === 'stumped' || a.type === 'hitwicket') return SEU;
    if (a.type === 'runout') return ball.res.runout && ball.res.runout.end === 'striker' ? SEU : BEU;
    return BEU;
  }
  D11.appealJuris = appealJuris;

  /** Physical truth of the appeal: did the event the fielders appealed for actually happen? */
  function appealTruth(ball) {
    const a = ball.appeal, res = ball.res;
    if (!a) return null;
    switch (a.type) {
      case 'lbw': return { happened: !!(res.lbw && res.lbw.truthOut), close: !!(res.lbw && res.lbw.close), evidence: lbwEvidence(res.lbw) };
      case 'bowled': if (res.zing) return { happened: false, close: true, evidence: 'The ball hit the stumps and the bails lit up, but neither bail was removed from the top of the stumps. The wicket is not broken (Law 29.1), so the batter is not out. Five batters survived exactly this at the 2019 World Cup.' };
        return { happened: true, close: false, evidence: 'The ball hit the stumps and a bail was removed.' };
      case 'caught': {
        if (a.bump) return { happened: !res.bump.groundedFirst, close: true, evidence: res.bump.groundedFirst ? 'The ball touched the ground just before it reached the fielder’s hands.' : 'The fingers were under the ball: it carried.' };
        if (res.edge && res.edge.touched === false) return { happened: false, close: res.edge.gapMm < 15, evidence: 'The ball passed ' + res.edge.gapMm + ' mm from the bat: no edge. The sound was the bat hitting the pad.' };
        if (res.catch && res.catch.boundaryCatch) return { happened: res.catch.fair, close: true, evidence: res.catch.text };
        if (res.catch) return { happened: true, close: false, evidence: 'Clean catch by ' + res.catch.fielder + (res.edge && res.edge.touched ? ' off an edge.' : '.') };
        return { happened: false, close: false, evidence: 'The ball was not caught.' };
      }
      case 'stumped': return { happened: res.stumping.out, close: res.stumping.close, evidence: res.stumping.marginCm < 0 ? 'No part of the bat or foot was grounded behind the line when the bails came off (' + (-res.stumping.marginCm).toFixed(1) + ' cm short).' : 'The back foot was grounded ' + res.stumping.marginCm.toFixed(1) + ' cm behind the line.' };
      case 'runout': { const ro = res.runout; return { happened: ro.out, close: ro.close, evidence: ro.fumbled ? 'The fielder did not have complete control of the ball when the wicket was broken (Law 38, 2026 edition).' : ro.out ? 'The bat was ' + ro.cm.toFixed(1) + ' cm short of the crease when the wicket was put down.' : 'The bat was grounded ' + (-ro.cm).toFixed(1) + ' cm beyond the crease before the wicket was put down.' }; }
      case 'obstruct': return { happened: res.obstruct.deliberate, close: false, evidence: res.obstruct.text };
      case 'hitwicket': return { happened: ball.hitWicket.out, close: false, evidence: ball.hitWicket.text };
      case 'nonStriker': return { happened: ball.nonStriker.out, close: true, evidence: ball.nonStriker.beforeRelease ? (ball.nonStriker.outOfGround ? 'The non-striker was out of the ground before the instant the bowler would normally have released the ball.' : 'The non-striker’s bat was still grounded inside the crease.') : 'The bowler had passed the point of expected release before breaking the wicket.' };
    }
    return null;
  }
  D11.appealTruth = appealTruth;

  function lbwEvidence(l) {
    if (!l) return '';
    if (l.batFirst) return 'Bat first: the ball hit the bat before the pad, so it cannot be LBW.';
    const parts = [];
    parts.push('Pitched: ' + l.pitching.label + '.');
    parts.push('Impact: ' + l.impact.label + (l.shot ? '' : ' (no shot)') + '.');
    parts.push('Wickets: ' + l.wickets.label + '.');
    return parts.join(' ');
  }

  /**
   * The correct calls for a ball. ctx: { freeHit }.
   * Returns { calls, items }. Each item: { key, juris, correct, law, why, signal, close }.
   */
  D11.correctCalls = function (M, ball, ctx) {
    const res = ball.res, items = [];
    const nbFirst = ball.nbTruth[0] || null;
    const nbKind = nbFirst ? nbFirst.kind : null;
    const wide = !nbKind && !!ball.wideTruth;
    const flags = { nb: !!nbKind, wide, freeHit: !!ctx.freeHit };

    // the non-striker run-out attempt happens before any delivery
    if (ball.nonStriker) {
      const t = appealTruth(ball);
      const correct = t.happened ? 'out' : 'notout';
      items.push({ key: 'decision', juris: BEU, correct, law: '38.3', close: true, why: t.evidence + (correct === 'out' ? ' Out, run out (Law 38.3). The ball is not counted.' : ' Not out. Call and signal dead ball (Law 20.4.2.7): the ball is not counted.'), signal: correct === 'out' ? 'Out' : 'Dead ball' });
      return { calls: { decision: correct, deadBall: correct !== 'out' }, items, flags };
    }

    // no ball: separate items for the bowler's end and striker's end causes
    const nbB = ball.nbTruth.find(n => NB_JURIS[n.kind] === BEU) || null;
    const nbS = ball.nbTruth.find(n => NB_JURIS[n.kind] === SEU) || null;
    items.push({ key: 'nbB', juris: BEU, correct: nbB ? nbB.kind : null, law: nbB ? nbB.law : '21', close: ball.feet.close && (!nbB || nbB.kind === 'frontFoot'), why: nbB ? nbB.text + '. Call and signal no ball.' : 'Fair delivery from the bowler’s end: front foot ' + ball.feet.frontBehindCm.toFixed(1) + ' cm behind the line' + (ball.height.fullToss ? ', full toss at ' + ball.height.atCrease.toFixed(2) + ' m (below waist)' : '') + '.', signal: nbB ? 'No ball' : null });
    items.push({ key: 'nbS', juris: SEU, correct: nbS ? nbS.kind : null, law: nbS ? nbS.law : '28', close: false, why: nbS ? nbS.text + '. The striker’s end umpire calls and signals no ball.' : 'Field legal: ' + ball.fieldCheck.outside + ' outside the circle (max ' + ball.fieldCheck.maxOut + '), ' + ball.fieldCheck.behindOn + ' behind square on the leg side, ' + ball.fieldCheck.onSide + ' on the leg side.', signal: nbS ? 'No ball' : null });
    // wide
    items.push({ key: 'wide', juris: BEU, correct: wide, law: '22', close: !!(ball.wideTruth && ball.wideTruth.margin < 0.06) || (!ball.wideTruth && Math.abs(ball.offX - 0.89) < 0.06),
      why: wide ? 'Wide: ' + ball.wideTruth.reason + '. Arms out horizontally.' : (nbKind && ball.wideTruth ? 'It was also wide, but a no ball takes precedence (Law 21.14).' : (ball.wideTruth === null && ball.contact !== 'none' && ball.contact !== 'nearMiss' && Math.abs(ball.offX) > 0.85 ? 'Not a wide: the ball touched the striker (Law 22.4).' : 'Within the striker’s reach.')), signal: wide ? 'Wide' : null });

    // appeal
    let decision = null, outGiven = false;
    if (ball.appeal) {
      const t = appealTruth(ball);
      const allowed = D11.dismissalAllowed(ball.appeal.type, flags);
      outGiven = t.happened && allowed;
      decision = outGiven ? 'out' : 'notout';
      let why = t.evidence;
      if (t.happened && !allowed) why += ' But it was ' + (flags.freeHit ? 'a free hit' : flags.nb ? 'a no ball' : 'a wide') + ', so the batter cannot be out ' + ({ lbw: 'LBW', caught: 'caught', bowled: 'bowled', stumped: 'stumped', hitwicket: 'hit wicket' }[ball.appeal.type] || '') + ' (Law ' + (flags.wide ? '22.6' : '21.18') + (flags.freeHit ? '; free hit PC 21.19' : '') + ').';
      items.push({ key: 'decision', juris: appealJuris(ball), correct: decision, law: APPEAL_LAW[ball.appeal.type], close: t.close, why: why + (outGiven ? ' Out.' : ' Not out.'), signal: outGiven ? 'Out' : null, appealType: ball.appeal.type });
    }

    // boundary, byes, leg byes, dead ball
    let boundary = res.boundary || 0;
    if (outGiven && ball.appeal.type === 'caught') boundary = 0;
    let extras = null, dead = false, deadWhy = '';
    const runsAny = (res.runs || 0) + (res.byes || 0) + (res.legByes || 0) + boundary;
    if (!wide && !outGiven) {
      if (ball.contact === 'none' || ball.contact === 'nearMiss') { if (res.byes) extras = 'bye'; }
      if ((ball.contact === 'pad' || ball.contact === 'body') && (res.legByes || boundary)) {
        if (res.legByeAllowed === false) { dead = true; deadWhy = 'No stroke and no attempt to avoid the ball: leg byes cannot be scored. Call and signal dead ball as soon as the batters cross or the ball reaches the boundary; the runs are disallowed (Law 23.3).'; boundary = 0; }
        else extras = 'legbye';
      }
    }
    if (res.helmet) { dead = true; deadWhy = 'The ball struck a fielding helmet on the ground: the ball is dead and 5 penalty runs go to the batting side (Law 28.3).'; }
    items.push({ key: 'boundary', juris: BEU, correct: boundary, law: '19', close: !!(ball.hit && ball.hit.flight.rope && Math.abs(ball.hit.flight.rope.height - 0.05) < 0.4 && boundary), why: boundary ? (boundary === 6 ? 'The ball was caught beyond the rope or landed over it on the full: six.' : 'Grounded before the rope: four.') : runsAny ? 'The ball did not reach the boundary.' : 'No boundary.', signal: boundary ? (boundary === 6 ? 'Six' : 'Four') : null });
    items.push({ key: 'extras', juris: BEU, correct: extras, law: extras === 'legbye' ? '23.3' : '23', close: false, why: extras === 'legbye' ? 'The ball hit the pad and the batters ran: leg byes (the striker played a shot or tried to avoid the ball).' : extras === 'bye' ? 'The ball touched neither bat nor batter: byes.' : 'No byes or leg byes to signal.', signal: extras === 'legbye' ? 'Leg bye' : extras === 'bye' ? 'Bye' : null });
    items.push({ key: 'deadBall', juris: BEU, correct: dead, law: res.helmet ? '28.3' : '20', close: false, why: dead ? deadWhy : 'Nothing that needs a dead-ball call.', signal: dead ? 'Dead ball' : null });
    if (res.helmet) items.push({ key: 'penalty', juris: BEU, correct: 5, law: '28.3', close: false, why: '5 penalty runs to the batting side for the ball striking the fielding side’s helmet.', signal: 'Penalty runs (batting side)' });
    // short run: judged by the umpire at the end where it happened
    if (res.shortRun && !outGiven) {
      const j = res.shortRun.end === 'bowler' ? BEU : SEU;
      items.push({ key: 'shortRun', juris: j, correct: 1, law: '18.5', close: res.shortRun.shortCm < 12, why: 'On the first run the striker turned ' + res.shortRun.shortCm + ' cm short of the popping crease at the ' + res.shortRun.end + '’s end. One short: deduct 1 run.', signal: 'One short' });
    } else items.push({ key: 'shortRun', juris: BEU, correct: 0, law: '18.5', close: false, why: 'All runs were completed properly.', signal: null, silent: true });

    const calls = { nbB: nbB ? nbB.kind : null, nbS: nbS ? nbS.kind : null, wide, decision, boundary, extras, deadBall: dead, shortRuns: res.shortRun && !outGiven ? 1 : 0, penalty: res.helmet ? 5 : 0 };
    return { calls, items, flags };
  };

  /**
   * Outcome as the scorers record it, from the umpires' calls.
   * calls: { nbB, nbS, wide, decision, boundary, extras, deadBall, shortRuns, penalty }
   * ctx: { freeHit, strikerId, nonStrikerId }
   */
  D11.scoreBall = function (M, ball, ctx, calls) {
    const res = ball.res;
    const o = { legal: true, bat: 0, wd: 0, nb: 0, b: 0, lb: 0, pen: 0, penField: 0, wicket: null, swap: false, newBatterAt: null, freeHitNext: false, dots: false, notCounted: false, ballFaced: true };
    if (ball.nonStriker) {
      o.legal = false; o.notCounted = true; o.ballFaced = false;
      if (calls.decision === 'out') { o.wicket = { type: 'runout', batter: (ctx.nonStrikerId || ctx.nonStriker.id), end: 'bowler', credit: false }; o.newBatterAt = 'nonStriker'; }
      o.freeHitNext = !!ctx.freeHit; o.total = 0;
      return o;
    }
    const nb = !!(calls.nbB || calls.nbS);
    const wide = !nb && !!calls.wide;
    o.legal = !nb && !wide;
    o.ballFaced = !wide;
    if (nb) o.nb = 1;
    if (wide) o.wd = 1;
    const out = calls.decision === 'out' && ball.appeal;
    const type = out ? (ball.appeal.type === 'obstruct' ? 'obstruct' : ball.appeal.type) : null;
    let runs = res.runs || 0;
    if ((ball.contact === 'none' || ball.contact === 'nearMiss') && res.byes && !res.boundary) runs = res.byes;
    if ((ball.contact === 'pad' || ball.contact === 'body') && res.legByes) runs = res.legByes;
    if (calls.boundary) runs = calls.boundary === 4 ? Math.max(4, runs) : 6;
    if (calls.deadBall) runs = 0;
    if (out && type !== 'runout' && type !== 'obstruct') runs = 0;
    runs = Math.max(0, runs - (calls.shortRuns || 0));
    if (wide) o.wd += runs;
    else if (calls.extras === 'bye') o.b = runs;
    else if (calls.extras === 'legbye') o.lb = runs;
    else o.bat = runs;
    if (calls.penalty) o.pen += calls.penalty;
    // ends
    const crossed = !calls.boundary && ((res.runs || 0) + ((ball.contact === 'pad' || ball.contact === 'body') ? (res.legByes || 0) : 0) + ((ball.contact === 'none' || ball.contact === 'nearMiss') && !res.boundary ? (res.byes || 0) : 0)) % 2 === 1;
    o.swap = crossed && !calls.deadBall;
    if (out) {
      if (type === 'runout') {
        const ro = res.runout;
        o.wicket = { type, batter: ro.batter, end: ro.end, credit: false };
        // the new batter goes to the end where the wicket was broken
        o.swap = (ro.k - 1) % 2 === 1;
        o.newBatterAt = ro.end === 'striker' ? 'striker' : 'nonStriker';
      } else if (type === 'obstruct') {
        o.wicket = { type, batter: (ctx.nonStrikerId || ctx.nonStriker.id), end: 'bowler', credit: false };
        o.swap = false; o.newBatterAt = 'nonStriker';
      } else {
        o.wicket = { type, batter: (ctx.strikerId || ctx.striker.id), end: 'striker', credit: true, fielder: res.catch ? res.catch.fielder : (type === 'stumped' ? 'keeper' : null) };
        o.swap = false; o.newBatterAt = 'striker'; // caught: the new batter takes strike (Law 18.11, 2022)
      }
    }
    o.freeHitNext = nb || (ctx.freeHit && (wide || nb));
    o.total = o.bat + o.wd + o.nb + o.b + o.lb + o.pen;
    return o;
  };

  /** Combination signal sequence for the scorers (Umpires Technique Manual): no ball, byes/leg byes, boundary, penalty. */
  D11.signalSequence = function (calls) {
    const s = [];
    if (calls.decision === 'out') s.push('Out');
    if (calls.nbB || calls.nbS) s.push('No ball');
    if (calls.wide) s.push('Wide');
    if (calls.deadBall) s.push('Dead ball');
    if (calls.extras === 'bye') s.push('Bye');
    if (calls.extras === 'legbye') s.push('Leg bye');
    if (calls.boundary === 4) s.push('Four');
    if (calls.boundary === 6) s.push('Six');
    if (calls.shortRuns) s.push('One short');
    if (calls.penalty) s.push('Penalty runs');
    return s;
  };

  /** The AI partner umpire makes the calls in its jurisdiction. Not perfect: close calls go wrong sometimes. */
  D11.partnerCalls = function (M, ball, cc, userRole, rng) {
    const exp = { beginner: 0.5, professional: 1, elite: 1.4 }[M.difficulty] || 1;
    const errClose = 0.18 / exp, errClear = 0.015 / exp;
    const calls = {};
    for (const it of cc.items) {
      if (it.juris === userRole) continue;
      let v = it.correct;
      if (rng() < (it.close ? errClose : errClear)) {
        if (it.key === 'decision') v = v === 'out' ? 'notout' : 'out';
        else if (it.key === 'nbB' || it.key === 'nbS') v = v ? null : (it.key === 'nbB' ? 'frontFoot' : null);
        else if (it.key === 'wide') v = !v;
        else if (it.key === 'boundary') v = v === 6 ? 4 : v === 4 ? 6 : v;
        else if (it.key === 'shortRun') v = v ? 0 : v;
      }
      calls[it.key === 'shortRun' ? 'shortRuns' : it.key] = v;
      it.partnerCall = v;
      it.partnerAsk = it.close && it.key === 'decision' && rng() < 0.5; // the partner may consult the user
    }
    return calls;
  };
})(typeof window !== 'undefined' ? window : globalThis);
