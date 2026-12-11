/* Decision 11 — Iconic Incidents and the Umpire Academy question bank.
 * Iconic Incidents are judged under the rules in force at the time (never mixed with the current
 * ones), then replayed as variations under today's Laws. Two scores: Law accuracy and match management.
 * Facts are summarised in our own words from contemporary reports; see README for sources.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});

  D11.ICONIC = [
    {
      id: 'underarm-1981', title: 'The underarm ball', when: '1 February 1981 • MCG, Melbourne', match: 'Australia v New Zealand, Benson & Hedges World Series Cup, third final',
      ruleset: 'mcc-1980-bnh',
      who: 'Greg Chappell (Australia captain), Trevor Chappell (bowler), Brian McKechnie (New Zealand batter). Umpires: Don Weser and Peter Cronin.',
      setup: 'New Zealand need six to tie off the last ball. Australia captain Greg Chappell tells his brother Trevor to bowl underarm. Trevor tells you he will change his mode of delivery. Brian McKechnie is on strike.',
      steps: [
        { q: 'The bowler says he will bowl the last ball underarm. What do you do?', type: 'mgmt',
          options: ['Refuse: underarm bowling is illegal', 'Inform the striker of the change of mode, then allow it', 'Allow it without telling anyone', 'Consult the match referee first'],
          answer: 1, why: 'Under the 1980 Laws a bowler had to notify the umpire of a change in the mode of delivery, and the umpire informed the striker. Underarm bowling itself was not banned in these competition conditions.' },
        { q: 'The ball rolls along the ground and the batter blocks it. Was it a legal delivery under the rules of the day?', type: 'law',
          options: ['Legal: no ball cannot be called', 'No ball: it did not bounce before the popping crease', 'Dead ball', 'Wide'],
          answer: 0, why: 'Nothing in the 1980 Laws or the 1980–81 World Series conditions prohibited a ball that rolled along the ground. It was legal, though widely condemned. Underarm bowling was banned in limited-overs cricket soon afterwards.' }
      ],
      variations: [
        { q: 'Today, in a T20I, a bowler bowls underarm without special agreement. Your call?', options: ['Legal', 'No ball, and the next ball is a free hit', 'Dead ball, rebowl it', 'Wide'], answer: 1, why: 'Underarm bowling is not permitted except by special agreement (Law 21.1.2), and a ball that bounces more than twice or rolls along the ground before the popping crease is a no ball (Law 21.7). In T20Is any no ball brings a free hit.' }
      ]
    },
    {
      id: 'overthrow-2019', title: 'The deflected overthrow', when: '14 July 2019 • Lord’s, London', match: 'England v New Zealand, ICC Men’s Cricket World Cup final',
      ruleset: 'mcc-2017-cwc-2019',
      who: 'Ben Stokes (striker), Adil Rashid (non-striker), Martin Guptill (fielder). Umpires: Kumar Dharmasena and Marais Erasmus.',
      setup: 'England need 9 from 3 balls. Ben Stokes hits to deep midwicket and the batters run two. Martin Guptill’s throw comes in as Stokes dives for the second run, hits his bat and runs away to the boundary. At the instant of the throw, the batters had not yet crossed on the second run.',
      steps: [
        { q: 'How many runs should be awarded? (2017 Code, Law 19.8)', type: 'law',
          options: ['6: two runs plus the boundary 4', '5: the run completed, plus the 4 overthrows', '4: just the boundary', '2: the deflection was accidental, so dead ball'],
          answer: 1, why: 'Law 19.8: boundary allowance + runs completed + the run in progress only if the batters had already crossed at the instant of the throw. They had completed one run and had not crossed on the second, so the correct award was 5. The on-field umpires awarded 6.' },
        { q: 'Who should face the next ball?', type: 'law',
          options: ['The striker who hit it (Stokes)', 'The non-striker (Rashid)', 'The fielding captain chooses', 'Either; it makes no difference'],
          answer: 1, why: 'With only one run completed plus the boundary, the batters were at their original ends for that run count: the non-striker should have faced the next ball.' },
        { q: 'The deflection off the bat was accidental. Should you have called dead ball?', type: 'law',
          options: ['Yes: an accidental deflection off a batter makes it dead', 'No: the ball remains in play unless deliberately obstructed', 'Only if it hits the batter’s body', 'Only if the fielding side complains'],
          answer: 1, why: 'An accidental deflection off a running batter does not make the ball dead. Only wilful obstruction (Law 37) would.' }
      ],
      variations: [
        { q: 'Same incident under the 2026 Laws, which define an overthrow. Does the award change?', options: ['Yes: it becomes a misfield, so 6', 'No: it was a throw at the stumps, so Law 19.8 still gives 5 if they had not crossed', 'Yes: dead ball', 'Yes: 4 only'], answer: 1, why: 'The 2026 edition defines an overthrow as a throw at the stumps (a misfield is not one). This was a throw at the stumps, so the 19.8 calculation is the same: 5 runs, and the non-striker faces.' }
      ]
    },
    {
      id: 'superover-2019', title: 'Tied again', when: '14 July 2019 • Lord’s, London', match: 'England v New Zealand, World Cup final Super Over',
      ruleset: 'mcc-2017-cwc-2019',
      who: 'Eoin Morgan (England captain), Kane Williamson (New Zealand captain). Umpires: Kumar Dharmasena and Marais Erasmus.',
      setup: 'The match is tied after 50 overs each, and the Super Over is tied too (15 each). Eoin Morgan and Kane Williamson look to you.',
      steps: [
        { q: 'Under the 2019 tournament playing conditions, how is the winner decided?', type: 'law',
          options: ['Another Super Over', 'The team that hit more boundaries in the match and the Super Over', 'Fewer wickets lost', 'The trophy is shared'],
          answer: 1, why: 'The 2019 World Cup conditions used the boundary count across the match and the Super Over. England had hit more boundaries and won.' },
        { q: 'Who confirms the result and the scores?', type: 'mgmt',
          options: ['The umpires alone', 'The umpires and scorers agree the scores; the match referee confirms the result under the playing conditions', 'The captains agree', 'The television umpire'],
          answer: 1, why: 'The umpires agree the correctness of the scores with the scorers at the end of the match (Law 2.15). Applying the tiebreak is a matter for the playing conditions, which the match referee administers.' }
      ],
      variations: [
        { q: 'Under ICC conditions since October 2019, a Super Over is tied. What happens?', options: ['Boundary count', 'Further Super Overs until there is a winner (subject to time)', 'Shared', 'Bowl-out'], answer: 1, why: 'The boundary-count rule was replaced: Super Overs are repeated until one side wins, subject to the time available.' }
      ]
    },
    {
      id: 'ashwin-buttler-2019', title: 'Backing up', when: '25 March 2019 • Jaipur', match: 'Rajasthan Royals v Kings XI Punjab, IPL',
      ruleset: 'mcc-2017-ipl-2019',
      who: 'Ravichandran Ashwin (Kings XI Punjab captain and bowler), Jos Buttler (Rajasthan Royals non-striker).',
      setup: 'Ravichandran Ashwin approaches the crease, pauses in his action and breaks the wicket at his end. Jos Buttler’s bat is out of his ground. The bowler had not reached the point where he would normally release the ball. The fielding side appeals.',
      steps: [
        { q: 'What is the correct procedure?', type: 'mgmt',
          options: ['Give not out: a warning is required first', 'Refer to the third umpire to check the timing and the batter’s ground', 'Call dead ball and rebowl', 'Ask the captain to withdraw the appeal'],
          answer: 1, why: 'With a close question of timing, the on-field umpire may refer it. The 2017 Code requires no warning.' },
        { q: 'Decision under the 2017 Code (Law 41.16)?', type: 'law',
          options: ['Out, run out', 'Not out: unsporting', 'Not out: the bowler had entered his delivery stride', 'Dead ball'],
          answer: 0, why: 'Law 41.16: the non-striker could be run out if out of his ground from the moment the ball came into play until the bowler would normally have been expected to release it. Buttler was out of his ground, so out, run out.' }
      ],
      variations: [
        { q: 'Same today. Under which Law, and the decision?', options: ['Law 41 (unfair play): out', 'Law 38.3 (run out): out', 'Law 38.3: not out unless warned', 'Law 42: report'], answer: 1, why: 'Since 2022 this has been part of Law 38 (run out), not unfair play. Same test, same decision: out.' }
      ]
    },
    {
      id: 'mathews-2023', title: 'The helmet strap', when: '6 November 2023 • Delhi', match: 'Bangladesh v Sri Lanka, ICC Men’s Cricket World Cup',
      ruleset: 'icc-cwc-2023',
      who: 'Angelo Mathews (Sri Lanka batter), Shakib Al Hasan (Bangladesh captain).',
      setup: 'A wicket falls. Angelo Mathews reaches the crease, but his helmet strap breaks and he signals for a replacement. More than two minutes have passed since the dismissal. Bangladesh captain Shakib Al Hasan appeals and, when asked, does not withdraw it.',
      steps: [
        { q: 'What is the time limit under these playing conditions?', type: 'law', options: ['3 minutes (Law 40)', '2 minutes (ICC playing conditions)', '90 seconds', 'No limit if equipment fails'], answer: 1, why: 'The ICC playing conditions shortened the Law’s three minutes to two.' },
        { q: 'Your decision?', type: 'law', options: ['Out, timed out', 'Not out: equipment failure is an excuse', 'Not out: he was on the field', 'Dead ball'], answer: 0, why: 'He was not ready to receive the ball within two minutes and there was an appeal that was not withdrawn. Out, timed out (Law 40). The bowler gets no credit.' },
        { q: 'Before giving it, what should you ask the fielding captain?', type: 'mgmt', options: ['Nothing', 'Whether he wishes to withdraw the appeal', 'Whether the batter apologised', 'To consult his coach'], answer: 1, why: 'Good practice is to confirm the appeal stands. The captain may withdraw an appeal with the umpire’s consent (Law 31.8).' }
      ],
      variations: [
        { q: 'Variation: the captain withdraws the appeal before the batter leaves. Decision?', options: ['Still out', 'Not out: an appeal may be withdrawn with the umpire’s consent', 'Refer to the referee', 'Five penalty runs'], answer: 1, why: 'Law 31.8: an appeal can be withdrawn, with consent, before the outgoing batter has left the field.' }
      ]
    },
    {
      id: 'rathi-jitesh-2025', title: 'Past the crease', when: '27 May 2025 • Lucknow', match: 'Lucknow Super Giants v Royal Challengers Bengaluru, IPL',
      ruleset: 'icc-ipl-2025',
      who: 'Digvesh Rathi (Lucknow bowler), Jitesh Sharma (Bengaluru stand-in captain, non-striker), Rishabh Pant (Lucknow captain).',
      setup: 'In the 17th over Digvesh Rathi runs in, goes beyond the popping crease without releasing the ball, then turns and breaks the wicket. Jitesh Sharma is out of his ground. It goes to the third umpire.',
      steps: [
        { q: 'What test does Law 38.3 set for this run-out?', type: 'law', options: ['Whether the bowler’s back foot had landed', 'Whether it was before the instant the bowler would normally have been expected to release the ball', 'Whether the bowler had warned the batter', 'Whether the batter was trying to gain an advantage'], answer: 1, why: 'The non-striker is liable to be run out from the moment the ball comes into play until the instant the bowler would normally have been expected to release it.' },
        { q: 'The bowler had already gone past the point where he would have released. Decision?', type: 'law', options: ['Out, run out', 'Not out', 'No ball', 'Dead ball and warning'], answer: 1, why: 'Having gone past the point of expected release, the bowler can no longer run out the non-striker that way: not out. The TV umpire gave not out. Commentators, including Wisden, noted that the reason given on air (that the delivery stride was complete) was not quite the Law’s test.' },
        { q: 'Lucknow captain Rishabh Pant then says he withdraws the appeal. Is that allowed?', type: 'mgmt', options: ['No: decisions cannot change', 'Yes, with the umpire’s consent, before the batter leaves the field', 'Only the referee can allow it', 'Only after the over'], answer: 1, why: 'Law 31.8 allows the fielding captain to withdraw an appeal with the umpire’s consent. Here it made no difference to the outcome.' }
      ],
      variations: [
        { q: 'Variation: the bowler breaks the wicket in his delivery stride, before his arm comes over, and the batter is out of his ground.', options: ['Out, run out', 'Not out', 'No ball', 'Wide'], answer: 0, why: 'Before the instant of expected release, the non-striker is liable to be run out: out (Law 38.3).' }
      ]
    },
    {
      id: 'lillee-bat-1979', title: 'The aluminium bat', when: '15 December 1979 • WACA, Perth', match: 'Australia v England, 1st Test',
      ruleset: 'aus-1979-perth',
      who: 'Dennis Lillee (Australia batter), Mike Brearley (England captain), Greg Chappell (Australia captain). Umpires: Max O’Connell and Don Weser.',
      setup: 'Dennis Lillee resumes his innings with a bat made of aluminium. After a few balls England captain Mike Brearley comes to you: every time the ball hits the bat it clangs, and he says the metal is marking the ball.',
      steps: [
        { q: 'The fielding captain complains that the bat is damaging the ball. What do you do?', type: 'mgmt',
          options: ['Nothing: the Laws only limit the size of a bat', 'Look at the ball and the bat with your colleague, and tell the batter to change the bat', 'Send for the match referee and stop play until he arrives', 'Change the ball and carry on with the metal bat'],
          answer: 1, why: 'The umpires judge what is fair. The bat was marking the ball, so the umpires told the batter to change it. He argued for several minutes and threw the bat away before taking a wooden one sent out from the dressing room.' },
        { q: 'The batter refuses and takes guard again. Do you let play continue?', type: 'mgmt',
          options: ['Yes: the bowler can bowl', 'No: play does not restart until he changes the bat', 'Yes, but award 5 penalty runs', 'Call the captains off the field'],
          answer: 1, why: 'Once you have ruled, you do not call play until your ruling is followed. Calmly, with both captains involved, the batter is made to change it.' }
      ],
      variations: [
        { q: 'Today: a batter walks out with a bat with a metal blade. Your call?', options: ['Allowed if it passes the gauge', 'Not allowed: the blade must be wood (Law 5)', 'Allowed in T20 only', 'Allowed with the fielding captain’s consent'], answer: 1, why: 'Law 5 now says the blade of the bat must be made solely of wood. The Law was changed in 1980, after this incident. Umpires also carry a bat gauge for its size.' },
        { q: 'Today, in a T20 league with bat checks, the incoming batter’s bat will not pass through the gauge. What happens?', options: ['He may use it this innings', 'He must change it before he faces a ball', 'Five penalty runs and he keeps it', 'He is out'], answer: 1, why: 'A bat that does not pass the gauge is not allowed (Law 5, Appendix B). It is replaced before he faces. In the IPL every bat that comes onto the field is checked.' }
      ]
    },
    {
      id: 'oval-2006', title: 'The changed ball', when: '20 August 2006 • The Oval, London', match: 'England v Pakistan, 4th Test',
      ruleset: 'mcc-2000-oval-2006',
      who: 'Umpires Darrell Hair and Billy Doctrove; Inzamam-ul-Haq (Pakistan captain).',
      setup: 'On the fourth afternoon you and your colleague inspect the ball. You both judge that its condition has been changed unfairly, though nobody saw it being done.',
      steps: [
        { q: 'You are both satisfied the condition of the ball has been changed unfairly. What does the Law require?', type: 'law',
          options: ['Warn the captain only', 'Change the ball, award 5 penalty runs to the batting side and inform the fielding captain', 'Change the ball, no penalty unless someone was seen doing it', 'Stop play and ask the match referee to decide'],
          answer: 1, why: 'Under Law 42.3 (2000 Code) the umpires change the ball, award 5 penalty runs to the batting side and inform the fielding captain. The umpires at The Oval did this and signalled the penalty runs to the scorers.' },
        { q: 'Who chooses the replacement ball?', type: 'mgmt',
          options: ['The fielding side', 'The batters, from a selection of balls of similar wear', 'The umpires alone', 'The match referee'],
          answer: 1, why: 'When the ball is changed for unfair interference, the batters choose the replacement from a selection of used balls.' },
        { q: 'After tea Inzamam-ul-Haq’s side do not come out in protest. You go out, wait, then remove the bails. What has happened under the Laws?', type: 'law',
          options: ['Nothing: you wait as long as it takes', 'The side refusing to play has forfeited the match', 'The match is a draw', 'The match referee replays the session'],
          answer: 1, why: 'Under Law 21.3 (2000 Code) a side that refuses to play loses the match. England were awarded the match: the first forfeited Test. The ICC later changed the result to a draw and then restored the original one.' }
      ],
      variations: [
        { q: 'Today: a fielder is seen scraping the ball on the ground. What do you do?', options: ['Warn him', 'Change the ball, 5 penalty runs to the batting side, inform the captain and report it', 'Five penalty runs only', 'Nothing: wear is natural'], answer: 1, why: 'Law 41.3: change the ball, award 5 penalty runs, inform the fielding captain and the batters, and report it. The batters choose the replacement.' }
      ]
    },
    {
      id: 'bell-2011', title: 'Tea, or not?', when: '31 July 2011 • Trent Bridge, Nottingham', match: 'England v India, 2nd Test',
      ruleset: 'mcc-2000-tb-2011',
      who: 'Ian Bell (England non-striker), Eoin Morgan (striker), Praveen Kumar (fielder), MS Dhoni (India captain).',
      setup: 'Last ball before tea. Eoin Morgan clips it to deep square leg; Praveen Kumar dives and stops it inside the rope. The batters run three. Ian Bell thinks it went for four and walks out of his ground towards the pavilion. The ball is thrown in and the bails are removed. Appeal.',
      steps: [
        { q: 'You had not called time. Was the ball dead when he left his ground?', type: 'law',
          options: ['Yes: everyone thought it was four', 'No: it was still in play until it was finally settled with the keeper or bowler', 'Yes: it was the last ball before tea', 'Only if the batter thought so'],
          answer: 1, why: 'A ball becomes dead when it is finally settled in the hands of the keeper or bowler, or a boundary is scored (Law 23 in the 2000 Code). It had not reached the rope and time had not been called.' },
        { q: 'Your decision on the appeal?', type: 'law',
          options: ['Not out: he was not trying to run', 'Out, run out', 'Dead ball', 'Refer it to the match referee'],
          answer: 1, why: 'He was out of his ground when the wicket was broken with the ball in play: out, run out. The third umpire gave it.' },
        { q: 'During tea India captain MS Dhoni asks to withdraw the appeal. What is needed?', type: 'mgmt',
          options: ['Nothing: decisions cannot change', 'The umpires’ consent', 'The batting captain’s consent', 'A vote of the players'],
          answer: 1, why: 'A fielding captain may withdraw an appeal with the umpires’ consent (Law 27.8 then; Law 31.8 now). The umpires agreed and the batter resumed his innings after tea.' }
      ],
      variations: [
        { q: 'Today: same situation, but you had called “over” and “time” before he walked off. Decision?', options: ['Out, run out', 'Not out: the ball was already dead', 'Dead ball and 5 penalty runs', 'Refer it'], answer: 1, why: 'Calling over or time makes the ball dead (Law 20). A wicket cannot fall once the ball is dead: not out.' }
      ]
    }
  ];

  /** Laws examination bank (multiple choice). */
  D11.LAWS_EXAM = [
    { q: 'A no ball is bowled and the batter is caught. Decision?', o: ['Out', 'Not out', 'Dead ball, rebowl'], a: 1, why: 'Off a no ball a batter can be out only run out, hit the ball twice or obstructing the field (Law 21.18).', law: '21.18' },
    { q: 'A wide is bowled and the keeper stumps the batter. Decision?', o: ['Out, stumped', 'Not out: it was a wide', 'Out, run out'], a: 0, why: 'A batter can be stumped off a wide (Law 22.6).', law: '22.6' },
    { q: 'The batters cross for a run but the striker grounds his bat short at the bowler’s end and they complete two. How many runs?', o: ['2', '1', '0'], a: 1, why: 'One short: deduct one run (Law 18.5).', law: '18.5' },
    { q: 'Both batters run two but each run is short (one short at each end, different runs). How many runs?', o: ['2', '1', '0'], a: 2, why: 'Each short run is deducted: two short, zero runs.', law: '18.5' },
    { q: 'The ball hits the pad, no shot is offered and no attempt to avoid it. The batters run one. Call?', o: ['Leg bye', 'Dead ball: no runs', 'One run to the batter'], a: 1, why: 'Leg byes need a stroke or an attempt to avoid the ball (Law 23.3). Call and signal dead ball when the run is completed; return the batters.', law: '23.3' },
    { q: 'In a T20I, how many fielders may be outside the circle in overs 1–6?', o: ['2', '4', '5'], a: 0, why: 'Powerplay: at most 2 outside the 30-yard circle.', law: 'PC 28' },
    { q: 'At the instant of delivery there are three fielders behind square on the leg side. Who calls, and what?', o: ['Bowler’s end: wide', 'Striker’s end: no ball', 'Nobody: it is the captain’s problem'], a: 1, why: 'Law 28.4: the striker’s end umpire calls no ball.', law: '28.4' },
    { q: 'The ball strikes a fielding helmet on the ground. Penalty?', o: ['None', '5 runs to the batting side', '5 runs to the fielding side'], a: 1, why: 'Ball dead, 5 penalty runs to the batting side (Law 28.3).', law: '28.3' },
    { q: 'You miscount and call over after five balls. What happens?', o: ['The bowler bowls one more', 'The over stands as called', 'The next over is seven balls'], a: 1, why: 'Law 17.5: if an umpire miscounts, the over as counted stands.', law: '17.5' },
    { q: 'Order of signals when a no ball goes for four byes?', o: ['Bye, four, no ball', 'No ball, bye, four', 'Four, no ball, bye'], a: 1, why: 'Combination signals: no ball first, then byes/leg byes, then the boundary, then penalties.', law: 'Signals' },
    { q: 'When do you signal to the scorers?', o: ['Immediately, even if the ball is live', 'Only once the ball is dead', 'At the end of the over'], a: 1, why: 'Signals to the scorers are made when the ball is dead, and you wait for acknowledgement.', law: 'Technique' },
    { q: 'A short ball from a fast bowler passes over the striker’s head after pitching. Call (T20I)?', o: ['No ball', 'Wide', 'Fair'], a: 1, why: 'Above head height after pitching: wide.', law: '22 / PC 41.6' },
    { q: 'Second fast short-pitched ball above shoulder height in the same over (T20I)?', o: ['Fair', 'No ball', 'Wide'], a: 1, why: 'T20I limit is one per over; the next is a no ball (and a free hit follows).', law: 'PC 41.6' },
    { q: 'Thumb test: your thumb sinks about an inch into the run-up. The fielding side are about to win. Decision?', o: ['Play on: the game is nearly over', 'Unfit: suspend play', 'Ask the captains'], a: 1, why: 'Half an inch or more means unfit. The state of the game is irrelevant (Umpires Technique Manual).', law: '2.7' },
    { q: 'A batter fails to be ready within 2 minutes of a dismissal and there is no appeal. Decision?', o: ['Out, timed out', 'No decision: there was no appeal', '5 penalty runs'], a: 1, why: 'Umpires give no decision without an appeal (Law 31.1).', law: '31.1' },
    { q: 'A fielder catches the ball, steps over the rope and tosses it up. While still standing beyond the rope, he reaches up and taps the ball back into the field, where a team-mate catches it. Fair catch? (2026)', o: ['Yes, the relay catch stands', 'No: he was grounded beyond the rope when he touched it again, so it is six', 'Yes, if the team-mate is inside the circle'], a: 1, why: '2026 Law 19.5.2: after leaving the field of play the fielder may touch the ball only while airborne, once, and must then be grounded inside. Touching it while grounded beyond the rope makes it a boundary: six.', law: '19.5' }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
