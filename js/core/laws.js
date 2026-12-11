/* Decision 11 — the rulebook.
 * LAW: the MCC Laws of Cricket (2017 Code, 2026 edition, in force from 1 October 2026) that the
 * simulator uses, by number. RULESETS: competition playing conditions, which control the match
 * where they differ from the Laws. Every rule carries its source, and any value we could not
 * confirm from a primary document is flagged `verify: true` rather than presented as settled.
 * Plain script: attaches to the global D11 object so it runs in the browser and in Node tests.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});

  const LAW = {
    '2':    'The umpires',
    '2.13': 'Signals',
    '3':    'The scorers',
    '4':    'The ball',
    '4.5':  'Ball lost or unfit for play',
    '5':    'The bat',
    '6':    'The pitch',
    '7':    'The creases',
    '8':    'The wickets',
    '11':   'Intervals',
    '12':   'Start of play; cessation of play',
    '13':   'Innings',
    '13.4': 'The toss',
    '17':   'The over',
    '17.5': 'Umpire miscounting',
    '18':   'Scoring runs',
    '18.5': 'Short runs',
    '19':   'Boundaries',
    '19.5': 'Fielder grounded beyond the boundary',
    '19.8': 'Overthrow or wilful act of fielder',
    '20':   'Dead ball',
    '21':   'No ball',
    '21.5': 'Front-foot and back-foot no balls (bowler’s feet)',
    '21.7': 'Ball bouncing more than twice or rolling along the ground',
    '22':   'Wide ball',
    '23':   'Bye and Leg bye',
    '23.3': 'Leg byes',
    '24':   'Fielder’s absence; substitutes',
    '25':   'Batter’s innings; runners',
    '27':   'The wicket-keeper',
    '27.3': 'Position of wicket-keeper',
    '28':   'The fielder',
    '28.2': 'Fielding the ball (illegal fielding)',
    '28.3': 'Protective helmets belonging to the fielding side',
    '28.4': 'Limitation of on side fielders',
    '28.5': 'Fielders not to encroach on the pitch',
    '29':   'The wicket is down',
    '30':   'Batter out of their ground',
    '31':   'Appeals',
    '31.8': 'Withdrawal of an appeal',
    '32':   'Bowled',
    '33':   'Caught',
    '34':   'Hit the ball twice',
    '35':   'Hit wicket',
    '36':   'Leg before wicket',
    '37':   'Obstructing the field',
    '38':   'Run out',
    '38.3': 'Non-striker leaving their ground early',
    '39':   'Stumped',
    '40':   'Timed out',
    '41':   'Unfair play',
    '41.3': 'Changing the condition of the ball',
    '41.4': 'Deliberate attempt to distract striker',
    '41.6': 'Bowling of dangerous and unfair short pitched deliveries',
    '41.7': 'Bowling of dangerous and unfair non-pitching deliveries',
    '41.9': 'Time wasting by the fielding side',
    '41.10':'Batter wasting time',
    '41.14':'Bowler running on the protected area after delivering the ball',
    '42':   'Players’ conduct'
  };
  D11.LAW = LAW;
  D11.lawRef = n => 'Law ' + n + (LAW[n] ? ' (' + LAW[n] + ')' : '');

  /** Physical specifications from the Laws (men's, Size 1 ball). */
  D11.SPEC = {
    ball: { massMin: 155.9, massMax: 163.0, circMin: 22.4, circMax: 22.9, law: '4' },
    bat: { lengthMax: 96.52, widthMax: 10.8, depthMax: 6.7, edgeMax: 4.0, handleMaxFrac: 0.52, law: '5' },
    pitch: { length: 20.12, width: 3.05, law: '6' },
    creases: { popping: 1.22, returnHalf: 1.32, bowlingLen: 2.64, law: '7' },
    wicket: { width: 22.86, stumpHeight: 71.12, bailProjectMax: 1.27, law: '8' },
    protectedArea: { fromPopping: 1.52, halfWidth: 0.305, law: '41.14' },
    circleRadius: 27.43,   // 30 yards from the middle stump, ICC playing conditions
    boundary: { minFromCentre: 59.43, maxFromCentre: 82.29 } // 65 to 90 yards, ICC playing conditions
  };

  /** ICC Men's T20I Playing Conditions, October 2026 edition (series starting on or after 1 Oct 2026). */
  const T20I = {
    id: 'icc-t20i-2026-10',
    name: 'ICC Men’s T20I Playing Conditions',
    edition: 'October 2026',
    effective: '2026-10-01',
    laws: 'MCC Laws of Cricket, 2017 Code, 2026 edition',
    format: 'T20',
    overs: 20,
    ballsPerOver: 6,
    maxOversPerBowler: 4,
    powerplay: { overs: 6, maxOutside: 2 },
    afterPowerplay: { maxOutside: 5 },
    maxOnSide: 5,
    maxBehindSquareOnSide: 2,
    fieldInfringement: { call: 'no-ball', by: 'striker’s end umpire', ref: 'Law 28.4; PC 28.4' },
    freeHit: { after: 'any no ball', ref: 'PC 21.19' },
    bouncersPerOver: 1, // fast short-pitched balls above shoulder height; the next one is a no ball
    overHeadHeight: 'wide', // a short ball passing above head height (PC; and Law 22 from 2026)
    wideReference: 'position of the striker’s legs at the moment of delivery, even if they then move to the off side',
    reviews: { unsuccessfulPerInnings: 2, umpiresCall: true },
    umpireReferral: ['run out', 'stumping', 'boundary', 'fair catch', 'hit wicket', 'no ball (front foot) on a wicket ball'],
    incomingBatterSeconds: 120, // ICC playing conditions (the Law says three minutes)
    stopClock: { seconds: 60, warnings: 2, penalty: 5, ref: 'PC 41.9' },
    batterReadiness: { warnings: 2, penalty: 5, ref: 'PC 41.10 (October 2026)', note: 'first warning, final warning, then 5 runs to the fielding side for each later offence' },
    protectedArea: { warnings: 1, penalty: 5, ref: 'Law 41.14' },
    inningsMinutes: 85,
    inMatchOverRate: { ref: 'PC 13.8', penalty: 'one fewer fielder outside the 30-yard circle for the remaining overs of the innings', test: 'in position to bowl the first ball of the final over by the scheduled cessation time' },
    inningsInterval: { minutes: 15, minMinutes: 10, ref: 'PC 11 (October 2026)' },
    drinks: { optional: true, seconds: 150, when: 'mid-point of each innings, bilateral series by agreement', verify: true },
    ballReplacement: {
      lost: { procedure: 'replace with a ball of comparable wear to the one lost', law: '4.5' },
      unfair: { procedure: 'replacement chosen from a selection of balls of various degrees of use; the batters choose', law: '41.3', selection: 6, verify: true }
    },
    saliva: { banned: true, penalty: 5, note: 'Use of saliva on the ball is banned. Since 2025 the umpires are not required to change the ball after saliva is used; they change it only if its condition has changed.', verify: true },
    tamperingPenalty: 5,
    helmetPenalty: 5,
    illegalFieldingPenalty: 5,
    superOver: { onTie: true, ref: 'PC Appendix F', verify: true },
    sources: [
      'ICC Playing Conditions index (icc-cricket.com), October 2026 editions',
      'MCC Laws of Cricket 2026 edition: changes summary (lords.org)',
      'ICC Men’s T20 World Cup 2026 Playing Conditions'
    ]
  };

  /** Historical rule sets used only by Iconic Incidents. Never mixed with the current one. */
  const HIST = {
    'mcc-1980-bnh': { id: 'mcc-1980-bnh', name: 'Laws of Cricket (1980 Code) with the 1980–81 Benson & Hedges World Series Cup conditions', edition: '1980', underarmLegal: true, note: 'Underarm bowling was not prohibited by the Laws or the competition conditions in February 1981. It was banned in limited-overs cricket afterwards.' },
    'mcc-2017-ipl-2019': { id: 'mcc-2017-ipl-2019', name: 'MCC Laws 2017 Code (2nd ed. 2019 changes pending) and IPL 2019 conditions', edition: '2017', nonStrikerLaw: '41.16 (2017 Code): the non-striker leaving their ground early', note: 'In 2019 the non-striker run out sat under Unfair play (Law 41.16). It moved to Run out (Law 38.3) in the 2022 edition.' },
    'mcc-2017-cwc-2019': { id: 'mcc-2017-cwc-2019', name: 'MCC Laws 2017 Code and ICC Men’s Cricket World Cup 2019 Playing Conditions', edition: '2017', overthrowLaw: '19.8', note: 'Runs for an overthrow boundary: penalties + the boundary + runs completed + the run in progress only if the batters had crossed at the instant of the throw.' },
    'icc-cwc-2023': { id: 'icc-cwc-2023', name: 'ICC Men’s Cricket World Cup 2023 Playing Conditions', edition: '2023', incomingSeconds: 120, note: 'The incoming batter must be ready to receive the ball within two minutes of the dismissal (the Law gives three minutes).' },
    'aus-1979-perth': { id: 'aus-1979-perth', name: 'Laws of Cricket (1947 Code, as amended) and the 1979–80 Australian Test playing conditions', edition: '1947', note: 'The Laws limited the size of the bat but did not yet say it had to be made of wood. That was added in 1980, after this match.' },
    'mcc-2000-oval-2006': { id: 'mcc-2000-oval-2006', name: 'MCC Laws 2000 Code (2nd ed. 2003) and ICC Test Playing Conditions 2006', edition: '2000', tamperLaw: '42.3', forfeitLaw: '21.3', note: 'Changing the condition of the ball unfairly: change the ball, award 5 penalty runs, inform the captain. A side that refuses to play forfeits the match.' },
    'mcc-2000-tb-2011': { id: 'mcc-2000-tb-2011', name: 'MCC Laws 2000 Code (4th ed. 2010) and ICC Test Playing Conditions 2011', edition: '2000', deadBallLaw: '23', withdrawLaw: '27.8', note: 'The ball is dead when it is finally settled in the hands of the keeper or bowler, or a boundary is scored; an appeal may be withdrawn with the umpires\u2019 consent.' },
    'icc-ipl-2025': { id: 'icc-ipl-2025', name: 'MCC Laws 2017 Code (3rd ed. 2022) and IPL 2025 conditions', edition: '2022', nonStrikerLaw: '38.3', note: 'The bowler may run out the non-striker until the instant they would normally have been expected to release the ball.' }
  };

  D11.RULESETS = { [T20I.id]: T20I };
  D11.HISTORIC_RULESETS = HIST;
  D11.defaultRules = () => T20I;

  /** Maximum fielders allowed outside the circle for a given over (0-based) and state. */
  D11.maxOutside = function (rules, overIndex, opts) {
    opts = opts || {};
    let n = overIndex < rules.powerplay.overs ? rules.powerplay.maxOutside : rules.afterPowerplay.maxOutside;
    if (opts.overRatePenalty && overIndex >= rules.powerplay.overs) n -= 1;
    return n;
  };

  /** Plain-words explanation for the Laws reference panel, searchable by keyword. */
  D11.LAW_NOTES = [
    { law: '17', k: 'over count six balls miscount', t: 'An over is six balls, not counting wides and no balls. If the umpire miscounts, the over stands as counted (Law 17.5).' },
    { law: '18.5', k: 'short run', t: 'A run is short if a batter fails to make good their ground at the end of it before turning for another. One run is deducted for each short run. Deliberate short running: 5 penalty runs and the fielding captain chooses who faces.' },
    { law: '19', k: 'boundary four six rope catch', t: 'A boundary 6 when the ball pitches beyond or on the rope after being hit; 4 when it reaches the rope after touching the ground. A fielder grounded beyond the boundary who touches the ball makes it a boundary.' },
    { law: '19.5', k: 'boundary catch airborne', t: '2026 edition: a fielder whose last contact with the ground was beyond the boundary may touch the ball only once while airborne, and must then be grounded inside the boundary for the rest of the delivery.' },
    { law: '19.8', k: 'overthrow wilful act', t: 'For an overthrow that reaches the boundary: penalties + the boundary allowance + runs completed + the run in progress if the batters had crossed at the instant of the throw. 2026 edition: an overthrow is a throw at the stumps; a misfield is not.' },
    { law: '20', k: 'dead ball lodged helmet settled', t: 'The ball is dead when finally settled (2026: it may be held by any fielder or be stationary on the ground), when a boundary is scored, a batter is dismissed, or it lodges in a batter’s or umpire’s clothing or equipment.' },
    { law: '21', k: 'no ball front foot back foot height', t: 'Front foot: some part must land behind the popping crease, grounded or raised. Back foot: must land within and not touching the return crease. A full toss above waist height of the upright striker is a no ball. Free hit follows any no ball in T20Is.' },
    { law: '22', k: 'wide line reach', t: 'Wide if not sufficiently within reach for the striker to hit with a normal cricket stroke, from where they stand and from a normal guard. From 2026 the reference is where the striker’s legs were at delivery. Not a wide if it touches the bat or person. Above head height after pitching: wide.' },
    { law: '23.3', k: 'leg bye attempt evade', t: 'Leg byes only if the striker tried to play the ball with the bat or tried to avoid being hit. Otherwise call and signal dead ball when the first run is completed (or the ball reaches the boundary) and return the batters.' },
    { law: '27.3', k: 'keeper encroach gloves', t: '2026 edition: the wicket-keeper must be wholly behind the stumps from the moment the ball comes into play until it is released. Gloves in front during the run-up are no longer an offence. Otherwise: no ball.' },
    { law: '28.3', k: 'helmet on field penalty', t: 'If the ball in play strikes a fielding-side helmet on the ground: ball dead, 5 penalty runs to the batting side.' },
    { law: '28.4', k: 'leg side two behind square fielding restriction', t: 'At the instant of delivery no more than two fielders, other than the wicket-keeper, may be behind the popping crease on the on side. Infringement: the striker’s end umpire calls no ball.' },
    { law: '31', k: 'appeal howzat', t: 'An umpire gives no decision without an appeal. An appeal covers all ways of being out. The bowler’s end umpire decides most appeals; the striker’s end umpire decides run out (their end), stumped and hit wicket.' },
    { law: '31.8', k: 'withdraw appeal captain', t: 'The fielding captain may withdraw an appeal, with the umpire’s consent, before the outgoing batter has left the field.' },
    { law: '33', k: 'caught catch control', t: 'Fair catch: the ball has not touched the ground and the fielder has complete control of the ball and their own movement. Not out if the delivery was a no ball.' },
    { law: '35', k: 'hit wicket balance', t: '2026 edition: the striker is still receiving the ball until they regain balance after the stroke, so falling onto the stumps then is out.' },
    { law: '36', k: 'lbw leg before', t: 'Out LBW: not pitched outside leg; first interception not the bat; impact in line (or outside off with no genuine shot); would have hit the wicket.' },
    { law: '38', k: 'run out crease grounded', t: 'Out of ground when no part of the batter or bat is grounded behind the popping crease when the wicket is fairly put down. 2026: the fielder must have complete control of the ball in the hand that breaks the wicket.' },
    { law: '38.3', k: 'mankad non striker backing up', t: 'The non-striker can be run out by the bowler until the instant the bowler would normally have been expected to release the ball.' },
    { law: '40', k: 'timed out incoming batter', t: 'The incoming batter must be ready to receive the ball (or the other batter ready) within 3 minutes of the dismissal under the Law, or 2 minutes under ICC playing conditions. Out only on appeal.' },
    { law: '41.3', k: 'tampering ball condition saliva', t: 'Players may polish the ball without artificial substances, dry it with a towel and remove mud under supervision. Anything else that changes its condition is unfair: 5 penalty runs, the ball is replaced, the captain is informed and the incident reported.' },
    { law: '41.6', k: 'bouncer short pitched dangerous', t: 'ICC T20I: one fast short-pitched ball per over above shoulder height; the next is a no ball. A short ball over head height is a wide.' },
    { law: '41.7', k: 'beamer full toss waist', t: 'A non-pitching ball above waist height of the upright striker is a no ball. If fast and dangerous, the bowler is warned and removed from the attack on a second offence.' },
    { law: '41.9', k: 'stop clock time wasting fielding', t: 'ICC: the fielding side must be ready to bowl within 60 seconds of the previous over ending. Two warnings per innings, then 5 penalty runs each time.' },
    { law: '41.10', k: 'batter time wasting ready', t: 'ICC October 2026: a batter must be ready to face within the prescribed time. First warning, final warning, then 5 runs to the fielding side for each later offence.' },
    { law: '41.14', k: 'protected area pitch damage running', t: 'A bowler running on the protected area after delivery: first and final warning, then 5 penalty runs for any repeat.' },
    { law: '42', k: 'conduct dissent report referee', t: 'Unacceptable conduct is dealt with by the umpires, captain and the match referee under the ICC Code of Conduct. Umpires report together, even if only one heard it.' }
  ];
  D11.searchLaws = function (q) {
    q = (q || '').toLowerCase().trim();
    if (!q) return D11.LAW_NOTES.slice();
    return D11.LAW_NOTES.filter(n => n.law === q || n.law.startsWith(q + '.') || n.k.includes(q) || n.t.toLowerCase().includes(q) || (LAW[n.law] || '').toLowerCase().includes(q));
  };
})(typeof window !== 'undefined' ? window : globalThis);
