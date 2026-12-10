# Decision 11

**A cricket umpire simulator.** Stand in the middle and umpire a full T20 match: inspect the ground and the balls, run the toss, then judge every delivery from the bowler's end or square leg. Call the no balls and wides, decide the appeals, signal to the scorers, handle the incidents, and sign the scorebook at the end.

Built by Balamurugan Devadarshan.

**Play:** https://devadd2105-max.github.io/Decision-11/ (after GitHub Pages is switched on), or open `index.html` in a browser. There's no build step and no install.

## What you do

- **Before the match:** measure the creases, walk the boundary, weigh and measure the match balls, put the openers' bats through the gauge, check the team sheets, read the light meter.
- **The toss:** who tosses, who calls, who won.
- **Every ball:** you swap ends every over. At the bowler's end you judge front-foot and back-foot no balls, height, bouncers, wides, LBW, caught, bowled, boundaries, byes and leg byes, and you call "Over". At square leg you judge stumpings, run outs at your end, hit wicket and the fielding restrictions.
- **Your colleague:** an AI partner umpire takes the other end. They can get things wrong, and on close calls they may ask what you saw.
- **Technology:** refer run outs, stumpings, boundary catches and bump balls to the third umpire. Players review LBW and caught decisions with ball tracking and an edge trace.
- **Incidents:** ball tampering, a lost ball (choose from a box of 12), the protected area, dissent, injuries and concussion, rain, the stop clock, over rate, batters wasting time, timed out, helmet penalties, non-striker run outs, and more. Each has its Law or playing condition.
- **After the match:** agree the scores with the scorers (they may have made a mistake) and sign. Then read your report: Law accuracy, match management, and every wrong call with its Law and a replay.

Wrong decisions stand. The scorebook follows your signals, as it would in a real match.

## Modes

- **Difficulty:** Beginner (assisted field map, one replay from your position), Professional, Elite. Difficulty changes how hard the match is to see and manage. It never changes the Laws.
- **Default mode:** every ball at the game's pace (1×, 2× or 4×).
- **Skip mode:** routine balls with nothing to decide pass quickly. Skip mode never makes a decision for you and never calls "Over" for you. Some routine balls are still played in full, so seeing a ball tells you nothing about it.
- **Umpire Academy:** drills on the front foot, wides, LBW, run outs, boundary catches and field restrictions, plus a Laws exam.
- **Iconic Incidents:** six famous moments, judged under the rules of the day, then replayed under today's Laws.
- **Career:** your scores and your panel (club, domestic, international), saved in your browser.

Keyboard: `N` no ball, `W` wide, `O` out, `X` not out, `4`/`6` boundary, `B` bye, `L` leg bye, `Enter` signal to the scorers, `Space` next ball.

## Rules used

- ICC Men's T20I Playing Conditions, October 2026 edition.
- MCC Laws of Cricket, 2017 Code, 2026 edition (including the new boundary-catch, wicket-keeper, hit-wicket and dead-ball wording).
- Iconic Incidents use the Laws and competition conditions in force at the time of each incident.

Values marked `verify: true` in `js/core/laws.js` should be re-checked against the current ICC documents.

**Design choice:** in internationals the third umpire calls front-foot no balls. Here they stay with the on-field umpire, because judging them is a core skill. The third umpire still checks the front foot on any referred wicket.

**Not yet modelled:** Super Over (a tie is recorded as a tie), DLS, ODI and Test formats, multiplayer.

All teams, players, officials and venues are fictional.

## How it's built

- Plain JavaScript, HTML and CSS. No frameworks, no build step, no outside requests. It works offline from `file://`.
- `js/engine/`: ball physics, ball tracking, players, sound and the 3D canvas renderer (shared with Hawk-Eye Lab).
- `js/core/`: the Laws and playing conditions, teams, fields, the ball simulation (truth), the rules engine (correct calls and scoring), the scorebook, match management and Iconic Incidents. None of it touches the page, so the same code runs in the browser and in the Node tests.
- `js/ui/`: the umpire's-eye 3D world and the screens. `gl.js` is a small WebGL 2 renderer (lit solid shapes, sun shadow map, haze) in the style of Wobble Cricket, and `world3d.js` draws the ground, crowd, floodlights and players with it. Browsers without WebGL 2 fall back to the 2D canvas view.
- The ball in flight plays at 0.65× by default so it can be read (Settings → Real ball speed turns this off). Only the picture slows down; the truth and the calls are unchanged.
- Every match comes from a seed, so the same match can be replayed exactly. A save is the setup plus the log of your calls.

## Tests

```
node tests/run.js
```

Plays seeded full matches with a perfect umpire, a noisy umpire and forced incidents. It checks that the scorebook balances, that resume reproduces the match exactly, that the rules engine follows the Laws (free hits, dismissals off no balls and wides, fielding limits), and that every management situation and pre-match check grades correctly. There's also a hidden in-browser QA panel: add `?dev=1` to the address or press `Ctrl+Shift+D`.

See `docs/FEATURE_AUDIT.md` for the feature register and the next tasks.

## Optional AI commentary

The game is complete without it. `worker/` holds a Cloudflare Worker template that keeps any API key on the server as a secret. See `worker/README.md`. No key is stored in this repository, and the game never sends one from the browser.
