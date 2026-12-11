/* Decision 11 — the application: screens, the live umpiring loop, inspections, the third umpire,
 * the scorebook, the report, the academy, iconic incidents, career and the hidden QA panel.
 */
(function () {
  'use strict';
  const D11 = window.D11, HE = window.HE;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('d11.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('d11.' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
    del(k) { try { localStorage.removeItem('d11.' + k); } catch (e) { /* ignore */ } }
  };
  const reduced = () => App.settings.reducedMotion || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  const App = window.D11App = {
    G: null, world: null, raf: 0, state: 'idle', calls: {}, P: null, entry: null, queue: [], speed: 1,
    settings: Object.assign({ difficulty: 'professional', mode: 'default', speed: 1, audio: true, trail: false, realPace: false, reducedMotion: false, commentaryUrl: '', labels: true }, store.get('settings', {})),
    dev: /[?&]dev=1/.test(location.search)
  };
  HE.audioOn = App.settings.audio;

  function main(html) { const m = $('#app'); m.innerHTML = html; m.scrollTop = 0; window.scrollTo(0, 0); return m; }
  function stopLoop() { cancelAnimationFrame(App.raf); App.raf = 0; }
  function teamName(side) { return App.G.M.squads[side].team.name; }

  // =============================================================================================
  // Modal
  // =============================================================================================
  function modal(title, body, buttons, opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const wrap = document.createElement('div');
      wrap.className = 'modal-wrap';
      wrap.innerHTML = '<div class="modal' + (opts.wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><h2>' + esc(title) + '</h2><div class="modal-body">' + body + '</div><div class="modal-btns"></div></div>';
      const bb = $('.modal-btns', wrap);
      (buttons || [{ id: 'ok', label: 'OK', primary: true }]).forEach(b => {
        const el = document.createElement('button');
        el.textContent = b.label; el.className = 'btn' + (b.primary ? ' primary' : '');
        el.onclick = () => { const v = b.collect ? b.collect(wrap) : b.id; if (v === false) return; wrap.remove(); resolve(v); };
        bb.appendChild(el);
      });
      wrap._resolve = v => { wrap.remove(); resolve(v); };
      document.body.appendChild(wrap);
      if (opts.onOpen) opts.onOpen(wrap);
      const first = $('.modal-btns .primary', wrap) || $('.modal-btns button', wrap);
      if (first) first.focus();
    });
  }
  App.modal = modal;

  function toast(text, kind) {
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 2600);
  }

  // =============================================================================================
  // Home
  // =============================================================================================
  function career() { return store.get('career', []); }
  function reputation() {
    const c = career();
    if (!c.length) return { tier: 'Club panel', avg: null, n: 0 };
    const recent = c.slice(-8);
    const avg = Math.round(recent.reduce((s, m) => s + m.overall, 0) / recent.length);
    const tier = c.length >= 6 && avg >= 82 ? 'International panel' : c.length >= 3 && avg >= 70 ? 'Domestic panel' : 'Club panel';
    return { tier, avg, n: c.length };
  }

  // Line icons (Lucide style, inline so there is no dependency)
  const ICONS = {
    ball: '<circle cx="12" cy="12" r="9"/><path d="M7 5.5c2 2 2 11 0 13M17 5.5c-2 2-2 11 0 13"/>',
    ruler: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>',
    hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
    play: '<path d="m6 3 14 9-14 9V3z"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    school: '<path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
    book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'
  };
  const icon = (n, size) => `<svg class="ico" width="${size || 18}" height="${size || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

  function home() {
    stopLoop();
    App.state = 'idle';
    const saved = store.get('save', null);
    const rep = reputation();
    main(`
      <section class="home">
        <div class="hero">
          <div class="eyebrow">Cricket umpire simulator • T20 international</div>
          <h1>Decision <span>11</span></h1>
          <p class="tag">Stand in the middle. You are the umpire for a full T20: the toss, every ball, every appeal, every signal to the scorers, and the scorebook you sign at the end.</p>
          <div class="hero-btns">
            <button class="btn primary big" id="bNew">New match</button>
            ${saved ? '<button class="btn big" id="bResume">Resume match</button>' : ''}
          </div>
          <div class="fixture"><div class="side-t"><div class="flagdot" style="background:linear-gradient(135deg,#007a4d 0 50%,#ffb81c 50% 100%)"></div><b>South Africa</b><span>Newlands</span></div><div class="vs">V</div><div class="side-t"><div class="flagdot" style="background:linear-gradient(135deg,#e8b400 0 50%,#1f6b3a 50% 100%)"></div><b>Australia</b><span>T20 • 20 overs</span></div></div>
          <p class="rep">${esc(rep.tier)}${rep.avg != null ? ' • reputation ' + rep.avg + ' over ' + rep.n + ' match' + (rep.n === 1 ? '' : 'es') : ' • no matches yet'}</p>
        </div>
        <div class="cards">
          <button class="card" data-go="academy"><span class="ki">${icon('school', 20)}</span><h3>Umpire Academy</h3><p>Drills for no balls, wides, LBW, run outs, boundary catches and field restrictions, plus a Laws exam.</p></button>
          <button class="card" data-go="iconic"><span class="ki">${icon('history', 20)}</span><h3>Iconic Incidents</h3><p>Famous moments judged under the rules of the day, then replayed under today’s Laws.</p></button>
          <button class="card" data-go="laws"><span class="ki">${icon('book', 20)}</span><h3>Laws lookup</h3><p>Search the Laws and the T20I playing conditions in plain words.</p></button>
          <button class="card" data-go="career"><span class="ki">${icon('trophy', 20)}</span><h3>Career</h3><p>Your matches, scores and panel.</p></button>
          <button class="card" data-go="settings"><span class="ki">${icon('sliders', 20)}</span><h3>Settings</h3><p>Difficulty, speed, audio, visual aids and commentary.</p></button>
          ${App.dev ? '<button class="card dev" data-go="dev"><span class="ki">' + icon('wrench', 20) + '</span><h3>Developer QA</h3><p>Run the test suite, force incidents, compare the scorebook with the engine.</p></button>' : ''}
        </div>
        <p class="fine">Fictional teams and players. Rules: ${esc(D11.defaultRules().name)} (${esc(D11.defaultRules().edition)}) and the MCC Laws of Cricket, 2026 edition.</p>
      </section>`);
    $('#bNew').onclick = setup;
    if ($('#bResume')) $('#bResume').onclick = resume;
    $$('[data-go]').forEach(b => b.onclick = () => ({ academy, iconic, laws: lawsPage, career: careerPage, settings: settingsPage, dev: devPage })[b.dataset.go]());
  }

  // =============================================================================================
  // Setup
  // =============================================================================================
  function setup() {
    const opt = t => `<option value="${t.id}">${esc(t.name)}</option>`;
    const teams = `<optgroup label="International">${D11.TEAMS.filter(t => t.country).map(opt).join('')}</optgroup><optgroup label="League (fictional)">${D11.TEAMS.filter(t => !t.country).map(opt).join('')}</optgroup>`;
    const venues = D11.VENUES.map(v => `<option value="${v.id}">${esc(v.name)} (${esc(v.city)})</option>`).join('');
    main(`
      <section class="panel setup">
        <h2>New match</h2>
        <div class="grid2">
          <label>Home side<select id="sHome">${teams}</select></label>
          <label>Visiting side<select id="sAway">${teams}</select></label>
          <label>Venue<select id="sVenue"><option value="">Home side’s ground</option>${venues}</select></label>
          <label>Difficulty<select id="sDiff">
            <option value="beginner">Beginner: assisted field map, one replay from your position</option>
            <option value="professional">Professional: no replays, no counts</option>
            <option value="elite">Elite: closer margins, sharper colleague</option></select></label>
          <label>Mode<select id="sMode">
            <option value="default">Default: every ball, at the game’s pace</option>
            <option value="skip">Skip: only balls that may need you (decided by you, never for you)</option></select></label>
          <label>Format<select id="sOvers"><option value="20">T20: 20 overs a side</option><option value="10">T10: 10 overs a side</option><option value="5">Short match: 5 overs a side</option><option value="2">Quick match: 2 overs a side</option></select></label>
          <label>Match seed<input id="sSeed" type="number" placeholder="random"></label>
        </div>
        <h3 class="sub">Conditions</h3>
        <div class="grid2">
          <label>Start time<select id="sLight"><option value="day">Day match</option><option value="twilight">Day/night (starts in daylight)</option><option value="night">Night match under lights</option></select></label>
          <label>Weather<select id="sWeather"><option value="clear">Sunny and clear</option><option value="overcast">Overcast</option><option value="humid">Hot and humid (dew later)</option></select></label>
          <label>Pitch<select id="sPitch"><option value="">The ground’s usual pitch</option><option value="flat">Flat, good for batting</option><option value="green">Green, helps seam</option><option value="dry">Dry, will turn</option><option value="dusty">Dusty, worn</option></select></label>
          <label>Chance of rain <output id="sRainOut">20%</output><input id="sRain" type="range" min="0" max="100" step="5" value="20"></label>
        </div>
        <p class="note">Difficulty changes how hard it is to see and manage the match. It never changes the Laws.</p>
        <div class="row"><button class="btn" id="bBack">Back</button><button class="btn primary" id="bGo">Go to the ground</button></div>
      </section>`);
    $('#sHome').value = 'rsa'; $('#sAway').value = 'aus';
    $('#sRain').oninput = () => { $('#sRainOut').textContent = $('#sRain').value + '%'; };
    const lightFor = () => { const v = D11.VENUES.find(x => x.id === ($('#sVenue').value || (D11.TEAMS.find(t => t.id === $('#sHome').value) || {}).home)); $('#sLight').value = v && v.lights ? 'night' : 'day'; };
    $('#sVenue').onchange = lightFor; $('#sHome').addEventListener('change', lightFor); lightFor();
    $('#sDiff').value = App.settings.difficulty;
    $('#sMode').value = App.settings.mode;
    $('#bBack').onclick = home;
    $('#bGo').onclick = () => {
      const home_ = $('#sHome').value, away = $('#sAway').value;
      if (home_ === away) { toast('Pick two different sides.', 'bad'); return; }
      const seed = +$('#sSeed').value || (Math.random() * 4294967295) >>> 0;
      const conditions = { light: $('#sLight').value, weather: $('#sWeather').value, pitch: $('#sPitch').value || null, rain: +$('#sRain').value };
      const s = { seed, home: home_, away, venue: $('#sVenue').value || null, difficulty: $('#sDiff').value, mode: $('#sMode').value, overs: +$('#sOvers').value, conditions };
      App.G = new D11.Game(s);
      const M = App.G.M;
      if (conditions.pitch && D11.PITCH[conditions.pitch]) { M.pitch = Object.assign({ type: conditions.pitch }, D11.PITCH[conditions.pitch]); M.prematch = D11.prematchTruth(M); }
      M.weather.cloud = { clear: 8, overcast: 88, humid: 35 }[conditions.weather];
      M.weather.temp = conditions.weather === 'humid' ? Math.max(M.weather.temp, 31) : M.weather.temp;
      M.weather.rainRisk = conditions.rain >= 30;
      M.weather.light = conditions.light === 'day' ? 'natural' : 'floodlit';
      App.G.mode = s.mode;
      prematch();
    };
  }

  // =============================================================================================
  // Pre-match: inspections and administration
  // Nothing is marked here: what you record goes in your notebook, and how you did is in the
  // post-match report.
  // =============================================================================================
  // Bat makers and models, and the match-ball maker by host country (names only, no logos)
  const BAT_MODELS = [['Gray-Nicolls', 'Legend', '#14213d', '#e63946'], ['Gunn & Moore', 'Diamond', '#0b3d2e', '#f4c430'], ['Kookaburra', 'Ghost', '#111111', '#e9ecef'],
    ['SS', 'Ton', '#7a1020', '#f4f1ea'], ['New Balance', 'TC 1260', '#1d1d1f', '#e03a3e'], ['SG', 'Sunny Tonny', '#0d47a1', '#ffd54d'], ['MRF', 'Genius', '#c62828', '#ffffff'], ['Spartan', 'CG Authority', '#212121', '#ffb300']];
  const batModel = owner => { let h = 0; for (const c of owner) h = (h * 33 + c.charCodeAt(0)) >>> 0; return BAT_MODELS[h % BAT_MODELS.length]; };
  const ballMaker = M => ({ eng: 'Dukes', ind: 'SG' }[M.home.id] || 'Kookaburra');
  const BALL_NAME = { Dukes: 'Dukes white ball', SG: 'SG white ball', Kookaburra: 'Kookaburra Turf White' };
  const PM_STEPS = [
    { id: 'pitch', t: 'Pitch and creases', d: 'Tape the creases at both ends, check the stumps, read the moisture meter.' },
    { id: 'ground', t: 'Boundary and outfield', d: 'Wheel the boundary and walk the outfield for anything dangerous.' },
    { id: 'balls', t: 'Match balls', d: 'Pick a ball for each innings from the box of 12.' },
    { id: 'bats', t: 'Bats', d: 'Pass the openers’ bats through the gauge.' },
    { id: 'sheets', t: 'Team sheets', d: 'Check each side has nominated eleven, a captain and a keeper.' },
    { id: 'light', t: 'Light and timings', d: 'Light meter, interval and over-rate schedule.' }
  ];

  function prematch() {
    const G = App.G, M = G.M, T = M.prematch;
    const note = {};           // what you have recorded, step by step (neutral)
    const done = {};
    const form = { creases: {}, balls: {}, bats: [], sheets: {}, matchBalls: [null, null] };
    main(`
      <section class="page prematch">
        <header class="page-head">
          <div><div class="eyebrow">Before the match</div><h1>${esc(M.venue.name)}</h1>
            <p class="lede">You and ${esc(M.officials.partner)} arrive two hours early. Work through the checklist and record what you find. Nothing is marked now: you’ll see how you did in the post-match report.</p></div>
          <div class="chips"><span class="chip">${esc(M.home.name)} v ${esc(M.away.name)}</span><span class="chip">${M.weather.temp}°C • ${M.weather.cloud}% cloud</span><span class="chip">${M.weather.light === 'floodlit' ? 'Under lights' : 'Day match'}</span><span class="chip">${esc(M.pitch.type)} pitch</span><span class="chip">Rain ${G.setup.conditions ? G.setup.conditions.rain : (M.weather.rainRisk ? 40 : 10)}%</span></div>
        </header>
        <div class="pm-grid">
          <nav class="pm-steps" aria-label="Checklist">${PM_STEPS.map((s, i) => `<button class="pm-step ${i ? '' : 'on'}" data-step="${i}"><span class="pm-dot" id="dot${i}"></span><span><b>${s.t}</b><small>${s.d}</small></span></button>`).join('')}</nav>
          <div class="pm-main">${PM_STEPS.map((s, i) => `<div class="pm-pane ${i ? 'hidden' : ''}" data-pane="${i}"></div>`).join('')}</div>
          <aside class="pm-side"><div class="notebook"><h3>Your notebook</h3><ol id="nb"></ol><p class="muted small" id="nbEmpty">Nothing recorded yet.</p></div>
            <div class="lawcard" id="lawCard"></div></aside>
        </div>
        <div class="page-foot"><button class="btn" id="bBack">Back</button><button class="btn primary" id="bDone">Finish inspections and go to the toss</button></div>
      </section>`);
    const pane = i => $('.pm-pane[data-pane="' + i + '"]');
    const LAWCARDS = [
      '<h4>Laws 7 and 8</h4><ul><li>Popping crease: back edge <b>1.22 m</b> in front of the line of the stumps.</li><li>Return creases: inside edge <b>1.32 m</b> either side of the middle stump.</li><li>Stumps: <b>71.12 cm</b> above the ground; wicket 22.86 cm wide.</li></ul>',
      '<h4>Law 19 and playing conditions</h4><ul><li>Boundary at least <b>59.43 m</b> (65 yd) and at most <b>82.29 m</b> (90 yd) from the centre of the pitch.</li><li>Law 2.7: the umpires decide if the ground is fit and safe.</li></ul>',
      '<h4>Law 4: the ball</h4><ul><li>Mass <b>155.9–163 g</b>.</li><li>Circumference <b>22.4–22.9 cm</b>: it must <b>not</b> pass through the small ring and <b>must</b> pass through the large ring.</li><li>Seam intact. One new ball at the start of each innings.</li></ul>',
      '<h4>Law 5 and Appendix B: the bat</h4><ul><li>Blade made of wood.</li><li>Length ≤ 96.52 cm, width ≤ 10.8 cm, depth ≤ 6.7 cm, edges ≤ 4.0 cm.</li><li>It must pass right through the bat gauge.</li></ul>',
      '<h4>Law 1.2</h4><ul><li>Each captain nominates eleven players in writing before the toss, including the captain and a wicket-keeper.</li><li>No changes after nomination without the other captain’s consent.</li></ul>',
      '<h4>Law 2.7 and playing conditions</h4><ul><li>The umpires alone decide whether conditions are fit.</li><li>Under lights, compare the meter with the ground’s benchmark.</li><li>Innings interval: as agreed in the playing conditions.</li></ul>'
    ];
    const showStep = i => {
      $$('.pm-step').forEach(b => b.classList.toggle('on', +b.dataset.step === i));
      $$('.pm-pane').forEach(p => p.classList.toggle('hidden', +p.dataset.pane !== i));
      $('#lawCard').innerHTML = LAWCARDS[i];
    };
    $$('.pm-step').forEach(b => b.onclick = () => showStep(+b.dataset.step));
    const record = (key, step, text) => {
      note[key] = { step, text };
      $('#nb').innerHTML = Object.values(note).map(n => `<li>${esc(n.text)}</li>`).join('');
      $('#nbEmpty').classList.toggle('hidden', Object.keys(note).length > 0);
      done[step] = done[step] || new Set(); done[step].add(key);
      const need = [2, 2, 2, T.bats.length, 2, 1][step];
      const el = $('#dot' + step); if (el) el.className = 'pm-dot ' + (done[step].size >= need ? 'done' : 'part');
    };
    // a two-choice decision with a neutral note of what happens next
    const choice = (key, step, a, b, onPick) => `<div class="choice" data-k="${key}" data-step="${step}"><button data-v="${a[0]}">${esc(a[1])}</button><button data-v="${b[0]}">${esc(b[1])}</button></div><p class="consequence" id="cq-${key}"></p>`;
    const bindChoices = (root, handlers) => $$('.choice', root).forEach(c => $$('button', c).forEach(btn => btn.onclick = () => {
      $$('button', c).forEach(x => x.classList.toggle('on', x === btn));
      c.dataset.val = btn.dataset.v;
      const h = handlers[c.dataset.k] || handlers['*'];
      const txt = h(btn.dataset.v, c.dataset.k);
      $('#cq-' + c.dataset.k).textContent = txt.cq;
      record(c.dataset.k, +c.dataset.step, txt.note);
    }));
    const val = k => { const c = $('.choice[data-k="' + k + '"]'); return c ? c.dataset.val : undefined; };

    // ---------- 1. pitch and creases ----------
    pane(0).innerHTML = `
      <h2>Pitch and creases</h2>
      <p class="muted">Lay the steel tape from the line of the stumps. Read it yourself where the paint crosses the tape: the Law measures to the <b>back edge</b> of the popping crease and the <b>inside edge</b> of the return crease.</p>
      <div class="card"><div class="card-h"><h3>Moisture meter</h3><span class="muted small">What it’s for</span></div>
        <p class="small">The probe reads how much water is in the top of the pitch, from 0 (bone dry) to 1 (saturated). It does not make the pitch fit or unfit on its own; it tells you how it is likely to play and gives you a baseline. If rain comes later you compare against it, together with the thumb test. Above about 0.7 expect seam movement and some uneven bounce early; very different ends are worth noting in your report.</p>
        <div class="meters">${['A', 'B'].map(e => `<div><canvas class="dialCv" id="moist${e}" width="200" height="120"></canvas><button class="btn small" data-moist="${e}">Probe end ${e}</button></div>`).join('')}</div>
      </div>
      <div class="ends">${['A', 'B'].map(e => `<div class="card end">
        <div class="card-h"><h3>End ${e}</h3><span class="muted small">${e === 'A' ? 'Pavilion end' : 'Sight-screen end'}</span></div>
        <canvas class="creaseCv" data-end="${e}" width="520" height="250"></canvas>
        <div class="tools"><button class="btn small" data-tape="${e}:popping">Tape: popping crease</button><button class="btn small" data-tape="${e}:return">Tape: return crease</button><button class="btn small" data-tape="${e}:stumps">Rule: stump height</button></div>
        <canvas class="tapeCv" id="tape${e}" width="520" height="110"></canvas>
        <p class="small muted" id="tapeNote${e}">Choose a measurement. The close-up shows the tape where the line crosses it.</p>
        ${choice('crease-' + e, 0, ['ok', 'Correctly marked'], ['fault', 'Have it re-marked'])}
      </div>`).join('')}</div>
`;
    $$('.creaseCv').forEach(cv => drawCrease(cv, T.crease[cv.dataset.end], null));
    $$('.tapeCv').forEach(cv => drawTape(cv, null));
    $$('[data-tape]').forEach(b => b.onclick = () => {
      const [e, what] = b.dataset.tape.split(':'), c = T.crease[e];
      drawCrease($('.creaseCv[data-end="' + e + '"]'), c, what);
      const v = what === 'popping' ? c.popping * 100 : what === 'return' ? c.returnHalf * 100 : c.stumpHeight;
      drawTape($('#tape' + e), { v, what });
      $('#tapeNote' + e).textContent = what === 'stumps' ? 'Rule held against the middle stump: read where the top of the stump meets the rule.' : what === 'popping' ? 'Tape from the line of the stumps: read where the back edge of the white line crosses it.' : 'Tape from the middle stump line: read where the inside edge of the return crease crosses it.';
      record('tape-' + e + what, 0, 'Measured the ' + (what === 'stumps' ? 'stump height' : what + ' crease') + ' at end ' + e + '.');
    });
    $$('[data-moist]').forEach(b => b.onclick = () => { const e = b.dataset.moist, m = e === 'A' ? T.pitch.moistureEndA : T.pitch.moistureEndB; animateDial($('#moist' + e), m, 'moisture', e); record('moist' + e, 0, 'Moisture end ' + e + ': ' + m.toFixed(1) + ' / 1.'); });
    $$('.dialCv').forEach(cv => drawDial(cv, 0, 'moisture', cv.id.slice(-1), true));

    // ---------- 2. boundary and outfield ----------
    pane(1).innerHTML = `
      <h2>Boundary and outfield</h2>
      <div class="split">
        <div class="card"><div class="card-h"><h3>Measuring wheel</h3><span class="muted small">Tap anywhere on the rope</span></div>
          <canvas id="groundCv" width="520" height="460" class="tap"></canvas>
          <ol class="readlist" id="ropeList"></ol>
          ${choice('boundary', 1, ['ok', 'Boundary is within limits'], ['fault', 'Have the rope moved'])}</div>
        <div class="card"><div class="card-h"><h3>Walk the outfield</h3></div>
          <p class="small muted">Walk a lap inside the rope: sprinkler covers, rope fixings, sight-screens, advertising boards, anything on the playing area.</p>
          <button class="btn" id="bGround">Walk the outfield</button>
          <ul class="checks" id="groundList"></ul>
          ${choice('hazard', 1, ['ok', 'Nothing to fix'], ['fault', 'Get it fixed before play'])}</div>
      </div>`;
    const taps = [];
    const gcv = $('#groundCv');
    drawGround(gcv, M, T, taps);
    gcv.onclick = ev => {
      const r = gcv.getBoundingClientRect(), x = (ev.clientX - r.left) * gcv.width / r.width, y = (ev.clientY - r.top) * gcv.height / r.height;
      const m = ropeAt(gcv, M, T, x, y); if (!m) return;
      taps.push(m); if (taps.length > 8) taps.shift();
      drawGround(gcv, M, T, taps);
      $('#ropeList').innerHTML = taps.map(t => `<li><b>${t.d.toFixed(1)} m</b> <span class="muted">${esc(t.where)}</span></li>`).join('');
      record('rope' + taps.length, 1, 'Wheeled the rope: ' + t2(m.d) + ' m at ' + m.where + '.');
    };
    const t2 = x => x.toFixed(1);
    $('#bGround').onclick = () => {
      // walk a lap just inside the rope; each check comes up as you reach it
      const items = [['Sprinkler covers', 0.55], ['Rope fixings', 1.9], ['Sight-screens', Math.PI * 1.5], ['Advertising boards', 3.4], ['Playing area', 5.4]];
      const hz = T.pitch.hazard || '';
      const bad = hz.includes('sprinkler') ? 0 : hz.includes('rope') ? 1 : hz.includes('sightscreen') ? 2 : -1;
      const list = $('#groundList'), btn = $('#bGround');
      list.innerHTML = ''; btn.disabled = true;
      const k = groundScale(gcv, M, T), cx = gcv.width / 2, cy = gcv.height / 2, start = performance.now(), dur = reduced() ? 600 : 7000;
      const shown = new Set();
      const frame = now => {
        if (!document.body.contains(gcv)) return;
        const f = Math.min(1, (now - start) / dur), a = -Math.PI / 2 + f * Math.PI * 2;
        drawGround(gcv, M, T, taps);
        const g = gcv.getContext('2d');
        // the path walked so far
        g.strokeStyle = 'rgba(198,243,107,.85)'; g.lineWidth = 3; g.setLineDash([2, 6]); g.beginPath();
        for (let i = 0; i <= 120 * f; i++) { const b = -Math.PI / 2 + i / 120 * Math.PI * 2, r = (ropeR(M, T, b) - 4) * k; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(b) * r, cy + Math.sin(b) * r); }
        g.stroke(); g.setLineDash([]);
        // you, walking
        const r = (ropeR(M, T, a) - 4) * k, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r, step = Math.sin(now / 90) * 2;
        g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x + 2, y + 9, 7, 3, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#101923'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3 + step, y + 8); g.moveTo(x, y); g.lineTo(x + 3 - step, y + 8); g.stroke();
        g.fillStyle = '#f1f0e9'; g.fillRect(x - 4, y - 9, 8, 10);
        g.fillStyle = '#101923'; g.beginPath(); g.arc(x, y - 12, 3.6, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#f1f0e9'; g.beginPath(); g.ellipse(x, y - 14.5, 6, 2.2, 0, 0, Math.PI * 2); g.fill();     // the umpire's hat
        items.forEach(([t, at], i) => {
          const walked = ((a + Math.PI / 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), want = ((at + Math.PI / 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
          if (!shown.has(i) && (walked >= want || f >= 1)) {
            shown.add(i);
            const li = document.createElement('li'); li.className = i === bad ? 'warn' : 'okk'; li.textContent = t + (i === bad ? ': ' + hz : ''); list.appendChild(li);
          }
          if (shown.has(i)) { const rr = (ropeR(M, T, at) - 9) * k; g.fillStyle = i === bad ? '#E45B61' : '#64C995'; g.beginPath(); g.arc(cx + Math.cos(at) * rr, cy + Math.sin(at) * rr, 4.5, 0, Math.PI * 2); g.fill(); }
        });
        if (f < 1) requestAnimationFrame(frame);
        else { btn.disabled = false; btn.textContent = 'Walk it again'; record('walk', 1, 'Walked the outfield.'); }
      };
      requestAnimationFrame(frame);
    };

    // ---------- 3. match balls ----------
    pane(2).innerHTML = `
      <h2>Match balls</h2>
      <p class="muted">The manufacturer’s box holds 12 new balls, all <b>${esc(BALL_NAME[ballMaker(M)])}</b>. Inspect as many as you need, then choose one ball for each innings. Choose carefully: once chosen, it goes into your pocket.</p>
      <div class="split balls-split">
        <div class="card"><div class="card-h"><h3>The box</h3><span class="muted small">Tap a ball to inspect it</span></div><div class="ballbox" id="ballBox">${T.balls.map(b => `<button class="bslot" data-b="${b.id}"><canvas width="84" height="84"></canvas><span>${b.id}</span><small>${esc(ballMaker(M))}</small></button>`).join('')}</div>
          <div class="picks"><div class="pick" id="pick0"><span>Innings 1</span><b>—</b></div><div class="pick" id="pick1"><span>Innings 2</span><b>—</b></div></div></div>
        <div class="card" id="ballBench"><div class="card-h"><h3>Inspection bench</h3></div><p class="muted">Pick a ball from the box.</p></div>
      </div>`;
    $$('.bslot').forEach(s => drawBallCv($('canvas', s), { white: true, shine: 1, scuffs: 0, seam: 1, overs: 0, seed: s.dataset.b.length + +s.dataset.b.slice(1) }, 0.5, { tilt: 0.2 }));
    const bench = id => {
      const bl = T.balls.find(x => x.id === id);
      $$('.bslot').forEach(x => x.classList.toggle('on', x.dataset.b === id));
      const st = { mass: null, rings: null, seam: null };
      $('#ballBench').innerHTML = `<div class="card-h"><h3>Ball ${esc(bl.id)} <span class="muted">• ${esc(BALL_NAME[ballMaker(M)])}</span></h3><span class="muted small">Drag the ball to turn it</span></div>
        <div class="bench"><canvas id="benchBall" width="240" height="240" class="grab"></canvas>
          <div class="benchtools">
            <button class="btn small" id="tScale">Weigh on the scale</button><div class="readout" id="rScale">— g</div>
            <button class="btn small" id="tRings">Ring gauges</button><div class="readout" id="rRings">—</div>
            <button class="btn small" id="tSeam">Check the seam</button><div class="readout" id="rSeam">—</div>
          </div></div>
        <div class="row left"><button class="btn" data-use="0">Use for innings 1</button><button class="btn" data-use="1">Use for innings 2</button></div>`;
      const bc = { white: true, shine: 1, scuffs: 0, seam: 1, overs: 0, seamSplit: bl.seam !== 'proud' };
      spinnable($('#benchBall'), bc);
      $('#tScale').onclick = () => { animateNumber($('#rScale'), 140, bl.mass, ' g', 1); record('w' + id, 2, 'Weighed ' + id + '.'); };
      $('#tRings').onclick = () => {
        const small = bl.circ < D11.SPEC.ball.circMin, big = bl.circ > D11.SPEC.ball.circMax;
        $('#rRings').innerHTML = `Small ring (22.4 cm): <b>${small ? 'drops through' : 'does not pass'}</b><br>Large ring (22.9 cm): <b>${big ? 'will not go through' : 'passes through'}</b>`;
        record('r' + id, 2, 'Ring-gauged ' + id + '.');
      };
      $('#tSeam').onclick = () => { bc.seamZoom = true; $('#rSeam').textContent = bl.seam === 'proud' ? 'Stitching tight and even all round.' : 'Look closely at the stitching.'; record('s' + id, 2, 'Checked the seam of ' + id + '.'); };
      $$('[data-use]', $('#ballBench')).forEach(b => b.onclick = () => {
        const k = +b.dataset.use;
        if (form.matchBalls[1 - k] === id) { toast('That ball is already chosen for the other innings.', 'bad'); return; }
        form.matchBalls[k] = id;
        $('#pick' + k + ' b').textContent = id;
        $$('.bslot').forEach(x => x.classList.toggle('chosen', form.matchBalls.includes(x.dataset.b)));
        record('pick' + k, 2, 'Chose ' + id + ' for innings ' + (k + 1) + '.');
      });
    };
    $$('.bslot').forEach(s => s.onclick = () => bench(s.dataset.b));

    // ---------- 4. bats ----------
    pane(3).innerHTML = `
      <h2>Bats</h2>
      <p class="muted">The openers bring their bats to the umpires’ room. Slide the gauge from the toe up the blade. A legal bat passes right through to the shoulder.</p>
      <div class="bats">${T.bats.map((b, i) => `<div class="card bat"><div class="card-h"><h3>${esc(b.owner)}</h3><span class="muted small">${esc(b.team)} • ${esc(batModel(b.owner).slice(0, 2).join(' '))}</span></div>
        <canvas class="batCv" data-bat="${i}" width="520" height="120"></canvas>
        <label class="slider">Gauge position<input type="range" min="0" max="100" value="0" data-gauge="${i}"></label>
        <p class="small" id="g${i}">The gauge is at the toe.</p>
        ${choice('bat-' + i, 3, ['legal', 'Bat is legal'], ['illegal', 'Not allowed'])}</div>`).join('')}</div>`;
    $$('.batCv').forEach(cv => drawBat(cv, T.bats[+cv.dataset.bat], 0));
    $$('[data-gauge]').forEach(r => r.oninput = () => {
      const i = +r.dataset.gauge, bt = T.bats[i];
      const stop = bt.gauge ? 100 : 46 + (i * 7) % 20;
      if (+r.value > stop) r.value = stop;
      drawBat($('.batCv[data-bat="' + i + '"]'), bt, +r.value);
      $('#g' + i).textContent = +r.value >= 100 ? 'The gauge has passed right through to the shoulder.' : +r.value === stop && !bt.gauge ? 'The gauge has jammed on the blade and won’t go any further.' : 'Keep sliding…';
      if (+r.value >= stop) record('gauge' + i, 3, 'Gauged ' + bt.owner + '’s bat.');
    });

    // ---------- 5. team sheets ----------
    const sheet = side => { const ts = D11.teamSheet(G, side); return `<div class="paper"><div class="paper-h" style="--tc:${esc(ts.team.colour)}">${esc(ts.team.name)}</div><ol>${ts.players.map(p => `<li>${esc(p.name)}${p.c ? ' <b>(c)</b>' : ''}${p.wk ? ' <b>(wk)</b>' : ''}</li>`).join('')}</ol>
      ${choice('sheet-' + side, 4, ['ok', 'Sheet is correct'], ['fault', 'Hand it back'])}</div>`; };
    pane(4).innerHTML = `<h2>Team sheets</h2><p class="muted">The captains hand in their sides. Count the names and look for the captain and the wicket-keeper.</p><div class="papers">${sheet('home')}${sheet('away')}</div>`;

    // ---------- 6. light and timings ----------
    pane(5).innerHTML = `<h2>Light and timings</h2>
      <div class="split"><div class="card"><div class="card-h"><h3>Light meter</h3><span class="muted small">Benchmark ${M.venue.lights ? 1400 : 900} lux</span></div>
        <canvas class="dialCv" id="luxCv" width="260" height="150"></canvas><button class="btn small" id="bLux">Take a reading</button>
        ${choice('light', 5, ['fit', 'Light is fit for play'], ['unfit', 'Not fit for play'])}</div>
      <div class="card"><div class="card-h"><h3>Timings</h3></div>
        <label>Interval between innings (minutes)<select id="pmInterval"><option>10</option><option>15</option><option>20</option><option>30</option></select></label>
        <p class="small muted">Over rate: the fielding side must be in position to bowl the first ball of the final over within ${M.rules.inningsMinutes} minutes, or only four fielders may be outside the circle in that over (PC 13.8). Stop clock between overs: 60 s.</p>
        <p class="small muted">Weather: ${M.weather.temp}°C, ${M.weather.cloud}% cloud${M.weather.rainRisk ? ', showers possible' : ''}.</p></div></div>`;
    drawDial($('#luxCv'), 0, 'lux', '', true);
    $('#bLux').onclick = () => { animateDial($('#luxCv'), T.light.lux, 'lux', ''); record('lux', 5, 'Light meter: ' + T.light.lux + ' lux.'); };
    $('#pmInterval').onchange = () => record('interval', 5, 'Interval agreed: ' + $('#pmInterval').value + ' minutes.');

    bindChoices(document, {
      '*': (v, k) => {
        if (k.startsWith('crease-')) { const e = k.slice(-1); return v === 'ok' ? { cq: 'You note end ' + e + ' as correctly marked.', note: 'End ' + e + ': correctly marked.' } : { cq: 'You ask the groundstaff to re-mark end ' + e + ' with the template and reset the stumps. They’ll have it done before the toss.', note: 'End ' + e + ': asked for it to be re-marked.' }; }
        if (k === 'boundary') return v === 'ok' ? { cq: 'You note the boundary as within limits.', note: 'Boundary: within limits.' } : { cq: 'You ask the groundstaff to move the rope so it is at least 59.43 m from the pitch all the way round, and re-wheel it with them.', note: 'Boundary: asked for the rope to be moved.' };
        if (k === 'hazard') return v === 'ok' ? { cq: 'Nothing for the groundstaff to do.', note: 'Outfield: nothing to fix.' } : { cq: 'You show the head groundsman and ask for it to be put right before play.', note: 'Outfield: asked for it to be fixed.' };
        if (k.startsWith('bat-')) { const bt = T.bats[+k.slice(4)]; return v === 'legal' ? { cq: bt.owner + ' can use this bat.', note: bt.owner + '’s bat: legal.' } : { cq: 'You tell ' + bt.owner + ' this bat cannot be used. He’ll bring another to the gauge before he bats.', note: bt.owner + '’s bat: not allowed.' }; }
        if (k.startsWith('sheet-')) { const tn = teamName(k.slice(6)); return v === 'ok' ? { cq: 'You accept the ' + tn + ' sheet.', note: tn + ' sheet: accepted.' } : { cq: 'You hand the sheet back to the ' + tn + ' captain to correct and re-sign.', note: tn + ' sheet: handed back.' }; }
        if (k === 'light') return v === 'fit' ? { cq: 'You note the light as fit for play.', note: 'Light: fit.' } : { cq: 'You note the light as not fit. Play would not start until it improves.', note: 'Light: not fit.' };
        return { cq: '', note: k + ': ' + v };
      }
    });
    showStep(0);
    $('#bBack').onclick = home;
    $('#bDone').onclick = async () => {
      form.creases = { A: val('crease-A') || 'ok', B: val('crease-B') || 'ok' };
      form.boundary = val('boundary') || 'ok';
      form.pitchHazard = val('hazard') || 'ok';
      form.bats = T.bats.map((b, i) => (val('bat-' + i) || 'legal') === 'legal');
      form.sheets = { home: val('sheet-home') || 'ok', away: val('sheet-away') || 'ok' };
      form.light = val('light') || 'fit';
      form.interval = $('#pmInterval').value;
      const missing = PM_STEPS.filter((s, i) => !done[i]).map(s => s.t);
      if (!form.matchBalls[0] || !form.matchBalls[1]) {
        const v = await modal('Match balls', '<p>You haven’t chosen a ball for both innings. If you go on, ' + esc(M.officials.partner) + ' takes the first two balls out of the box.</p>', [{ id: 'back', label: 'Go back and choose', primary: true }, { id: 'go', label: 'Carry on' }]);
        if (v === 'back') { showStep(2); return; }
        form.matchBalls = form.matchBalls.map((x, k) => x || T.balls.filter(b => !form.matchBalls.includes(b.id))[k].id);
      }
      D11.gradePrematch(G, form);   // marked now, shown in the report
      G.matchBalls = form.matchBalls.slice();
      await modal('Inspections recorded', `<p>You hand your notes to the match referee.${missing.length ? ' You didn’t get to: ' + esc(missing.join(', ')) + '.' : ''}</p><ol class="nb-list">${Object.values(note).map(n => `<li>${esc(n.text)}</li>`).join('') || '<li>No notes.</li>'}</ol><p class="muted">How you did is in the post-match report.</p>`, [{ id: 'ok', label: 'To the toss', primary: true }]);
      toss();
    };
  }

  /** The end of the pitch from above: stumps, popping and return creases, and the tape being laid. */
  function drawCrease(cv, c, what) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#cbb486'); grd.addColorStop(1, '#bea574');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // grain and footmarks
    let sd = 3; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 0; i < 380; i++) { g.fillStyle = `rgba(${90 + rnd() * 60},${70 + rnd() * 40},${40},${0.06 + rnd() * 0.08})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2); }
    const sc = 150, cx = w / 2, sy = 34;
    const line = (x0, y0, x1, y1, lw) => { g.strokeStyle = '#fbfaf5'; g.lineWidth = lw || 5; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    line(cx - 1.42 * sc, sy, cx + 1.42 * sc, sy, 4);                                   // bowling crease
    const py = sy + c.popping * sc * 0.95;
    line(14, py, w - 14, py);                                                          // popping crease
    for (const s of [-1, 1]) line(cx + s * c.returnHalf * sc, sy - 22, cx + s * c.returnHalf * sc, h - 10); // return creases
    // stumps from above
    g.fillStyle = '#f3ead2'; for (const dx of [-14, 0, 14]) { g.beginPath(); g.arc(cx + dx, sy, 4.5, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,.25)'; for (const dx of [-14, 0, 14]) { g.beginPath(); g.arc(cx + dx + 2, sy + 3, 4, 0, Math.PI * 2); g.fill(); }
    if (what === 'popping' || what === 'return') {
      g.strokeStyle = '#f4c430'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath();
      if (what === 'popping') { g.moveTo(cx + 60, sy); g.lineTo(cx + 60, py + 26); } else { g.moveTo(cx, py + 40); g.lineTo(cx + c.returnHalf * sc + 30, py + 40); }
      g.stroke(); g.lineCap = 'butt';
      g.fillStyle = '#7a5a00'; g.font = '600 12px system-ui';
      g.fillText('tape', what === 'popping' ? cx + 68 : cx + 20, what === 'popping' ? sy + 30 : py + 34);
    }
    if (what === 'stumps') { g.fillStyle = 'rgba(244,196,48,.9)'; g.beginPath(); g.arc(cx, sy, 9, 0, Math.PI * 2); g.fill(); }
  }

  /** Close-up of the tape (cm marks) with the paint or stump top crossing it at the true value. */
  function drawTape(cv, m) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    g.fillStyle = '#2f5a36'; g.fillRect(0, 0, w, h);
    if (!m) { g.fillStyle = '#a8c3ad'; g.font = '600 14px system-ui'; g.textAlign = 'center'; g.fillText('Tape close-up', w / 2, h / 2 + 5); g.textAlign = 'left'; return; }
    // a steel tape in centimetres: one number per centimetre, big enough to read
    const pxPerCm = 46, centre = Math.round(m.v), x0 = w / 2 - (m.v - centre) * pxPerCm, xv = x0 + (m.v - centre) * pxPerCm;
    const ty = 22, th = 50;
    // the thing being measured sits on the grass under the tape: crease paint, or the stump top
    if (m.what === 'stumps') { g.fillStyle = '#e9dcc0'; g.fillRect(0, ty + th - 2, xv, 18); }
    else { g.fillStyle = '#f7f5ee'; g.fillRect(xv, 0, 5 * pxPerCm, h); }
    const tg = g.createLinearGradient(0, ty, 0, ty + th); tg.addColorStop(0, '#ffe36b'); tg.addColorStop(1, '#ecc22a');
    g.fillStyle = tg; g.fillRect(0, ty, w, th);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, ty + th, w, 2);
    g.fillStyle = '#141414'; g.textAlign = 'center';
    for (let cm = centre - 8; cm <= centre + 8; cm++) {
      const x = x0 + (cm - centre) * pxPerCm;
      for (let mm = 1; mm < 10; mm++) g.fillRect(x + mm * pxPerCm / 10 - 0.5, ty, 1, mm === 5 ? 13 : 8);
      g.fillRect(x - 1, ty, 2, 19);
      g.font = '700 17px system-ui';
      g.fillText(String(cm), x, ty + 40);
    }
    g.font = '600 11px system-ui'; g.textAlign = 'left'; g.fillStyle = '#141414';
    g.fillText('cm', 6, ty + th - 6);
    // the reading edge: back edge of the popping crease, inside edge of the return crease, top of the stump
    g.fillStyle = '#d7263d'; g.fillRect(xv - 1, ty - 14, 2, th + 28);
    const cap = m.what === 'stumps' ? 'top of the stump' : m.what === 'popping' ? 'back edge of the line' : 'inside edge of the line';
    g.font = '600 11px system-ui'; g.textAlign = 'center'; const cx = Math.min(w - 74, Math.max(74, xv)), cw = g.measureText(cap).width + 14;
    g.fillStyle = '#d7263d'; g.beginPath(); g.roundRect ? g.roundRect(cx - cw / 2, h - 17, cw, 15, 4) : g.rect(cx - cw / 2, h - 17, cw, 15); g.fill();
    g.fillStyle = '#ffffff'; g.fillText(cap, cx, h - 5.5);
    g.textAlign = 'left';
  }

  /** A needle gauge: moisture (0..1) or lux. */
  function drawDial(cv, v, kind, label, blank) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, cx = w / 2, cy = h - 18, R = Math.min(w / 2 - 14, h - 30);
    g.clearRect(0, 0, w, h);
    const max = kind === 'lux' ? 3000 : 1;
    g.lineWidth = 12; g.lineCap = 'butt';
    const seg = kind === 'lux' ? [[0, (App.G && App.G.M.venue.lights ? 1400 : 900) / 3000, '#c0574a'], [(App.G && App.G.M.venue.lights ? 1400 : 900) / 3000, 1, '#3e9c6c']] : [[0, 0.35, '#c9a256'], [0.35, 0.7, '#3e9c6c'], [0.7, 1, '#4f86c6']];
    for (const [a, b, c] of seg) { g.strokeStyle = c; g.beginPath(); g.arc(cx, cy, R, Math.PI + a * Math.PI, Math.PI + b * Math.PI); g.stroke(); }
    g.fillStyle = '#9fb3a7'; g.font = '11px system-ui'; g.textAlign = 'center';
    const ticks = kind === 'lux' ? [0, 1000, 2000, 3000] : [0, 0.5, 1];
    for (const t of ticks) { const a = Math.PI + t / max * Math.PI; g.fillText(kind === 'lux' ? t : t.toFixed(1), cx + Math.cos(a) * (R - 22), cy + Math.sin(a) * (R - 22) + 4); }
    if (!blank) {
      const a = Math.PI + Math.min(1, v / max) * Math.PI;
      g.strokeStyle = '#f2f2f2'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4)); g.stroke();
      g.fillStyle = '#fff'; g.font = '700 16px system-ui'; g.fillText(kind === 'lux' ? Math.round(v) + ' lux' : v.toFixed(2), cx, cy - 18);
    }
    g.fillStyle = '#f2f2f2'; g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill();
    if (label) { g.fillStyle = '#9fb3a7'; g.font = '12px system-ui'; g.fillText(kind === 'moisture' ? 'End ' + label : label, cx, 14); }
    g.textAlign = 'left';
  }
  function animateDial(cv, v, kind, label) {
    const t0 = performance.now(), dur = reduced() ? 1 : 900;
    const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); drawDial(cv, v * e, kind, label); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function animateNumber(el, from, to, unit, dp) {
    const t0 = performance.now(), dur = reduced() ? 1 : 800;
    const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = (from + (to - from) * e).toFixed(dp) + unit; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  /** The ground from above with the rope as it actually lies (a short section is a slight dent). */
  function ropeR(M, T, a) {
    const B = T.boundary, sq = B.square, st = B.straight;
    let r = 1 / Math.hypot(Math.cos(a) / sq, Math.sin(a) / st);
    const centre = { 'square leg side': 0, 'cover side': Math.PI, 'straight': -Math.PI / 2 }[B.short];
    if (B.short) { const d = Math.abs(Math.atan2(Math.sin(a - centre), Math.cos(a - centre))); if (d < 0.22) r = B.shortDist + (r - B.shortDist) * Math.pow(d / 0.22, 2); }
    return r;
  }
  function groundScale(cv, M, T) { return Math.min(cv.width, cv.height) / 2 / (Math.max(T.boundary.square, T.boundary.straight) + 10); }
  function drawGround(cv, M, T, taps) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, cx = w / 2, cy = h / 2, k = groundScale(cv, M, T);
    g.fillStyle = '#16231c'; g.fillRect(0, 0, w, h);
    g.beginPath(); for (let i = 0; i <= 180; i++) { const a = i / 180 * Math.PI * 2, r = (ropeR(M, T, a) + 4) * k; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.fillStyle = '#2f6b3d'; g.fill();
    for (let s = 0; s < 8; s++) { g.fillStyle = s % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.04)'; g.fillRect(cx - 90 * k + s * 22.5 * k, cy - 90 * k, 22.5 * k, 180 * k); }
    g.beginPath(); for (let i = 0; i <= 360; i++) { const a = i / 360 * Math.PI * 2, r = ropeR(M, T, a) * k; g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.strokeStyle = '#f5f1e6'; g.lineWidth = 3; g.stroke();
    // 59.43 m guide
    g.setLineDash([5, 6]); g.strokeStyle = 'rgba(244,196,48,.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, 59.43 * k, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(244,196,48,.8)'; g.font = '11px system-ui'; g.fillText('59.43 m minimum', cx + 59.43 * k * 0.72 + 4, cy - 59.43 * k * 0.7);
    g.fillStyle = '#c8b07c'; g.fillRect(cx - 1.5 * k, cy - 10 * k, 3 * k, 20 * k);
    g.fillStyle = '#d6e2da'; g.font = '12px system-ui'; g.textAlign = 'center';
    g.fillText('Pavilion', cx, cy + (T.boundary.straight + 7) * k); g.fillText('Sight-screen', cx, cy - (T.boundary.straight + 3) * k);
    g.save(); g.translate(cx + (T.boundary.square + 5) * k, cy); g.rotate(Math.PI / 2); g.fillText('Square leg side', 0, 0); g.restore();
    g.save(); g.translate(cx - (T.boundary.square + 5) * k, cy); g.rotate(-Math.PI / 2); g.fillText('Cover side', 0, 0); g.restore();
    g.textAlign = 'left';
    for (const t of taps) {
      const r = t.d * k; g.strokeStyle = '#f4c430'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(t.a) * r, cy + Math.sin(t.a) * r); g.stroke();
      g.fillStyle = '#f4c430'; g.beginPath(); g.arc(cx + Math.cos(t.a) * r, cy + Math.sin(t.a) * r, 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = '700 12px system-ui'; g.fillText(t.d.toFixed(1) + ' m', cx + Math.cos(t.a) * (r - 34) - 14, cy + Math.sin(t.a) * (r - 34));
    }
  }
  function ropeAt(cv, M, T, x, y) {
    const cx = cv.width / 2, cy = cv.height / 2, k = groundScale(cv, M, T);
    const a = Math.atan2(y - cy, x - cx), r = Math.hypot(x - cx, y - cy) / k;
    const d = ropeR(M, T, a);
    if (Math.abs(r - d) > 14) return null;
    const deg = ((a * 180 / Math.PI) + 360) % 360;
    const where = deg < 22 || deg >= 338 ? 'square leg' : deg < 67 ? 'fine leg' : deg < 113 ? 'behind the striker (pavilion)' : deg < 158 ? 'third man' : deg < 202 ? 'point' : deg < 247 ? 'cover' : deg < 292 ? 'straight' : 'midwicket';
    return { a, d: +(d + 0.15).toFixed(1), where };
  }

  /** A bat side-on with the gauge at pos (0 toe .. 100 shoulder). */
  function drawBat(cv, b, pos) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, cy = h / 2;
    g.clearRect(0, 0, w, h);
    const x0 = 30, xs = w - 160, xh = w - 20;
    g.fillStyle = '#c0392b'; g.beginPath(); g.roundRect(xs - 6, cy - 8, xh - xs + 6, 16, 7); g.fill();     // handle (rubber grip)
    for (let x = xs; x < xh - 4; x += 7) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, cy - 8, 2, 16); }
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(xs - 4, cy - 6, xh - xs, 3);
    const wid = b.width * 3.4;
    const grd = g.createLinearGradient(0, cy - wid, 0, cy + wid); grd.addColorStop(0, '#f0d7a4'); grd.addColorStop(0.5, '#e1bf83'); grd.addColorStop(1, '#c79e5f');
    g.fillStyle = grd; g.beginPath(); g.moveTo(x0, cy - wid * 0.96); g.quadraticCurveTo(x0 - 10, cy, x0, cy + wid * 0.96); g.lineTo(xs - 30, cy + wid); g.quadraticCurveTo(xs, cy + wid * 0.5, xs, cy); g.quadraticCurveTo(xs, cy - wid * 0.5, xs - 30, cy - wid); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(120,80,30,.35)'; for (let i = 1; i < 9; i++) { g.beginPath(); g.moveTo(x0 + 6, cy - wid + i * wid * 0.22); g.lineTo(xs - 40, cy - wid + i * wid * 0.22); g.stroke(); }
    const bm = batModel(b.owner || ''); g.fillStyle = bm[2]; g.fillRect(x0 + 96, cy - wid, 150, wid * 2); g.fillStyle = bm[3]; g.fillRect(x0 + 96, cy - wid, 150, 3); g.fillRect(x0 + 96, cy + wid - 3, 150, 3); g.font = '700 13px system-ui'; g.textAlign = 'center'; g.fillText(bm[0].toUpperCase(), x0 + 171, cy - 1); g.font = '600 10px system-ui'; g.fillText(bm[1].toUpperCase(), x0 + 171, cy + 12); g.textAlign = 'left';
    // the gauge
    const gx = x0 + 8 + (xs - 50 - x0) * pos / 100;
    const stuck = !b.gauge && pos >= 46;
    g.fillStyle = stuck ? 'rgba(220,60,60,.75)' : 'rgba(120,190,255,.55)'; g.strokeStyle = stuck ? '#ff6b6b' : '#a5d8ff'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(gx - 9, cy - 10.8 * 3.4 - 8, 18, (10.8 * 3.4 + 8) * 2, 4); g.fill(); g.stroke();
    g.fillStyle = '#e9f3ff'; g.font = '600 11px system-ui'; g.fillText('gauge', gx - 14, cy - 10.8 * 3.4 - 12);
  }

  /** A cricket ball rendered pixel by pixel: leather grain, the main seam with six rows of stitching,
   * quarter seams, the maker's stamp, and wear that grows with use (scuffed rough side, lost shine,
   * scratches, grass and dirt, flattened seam). rot: turn about the vertical; opts.tilt: tip towards you.
   * bc: { shine 0..1, scuffs 0..1, seam 0..1, overs, seamLifted, seamSplit, gloss, shape, seed } */
  function drawBallCv(cv, bc, rot, opts) {
    opts = opts || {};
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    const zoom = opts.zoom || 1;
    const r = (Math.min(w, h) / 2 - 6) * zoom, cx = w / 2, cy = h / 2 - (opts.label ? 6 : 0);
    g.clearRect(0, 0, w, h);
    const img = g.createImageData(w, h), d = img.data;
    const shine = bc.shine == null ? 1 : bc.shine, scuffs = bc.scuffs || 0, seamQ = bc.seam == null ? 1 : bc.seam;
    const overs = bc.overs != null ? bc.overs : Math.round(scuffs * 22);
    const seed = bc.seed || 7;
    const tilt = opts.tilt != null ? opts.tilt : 0.25;
    const cr = Math.cos(rot), sr = Math.sin(rot), ct = Math.cos(tilt), st = Math.sin(tilt);
    const L = [-0.45, -0.55, 0.7], Ll = Math.hypot(L[0], L[1], L[2]); L[0] /= Ll; L[1] /= Ll; L[2] /= Ll;
    const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 13.3) * 43758.5453; return s - Math.floor(s); };
    const noise = (x, y, z, f) => {
      const X = x * f, Y = y * f, Z = z * f, xi = Math.floor(X), yi = Math.floor(Y), zi = Math.floor(Z), xf = X - xi, yf = Y - yi, zf = Z - zi;
      const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf), q = s(zf);
      const l = (a, b, t) => a + (b - a) * t;
      return l(l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
        l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), q);
    };
    const wearRough = Math.min(1, scuffs * 1.15), dull = 1 - shine;
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const nx = (px - cx) / r, ny = (py - cy) / r, q = nx * nx + ny * ny;
      if (q > 1) continue;
      const nz = Math.sqrt(1 - q);
      // view normal -> ball-local coordinates (undo tilt about x, then turn about y)
      const y1 = ny * ct - nz * st, z1 = ny * st + nz * ct;
      const lx = nx * cr - z1 * sr, lz = nx * sr + z1 * cr, ly = y1;
      // leather
      let R = bc.white ? 226 : 150, Gc = bc.white ? 223 : 22, B = bc.white ? 212 : 26;
      const grain = noise(lx, ly, lz, 38) * 0.6 + noise(lx, ly, lz, 90) * 0.4;
      R += (grain - 0.5) * 34; Gc += (grain - 0.5) * 8; B += (grain - 0.5) * 8;
      // the rough side (lx < 0) wears: lighter, pinker, scratched
      if (lx < 0.05 && wearRough > 0) {
        const side = Math.min(1, (0.05 - lx) * 4);
        const pat = noise(lx, ly, lz, 9) * 0.55 + noise(lx, ly, lz, 26) * 0.45;
        const k = Math.max(0, Math.min(1, (pat - (1 - wearRough) * 0.75) * 2.2)) * side;
        R += k * 70; Gc += k * 58; B += k * 50;
        const scr = Math.abs(Math.sin((lx * 3 + ly * 41 + lz * 7) + noise(lx, ly, lz, 6) * 8));
        if (scr < 0.04 * wearRough) { R += 60; Gc += 55; B += 50; }
      }
      // general scuffs and nicks on both sides once the ball is a few overs old
      if (overs > 2) { const n = noise(lx, ly, lz, 55); if (n > 0.86 - Math.min(0.1, overs * 0.004)) { R += 45; Gc += 38; B += 34; } }
      // grass and dirt
      if (overs > 6) { const n = noise(lx + 3, ly, lz, 7); if (n > 0.72) { const k = Math.min(0.5, (n - 0.72) * 3 * Math.min(1, overs / 20)); R = R * (1 - k) + 70 * k; Gc = Gc * (1 - k) + 72 * k; B = B * (1 - k) + 38 * k; } }
      // seams
      const ang = Math.atan2(ly, lz);
      const ax = Math.abs(lx);
      const flat = Math.max(0, 1 - seamQ) + Math.min(0.5, overs * 0.02);
      let seamCol = null;
      if (ax < 0.022) seamCol = [216 - flat * 50, 196 - flat * 50, 172 - flat * 40];                  // the raised seam
      else if (ax > 0.03 && ax < 0.075) {                                                              // rows of stitches
        const rowPhase = ((ax - 0.03) / 0.015) % 1, stitchOn = Math.sin(ang * 58 + (lx > 0 ? 0.6 : 0)) > 0.15;
        const split = bc.seamSplit && Math.abs(Math.atan2(Math.sin(ang - 1.1), Math.cos(ang - 1.1))) < 0.28;
        if (rowPhase < 0.55 && stitchOn && !split) seamCol = [236 - flat * 40, 226 - flat * 40, 205 - flat * 35];
        if (split && rowPhase < 0.55 && Math.sin(ang * 140) > 0.6) seamCol = [250, 240, 220];
      }
      // quarter seam: a fine line on each half
      if (!seamCol && Math.abs(ly) < 0.007 && ax > 0.12) { R *= 0.8; Gc *= 0.8; B *= 0.8; if (Math.sin(Math.atan2(lx, lz) * 120) > 0.5) seamCol = [190, 150, 120]; }
      // the maker's stamp (gold) on the shiny side
      if (!seamCol && lx > 0.5 && lz > 0.55 && Math.abs(ly) < 0.32) {
        const ring = Math.abs(Math.hypot(ly, lz - 0.8) - 0.2);
        if ((ring < 0.025 || (Math.abs(ly) < 0.12 && Math.abs(lz - 0.8) < 0.04 && Math.sin(ly * 160) > 0)) && overs < 40) { const fade = Math.max(0.2, 1 - overs * 0.035); R = R * (1 - fade) + 214 * fade; Gc = Gc * (1 - fade) + 172 * fade; B = B * (1 - fade) + 70 * fade; }
      }
      if (seamCol) { R = seamCol[0]; Gc = seamCol[1]; B = seamCol[2]; }
      // light: diffuse + specular (shine fades with wear, more on the rough side)
      const dif = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
      const hx = L[0], hy = L[1], hz = L[2] + 1, hl = Math.hypot(hx, hy, hz);
      const nh = Math.max(0, (nx * hx + ny * hy + nz * hz) / hl);
      const gloss = Math.max(0, shine - (lx < 0 ? wearRough * 0.6 : 0)) * (bc.gloss ? 1.4 : 1);
      const spec = Math.pow(nh, 30 + gloss * 80) * (0.25 + gloss * 1.1);
      const amb = 0.32, lit = amb + dif * 0.85;
      const rim = Math.pow(1 - nz, 3) * 0.25;
      let rr = R * lit + spec * 255 + rim * 60, gg = Gc * lit + spec * 235 + rim * 30, bb = B * lit + spec * 225 + rim * 30;
      // soft edge
      const edge = Math.min(1, (1 - Math.sqrt(q)) * r / 1.2);
      const i4 = (py * w + px) * 4;
      d[i4] = Math.min(255, rr); d[i4 + 1] = Math.min(255, gg); d[i4 + 2] = Math.min(255, bb); d[i4 + 3] = 255 * edge;
    }
    g.putImageData(img, 0, 0);
    if (bc.seamLifted) { g.strokeStyle = 'rgba(255,248,230,.9)'; g.lineWidth = 2; const x = cx + r * Math.sin(-rot) * 0.98; for (let k = 0; k < 7; k++) { const yy = cy - r * 0.6 + k * r * 0.2; g.beginPath(); g.moveTo(x - 2, yy); g.lineTo(x + 6, yy - 4); g.stroke(); } }
    if (bc.shape && bc.shape < 1) { g.strokeStyle = '#ffd166'; g.setLineDash([4, 3]); g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r + 3, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
    if (opts.label) { g.fillStyle = '#e8efe9'; g.font = '11px system-ui'; g.textAlign = 'center'; g.fillText(opts.label, cx, h - 2); g.textAlign = 'left'; }
  }

  /** Make a ball canvas turnable by dragging (both ways). */
  function spinnable(cv, bc, onTurn) {
    const st = { rot: 0.6, tilt: 0.25 };
    const draw = () => drawBallCv(cv, bc, st.rot, { tilt: st.tilt, zoom: bc.seamZoom ? 1.0 : 1 });
    let last = null;
    cv.onpointerdown = e => { last = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = e => { if (!last) return; st.rot += (e.clientX - last[0]) * 0.012; st.tilt = Math.max(-1.4, Math.min(1.4, st.tilt + (e.clientY - last[1]) * 0.012)); last = [e.clientX, e.clientY]; draw(); if (onTurn) onTurn(st); };
    cv.onpointerup = cv.onpointercancel = () => { last = null; };
    cv.style.touchAction = 'none';
    draw();
    return { draw, st };
  }

  // =============================================================================================
  // Toss (nothing is marked on screen: it goes in the report)
  // =============================================================================================
  function toss() {
    const G = App.G, M = G.M;
    const hc = D11.player(M.squads.home, M.squads.home.captain).name, ac = D11.player(M.squads.away, M.squads.away.captain).name;
    main(`
      <section class="page toss">
        <header class="page-head"><div><div class="eyebrow">30 minutes before the start</div><h1>The toss</h1>
          <p class="lede">${esc(hc)} (${esc(M.home.name)}, home) and ${esc(ac)} (${esc(M.away.name)}, visitors) meet you on the pitch with the match referee, ${esc(M.officials.referee)}.</p></div></header>
        <div class="card narrow">
          <h3>Who tosses the coin, and who calls?</h3>
          <div class="choice" id="tossWho"><button data-v="home">${esc(hc)} tosses, ${esc(ac)} calls</button><button data-v="away">${esc(ac)} tosses, ${esc(hc)} calls</button></div>
          <div id="tossStage"></div>
        </div>
      </section>`);
    $$('#tossWho button').forEach(b => b.onclick = () => {
      $$('#tossWho button').forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
      const ok = b.dataset.v === 'home';
      G.manage.push({ kind: 'toss', title: 'Toss procedure', ok, why: 'Under ICC playing conditions the home captain tosses and the visiting captain calls.' + (ok ? '' : ' The referee quietly put it right at the time.'), law: 'Law 13.4; ICC PC 13.4', weight: 1, clock: 0 });
      const t = G.toss();
      const tosser = ok ? hc : ac, caller = ok ? ac : hc;
      $('#tossStage').innerHTML = `<p>${esc(tosser)} spins the coin; ${esc(caller)} calls <b>${t.call}</b>.</p>
        <div class="coin ${reduced() ? '' : 'spin'}" id="coin">${t.result === 'heads' ? 'H' : 'T'}</div>
        <div id="tossRes" class="hidden"><p class="center">It lands <b>${t.result}</b>.</p><h3>Who won the toss?</h3><div class="choice" id="tossWin"><button data-v="home">${esc(M.home.name)}</button><button data-v="away">${esc(M.away.name)}</button></div></div>`;
      setTimeout(() => {
        $('#tossRes').classList.remove('hidden');
        $$('#tossWin button').forEach(w => w.onclick = () => {
          $$('#tossWin button').forEach(x => { x.disabled = true; x.classList.toggle('on', x === w); });
          const okW = w.dataset.v === t.winner;
          G.manage.push({ kind: 'toss', title: 'Toss result', ok: okW, why: 'The call was ' + t.call + ' and it came down ' + t.result + ', so ' + teamName(t.winner) + ' won.' + (okW ? '' : ' The captains corrected you on the pitch.'), law: 'Law 13.4', weight: 1, clock: 0 });
          $('#tossStage').insertAdjacentHTML('beforeend', `<p class="center big">${esc(t.captain)} (${esc(teamName(t.winner))}) will <b>${t.choice}</b> first.</p><p class="center muted">You tell the scorers and the referee.</p>
            <div class="row"><button class="btn primary" id="bSheets">Exchange and sign the team sheets</button></div>`);
          $('#bSheets').onclick = signSheets;
        });
      }, reduced() ? 50 : 1400);
    });
  }

  /** The captains exchange team sheets; the referee and both umpires sign before the start. */
  function signSheets() {
    const G = App.G, M = G.M;
    const sheet = side => {
      const sq = M.squads[side];
      const players = sq.xi.map(id => D11.player(sq, id));
      const cap = D11.player(sq, sq.captain).name;
      return `<div class="paper big"><div class="paper-h" style="--tc:${esc(sq.team.colour)}">${esc(sq.team.name)}<small>${side === 'home' ? 'Home' : 'Visitors'}</small></div>
        <ol>${players.map(p => `<li>${esc(p.name)}${p.id === sq.captain ? ' <b>(c)</b>' : ''}${p.id === sq.keeper ? ' <b>(wk)</b>' : ''}</li>`).join('')}</ol>
        <div class="sig-line"><span class="hand">${esc(cap)}</span><small>Captain</small></div></div>`;
    };
    main(`
      <section class="page sheets-page">
        <header class="page-head"><div><div class="eyebrow">Umpires’ room • 20 minutes to the start</div><h1>Team sheets</h1>
          <p class="lede">Both captains have signed their sides. ${esc(M.officials.referee)} (match referee) and ${esc(M.officials.partner)} have signed. Add your signature, then lead the umpires out.</p></div></header>
        <div class="papers">${sheet('home')}${sheet('away')}</div>
        <div class="card sigpad"><div class="card-h"><h3>Umpires and referee</h3><button class="btn small" id="bClear">Clear</button></div>
          <div class="sigs"><div class="sig-line"><span class="hand">${esc(M.officials.referee)}</span><small>Match referee</small></div>
            <div class="sig-line"><span class="hand">${esc(M.officials.partner)}</span><small>Umpire</small></div>
            <div class="sig-line mine"><canvas id="sigCv" width="520" height="120" aria-label="Sign here with your finger or mouse"></canvas><small>You (umpire): sign here</small></div></div></div>
        <div class="page-foot"><button class="btn primary big" id="bWalkOut" disabled>Walk out to the middle</button></div>
      </section>`);
    const cv = $('#sigCv'), g = cv.getContext('2d');
    let inked = 0, last = null;
    const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.style.touchAction = 'none';
    cv.onpointerdown = e => { last = pos(e); cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = e => { if (!last) return; const p = pos(e); g.strokeStyle = '#1b2a6b'; g.lineWidth = 2.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); inked += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; if (inked > 60) $('#bWalkOut').disabled = false; };
    cv.onpointerup = cv.onpointercancel = () => { last = null; };
    $('#bClear').onclick = () => { g.clearRect(0, 0, cv.width, cv.height); inked = 0; $('#bWalkOut').disabled = true; };
    $('#bWalkOut').onclick = () => { G.book.note && G.book.note('sheets', 'Team sheets signed by both captains, the umpires and the match referee.'); G.start(); App.introPending = true; if (D11.wobbleLive) D11.wobbleLive(); else live(); };
  }

  // =============================================================================================
  // Live
  // =============================================================================================
  function live() {
    const G = App.G;
    G.mode = G.mode || G.setup.mode || 'default';
    main(`
      <section class="live">
        <header class="hud">
          <div class="strip">
            <div class="sb-team" id="hTeam"></div>
            <div class="sb-score" id="hScore"></div>
            <div class="sb-overs" id="hOvers"></div>
            <div class="sb-extra" id="hExtra"></div>
          </div>
          <div class="hud-mid"><span class="role" id="hRole"></span><span id="hOver"></span><span id="hClock" class="muted"></span></div>
          <div class="hud-right">
            <label class="speed">Speed <select id="hSpeed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
            <button class="btn small ghost" id="hKit">Umpire’s kit</button>
            <button class="btn small ghost" id="hRoom">Control room</button>
            <button class="btn small ghost" id="hMenu">Menu</button>
          </div>
        </header>
        <div class="stage">
          <div class="view">
            <canvas id="cv3d" aria-label="View from your umpiring position. Drag to turn your head, pinch to zoom."></canvas>
            <div class="banner hidden" id="banner"></div>
            <div class="sig hidden" id="sig"></div>
            <div class="introcard hidden" id="introCard"></div>
            <div class="compass" id="compass" title="Where you are looking"><i></i></div>
            <div class="viewbar">
              <button class="vbtn" id="vEyes" title="Look back at the pitch">◎ Pitch</button>
              <button class="vbtn on" id="vFollow" title="Your eyes follow the ball">Follow ball</button>
              <button class="vbtn" id="vLeft" title="Turn left" aria-label="Turn left">◀</button>
              <button class="vbtn" id="vBehind" title="Look behind you">↻ Behind</button>
              <button class="vbtn" id="vRight" title="Turn right" aria-label="Turn right">▶</button>
              <button class="vbtn hidden" id="vReplay">Replay (training)</button>
              <button class="vbtn hidden" id="vSkip" title="Jump to the end of this ball">⏩ Ball dead</button>
            </div>
            <div class="hint" id="vHint">Drag to look around • pinch to zoom</div>
          </div>
          <aside class="side">
            <div class="box sc"><div class="boxh">Scorecard <button class="link" id="scFull">Full card</button></div><div id="miniCard"></div></div>
            <div class="box"><div class="boxh">Field at delivery <span class="muted" id="fmNote"></span></div><canvas id="fmap"></canvas></div>
            <div class="box"><div class="boxh">Your counter</div><div class="counter" id="counter"></div></div>
            <div class="box grow"><div class="boxh">Messages</div><div id="msgs" class="msgs" aria-live="polite"></div></div>
          </aside>
        </div>
        <div class="controls" id="controls"></div>
      </section>`);
    const cv = $('#cv3d');
    App.world = D11.makeWorld(cv);
    App.world.trail = App.settings.trail;
    $('#hSpeed').value = String(App.settings.speed || 1);
    App.speed = +$('#hSpeed').value;
    $('#hSpeed').onchange = () => { App.speed = +$('#hSpeed').value; App.settings.speed = App.speed; store.set('settings', App.settings); };
    $('#hMenu').onclick = menu;
    $('#hRoom').onclick = controlRoom;
    $('#hKit').onclick = umpireKit;
    $('#scFull').onclick = () => modal('Scorecard', scorecardHTML(App.G, App.G.book.inns.length - 1), null, { wide: true });
    $('#vSkip').onclick = () => { if (!App.P) return; App.world.time = App.tEnd; App.world.dirty = true; if (App.state === 'playing') { App.state = 'deciding'; afterPlay(); } };
    const W = App.world;
    const setFollow = on => { $('#vFollow').classList.toggle('on', on); };
    $('#vEyes').onclick = () => { W.recentre(); W.applyCamera(); setFollow(true); };
    $('#vFollow').onclick = () => { if (W.head) { W.head = null; setFollow(true); } else { W.turnHead(0, 0); setFollow(false); } W.dirty = true; };
    $('#vLeft').onclick = () => { W.turnHead(0.6); setFollow(false); };
    $('#vRight').onclick = () => { W.turnHead(-0.6); setFollow(false); };
    $('#vBehind').onclick = () => { W.turnHead(Math.PI); setFollow(false); };
    W.onLook = () => { setFollow(false); };
    W.onUserMove = () => { };
    loop();
    nextBall();
  }

  function msg(text, kind) {
    const m = $('#msgs'); if (!m) return;
    const d = document.createElement('div'); d.className = 'm ' + (kind || ''); d.innerHTML = text;
    m.prepend(d);
    while (m.children.length > 30) m.lastChild.remove();
  }

  function ballChip(r) {
    const o = r.o;
    if (o.wicket) return '<span class="bc w">W</span>';
    if (o.wd) return '<span class="bc x">' + (o.total > 1 ? o.total : '') + 'wd</span>';
    if (o.nb) return '<span class="bc x">' + (o.total > 1 ? o.total : '') + 'nb</span>';
    if (o.b || o.lb) return '<span class="bc x">' + o.total + (o.b ? 'b' : 'lb') + '</span>';
    if (o.total >= 4) return '<span class="bc b' + o.total + '">' + o.total + '</span>';
    return '<span class="bc">' + (o.total || '•') + '</span>';
  }

  function updateHud() {
    const G = App.G, b = G.book, I = b.cur();
    if (!I) return;
    const bsq = G.M.squads[I.batSide], fsq = G.M.squads[I.bowlSide];
    $('#hTeam').innerHTML = `<span class="tc" style="background:${esc(bsq.team.colour)}"></span>${esc(bsq.team.short)}`;
    $('#hScore').innerHTML = I.total + '<small>/' + I.wkts + '</small>' + (I.freeHit ? ' <span class="fh">FREE HIT</span>' : '');
    $('#hOvers').textContent = I.overs + '.' + Math.min(6, I.legalInOver) + ' ov';
    const balls = I.overs * 6 + Math.min(6, I.legalInOver);
    const crr = balls ? (I.total / balls * 6).toFixed(2) : '0.00';
    if (I.k === 1 && b.inns[0]) { const need = b.inns[0].total + 1 - I.total, left = G.M.rules.overs * 6 - balls; $('#hExtra').textContent = `Need ${Math.max(0, need)} from ${left} • RRR ${left ? (need / left * 6).toFixed(2) : '—'}`; }
    else $('#hExtra').textContent = 'CRR ' + crr;
    const role = G.role();
    $('#hRole').textContent = role === 'BEU' ? 'Bowler’s end' : 'Square leg';
    $('#hRole').className = 'role ' + role;
    const bw = D11.player(fsq, I.bowler);
    $('#hOver').textContent = 'Over ' + (I.overs + 1) + ' • ' + bw.name + ' (' + ({ pace: 'pace', off: 'off spin', leg: 'leg spin' }[bw.bowlType] || bw.bowlType) + ', ' + (bw.bowlArm === 'L' ? 'left' : 'right') + '-arm)';
    if (D11.GL && D11.GL.ok && D11.GL.setScreen) D11.GL.setScreen([((bsq && bsq.team && bsq.team.name) || 'BATTING').toUpperCase(), b.scoreLine().replace(/\s*\(.*$/, ''), 'OVERS ' + I.overs + '.' + Math.min(6, I.legalInOver) + '  •  ' + bw.name.toUpperCase()]);
    $('#hClock').textContent = Math.floor(b.clock / 60) + ' min played';
    // the mini scorecard
    const bat = id => { const s = I.bat[id]; return `<tr class="${id === I.striker ? 'on' : ''}"><td>${esc(D11.player(bsq, id).name)}${id === I.striker ? ' *' : ''}</td><td>${s.r}</td><td class="muted">${s.b}</td><td class="muted">${s.f4}/${s.f6}</td></tr>`; };
    const bs = I.bowl[I.bowler] || { balls: 0, r: 0, w: 0, maidens: 0 };
    $('#miniCard').innerHTML = `<table class="mini"><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4/6</th></tr></thead><tbody>${bat(I.striker)}${bat(I.nonStriker)}</tbody></table>
      <table class="mini"><thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th></tr></thead><tbody><tr><td>${esc(bw.name)}</td><td>${Math.floor(bs.balls / 6)}.${bs.balls % 6}</td><td>${bs.r}</td><td>${bs.w}</td></tr></tbody></table>
      <div class="thisover"><span class="muted">This over</span> ${I.thisOver.map(ballChip).join('') || '<span class="muted">—</span>'}</div>
      <div class="muted small">Partnership ${I.partnership.runs} (${I.partnership.balls}) • Extras ${I.extras.b + I.extras.lb + I.extras.wd + I.extras.nb + I.extras.pen}</div>`;
    const legal = I.thisOver.filter(r => r.o.legal).length;
    $('#counter').innerHTML = `<div class="dots">${[0, 1, 2, 3, 4, 5].map(i => `<span class="${i < I.legalInOver ? 'on' : ''}"></span>`).join('')}${I.legalInOver > 6 ? '<span class="on extra"></span>'.repeat(I.legalInOver - 6) : ''}</div>
      <div class="muted small">${I.legalInOver} counted • ${I.thisOver.length - legal} extra deliveries • bouncers ${I.bouncers}</div>`;
  }

  function loop() {
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const w = App.world;
      if (!w || !document.body.contains(w.cv)) return;
      if (w.introT != null) { w.introT += dt; w.dirty = true; }
      if (w.walkOff) { w.walkOff.t += dt; w.dirty = true; if (w.walkOff.t > 40) w.walkOff = null; }
      if (w.scene) { w.scene.t += dt; w.dirty = true; }
      if (App.state === 'playing') {
        w.time += dt * App.speed * (App.slow || 1) * flightPace(w.time);
        playSounds(w.time);
        if (w.time >= App.tDecide) { App.state = 'deciding'; afterPlay(); }
        w.dirty = true;
      } else if ((App.state === 'deciding' || App.state === 'between') && w.time < App.tEnd) {
        w.time = Math.min(App.tEnd, w.time + dt * App.speed * flightPace(w.time));
        playSounds(w.time);
        w.dirty = true;
      }
      if (App.P && App.P.ball.appeal && !App._appealShown && !App._replaying && w.time > Math.min(App.tEnd - 0.9, App.tDecide - 0.5)) { App._appealShown = true; showAppeal(App.P.ball); }
      const sk = $('#vSkip');
      if (sk) sk.classList.toggle('hidden', !(App.P && w.time > -0.2 && w.time < App.tEnd - 0.3));
      if (w.step(dt)) w.dirty = true;
      if (w.dirty) { w.render(); updateCompass(w); }
      App.raf = requestAnimationFrame(tick);
    };
    App.raf = requestAnimationFrame(tick);
  }

  /** The little compass: which way the umpire is looking relative to the pitch. */
  function updateCompass(w) {
    const el = $('#compass i'); if (!el || !w.f) return;
    const a = Math.atan2(w.f[0], w.f[2]);
    el.style.transform = 'rotate(' + (-a * 180 / Math.PI) + 'deg)';
    $('#compass').classList.toggle('off', !!w.head);
  }

  /** The walk-out: both umpires come down the pavilion steps; the camera sweeps round the ground. */
  function walkOut() {
    const G = App.G, M = G.M, W = App.world;
    return new Promise(resolve => {
      W.camMode = 'intro'; W.introT = 0; W.dirty = true;
      const card = $('#introCard');
      const I = G.book.cur();
      card.innerHTML = `<div class="ic-top">${esc(M.venue.name)} • ${esc(M.venue.city || '')}</div>
        <div class="ic-teams"><span style="--tc:${esc(M.home.colour)}">${esc(M.home.name)}</span><em>v</em><span style="--tc:${esc(M.away.colour)}">${esc(M.away.name)}</span></div>
        <div class="ic-sub">${esc(teamName(I.batSide))} bat first • Umpires: you and ${esc(M.officials.partner)} • Third umpire: ${esc(M.officials.third)} • Referee: ${esc(M.officials.referee)}</div>
        <div class="ic-btns"><button class="btn small ghost" id="icSkip">Skip</button></div>`;
      card.classList.remove('hidden');
      if (App.settings.audio) crowd(0.9);
      let done = false;
      const finish = () => {
        if (done) return; done = true;
        W.introT = null; W.camMode = 'eyes'; W.applyCamera(true); W.dirty = true;
        card.innerHTML = `<div class="ic-call"><p>The players are in position. The striker has taken guard and the scorers are ready.</p><button class="btn primary big" id="icPlay">Call “Play”</button></div>`;
        $('#icPlay').onclick = () => { card.classList.add('hidden'); msg('You call “Play”. The match is under way.', 'ok'); resolve(); };
        $('#icPlay').focus();
      };
      $('#icSkip').onclick = finish;
      setTimeout(finish, reduced() ? 50 : 9200);
    });
  }

  /** Readable pace: from release until just after contact the ball plays slower than real time. */
  function flightPace(t) {
    if (App.settings.realPace || !App.P) return 1;
    const tc = App.P.ball.tContact || 0.7;
    return t > -0.12 && t < tc + 0.3 ? 0.65 : 1;
  }

  function playSounds(t) {
    const P = App.P; if (!P || !App.settings.audio) return;
    const b = P.ball;
    const ev = App._sev || (App._sev = (() => {
      const e = [{ t: -0.05, k: 'foot' }];
      if (b.contact === 'bat' || b.contact === 'edge') e.push({ t: b.tContact, k: b.contact === 'edge' ? 'click' : 'bat' });
      if (b.contact === 'pad' || b.contact === 'body') e.push({ t: b.D.struck ? b.D.impact.t : b.tContact, k: 'pad' });
      if (b.contact === 'nearMiss') e.push({ t: b.tContact + 0.01, k: 'click' });
      if (b.contact === 'stumps' && b.flight.atStumps) e.push({ t: b.flight.atStumps.t, k: 'stumps' });
      if (b.res.runout && !b.res.runout.fumbled) e.push({ t: b.res.runout.tBreak, k: 'stumps' });
      return e;
    })());
    for (const e of ev) if (!e.done && t >= e.t) { e.done = true; HE.playSound(e.k); }
  }

  function showAppeal(ball) {
    const a = ball.appeal;
    const words = { lbw: 'HOWZAT! (LBW)', caught: a.behind ? 'HOWZAT! (caught behind)' : 'HOWZAT! (caught)', bowled: a.zing ? 'HOWZAT! (the bails lit up!)' : 'Bowled him!', stumped: 'HOWZAT! (stumping)', runout: 'HOWZAT! (run out)', obstruct: 'HOWZAT! (obstruction)', hitwicket: 'HOWZAT! (hit wicket)', nonStriker: 'HOWZAT! (non-striker run out)' };
    const bn = $('#banner'); bn.textContent = words[a.type] || 'HOWZAT!'; bn.classList.remove('hidden');
    if (App.settings.audio) crowd(0.5);
  }

  function crowd(level) {
    if (!HE.audioOn) return;
    try {
      const a = window.__d11ac || (window.__d11ac = new (window.AudioContext || window.webkitAudioContext)());
      const len = Math.floor(a.sampleRate * 1.4), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / len) * 0.5;
      const s = a.createBufferSource(); s.buffer = buf; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.6;
      const gn = a.createGain(); gn.gain.value = 0.25 * level; s.connect(f); f.connect(gn); gn.connect(a.destination); s.start();
    } catch (e) { /* no audio */ }
  }

  /** Prepare and play the next ball (after any pre-delivery situations). */
  async function nextBall() {
    const G = App.G;
    const I = G.book.cur();
    if (I.done) return inningsOver();
    App.calls = {}; App.entry = null; App._appealShown = false; App._sev = null; App.referred = null; App.replays = 0;
    $('#banner').classList.add('hidden'); $('#sig').classList.add('hidden');
    if (App.world) App.world.walkOff = null;
    // over-start situations
    if (I.legalInOver === 0 && I.thisOver.length === 0 && !I._overStartDone) {
      I._overStartDone = true;
      await overStart();
      if (G.book.cur().done) return inningsOver();
    }
    const P = G.nextBall(App.forceNext || undefined);
    App.forceNext = null;
    App.P = P;
    // pre-delivery situations
    for (const inc of P.ball.incidents.filter(x => x.pre)) {
      if (inc.kind === 'batterSlow') await situation('batterSlow', inc, `<p>${esc(inc.text)}</p><p class="muted">The stop-watch shows ${inc.seconds} s since the end of the previous delivery.</p>`);
      if (inc.kind === 'rain') await rainCheck(inc);
    }
    if (P.ball.incidents.some(x => x.kind === 'nonStriker')) msg('The bowler runs in…', '');
    const role = P.role;
    App.world.setBall(P.ball, G.M, role, colours());
    App.world._chaser = null;
    App.world.showOut = false;
    App.world.showProtected = false;
    if (App.world.camMode === 'eyes') App.world.applyCamera(true);
    D11.drawFieldMap($('#fmap'), P.ball, G.M, { assist: G.M.difficulty === 'beginner', labels: App.settings.labels });
    $('#fmNote').textContent = G.M.difficulty === 'beginner' ? '(assisted)' : '(count it yourself)';
    updateHud();
    renderControls();
    if (App.introPending) { App.introPending = false; App.world.time = -(HE.preRoll(P.ball.D) + 0.3); App.world.dirty = true; await walkOut(); }
    if (App.newBatter) {
      App.newBatter = false;
      const nb = [I.striker, I.nonStriker].find(id => I.bat[id] && I.bat[id].b === 0 && !(G._bats && G._bats[id] && G._bats[id].checked));
      if (nb) {
        const bt = batFor(G, nb);
        const v = await modal('New batter', `<p>${esc(nameOf(G, nb))} walks out to bat.</p><p class="muted">Umpires can check an incoming batter’s bat with the gauge before he takes guard.</p>`, [{ id: 'check', label: 'Check the bat', primary: true }, { id: 'skip', label: 'Let him take guard' }]);
        if (v === 'check') await batCheck(nb, true);
        else if (!bt.gauge) G.manage.push({ kind: 'batcheck', title: 'Bat check: ' + nameOf(G, nb), ok: false, why: 'His bat was over the limits and would not have passed the gauge. Checking incoming batters’ bats catches this.', law: 'Law 5; Appendix B', weight: 1, clock: G.book.clock });
      }
    }
    // skip mode: routine balls with nothing to decide pass quickly (a share of them still play, so a played ball tells you nothing)
    if (G.mode === 'skip' && isRoutine(P)) {
      const r = HE.rng(D11.hash(G.M.seed, 'decoy', P.ctx.inn, P.ctx.idx));
      if (r() > 0.25) {
        const e = G.decide({});
        e.graded = []; // a skipped routine ball is not marked: nothing needed deciding
        e.skipped = true;
        afterDecided(e, true);
        return;
      }
    }
    App.world.time = -(HE.preRoll(P.ball.D) + 0.3);
    App.tEnd = P.ball.tEnd + 0.4;
    App.tDecide = decideTime(P.ball, App.tEnd);
    App.state = 'playing';
  }

  /** When the umpire has seen enough to decide: shortly after the last key moment of the ball. */
  function decideTime(b, tEnd) {
    let t = b.tContact != null && b.tContact > 0 ? b.tContact : (b.flight && b.flight.atCrease ? b.flight.atCrease.t : 0.7);
    if (b.res.runout && b.res.runout.tBreak != null) t = Math.max(t, b.res.runout.tBreak);
    if (b.res.catch && b.res.catch.t != null) t = Math.max(t, b.res.catch.t);
    if (b.res.stumping) t = Math.max(t, (b.tContact || 0.7) + 0.35);
    return Math.min(tEnd, t + 1.0);
  }

  function colours() {
    const G = App.G, I = G.book.cur();
    return { bat: G.M.squads[I.batSide].team.colour, field: G.M.squads[I.bowlSide].team.colour };
  }

  function isRoutine(P) {
    if (P.ball.appeal || P.ball.incidents.length || P.ball.nonStriker || P.ball.hitWicket) return false;
    for (const it of P.cc.items) {
      if (it.juris !== P.role) continue;
      if (it.close) return false;
      if (it.correct && it.correct !== 'notout') return false;
    }
    return true;
  }

  async function overStart() {
    const G = App.G, I = G.book.cur(), plan = G.M.plan[I.k];
    if (I.overs > 0 && plan.stopClockOvers.has(I.overs)) {
      const r = HE.rng(D11.hash(G.M.seed, 'stop', I.k, I.overs));
      const secs = r() < 0.75 ? 61 + Math.floor(r() * 25) : 45 + Math.floor(r() * 14);
      await situation('stopClock', { seconds: secs }, `<p>The stop clock for the start of over ${I.overs + 1} shows <b>${secs} s</b> when the bowler is ready. Warnings already given this innings: ${I.warnings.stopClock}.</p>`);
    }
    if (I.overRatePenalty && !I.overRateInformed) {
      await situation('overRate', {}, `<p>The scheduled time for the start of the final over has passed and the fielding side were not in position. The fourth umpire confirms it on the clock.</p><p class="muted">The fielding captain hasn’t moved anyone.</p>`);
    }
    // drinks at the midpoint (optional by agreement)
    if (I.overs === Math.floor(G.M.rules.overs / 2) && G.M.rules.overs >= 10 && !I._drinks) {
      I._drinks = true; G.book.clock += G.M.rules.drinks.seconds; G.book.note('drinks', 'Drinks break (2 min 30 s).'); msg('Drinks break: 2 min 30 s.', 'info');
    }
  }

  async function rainCheck(inc) {
    await situation('rain', inc, `<p>${esc(inc.text)} The bowler is slipping in his run-up. You do the thumb test at the crease.</p><canvas id="thumbCv" width="260" height="120"></canvas><p class="muted">Rule of thumb: if it sinks half an inch (about 12 mm) or more, the ground is unfit.</p>`, wrap => {
      const g = $('#thumbCv', wrap).getContext('2d');
      g.fillStyle = '#5a3d24'; g.fillRect(0, 70, 260, 50); g.fillStyle = '#3c8a43'; g.fillRect(0, 64, 260, 8);
      const depth = inc.thumbMm * 1.6;
      g.fillStyle = '#c58c63'; g.beginPath(); g.ellipse(130, 50 + depth, 16, 34, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = '12px system-ui'; g.fillText('≈ ' + inc.thumbMm + ' mm', 160, 100);
    });
  }

  /** Generic management situation dialog. */
  async function situation(kind, inc, html, onOpen) {
    const S = D11.SITUATIONS[kind], O = D11.MANAGE_OPTIONS;
    const opts = S.options;
    const body = html + `<div class="opts ${S.multi ? 'multi' : ''}">${opts.map(o => `<label><input type="${S.multi ? 'checkbox' : 'radio'}" name="sit" value="${o}"> ${esc(O[o])}</label>`).join('')}</div>`;
    const chosen = await modal(S.title, body, [{ id: 'go', label: 'Decide', primary: true, collect: w => { const v = $$('input[name=sit]:checked', w).map(x => x.value); return v.length ? v : false; } }], { onOpen });
    const res = D11.judgeSituation(App.G, kind, inc, chosen);
    await modal(res.ok ? 'Correct' : res.partial ? 'Partly right' : 'Not the right action', `<p>${esc(res.why)}</p><p class="law">${esc(res.law)}</p>${res.ok ? '' : '<p class="muted">Correct: ' + res.correct.map(c => esc(O[c])).join('; ') + '</p>'}`);
    updateHud();
    return res;
  }

  // ---------- controls ----------
  function renderControls() {
    const P = App.P, G = App.G, c = App.calls, role = P ? P.role : G.role();
    const a = P && P.ball.appeal;
    const appealMine = a && D11.appealJuris(P.ball) === role;
    const I = G.book.cur();
    const deciding = App.state === 'deciding' || App.state === 'playing';
    const btn = (id, label, on, dis, title) => `<button class="cbtn ${on ? 'on' : ''}" data-c="${id}" ${dis ? 'disabled' : ''} title="${esc(title || '')}">${label}</button>`;
    const B = role === 'BEU';
    $('#controls').innerHTML = `
      <div class="cgroup"><span class="cl">Delivery</span>
        ${btn('nb', 'No ball', !!c.nb, !deciding, B ? 'Front foot, back foot, height, bouncers, bounces' : 'Field restrictions, keeper position')}
        ${btn('wide', 'Wide', !!c.wide, !deciding || !B, B ? '' : 'Your colleague’s call')}
        ${btn('deadBall', 'Dead ball', !!c.deadBall, !deciding || !B)}
      </div>
      <div class="cgroup"><span class="cl">Appeal</span>
        ${btn('out', 'Out', c.decision === 'out', !deciding || !a || !appealMine)}
        ${btn('notout', 'Not out', c.decision === 'notout', !deciding || !a || !appealMine)}
        ${btn('third', 'TV replay (3rd umpire)', false, !deciding || !canRefer(P), canRefer(P) ? 'Refer to the third umpire: multiple angles, frame by frame' : 'Only run outs, stumpings, hit wicket, bump-ball or boundary catches and boundaries can be referred by the on-field umpire (ICC PC 3.2)')}
      </div>
      <div class="cgroup"><span class="cl">Scoring</span>
        ${btn('b4', 'Four', c.boundary === 4, !deciding || !B)}${btn('b6', 'Six', c.boundary === 6, !deciding || !B)}
        ${btn('bye', 'Bye', c.extras === 'bye', !deciding || !B)}${btn('legbye', 'Leg bye', c.extras === 'legbye', !deciding || !B)}
        ${btn('short', 'One short', !!c.shortRuns, !deciding)}${btn('pen', '5 penalty (bat)', !!c.penalty, !deciding || !B)}
      </div>
      <div class="cgroup"><span class="cl">Manage</span>
        ${btn('consult', 'Consult colleague', false, !deciding)}
        ${btn('inspect', 'Inspect ball', false, App.state !== 'between')}
        ${btn('kit', 'Umpire’s kit', false, App.state !== 'between')}
        ${btn('bigscreen', 'Replays', false, App.state !== 'between' || !App.entry)}
        ${btn('over', 'Over', false, App.state !== 'between' || !B)}
        ${btn('next', 'Next ball ▶', false, App.state !== 'between')}
      </div>
      <div class="cgroup confirm">${btn('confirm', 'Signal to scorers', false, App.state !== 'deciding')}</div>
      ${App.state === 'deciding' && c.nb ? `<div class="nbwhy">No ball for: <select id="nbWhy">${(B ? ['frontFoot', 'backFoot', 'height', 'bouncer', 'bounces'] : ['field', 'keeper']).map(k => `<option value="${k}" ${c.nb === k ? 'selected' : ''}>${{ frontFoot: 'front foot', backFoot: 'back foot', height: 'full toss above waist', bouncer: 'second bouncer', bounces: 'bounced more than once', field: 'fielding restrictions', keeper: 'keeper in front of stumps' }[k]}</option>`).join('')}</select></div>` : ''}`;
    $$('#controls [data-c]').forEach(b => b.onclick = () => control(b.dataset.c));
    if ($('#nbWhy')) $('#nbWhy').onchange = e => { App.calls.nb = e.target.value; };
    $('#vReplay').classList.toggle('hidden', !(G.M.difficulty === 'beginner' && App.state === 'deciding' && App.replays < 1));
    $('#vReplay').onclick = () => { App.replays++; App.world.time = -0.5; App.state = 'playing'; App.slow = 0.5; App.tEnd = P.ball.tEnd + 0.4; App.tDecide = App.tEnd; App._replaying = true; renderControls(); };
  }

  function canRefer(P) {
    if (!P) return false;
    const a = P.ball.appeal;
    if (a && D11.appealJuris(P.ball) === P.role && ['runout', 'stumped', 'hitwicket'].includes(a.type)) return true;
    if (a && a.type === 'caught' && (a.bump || (P.ball.res.catch && P.ball.res.catch.boundaryCatch)) && P.role === 'BEU') return true;
    if (P.role === 'BEU' && P.ball.hit && P.ball.hit.flight.rope) return true;
    return false;
  }

  function control(id) {
    const c = App.calls, P = App.P;
    const B = P && P.role === 'BEU';
    switch (id) {
      case 'nb': c.nb = c.nb ? null : (B ? 'frontFoot' : 'field'); if (c.nb) c.wide = false; break;
      case 'wide': c.wide = !c.wide; if (c.wide && c.nb) { c.nb = null; toast('A no ball takes precedence over a wide (Law 21.14). No ball cleared.'); } break;
      case 'deadBall': c.deadBall = !c.deadBall; if (c.deadBall) { c.boundary = 0; } break;
      case 'out': c.decision = c.decision === 'out' ? null : 'out'; if (c.decision === 'out' && P.ball.appeal.type === 'caught') c.boundary = 0; App.world.showOut = c.decision === 'out'; App.world.dirty = true; break;
      case 'notout': c.decision = c.decision === 'notout' ? null : 'notout'; App.world.showOut = false; App.world.dirty = true; break;
      case 'b4': c.boundary = c.boundary === 4 ? 0 : 4; if (c.boundary) c.deadBall = false; break;
      case 'b6': c.boundary = c.boundary === 6 ? 0 : 6; if (c.boundary) { c.deadBall = false; if (c.extras) { c.extras = null; toast('Byes and leg byes cannot be six.'); } } break;
      case 'bye': c.extras = c.extras === 'bye' ? null : 'bye'; if (c.extras && c.boundary === 6) c.boundary = 0; break;
      case 'legbye': c.extras = c.extras === 'legbye' ? null : 'legbye'; if (c.extras && c.boundary === 6) c.boundary = 0; break;
      case 'short': c.shortRuns = c.shortRuns ? 0 : 1; break;
      case 'pen': c.penalty = c.penalty ? 0 : 5; break;
      case 'consult': return consult();
      case 'third': return thirdUmpire();
      case 'inspect': return inspectBall();
      case 'kit': return umpireKit();
      case 'bigscreen': return bigScreen();
      case 'over': return callOver();
      case 'next': return nextBall();
      case 'confirm': return confirmSignals();
    }
    renderControls();
  }

  function afterPlay() {
    if (App._replaying) { App._replaying = false; App.slow = 1; renderControls(); return; }
    const P = App.P;
    renderControls();
    // the colleague may consult you on a close call in their jurisdiction
    if (P.consultAsked.length) {
      const it = P.cc.items.find(x => x.key === P.consultAsked[0]);
      msg(`<b>${esc(App.G.M.officials.partner)}</b> (${P.role === 'BEU' ? 'square leg' : 'bowler’s end'}) catches your eye: “Did you get a good look at that one?” ${it.appealType ? '(' + it.appealType + ')' : ''}`, 'ask');
      App.consultPending = it;
      modal('Your colleague asks', `<p>${esc(App.G.M.officials.partner)} has a close ${esc(it.appealType || '')} decision and asks what you saw from your position.</p>`, [{ id: 'out', label: 'I think it’s out' }, { id: 'notout', label: 'I think it’s not out' }, { id: 'skip', label: 'I didn’t see it clearly', primary: true }]).then(v => { App.consultAnswer = v === 'skip' ? null : v; });
    }
    if (App.settings.mode !== 'skip' && !P.ball.appeal) $('#vHint').textContent = 'Make your calls, then signal to the scorers.';
  }

  function consult() {
    const P = App.P;
    // the colleague's view: position-limited and imperfect
    const r = HE.rng(D11.hash(App.G.M.seed, 'consult', P.ball.id));
    const mine = P.cc.items.filter(it => it.juris === P.role && !it.silent);
    const lines = [];
    for (const it of mine) {
      const seesWell = P.role === 'BEU' ? ['shortRun'].includes(it.key) || (it.key === 'decision' && ['caught'].includes(it.appealType)) : ['nbS'].includes(it.key) === false;
      const good = r() < (seesWell ? 0.85 : 0.55);
      const v = good ? it.correct : (typeof it.correct === 'boolean' ? !it.correct : it.correct ? null : it.correct);
      if (it.key === 'decision') lines.push(seesWell ? (v === 'out' ? '“From where I was, I think that’s out.”' : '“I don’t think that’s out.”') : '“I didn’t have a good angle on that, it’s yours.”');
      if (it.key === 'shortRun' && it.correct) lines.push(good ? '“He looked short at my end on the first.”' : '“Looked fine at my end.”');
    }
    App.G.manage.push({ kind: 'consult', title: 'Consulted colleague', ok: true, why: 'Consulting on a doubtful decision is good practice.', law: 'Technique Manual: teamwork', weight: 0, clock: App.G.book.clock });
    modal('Consult your colleague', `<p>${lines.length ? lines.map(esc).join('<br>') : '“Nothing from my side.”'}</p><p class="muted">Your colleague’s view is limited by where they stood. The decision is still yours.</p>`);
  }

  async function confirmSignals() {
    const G = App.G, P = App.P, c = App.calls;
    const user = { nb: c.nb || null, wide: !!c.wide, decision: c.decision || (P.ball.appeal && D11.appealJuris(P.ball) === P.role ? 'notout' : null), boundary: c.boundary || 0, extras: c.extras || null, deadBall: !!c.deadBall, shortRuns: c.shortRuns || 0, penalty: c.penalty || 0, consultAnswer: App.consultAnswer || null };
    if (App.referred) Object.assign(user, App.referred);
    App.consultAnswer = null;
    const e = G.decide(user, {});
    if (App.referred) e.referred = true;
    afterDecided(e, false);
  }

  async function afterDecided(e, quick) {
    const G = App.G;
    App.entry = e;
    App.state = 'between';
    const sig = e.signals;
    const o = e.o;
    const words = (o.wicket ? 'OUT • ' : '') + (o.total ? o.total + ' run' + (o.total === 1 ? '' : 's') : 'no run') + (sig.length ? ' • ' + sig.join(', ') : '');
    if (!quick) {
      const mine = e.graded.filter(g => g.owner !== 'partner');
      const wrong = mine.filter(g => !g.ok);
      const verdict = o.wicket ? '<span class="state out">Out</span>' : (e.ball.appeal ? '<span class="state notout">Not out</span>' : '');
      $('#sig').innerHTML = `<div class="lt-k">Ball ${e.ctx.over}.${e.ctx.legalInOver + (e.ball.illegal ? 0 : 1)} • Signal</div><div class="lt-main">${verdict} ${esc(sig.length ? sig.join(' · ') : 'No signal needed')}</div>` +
        (mine.length ? `<div class="lt-grade ${wrong.length ? 'bad' : 'ok'}">${wrong.length ? esc(wrong.length + ' call' + (wrong.length === 1 ? '' : 's') + ' to review: ' + wrong.map(g => fmtCall(g.key, g.correct)).join(', ')) : 'All your calls correct'}</div>` : '');
      $('#sig').classList.remove('hidden');
      $('#banner').classList.add('hidden');
      $('#vHint').textContent = 'Between balls: turn to look around, open the kit or replays, then Next ball.';
      msg(`Scorers acknowledge: ${esc(words)}`, 'ok');
      // the colleague's signals in their jurisdiction
      const pItems = e.graded.filter(g => g.owner === 'partner');
      for (const g of pItems) msg(`${esc(G.M.officials.partner)} called ${esc(fmtCall(g.key, g.made))}.`, 'info');
      const pSig = [];
      if (e.role === 'SEU') { if (e.calls.nbB) pSig.push('No ball'); if (e.calls.wide) pSig.push('Wide'); if (e.calls.boundary) pSig.push(e.calls.boundary === 6 ? 'Six' : 'Four'); if (e.calls.extras) pSig.push(e.calls.extras === 'bye' ? 'Bye' : 'Leg bye'); if (e.calls.decision && D11.appealJuris(e.ball) === 'BEU') pSig.push(e.calls.decision === 'out' ? 'Out' : 'Not out'); }
      if (pSig.length) msg(`${esc(G.M.officials.partner)} signals: ${esc(pSig.join(', '))}.`, 'info');
      if (o.wicket && App.settings.audio) crowd(1);
      if (e.calls.boundary && App.settings.audio) crowd(0.8);
      commentary(e);
    } else msg(`<span class="muted">Ball ${e.ctx.over}.${e.ctx.legalInOver + 1}: ${esc(words)}</span>`);
    // reviews
    const rv = G.maybePlayerReview(e);
    if (rv) await showReview(e, rv);
    // post-ball situations
    for (const inc of e.ball.incidents.filter(x => !x.pre)) await postIncident(inc, e);
    if (e.o.wicket && !quick && App.world) {
      const wk = e.o.wicket;
      App.world.walkOff = { who: wk.batter === e.ball.strikerId ? 'S' : 'N', t: 0 };
      App.world.camMode = 'eyes'; App.world.head = null;
      msg(esc(nameOf(G, wk.batter)) + ' walks off to the pavilion.', 'info');
      App.newBatter = true;
    }
    if (o.wicket) await maybeTimedOut(e);
    if (G.mode !== 'skip' || !quick) store.set('save', G.save());
    if (e.partnerCalledOver) msg(`${esc(G.M.officials.partner)} calls “Over”. You swap: you go to the bowler’s end for the next over.`, 'info');
    updateHud();
    if (G.book.cur().done) { renderControls(); return inningsOver(); }
    renderControls();
    if (quick) setTimeout(() => { if (App.state === 'between' && App.G === G) autoAdvance(); }, reduced() ? 50 : 350);
    else if (G.mode === 'skip') $('#vHint').textContent = 'Press Next ball (or Over when six are counted).';
  }

  function autoAdvance() {
    const G = App.G, I = G.book.cur();
    // skip mode never calls Over for you: if your counter is at six, it stops and waits
    if (G.role() === 'BEU' && I.legalInOver >= 6) { msg('Your counter says six. Call “Over” when you’re ready.', 'ask'); renderControls(); return; }
    nextBall();
  }

  function fmtCall(key, v) {
    switch (key) {
      case 'nbB': case 'nbS': return v ? 'no ball' : 'fair delivery';
      case 'wide': return v ? 'wide' : 'not wide';
      case 'decision': return v === 'out' ? 'out' : 'not out';
      case 'boundary': return v ? v === 6 ? 'six' : 'four' : 'no boundary';
      case 'extras': return v ? v === 'bye' ? 'byes' : 'leg byes' : 'no byes';
      case 'deadBall': return v ? 'dead ball' : 'ball live';
      case 'shortRun': return v ? 'one short' : 'runs good';
      case 'penalty': return v ? v + ' penalty runs' : 'no penalty';
    }
    return String(v);
  }

  /** A fielder's position name to the nearest fielder on this ball. */
  function fielderNear(ball, where) {
    const off = ball.off || 1, Lp = 20.12;
    const spot = { cover: [off * 22, Lp - 9], midoff: [off * 13, 2], squareleg: [-off * 22, Lp], midon: [-off * 13, 2] }[where] || [off * 20, Lp - 8];
    let j = 1, best = 1e9;
    ball.field.forEach((f, k) => { if (f.keeper) return; const d = Math.hypot(f.x - spot[0], f.z - spot[1]); if (d < best) { best = d; j = k; } });
    return j;
  }

  /** Play something out on the field and let the umpire's eyes go to it. */
  function watchScene(kind, j, dur, caption, big) {
    const w = App.world;
    if (!w || !w.ball) return Promise.resolve();
    w.head = null;
    w.scene = { kind, j, t: 0, dur, big: !!big };
    const cap = document.createElement('div');
    cap.className = 'scenecap' + (big ? ' big' : '');
    cap.innerHTML = caption;
    (w.cv.parentElement || document.body).appendChild(cap);
    return new Promise(res => {
      const iv = setInterval(() => {
        if (!w.scene || w.scene.t >= dur || !document.body.contains(w.cv)) { clearInterval(iv); w.scene = null; w._sceneBall = null; w.dirty = true; cap.remove(); res(); }
      }, 80);
    });
  }

  async function postIncident(inc, e) {
    const G = App.G;
    if (inc.kind === 'tamper') {
      if (inc.scene) {
        const j = fielderNear(e.ball, inc.where);
        await watchScene(inc.scene, j, inc.scene === 'mouth' ? 5.5 : 5, '<span class="dot"></span> Between balls: something catches your eye');
        if (inc.bigScreen) {
          await modal('The big screen', `<p>The crowd starts to boo: the host broadcaster is showing the same fielder on the big screen. The TV umpire comes on the radio: <i>“Are you watching this? He’s got something yellow and he’s put it down his trousers.”</i></p>`, [{ id: 'go', label: 'Watch the big screen', primary: true }]);
          await watchScene('sandpaper', j, 5, '<span class="live">BIG SCREEN</span> Replay from the broadcast camera', true);
          await modal('You call the fielder over', `<p>You ask him what is in his pocket. He pulls out a black cloth for his sunglasses and shows it to you.</p>`, [{ id: 'go', label: 'Continue', primary: true }]);
        }
      }
      const first = await modal('You notice something', `<p>${esc(inc.text)}</p>`, [{ id: 'none', label: 'Carry on (no action)' }, { id: 'inspect', label: 'Call for the ball', primary: true }]);
      if (first === 'none') { D11.judgeSituation(G, 'tamper', inc, ['none']); if (inc.illegal) msg('You let it go.', ''); return; }
      await inspectBall(inc);
      const O = D11.MANAGE_OPTIONS;
      const ch = await modal('Your decision on the ball', `<div class="opts multi">${D11.SITUATIONS.tamper.stage2.map(o => `<label><input type="checkbox" name="sit" value="${o}"> ${esc(O[o])}</label>`).join('')}</div>`, [{ id: 'go', label: 'Decide', primary: true, collect: w => { const v = $$('input[name=sit]:checked', w).map(x => x.value); return v.length ? v : false; } }]);
      const res = D11.judgeSituation(G, 'tamper', inc, ch);
      await modal(res.ok ? 'Correct' : res.partial ? 'Partly right' : 'Not the right action', `<p>${esc(res.why)}</p><p class="law">${esc(res.law)}</p>${res.ok ? '' : '<p class="muted">Correct: ' + res.correct.map(c => esc(O[c])).join('; ') + '</p>'}`);
      return;
    }
    if (inc.kind === 'protected') { App.world.showProtected = true; App.world.dirty = true; await situation('protected', inc, `<p>${esc(inc.text)}</p><p class="muted">You can see ${inc.footmarks} fresh footmarks inside the protected area (from 1.52 m in front of the popping crease, 0.305 m either side of the middle stump line). Warnings to this side so far: ${G.book.cur().warnings.protected}.</p>`); return; }
    if (inc.kind === 'dissent') { inc.text = (inc.severity === 'serious' ? 'The batter stands his ground, points his bat at you and shouts as he leaves.' : 'The bowler throws his hands up, shakes his head and mutters as he walks back.'); await situation('dissent', inc, `<p>${esc(inc.text)}</p>`); return; }
    if (inc.kind === 'injury') { await situation('injury', inc, `<p>${esc(inc.text)} ${inc.concussion ? 'He gets up slowly and seems unsteady on his feet.' : 'He gets up, shakes his head and signals he is fine.'}</p>`); return; }
    if (inc.kind === 'ballDamaged') { await inspectBall(inc); await situation('ballDamaged', inc, `<p>${esc(inc.text)}</p><p class="muted">Gauge ring: ${inc.outOfShape ? 'the ball will not pass through one way.' : 'passes through both ways.'}</p>`); return; }
    if (inc.kind === 'lostBall') { await lostBall(inc); return; }
    if (inc.kind === 'helmet') return; // handled by the dead-ball and penalty calls
    if (inc.kind === 'fakeField') { await situation('fakeField', inc, `<p>${esc(inc.text)}</p><p class="muted">You saw it in the play. You can also watch it again on the big screen after you decide.</p>`); return; }
    if (inc.kind === 'keeperGloves') { await situation('keeperGloves', inc, `<p>${esc(inc.text)}</p>`); return; }
    if (inc.kind === 'suspectAction') {
      await modal('The bowler’s action', `<p>${esc(inc.text)}</p><p class="muted">Watch the delivery again side on before you decide.</p>`, [{ id: 'go', label: 'Open the replay', primary: true }]);
      await replayRoom(e.ball, { title: 'Bowling action', sub: 'Side on: watch the bowling arm in the delivery stride', tKey: -0.12, done: 'Back to the middle' });
      await situation('suspectAction', inc, `<p>${inc.bent ? 'The arm looked bent at the elbow, then straight at release.' : 'The arm looked straight.'}</p>`);
      return;
    }
  }

  async function maybeTimedOut(e) {
    const G = App.G;
    if (e.ctx.inn !== 1 || G.M.plan[1].plan.get(e.ctx.idx) !== 'timedOutRisk') return;
    const r = HE.rng(D11.hash(G.M.seed, 'timed', e.ctx.idx));
    const seconds = r() < 0.6 ? 125 + Math.floor(r() * 40) : 80 + Math.floor(r() * 30);
    const appeal = seconds > 120 && r() < 0.8;
    await situation('timedOut', { seconds, appeal }, `<p>The new batter walks out, then stops at the edge of the square: his helmet strap has snapped and he waves for another helmet.</p><p>The fourth umpire’s watch: <b>${seconds} s</b> since the dismissal. ${appeal ? 'The fielding captain appeals and does not withdraw it when you ask.' : 'No appeal from the fielding side.'}</p>`);
  }

  async function lostBall(inc) {
    const G = App.G;
    const box = D11.ballBox(G, 12);
    const age = G.book.cur().ballAge;
    const lost = { overs: age, shine: G.ballCondition.shine, scuffs: G.ballCondition.scuffs };
    let pick = null;
    await modal('Lost ball', `<p>${esc(inc.text)} You have the picture from the last break and a box of 12 used balls. Choose the one closest in wear (Law 4.5).</p>
      <div class="lostrow"><div><canvas id="lostCv" width="110" height="110"></canvas><div class="muted">Lost ball (last photo, ${age} overs old)</div></div></div>
      <div class="boxgrid">${box.map((b, i) => `<button class="boxball" data-i="${i}"><canvas width="70" height="70"></canvas><span>${esc(b.id)}</span></button>`).join('')}</div>`,
    [{ id: 'go', label: 'Use this ball', primary: true, collect: () => pick == null ? false : pick }], {
      wide: true,
      onOpen: w => {
        drawBallCv($('#lostCv', w), lost, 0.4);
        $$('.boxball', w).forEach(b => { const bb = box[+b.dataset.i]; drawBallCv($('canvas', b), bb, 0.4); b.onclick = () => { pick = +b.dataset.i; $$('.boxball', w).forEach(x => x.classList.toggle('on', x === b)); }; });
      }
    });
    const chosen = box[pick];
    const diff = Math.abs(chosen.overs - age);
    const best = box.reduce((m, b) => Math.abs(b.overs - age) < Math.abs(m.overs - age) ? b : m, box[0]);
    const ok = diff <= Math.abs(best.overs - age) + 0.5;
    const fieldHappy = chosen.overs >= age - 1.5, batHappy = chosen.overs <= age + 1.5;
    const capF = D11.CAPTAIN_TYPES[G.M.squads[G.book.cur().bowlSide].captainType], capB = D11.CAPTAIN_TYPES[G.M.squads[G.book.cur().batSide].captainType];
    const lines = [];
    lines.push('Fielding captain: ' + (fieldHappy ? '“Fine by us.”' : '“That’s far older than ours, it won’t swing!”'));
    lines.push('Batting captain: ' + (batHappy ? '“Happy with that.”' : '“That’s a newer ball than the one we lost.”'));
    const res = { kind: 'lostBall', title: 'Lost ball replacement', ok, partial: !ok && diff < 4, why: `You chose ${chosen.id} (about ${chosen.overs} overs old) for a ball ${age} overs old. The closest in the box was ${best.id} (${best.overs} overs). Law 4.5: replace it with a ball of similar wear and tell the batters and the fielding captain.`, law: 'Law 4.5', weight: 1.5, clock: G.book.clock };
    G.manage.push(res);
    G.book.note('ball', 'Lost ball replaced with ' + chosen.id + '.');
    G.ballCondition = Object.assign({}, G.ballCondition, { shine: chosen.shine, scuffs: chosen.scuffs, id: chosen.id });
    await modal(ok ? 'Both sides accept' : 'Questions from the captains', `<p>${lines.map(esc).join('<br>')}</p><p>${esc(res.why)}</p>${!ok && (capF.dissent > 0.1 || capB.dissent > 0.1) ? '<p class="muted">You explain that the ball is your decision, and play resumes.</p>' : ''}`);
  }

  async function inspectBall(inc) {
    const G = App.G;
    const now = Object.assign({}, G.ballCondition);
    const last = G.lastBallRecord.cond || { shine: Math.min(1, now.shine + 0.03), scuffs: Math.max(0, now.scuffs - 0.04), seam: now.seam };
    const age = G.book.cur().ballAge || 0;
    now.overs = age; last.overs = Math.max(0, age - 2);
    await modal('Ball inspection', `<p>Turn the ball in your hand (drag it) and compare it with your record from the last inspection. ${inc ? '' : '<span class="muted">(Routine check)</span>'}</p>
      <div class="inspect"><div><canvas id="insNow" width="280" height="280" class="grab"></canvas><div class="muted">${esc(G.ballCondition.id)} now • ${age} overs old</div></div>
        <div><canvas id="insLast" width="160" height="160"></canvas><div class="muted">Your last record</div>
          <div class="benchtools"><button class="btn small" id="insRing">Ring gauges</button><div class="readout" id="insRingR">Checks it is still round</div></div></div></div>`, [{ id: 'ok', label: 'Done', primary: true }], {
      wide: true,
      onOpen: w => {
        const sp = spinnable($('#insNow', w), now, st => drawBallCv($('#insLast', w), last, st.rot, { tilt: st.tilt }));
        drawBallCv($('#insLast', w), last, sp.st.rot, { tilt: sp.st.tilt });
        $('#insRing', w).onclick = () => { $('#insRingR', w).innerHTML = (now.shape && now.shape < 1) ? '<b>It will not pass the large ring one way round: out of shape.</b>' : 'Passes the large ring every way round; does not drop through the small one.'; };
      }
    });
    G.lastBallRecord = { cond: now, clock: G.book.clock };
    if (!inc) G.manage.push({ kind: 'inspect', title: 'Routine ball inspection', ok: true, why: 'Regular inspection of the ball is good practice (Law 41.3.1).', law: 'Law 41.3', weight: 0, clock: G.book.clock });
  }

  function callOver() {
    const G = App.G, I = G.book.cur();
    const n = I.legalInOver;
    G.book.callOver('user');
    const msgText = n === 6 ? 'You call “Over” and hand the bowler his cap.' : `You call “Over” after ${n} legal balls. It stands as called (Law 17.5).`;
    msg(msgText, n === 6 ? 'ok' : 'bad');
    msg('You walk to square leg for the next over.', 'info');
    store.set('save', G.save());
    if (G.book.cur().done) return inningsOver();
    updateHud();
    nextBall();
  }

  async function showReview(e, rv) {
    const ball = e.ball;
    await modal(`Review: ${esc(rv.by)}`, `<p>${rv.side === e.ctx.batSide ? 'The batter makes the T sign.' : 'The fielding captain signals for a review.'} Your decision: <b>${rv.original === 'out' ? 'Out' : 'Not out'}</b>.</p>
      <div class="tvgrid"><canvas id="rvCv" class="tv"></canvas><canvas id="rvSnd" class="snd"></canvas></div>
      <p>${esc(rv.tech)}</p><p class="big">${rv.overturn ? 'Decision overturned' : rv.uc ? 'Umpire’s call: your decision stands' : 'Decision stands'}</p>
      <p class="muted">${rv.overturn ? 'Change your signal: revoke it and give the new decision.' : ''} Reviews left for ${esc(rv.by)}: ${App.G.book.inns[e.ctx.inn].reviews[rv.side]}.</p>`, [{ id: 'ok', label: 'Continue', primary: true }], {
      wide: true,
      onOpen: w => {
        const cv = $('#rvCv', w);
        if (ball.appeal.type === 'lbw' && ball.D && ball.D.struck) {
          const v = new HE.View3D(cv); v.setDelivery(ball.D); v.setView('hawk'); v.cam = JSON.parse(JSON.stringify(HE.VIEWS.hawk)); v.goal = null; v.people = 'ghost'; v.cloudOn = true; v.time = 0;
          const t0 = performance.now();
          const anim = () => { if (!document.body.contains(cv)) return; v.time = Math.min(2.2, (performance.now() - t0) / 1000 * 0.8); v.render(); if (v.time < 2.2) requestAnimationFrame(anim); };
          requestAnimationFrame(anim);
        } else {
          const W = D11.makeWorld(cv); W.setBall(ball, App.G.M, 'BEU', colours()); W.camMode = 'tv:keeperEnd'; W.applyCamera(true); W.time = ball.tContact; W.render();
        }
        drawEdgeTrace($('#rvSnd', w), ball);
      }
    });
    msg(`Review by ${esc(rv.by)}: ${rv.overturn ? 'overturned' : 'stands'}.`, rv.overturn ? 'bad' : 'ok');
  }

  function drawEdgeTrace(cv, ball) {
    const ev = [];
    const tc = ball.D && ball.D.struck ? ball.D.impact.t : ball.tContact;
    if (ball.contact === 'pad' || ball.contact === 'body') { ev.push({ t: tc, kind: 'pad', amp: 0.55 }); if (ball.res.lbw && ball.res.lbw.batFirst) ev.push({ t: tc - 0.0045, kind: 'bat', amp: 0.9 }); }
    if (ball.contact === 'edge') ev.push({ t: tc, kind: 'bat', amp: ball.res.edge && ball.res.edge.thick ? 0.95 : 0.7 });
    if (ball.contact === 'nearMiss') ev.push({ t: tc + 0.012, kind: 'click', amp: 0.3 });
    if (ball.contact === 'bat') ev.push({ t: tc, kind: 'bat', amp: 1 });
    const fake = { P: ball.D ? ball.D.P : { speedKmh: 120, length: 5 }, _sound: ev, struck: false };
    HE.drawSound(cv, fake, tc - 0.04, tc + 0.04, 99, { label: 'Edge detection (sound)' });
  }

  // ---------- third umpire ----------
  async function thirdUmpire() {
    const P = App.P, G = App.G, b = P.ball;
    const a = b.appeal;
    const kind = a ? a.type : 'boundary';
    const cams = kind === 'runout' || kind === 'stumped' ? ['sideOn', 'behindBowler', 'keeperEnd', 'high'] : kind === 'caught' || kind === 'boundary' ? ['rope', 'high', 'behindBowler'] : ['keeperEnd', 'behindBowler', 'sideOn'];
    const tKey = kind === 'runout' ? b.res.runout.tBreak : kind === 'stumped' ? b.tContact + 0.25 : b.res.catch ? b.res.catch.t : b.hit && b.hit.flight.rope ? b.tContact + b.hit.flight.rope.t : b.tContact;
    msg('You make the TV signal and talk to ' + esc(G.M.officials.third) + ' on the radio.', 'info');
    await replayRoom(b, { title: 'Third umpire: ' + G.M.officials.third, sub: 'TV replay • ' + ({ runout: 'run out', stumped: 'stumping', caught: 'catch', boundary: 'boundary' }[kind] || kind), tKey, cams: cams.concat(['frontFoot']).filter((c, i, a) => a.indexOf(c) === i), done: 'Ask for the decision' });
    // the third umpire's decision comes from the replays (the truth as the cameras show it)
    const cc = P.cc;
    const ref = {};
    let text = '';
    if (a) { const it = cc.items.find(x => x.key === 'decision'); ref.decision = it.correct; text = (it.correct === 'out' ? 'OUT' : 'NOT OUT') + ': ' + it.why; }
    if (b.hit && b.hit.flight.rope && !(a && cc.calls.decision === 'out')) { ref.boundary = cc.calls.boundary; text += (text ? ' ' : '') + (cc.calls.boundary === 6 ? 'SIX' : cc.calls.boundary === 4 ? 'FOUR' : 'No boundary') + '.'; }
    // a front-foot check on any wicket ball
    if (a && ref.decision === 'out' && b.nbTruth.some(n => n.kind === 'frontFoot')) text += ' Front-foot check: no ball. Not out.';
    App.referred = ref;
    Object.assign(App.calls, ref);
    const closeIt = cc.items.find(x => (x.key === 'decision' && a) || x.key === 'boundary');
    const necessary = closeIt && (closeIt.close || (b.res.runout && b.res.runout.close) || (b.res.stumping && b.res.stumping.close) || (b.res.catch && b.res.catch.boundaryCatch) || (a && a.bump));
    G.manage.push({ kind: 'referral', title: 'Referral to the third umpire', ok: !!necessary, partial: !necessary, why: necessary ? 'A close decision: referring it was right.' : 'This one was clear from the field. Referring obvious decisions wastes time; trust what you saw.', law: 'ICC PC 3.2 (third umpire)', weight: 1, clock: G.book.clock });
    await modal('Decision', `<p class="big">${esc(text)}</p><p class="muted">The big screen shows the decision. Signal it to the scorers.</p>`);
    renderControls();
  }

  // ---------- the replay room: multiple angles, frame by frame ----------
  const CAM_NAMES = { sideOn: 'Side-on (crease)', frontFoot: 'Front foot', behindBowler: 'Behind the bowler', keeperEnd: 'Keeper end', high: 'Spider cam', rope: 'Boundary' };
  const FPS = 50;
  /** Full-screen replay room for a ball. opts: { title, sub, tKey, cams, done: button label } */
  function replayRoom(ball, opts) {
    opts = opts || {};
    const G = App.G;
    const cams = (opts.cams || ['sideOn', 'behindBowler', 'keeperEnd', 'high', 'frontFoot']).filter(c => c !== 'rope' || (ball.hit || ball.res.catch));
    const tKey = opts.tKey != null ? opts.tKey : (ball.tContact || 0.6);
    const t0 = -0.4, t1 = (ball.tEnd || tKey + 1.5) + 0.2;
    return new Promise(resolve => {
      const ov = document.createElement('div');
      ov.className = 'replay';
      ov.innerHTML = `
        <header class="rp-head"><div><div class="eyebrow">${esc(opts.sub || 'Replays')}</div><h2>${esc(opts.title || 'Replay')}</h2></div><button class="btn primary" id="rpDone">${esc(opts.done || 'Close')}</button></header>
        <div class="rp-body">
          <div class="rp-main"><canvas id="rpCv"></canvas>
            <div class="rp-osd"><span id="rpCam"></span><span id="rpFrame"></span><span id="rpSpeed"></span></div>
          </div>
          <div class="rp-angles">${cams.map((c, i) => `<button class="rp-angle ${i ? '' : 'on'}" data-cam="${c}"><canvas width="200" height="112"></canvas><span>${CAM_NAMES[c] || c}</span></button>`).join('')}</div>
        </div>
        <div class="rp-ctl">
          <div class="rp-track"><input type="range" id="rpScrub" min="${Math.round(t0 * FPS)}" max="${Math.round(t1 * FPS)}" value="${Math.round((tKey - 0.6) * FPS)}" aria-label="Scrub"><i id="rpKeyMark"></i></div>
          <div class="rp-btns">
            <button class="vbtn" data-a="start" title="Start">⏮</button>
            <button class="vbtn" data-a="-10" title="Back 10 frames">−10</button>
            <button class="vbtn" data-a="-1" title="Back one frame">◀ 1</button>
            <button class="vbtn big" data-a="play" id="rpPlay" title="Play / pause">▶</button>
            <button class="vbtn" data-a="+1" title="Forward one frame">1 ▶</button>
            <button class="vbtn" data-a="+10" title="Forward 10 frames">+10</button>
            <button class="vbtn" data-a="key" title="Jump to the key moment">Key moment</button>
            <span class="sep"></span>
            ${[0.125, 0.25, 0.5, 1].map(s => `<button class="vbtn ${s === 0.25 ? 'on' : ''}" data-speed="${s}">${s === 1 ? '1×' : '1/' + (1 / s) + '×'}</button>`).join('')}
            <span class="sep"></span>
            <label class="zoom">Zoom <input type="range" id="rpZoom" min="100" max="600" value="100"></label>
          </div>
          <p class="muted small rp-help">Drag the slider or use ← → (one frame) and space (play/pause). Cameras run at ${FPS} frames a second.</p>
        </div>`;
      document.body.appendChild(ov);
      const cv = $('#rpCv', ov);
      let frame = +$('#rpScrub', ov).value, playing = false, speed = 0.25, cam = cams[0], zoom = 1;
      const W = D11.makeWorld(cv); W.setBall(ball, G.M, 'BEU', colours());
      W.onDrag = () => false; W.onZoom = () => false; W.onUserMove = () => { };
      const setCam = instant => { W.camMode = 'tv:' + cam; const base = W.tvCam(cam); W.setEye(Object.assign({}, base, { fov: base.fov / zoom }), instant !== false); };
      const keyFrac = (tKey * FPS - t0 * FPS) / ((t1 - t0) * FPS);
      $('#rpKeyMark', ov).style.left = (keyFrac * 100) + '%';
      const thumbs = () => $$('.rp-angle', ov).forEach(b => {
        const tc = $('canvas', b);
        if (!b._w) { b._w = D11.makeWorld(tc); b._w.setBall(ball, G.M, 'BEU', colours()); b._w.onDrag = () => false; b._w.onZoom = () => false; b._w.camMode = 'tv:' + b.dataset.cam; b._w.applyCamera(true); }
        b._w.time = frame / FPS; b._w.dirty = true; b._w.render();
      });
      const show = () => {
        frame = Math.max(Math.round(t0 * FPS), Math.min(Math.round(t1 * FPS), frame));
        W.time = frame / FPS; W.dirty = true; W.render();
        $('#rpScrub', ov).value = frame;
        $('#rpFrame', ov).textContent = 'Frame ' + (frame - Math.round(t0 * FPS)) + ' • ' + (frame / FPS >= 0 ? '+' : '') + (frame / FPS).toFixed(2) + ' s';
        $('#rpCam', ov).textContent = CAM_NAMES[cam] || cam;
        $('#rpSpeed', ov).textContent = playing ? (speed === 1 ? 'Real time' : '1/' + (1 / speed) + ' speed') : 'Paused';
      };
      let thumbT = 0;
      const resize = () => { W.dirty = true; show(); thumbs(); };
      setCam(true); show(); setTimeout(resize, 30);
      let lastNow = 0, acc = 0;
      const tick = now => {
        if (!playing || !document.body.contains(ov)) return;
        const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0; lastNow = now;
        acc += dt * speed * FPS;
        while (acc >= 1) { frame++; acc -= 1; }
        if (frame >= t1 * FPS) { playing = false; $('#rpPlay', ov).textContent = '▶'; }
        show();
        if (now - thumbT > 250) { thumbT = now; thumbs(); }
        requestAnimationFrame(tick);
      };
      const toggle = () => { playing = !playing; $('#rpPlay', ov).textContent = playing ? '❚❚' : '▶'; if (playing) { if (frame >= t1 * FPS - 1) frame = Math.round(t0 * FPS); lastNow = 0; requestAnimationFrame(tick); } show(); };
      $$('[data-a]', ov).forEach(b => b.onclick = () => {
        const a = b.dataset.a;
        if (a === 'play') return toggle();
        playing = false; $('#rpPlay', ov).textContent = '▶';
        if (a === 'start') frame = Math.round(t0 * FPS);
        else if (a === 'key') frame = Math.round(tKey * FPS);
        else frame += +a;
        show(); thumbs();
      });
      $$('[data-speed]', ov).forEach(b => b.onclick = () => { speed = +b.dataset.speed; $$('[data-speed]', ov).forEach(x => x.classList.toggle('on', x === b)); show(); });
      $$('.rp-angle', ov).forEach(b => b.onclick = () => { cam = b.dataset.cam; $$('.rp-angle', ov).forEach(x => x.classList.toggle('on', x === b)); setCam(true); show(); });
      $('#rpScrub', ov).oninput = e => { playing = false; $('#rpPlay', ov).textContent = '▶'; frame = +e.target.value; show(); };
      $('#rpScrub', ov).onchange = thumbs;
      $('#rpZoom', ov).oninput = e => { zoom = +e.target.value / 100; setCam(true); show(); };
      const key = e => {
        if (e.key === 'ArrowLeft') { frame--; show(); e.preventDefault(); }
        else if (e.key === 'ArrowRight') { frame++; show(); e.preventDefault(); }
        else if (e.key === ' ') { toggle(); e.preventDefault(); }
      };
      document.addEventListener('keydown', key);
      window.addEventListener('resize', resize);
      $('#rpDone', ov).onclick = () => { playing = false; document.removeEventListener('keydown', key); window.removeEventListener('resize', resize); ov.remove(); resolve(); };
    });
  }

  /** Big-screen replays of the last ball between deliveries (what the crowd also sees). */
  async function bigScreen() {
    const e = App.entry; if (!e) return;
    const b = e.ball;
    const tKey = b.res.runout ? b.res.runout.tBreak : b.res.catch ? b.res.catch.t : b.tContact || 0.6;
    await replayRoom(b, { title: 'Last ball on the big screen', sub: 'Between deliveries • for your own learning; your decision has been given', tKey, done: 'Back to the middle' });
    App.world.dirty = true;
  }

  // ---------- the umpire's kit, between balls ----------
  async function umpireKit() {
    const G = App.G, I = G.book.cur();
    if (App.state === 'playing' || App.state === 'deciding') { toast('Finish this ball first: the kit is for between deliveries.'); return; }
    const bsq = G.M.squads[I.batSide];
    const striker = D11.player(bsq, I.striker);
    const bat = batFor(G, I.striker);
    const v = await modal('Umpire’s kit', `<p class="muted">What you carry on the field. Use it between deliveries.</p>
      <div class="kit">
        <button class="kitem" data-k="ball"><span class="ki">${icon('ball')}</span><b>Ball</b><small>Inspect the match ball, check its shape with the ring gauges</small></button>
        <button class="kitem" data-k="bat"><span class="ki">${icon('ruler')}</span><b>Bat gauge</b><small>Check ${esc(striker.name)}’s bat</small></button>
        <button class="kitem" data-k="light"><span class="ki">${icon('sun')}</span><b>Light meter</b><small>Take a reading for the conditions</small></button>
        <button class="kitem" data-k="counter"><span class="ki">${icon('hash')}</span><b>Counter</b><small>The six pebbles in your pocket</small></button>
        <button class="kitem" data-k="replay"${App.entry ? '' : ' disabled'}><span class="ki">${icon('play')}</span><b>Big-screen replay</b><small>Watch the last ball from every angle</small></button>
      </div>`, [{ id: 'close', label: 'Close' }], { onOpen: w => $$('.kitem', w).forEach(b => b.onclick = () => closeTop(b.dataset.k)) });
    const k = typeof v === 'string' && v !== 'close' ? v : null;
    if (k === 'ball') return inspectBall();
    if (k === 'bat') return batCheck(I.striker, false);
    if (k === 'light') return lightCheck();
    if (k === 'counter') { modal('Your counter', `<p>You move a pebble from one pocket to the other after every ball that counts. Right now: <b>${I.legalInOver}</b> in the left pocket.</p><p class="muted">Wides and no balls don’t count in the over (Laws 21.5, 22.5).</p>`); return; }
    if (k === 'replay') return bigScreen();
  }
  // resolve the top modal with a value from inside its body
  function closeTop(val) { const m = $$('.modal-wrap').pop(); if (m && m._resolve) m._resolve(val); }

  /** Each batter's bat: seeded, with a small chance an incoming batter's bat is over the limits. */
  function batFor(G, id) {
    G._bats = G._bats || {};
    if (G._bats[id]) return G._bats[id];
    const r = HE.rng(D11.hash(G.M.seed, 'bat', id));
    const b = { owner: id, width: +(10.4 + r() * 0.35).toFixed(2), depth: +(6.0 + r() * 0.6).toFixed(2), edge: +(3.4 + r() * 0.5).toFixed(2), length: +(85.5 + r() * 3).toFixed(1), gauge: true };
    const opener = G.M.prematch.bats.find(x => x.owner === nameOf(G, id));
    if (opener) Object.assign(b, opener, { owner: id });
    else if (r() < 0.12) { const k = ['width', 'depth', 'edge'][Math.floor(r() * 3)]; b[k] = { width: 10.94, depth: 6.84, edge: 4.16 }[k]; b.gauge = false; }
    G._bats[id] = b; return b;
  }
  function nameOf(G, id) { for (const s of ['home', 'away']) { const p = D11.player(G.M.squads[s], id); if (p) return p.name; } return id; }

  /** Pass a bat through the gauge. incoming: the batter has just walked out (IPL-style check). */
  async function batCheck(id, incoming) {
    const G = App.G, I = G.book.cur();
    const bt = batFor(G, id), name = nameOf(G, id);
    let pos = 0, verdict = null;
    await modal((incoming ? 'New batter: ' : 'Bat gauge: ') + name, `<p>${incoming ? esc(name) + ' walks out. Do you want to check the bat before he takes guard?' : 'Slide the gauge from the toe up the blade.'}</p>
      <canvas id="kbCv" width="560" height="130"></canvas>
      <label class="slider">Gauge position<input type="range" id="kbR" min="0" max="100" value="0"></label><p class="small" id="kbT">The gauge is at the toe.</p>
      <div class="choice" id="kbC"><button data-v="legal">Bat is legal</button><button data-v="illegal">Not allowed: change it</button></div>`,
    [{ id: 'ok', label: 'Done', primary: true }], {
      wide: true, onOpen: w => {
        const cv = $('#kbCv', w); drawBat(cv, bt, 0);
        const stop = bt.gauge ? 100 : 52;
        $('#kbR', w).oninput = e => { pos = Math.min(stop, +e.target.value); e.target.value = pos; drawBat(cv, bt, pos); $('#kbT', w).textContent = pos >= 100 ? 'Through to the shoulder.' : pos === stop && !bt.gauge ? 'The gauge has jammed on the blade.' : 'Keep sliding…'; };
        $$('#kbC button', w).forEach(b => b.onclick = () => { verdict = b.dataset.v; $$('#kbC button', w).forEach(x => x.classList.toggle('on', x === b)); });
      }
    });
    if (!verdict) return;
    const ok = (verdict === 'legal') === bt.gauge;
    G.manage.push({ kind: 'batcheck', title: 'Bat check: ' + name, ok, why: bt.gauge ? 'The bat passed through the gauge.' + (ok ? '' : ' Stopping a legal bat cost time.') : 'The bat would not pass through the gauge (' + (bt.width > 10.8 ? 'too wide' : bt.depth > 6.7 ? 'too deep' : 'edges too thick') + ').' + (ok ? ' You had it changed.' : ' It should have been changed.'), law: 'Law 5; Appendix B', weight: 1, clock: G.book.clock });
    if (verdict === 'illegal') { msg(esc(name) + ' sends for another bat. The replacement passes the gauge.', 'info'); bt.gauge = true; bt.width = 10.6; bt.depth = 6.4; bt.edge = 3.8; bt.checked = true; }
    else { msg('You hand the bat back to ' + esc(name) + '.', 'info'); bt.checked = true; }
  }

  async function lightCheck() {
    const G = App.G, I = G.book.cur();
    const base = G.M.prematch.light.lux, over = I.overs + (G.book.inns.length - 1) * 20;
    const lux = Math.round(base * (G.M.venue.lights ? 1 : Math.max(0.35, 1 - over * 0.012)) * (1 - G.M.weather.cloud / 400));
    const bench = G.M.venue.lights ? 1400 : 900;
    await modal('Light meter', `<canvas id="klCv" width="300" height="170"></canvas><p class="muted">Benchmark for this ground: ${bench} lux. Below it, the umpires consider whether conditions are dangerous or unreasonable (Law 2.7).</p>`, [{ id: 'ok', label: 'Done', primary: true }], { onOpen: w => animateDial($('#klCv', w), lux, 'lux', '') });
    msg('Light meter: ' + lux + ' lux.', lux < bench ? 'ask' : 'info');
    G.manage.push({ kind: 'light', title: 'Light reading', ok: true, why: 'Taking readings keeps a record for any later decision on the light.', law: 'Law 2.7', weight: 0, clock: G.book.clock });
  }

  // ---------- control room (only what an umpire may legitimately see) ----------
  function controlRoom() {
    const G = App.G, b = G.book, I = b.cur();
    const bsq = G.M.squads[I.batSide], fsq = G.M.squads[I.bowlSide];
    const bowl = Object.entries(I.bowl).map(([id, s]) => `<tr><td>${esc(D11.player(fsq, id).name)}</td><td>${s.overs}</td><td>${Math.max(0, G.M.rules.maxOversPerBowler - s.overs)}</td></tr>`).join('');
    modal('Umpire’s control room', `
      <div class="grid2">
        <div><h4>Match</h4><p>${esc(b.scoreLine())}</p><p>Reviews left: ${esc(bsq.team.short)} ${I.reviews[I.batSide]}, ${esc(fsq.team.short)} ${I.reviews[I.bowlSide]}</p>
          <p>Warnings this innings: stop clock ${I.warnings.stopClock}, protected area ${I.warnings.protected}, batter time-wasting ${I.warnings.batterSlow}, saliva ${I.warnings.saliva}</p>
          <p>Penalty runs: ${I.extras.pen}</p><p>Ball in use: ${esc(G.ballCondition.id)} (${I.ballAge} overs)</p>
          <p>Time: ${Math.floor(b.clock / 60)} min of ${G.M.rules.inningsMinutes} allowed for the innings</p></div>
        <div><h4>Bowlers’ overs</h4><table class="tbl"><tr><th>Bowler</th><th>Bowled</th><th>Left</th></tr>${bowl}</table></div>
      </div>
      <h4>Laws lookup</h4><input id="crQ" placeholder="Search: e.g. leg bye, protected area, 19.5"><div id="crRes" class="lawres"></div>`, [{ id: 'ok', label: 'Close', primary: true }], {
      wide: true,
      onOpen: w => { const run = () => { $('#crRes', w).innerHTML = D11.searchLaws($('#crQ', w).value).slice(0, 6).map(n => `<p><b>Law ${esc(n.law)}</b> ${esc(n.t)}</p>`).join(''); }; $('#crQ', w).oninput = run; run(); }
    });
  }

  function menu() {
    modal('Menu', '<p>Your match is saved after every ball.</p>', [{ id: 'room', label: 'Control room' }, { id: 'card', label: 'Scorecard' }, { id: 'quit', label: 'Save and quit' }, { id: 'back', label: 'Back to the middle', primary: true }]).then(v => {
      if (v === 'quit') { store.set('save', App.G.save()); home(); }
      if (v === 'room') controlRoom();
      if (v === 'card') modal('Scorecard', scorecardHTML(App.G, App.G.book.inns.length - 1), null, { wide: true });
    });
  }

  function commentary(e) {
    const url = App.settings.commentaryUrl;
    if (!url) return;
    const G = App.G;
    const prompt = `One short line of cricket commentary (no more than 25 words). ${G.book.scoreLine()}. This ball: ${e.signals.join(', ') || 'no signal'}; ${e.o.total} runs${e.o.wicket ? '; wicket: ' + e.o.wicket.type : ''}.`;
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt }) })
      .then(r => r.ok ? r.json() : null).then(j => { const t = j && (j.text || j.reply || j.output); if (t) msg(esc(String(t).slice(0, 200)), 'com'); })
      .catch(() => { /* commentary is optional */ });
  }

  // =============================================================================================
  // Between innings, signing, report
  // =============================================================================================
  function inningsOver() {
    const G = App.G;
    App.state = 'idle';
    stopLoop();
    store.set('save', G.save());
    if (G.book.result) return signBook();
    const I = G.book.inns[0];
    main(`<section class="panel">
      <h2>Innings break</h2>
      <p>${esc(teamName(I.batSide))} ${I.total}/${I.wkts} (${I.overs}.${I.legalInOver} overs). ${esc(teamName(I.bowlSide))} need ${I.total + 1} to win.</p>
      ${scorecardHTML(G, 0)}
      <p class="muted">Interval: ${G.M.rules.inningsInterval.minutes} minutes. You agree the score with the scorers before the second innings.</p>
      <div class="row"><button class="btn primary" id="b2">Start the second innings</button></div></section>`);
    $('#b2').onclick = () => { G.book.clock += G.M.rules.inningsInterval.minutes * 60; G.book.startInnings(); live(); };
  }

  function scorecardHTML(G, k) {
    const b = G.book, I = b.inns[k]; if (!I) return '';
    const bsq = G.M.squads[I.batSide], fsq = G.M.squads[I.bowlSide];
    const bat = I.order.filter(id => I.bat[id].in || I.bat[id].out).map(id => { const s = I.bat[id]; return `<tr><td>${esc(D11.player(bsq, id).name)}</td><td class="muted">${esc(D11.howOut(s.out, b))}</td><td>${s.r}</td><td>${s.b}</td><td>${s.f4}</td><td>${s.f6}</td></tr>`; }).join('');
    const bowl = Object.entries(I.bowl).filter(([, s]) => s.balls || s.overs).map(([id, s]) => `<tr><td>${esc(D11.player(fsq, id).name)}</td><td>${Math.floor(s.balls / 6)}.${s.balls % 6}</td><td>${s.maidens}</td><td>${s.r}</td><td>${s.w}</td><td>${s.wd}</td><td>${s.nb}</td></tr>`).join('');
    const ex = I.extras;
    return `<div class="card-sc"><h4>${esc(bsq.team.name)} innings</h4>
      <table class="tbl"><tr><th>Batter</th><th></th><th>R</th><th>B</th><th>4s</th><th>6s</th></tr>${bat}</table>
      <p>Extras ${ex.b + ex.lb + ex.wd + ex.nb + ex.pen} (b ${ex.b}, lb ${ex.lb}, w ${ex.wd}, nb ${ex.nb}, pen ${ex.pen}) • <b>Total ${I.total}/${I.wkts}</b> (${I.overs}.${I.legalInOver} ov)</p>
      <p class="muted">Fall of wickets: ${I.fow.map(f => f.score + '-' + f.wkt + ' (' + esc(b.name(f.batter)) + ', ' + f.over + ')').join(', ') || 'none'}</p>
      <table class="tbl"><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Wd</th><th>Nb</th></tr>${bowl}</table>
      <p class="muted">Partnerships: ${I.partnerships.map(p => p.runs + ' (' + p.balls + 'b)').join(', ')}</p></div>`;
  }

  /** The scorers bring their book. Sometimes it contains an error: find it before you sign. */
  function signBook() {
    const G = App.G, b = G.book;
    const r = HE.rng(D11.hash(G.M.seed, 'scorers'));
    const err = r() < 0.5 ? (() => { const k = r() < 0.5 ? 0 : 1, I = b.inns[k]; return { k, field: 'lb', truth: I.extras.lb, shown: I.extras.lb + 1, total: I.total + 1 }; })() : null;
    const line = k => { const I = b.inns[k]; const e = err && err.k === k; return `<tr><td>${esc(teamName(I.batSide))}</td><td>${e ? err.total : I.total}/${I.wkts}</td><td>${I.overs}.${I.legalInOver}</td><td>b ${I.extras.b}, lb ${e ? err.shown : I.extras.lb}, w ${I.extras.wd}, nb ${I.extras.nb}, pen ${I.extras.pen}</td></tr>`; };
    main(`<section class="panel">
      <h2>Agree the scores and sign</h2>
      <p>${esc(G.M.officials.scorers)} bring their book. Check it against your own record (the scorecards below come from your signals) before you and ${esc(G.M.officials.partner)} sign.</p>
      <table class="tbl"><tr><th>Innings</th><th>Score</th><th>Overs</th><th>Extras</th></tr>${line(0)}${line(1)}</table>
      <details><summary>Your record: full scorecards</summary>${scorecardHTML(G, 0)}${scorecardHTML(G, 1)}</details>
      <p><b>Result in the book:</b> ${esc(b.result.text)}</p>
      <div class="row"><button class="btn" id="bQuery">Query an entry</button><button class="btn primary" id="bSign">Sign the scorebook</button></div></section>`);
    const finish = (queried) => {
      const ok = !!err === queried;
      G.manage.push({ kind: 'scorebook', title: 'Scorebook agreed and signed', ok, why: err ? `The scorers’ book showed ${err.shown} leg byes in innings ${err.k + 1}; your record has ${err.truth}. ${queried ? 'You queried it and it was corrected before you signed.' : 'You signed an incorrect book.'}` : (queried ? 'The book was correct; the query cost time but no harm done.' : 'The book matched your record.'), law: 'Law 2.15 (correctness of scores); Law 3.2', weight: 1.5, clock: b.clock });
      b.signed = true;
      const sum = D11.summarise(G);
      const c = career(); c.push({ date: new Date().toISOString().slice(0, 10), match: G.M.home.short + ' v ' + G.M.away.short, result: b.result.text, law: sum.law, mgmt: sum.mgmt, overall: sum.overall, difficulty: G.M.difficulty, seed: G.M.seed }); store.set('career', c);
      store.del('save');
      report();
    };
    $('#bSign').onclick = () => finish(false);
    $('#bQuery').onclick = () => modal('Query an entry', `<p>Which entry do you query?</p><div class="opts"><label><input type="radio" name="q" value="extras"> Extras (byes / leg byes)</label><label><input type="radio" name="q" value="total"> A batter’s runs</label></div>`, [{ id: 'go', label: 'Query', primary: true }, { id: 'no', label: 'Cancel' }]).then(v => { if (v === 'go') finish(true); });
  }

  function report() {
    const G = App.G, b = G.book, sum = D11.summarise(G);
    const items = [];
    for (const e of G.assess) for (const g of e.graded) if (g.owner !== 'partner' && g.category !== 'correct') items.push({ g, e });
    const cat = { incorrect: 'Objectively incorrect', reasonable: 'Reasonable on the evidence, but wrong', missed: 'Missed', overturned: 'Overturned by technology' };
    const groups = Object.keys(cat).map(k => ({ k, list: items.filter(x => x.g.category === k) }));
    const partnerErrs = []; for (const e of G.assess) for (const g of e.graded) if (g.owner === 'partner' && !g.ok) partnerErrs.push({ g, e });
    main(`<section class="panel report">
      <h2>Post-match report</h2>
      <p class="big">${esc(b.result.text)}</p>
      <div class="scores"><div><b>${sum.law}</b><span>Law accuracy</span></div><div><b>${sum.mgmt}</b><span>Match management</span></div><div><b>${sum.overall}</b><span>Overall</span></div></div>
      <details><summary>How the score is worked out</summary><p>Law accuracy: each decision in your jurisdiction is weighted (appeals ${sum.weights.decision}, no balls ${sum.weights.nbB}, wides ${sum.weights.wide}, dead ball ${sum.weights.deadBall}, short runs ${sum.weights.shortRun}, boundaries and byes ${sum.weights.boundary}). Correct = full weight; reasonable-but-wrong (close evidence) = half; overturned by review = a quarter; incorrect or missed = nothing. You scored ${sum.lawPts} of ${sum.lawMax}.</p>
      <p>Match management: inspections, the toss, incidents, ball changes, referrals and the scorebook (${sum.mgmtPts} of ${sum.mgmtMax}). Overall = 70% Law accuracy + 30% management.</p>
      <p>Decisions judged: ${sum.decisions} • correct ${sum.by.correct} • reasonable ${sum.by.reasonable || 0} • incorrect ${sum.by.incorrect || 0} • missed ${sum.by.missed || 0} • overturned ${sum.by.overturned || 0}</p></details>
      ${groups.map(gr => gr.list.length ? `<h3>${cat[gr.k]} (${gr.list.length})</h3><ul class="grade">${gr.list.map(x => `<li class="bad"><b>Over ${x.g.over + 1}, ball ${x.g.ballInOver}:</b> you called ${esc(fmtCall(x.g.key, x.g.made))}; correct was ${esc(fmtCall(x.g.key, x.g.correct))}. ${esc(x.g.why)} <span class="law">Law ${esc(x.g.law)}</span> <button class="btn small" data-replay="${esc(x.e.ball.id)}">Replay</button></li>`).join('')}</ul>` : '').join('')}
      ${partnerErrs.length ? `<h3>Your colleague’s errors (not counted against you)</h3><ul class="grade">${partnerErrs.map(x => `<li><b>Over ${x.g.over + 1}:</b> ${esc(fmtCall(x.g.key, x.g.made))}, should have been ${esc(fmtCall(x.g.key, x.g.correct))}. ${esc(x.g.why)}</li>`).join('')}</ul>` : ''}
      <h3>Match management</h3><ul class="grade">${G.manage.filter(m => m.weight).map(m => `<li class="${m.ok ? 'ok' : 'bad'}"><b>${esc(m.title)}</b>: ${esc(m.why)} <span class="law">${esc(m.law)}</span></li>`).join('')}</ul>
      <h3>Match timeline</h3><ol class="timeline">${b.timeline.map(t => `<li class="${t.error ? 'bad' : ''}"><span class="muted">${Math.floor(t.clock / 60)}′</span> ${esc(t.text)}</li>`).join('')}</ol>
      <div class="row"><button class="btn" id="bCards">Scorecards</button><button class="btn primary" id="bHome">Home</button></div></section>`);
    $('#bHome').onclick = home;
    $('#bCards').onclick = () => modal('Scorecards', scorecardHTML(G, 0) + scorecardHTML(G, 1), null, { wide: true });
    $$('[data-replay]').forEach(x => x.onclick = () => replayBall(G.assess.find(e => e.ball.id === x.dataset.replay)));
  }

  function replayBall(e) {
    if (!e) return;
    let W, t, raf;
    modal('Replay', `<canvas id="rpCv" class="tv big"></canvas><div class="tvctl"><button class="btn small" data-cam="eyes">Your view</button><button class="btn small" data-cam="tv:behindBowler">Behind the bowler</button><button class="btn small" data-cam="tv:sideOn">Side-on</button><button class="btn small" data-cam="tv:high">Overhead</button><label><input type="checkbox" id="rpTrail"> Show ball path</label></div><p class="muted">${esc(e.graded.map(g => g.why).join(' '))}</p>`, [{ id: 'ok', label: 'Close', primary: true }], {
      wide: true,
      onOpen: w => {
        W = D11.makeWorld($('#rpCv', w)); W.setBall(e.ball, App.G.M, e.role, colours()); W.camMode = 'eyes'; W.applyCamera(true);
        t = -1; const t0 = performance.now();
        const step = () => { if (!document.body.contains(W.cv)) { cancelAnimationFrame(raf); return; } W.time = -1 + ((performance.now() - t0) / 1000) % (e.ball.tEnd + 2); W.dirty = true; W.step(0.016); W.render(); raf = requestAnimationFrame(step); };
        raf = requestAnimationFrame(step);
        $$('[data-cam]', w).forEach(x => x.onclick = () => { W.camMode = x.dataset.cam; W.applyCamera(true); });
        $('#rpTrail', w).onchange = ev => { W.trail = ev.target.checked; };
      }
    });
  }

  function resume() {
    const s = store.get('save', null);
    if (!s) return home();
    try {
      App.G = D11.resume(s);
      App.G.mode = App.G.setup.mode;
      toast('Match resumed. (Earlier decisions are in the scorebook; the report covers decisions from now on.)');
      if (App.G.book.result) return signBook();
      if (App.G.book.cur().done) return inningsOver();
      live();
    } catch (err) { console.error(err); toast('The saved match could not be loaded.', 'bad'); store.del('save'); home(); }
  }

  // =============================================================================================
  // Academy
  // =============================================================================================
  const DRILLS = [
    { id: 'noball', title: 'No balls: the front foot', role: 'BEU', force: 'frontFoot', n: 6, ask: 'Fair delivery or no ball?', opts: [['fair', 'Fair'], ['nb', 'No ball']], truth: b => b.nbTruth.some(n => n.kind === 'frontFoot') ? 'nb' : 'fair', explain: b => 'Front foot: ' + (b.feet.frontBehindCm >= 0 ? b.feet.frontBehindCm.toFixed(1) + ' cm of the foot behind the line: fair.' : (-b.feet.frontBehindCm).toFixed(1) + ' cm over with no part behind: no ball.') + ' Law 21.5.', cam: 'tv:frontFoot' },
    { id: 'wide', title: 'Wides', role: 'BEU', force: null, mix: ['wide', 'wide', null], n: 6, ask: 'Wide or not?', opts: [['no', 'Not wide'], ['wide', 'Wide']], truth: b => b.wideTruth ? 'wide' : 'no', explain: b => b.wideTruth ? 'Wide: ' + b.wideTruth.reason + ' (Law 22).' : 'Within reach' + (b.contact !== 'none' && Math.abs(b.offX) > 0.85 ? ', and it touched the batter' : '') + ': not a wide.' },
    { id: 'lbw', title: 'LBW judgement', role: 'BEU', force: 'lbw', n: 6, ask: 'LBW: out or not out?', opts: [['notout', 'Not out'], ['out', 'Out']], truth: b => b.res.lbw && b.res.lbw.truthOut && !b.illegal ? 'out' : 'notout', explain: b => b.res.lbw ? (D11.appealTruth(Object.assign({}, b, { appeal: { type: 'lbw' } })) || {}).evidence + ' Law 36.' : 'The ball missed the pad.', hawk: true },
    { id: 'runout', title: 'Run outs', role: 'SEU', force: 'runout', n: 5, ask: 'Run out?', opts: [['notout', 'Not out'], ['out', 'Out']], truth: b => b.res.runout && b.res.runout.out ? 'out' : 'notout', explain: b => b.res.runout ? (D11.appealTruth(Object.assign({}, b, { appeal: { type: 'runout' } })) || {}).evidence + ' Law 38.' : 'No run out was attempted on this ball: not out.', frames: true },
    { id: 'catch', title: 'Boundary catches', role: 'BEU', force: 'boundaryCatch', n: 5, ask: 'Fair catch or boundary?', opts: [['six', 'Six'], ['out', 'Out, caught']], truth: b => b.res.catch && b.res.catch.fair ? 'out' : 'six', explain: b => b.res.catch ? b.res.catch.text + (b.res.catch.fair ? ' Fair catch (Law 33, 19.5).' : ' Not a fair catch: six (Law 19.5).') : 'No catch was taken.' },
    { id: 'field', title: 'Fielding restrictions', role: 'SEU', force: null, mix: ['fieldIllegal', null], n: 6, ask: 'Is the field legal at the instant of delivery?', opts: [['legal', 'Legal'], ['nb', 'No ball']], truth: b => b.fieldCheck.legal ? 'legal' : 'nb', explain: b => b.fieldCheck.legal ? 'Legal: ' + b.fieldCheck.outside + ' outside (max ' + b.fieldCheck.maxOut + '), ' + b.fieldCheck.behindOn + ' behind square on the leg side.' : b.fieldCheck.violations.map(v => v.text).join('; ') + ' Law 28.4 / PC 28.', mapOnly: true }
  ];

  function academy() {
    stopLoop();
    main(`<section class="panel"><h2>Umpire Academy</h2>
      <p>Watch the delivery from the umpire’s position and decide. Every answer is explained with its Law.</p>
      <div class="cards">${DRILLS.map(d => `<button class="card" data-d="${d.id}"><h3>${esc(d.title)}</h3><p>${d.n} clips • ${d.role === 'BEU' ? 'bowler’s end' : 'square leg'}</p></button>`).join('')}
      <button class="card" data-d="exam"><h3>Laws examination</h3><p>10 questions from the Laws and playing conditions.</p></button>
      <button class="card" data-d="signals"><h3>Signals and administration</h3><p>Order of combination signals, scorers, the over.</p></button></div>
      <div class="row"><button class="btn" id="bHome">Home</button></div></section>`);
    $('#bHome').onclick = home;
    $$('[data-d]').forEach(b => b.onclick = () => b.dataset.d === 'exam' ? exam(D11.LAWS_EXAM) : b.dataset.d === 'signals' ? exam(D11.LAWS_EXAM.filter(q => /Signals|Technique|17.5/.test(q.law)).concat(D11.LAWS_EXAM.slice(0, 2))) : drill(DRILLS.find(d => d.id === b.dataset.d)));
  }

  function drillBall(d, i, seed) {
    const G = new D11.Game({ seed: seed + i * 7919, home: D11.TEAMS[i % 6].id, away: D11.TEAMS[(i + 1) % 6].id, difficulty: 'professional', overs: 20 });
    G.toss(); G.start();
    const I = G.book.cur();
    const fsq = G.M.squads[I.bowlSide];
    // runs and catches need a fresh innings; stumpings need a spinner
    if (d.id === 'field') { I.overs = i % 2 ? 2 : 10; G.book.newOver(); }
    I.bowlEnd = d.role === 'BEU' ? 'A' : 'B';
    const force = d.mix ? d.mix[i % d.mix.length] : d.force;
    const P = G.nextBall(force || undefined);
    return { G, P, fsq };
  }

  async function drill(d) {
    const seed = (Math.random() * 1e9) >>> 0;
    let score = 0;
    for (let i = 0; i < d.n; i++) {
      const { G, P } = drillBall(d, i, seed);
      const b = P.ball;
      let W, raf, ans = null;
      const t0 = performance.now();
      ans = await modal(`${d.title} • clip ${i + 1} of ${d.n}`, `${d.mapOnly ? '<canvas id="drMap" class="drmap"></canvas>' : '<canvas id="drCv" class="tv big"></canvas>'}<p><b>${esc(d.ask)}</b></p>`, d.opts.map(o => ({ id: o[0], label: o[1] })), {
        wide: true,
        onOpen: w => {
          if (d.mapOnly) { $('#drMap', w).style.height = '360px'; D11.drawFieldMap($('#drMap', w), b, G.M, { labels: true, assist: false }); return; }
          W = D11.makeWorld($('#drCv', w)); W.setBall(b, G.M, P.role, { bat: '#1d2b5c', field: '#7a1f2b' }); W.camMode = 'eyes'; W.applyCamera(true);
          const step = () => { if (!document.body.contains(W.cv)) return; W.time = Math.min(b.tEnd, -1.2 + (performance.now() - t0) / 1000); W.dirty = true; W.render(); raf = requestAnimationFrame(step); };
          raf = requestAnimationFrame(step);
        }
      });
      cancelAnimationFrame(raf);
      const truth = d.truth(b);
      const ok = ans === truth;
      if (ok) score++;
      await modal(ok ? 'Correct' : 'Not quite', `${d.mapOnly ? '' : '<canvas id="drCv2" class="tv big"></canvas>'}<p>${esc(d.explain(b))}</p>`, [{ id: 'ok', label: i + 1 < d.n ? 'Next clip' : 'Finish', primary: true }], {
        wide: true,
        onOpen: w => {
          if (d.mapOnly) return;
          if (d.hawk && b.D && b.D.struck) { const v = new HE.View3D($('#drCv2', w)); v.setDelivery(b.D); v.cam = JSON.parse(JSON.stringify(HE.VIEWS.hawk)); v.goal = null; v.people = 'ghost'; v.cloudOn = true; v.time = 3; v.render(); return; }
          const W2 = D11.makeWorld($('#drCv2', w)); W2.setBall(b, G.M, P.role, { bat: '#1d2b5c', field: '#7a1f2b' }); W2.trail = true;
          W2.camMode = d.cam || (d.frames ? 'tv:sideOn' : 'tv:behindBowler'); W2.applyCamera(true);
          W2.time = d.id === 'noball' ? -0.02 : d.frames ? b.res.runout ? b.res.runout.tBreak : b.tEnd : b.tEnd; W2.render();
        }
      });
    }
    await modal('Drill complete', `<p class="big">${score} / ${d.n}</p>`);
    academy();
  }

  async function exam(bank) {
    const qs = bank.slice().sort(() => Math.random() - 0.5).slice(0, 10);
    let score = 0;
    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      const a = await modal(`Question ${i + 1} of ${qs.length}`, `<p>${esc(q.q)}</p>`, q.o.map((o, k) => ({ id: String(k), label: o })));
      const ok = +a === q.a; if (ok) score++;
      await modal(ok ? 'Correct' : 'Not quite', `<p><b>${esc(q.o[q.a])}</b></p><p>${esc(q.why)}</p><p class="law">${esc(q.law)}</p>`);
    }
    await modal('Exam complete', `<p class="big">${score} / ${qs.length}</p>`);
    academy();
  }

  // =============================================================================================
  // Iconic incidents
  // =============================================================================================
  function iconic() {
    stopLoop();
    main(`<section class="panel"><h2>Iconic Incidents</h2>
      <p>Each one is judged under the rules in force at the time, then replayed under today’s Laws. Two scores: Law accuracy and match management.</p>
      <div class="cards">${D11.ICONIC.map(s => `<button class="card" data-s="${s.id}"><h3>${esc(s.title)}</h3><p>${esc(s.when)}</p><p class="muted">${esc(s.match)}</p></button>`).join('')}</div>
      <div class="row"><button class="btn" id="bHome">Home</button></div></section>`);
    $('#bHome').onclick = home;
    $$('[data-s]').forEach(b => b.onclick = () => runIconic(D11.ICONIC.find(s => s.id === b.dataset.s)));
  }

  async function runIconic(s) {
    const rs = D11.HISTORIC_RULESETS[s.ruleset];
    await modal(s.title, `<p class="muted">${esc(s.when)} • ${esc(s.match)}</p><p>${esc(s.setup)}</p>${s.who ? `<p class="muted small"><b>Who was involved:</b> ${esc(s.who)}</p>` : ''}<p class="law">Rules applied: ${esc(rs ? rs.name : s.ruleset)}</p>`, [{ id: 'go', label: 'Take charge', primary: true }]);
    const sc = { law: [0, 0], mgmt: [0, 0] };
    for (const st of s.steps) {
      const a = await modal(s.title, `<p>${esc(st.q)}</p>`, st.options.map((o, k) => ({ id: String(k), label: o })));
      const ok = +a === st.answer; sc[st.type][1]++; if (ok) sc[st.type][0]++;
      await modal(ok ? 'Correct' : 'Not quite', `<p><b>${esc(st.options[st.answer])}</b></p><p>${esc(st.why)}</p>`);
    }
    for (const v of s.variations) {
      const a = await modal('Variation: today’s Laws', `<p>${esc(v.q)}</p>`, v.options.map((o, k) => ({ id: String(k), label: o })));
      const ok = +a === v.answer; sc.law[1]++; if (ok) sc.law[0]++;
      await modal(ok ? 'Correct' : 'Not quite', `<p><b>${esc(v.options[v.answer])}</b></p><p>${esc(v.why)}</p>`);
    }
    const pct = x => x[1] ? Math.round(100 * x[0] / x[1]) : 100;
    await modal('Incident complete', `<div class="scores"><div><b>${pct(sc.law)}</b><span>Law accuracy</span></div><div><b>${pct(sc.mgmt)}</b><span>Match management</span></div></div>`);
    iconic();
  }

  // =============================================================================================
  // Laws, career, settings
  // =============================================================================================
  function lawsPage() {
    stopLoop();
    main(`<section class="panel"><h2>Laws lookup</h2><input id="lq" placeholder="Search: e.g. wide, leg bye, 28.4, timed out" autofocus><div id="lres" class="lawres"></div>
      <h3>Playing conditions in use</h3><p>${esc(D11.defaultRules().name)}, ${esc(D11.defaultRules().edition)}. Powerplay overs 1–6: 2 outside the circle; then 5. Free hit after any no ball. One bouncer per over. Two unsuccessful reviews per innings. Incoming batter: 2 minutes. Stop clock: 60 s.</p>
      <p class="muted">Rules marked for checking in the code (drinks timing, saliva ball-change discretion, unfair-play replacement selection, Super Over details) should be confirmed against the current ICC documents.</p>
      <div class="row"><button class="btn" id="bHome">Home</button></div></section>`);
    const run = () => { $('#lres').innerHTML = D11.searchLaws($('#lq').value).map(n => `<p><b>Law ${esc(n.law)}</b>${D11.LAW[n.law] ? ' (' + esc(D11.LAW[n.law]) + ')' : ''}: ${esc(n.t)}</p>`).join('') || '<p class="muted">Nothing found.</p>'; };
    $('#lq').oninput = run; run();
    $('#bHome').onclick = home;
  }

  function careerPage() {
    stopLoop();
    const c = career(), rep = reputation();
    main(`<section class="panel"><h2>Career</h2><p class="big">${esc(rep.tier)}</p>
      <p class="muted">Domestic panel: 3 matches averaging 70+. International panel: 6 matches averaging 82+ (last 8 matches).</p>
      <table class="tbl"><tr><th>Date</th><th>Match</th><th>Result</th><th>Law</th><th>Mgmt</th><th>Overall</th><th>Level</th></tr>${c.slice().reverse().map(m => `<tr><td>${esc(m.date)}</td><td>${esc(m.match)}</td><td>${esc(m.result)}</td><td>${m.law}</td><td>${m.mgmt}</td><td>${m.overall}</td><td>${esc(m.difficulty)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No matches yet.</td></tr>'}</table>
      <div class="row"><button class="btn" id="bHome">Home</button></div></section>`);
    $('#bHome').onclick = home;
  }

  function settingsPage() {
    stopLoop();
    const s = App.settings;
    main(`<section class="panel"><h2>Settings</h2>
      <div class="grid2">
        <label>Default difficulty<select id="stDiff"><option value="beginner">Beginner</option><option value="professional">Professional</option><option value="elite">Elite</option></select></label>
        <label>Default mode<select id="stMode"><option value="default">Default</option><option value="skip">Skip</option></select></label>
        <label><input type="checkbox" id="stAudio"> Sound (bat, pad, stumps, crowd)</label>
        <label><input type="checkbox" id="stTrail"> Visual aid: show the ball’s path</label>
        <label><input type="checkbox" id="stReal"> Real ball speed (off: the ball in flight plays at 0.65× so it can be read, like Wobble Cricket)</label>
        <label><input type="checkbox" id="stLabels"> Field map labels</label>
        <label><input type="checkbox" id="stReduced"> Reduced motion</label>
      </div>
      <h3>AI commentary (optional)</h3>
      <p class="muted">Off unless you deploy your own proxy (see <code>worker/</code> in the repository). Paste the proxy’s URL here, never an API key. Decisions, scoring and the Laws never depend on it.</p>
      <label>Commentary proxy URL<input id="stUrl" placeholder="https://your-worker.your-name.workers.dev"></label>
      <div class="row"><button class="btn" id="bHome">Back</button><button class="btn primary" id="bSave">Save</button></div></section>`);
    $('#stDiff').value = s.difficulty; $('#stMode').value = s.mode; $('#stAudio').checked = s.audio; $('#stTrail').checked = s.trail; $('#stReal').checked = !!s.realPace; $('#stLabels').checked = s.labels; $('#stReduced').checked = s.reducedMotion; $('#stUrl').value = s.commentaryUrl || '';
    $('#bHome').onclick = home;
    $('#bSave').onclick = () => {
      const url = $('#stUrl').value.trim();
      if (url && /key=|AIza|AQ\.|sk-/.test(url)) { toast('That looks like it contains an API key. Use your proxy URL only.', 'bad'); return; }
      Object.assign(s, { difficulty: $('#stDiff').value, mode: $('#stMode').value, audio: $('#stAudio').checked, trail: $('#stTrail').checked, realPace: $('#stReal').checked, labels: $('#stLabels').checked, reducedMotion: $('#stReduced').checked, commentaryUrl: url });
      HE.audioOn = s.audio; store.set('settings', s); toast('Saved.'); home();
    };
  }

  // =============================================================================================
  // Hidden developer QA
  // =============================================================================================
  function devPage() {
    stopLoop();
    const kinds = ['lbw', 'caughtBehind', 'runout', 'frontFoot', 'wide', 'beamer', 'bouncer2', 'boundaryCatch', 'bumpCatch', 'legbyeNoShot', 'shortRun', 'tamper', 'saliva', 'lostBall', 'fieldIllegal', 'stumping', 'protected', 'dissent', 'batterSlow', 'helmet', 'keeperEncroach', 'hitWicket', 'obstruct', 'nonStriker', 'ballDamaged', 'injury', 'rain'];
    main(`<section class="panel"><h2>Developer QA</h2>
      <div class="row"><button class="btn primary" id="dRun">Run self-test (3 seeded matches, perfect umpire)</button><button class="btn" id="dRand">Run 3 matches with a random-error umpire</button></div>
      <pre id="dOut" class="pre">Ready.</pre>
      <h3>Force an incident on the next ball of the live match</h3><select id="dForce">${kinds.map(k => `<option>${k}</option>`).join('')}</select> <button class="btn small" id="dSet">Force next ball</button>
      <h3>Live match</h3><button class="btn small" id="dVerify">Compare scorebook with engine</button> <button class="btn small" id="dTruth">Show truth of the pending ball</button>
      <div class="row"><button class="btn" id="bHome">Home</button>${App.G && App.G.book ? '<button class="btn" id="dBack">Back to the match</button>' : ''}</div></section>`);
    const out = t => { $('#dOut').textContent += '\n' + t; };
    const runMatches = noisy => {
      $('#dOut').textContent = '';
      for (const seed of [11, 22, 33]) {
        const t0 = performance.now();
        const G = new D11.Game({ seed, home: 'KES', away: 'TID', overs: 20 }); G.toss(); G.start();
        const r = HE.rng(seed);
        let n = 0;
        while (!G.book.result && n < 600) {
          const I = G.book.cur();
          if (I.done) { G.book.startInnings(); continue; }
          if (G.role() === 'BEU' && I.legalInOver >= 6) { G.book.callOver('user'); continue; }
          const P = G.nextBall(); n++;
          const c = D11.perfectCalls(P);
          if (noisy && r() < 0.1) { c.wide = !c.wide; if (P.ball.appeal) c.decision = c.decision === 'out' ? 'notout' : 'out'; }
          const e = G.decide(c); G.maybePlayerReview(e);
        }
        const v = [0, 1].map(k => G.book.verify(k));
        const re = D11.resume(G.save());
        const same = re.book.inns.map(I => I.total + '/' + I.wkts).join(' ') === G.book.inns.map(I => I.total + '/' + I.wkts).join(' ');
        out(`seed ${seed}: ${G.book.inns.map(I => I.total + '/' + I.wkts + ' (' + I.overs + '.' + I.legalInOver + ')').join(' v ')} • ${G.book.result.text} • books ${v.every(x => x.ok) ? 'OK' : 'MISMATCH ' + JSON.stringify(v.map(x => x.errs))} • resume ${same ? 'identical' : 'DIFFERENT'} • law ${D11.summarise(G).law} • ${Math.round(performance.now() - t0)} ms`);
      }
    };
    $('#dRun').onclick = () => runMatches(false);
    $('#dRand').onclick = () => runMatches(true);
    $('#dSet').onclick = () => { App.forceNext = $('#dForce').value; toast('Next ball forced: ' + App.forceNext); };
    $('#dVerify').onclick = () => { if (!App.G || !App.G.book) return out('No live match.'); App.G.book.inns.forEach((I, k) => out('Innings ' + (k + 1) + ': ' + JSON.stringify(App.G.book.verify(k)))); };
    $('#dTruth').onclick = () => { const P = App.P; if (!P) return out('No pending ball.'); out(JSON.stringify(P.cc.calls) + '\n' + P.cc.items.map(i => i.key + ' [' + i.juris + ']: ' + JSON.stringify(i.correct) + ' — ' + i.why).join('\n')); };
    $('#bHome').onclick = home;
    if ($('#dBack')) $('#dBack').onclick = live;
  }

  // keyboard: hidden QA (Ctrl+Shift+D) and quick controls during play
  document.addEventListener('keydown', e => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) { App.dev = true; devPage(); e.preventDefault(); return; }
    if (!$('.live') || $('.modal-wrap')) return;
    const map = { n: 'nb', w: 'wide', o: 'out', x: 'notout', 4: 'b4', 6: 'b6', b: 'bye', l: 'legbye', Enter: 'confirm', ' ': 'next' };
    const id = map[e.key];
    if (!id) return;
    const btn = $('#controls [data-c="' + id + '"]');
    if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
  });

  App.ui = { main, modal, toast, esc, icon, store, home, career, $, $$, stopLoop, setup };
  window.addEventListener('pointerdown', () => HE.unlockAudio && HE.unlockAudio(), { once: true });
  home();
})();
