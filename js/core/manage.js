/* Decision 11 — match management: pre-match inspections and incidents between balls.
 * Each situation has options, a correct answer with its Law or playing condition, and effects on
 * the match (penalty runs, warnings, ball changes). Graded into the "match management" score.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});
  const HE = root.HE;

  const O = {
    none: 'No action',
    inspect: 'Call for the ball and inspect it',
    warn: 'Warn the captain (and the player)',
    finalWarn: 'Final warning',
    penaltyBat: '5 penalty runs to the batting side',
    penaltyField: '5 penalty runs to the fielding side',
    change: 'Change the ball (batters choose the replacement)',
    replaceSimilar: 'Replace with a ball of similar wear',
    report: 'Report to the match referee',
    speak: 'Speak to the player and captain',
    physio: 'Allow the physio on for treatment',
    retireHurt: 'Batter retires hurt (not out)',
    concussion: 'Concussion: player off for assessment; replacement request to the referee',
    continue: 'Continue play',
    suspend: 'Suspend play: players off, covers on',
    informCaptain: 'Tell the captain: one fewer fielder outside the circle',
    timedOut: 'Out, timed out',
    notOut: 'Not out',
    deadBall: 'Dead ball: the delivery does not count; the batters choose who faces',
    noBallThrow: 'Call and signal no ball for throwing',
    reportAction: 'Report a suspected illegal action to the match referee after the match'
  };
  D11.MANAGE_OPTIONS = O;

  const setEq = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const overlap = (a, b) => a.some(x => b.includes(x));

  /** Every situation: { title, text, options[], multi, correct(G, inc) -> [ids], why, law, effects(G, chosen, inc) } */
  const S = {};
  D11.SITUATIONS = S;

  S.tamper = {
    title: 'Ball condition',
    options: ['none', 'inspect'],
    stage2: ['none', 'warn', 'penaltyBat', 'change', 'report'],
    multi: true,
    correct: (G, inc) => {
      if (!inc.illegal) return ['none'];
      if (inc.variant === 'saliva') return G.book.cur().warnings.saliva >= 1 ? ['penaltyBat', 'report'] : ['warn'];
      return ['penaltyBat', 'change', 'report'];
    },
    law: inc => inc.variant === 'saliva' ? 'Law 41.3; saliva PC 41.3' : 'Law 41.3 (changing the condition of the ball)',
    why: (G, inc) => inc.illegal
      ? (inc.variant === 'saliva'
        ? 'Saliva may not be used on the ball. First instance in an innings: a warning to the captain. After that, 5 penalty runs to the batting side and a report. Since 2025 the ball is changed only if its condition has changed.'
        : (inc.variant === 'sandpaper' ? 'This is the Cape Town 2018 case. On the day the umpires spoke to the fielder but did not change the ball or award penalty runs, and were criticised for it. ' : inc.variant === 'mint' ? 'Like Hobart 2016: a sweet in the mouth makes the saliva an artificial substance. ' : '') + 'Unfair change to the condition of the ball (' + inc.ballChange + '). The umpires change the ball (the batters choose from a selection of used balls), award 5 penalty runs to the batting side, tell both captains and report the incident.')
      : 'Polishing the ball on clothing and drying it on a towel is allowed (Law 41.3.2). The ball showed ' + inc.ballChange + '. No action is needed: accusing the side would be wrong.',
    effects: (G, chosen, inc) => {
      const b = G.book;
      if (chosen.includes('warn') && inc.variant === 'saliva') b.warn('saliva', 'Saliva warning to the fielding captain.');
      if (chosen.includes('penaltyBat')) b.penalty('bat', 5, inc.variant === 'saliva' ? 'saliva on the ball' : 'changing the condition of the ball');
      if (chosen.includes('change')) { G.ballCondition = Object.assign({}, G.ballCondition, { tampered: false, gloss: 0, seamLifted: false, id: 'R' + (b.timeline.length) }); b.note('ball', 'Ball changed (unfair-play replacement).'); }
      if (chosen.includes('report')) b.note('report', 'Report to the match referee: ball tampering.');
    }
  };

  S.fakeField = {
    title: 'Fake fielding?',
    options: ['none', 'deadBall', 'penaltyBat', 'report'],
    multi: true,
    correct: (G, inc) => inc.deliberate ? ['deadBall', 'penaltyBat'] : ['none'],
    law: () => 'Law 41.5 (deliberate attempt to distract, deceive or obstruct a batter)',
    why: (G, inc) => inc.deliberate
      ? 'A fielder wilfully pretended to field and throw the ball to deceive the batters. Either umpire calls dead ball, the delivery does not count, 5 penalty runs go to the batting side and the batters choose who faces the next ball. In 2017 Marnus Labuschagne was the first player penalised under this law; in 2022 the umpires missed Virat Kohli’s fake throw against Bangladesh in Adelaide.'
      : 'A genuine attempt to field the ball, then a reflex movement with no attempt to deceive. The law only applies to wilful deception, so play on.',
    effects: (G, chosen) => {
      if (chosen.includes('deadBall')) G.book.note('deadBall', 'Dead ball called for fake fielding: the delivery does not count.');
      if (chosen.includes('penaltyBat')) G.book.penalty('bat', 5, 'fake fielding (Law 41.5)');
      if (chosen.includes('report')) G.book.note('report', 'Report to the match referee: fake fielding.');
    }
  };

  S.keeperGloves = {
    title: 'Fielder wearing gloves',
    options: ['none', 'warn', 'penaltyBat', 'report'],
    multi: true,
    correct: () => ['penaltyBat'],
    law: () => 'Law 28.1 and 28.2 (fielder wearing gloves)',
    why: () => 'Only the wicket-keeper may wear gloves. A fielder who fields the ball while wearing them has fielded it illegally: the ball is dead and 5 penalty runs go to the batting side, plus any runs completed. In Multan in 2022 Babar Azam picked up the ball while wearing Mohammad Rizwan’s keeping gloves and the umpires awarded the West Indies 5 penalty runs.',
    effects: (G, chosen) => {
      if (chosen.includes('penaltyBat')) G.book.penalty('bat', 5, 'fielder wearing gloves (Law 28.2)');
      if (chosen.includes('report')) G.book.note('report', 'Report to the match referee: fielder with gloves.');
    }
  };

  S.suspectAction = {
    title: 'Bowling action',
    options: ['none', 'noBallThrow', 'reportAction'],
    multi: false,
    correct: (G, inc) => inc.bent ? ['reportAction'] : ['none'],
    law: () => 'Law 21.2; ICC Illegal Bowling Action Regulations',
    why: (G, inc) => inc.bent
      ? 'In international cricket the umpires do not no-ball a suspect action on the field. They report it to the match referee after the match and the bowler is tested in a laboratory (15 degrees of elbow extension allowed). Darrell Hair’s no-balling of Muttiah Muralitharan at the MCG in 1995 is why the process changed.'
      : 'The arm looked straight from where you stand and there is no real evidence. Complaints from the batters are not a reason to report a bowler.',
    effects: (G, chosen) => {
      if (chosen.includes('reportAction')) G.book.note('report', 'Report to the match referee: suspected illegal bowling action.');
      if (chosen.includes('noBallThrow')) G.book.note('noBall', 'No ball called for throwing (not the ICC procedure).');
    }
  };

  S.protected = {
    title: 'Protected area',
    options: ['none', 'warn', 'penaltyBat', 'report'],
    multi: true,
    correct: G => G.book.cur().warnings.protected >= 1 ? ['penaltyBat', 'report'] : ['warn'],
    law: () => 'Law 41.14',
    why: G => G.book.cur().warnings.protected >= 1 ? 'The bowler has already had the first and final warning. Each further offence: 5 penalty runs to the batting side and a report.' : 'First offence in the innings: a first and final warning to the bowler, and inform the captain and the batters (Law 41.14.2).',
    effects: (G, chosen) => {
      if (chosen.includes('warn')) G.book.warn('protected', 'First and final warning: bowler running on the protected area.');
      if (chosen.includes('penaltyBat')) G.book.penalty('bat', 5, 'bowler running on the protected area');
    }
  };

  S.batterSlow = {
    title: 'Batter not ready',
    options: ['none', 'warn', 'finalWarn', 'penaltyField'],
    multi: false,
    correct: G => { const n = G.book.cur().warnings.batterSlow; return n === 0 ? ['warn'] : n === 1 ? ['finalWarn'] : ['penaltyField']; },
    law: () => 'Law 41.10; ICC PC 41.10 (October 2026)',
    why: G => { const n = G.book.cur().warnings.batterSlow; return 'Batter time-wasting: a first warning, then a final warning, then 5 penalty runs to the fielding side for each later offence in the innings. This is offence number ' + (n + 1) + '.'; },
    effects: (G, chosen) => {
      if (chosen.includes('warn') || chosen.includes('finalWarn')) G.book.warn('batterSlow', chosen.includes('finalWarn') ? 'Final warning: batter time-wasting.' : 'First warning: batter time-wasting.');
      if (chosen.includes('penaltyField')) G.book.penalty('field', 5, 'batter time-wasting');
    }
  };

  S.dissent = {
    title: 'Player conduct',
    options: ['none', 'speak', 'report'],
    multi: true,
    correct: (G, inc) => inc.severity === 'serious' ? ['report'] : ['speak', 'report'],
    law: () => 'Law 42; ICC Code of Conduct',
    why: (G, inc) => inc.severity === 'serious' ? 'Serious dissent (prolonged, aggressive, pointing at you). Report it to the match referee after play: both umpires sign the report.' : 'Showing dissent at a decision: speak to the player and the captain at the time, and lay a Level 1 report afterwards.',
    effects: (G, chosen) => { if (chosen.includes('report')) G.book.note('report', 'Report to the match referee: dissent.'); }
  };

  S.injury = {
    title: 'Injury',
    options: ['continue', 'physio', 'retireHurt', 'concussion'],
    multi: false,
    correct: (G, inc) => inc.concussion ? ['concussion'] : ['physio'],
    law: inc => inc && inc.concussion ? 'ICC Concussion Management PC 1.2.7' : 'Law 25.4 (retiring); PC on medical treatment',
    why: (G, inc) => inc.concussion ? 'Blow to the helmet with signs of concussion (unsteady, slow to respond). The player must be assessed by the team doctor off the field; a like-for-like concussion replacement is requested from the match referee.' : 'Allow the physio on and wait; the batter recovers and continues. Retiring hurt is the batter’s choice, not the umpire’s.',
    effects: (G, chosen, inc) => {
      const I = G.book.cur();
      if (chosen.includes('concussion')) { G.book.note('concussion', 'Concussion replacement requested and approved by the referee (like-for-like).'); }
      else if (chosen.includes('retireHurt')) G.book.retire(I.striker, 'hurt');
    }
  };

  S.rain = {
    title: 'Rain',
    options: ['continue', 'suspend'],
    multi: false,
    correct: (G, inc) => inc.heavy ? ['suspend'] : ['continue'],
    law: () => 'Law 2.7; Umpires Technique Manual (ground, weather and light)',
    why: (G, inc) => inc.heavy ? 'Your thumb sank about ' + inc.thumbMm + ' mm into the ground at the bowler’s run-up: more than half an inch, so it is unfit and dangerous. Take the players off; the state of the game is irrelevant.' : 'Light drizzle: thumb test sinks only ' + inc.thumbMm + ' mm and footholds are firm. Play can continue; keep watching.',
    effects: (G, chosen, inc) => { if (chosen.includes('suspend')) { G.book.note('interruption', 'Play suspended for rain. Covers on.'); G.book.clock += inc.heavy ? 25 * 60 : 300; G.book.note('interruption', 'Inspection: ground fit. Play resumes (no overs lost in this simulation).'); } }
  };

  S.ballDamaged = {
    title: 'Ball out of shape?',
    options: ['none', 'replaceSimilar', 'change'],
    multi: false,
    correct: (G, inc) => inc.outOfShape ? ['replaceSimilar'] : ['none'],
    law: () => 'Law 4.5 (ball lost or unfit for play)',
    why: (G, inc) => inc.outOfShape ? 'The ball no longer passes through the gauge ring cleanly: it is out of shape. Replace it with a ball of similar wear (not a newer one), and tell the batters and the captain.' : 'The ball still passes the gauge both ways. It is fit: no change.',
    effects: (G, chosen) => { if (chosen.includes('replaceSimilar') || chosen.includes('change')) { G.ballCondition.shape = 1; G.book.note('ball', 'Ball replaced with one of similar wear (Law 4.5).'); } }
  };

  S.timedOut = {
    title: 'Incoming batter',
    options: ['notOut', 'timedOut'],
    multi: false,
    correct: (G, inc) => (inc.seconds > G.M.rules.incomingBatterSeconds && inc.appeal) ? ['timedOut'] : ['notOut'],
    law: () => 'Law 40; ICC PC 40.1.1 (2 minutes)',
    why: (G, inc) => inc.seconds > G.M.rules.incomingBatterSeconds
      ? (inc.appeal ? 'The incoming batter was not ready to receive (or the other batter to receive) within ' + G.M.rules.incomingBatterSeconds + ' seconds of the dismissal (' + inc.seconds + ' s), and the fielding side appealed. Out, timed out. The bowler gets no credit.' : 'Over the time limit (' + inc.seconds + ' s), but without an appeal there is no decision (Law 31.1).')
      : 'Ready in ' + inc.seconds + ' seconds, inside the ' + G.M.rules.incomingBatterSeconds + '-second limit.',
    effects: (G, chosen, inc) => {
      if (!chosen.includes('timedOut')) return;
      const I = G.book.cur();
      const id = I.striker;
      I.bat[id].out = { type: 'timedOut' }; I.wkts++;
      I.fow.push({ wkt: I.wkts, score: I.total, batter: id, over: I.overs + '.' + I.legalInOver });
      const nb = I.next < I.order.length ? I.order[I.next++] : null;
      G.book.log.push({ t: 'timedOut', id });
      if (nb) { I.bat[nb].in = true; I.striker = nb; }
      G.book.note('wicket', G.book.name(id) + ' timed out.');
      if (I.wkts >= 10) G.book.endInnings();
    }
  };

  S.stopClock = {
    title: 'Stop clock (between overs)',
    options: ['none', 'warn', 'penaltyBat'],
    multi: false,
    correct: (G, inc) => inc.seconds <= G.M.rules.stopClock.seconds ? ['none'] : (G.book.cur().warnings.stopClock >= G.M.rules.stopClock.warnings ? ['penaltyBat'] : ['warn']),
    law: () => 'ICC PC 41.9 (stop clock)',
    why: (G, inc) => inc.seconds <= G.M.rules.stopClock.seconds ? 'Ready in ' + inc.seconds + ' s: inside 60 seconds.' : 'The fielding side took ' + inc.seconds + ' s to be ready for the first ball of the over (limit 60 s). Two warnings in an innings, then 5 penalty runs to the batting side for each later offence. Warnings so far: ' + G.book.cur().warnings.stopClock + '.',
    effects: (G, chosen) => {
      if (chosen.includes('warn')) G.book.warn('stopClock', 'Stop clock warning to the fielding captain.');
      if (chosen.includes('penaltyBat')) G.book.penalty('bat', 5, 'stop clock: third offence in the innings');
    }
  };

  S.overRate = {
    title: 'Over rate',
    options: ['none', 'informCaptain'],
    multi: false,
    correct: () => ['informCaptain'],
    law: () => 'ICC PC 13.8 (in-match over-rate penalty)',
    why: () => 'The fielding side were not in position to bowl the first ball of the final over by the scheduled time. For the rest of the innings only four fielders may be outside the circle. Tell the captain before the over starts.',
    effects: (G, chosen) => { if (chosen.includes('informCaptain')) { G.book.cur().overRateInformed = true; G.book.log.push({ t: 'informOverRate' }); } }
  };

  S.sightscreen = {
    title: 'Sight-screen',
    options: ['none', 'continue', 'suspend'],
    multi: false,
    correct: () => ['suspend'],
    law: () => 'Law 20.4.2.6 (dead ball: striker distracted); Umpires Technique Manual',
    why: () => 'Movement behind the bowler’s arm: hold play (call dead ball if the bowler has started) and have the steward stop the movement before the next delivery.',
    effects: () => {}
  };

  /** Judge a choice for a situation; record it in the management log and apply its effects. */
  D11.judgeSituation = function (G, kind, inc, chosen) {
    const s = S[kind];
    const correct = s.correct(G, inc);
    const ok = setEq(chosen, correct);
    const partial = !ok && overlap(chosen, correct) && !chosen.includes('none');
    const res = { kind, title: s.title, chosen, correct, ok, partial, why: s.why(G, inc), law: s.law(inc), weight: kind === 'tamper' || kind === 'timedOut' || kind === 'injury' ? 2 : 1, clock: G.book.clock };
    s.effects(G, chosen, inc);
    G.manage.push(res);
    G.book.note('manage', s.title + ': ' + chosen.map(c => O[c]).join('; ') + (ok ? '' : ' (not the correct action)'), { manage: true });
    return res;
  };

  // ---------------------------------------------------------------------------------------------
  // Pre-match: inspections, team sheets, timings
  // ---------------------------------------------------------------------------------------------
  D11.teamSheet = function (G, side) {
    const sq = G.M.squads[side];
    const pm = G.M.prematch.sheetFault;
    let names = sq.xi.map(id => D11.player(sq, id));
    let captain = sq.captain, keeper = sq.keeper;
    const fault = pm && pm.side === side ? pm.kind : null;
    if (fault === 'twelve') names = names.concat([D11.player(sq, sq.reserves[0])]);
    if (fault === 'nokeeper') keeper = null;
    if (fault === 'nocaptain') captain = null;
    return { team: sq.team, players: names.map(p => ({ id: p.id, name: p.name, role: p.role, c: p.id === captain, wk: p.id === keeper })), fault };
  };

  /** Grade the pre-match form. form: { creases: {A:'ok'|'fault', B:...}, boundary: 'ok'|'fault', balls: {id: 'accept'|'reject'}, bats: [true/false legal], sheets: {home:'ok'|'fault', away:...}, interval, drinks, light: 'fit'|'unfit', pitchHazard: 'ok'|'fault' } */
  D11.gradePrematch = function (G, form) {
    const T = G.M.prematch, S = D11.SPEC, out = [];
    const add = (title, ok, why, law, weight) => { const r = { kind: 'prematch', title, ok, partial: false, why, law, weight: weight || 1, clock: 0 }; out.push(r); G.manage.push(r); };
    for (const end of ['A', 'B']) {
      const bad = !!(T.creaseFault && T.creaseEnd === end);
      const said = form.creases && form.creases[end] === 'fault';
      add('Creases and stumps, end ' + end, bad === said, bad ? 'End ' + end + ' was wrongly marked: ' + ({ popping: 'popping crease ' + T.crease[end].popping + ' m from the stumps (should be 1.22 m)', return: 'return crease ' + T.crease[end].returnHalf + ' m from the middle stump line (should be 1.32 m)', stumps: 'stumps ' + T.crease[end].stumpHeight + ' cm tall (should be 71.12 cm)' }[T.creaseFault]) + '. Have the groundstaff re-mark it before play.' : 'End ' + end + ' was correctly marked.', 'Law 7 and 8', 1);
    }
    const bShort = !!T.boundary.short;
    add('Boundary', bShort === (form.boundary === 'fault'), bShort ? 'The rope on the ' + T.boundary.short + ' was ' + T.boundary.shortDist + ' m from the pitch: under the 59.43 m (65 yd) minimum. Have it moved back.' : 'Boundary within limits (minimum 59.43 m, maximum 82.29 m).', 'Law 19.1; ICC PC 19.1', 1);
    const ballLegal = b => b.mass >= S.ball.massMin && b.mass <= S.ball.massMax && b.circ >= S.ball.circMin && b.circ <= S.ball.circMax && b.seam === 'proud';
    const badBalls = T.balls.filter(b => !ballLegal(b)).map(b => b.id + ' (' + b.mass + ' g, ' + b.circ + ' cm' + (b.seam !== 'proud' ? ', ' + b.seam : '') + ')');
    const spec = 'A new ball must weigh ' + S.ball.massMin + '–' + S.ball.massMax + ' g, measure ' + S.ball.circMin + '–' + S.ball.circMax + ' cm round and have an intact seam.';
    if (form.matchBalls) {
      // chosen from the box: one ball for each innings
      const picks = form.matchBalls.map(id => T.balls.find(b => b.id === id)).filter(Boolean);
      const bad = picks.filter(b => !ballLegal(b));
      const ok = picks.length === 2 && picks[0] !== picks[1] && !bad.length;
      add('Match balls chosen from the box', ok, (picks.length < 2 ? 'You needed to choose a ball for each innings. ' : '') + (bad.length ? 'You chose ' + bad.map(b => b.id + ' (' + b.mass + ' g, ' + b.circ + ' cm' + (b.seam !== 'proud' ? ', ' + b.seam : '') + ')').join(' and ') + ', which is out of specification. ' : '') + 'Out of specification in the box: ' + (badBalls.join('; ') || 'none') + '. ' + spec, 'Law 4', 1);
    } else {
      let ballsOk = true;
      for (const b of T.balls) {
        const said = form.balls && form.balls[b.id] === 'accept';
        if (ballLegal(b) !== said) ballsOk = false;
      }
      add('Match balls', ballsOk, 'Reject: ' + (badBalls.join('; ') || 'none') + '. ' + spec, 'Law 4', 1);
    }
    let batsOk = true; const badBats = [];
    T.bats.forEach((b, i) => {
      const legal = b.length <= S.bat.lengthMax && b.width <= S.bat.widthMax && b.depth <= S.bat.depthMax && b.edge <= S.bat.edgeMax && b.gauge;
      if ((form.bats && form.bats[i]) !== legal) batsOk = false;
      if (!legal) badBats.push(b.owner + '’s bat');
    });
    add('Bats (gauge check)', batsOk, (badBats.length ? badBats.join(', ') + ' does not pass the bat gauge (width ≤ 10.8 cm, depth ≤ 6.7 cm, edge ≤ 4.0 cm). It cannot be used.' : 'All bats passed the gauge.'), 'Law 5; Appendix B', 1);
    for (const side of ['home', 'away']) {
      const ts = D11.teamSheet(G, side);
      add('Team sheet: ' + ts.team.name, !!ts.fault === (form.sheets && form.sheets[side] === 'fault'), ts.fault ? { twelve: 'Twelve players were nominated. Return it: a side nominates eleven (Law 1.2).', nokeeper: 'No wicket-keeper marked. Ask the captain to nominate one.', nocaptain: 'No captain marked. A captain must be nominated before the toss (Law 1.2).' }[ts.fault] : 'Eleven players, captain and wicket-keeper nominated.', 'Law 1.2', 1);
    }
    add('Innings interval', +form.interval === G.M.rules.inningsInterval.minutes, 'The interval between innings is ' + G.M.rules.inningsInterval.minutes + ' minutes under these playing conditions.', G.M.rules.inningsInterval.ref, 1);
    const hz = !!T.pitch.hazard;
    add('Ground hazards', hz === (form.pitchHazard === 'fault'), hz ? 'Found: ' + T.pitch.hazard + '. Have it fixed before play.' : 'No hazards on the outfield.', 'Law 2.7', 1);
    const lightFit = T.light.lux >= (G.M.venue.lights ? 1400 : 900);
    add('Light', lightFit === (form.light === 'fit'), 'Light meter reading ' + T.light.lux + ' lux (benchmark for these conditions ' + (G.M.venue.lights ? 1400 : 900) + ' lux).', 'Law 2.7', 1);
    return out;
  };

  /** The 12-ball box for a lost-ball replacement: wear from new to very old. */
  D11.ballBox = function (G, n) {
    n = n || 12;
    const r = HE.rng(D11.hash(G.M.seed, 'box', G.book.clock));
    const box = [];
    for (let i = 0; i < n; i++) box.push({ id: 'Box ' + (i + 1), overs: Math.round(i * (20 / (n - 1)) + (r() - 0.5) * 1.5), shine: 0, scuffs: 0 });
    for (const b of box) { b.overs = Math.max(0, b.overs); b.shine = Math.max(0.1, 1 - b.overs * 0.04); b.scuffs = Math.min(1, b.overs * 0.045); }
    for (let i = box.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [box[i], box[j]] = [box[j], box[i]]; }
    return box;
  };
})(typeof window !== 'undefined' ? window : globalThis);
