# Decision 11: feature-completeness audit

Snapshot: December 2026, first playable build.

Milestone: a playable 3D T20 with accurate scoring and umpire decisions. **Status: reached.** A full match runs in the browser from the inspections to the signed scorebook and the report. In Node, 12 seeded full matches and 6 forced-incident matches balance their books, and saved matches resume identically.

## Status classes

| Class | Meaning |
|---|---|
| 1 | Built and covered by automated tests |
| 2 | Built and checked in the browser, no automated test yet |
| 3 | Partly built: works, but missing parts listed in the notes |
| 4 | Basic version only (placeholder visuals or text-only) |
| 5 | Not started, planned |
| 6 | Deferred by design or out of scope for now |

## Master register

| # | Feature | Class | Depends on | Tests | Known gaps / bugs | Priority |
|---|---|---|---|---|---|---|
| 1 | Physics and ball tracking engine (from Hawk-Eye Lab) | 1 | none | tests/run.js (indirect), Hawk-Eye Lab suite | none known | done |
| 2 | Rules engine separate from rendering: each call has its Law, evidence, signal and scoring effect | 1 | 1 | rules unit checks, per-ball consistency checks | Super Over and DLS not modelled | done |
| 3 | Jurisdiction split: bowler's end vs striker's end, swapped every over | 1 | 2 | role checks in matches | none known | done |
| 4 | Scorebook built only from the umpires' calls (wrong calls stand) | 1 | 2 | 4 balance checks × 36 innings | none known | done |
| 5 | Save, autosave after every ball, resume | 1 | 4 | resume identity × 12 | assessment of earlier balls isn't restored after resume (score covers balls from resume on) | medium |
| 6 | Pre-match inspections: creases, boundary, balls, bats (gauge), team sheets, interval, hazards, light | 1 | none | perfect-form grading × 8 | crease drawing is 2D | done |
| 7 | Toss (home tosses, away calls) | 2 | none | browser smoke | none | done |
| 8 | 3D umpire's-eye view (bowler's end, square leg) with front-foot glance | 2 | 1 | browser screenshots | stylised figures; no crowd models | medium |
| 9 | Field map at delivery (assisted on Beginner) | 2 | 3 | drill screenshots | labels can overlap on crowded fields | low |
| 10 | Contextual control panel with jurisdiction locks, contradiction handling, keyboard shortcuts | 2 | 2 | browser smoke | no touch-specific layout tuning yet | medium |
| 11 | Skip mode (never decides for you; routine balls only, ~25% decoys still played; Over never auto-called) | 2 | 10 | browser | needs a dedicated test | medium |
| 12 | Speeds 1×/2×/4× | 2 | 8 | browser | none | done |
| 13 | AI partner umpire (errors on close/clear calls, asks you on close ones, calls Over at their end) | 1 | 2 | partner errors appear in reports | partner personality not shown | low |
| 14 | Consult colleague | 2 | 13 | browser | simple model of what they could see | low |
| 15 | Player reviews (DRS): ball tracking, UltraEdge trace, umpire's call, review counts | 1 | 1, 4 | rebuild after overturn in noisy matches | no Snicko spectrogram detail | medium |
| 16 | Third umpire room: camera angles, frame step, slow motion, zoom | 2 | 8 | browser | the third umpire always reads the truth exactly | medium |
| 17 | Ball tampering (legal vs illegal, inspection, penalty, replacement) | 1 | 6 | situation grading | inspection art is simplified | done |
| 18 | Lost ball: box of 12, wear matching, captains' reactions | 2 | 6 | box-span test | none | done |
| 19 | Incidents: protected area, dissent, injury/concussion, rain (thumb test), ball out of shape, stop clock, over rate, batter not ready, timed out, helmet penalty, non-striker run out, obstruction, hit wicket | 1 | 2 | every situation's correct answer graded correct | sight-screen situation defined but not yet scheduled in matches | medium |
| 20 | Captain personalities (appeals, reviews, dissent, slow play) | 3 | 13 | indirect | effects are mostly probabilities; not visible to the player | low |
| 21 | Match clock and over-rate penalty (fielder brought in once informed) | 1 | 4 | over-rate field fix | clock is approximate per ball | low |
| 22 | Scorebook verify and sign (scorers' error to catch) | 2 | 4 | browser | only an extras error is injected | low |
| 23 | Post-match report: categories, Laws, score explanation, management, timeline, replays | 2 | 4 | browser | the timeline isn't yet clickable for replays (only the error list is) | high |
| 24 | Academy drills (front foot, wides, LBW, run outs, boundary catches, field restrictions) and Laws exam | 2 | 1, 2 | browser smoke of every drill | no stumping or leg-bye drill yet | medium |
| 25 | Iconic Incidents (6) under the rules of the day, plus variations under today's Laws | 1 | 2 | data integrity checks | text-and-choices only, no 3D re-creation | medium |
| 26 | Career and reputation tiers (local storage) | 2 | 23 | browser | no promotion events or panel appointments | low |
| 27 | Laws lookup in plain words | 2 | 2 | browser | covers the main Laws, not every clause | low |
| 28 | Settings and accessibility: reduced motion, ball-path aid, field labels, audio toggle | 2 | none | browser | no colour-blind palette or text-size option yet | medium |
| 29 | Hidden developer QA (?dev=1 or Ctrl+Shift+D): self-test, noisy umpire, force incident, truth view | 2 | all core | browser | none | done |
| 30 | Optional AI commentary via a key-free Cloudflare Worker template | 3 | none | none (needs a deployed Worker) | off until a proxy URL is set; no key is ever stored in the repo | low |
| 31 | Pre-delivery routine and positioning (beyond the front-foot glance) | 3 | 8 | none | no choice of standing position | medium |
| 32 | Wicket repairs, sight-screen moves, drinks management | 4 | 19 | none | drinks is a note only | low |
| 33 | Clickable match timeline with replays of any ball | 3 | 23 | none | replays exist for graded errors only | high |
| 34 | Scenario Creator | 5 | 2, 8 | none | not started | medium |
| 35 | Real match data (Cricsheet, ODC-BY with attribution) for scenarios | 5 | 34 | none | not started; the engine will never depend on an API | low |
| 36 | Sportmonks or other live APIs | 6 | 35 | none | deferred: no subscriptions | n/a |
| 37 | Multiplayer (two human umpires) | 6 | all | none | later | n/a |
| 38 | Super Over, DLS, ODI/Test formats | 6 | 2 | none | T20I only for now | n/a |

Design choice: in ICC internationals the third umpire calls front-foot no balls. Decision 11 keeps them with the on-field bowler's end umpire, because judging them is a core skill. The third umpire still checks the front foot on any wicket referred to them.

## Next five tasks

1. **Clickable match timeline** (#23, #33): every ball in the report opens the replay with your call, the correct call and the Law.
2. **Skip-mode and UI tests** (#11, #10): automated browser tests that play a match in skip mode and check that Over is never called automatically and nothing is decided for the user.
3. **Stumping and leg-bye drills** (#24): two more Academy modules using forced balls.
4. **Accessibility pass** (#28): colour-blind-safe signal colours, larger text option, focus order in the live screen.
5. **Restore assessment on resume** (#5): save graded decisions with the log, so the report covers the whole match after a resume.
