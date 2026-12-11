/* Decision 11: the live match, played by the Wobble engine (wobble/, unchanged) with the umpire's
 * bridge (js/wobble/umpire.js) and the player models (js/wobble/look.js) loaded on top.
 * You stand at the bowler's end and make every call; the engine's own outcome is the truth you are
 * graded against. Wobble's ball-by-ball recording is the third umpire's replay. */
(function () {
  'use strict';
  const D11 = window.D11;
  const R = (a, b) => a + Math.random() * (b - a);

  const shade = (c, t) => {
    const p = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    return '#' + p.map(v => Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t).toString(16).padStart(2, '0')).join('');
  };
  const kitOf = team => ({
    name: team.short, shirt: team.colour, trousers: team.colour, pads: '#f4f5f7',
    trim: team.alt, slash: team.alt, band: team.alt, helmet: shade(team.colour, -0.35), cap: team.colour
  });
  const wobbleGround = (M, light) => M.venue.id === 'n4' ? 'lords' : light === 'day' ? 'club' : 'night';

  D11.wobbleLive = function () {
    const App = window.D11App, U = App.ui, G = App.G, M = G.M, { $, $$, esc, icon } = U;
    U.stopLoop();
    const cond = Object.assign({ light: M.venue.lights ? 'night' : 'day', weather: 'clear', rain: 20 }, G.setup.conditions || {});
    const toss = M.toss || D11.doToss(M);
    const first = (toss.choice === 'bat') === (toss.winner === 'home') ? 'home' : 'away';
    const S = App.W = {
      inn: 0, order: [first, first === 'home' ? 'away' : 'home'], totals: [], state: 'loading',
      calls: { wide: false, nb: false, four: false, six: false }, appeal: null, decided: null,
      reviews: { home: 2, away: 2 }, pts: 0, max: 0, log: [], errors: [], ball: 0, over: [],
      next: 0, outs: [], bowlers: [], bowler: null, lastBall: null, win: null, UMP: null, waitingReady: false
    };
    const bat = () => S.order[S.inn], bowl = () => S.order[1 - S.inn];
    const sq = side => M.squads[side];
    const pname = (side, id) => D11.player(sq(side), id).name;
    const team = side => sq(side).team;

    U.main(`
      <section class="wlive">
        <header class="hud">
          <div class="strip">
            <div class="sb-team" id="hTeam"></div>
            <div class="sb-score" id="hScore">0<small>/0</small></div>
            <div class="sb-overs" id="hOvers">0.0</div>
            <div class="sb-extra" id="hExtra"></div>
          </div>
          <div class="hud-mid"><span class="role BEU">Bowler’s end umpire</span><span id="hBowler"></span><span class="muted" id="hVenue"></span></div>
          <div class="hud-right">
            <div class="seg small" id="cams" role="group" aria-label="Camera">
              <button data-cam="umpire" class="on">Your eyes</button><button data-cam="tv">TV</button><button data-cam="side">Side-on</button>
            </div>
            <button class="btn small ghost" id="hMenu">Menu</button>
          </div>
        </header>
        <div class="stage">
          <div class="view wview">
            <div class="wframe"><iframe id="wf" title="The match: Wobble engine, seen from your umpiring position" sandbox="allow-scripts allow-same-origin"></iframe></div>
            <div class="banner hidden" id="banner"></div>
            <div class="sig hidden" id="sig"></div>
            <div class="glance hidden" id="glance"><div class="lt-k">Front foot at release</div><canvas id="glanceCv" width="240" height="120"></canvas></div>
            <div class="loading" id="wLoading">Players walking out…</div>
          </div>
          <aside class="side">
            <div class="box"><div class="boxh">Batting <span class="muted" id="sTeam"></span></div><div id="wBat"></div></div>
            <div class="box"><div class="boxh">This over</div><div class="overchips" id="wOver"></div></div>
            <div class="box"><div class="boxh">Reviews left</div><div id="wRev" class="revs"></div></div>
            <div class="box"><div class="boxh">Your decisions</div><div class="acc" id="wAcc">No calls yet</div></div>
            <div class="box grow"><div class="boxh">Messages</div><div id="msgs" class="msgs" aria-live="polite"></div></div>
          </aside>
        </div>
        <div class="controls wcontrols" id="controls">
          <div class="cgroup"><span class="cl">Delivery</span>
            <button class="cbtn c-amber" data-w="nb" title="Front foot over the line (N)">No ball</button>
            <button class="cbtn c-amber" data-w="wide" title="Out of the batter’s reach (W)">Wide</button></div>
          <div class="cgroup"><span class="cl">Appeal</span>
            <button class="cbtn c-red" data-w="out" title="O">${icon('x', 16)} Out</button>
            <button class="cbtn c-green" data-w="notout" title="X">${icon('check', 16)} Not out</button>
            <button class="cbtn c-blue" data-w="third" title="Run outs and catches only (T)">TV umpire</button></div>
          <div class="cgroup"><span class="cl">Boundary</span>
            <button class="cbtn c-blue" data-w="four" title="4">Four</button>
            <button class="cbtn c-violet" data-w="six" title="6">Six</button></div>
          <div class="cgroup confirm"><button class="btn primary" id="wGo">Start the over</button></div>
        </div>
      </section>`);

    const msg = (html, kind) => {
      const m = $('#msgs'); if (!m) return;
      const d = document.createElement('div'); d.className = 'm ' + (kind || ''); d.innerHTML = html; m.prepend(d);
      while (m.children.length > 40) m.lastChild.remove();
    };
    const banner = text => { const b = $('#banner'); if (!b) return; b.textContent = text || ''; b.classList.toggle('hidden', !text); };
    const lower = (k, main, grade, ok, state) => {
      const s = $('#sig'); if (!s) return;
      s.innerHTML = `<div class="lt-k">${esc(k)}</div><div class="lt-main">${state ? `<span class="state ${state}">${esc(state === 'out' ? 'Out' : state === 'notout' ? 'Not out' : 'Review')}</span>` : ''}${esc(main)}</div>${grade ? `<div class="lt-grade ${ok ? 'ok' : 'bad'}">${esc(grade)}</div>` : ''}`;
      s.classList.remove('hidden');
      clearTimeout(lower.t); lower.t = setTimeout(() => s.classList.add('hidden'), 5200);
    };

    // ---------- controls ----------
    function paint() {
      const st = S.state, c = S.calls;
      const set = (k, on, dis) => { const b = $(`[data-w="${k}"]`); if (!b) return; b.classList.toggle('on', !!on); b.disabled = !!dis; };
      const live = st === 'ball' || st === 'signal';
      set('nb', c.nb, !(live || st === 'appeal'));
      set('wide', c.wide, !live);
      set('out', S.decided === true, st !== 'appeal');
      set('notout', S.decided === false, st !== 'appeal');
      set('third', false, st !== 'appeal' || !S.appeal || !['runout', 'caught'].includes(S.appeal.type));
      set('four', c.four, st !== 'signal');
      set('six', c.six, st !== 'signal');
      const go = $('#wGo');
      go.disabled = !['signal', 'between', 'ready'].includes(st);
      go.textContent = st === 'signal' ? 'Signal to scorers' : st === 'ready' && S.ball === 0 ? 'Play' : 'Next ball';
    }
    $$('[data-w]').forEach(b => b.onclick = () => control(b.dataset.w));
    $('#wGo').onclick = () => control('go');
    $$('#cams [data-cam]').forEach(b => b.onclick = () => {
      $$('#cams button').forEach(x => x.classList.toggle('on', x === b));
      if (S.UMP) S.UMP.setView(b.dataset.cam);
    });
    $('#hMenu').onclick = async () => {
      const v = await U.modal('Leave the match?', '<p>The match will not be saved.</p>', [{ id: 'stay', label: 'Keep umpiring', primary: true }, { id: 'leave', label: 'Leave' }]);
      if (v === 'leave') { teardown(); U.home(); }
    };
    function onKey(e) {
      if (!document.querySelector('.wlive')) return document.removeEventListener('keydown', onKey);
      if (document.querySelector('.modal-wrap') || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      const id = { n: 'nb', w: 'wide', o: 'out', x: 'notout', t: 'third', 4: 'four', 6: 'six', Enter: 'go', ' ': 'go' }[e.key];
      if (!id) return;
      const b = id === 'go' ? $('#wGo') : $(`[data-w="${id}"]`);
      if (b && !b.disabled) { e.preventDefault(); b.click(); }
    }
    document.addEventListener('keydown', onKey);
    function teardown() { document.removeEventListener('keydown', onKey); clearTimeout(S.timer); window.D11Wobble = null; }

    function control(k) {
      const c = S.calls;
      if (k === 'nb') { c.nb = !c.nb; if (c.nb) c.wide = false; }
      else if (k === 'wide') { c.wide = !c.wide; if (c.wide) c.nb = false; }
      else if (k === 'four') { c.four = !c.four; if (c.four) c.six = false; }
      else if (k === 'six') { c.six = !c.six; if (c.six) c.four = false; }
      else if (k === 'out' || k === 'notout') return decide(k === 'out');
      else if (k === 'third') return decide('refer');
      else if (k === 'go') return go();
      paint();
    }

    // ---------- the match frame ----------
    window.D11Wobble = {
      loaded(win) {
        S.win = win; S.UMP = win.UMP;
        S.UMP.on = onEvent;
        $('#wLoading').classList.add('hidden');
        startInnings();
      }
    };
    fetch('wobble/index.html').then(r => r.text()).then(html => {
      const base = new URL('wobble/', location.href).href, js = new URL('js/wobble/', location.href).href;
      const extra = `<script src="${js}look.js"></script><script src="${js}umpire.js"></script>`;
      html = html.replace(/<head>/i, `<head><base href="${base}">`).replace(/<\/body>/i, extra + '</body>');
      $('#wf').srcdoc = html;
    }).catch(() => { $('#wLoading').textContent = 'The match could not load. Check your connection and reload.'; });

    function batters() {
      const xi = sq(bat()).xi;
      return xi.map(id => pname(bat(), id));
    }
    function pickBowler() {
      const s = sq(bowl()), xi = s.xi.map(id => D11.player(s, id));
      const can = xi.filter(p => p.role === 'bowl' || p.role === 'ar');
      const pool = can.length >= 2 ? can : xi.slice(-5);
      const options = pool.filter(p => p.name !== S.bowler);
      S.bowler = options[Math.floor(Math.random() * options.length)].name;
      return S.bowler;
    }
    function startInnings() {
      const list = batters();
      S.next = 2; S.slots = [list[0], list[1]]; S.cardRows = list.map(n => ({ name: n, r: 0, b: 0, out: '' }));
      S.ball = 0; S.over = []; S.bowler = null; S.reviews = { home: 2, away: 2 };
      pickBowler();
      S.UMP.start({
        overs: M.rules.overs, wickets: 10, target: S.inn ? S.totals[0] + 1 : 0,
        batKit: kitOf(team(bat())), fieldKit: kitOf(team(bowl())), venue: wobbleGround(M, cond.light),
        names: [S.slots[0], S.slots[1], S.bowler], skill: 0.034
      });
      if (cond.weather === 'humid' || cond.light === 'night') S.win.eval('opts.weather = "Dew"');
      $('#hTeam').innerHTML = `<span class="flagdot" style="background:linear-gradient(135deg,${team(bat()).colour} 0 50%,${team(bat()).alt} 50% 100%)"></span>${esc(team(bat()).short)}`;
      $('#hVenue').textContent = M.venue.name + ' • ' + ({ day: 'Day', twilight: 'Day/night', night: 'Under lights' }[cond.light] || '');
      $('#sTeam').textContent = team(bat()).name + ' v ' + team(bowl()).name;
      S.state = 'ready';
      msg(`<b>${esc(team(bat()).name)}</b> to bat. ${S.inn ? 'Target ' + (S.totals[0] + 1) + ' from ' + M.rules.overs + ' overs.' : esc(toss.captain) + ' won the toss for ' + esc(team(toss.winner).name) + ' and chose to ' + toss.choice + '.'}`, 'info');
      board(S.UMP.summary());
      paint();
    }

    // ---------- the scoreboard ----------
    function board(s) {
      if (!s || s.score === undefined) return;
      $('#hScore').innerHTML = `${s.score}<small>/${s.wickets}</small>`;
      $('#hOvers').textContent = `${Math.floor(s.balls / 6)}.${s.balls % 6} ov`;
      const need = s.target ? s.target - s.score : 0, left = M.rules.overs * 6 - s.balls;
      $('#hExtra').textContent = s.target ? (need > 0 ? `Need ${need} off ${left}` : 'Target reached') : `RR ${(s.balls ? s.score / s.balls * 6 : 0).toFixed(2)}`;
      $('#hBowler').innerHTML = `Bowling: <b>${esc(S.bowler || '')}</b>`;
      const rows = S.slots.map((n, i) => {
        const c = s.card && s.card[i] || { r: 0, b: 0 };
        return `<div class="bline${i === s.striker ? ' on' : ''}"><span>${esc(n)}${i === s.striker ? ' *' : ''}</span><b>${c.r}</b><span class="muted">(${c.b})</span></div>`;
      }).join('');
      const outs = S.cardRows.filter(r => r.out).map(r => `<div class="bline out"><span>${esc(r.name)}</span><span class="muted">${esc(r.out)}</span><b>${r.r}</b></div>`).join('');
      $('#wBat').innerHTML = rows + (outs ? '<div class="sep"></div>' + outs : '');
      $('#wOver').innerHTML = S.over.map(x => `<span class="chip c${/W/.test(x) ? 'w' : /wd|nb/.test(x) ? 'x' : x === '4' || x === '6' ? 'b' : x === '0' || x === '•' ? 'd' : 'r'}">${esc(x)}</span>`).join('') || '<span class="muted">New over</span>';
      $('#wRev').innerHTML = ['home', 'away'].map(sd => `<div><b>${esc(team(sd).short)}</b> ${'<i class="rv on"></i>'.repeat(S.reviews[sd])}${'<i class="rv"></i>'.repeat(2 - S.reviews[sd])}</div>`).join('');
      $('#wAcc').innerHTML = S.max ? `<b>${Math.round(S.pts / S.max * 100)}%</b> <span class="muted">${S.pts} of ${S.max} calls right</span>` : 'No calls yet';
    }

    // ---------- the engine's events ----------
    function onEvent(type, e) {
      if (type === 'release') return glance(e);
      if (type === 'appeal') return appeal(e);
      if (type === 'ballEnd') return ballEnd(e);
      if (type === 'score') return board(e);
      if (type === 'ready') { board(e); if (S.waitingReady) { S.waitingReady = false; S.timer = setTimeout(bowlNow, 500); } return; }
      if (type === 'inningsOver') return inningsOver(e);
    }

    // The umpire's glance down at the popping crease as the ball is let go
    function glance(e) {
      const box = $('#glance'), cv = $('#glanceCv'); if (!cv) return;
      const g = cv.getContext('2d'), W = cv.width, H = cv.height;
      g.fillStyle = '#c9b48a'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(90,70,40,${Math.random() * 0.12})`; g.fillRect(Math.random() * W, Math.random() * H, 3, 2); }
      const k = 2.6, lineY = 58;                         // pixels per centimetre
      g.fillStyle = '#f7f5ee'; g.fillRect(0, lineY - 2.6, W, 5.2);   // the popping crease: 5 cm wide, back edge is the crease
      const heel = lineY + e.footCm * k;                 // + is behind the line (towards the camera)
      g.save(); g.translate(W / 2, heel); g.rotate(-0.08);
      g.fillStyle = '#101923'; g.beginPath(); g.roundRect ? g.roundRect(-14, -28 * k, 28, 28 * k, 12) : g.rect(-14, -28 * k, 28, 28 * k); g.fill();
      g.fillStyle = '#eef1f4'; g.fillRect(-14, -6, 28, 6);
      g.restore();
      box.classList.remove('hidden');
      clearTimeout(glance.t); glance.t = setTimeout(() => box.classList.add('hidden'), App.settings.reducedMotion ? 2400 : 1100);
    }

    function appeal(e) {
      S.state = 'appeal'; S.appeal = e; S.decided = null;
      const words = { lbw: 'LBW?', caught: e.keeper ? 'Caught behind?' : 'Caught?', caughtBehind: 'Caught behind?', bowled: 'Bowled?', runout: 'Run out?', other: 'How’s that?' };
      banner(words[e.type] || 'How’s that?');
      msg(`Appeal: <b>${esc(words[e.type])}</b> Your decision.`, 'ask');
      paint();
    }

    function tvFacts(a) {
      if (a.type === 'lbw') {
        const l = a.lbw;
        return `<table class="tbl tv"><tr><th>Pitching</th><td class="${l.pitched === 'outside leg' ? 'bad' : 'ok'}">${esc(l.pitched)}</td></tr><tr><th>Impact</th><td class="${l.impact === 'in line' || (l.impact === 'outside off' && !l.shot) ? 'ok' : 'bad'}">${esc(l.impact)}${l.impact === 'outside off' ? (l.shot ? ' (shot offered)' : ' (no shot)') : ''}</td></tr><tr><th>Wickets</th><td class="${l.wickets === 'hitting' ? 'ok' : 'bad'}">${esc(l.wickets)}</td></tr>${l.nb ? '<tr><th>Front foot</th><td class="bad">No ball</td></tr>' : ''}</table>`;
      }
      if (a.type === 'caughtBehind') return `<p>UltraEdge: flat line as the ball passes the bat. It missed the edge by about ${a.gap || 5} cm.</p>`;
      if (a.type === 'caught') return `<p>${a.truthOut ? 'Clean catch, fingers under the ball.' : 'The catch is clean, but the bowler overstepped: no ball.'}</p>`;
      if (a.type === 'runout') return `<p>${a.truthOut ? 'The bat is short of the line as the bails come off.' : `The bat is grounded ${Math.max(30, a.margin || 80)} ms before the bails are broken.`}</p>`;
      if (a.type === 'bowled') return `<p>${a.truthOut ? 'Bails off. Legal delivery.' : 'Bails off, but the front foot was over the line: no ball.'}</p>`;
      return '';
    }

    async function decide(v) {
      if (S.state !== 'appeal' || !S.appeal) return;
      const a = S.appeal, U2 = S.UMP;
      S.state = 'review'; S.decided = v === 'refer' ? null : v; paint(); banner('');
      let final = v === true, category;
      if (v === 'refer') {
        msg('Referred to the third umpire.', 'info');
        await U2.replay('tv');
        await U.modal('Third umpire', tvFacts(a) + `<p class="big ${a.truthOut ? 'bad' : 'ok'}">${a.truthOut ? 'OUT' : 'NOT OUT'}</p>`, [{ id: 'ok', label: 'Continue', primary: true }]);
        final = a.truthOut; category = 'referred';
      } else {
        const out = v === true;
        lower('Your decision', a.type === 'lbw' ? 'LBW' : a.type === 'runout' ? 'Run out' : a.type === 'bowled' ? 'Bowled' : 'Caught', '', true, out ? 'out' : 'notout');
        const wrong = out !== a.truthOut, side = out ? bat() : bowl();
        const reviewable = ['lbw', 'caught', 'caughtBehind'].includes(a.type);
        if (reviewable && S.reviews[side] > 0 && Math.random() < (wrong ? 0.78 : 0.14)) {
          await U.modal(team(side).name + ' review', `<p>${esc(team(side).name)} ${out ? 'review the out decision' : 'review: they think it is out'}. The third umpire looks at the replays.</p>`, [{ id: 'ok', label: 'Roll the replay', primary: true }]);
          await U2.replay('tv');
          const overturn = wrong;
          await U.modal('Third umpire', tvFacts(a) + `<p class="big ${a.truthOut ? 'bad' : 'ok'}">${overturn ? 'Decision overturned: ' : 'Decision stands: '}${a.truthOut ? 'OUT' : 'NOT OUT'}</p>`, [{ id: 'ok', label: 'Continue', primary: true }]);
          if (!overturn) { S.reviews[side]--; msg(`${esc(team(side).short)} lose a review.`, 'info'); }
          else msg(`${esc(team(side).short)} keep their review. Your decision was overturned.`, 'bad');
          final = a.truthOut; category = overturn ? 'overturned' : (out === a.truthOut ? 'correct' : 'incorrect');
        } else category = wrong ? 'incorrect' : 'correct';
      }
      grade('decision', category === 'correct' || category === 'referred', category, a);
      S.appeal = null; S.state = 'ball'; paint();
      U2.decide(final);
    }

    // one judged call
    function grade(key, ok, category, a) {
      S.max++; if (ok) S.pts++;
      const over = Math.floor(S.ball / 6), inOver = S.ball % 6 + 1;
      if (!ok) S.errors.push({ inn: S.inn, over, inOver, key, category, made: a && a.made, correct: a && a.correct, why: a && a.why });
      if (key === 'decision') {
        const t = a.truthOut ? 'out' : 'not out';
        msg(`${ok ? 'Correct' : category === 'overturned' ? 'Overturned' : 'Wrong'}: the right decision was <b>${t}</b>. ${tvFacts(a).replace(/<[^>]+>/g, ' ').trim()}`, ok ? 'ok' : 'bad');
        if (!ok) S.errors[S.errors.length - 1].why = `Correct decision: ${t}.`;
      }
    }

    function ballEnd(e) {
      S.lastBall = e;
      S.state = 'signal'; banner('');
      if (S.appeal) S.appeal = null;
      paint();
      board(e.summary);
    }

    function signal() {
      const e = S.lastBall, t = e.truth, c = S.calls;
      const parts = [];
      const check = (key, made, truth, label) => {
        if (!made && !truth) return;
        const ok = made === truth;
        S.max++; if (ok) S.pts++;
        parts.push((ok ? 'Correct ' : made ? 'Wrong ' : 'Missed ') + label.toLowerCase());
        if (!ok) S.errors.push({ inn: S.inn, over: Math.floor(S.ball / 6), inOver: S.ball % 6 + 1, key, why: made ? `You signalled ${label.toLowerCase()}, but it was not one.` : `It was a ${label.toLowerCase()}${key === 'nb' ? ` (heel ${Math.abs(e.footCm).toFixed(1)} cm over the line)` : key === 'wide' ? ' (passed out of reach)' : ''}.` });
      };
      check('nb', c.nb, t.nb, 'No ball'); check('wide', c.wide, t.wide, 'Wide');
      check('four', c.four, t.four, 'Four'); check('six', c.six, t.six, 'Six');
      // the umpire's signal stands: extras are added as called
      if (c.nb) S.UMP.extra('nb'); else if (c.wide) S.UMP.extra('wide');
      const s = S.UMP.summary();
      const runs = /^(FOUR|SIX)/.test(e.why) ? (t.four ? 4 : 6) : e.runs;
      const chip = c.wide ? 'wd' : c.nb ? 'nb' : /^(Bowled|Caught|Run out|LBW)/.test(e.why) ? 'W' : String(Math.max(0, runs || 0));
      S.over.push(chip);
      if (!c.wide && !c.nb) S.ball++;
      // a dismissal: the next batter comes in at that end
      if (/^(Bowled|Caught|Run out|LBW)/.test(e.why) && e.summary.outEnd !== undefined) {
        const slot = e.summary.outEnd, name = S.slots[slot], row = S.cardRows.find(r => r.name === name);
        if (row) { const cd = e.summary.card[slot] || { r: 0, b: 0 }; row.r = cd.r; row.b = cd.b; row.out = e.why.replace(/!.*/, '').replace('LBW', 'lbw') + ' b ' + S.bowler; }
        const next = batters()[S.next++];
        if (next) S.slots[slot] = next;
      }
      const ok = parts.every(p => p.startsWith('Correct'));
      lower(`Over ${Math.floor((s.balls - (s.balls % 6 === 0 && !c.wide && !c.nb ? 1 : 0)) / 6) + 1} • ${e.why.replace(/\s*\(end of over\)/, '')}`, chip === 'W' ? 'Wicket' : c.wide ? 'Wide' : c.nb ? 'No ball' : runs === 4 ? 'Four' : runs === 6 ? 'Six' : runs ? runs + ' run' + (runs > 1 ? 's' : '') : 'Dot ball', parts.join(' • ') || 'Nothing to signal', ok, chip === 'W' ? 'out' : null);
      if (parts.length) msg(parts.join(' • '), ok ? 'ok' : 'bad');
      S.calls = { wide: false, nb: false, four: false, six: false };
      S.UMP.setNames(S.slots[0], S.slots[1], S.bowler);
      board(S.UMP.summary());
      S.state = 'between';
      paint();
      return { overDone: S.ball > 0 && S.ball % 6 === 0 && !c.wide && !c.nb };
    }

    async function go() {
      if (S.state === 'signal') {
        const r = signal();
        if (S.pendingOver) return inningsOver(S.pendingOver);
        if (S.state === 'over') return;
        if (r.overDone) await endOfOver();
        if (S.UMP.summary().phase === 'over') return;
        return queueBall();
      }
      if (S.state === 'between' || S.state === 'ready') return queueBall();
    }
    function queueBall() {
      S.state = 'waiting'; paint();
      const ph = S.UMP.summary().phase;
      if (ph === 'ready') { S.timer = setTimeout(bowlNow, 350); return; }
      S.waitingReady = true;
    }
    function bowlNow() {
      if (!document.querySelector('.wlive') || S.state === 'over') return;
      if (S.UMP.bowl()) { S.state = 'ball'; paint(); }
      else S.waitingReady = true;
    }

    async function endOfOver() {
      S.over = [];
      const s = S.UMP.summary();
      msg(`End of over ${s.balls / 6}. ${esc(team(bat()).short)} ${s.score}/${s.wickets}.`, 'info');
      pickBowler(); S.UMP.setNames(S.slots[0], S.slots[1], S.bowler);
      board(s);
      // rain: the chance in the setup is for the whole match
      const p = (cond.rain || 0) / 100 / (M.rules.overs * 2) * 2.2;
      if (Math.random() < p) {
        const heavy = Math.random() < 0.5;
        const v = await U.modal('Rain', `<p>${heavy ? 'Heavy rain is sweeping in. The surface is getting slippery and the bowlers cannot grip the ball.' : 'A light drizzle. The outfield is still firm and the ball is dry enough to grip.'}</p><p class="muted">Law 2.7: the umpires decide whether conditions are dangerous or unreasonable.</p>`, [{ id: 'on', label: 'Play on' }, { id: 'off', label: 'Take the players off', primary: true }]);
        const ok = (v === 'off') === heavy;
        S.max++; if (ok) S.pts++;
        if (!ok) S.errors.push({ inn: S.inn, over: s.balls / 6 - 1, inOver: 6, key: 'rain', why: heavy ? 'Heavy rain made conditions dangerous: the players should have come off.' : 'A light drizzle is not dangerous or unreasonable: play should have continued.' });
        msg(ok ? (heavy ? 'Right call: off for rain. Covers on, 20 minutes lost.' : 'Right call: play on through the drizzle.') : 'Wrong call on the rain.', ok ? 'ok' : 'bad');
        if (v === 'off') await U.modal('Rain delay', '<p>Covers on. After 20 minutes the rain clears, the groundstaff mop up and you inspect the pitch. Play resumes.</p>', [{ id: 'ok', label: 'Resume play', primary: true }]);
      }
      board(S.UMP.summary());
    }

    async function inningsOver(e) {
      if (S.state === 'signal' || S.state === 'appeal' || S.state === 'review') { S.pendingOver = e; return; }
      S.pendingOver = null;
      S.totals[S.inn] = e.score;
      S.state = 'over'; paint();
      const row = S.cardRows;
      S.slots.forEach((n, i) => { const r = row.find(x => x.name === n); if (r && e.card) { r.r = e.card[i].r; r.b = e.card[i].b; r.out = r.out || 'not out'; } });
      S.outs[S.inn] = row;
      if (S.inn === 0) {
        await U.modal('Innings break', `<p class="big">${esc(team(bat()).name)} ${e.score}/${e.wickets}</p><p>${esc(team(bowl()).name)} need ${e.score + 1} to win from ${M.rules.overs} overs.</p><p class="muted">Your calls so far: ${S.pts} of ${S.max} right.</p>`, [{ id: 'ok', label: 'Second innings', primary: true }]);
        S.inn = 1; startInnings();
        return;
      }
      finish(e);
    }

    function finish(e) {
      const a = S.totals[0], b = S.totals[1];
      const res = b > a ? `${team(S.order[1]).name} won by ${10 - e.wickets} wicket${10 - e.wickets === 1 ? '' : 's'}` : a > b ? `${team(S.order[0]).name} won by ${a - b} run${a - b === 1 ? '' : 's'}` : 'Match tied';
      const acc = S.max ? Math.round(S.pts / S.max * 100) : 100;
      const c = U.career(); c.push({ date: new Date().toISOString().slice(0, 10), match: M.home.short + ' v ' + M.away.short, result: res, law: acc, mgmt: '-', overall: acc, difficulty: M.difficulty, seed: M.seed }); U.store.set('career', c);
      teardown();
      const errs = S.errors.map(x => `<li class="bad"><b>Innings ${x.inn + 1}, over ${x.over + 1}, ball ${x.inOver}:</b> ${esc(x.why || x.key)}</li>`).join('');
      U.main(`<section class="panel report"><div class="eyebrow">Post-match report</div><h2>${esc(res)}</h2>
        <div class="scores"><div><b>${a}</b><span>${esc(team(S.order[0]).name)}</span></div><div><b>${b}</b><span>${esc(team(S.order[1]).name)}</span></div><div><b>${acc}%</b><span>Your calls right (${S.pts} of ${S.max})</span></div></div>
        ${errs ? `<h3>Calls to look at (${S.errors.length})</h3><ul class="grade">${errs}</ul>` : '<p class="ok">A clean match: every call right.</p>'}
        <div class="row"><button class="btn primary" id="bHome">Home</button></div></section>`);
      $('#bHome').onclick = U.home;
    }

    paint();
  };
})();
