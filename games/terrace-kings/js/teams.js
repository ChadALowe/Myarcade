// Club data, name generation, squads and formations.
// Kits use each club's colours only: no crests, no real player names.

export const REGIONS = ['Midlands', 'North', 'London', 'South & East', 'Scotland', 'Wales'];
export const PATTERNS = ['plain', 'stripes', 'hoops', 'halves', 'sash', 'sleeves'];

const K = (pattern, c1, c2, shorts, socks) => ({ pattern, c1, c2, shorts, socks });

// id, name, short, region, rating, home kit, optional away kit
const RAW = [
  // Midlands
  ['avl', 'Aston Villa', 'AVL', 'Midlands', 84, K('sleeves', '#6b0e37', '#95bfe5', '#ffffff', '#95bfe5'), K('plain', '#f2f2f2', '#6b0e37', '#6b0e37', '#f2f2f2')],
  ['wol', 'Wolverhampton Wanderers', 'WOL', 'Midlands', 77, K('plain', '#fdb913', '#231f20', '#231f20', '#fdb913'), K('plain', '#231f20', '#fdb913', '#231f20', '#231f20')],
  ['wba', 'West Bromwich Albion', 'WBA', 'Midlands', 72, K('stripes', '#122f67', '#ffffff', '#ffffff', '#ffffff'), K('plain', '#2b2b2b', '#f0c419', '#2b2b2b', '#2b2b2b')],
  ['bir', 'Birmingham City', 'BIR', 'Midlands', 71, K('plain', '#1d3fa0', '#ffffff', '#ffffff', '#1d3fa0')],
  ['cov', 'Coventry City', 'COV', 'Midlands', 72, K('plain', '#69b3e7', '#ffffff', '#69b3e7', '#69b3e7')],
  ['lei', 'Leicester City', 'LEI', 'Midlands', 74, K('plain', '#003090', '#fdbe11', '#ffffff', '#003090')],
  ['nfo', 'Nottingham Forest', 'NFO', 'Midlands', 80, K('plain', '#dd0000', '#ffffff', '#ffffff', '#dd0000')],
  ['der', 'Derby County', 'DER', 'Midlands', 68, K('plain', '#ffffff', '#111111', '#111111', '#ffffff')],
  ['sto', 'Stoke City', 'STO', 'Midlands', 69, K('stripes', '#e03a3e', '#ffffff', '#ffffff', '#ffffff')],
  ['wal', 'Walsall', 'WAL', 'Midlands', 58, K('plain', '#d7191c', '#ffffff', '#ffffff', '#d7191c')],
  ['pva', 'Port Vale', 'PVA', 'Midlands', 60, K('plain', '#ffffff', '#111111', '#111111', '#111111')],
  ['bur', 'Burton Albion', 'BRT', 'Midlands', 58, K('plain', '#f6d117', '#111111', '#111111', '#f6d117')],
  ['shr', 'Shrewsbury Town', 'SHR', 'Midlands', 58, K('plain', '#1a3d8f', '#f2a900', '#1a3d8f', '#1a3d8f')],
  // North
  ['mun', 'Manchester United', 'MUN', 'North', 83, K('plain', '#da291c', '#ffffff', '#ffffff', '#111111')],
  ['mci', 'Manchester City', 'MCI', 'North', 90, K('plain', '#6cabdd', '#ffffff', '#ffffff', '#6cabdd')],
  ['liv', 'Liverpool', 'LIV', 'North', 89, K('plain', '#c8102e', '#ffffff', '#c8102e', '#c8102e')],
  ['eve', 'Everton', 'EVE', 'North', 77, K('plain', '#003399', '#ffffff', '#ffffff', '#ffffff')],
  ['new', 'Newcastle United', 'NEW', 'North', 84, K('stripes', '#111111', '#ffffff', '#111111', '#111111')],
  ['sun', 'Sunderland', 'SUN', 'North', 75, K('stripes', '#eb172b', '#ffffff', '#111111', '#eb172b')],
  ['lee', 'Leeds United', 'LEE', 'North', 76, K('plain', '#ffffff', '#1d428a', '#ffffff', '#ffffff')],
  ['shu', 'Sheffield United', 'SHU', 'North', 72, K('stripes', '#ee2737', '#ffffff', '#111111', '#ee2737')],
  ['shw', 'Sheffield Wednesday', 'SHW', 'North', 67, K('stripes', '#1e5aa8', '#ffffff', '#111111', '#ffffff')],
  ['mid', 'Middlesbrough', 'MID', 'North', 72, K('plain', '#e11b22', '#ffffff', '#ffffff', '#e11b22')],
  ['bnl', 'Burnley', 'BNL', 'North', 75, K('sleeves', '#6c1d45', '#99d6ea', '#ffffff', '#6c1d45')],
  ['bla', 'Blackburn Rovers', 'BLA', 'North', 68, K('halves', '#009ee0', '#ffffff', '#ffffff', '#ffffff')],
  ['bol', 'Bolton Wanderers', 'BOL', 'North', 64, K('plain', '#ffffff', '#1c2a5d', '#1c2a5d', '#ffffff')],
  ['pne', 'Preston North End', 'PNE', 'North', 68, K('plain', '#ffffff', '#00205b', '#00205b', '#ffffff')],
  ['hul', 'Hull City', 'HUL', 'North', 69, K('stripes', '#f5a12d', '#111111', '#111111', '#f5a12d')],
  // London
  ['ars', 'Arsenal', 'ARS', 'London', 89, K('sleeves', '#ef0107', '#ffffff', '#ffffff', '#ef0107')],
  ['che', 'Chelsea', 'CHE', 'London', 85, K('plain', '#034694', '#ffffff', '#034694', '#ffffff')],
  ['tot', 'Tottenham Hotspur', 'TOT', 'London', 83, K('plain', '#ffffff', '#132257', '#132257', '#ffffff')],
  ['whu', 'West Ham United', 'WHU', 'London', 79, K('sleeves', '#7a263a', '#1bb1e7', '#ffffff', '#ffffff')],
  ['cry', 'Crystal Palace', 'CRY', 'London', 79, K('stripes', '#c4122e', '#1b458f', '#1b458f', '#1b458f')],
  ['ful', 'Fulham', 'FUL', 'London', 78, K('plain', '#ffffff', '#111111', '#111111', '#ffffff')],
  ['bre', 'Brentford', 'BRE', 'London', 78, K('stripes', '#e30613', '#ffffff', '#111111', '#e30613')],
  ['qpr', 'Queens Park Rangers', 'QPR', 'London', 67, K('hoops', '#1d5ba4', '#ffffff', '#ffffff', '#ffffff')],
  ['mil', 'Millwall', 'MIL', 'London', 69, K('plain', '#001d5e', '#ffffff', '#ffffff', '#001d5e')],
  ['cha', 'Charlton Athletic', 'CHA', 'London', 66, K('plain', '#d4021d', '#ffffff', '#ffffff', '#d4021d')],
  // South & East
  ['bha', 'Brighton & Hove Albion', 'BHA', 'South & East', 80, K('stripes', '#0057b8', '#ffffff', '#0057b8', '#0057b8')],
  ['sou', 'Southampton', 'SOU', 'South & East', 73, K('stripes', '#d71920', '#ffffff', '#111111', '#ffffff')],
  ['por', 'Portsmouth', 'POR', 'South & East', 67, K('plain', '#001489', '#ffffff', '#ffffff', '#d6001c')],
  ['bou', 'AFC Bournemouth', 'BOU', 'South & East', 79, K('stripes', '#da291c', '#111111', '#111111', '#111111')],
  ['ips', 'Ipswich Town', 'IPS', 'South & East', 73, K('plain', '#0044a9', '#ffffff', '#ffffff', '#0044a9')],
  ['nor', 'Norwich City', 'NOR', 'South & East', 71, K('plain', '#fff200', '#00a650', '#00a650', '#fff200')],
  ['wat', 'Watford', 'WAT', 'South & East', 70, K('plain', '#fbee23', '#ed2127', '#111111', '#fbee23')],
  ['lut', 'Luton Town', 'LUT', 'South & East', 68, K('plain', '#f78f1e', '#002d62', '#002d62', '#f78f1e')],
  ['bri', 'Bristol City', 'BRC', 'South & East', 69, K('plain', '#e21a23', '#ffffff', '#ffffff', '#e21a23')],
  ['ply', 'Plymouth Argyle', 'PLY', 'South & East', 65, K('plain', '#00573f', '#ffffff', '#00573f', '#00573f')],
  // Scotland
  ['cel', 'Celtic', 'CEL', 'Scotland', 76, K('hoops', '#018749', '#ffffff', '#ffffff', '#ffffff')],
  ['ran', 'Rangers', 'RAN', 'Scotland', 74, K('plain', '#1b458f', '#ffffff', '#ffffff', '#111111')],
  ['hea', 'Heart of Midlothian', 'HEA', 'Scotland', 66, K('plain', '#7a1c2b', '#ffffff', '#ffffff', '#7a1c2b')],
  ['hib', 'Hibernian', 'HIB', 'Scotland', 65, K('sleeves', '#006a3c', '#ffffff', '#ffffff', '#006a3c')],
  ['abe', 'Aberdeen', 'ABE', 'Scotland', 65, K('plain', '#c8102e', '#ffffff', '#c8102e', '#c8102e')],
  // Wales
  ['car', 'Cardiff City', 'CAR', 'Wales', 67, K('plain', '#0070b5', '#ffffff', '#0070b5', '#0070b5')],
  ['swa', 'Swansea City', 'SWA', 'Wales', 68, K('plain', '#ffffff', '#111111', '#ffffff', '#ffffff')],
  ['wre', 'Wrexham', 'WRE', 'Wales', 68, K('plain', '#d71920', '#ffffff', '#ffffff', '#d71920')],
  ['new2', 'Newport County', 'NPT', 'Wales', 59, K('plain', '#f39200', '#111111', '#111111', '#f39200')],
];

export function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function colourDist(a, b) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
}

function defaultAway(home) {
  if (lum(home.c1) > 0.6) return K('plain', '#1c2a4a', home.c1, '#1c2a4a', '#1c2a4a');
  return K('plain', '#f4f4f4', home.c1, home.c1 === '#111111' ? '#111111' : '#f4f4f4', '#f4f4f4');
}

export const CLUBS = RAW.map(([id, name, short, region, rating, home, away]) => ({
  id, name, short, region, rating, home, away: away || defaultAway(home),
}));

// ---------- seeded random ----------
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

// ---------- names ----------
const FIRST = ('Jack Harry Oliver Charlie George Callum Kieran Jordan Liam Ryan Connor Jamie Lewis Josh Tom Danny Marcus Reece Declan Kyle Aaron Ethan Mason Owen Rhys Gareth Craig Scott Stuart Ross Fraser Ewan Dylan Kai Tyrese Ollie Ben Sam Joe Nathan Luke Adam Alfie Archie Theo Max Leon Andre Kofi Tariq Hamza Ravi Arjun Tomasz Luca Mateo Niall Sean Ciaran Darragh Elliot Morgan Jayden Rico Zak Tyler Harvey Freddie Billy Robbie Lee Dean Wes Jordan Kane Jaden Ashley Curtis Callan Ellis Finley Rory Hamish Iwan Gethin Dafydd Emeka Femi Kwame Nico Yusuf Bilal Omar').split(' ');
const LAST = ('Smith Jones Taylor Brown Williams Wilson Johnson Davies Robinson Wright Thompson Evans Walker White Roberts Green Hall Wood Jackson Clarke Hughes Edwards Turner Hill Moore Cooper Ward Morris King Baker Harrison Morgan Patel Khan Ali Campbell Murray Stewart Reid MacDonald Fraser Kerr Doyle Byrne ONeill Kelly Okafor Mensah Boateng Asante Bennett Barnes Fletcher Lowe Carter Bailey Price Lloyd Pritchard Owen Rees Lewis Kowalski Nowak Silva Costa Mendes Shaw Webb Holt Marsh Gray Pearce Dunn Hayes Mills Kirby Lambert Hargreaves Ashworth Whitehead Sutton Parry Quinn Ferguson Docherty Grant Sinclair Cole Rowe Adeyemi Nwosu Barker Burke Chambers Dixon Foster Gibbs Hart Ince Jenkins Knight Lucas Nash Osei Palmer Rhodes Sharp Tait Vaughan Walsh Yates').split(' ')
  .map(n => n === 'ONeill' ? "O'Neill" : n);

export function randomName(r = Math.random) { return { first: pick(r, FIRST), last: pick(r, LAST) }; }

// ---------- appearance ----------
export const SKINS = ['#f5d0b5', '#e8b996', '#d29a6f', '#a96f45', '#7a4b2a', '#4e2f1c'];
export const HAIR_STYLES = ['Bald', 'Short', 'Buzz', 'Long', 'Afro', 'Mohawk', 'Bun', 'Curtains'];
export const HAIR_COLS = ['#1a1410', '#3b2617', '#6a4325', '#a8743a', '#d9b26a', '#b8432a', '#8a8a8a', '#e8e2d0'];
export const BEARDS = ['None', 'Stubble', 'Full', 'Goatee'];
export const BUILDS = ['Short', 'Medium', 'Tall'];
export const BOOTS = ['#111111', '#ffffff', '#e63946', '#ffd60a', '#06d6a0', '#3a86ff', '#ff7b00', '#d63bff'];
export const POSITIONS = ['GK', 'DEF', 'MID', 'FWD'];
export const STAT_KEYS = ['pac', 'sho', 'pas', 'def', 'gk'];
export const STAT_NAMES = { pac: 'Pace', sho: 'Shooting', pas: 'Passing', def: 'Defending', gk: 'Keeping' };
export const STAT_MIN = 20, STAT_MAX = 99;
export const SQUAD_BUDGET = 5150;

export function randomLook(r = Math.random) {
  const skin = Math.floor(r() * SKINS.length);
  const dark = skin >= 3;
  let hair = Math.floor(r() * HAIR_STYLES.length);
  if (!dark && hair === 4) hair = 1;
  const hairCol = dark ? (r() < 0.9 ? 0 : 1) : Math.floor(r() * (r() < 0.15 ? 8 : 6));
  return {
    skin, hair, hairCol,
    beard: r() < 0.55 ? 0 : 1 + Math.floor(r() * 3),
    build: r() < 0.25 ? 0 : r() < 0.7 ? 1 : 2,
    boots: Math.floor(r() * BOOTS.length),
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function randomStats(pos, rating, r = Math.random) {
  const v = () => (r() - 0.5) * 14;
  const R = rating;
  const s = { pac: R + v(), sho: R - 8 + v(), pas: R - 4 + v(), def: R - 10 + v(), gk: 22 + r() * 10 };
  if (pos === 'GK') Object.assign(s, { gk: R + 2 + v() * 0.5, pac: R - 25 + v(), sho: 30 + v(), pas: R - 22 + v(), def: 35 + v() });
  if (pos === 'DEF') { s.def = R + 2 + v(); s.sho = R - 22 + v(); s.pac = R - 4 + v(); }
  if (pos === 'MID') { s.pas = R + 3 + v(); s.sho = R - 6 + v(); }
  if (pos === 'FWD') { s.sho = R + 4 + v(); s.pac = R + 2 + v(); s.def = R - 35 + v(); }
  for (const k of STAT_KEYS) s[k] = Math.round(clamp(s[k], STAT_MIN, STAT_MAX));
  return s;
}

export function randomPlayer(pos, rating, num, r = Math.random) {
  return { ...randomName(r), num, pos, ...randomLook(r), stats: randomStats(pos, rating, r) };
}

const SQUAD_POS = ['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'GK', 'DEF', 'MID', 'MID', 'FWD'];
const SQUAD_NUM = [1, 2, 5, 6, 3, 7, 4, 8, 11, 9, 10, 13, 15, 14, 16, 18];

export function makeSquad(seed, rating) {
  const r = rng(hashStr(seed));
  const used = new Set();
  return SQUAD_POS.map((pos, i) => {
    let p;
    do { p = randomPlayer(pos, rating - (i > 10 ? 3 : 0), SQUAD_NUM[i], r); } while (used.has(p.last));
    used.add(p.last);
    return p;
  });
}

// ---------- formations (attacking +x, x -1 own goal .. +1 opposition goal, z -1 far touchline .. +1 near) ----------
const S = (r, x, z) => ({ r, x, z });
export const FORMATIONS = {
  '4-4-2': [S('GK', -0.96, 0), S('DEF', -0.64, -0.62), S('DEF', -0.7, -0.22), S('DEF', -0.7, 0.22), S('DEF', -0.64, 0.62),
    S('MID', -0.22, -0.66), S('MID', -0.28, -0.2), S('MID', -0.28, 0.2), S('MID', -0.22, 0.66), S('FWD', 0.16, -0.2), S('FWD', 0.18, 0.2)],
  '4-3-3': [S('GK', -0.96, 0), S('DEF', -0.64, -0.62), S('DEF', -0.7, -0.22), S('DEF', -0.7, 0.22), S('DEF', -0.64, 0.62),
    S('MID', -0.32, -0.36), S('MID', -0.38, 0), S('MID', -0.32, 0.36), S('FWD', 0.08, -0.62), S('FWD', 0.2, 0), S('FWD', 0.08, 0.62)],
  '3-5-2': [S('GK', -0.96, 0), S('DEF', -0.68, -0.4), S('DEF', -0.72, 0), S('DEF', -0.68, 0.4),
    S('MID', -0.18, -0.74), S('MID', -0.32, -0.28), S('MID', -0.4, 0), S('MID', -0.32, 0.28), S('MID', -0.18, 0.74), S('FWD', 0.16, -0.2), S('FWD', 0.18, 0.2)],
  '5-3-2': [S('GK', -0.96, 0), S('DEF', -0.5, -0.72), S('DEF', -0.7, -0.36), S('DEF', -0.74, 0), S('DEF', -0.7, 0.36), S('DEF', -0.5, 0.72),
    S('MID', -0.3, -0.34), S('MID', -0.34, 0), S('MID', -0.3, 0.34), S('FWD', 0.14, -0.2), S('FWD', 0.16, 0.2)],
  '4-2-3-1': [S('GK', -0.96, 0), S('DEF', -0.64, -0.62), S('DEF', -0.7, -0.22), S('DEF', -0.7, 0.22), S('DEF', -0.64, 0.62),
    S('MID', -0.42, -0.2), S('MID', -0.42, 0.2), S('MID', -0.08, -0.6), S('MID', -0.06, 0), S('MID', -0.08, 0.6), S('FWD', 0.22, 0)],
};

// Pick a sensible starting XI for a formation from a squad.
export function autoLineup(squad, formation) {
  const slots = FORMATIONS[formation];
  const used = new Set();
  const score = (p, role) => {
    const s = p.stats;
    const fit = p.pos === role ? 40 : (role === 'GK' || p.pos === 'GK') ? -200 : 0;
    const val = role === 'GK' ? s.gk : role === 'DEF' ? s.def * 0.6 + s.pac * 0.2 + s.pas * 0.2
      : role === 'MID' ? s.pas * 0.5 + s.pac * 0.2 + s.sho * 0.15 + s.def * 0.15 : s.sho * 0.55 + s.pac * 0.35 + s.pas * 0.1;
    return fit + val;
  };
  return slots.map(slot => {
    let best = -1, bs = -1e9;
    squad.forEach((p, i) => { if (!used.has(i)) { const v = score(p, slot.r); if (v > bs) { bs = v; best = i; } } });
    used.add(best);
    return best;
  });
}

export function teamRating(team) {
  const xi = team.lineup.map(i => team.squad[i]);
  let t = 0;
  xi.forEach((p, k) => {
    const role = FORMATIONS[team.formation][k].r, s = p.stats;
    t += role === 'GK' ? s.gk : role === 'DEF' ? (s.def * 2 + s.pac + s.pas) / 4 : role === 'MID' ? (s.pas * 2 + s.pac + s.sho + s.def) / 5 : (s.sho * 2 + s.pac + s.pas) / 4;
  });
  return Math.round(t / 11);
}

const GK_KITS = [K('plain', '#2bd96b', '#111111', '#111111', '#2bd96b'), K('plain', '#ffcc00', '#111111', '#111111', '#ffcc00'), K('plain', '#ff6ec7', '#111111', '#111111', '#ff6ec7'), K('plain', '#8a2be2', '#ffffff', '#111111', '#8a2be2')];

const cache = new Map();
export function clubTeam(id) {
  if (cache.has(id)) return cache.get(id);
  const c = CLUBS.find(c => c.id === id);
  if (!c) return null;
  const squad = makeSquad(c.id + c.name, c.rating);
  const gk = GK_KITS[hashStr(c.id) % GK_KITS.length];
  const t = { id: c.id, name: c.name, short: c.short, region: c.region, custom: false,
    kits: { home: c.home, away: c.away, gk }, squad, formation: '4-4-2', lineup: autoLineup(squad, '4-4-2') };
  t.rating = c.rating;
  cache.set(id, t);
  return t;
}

export function newCustomTeam() {
  const r = Math.random;
  const id = 'c' + Date.now().toString(36) + Math.floor(r() * 1e4).toString(36);
  const squad = makeSquad(id, 72);
  return {
    id, name: 'My FC', short: 'MFC', city: 'Wolverhampton', custom: true, region: 'My Teams',
    badge: { shape: 0, c1: '#1d3557', c2: '#f1c40f', text: 'MFC' },
    kits: { home: K('stripes', '#1d3557', '#f1c40f', '#1d3557', '#1d3557'), away: K('plain', '#f4f4f4', '#1d3557', '#1d3557', '#f4f4f4'), gk: GK_KITS[0] },
    squad, formation: '4-4-2', lineup: autoLineup(squad, '4-4-2'),
  };
}

export function squadPoints(squad) {
  return squad.reduce((t, p) => t + STAT_KEYS.reduce((a, k) => a + p.stats[k], 0), 0);
}
export { GK_KITS, K as makeKit };
