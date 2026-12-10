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

  function home() {
    stopLoop();
    App.state = 'idle';
    const saved = store.get('save', null);
    const rep = reputation();
    main(`
      <section class="home">
        <div class="hero">
          <h1>Decision <span>11</span></h1>
          <p class="tag">Stand in the middle. You are the umpire for a full T20: the toss, every ball, every appeal, every signal to the scorers, and the scorebook you sign at the end.</p>
          <div class="hero-btns">
            <button class="btn primary big" id="bNew">New match</button>
            ${saved ? '<button class="btn big" id="bResume">Resume match</button>' : ''}
          </div>
          <p class="rep">${esc(rep.tier)}${rep.avg != null ? ' • reputation ' + rep.avg + ' over ' + rep.n + ' match' + (rep.n === 1 ? '' : 'es') : ' • no matches yet'}</p>
        </div>
        <div class="cards">
          <button class="card" data-go="academy"><h3>Umpire Academy</h3><p>Drills for no balls, wides, LBW, run outs, boundary catches and field restrictions, plus a Laws exam.</p></button>
          <button class="card" data-go="iconic"><h3>Iconic Incidents</h3><p>Famous moments judged under the rules of the day, then replayed under today’s Laws.</p></button>
          <button class="card" data-go="laws"><h3>Laws lookup</h3><p>Search the Laws and the T20I playing conditions in plain words.</p></button>
          <button class="card" data-go="career"><h3>Career</h3><p>Your matches, scores and panel.</p></button>
          <button class="card" data-go="settings"><h3>Settings</h3><p>Difficulty, speed, audio, visual aids and commentary.</p></button>
          ${App.dev ? '<button class="card dev" data-go="dev"><h3>Developer QA</h3><p>Run the test suite, force incidents, compare the scorebook with the engine.</p></button>' : ''}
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
    const teams = D11.TEAMS.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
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
          <label>Overs per side<select id="sOvers"><option value="20">20 (full T20)</option><option value="5">5 (short match)</option><option value="2">2 (quick test)</option></select></label>
          <label>Match seed<input id="sSeed" type="number" placeholder="random"></label>
        </div>
        <p class="note">Difficulty changes how hard it is to see and manage the match. It never changes the Laws.</p>
        <div class="row"><button class="btn" id="bBack">Back</button><button class="btn primary" id="bGo">Go to the ground</button></div>
      </section>`);
    $('#sAway').value = D11.TEAMS[1].id;
    $('#sDiff').value = App.settings.difficulty;
    $('#sMode').value = App.settings.mode;
    $('#bBack').onclick = home;
    $('#bGo').onclick = () => {
      const home_ = $('#sHome').value, away = $('#sAway').value;
      if (home_ === away) { toast('Pick two different sides.', 'bad'); return; }
      const seed = +$('#sSeed').value || (Math.random() * 4294967295) >>> 0;
      const s = { seed, home: home_, away, venue: $('#sVenue').value || null, difficulty: $('#sDiff').value, mode: $('#sMode').value, overs: +$('#sOvers').value };
      App.G = new D11.Game(s);
      App.G.mode = s.mode;
      prematch();
    };
  }

  // =============================================================================================
  // Pre-match: inspections and administration
  // =============================================================================================
  function prematch() {
    const G = App.G, M = G.M, T = M.prematch;
    const sheet = side => { const ts = D11.teamSheet(G, side); return `<div class="sheet"><h4>${esc(ts.team.name)}</h4><ol>${ts.players.map(p => `<li>${esc(p.name)}${p.c ? ' <b>(c)</b>' : ''}${p.wk ? ' <b>(wk)</b>' : ''}</li>`).join('')}</ol>
      <div class="seg" data-k="sheet-${side}"><button data-v="ok">Correct</button><button data-v="fault">Return it</button></div></div>`; };
    main(`
      <section class="panel prematch">
        <h2>Before the match • ${esc(M.venue.name)}</h2>
        <p class="note">You and ${esc(M.officials.partner)} arrive early. Inspect everything and record what you find. Mistakes here are graded in your match-management score.</p>
        <div class="tabs" role="tablist">${['Pitch and creases', 'Boundary and ground', 'Match balls', 'Bats', 'Team sheets', 'Light and timings'].map((t, i) => `<button role="tab" data-tab="${i}" class="${i ? '' : 'on'}">${t}</button>`).join('')}</div>
        <div class="tabpane" data-pane="0">
          <p>Measure each end with the tape. Laws 7 and 8: popping crease 1.22 m in front of the stumps; return creases 1.32 m either side of the middle stump; stumps 71.12 cm tall.</p>
          ${['A', 'B'].map(e => `<div class="measure"><h4>End ${e}</h4><canvas class="creaseCv" data-end="${e}" width="300" height="150"></canvas>
            <button class="btn small" data-measure="${e}">Measure end ${e}</button><div class="readings" id="read${e}">Not measured yet.</div>
            <div class="seg" data-k="crease-${e}"><button data-v="ok">Correctly marked</button><button data-v="fault">Re-mark it</button></div></div>`).join('')}
          <p>Pitch moisture: end A ${T.pitch.moistureEndA}/1, end B ${T.pitch.moistureEndB}/1 (${esc(M.pitch.type)} pitch).</p>
        </div>
        <div class="tabpane hidden" data-pane="1">
          <p>Walk the boundary. Minimum 59.43 m, maximum 82.29 m from the centre of the pitch (ICC playing conditions).</p>
          <button class="btn small" id="bWalk">Walk the rope</button><div class="readings" id="ropeRead"></div>
          <div class="seg" data-k="boundary"><button data-v="ok">Boundary fine</button><button data-v="fault">Have it moved</button></div>
          <p>Ground walk: look for anything dangerous on the outfield.</p>
          <button class="btn small" id="bGround">Walk the outfield</button><div class="readings" id="groundRead"></div>
          <div class="seg" data-k="hazard"><button data-v="ok">Nothing to fix</button><button data-v="fault">Get it fixed</button></div>
        </div>
        <div class="tabpane hidden" data-pane="2">
          <p>Six new balls from the box. Law 4: 155.9–163 g, 22.4–22.9 cm circumference, seam intact. Weigh and measure each one.</p>
          <div class="balls">${T.balls.map(b => `<div class="ballcard"><canvas class="ballCv" data-ball="${b.id}" width="90" height="90"></canvas><b>${b.id}</b>
            <button class="btn small" data-weigh="${b.id}">Weigh and measure</button><div class="readings" id="w${b.id}"></div>
            <div class="seg" data-k="ball-${b.id}"><button data-v="accept">Accept</button><button data-v="reject">Reject</button></div></div>`).join('')}</div>
        </div>
        <div class="tabpane hidden" data-pane="3">
          <p>The openers bring their bats. Pass each through the bat gauge (Law 5, Appendix B): width ≤ 10.8 cm, depth ≤ 6.7 cm, edge ≤ 4.0 cm, length ≤ 96.52 cm.</p>
          <div class="bats">${T.bats.map((b, i) => `<div class="batcard"><b>${esc(b.owner)}</b> <span class="muted">(${esc(b.team)})</span><canvas class="batCv" data-bat="${i}" width="260" height="70"></canvas>
            <button class="btn small" data-gauge="${i}">Use the gauge</button><div class="readings" id="g${i}"></div>
            <div class="seg" data-k="bat-${i}"><button data-v="legal">Legal</button><button data-v="illegal">Not allowed</button></div></div>`).join('')}</div>
        </div>
        <div class="tabpane hidden" data-pane="4"><p>The captains hand in their sides before the toss (Law 1.2): eleven players, a captain and a wicket-keeper.</p><div class="sheets">${sheet('home')}${sheet('away')}</div></div>
        <div class="tabpane hidden" data-pane="5">
          <button class="btn small" id="bLux">Read the light meter</button><div class="readings" id="luxRead"></div>
          <div class="seg" data-k="light"><button data-v="fit">Fit for play</button><button data-v="unfit">Not fit</button></div>
          <label>Interval between innings (minutes)<select id="pmInterval"><option>10</option><option>15</option><option>20</option><option>30</option></select></label>
          <p class="muted">Over rate: the fielding side must be in position to bowl the first ball of the final over within ${M.rules.inningsMinutes} minutes, or only four fielders are allowed outside the circle in that over (PC 13.8). Stop clock between overs: 60 s.</p>
          <p class="muted">Weather: ${M.weather.temp}°C, ${M.weather.cloud}% cloud${M.weather.rainRisk ? ', showers possible' : ''}. ${M.venue.lights ? 'Floodlit.' : 'Day match.'}</p>
        </div>
        <div class="row"><button class="btn" id="bBack">Back</button><button class="btn primary" id="bDone">Finish inspections and go to the toss</button></div>
      </section>`);
    const form = { creases: {}, balls: {}, bats: [], sheets: {} };
    $$('.tabs [data-tab]').forEach(b => b.onclick = () => { $$('.tabs [data-tab]').forEach(x => x.classList.toggle('on', x === b)); $$('.tabpane').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== b.dataset.tab)); });
    $$('.seg').forEach(seg => $$('button', seg).forEach(b => b.onclick = () => { $$('button', seg).forEach(x => x.classList.toggle('on', x === b)); seg.dataset.val = b.dataset.v; }));
    $$('.creaseCv').forEach(cv => drawCrease(cv, T.crease[cv.dataset.end], false));
    $$('[data-measure]').forEach(b => b.onclick = () => { const e = b.dataset.measure, c = T.crease[e]; $('#read' + e).textContent = `Popping crease ${c.popping.toFixed(2)} m • return creases ${c.returnHalf.toFixed(2)} m from the middle stump line • stumps ${c.stumpHeight.toFixed(2)} cm`; drawCrease($('.creaseCv[data-end="' + e + '"]'), c, true); });
    $('#bWalk').onclick = () => { const B = T.boundary; $('#ropeRead').textContent = `Straight ${B.straight} m • square ${B.square} m` + (B.short ? ` • ${B.short}: ${B.shortDist} m` : ' • no section shorter than the square boundary'); };
    $('#bGround').onclick = () => { $('#groundRead').textContent = T.pitch.hazard ? 'You notice: ' + T.pitch.hazard + '.' : 'Outfield clear: sprinkler covers flush, ropes secure, sightscreens in place.'; };
    $$('.ballCv').forEach(cv => drawBallCv(cv, { shine: 1, scuffs: 0, seam: 1 }, 0));
    $$('[data-weigh]').forEach(b => b.onclick = () => { const bl = T.balls.find(x => x.id === b.dataset.weigh); $('#w' + bl.id).textContent = `${bl.mass} g • ${bl.circ} cm • seam ${bl.seam}`; });
    $$('.batCv').forEach(cv => drawBat(cv, T.bats[+cv.dataset.bat], false));
    $$('[data-gauge]').forEach(b => b.onclick = () => { const i = +b.dataset.gauge, bt = T.bats[i]; drawBat($('.batCv[data-bat="' + i + '"]'), bt, true); $('#g' + i).textContent = `Length ${bt.length} cm • width ${bt.width} cm • depth ${bt.depth} cm • edge ${bt.edge} cm • gauge: ${bt.gauge ? 'passes through' : 'does not pass through'}`; });
    $('#bLux').onclick = () => { $('#luxRead').textContent = 'Light meter: ' + T.light.lux + ' lux. Benchmark for this ground: ' + (M.venue.lights ? 1400 : 900) + ' lux.'; };
    $('#bBack').onclick = home;
    $('#bDone').onclick = () => {
      const v = k => { const s = $('.seg[data-k="' + k + '"]'); return s ? s.dataset.val : undefined; };
      form.creases = { A: v('crease-A') || 'ok', B: v('crease-B') || 'ok' };
      form.boundary = v('boundary') || 'ok';
      form.pitchHazard = v('hazard') || 'ok';
      T.balls.forEach(b => form.balls[b.id] = v('ball-' + b.id) || 'accept');
      form.bats = T.bats.map((b, i) => (v('bat-' + i) || 'legal') === 'legal');
      form.sheets = { home: v('sheet-home') || 'ok', away: v('sheet-away') || 'ok' };
      form.light = v('light') || 'fit';
      form.interval = $('#pmInterval').value;
      const res = D11.gradePrematch(G, form);
      const good = res.filter(r => r.ok).length;
      modal('Inspection report', `<p>${good} of ${res.length} checks recorded correctly.</p><ul class="grade">${res.map(r => `<li class="${r.ok ? 'ok' : 'bad'}"><b>${esc(r.title)}</b>: ${esc(r.why)} <span class="law">${esc(r.law)}</span></li>`).join('')}</ul><p class="muted">Anything you missed has now been put right by the groundstaff and the captains.</p>`, [{ id: 'ok', label: 'To the toss', primary: true }]).then(toss);
    };
  }

  function drawCrease(cv, c, measured) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    g.fillStyle = '#cdb98a'; g.fillRect(0, 0, w, h);
    const sc = 80, cx = w / 2, sy = 22;
    g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - 1.32 * sc, sy); g.lineTo(cx + 1.32 * sc, sy); g.stroke();
    const py = sy + c.popping * sc * 0.9;
    g.beginPath(); g.moveTo(10, py); g.lineTo(w - 10, py); g.stroke();
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * c.returnHalf * sc, sy - 14); g.lineTo(cx + s * c.returnHalf * sc, py + 26); g.stroke(); }
    g.fillStyle = '#f1e6c8'; for (const dx of [-8, 0, 8]) g.fillRect(cx + dx - 2, sy - 4, 4, 8);
    if (measured) {
      g.strokeStyle = '#d33'; g.fillStyle = '#d33'; g.font = '11px system-ui'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(cx + 40, sy); g.lineTo(cx + 40, py); g.stroke(); g.fillText(c.popping.toFixed(2) + ' m', cx + 44, (sy + py) / 2);
      g.beginPath(); g.moveTo(cx, py + 14); g.lineTo(cx + c.returnHalf * sc, py + 14); g.stroke(); g.fillText(c.returnHalf.toFixed(2) + ' m', cx + 20, py + 26);
    }
  }

  function drawBat(cv, b, gauge) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#20232a'; g.fillRect(10, h / 2 - 4, 70, 8);
    g.fillStyle = '#e2c086'; g.beginPath(); g.moveTo(80, h / 2 - b.width * 2); g.lineTo(w - 20, h / 2 - b.width * 2.2); g.lineTo(w - 12, h / 2); g.lineTo(w - 20, h / 2 + b.width * 2.2); g.lineTo(80, h / 2 + b.width * 2); g.closePath(); g.fill();
    if (gauge) {
      g.strokeStyle = b.gauge ? '#2a9d55' : '#d33'; g.lineWidth = 3;
      g.strokeRect(150, h / 2 - 10.8 * 2.4, 22, 10.8 * 4.8);
      g.fillStyle = b.gauge ? '#2a9d55' : '#d33'; g.font = 'bold 12px system-ui'; g.fillText(b.gauge ? 'passes' : 'stuck', 176, 14);
    }
  }

  /** A ball, with shine, scuffs, a lifted seam or residue. rot: rotation in radians. */
  function drawBallCv(cv, bc, rot, opts) {
    opts = opts || {};
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, r = Math.min(w, h) / 2 - 6, cx = w / 2, cy = h / 2;
    g.clearRect(0, 0, w, h);
    const sh = bc.shine == null ? 1 : bc.shine;
    const grd = g.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    grd.addColorStop(0, `rgba(255,${120 + 80 * sh},${110 + 70 * sh},1)`); grd.addColorStop(0.5, '#b32a22'); grd.addColorStop(1, '#5a1210');
    g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    // scuffs on the rough side (left half as it turns)
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const n = Math.round((bc.scuffs || 0) * 120);
    g.strokeStyle = 'rgba(240,210,190,.45)'; g.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI + Math.PI / 2 + rot, d = rnd() * r * 0.9;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y + (rnd() - 0.5) * 6); g.stroke();
    }
    if (bc.gloss) { g.fillStyle = 'rgba(255,255,255,' + Math.min(0.35, bc.gloss) + ')'; g.beginPath(); g.ellipse(cx + r * 0.3 * Math.cos(rot), cy - r * 0.2, r * 0.35, r * 0.5, 0, 0, Math.PI * 2); g.fill(); }
    // seam
    g.strokeStyle = bc.seamLifted ? 'rgba(255,250,235,1)' : 'rgba(255,240,220,' + (0.5 + 0.4 * (bc.seam || 1)) + ')';
    g.lineWidth = bc.seamLifted ? 3.5 : 2;
    g.beginPath(); g.ellipse(cx, cy, r * Math.abs(Math.cos(rot)) * 0.95 + 1, r * 0.98, 0, 0, Math.PI * 2); g.stroke();
    if (bc.seamLifted) { g.strokeStyle = 'rgba(255,255,255,.9)'; for (let k = 0; k < 6; k++) { const yy = cy - r * 0.6 + k * r * 0.24; g.beginPath(); g.moveTo(cx + r * Math.abs(Math.cos(rot)) * 0.95 - 2, yy); g.lineTo(cx + r * Math.abs(Math.cos(rot)) * 0.95 + 5, yy - 3); g.stroke(); } }
    if (bc.shape && bc.shape < 1) { g.strokeStyle = '#ffd166'; g.setLineDash([4, 3]); g.beginPath(); g.arc(cx, cy, r + 3, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(cx + r * 0.8, cy, r * 0.22, r * 0.5, 0, 0, Math.PI * 2); g.fill(); }
    if (opts.label) { g.fillStyle = '#fff'; g.font = '11px system-ui'; g.textAlign = 'center'; g.fillText(opts.label, cx, h - 2); }
  }

  // =============================================================================================
  // Toss
  // =============================================================================================
  function toss() {
    const G = App.G, M = G.M;
    const hc = D11.player(M.squads.home, M.squads.home.captain).name, ac = D11.player(M.squads.away, M.squads.away.captain).name;
    main(`
      <section class="panel toss">
        <h2>The toss</h2>
        <p>${esc(hc)} (${esc(M.home.name)}, home) and ${esc(ac)} (${esc(M.away.name)}, visitors) meet you on the pitch with the match referee, ${esc(M.officials.referee)}.</p>
        <p><b>Who tosses the coin and who calls?</b></p>
        <div class="seg" id="tossWho"><button data-v="home">${esc(hc)} tosses, ${esc(ac)} calls</button><button data-v="away">${esc(ac)} tosses, ${esc(hc)} calls</button></div>
        <div id="tossStage"></div>
      </section>`);
    $$('#tossWho button').forEach(b => b.onclick = () => {
      $$('#tossWho button').forEach(x => x.disabled = true);
      const ok = b.dataset.v === 'home';
      G.manage.push({ kind: 'toss', title: 'Toss procedure', ok, why: 'Under ICC playing conditions the home captain tosses and the visiting captain calls.', law: 'Law 13.4; ICC PC 13.4', weight: 1, clock: 0 });
      const t = G.toss();
      $('#tossStage').innerHTML = `${ok ? '' : '<p class="bad">Under ICC playing conditions the home captain tosses and the visitors call. You correct it.</p>'}
        <div class="coin ${reduced() ? '' : 'spin'}" id="coin">${t.result === 'heads' ? 'H' : 'T'}</div>
        <p>${esc(ac)} calls <b>${t.call}</b>. The coin lands…</p>
        <div id="tossRes" class="hidden"><p>It’s <b>${t.result}</b>.</p><p><b>Who won the toss?</b></p><div class="seg" id="tossWin"><button data-v="home">${esc(M.home.name)}</button><button data-v="away">${esc(M.away.name)}</button></div></div>`;
      setTimeout(() => {
        $('#tossRes').classList.remove('hidden');
        $$('#tossWin button').forEach(w => w.onclick = () => {
          $$('#tossWin button').forEach(x => x.disabled = true);
          const okW = w.dataset.v === t.winner;
          G.manage.push({ kind: 'toss', title: 'Toss result', ok: okW, why: 'The call was ' + t.call + ' and it came down ' + t.result + ', so ' + teamName(t.winner) + ' won.', law: 'Law 13.4', weight: 1, clock: 0 });
          $('#tossStage').insertAdjacentHTML('beforeend', `${okW ? '' : '<p class="bad">Not quite: the call was ' + t.call + ' and it landed ' + t.result + '.</p>'}<p><b>${esc(t.captain)}</b> (${esc(teamName(t.winner))}) chooses to <b>${t.choice}</b> first. You tell the scorers and the referee.</p>
            <button class="btn primary" id="bWalkOut">Walk out to the middle</button>`);
          $('#bWalkOut').onclick = () => { G.start(); live(); };
        });
      }, reduced() ? 50 : 1400);
    });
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
          <div class="score" id="hScore"></div>
          <div class="hud-mid"><span class="role" id="hRole"></span><span id="hOver"></span><span id="hClock" class="muted"></span></div>
          <div class="hud-right">
            <label class="muted">Speed <select id="hSpeed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
            <button class="btn small" id="hRoom" title="Umpire’s control room">Control room</button>
            <button class="btn small" id="hMenu">Menu</button>
          </div>
        </header>
        <div class="stage">
          <div class="view">
            <canvas id="cv3d" aria-label="View from your umpiring position"></canvas>
            <div class="banner hidden" id="banner"></div>
            <div class="sig hidden" id="sig"></div>
            <div class="viewbar">
              <button class="btn small" id="vEyes" title="Your eyes">Your eyes</button>
              <button class="btn small" id="vFree" title="Look around (drag)">Look around</button>
              <button class="btn small hidden" id="vReplay">Replay (training)</button>
              <button class="btn small hidden" id="vSkip" title="Jump to the end of this ball">\u23e9 Ball dead</button>
              <span class="muted" id="vHint"></span>
            </div>
          </div>
          <aside class="side">
            <div class="box"><div class="boxh">Field at delivery <span class="muted" id="fmNote"></span></div><canvas id="fmap"></canvas></div>
            <div class="box"><div class="boxh">Your counter</div><div class="counter" id="counter"></div></div>
            <div class="box"><div class="boxh">Messages</div><div id="msgs" class="msgs" aria-live="polite"></div></div>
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
    $('#vSkip').onclick = () => { if (!App.P) return; App.world.time = App.tEnd; App.world.dirty = true; if (App.state === 'playing') { App.state = 'deciding'; afterPlay(); } };
    $('#vEyes').onclick = () => { App.world.camMode = 'eyes'; App.world.applyCamera(); App.world.dirty = true; };
    $('#vFree').onclick = () => { App.world.camMode = 'free'; App.world.dirty = true; toast('Drag to look around; scroll to zoom.'); };
    App.world.onUserMove = () => { App.world.camMode = 'free'; };
    loop();
    nextBall();
  }

  function msg(text, kind) {
    const m = $('#msgs'); if (!m) return;
    const d = document.createElement('div'); d.className = 'm ' + (kind || ''); d.innerHTML = text;
    m.prepend(d);
    while (m.children.length > 14) m.lastChild.remove();
  }

  function updateHud() {
    const G = App.G, b = G.book, I = b.cur();
    if (!I) return;
    $('#hScore').innerHTML = esc(b.scoreLine()) + (I.freeHit ? ' <span class="fh">FREE HIT</span>' : '');
    const role = G.role();
    $('#hRole').textContent = role === 'BEU' ? 'Bowler’s end' : 'Square leg';
    $('#hRole').className = 'role ' + role;
    const bw = D11.player(G.M.squads[I.bowlSide], I.bowler);
    $('#hOver').textContent = 'Over ' + (I.overs + 1) + ' • ' + bw.name + ' (' + ({ pace: 'pace', off: 'off spin', leg: 'leg spin' }[bw.bowlType] || bw.bowlType) + ', ' + (bw.bowlArm === 'L' ? 'left' : 'right') + '-arm)';
    if (D11.GL && D11.GL.ok && D11.GL.setScreen) { const sq = G.M.squads[I.batSide]; D11.GL.setScreen([((sq && sq.team && sq.team.name) || 'BATTING').toUpperCase(), b.scoreLine().replace(/\s*\(.*$/, ''), 'OVERS ' + I.overs + '.' + Math.min(6, I.legalInOver) + '  •  ' + bw.name.toUpperCase()]); }
    const mins = Math.floor(b.clock / 60);
    $('#hClock').textContent = mins + ' min played';
    const balls = I.thisOver.filter(r => r.o.legal).length;
    $('#counter').innerHTML = `<div class="dots">${[0, 1, 2, 3, 4, 5].map(i => `<span class="${i < I.legalInOver ? 'on' : ''}"></span>`).join('')}${I.legalInOver > 6 ? '<span class="on extra"></span>'.repeat(I.legalInOver - 6) : ''}</div>
      <div class="muted">${I.legalInOver} counted • ${I.thisOver.length - balls} extra deliveries this over • bouncers ${I.bouncers}</div>`;
  }

  function loop() {
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const w = App.world;
      if (!w || !document.body.contains(w.cv)) return;
      if (App.state === 'playing') {
        w.time += dt * App.speed * (App.slow || 1) * flightPace(w.time);
        playSounds(w.time);
        const P = App.P;
        // the decision window opens once the key moment has passed; the play carries on to the end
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
      if (w.dirty) w.render();
      App.raf = requestAnimationFrame(tick);
    };
    App.raf = requestAnimationFrame(tick);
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
    const words = { lbw: 'HOWZAT! (LBW)', caught: a.behind ? 'HOWZAT! (caught behind)' : 'HOWZAT! (caught)', bowled: 'Bowled him!', stumped: 'HOWZAT! (stumping)', runout: 'HOWZAT! (run out)', obstruct: 'HOWZAT! (obstruction)', hitwicket: 'HOWZAT! (hit wicket)', nonStriker: 'HOWZAT! (non-striker run out)' };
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
        ${btn('third', 'Third umpire', false, !deciding || !canRefer(P))}
      </div>
      <div class="cgroup"><span class="cl">Scoring</span>
        ${btn('b4', 'Four', c.boundary === 4, !deciding || !B)}${btn('b6', 'Six', c.boundary === 6, !deciding || !B)}
        ${btn('bye', 'Bye', c.extras === 'bye', !deciding || !B)}${btn('legbye', 'Leg bye', c.extras === 'legbye', !deciding || !B)}
        ${btn('short', 'One short', !!c.shortRuns, !deciding)}${btn('pen', '5 penalty (bat)', !!c.penalty, !deciding || !B)}
      </div>
      <div class="cgroup"><span class="cl">Manage</span>
        ${btn('consult', 'Consult colleague', false, !deciding)}
        ${btn('inspect', 'Inspect ball', false, App.state !== 'between')}
        ${btn('over', 'Over', false, App.state !== 'between' || !B)}
        ${btn('next', 'Next ball ▶', false, App.state !== 'between')}
      </div>
      <div class="cgroup confirm">${btn('confirm', 'Signal to scorers ✔', false, App.state !== 'deciding')}</div>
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
      $('#sig').textContent = sig.length ? sig.join(' → ') : 'No signal needed';
      $('#sig').classList.remove('hidden');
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

  async function postIncident(inc, e) {
    const G = App.G;
    if (inc.kind === 'tamper') {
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
    await modal('Ball inspection', `<p>Turn the ball and compare it with your record from the last inspection. ${inc ? '' : '<span class="muted">(Routine check)</span>'}</p>
      <div class="inspect"><div><canvas id="insNow" width="200" height="200"></canvas><div class="muted">Now</div></div><div><canvas id="insLast" width="140" height="140"></canvas><div class="muted">Last record</div></div></div>
      <label>Rotate <input type="range" id="insRot" min="0" max="628" value="40"></label>`, [{ id: 'ok', label: 'Done', primary: true }], {
      wide: true,
      onOpen: w => {
        const draw = () => { const r = +$('#insRot', w).value / 100; drawBallCv($('#insNow', w), now, r); drawBallCv($('#insLast', w), last, r); };
        $('#insRot', w).oninput = draw; draw();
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
    let W = null, t = 0, playing = false;
    const tKey = kind === 'runout' ? b.res.runout.tBreak : kind === 'stumped' ? b.tContact + 0.25 : b.res.catch ? b.res.catch.t : b.hit && b.hit.flight.rope ? b.tContact + b.hit.flight.rope.t : b.tContact;
    await modal('Third umpire: ' + G.M.officials.third, `<p>You make the TV signal. ${esc(G.M.officials.third)} talks you through the replays.</p>
      <div class="tvroom"><canvas id="tvCv" class="tv big"></canvas>
      <div class="tvctl">${cams.map(c => `<button class="btn small" data-cam="${c}">${{ sideOn: 'Side-on (crease)', behindBowler: 'Behind the bowler', keeperEnd: 'Keeper end', high: 'Spider cam', rope: 'Boundary', frontFoot: 'Front foot' }[c]}</button>`).join('')}
        <button class="btn small" data-act="back">⏮ −1 frame</button><button class="btn small" data-act="play">▶ Slow motion</button><button class="btn small" data-act="fwd">+1 frame ⏭</button><button class="btn small" data-act="key">Key moment</button>
        <label class="muted">Zoom <input type="range" id="tvZoom" min="10" max="100" value="100"></label><span id="tvT" class="muted"></span></div></div>`,
    [{ id: 'ok', label: 'Ask for the decision', primary: true }], {
      wide: true,
      onOpen: w => {
        W = D11.makeWorld($('#tvCv', w)); W.setBall(b, G.M, 'BEU', colours()); W.camMode = 'tv:' + cams[0]; W.applyCamera(true);
        t = Math.max(0, tKey - 0.6); W.time = t; W.render();
        const show = () => { W.time = t; W.dirty = true; W.render(); $('#tvT', w).textContent = 't = ' + t.toFixed(3) + ' s'; };
        $$('[data-cam]', w).forEach(x => x.onclick = () => { W.camMode = 'tv:' + x.dataset.cam; W.applyCamera(true); show(); });
        $$('[data-act]', w).forEach(x => x.onclick = () => {
          const act = x.dataset.act;
          if (act === 'back') t = Math.max(-0.5, t - 1 / 50); if (act === 'fwd') t += 1 / 50; if (act === 'key') t = tKey;
          if (act === 'play') { playing = !playing; const step = () => { if (!playing || !document.body.contains(W.cv)) return; t += 1 / 50 * 0.25; show(); if (t < tKey + 0.8) requestAnimationFrame(step); else playing = false; }; requestAnimationFrame(step); }
          show();
        });
        $('#tvZoom', w).oninput = e => { const base = W.tvCam(W.camMode.slice(3)); W.setEye(Object.assign({}, base, { fov: base.fov * (+e.target.value / 100) }), true); show(); };
        show();
      }
    });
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
      .then(r => r.ok ? r.json() : null).then(j => { const t = j && (j.text || j.reply || j.output); if (t) msg('🎙 ' + esc(String(t).slice(0, 200)), 'com'); })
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
    await modal(s.title, `<p class="muted">${esc(s.when)} • ${esc(s.match)}</p><p>${esc(s.setup)}</p><p class="law">Rules applied: ${esc(rs ? rs.name : s.ruleset)}</p>`, [{ id: 'go', label: 'Take charge', primary: true }]);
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

  window.addEventListener('pointerdown', () => HE.unlockAudio && HE.unlockAudio(), { once: true });
  home();
})();
