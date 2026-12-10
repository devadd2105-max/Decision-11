/* Decision 11 — teams, players, captains, venues and officials.
 * Fictional sides with generated attributes. The data model keeps teams, players, venues and
 * officials separate, with a `source` on every record, so licensed real-world data can be added
 * later without touching the engine.
 */
(function (root) {
  'use strict';
  const D11 = root.D11 || (root.D11 = {});

  const TEAMS = [
    { id: 'kes', name: 'Harbour Kestrels', short: 'KES', colour: '#1f6feb', alt: '#cfe0ff', home: 'v1' },
    { id: 'ram', name: 'Redcliff Rams', short: 'RAM', colour: '#d1342f', alt: '#ffd7d4', home: 'v2' },
    { id: 'tid', name: 'Southport Tides', short: 'TID', colour: '#0ea5a4', alt: '#c9f3f2', home: 'v3' },
    { id: 'lan', name: 'Highveld Lancers', short: 'LAN', colour: '#e3a008', alt: '#fff0c2', home: 'v4' },
    { id: 'orc', name: 'Eastgate Orcas', short: 'ORC', colour: '#6d28d9', alt: '#e7dcff', home: 'v5' },
    { id: 'fal', name: 'Monsoon Falcons', short: 'FAL', colour: '#15803d', alt: '#cdf1d8', home: 'v6' }
  ];

  const VENUES = [
    { id: 'v1', name: 'Harbourside Oval', city: 'Port Arden', capacity: 38000, boundary: { straight: 74, square: 68 }, pitch: 'flat', lights: true },
    { id: 'v2', name: 'Redcliff Park', city: 'Redcliff', capacity: 22000, boundary: { straight: 70, square: 64 }, pitch: 'green', lights: true },
    { id: 'v3', name: 'The Tidewater Ground', city: 'Southport', capacity: 30000, boundary: { straight: 76, square: 70 }, pitch: 'damp', lights: true },
    { id: 'v4', name: 'Highveld Stadium', city: 'Kestrel Hills', capacity: 41000, boundary: { straight: 78, square: 71 }, pitch: 'dry', lights: true },
    { id: 'v5', name: 'Eastgate Cricket Centre', city: 'Eastgate', capacity: 18000, boundary: { straight: 68, square: 62 }, pitch: 'cracked', lights: false },
    { id: 'v6', name: 'Monsoon Bay Arena', city: 'Lantern Bay', capacity: 45000, boundary: { straight: 75, square: 69 }, pitch: 'dusty', lights: true }
  ];

  const PITCH = {
    flat:    { label: 'Flat, hard and true', seam: 0.6, turn: 0.6, bounceVar: 0.3, pace: 1.0 },
    green:   { label: 'Green, some grass cover', seam: 1.6, turn: 0.4, bounceVar: 0.5, pace: 1.05 },
    damp:    { label: 'Slightly damp underneath', seam: 1.3, turn: 0.6, bounceVar: 0.7, pace: 0.9 },
    dry:     { label: 'Dry, could turn later', seam: 0.6, turn: 1.4, bounceVar: 0.5, pace: 0.95 },
    cracked: { label: 'Cracked, variable bounce', seam: 1.0, turn: 1.1, bounceVar: 1.4, pace: 0.95 },
    dusty:   { label: 'Dusty surface', seam: 0.5, turn: 1.7, bounceVar: 0.8, pace: 0.9 }
  };

  const FIRST = ['Arjun', 'Liam', 'Tariq', 'Kofi', 'Mateo', 'Ishaan', 'Callum', 'Rohan', 'Sipho', 'Daniel', 'Hamza', 'Ravi', 'Owen', 'Nikhil', 'Joel', 'Asher',
    'Kavinda', 'Farhan', 'Rory', 'Thandi', 'Marcus', 'Imran', 'Jared', 'Pranav', 'Ethan', 'Dilan', 'Zane', 'Vikram', 'Shane', 'Malik', 'Aiden', 'Kiran',
    'Lachlan', 'Yusuf', 'Ben', 'Suresh', 'Noah', 'Ashwath', 'Tom', 'Faisal', 'Corey', 'Dev', 'Hugo', 'Nathan', 'Sami', 'Jacob', 'Luthando', 'Adil'];
  const LAST = ['Fernando', 'Whitlock', 'Haidari', 'Mensah', 'Cardoso', 'Raman', 'McAllister', 'Pillai', 'Dlamini', 'Brennan', 'Qureshi', 'Iyer', 'Pryce',
    'Kulkarni', 'Hartley', 'Okafor', 'Perera', 'Chowdhury', 'Gallagher', 'Ndlovu', 'Ashby', 'Siddiqui', 'Holt', 'Venkat', 'Maddox', 'Jayasuriya', 'Rourke',
    'Nair', 'Langford', 'Bashir', 'Coetzee', 'Menon', 'Thorpe', 'Rahman', 'Kingsley', 'Sundaram', 'Vos', 'Wickrama', 'Fleming', 'Patel', 'Osei', 'Rao'];

  const CAPTAIN_TYPES = {
    calm:        { label: 'Calm', appeal: 0.9, review: 0.8, dissent: 0.05, fieldSlip: 0.04, slow: 0.25, ballMoan: 0.05 },
    respectful:  { label: 'Respectful', appeal: 0.85, review: 0.7, dissent: 0.02, fieldSlip: 0.03, slow: 0.2, ballMoan: 0.04 },
    assertive:   { label: 'Assertive', appeal: 1.15, review: 1.1, dissent: 0.15, fieldSlip: 0.08, slow: 0.45, ballMoan: 0.12 },
    appealer:    { label: 'Appeals at everything', appeal: 1.6, review: 1.3, dissent: 0.18, fieldSlip: 0.06, slow: 0.4, ballMoan: 0.1 },
    questioner:  { label: 'Questions decisions', appeal: 1.1, review: 1.2, dissent: 0.3, fieldSlip: 0.07, slow: 0.55, ballMoan: 0.25 }
  };

  function makeRng(seed) { return D11.rng ? D11.rng(seed) : root.HE.rng(seed); }

  /** A squad of 15 with an XI picked: 6 batters (one keeper), 1 all-rounder, 4 bowlers, plus 4 reserves. */
  function makeSquad(team, seed) {
    const r = makeRng(seed);
    const used = new Set();
    const name = () => {
      for (;;) {
        const n = FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)];
        if (!used.has(n)) { used.add(n); return n; }
      }
    };
    const a = (lo, hi) => Math.round(lo + r() * (hi - lo));
    const roles = ['bat', 'bat', 'bat', 'wk', 'bat', 'bat', 'ar', 'bowl', 'bowl', 'bowl', 'bowl', 'bat', 'bowl', 'ar', 'wk'];
    const players = roles.map((role, i) => {
      const spin = (role === 'bowl' || role === 'ar') && r() < (i % 2 ? 0.45 : 0.3);
      const bat = role === 'bowl' ? a(15, 45) : role === 'ar' ? a(50, 75) : a(60, 92);
      return {
        id: team.id + '-' + i, name: name(), role, source: 'generated',
        hand: r() < 0.27 ? 'L' : 'R',
        bowlArm: r() < 0.2 ? 'L' : 'R',
        bowlType: role === 'bowl' || role === 'ar' ? (spin ? (r() < 0.5 ? 'off' : 'leg') : 'pace') : (r() < 0.25 ? 'off' : 'none'),
        attr: {
          technique: bat, aggression: a(35, 95), defence: Math.max(10, bat - a(0, 20)),
          pace: spin ? a(30, 50) : role === 'bowl' || role === 'ar' ? a(60, 95) : a(10, 40),
          swing: a(20, 85), seam: a(20, 85), spin: spin ? a(60, 92) : a(5, 30),
          control: role === 'bowl' ? a(60, 92) : role === 'ar' ? a(50, 80) : a(15, 45),
          fielding: a(45, 92), throwing: a(45, 92), catching: a(50, 95), keeping: role === 'wk' ? a(70, 95) : a(5, 25),
          running: a(45, 95), judgement: a(40, 90)
        },
        conduct: r() < 0.12 ? 'fiery' : r() < 0.2 ? 'slow' : 'normal'
      };
    });
    const xi = players.slice(0, 11);
    const captainIdx = [0, 1, 2, 4, 6][Math.floor(r() * 5)];
    const capTypes = Object.keys(CAPTAIN_TYPES);
    return {
      team, players, xi: xi.map(p => p.id), reserves: players.slice(11).map(p => p.id),
      captain: xi[captainIdx].id, keeper: xi[3].id,
      captainType: capTypes[Math.floor(r() * capTypes.length)],
      coach: name() + ' (head coach)'
    };
  }

  const OFFICIALS = {
    partners: ['Graham Ashcroft', 'Nadia Perera', 'Kwame Asante', 'Rafael Dias', 'Imogen Hale', 'Suresh Pillay'],
    third: ['Leon Varga', 'Aisha Rahim', 'Cormac Doyle'],
    fourth: ['Pita Moana', 'Sana Mirza', 'Hendrik Botha'],
    referee: ['Maurice Ellery', 'Farida Khan', 'Jon Strickland'],
    scorers: ['A. Watts & P. Ng', 'R. Silva & T. Holm']
  };

  D11.TEAMS = TEAMS;
  D11.VENUES = VENUES;
  D11.PITCH = PITCH;
  D11.CAPTAIN_TYPES = CAPTAIN_TYPES;
  D11.OFFICIALS = OFFICIALS;
  D11.makeSquad = makeSquad;
  D11.player = (sq, id) => sq.players.find(p => p.id === id);
})(typeof window !== 'undefined' ? window : globalThis);
