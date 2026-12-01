// Menus, Quick Match, Cup, League Season, Team Creator and Settings.
import * as THREE from 'three';
import {
  CLUBS, REGIONS, PATTERNS, FORMATIONS, SKINS, HAIR_STYLES, HAIR_COLS, BEARDS, BUILDS, BOOTS, POSITIONS,
  STAT_KEYS, STAT_NAMES, STAT_MIN, STAT_MAX, SQUAD_BUDGET, lum, autoLineup, teamRating, newCustomTeam,
  randomPlayer, randomLook, randomName, squadPoints, clubTeam, makeKit,
} from './teams.js?v=202612011447';
import {
  customTeams, saveCustomTeam, deleteCustomTeam, getTeam, loadLeague, saveLeague, clearLeague,
  loadCup, saveCup, clearCup, exportCode, importCode,
} from './store.js?v=202612011447';
import { makePlayer } from './models.js?v=202612011447';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const PALETTE = ['#ffffff', '#e9e4d8', '#111111', '#2b2b2b', '#8a8a8a', '#c8102e', '#e30613', '#da291c', '#6b0e37', '#7a263a', '#ff7b00', '#f78f1e',
  '#fdb913', '#fff200', '#c9a227', '#00a650', '#018749', '#006a3c', '#69b3e7', '#6cabdd', '#95bfe5', '#0057b8', '#1d3fa0', '#034694',
  '#122f67', '#001d5e', '#5a2d82', '#d63bff', '#ff6ec7', '#7b3f00'];

let api, root, sound;

// ---------- little building blocks ----------
let shirtId = 0;
export function shirtSVG(kit, size = 44) {
  const id = 'sp' + (shirtId++);
  const { c1, c2, pattern } = kit;
  let fill = c1, defs = '';
  if (pattern === 'stripes') { defs = `<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${c1}"/><rect x="4" width="4" height="8" fill="${c2}"/></pattern>`; fill = `url(#${id})`; }
  if (pattern === 'hoops') { defs = `<pattern id="${id}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${c1}"/><rect y="4" width="8" height="4" fill="${c2}"/></pattern>`; fill = `url(#${id})`; }
  if (pattern === 'halves') { defs = `<linearGradient id="${id}"><stop offset=".5" stop-color="${c1}"/><stop offset=".5" stop-color="${c2}"/></linearGradient>`; fill = `url(#${id})`; }
  if (pattern === 'sash') { defs = `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset=".42" stop-color="${c1}"/><stop offset=".42" stop-color="${c2}"/><stop offset=".58" stop-color="${c2}"/><stop offset=".58" stop-color="${c1}"/></linearGradient>`; fill = `url(#${id})`; }
  const sleeveL = pattern === 'sleeves' ? c2 : c1, sleeveR = pattern === 'sleeves' || pattern === 'halves' ? c2 : c1;
  const edge = lum(c1) > 0.8 ? '#9aa' : 'rgba(0,0,0,.35)';
  return `<svg class="shirt" width="${size}" height="${size}" viewBox="0 0 40 40"><defs>${defs}</defs>
    <path d="M10 6 L2 12 L6 19 L10 16 Z" fill="${sleeveL}" stroke="${edge}" stroke-width=".8"/>
    <path d="M30 6 L38 12 L34 19 L30 16 Z" fill="${sleeveR}" stroke="${edge}" stroke-width=".8"/>
    <path d="M10 6 L16 4 Q20 8 24 4 L30 6 L30 36 L10 36 Z" fill="${fill}" stroke="${edge}" stroke-width=".8"/>
    <path d="M16 4 Q20 8 24 4" fill="none" stroke="${c2 === c1 ? edge : c2}" stroke-width="1.6"/></svg>`;
}

export function badgeSVG(b, size = 64) {
  const shapes = [
    'M20 2 L37 7 L35 25 Q32 34 20 39 Q8 34 5 25 L3 7 Z',
    'M20 2 A18 18 0 1 1 19.99 2 Z',
    'M20 1 L39 20 L20 39 L1 20 Z',
    'M4 4 H36 V30 Q36 36 20 39 Q4 36 4 30 Z',
  ];
  const d = shapes[b.shape % shapes.length];
  const tc = lum(b.c1) > 0.55 ? '#111' : '#fff';
  return `<svg class="badge" width="${size}" height="${size}" viewBox="0 0 40 40"><path d="${d}" fill="${b.c1}" stroke="${b.c2}" stroke-width="3"/>
    <path d="M8 26 H32" stroke="${b.c2}" stroke-width="2.5"/><text x="20" y="21" text-anchor="middle" font-family="Bebas Neue, Impact, sans-serif" font-size="${b.text.length > 2 ? 11 : 14}" fill="${tc}">${esc(b.text)}</text></svg>`;
}

function teamBadge(t, size) { return t.custom && t.badge ? badgeSVG(t.badge, size) : shirtSVG(t.kits.home, size); }
function stars(r) { const s = Math.max(1, Math.min(5, Math.round((r - 55) / 7))); return '★'.repeat(s) + '<span class="dim">' + '★'.repeat(5 - s) + '</span>'; }

function screen(html, cls = '') {
  root.innerHTML = `<div class="screen ${cls}">${html}</div>`;
  root.scrollTop = 0;
  return root.firstElementChild;
}

function bind(el, handlers) {
  el.addEventListener('click', e => {
    const t = e.target.closest('[data-act]');
    if (!t || !el.contains(t)) return;
    const fn = handlers[t.dataset.act];
    if (fn) { sound.click(); fn(t.dataset.arg, t, e); }
  });
}

function topbar(title, back) {
  return `<div class="topbar">${back ? '<button class="back" data-act="back">‹ Back</button>' : '<span></span>'}<h1>${title}</h1><span></span></div>`;
}

function modal(html) {
  const m = document.createElement('div');
  m.className = 'modal'; m.innerHTML = `<div class="box">${html}</div>`;
  document.body.appendChild(m);
  m.close = () => m.remove();
  m.addEventListener('click', e => { if (e.target === m) m.close(); });
  return m;
}

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10); setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2200);
}

// ---------- title & main menu ----------
function title() {
  const el = screen(`<div class="title">
    <div class="logo"><span>TERRACE</span><span>KINGS</span></div>
    <p class="tag">Low-poly football · ${CLUBS.length} UK clubs · build your own team</p>
    <button class="big pulse" data-act="go">Tap to play</button>
  </div>`, 'center');
  bind(el, { go: () => { api.goFullscreen(); sound.init(); home(); } });
}

function home() {
  const lg = loadLeague(), cup = loadCup();
  const el = screen(`<div class="menu">
    <div class="logo small"><span>TERRACE</span><span>KINGS</span></div>
    <div class="tiles">
      <button class="tile t1" data-act="quick"><b>Quick Match</b><span>Pick any two teams</span></button>
      <button class="tile t2" data-act="cup"><b>Cup</b><span>${cup && !cup.done ? 'Continue your cup run' : '16-team knockout'}</span></button>
      <button class="tile t3" data-act="league"><b>League Season</b><span>${lg && !lg.done ? 'Continue your season' : 'Fixtures, table, glory'}</span></button>
      <button class="tile t4" data-act="creator"><b>Team Creator</b><span>${customTeams().length ? customTeams().length + ' of your teams' : 'Kits, faces, names'}</span></button>
    </div>
    <div class="row"><button class="ghost" data-act="settings">⚙ Settings</button><button class="ghost" data-act="howto">? How to play</button><a class="ghost" href="../../">⌂ Arcade</a></div>
  </div>`, 'center');
  bind(el, { quick: quickMatch, cup: cupMenu, league: leagueMenu, creator: creatorList, settings: settingsScreen, howto: howTo });
}

function howTo() {
  const el = screen(`${topbar('How to play', true)}<div class="panel prose">
    <h3>On a phone</h3>
    <p><b>Left thumb</b> anywhere on the left side: a joystick appears to run.</p>
    <p><b>PASS</b>: tap for a ground pass to the team-mate you're facing. Hold for a lofted ball.</p>
    <p><b>SHOOT</b>: hold to build power, release to shoot. Push the stick up or down to pick a corner.</p>
    <p><b>SPRINT</b>: hold while running.</p>
    <p>Without the ball, PASS becomes <b>SWITCH</b> (change player) and SHOOT becomes <b>TACKLE</b> (close in = stand tackle, further away = slide). When a team-mate has it, PASS becomes <b>CALL</b> to ask for the ball.</p>
    <h3>Fouls</h3>
    <p>Slide in and miss the ball, or go through the back of a player, and it's a foul. Mistimed stand tackles can be fouls too. Reckless ones get a yellow card, and two yellows is a red: that player is off and your team plays a man down.</p>
    <p><b>Free kicks</b>: near goal the other side lines up a wall. Hold SHOOT to dip and bend it over, or PASS to play it short. <b>Penalties</b> for fouls in the box work like a shootout kick.</p>
    <h3>Keyboard and gamepad</h3>
    <p>WASD or arrows to move · J pass/switch · K shoot/tackle (hold for power) · L sprint · P or Esc pause. Gamepads: left stick, A pass, B shoot, triggers sprint.</p>
    <h3>Penalties</h3>
    <p>Taking one: aim the yellow ring with the stick, then hold and release SHOOT. Too much power and it can fly over. Saving one: hold the stick left or right and tap DIVE.</p>
  </div>`);
  bind(el, { back: home });
}

// ---------- settings ----------
function settingsScreen() {
  const S = api.settings;
  const opt = (key, val, label) => `<button class="chip ${S[key] === val ? 'on' : ''}" data-act="set" data-arg="${key}|${val}">${label}</button>`;
  const el = screen(`${topbar('Settings', true)}<div class="panel">
    <div class="field"><label>Half length</label><div class="chips">${opt('half', 2, '2 min')}${opt('half', 3, '3 min')}${opt('half', 4, '4 min')}${opt('half', 6, '6 min')}</div></div>
    <div class="field"><label>Difficulty</label><div class="chips">${opt('difficulty', 0, 'Easy')}${opt('difficulty', 1, 'Normal')}${opt('difficulty', 2, 'Hard')}</div></div>
    <div class="field"><label>Camera</label><div class="chips">${opt('camera', 'broadcast', 'Broadcast')}${opt('camera', 'close', 'Close')}</div></div>
    <div class="field"><label>Graphics</label><div class="chips">${opt('graphics', 'auto', 'Auto')}${opt('graphics', 'low', 'Fast')}${opt('graphics', 'high', 'Pretty')}</div></div>
    <div class="field"><label>Sound</label><div class="chips">${opt('sound', true, 'On')}${opt('sound', false, 'Off')}</div></div>
    <p class="note">Auto graphics lowers the resolution by itself if your phone starts to struggle.</p>
  </div>`);
  bind(el, {
    back: home,
    set: arg => {
      const [k, v] = arg.split('|');
      const val = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
      if (k === 'graphics') api.applyGraphics(val); else S[k] = val;
      if (k === 'sound') sound.setOn(val);
      api.saveSettings(); settingsScreen();
    },
  });
}

// ---------- team picker ----------
function teamPicker({ title, exclude = [], onPick, onBack, sub = '' }) {
  let region = 'All', q = '';
  const render = () => {
    const mine = customTeams();
    let list = [...mine.map(t => ({ id: t.id, name: t.name, short: t.short, region: 'My Teams', rating: teamRating(t), team: t })),
      ...CLUBS.map(c => ({ id: c.id, name: c.name, short: c.short, region: c.region, rating: c.rating, team: { kits: { home: c.home } } }))];
    list = list.filter(t => !exclude.includes(t.id));
    if (region !== 'All') list = list.filter(t => t.region === region);
    if (q) list = list.filter(t => t.name.toLowerCase().includes(q) || t.short.toLowerCase().includes(q));
    const tabs = ['All', ...(mine.length ? ['My Teams'] : []), ...REGIONS];
    const el = screen(`${topbar(title, true)}${sub ? `<p class="sub">${sub}</p>` : ''}
      <div class="filters"><div class="chips scroll">${tabs.map(r => `<button class="chip ${r === region ? 'on' : ''}" data-act="region" data-arg="${r}">${r}</button>`).join('')}</div>
      <input class="search" placeholder="Search" value="${esc(q)}"></div>
      <div class="grid">${list.map(t => `<button class="team" data-act="pick" data-arg="${t.id}">${t.team.custom ? badgeSVG(t.team.badge, 40) : shirtSVG(t.team.kits.home, 40)}<b>${esc(t.name)}</b><span class="stars">${stars(t.rating)}</span></button>`).join('') || '<p class="note">No teams match.</p>'}</div>`);
    const s = el.querySelector('.search');
    s.addEventListener('input', () => { q = s.value.toLowerCase().trim(); const pos = s.selectionStart; render(); const n = root.querySelector('.search'); n.focus(); n.setSelectionRange(pos, pos); });
    bind(el, { back: onBack, region: r => { region = r; render(); }, pick: id => onPick(id) });
  };
  render();
}

// ---------- quick match ----------
function quickMatch() {
  teamPicker({
    title: 'Choose your team', onBack: home,
    onPick: mine => teamPicker({
      title: 'Choose the opponent', exclude: [mine], onBack: quickMatch,
      onPick: opp => matchSetup(mine, opp),
    }),
  });
}

function matchSetup(mineId, oppId, venue = 'home') {
  const S = api.settings;
  const mine = getTeam(mineId), opp = getTeam(oppId);
  const home = venue === 'home' ? mine : opp, away = venue === 'home' ? opp : mine;
  const opt = (key, val, label) => `<button class="chip ${S[key] === val ? 'on' : ''}" data-act="set" data-arg="${key}|${val}">${label}</button>`;
  const el = screen(`${topbar('Quick Match', true)}
    <div class="vs">
      <div>${teamBadge(home, 70)}<b>${esc(home.name)}</b><span class="stars">${stars(home.rating)}</span><small>HOME</small></div>
      <div class="v">v</div>
      <div>${teamBadge(away, 70)}<b>${esc(away.name)}</b><span class="stars">${stars(away.rating)}</span><small>AWAY</small></div>
    </div>
    <div class="panel slim">
      <div class="field"><label>You play</label><div class="chips"><button class="chip ${venue === 'home' ? 'on' : ''}" data-act="venue" data-arg="home">At home</button><button class="chip ${venue === 'away' ? 'on' : ''}" data-act="venue" data-arg="away">Away</button></div></div>
      <div class="field"><label>Half length</label><div class="chips">${opt('half', 2, '2 min')}${opt('half', 3, '3 min')}${opt('half', 4, '4 min')}${opt('half', 6, '6 min')}</div></div>
      <div class="field"><label>Difficulty</label><div class="chips">${opt('difficulty', 0, 'Easy')}${opt('difficulty', 1, 'Normal')}${opt('difficulty', 2, 'Hard')}</div></div>
    </div>
    <button class="big" data-act="go">Kick off</button>`);
  bind(el, {
    back: quickMatch,
    venue: v => matchSetup(mineId, oppId, v),
    set: arg => { const [k, v] = arg.split('|'); S[k] = +v; api.saveSettings(); matchSetup(mineId, oppId, venue); },
    go: () => api.startMatch({ home, away, userSide: venue === 'home' ? 0 : 1, title: 'Quick Match', onEnd: () => matchSetup(mineId, oppId, venue) }),
  });
}

// ---------- simulation ----------
function poisson(l) { let k = 0, p = 1; const L = Math.exp(-l); do { k++; p *= Math.random(); } while (p > L && k < 12); return k - 1; }
function simMatch(hId, aId, needWinner) {
  const h = getTeam(hId), a = getTeam(aId);
  const ra = h ? h.rating : 70, rb = a ? a.rating : 70;
  const hs = poisson(1.45 * Math.exp((ra - rb) / 18)), as = poisson(1.15 * Math.exp((rb - ra) / 18));
  let pens = null;
  if (needWinner && hs === as) { let x = 0, y = 0; for (let i = 0; i < 5; i++) { x += Math.random() < 0.76; y += Math.random() < 0.76; } while (x === y) { x += Math.random() < 0.76; y += Math.random() < 0.76; } pens = [x, y]; }
  return { hs, as, pens };
}
const nameOf = id => { const t = getTeam(id); return t ? t.name : 'Unknown'; };
const shortOf = id => { const t = getTeam(id); return t ? t.short : '???'; };

// ---------- cup ----------
const ROUND_NAMES = ['Round of 16', 'Quarter-final', 'Semi-final', 'Final'];
function cupMenu() {
  const cup = loadCup();
  if (cup && !cup.done) return cupScreen();
  teamPicker({
    title: 'Cup: choose your team', onBack: home, onPick: id => {
      const others = shuffle(CLUBS.map(c => c.id).filter(c => c !== id)).slice(0, 15);
      const teams = shuffle([id, ...others]);
      const r0 = []; for (let i = 0; i < 16; i += 2) r0.push({ h: teams[i], a: teams[i + 1] });
      saveCup({ user: id, rounds: [r0], round: 0, done: false, out: false });
      cupScreen();
    },
  });
}

function cupScreen() {
  const cup = loadCup();
  const r = cup.round, matches = cup.rounds[r] || [];
  const mine = matches.find(m => m.h === cup.user || m.a === cup.user);
  const row = m => {
    const played = m.hs !== undefined;
    const w = played ? (m.hs > m.as || (m.pens && m.pens[0] > m.pens[1]) ? 'h' : 'a') : '';
    return `<div class="fx ${m.h === cup.user || m.a === cup.user ? 'me' : ''}"><span class="${w === 'h' ? 'win' : ''}">${esc(nameOf(m.h))}</span><b>${played ? `${m.hs}-${m.as}${m.pens ? `<small> (${m.pens[0]}-${m.pens[1]}p)</small>` : ''}` : 'v'}</b><span class="${w === 'a' ? 'win' : ''}">${esc(nameOf(m.a))}</span></div>`;
  };
  const history = cup.rounds.slice(0, r).map((rm, i) => `<details><summary>${ROUND_NAMES[i]}</summary>${rm.map(row).join('')}</details>`).reverse().join('');
  let head;
  if (cup.done) {
    const champ = cup.champion;
    head = `<div class="banner-card ${champ === cup.user ? 'gold' : ''}"><b>${champ === cup.user ? '🏆 CUP WINNERS!' : 'Cup over'}</b><span>${champ === cup.user ? `${esc(nameOf(champ))} lift the cup.` : `${esc(nameOf(champ))} won the cup.`}</span></div>`;
  } else if (mine) {
    const opp = mine.h === cup.user ? mine.a : mine.h;
    head = `<div class="banner-card"><b>${ROUND_NAMES[r]}</b><span>${mine.h === cup.user ? 'Home' : 'Away'} v ${esc(nameOf(opp))}</span></div>`;
  }
  const el = screen(`${topbar('Cup', true)}${head || ''}
    ${!cup.done && mine ? '<button class="big" data-act="play">Play match</button>' : ''}
    ${cup.done ? '<button class="big" data-act="new">New cup</button>' : ''}
    <div class="panel"><h3>${cup.done ? 'Final' : ROUND_NAMES[r]}</h3>${(cup.done ? cup.rounds[cup.rounds.length - 1] : matches).map(row).join('')}${history}</div>
    ${!cup.done ? '<button class="ghost danger" data-act="abandon">Abandon cup</button>' : ''}`);
  bind(el, {
    back: home,
    new: () => { clearCup(); cupMenu(); },
    abandon: () => { if (confirm('Abandon this cup run?')) { clearCup(); home(); } },
    play: () => {
      const home_ = getTeam(mine.h), away = getTeam(mine.a);
      if (!home_ || !away) { toast('One of these teams has been deleted. Start a new cup.'); return; }
      api.startMatch({
        home: home_, away, userSide: mine.h === cup.user ? 0 : 1, needWinner: true, forfeitOnQuit: true, title: 'Cup · ' + ROUND_NAMES[r],
        onEnd: res => { cupRecord(res); cupScreen(); },
      });
    },
  });
}

function cupRecord(res) {
  const cup = loadCup(); const r = cup.round;
  for (const m of cup.rounds[r]) {
    if (m.h === cup.user || m.a === cup.user) { m.hs = res.goals[0]; m.as = res.goals[1]; m.pens = res.pens; }
    else Object.assign(m, simMatch(m.h, m.a, true));
  }
  const winners = cup.rounds[r].map(m => (m.hs > m.as || (m.hs === m.as && m.pens && m.pens[0] > m.pens[1])) ? m.h : m.a);
  if (!winners.includes(cup.user)) cup.out = true;
  // if knocked out, play the rest of the cup out quickly
  let w = winners, rr = r;
  while (true) {
    if (w.length === 1) { cup.done = true; cup.champion = w[0]; cup.round = rr; break; }
    const next = []; for (let i = 0; i < w.length; i += 2) next.push({ h: w[i], a: w[i + 1] });
    cup.rounds.push(next); rr++;
    if (!cup.out) { cup.round = rr; break; }
    for (const m of next) Object.assign(m, simMatch(m.h, m.a, true));
    w = next.map(m => (m.hs > m.as || (m.hs === m.as && m.pens && m.pens[0] > m.pens[1])) ? m.h : m.a);
  }
  if (cup.out && !cup.done) cup.done = true;
  saveCup(cup);
}

// ---------- league ----------
function leagueMenu() {
  const lg = loadLeague();
  if (lg && !lg.done) return leagueScreen();
  teamPicker({
    title: 'Season: choose your club', onBack: home,
    onPick: id => leagueSetup(id),
  });
}

function leagueSetup(id, size = 12, double = false, pool = 'all') {
  const t = getTeam(id);
  const ch = (k, v, label, cur) => `<button class="chip ${cur === v ? 'on' : ''}" data-act="${k}" data-arg="${v}">${label}</button>`;
  const el = screen(`${topbar('New season', true)}
    <div class="vs one">${teamBadge(t, 70)}<b>${esc(t.name)}</b></div>
    <div class="panel slim">
      <div class="field"><label>League size</label><div class="chips">${ch('size', 8, '8 teams', size)}${ch('size', 12, '12 teams', size)}${ch('size', 20, '20 teams', size)}</div></div>
      <div class="field"><label>Fixtures</label><div class="chips">${ch('dbl', 0, 'Play each once', double ? 1 : 0)}${ch('dbl', 1, 'Home and away', double ? 1 : 0)}</div></div>
      <div class="field"><label>Rivals from</label><div class="chips">${ch('pool', 'all', 'All of the UK', pool)}${ch('pool', 'near', 'Nearby first', pool)}${ch('pool', 'top', 'The big clubs', pool)}</div></div>
      <p class="note">${(size - 1) * (double ? 2 : 1)} matches.</p>
    </div>
    <button class="big" data-act="go">Start season</button>`);
  bind(el, {
    back: () => leagueMenu(),
    size: v => leagueSetup(id, +v, double, pool), dbl: v => leagueSetup(id, size, v === '1', pool), pool: v => leagueSetup(id, size, double, v),
    go: () => {
      let cand = CLUBS.filter(c => c.id !== id);
      if (pool === 'near' && t.region && REGIONS.includes(t.region)) cand = [...shuffle(cand.filter(c => c.region === t.region)), ...shuffle(cand.filter(c => c.region !== t.region))];
      else if (pool === 'top') cand = [...cand].sort((a, b) => b.rating - a.rating);
      else cand = shuffle(cand);
      const teams = shuffle([id, ...cand.slice(0, size - 1).map(c => c.id)]);
      saveLeague({ user: id, teams, days: roundRobin(teams, double), day: 0, done: false });
      leagueScreen();
    },
  });
}

function roundRobin(ids, double) {
  const t = [...ids]; if (t.length % 2) t.push(null);
  const n = t.length, days = [];
  for (let r = 0; r < n - 1; r++) {
    const day = [];
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      if (a && b) day.push(r % 2 ? { h: b, a } : { h: a, a: b });
    }
    days.push(day);
    t.splice(1, 0, t.pop());
  }
  if (double) days.push(...days.map(d => d.map(m => ({ h: m.a, a: m.h }))));
  return days;
}

function table(lg) {
  const T = {}; for (const id of lg.teams) T[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  for (const day of lg.days) for (const m of day) {
    if (m.hs === undefined) continue;
    const H = T[m.h], A = T[m.a];
    H.p++; A.p++; H.gf += m.hs; H.ga += m.as; A.gf += m.as; A.ga += m.hs;
    if (m.hs > m.as) { H.w++; A.l++; H.pts += 3; } else if (m.hs < m.as) { A.w++; H.l++; A.pts += 3; } else { H.d++; A.d++; H.pts++; A.pts++; }
  }
  return Object.values(T).sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || nameOf(a.id).localeCompare(nameOf(b.id)));
}

function leagueScreen(tab = 'table') {
  const lg = loadLeague();
  const tb = table(lg);
  const pos = tb.findIndex(r => r.id === lg.user) + 1;
  const day = lg.days[lg.day];
  const mine = day && day.find(m => m.h === lg.user || m.a === lg.user);
  const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
  let head;
  if (lg.done) head = `<div class="banner-card ${pos === 1 ? 'gold' : ''}"><b>${pos === 1 ? '🏆 CHAMPIONS!' : 'Season over'}</b><span>You finished ${ord(pos)} of ${lg.teams.length}.</span></div>`;
  else if (mine) { const opp = mine.h === lg.user ? mine.a : mine.h; head = `<div class="banner-card"><b>Matchday ${lg.day + 1} of ${lg.days.length}</b><span>${mine.h === lg.user ? 'Home' : 'Away'} v ${esc(nameOf(opp))} · you're ${ord(pos)}</span></div>`; }
  const tableHTML = `<table class="tbl"><tr><th></th><th class="l">Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr>${tb.map((r, i) => `<tr class="${r.id === lg.user ? 'me' : ''}"><td>${i + 1}</td><td class="l">${esc(nameOf(r.id))}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td><b>${r.pts}</b></td></tr>`).join('')}</table>`;
  const fixHTML = lg.days.map((d, i) => `<details ${i === lg.day ? 'open' : ''}><summary>Matchday ${i + 1}</summary>${d.map(m => `<div class="fx ${m.h === lg.user || m.a === lg.user ? 'me' : ''}"><span>${esc(nameOf(m.h))}</span><b>${m.hs !== undefined ? `${m.hs}-${m.as}` : 'v'}</b><span>${esc(nameOf(m.a))}</span></div>`).join('')}</details>`).join('');
  const el = screen(`${topbar('League Season', true)}${head}
    ${!lg.done ? '<div class="row center"><button class="big" data-act="play">Play match</button><button class="ghost" data-act="sim">Simulate it</button></div>' : '<button class="big" data-act="new">New season</button>'}
    <div class="chips tabs"><button class="chip ${tab === 'table' ? 'on' : ''}" data-act="tab" data-arg="table">Table</button><button class="chip ${tab === 'fix' ? 'on' : ''}" data-act="tab" data-arg="fix">Fixtures</button></div>
    <div class="panel">${tab === 'table' ? tableHTML : fixHTML}</div>
    ${!lg.done ? '<button class="ghost danger" data-act="abandon">Abandon season</button>' : ''}`);
  bind(el, {
    back: home, tab: t => leagueScreen(t),
    new: () => { clearLeague(); leagueMenu(); },
    abandon: () => { if (confirm('Abandon this season?')) { clearLeague(); home(); } },
    sim: () => { leagueRecord(simMatch(mine.h, mine.a, false)); leagueScreen(); },
    play: () => {
      if (!getTeam(mine.h) || !getTeam(mine.a)) { toast('One of these teams has been deleted. Start a new season.'); return; }
      api.startMatch({
        home: getTeam(mine.h), away: getTeam(mine.a), userSide: mine.h === lg.user ? 0 : 1, forfeitOnQuit: true, title: `Matchday ${lg.day + 1}`,
        onEnd: res => { leagueRecord({ hs: res.goals[0], as: res.goals[1] }); leagueScreen(); },
      });
    },
  });
}

function leagueRecord(res) {
  const lg = loadLeague();
  for (const m of lg.days[lg.day]) {
    if (m.h === lg.user || m.a === lg.user) { m.hs = res.hs; m.as = res.as; }
    else { const r = simMatch(m.h, m.a, false); m.hs = r.hs; m.as = r.as; }
  }
  lg.day++;
  if (lg.day >= lg.days.length) lg.done = true;
  saveLeague(lg);
}

// ---------- team creator ----------
function creatorList() {
  const mine = customTeams();
  const el = screen(`${topbar('Team Creator', true)}
    <div class="row center"><button class="big" data-act="new">+ New team</button><button class="ghost" data-act="import">Import a code</button></div>
    <div class="grid">${mine.map(t => `<button class="team" data-act="edit" data-arg="${t.id}">${badgeSVG(t.badge, 46)}<b>${esc(t.name)}</b><span class="stars">${stars(teamRating(t))}</span></button>`).join('') || '<p class="note">You haven\'t made a team yet. Start one from scratch or copy a real club.</p>'}</div>`);
  bind(el, {
    back: home,
    new: () => editor(newCustomTeam(), true),
    edit: id => editor(JSON.parse(JSON.stringify(customTeams().find(t => t.id === id))), false),
    import: () => {
      const m = modal(`<h3>Import a team</h3><p class="note">Paste the code a mate sent you.</p><textarea rows="5" placeholder="TK1Z..."></textarea><div class="row center"><button class="big" data-act="ok">Import</button><button class="ghost" data-act="no">Cancel</button></div>`);
      bind(m, {
        no: () => m.close(),
        ok: async () => {
          try { const t = await importCode(m.querySelector('textarea').value); saveCustomTeam(t); m.close(); toast(`${t.name} added`); creatorList(); }
          catch (e) { toast(e.message || 'That code did not work'); }
        },
      });
    },
  });
}

let ed = null, edTab = 'club', edKit = 'home', edPlayer = 0, edIsNew = false, edDirty = false, swapSel = null;

function editor(team, isNew) { ed = team; edIsNew = isNew; edTab = 'club'; edKit = 'home'; edPlayer = 0; edDirty = isNew; swapSel = null; renderEditor(); }

function renderEditor() {
  const tabs = [['club', 'Club'], ['kits', 'Kits'], ['squad', 'Squad'], ['tactics', 'Tactics']];
  const el = screen(`${topbar(esc(ed.name || 'New team'), true)}
    <div class="chips tabs">${tabs.map(([k, l]) => `<button class="chip ${edTab === k ? 'on' : ''}" data-act="tab" data-arg="${k}">${l}</button>`).join('')}</div>
    <div class="editor ${edTab}">${edTab === 'club' ? clubTab() : edTab === 'kits' ? kitsTab() : edTab === 'squad' ? squadTab() : tacticsTab()}</div>
    <div class="savebar"><button class="big" data-act="save">Save team</button><button class="ghost" data-act="share">Share code</button>${!edIsNew ? '<button class="ghost danger" data-act="del">Delete</button>' : ''}</div>`, 'editor-screen');
  bind(el, {
    back: () => { if (edDirty && !confirm('Leave without saving?')) return; stopPreview(); creatorList(); },
    tab: t => { edTab = t; swapSel = null; renderEditor(); },
    save: () => { if (!ed.name.trim()) { toast('Give your team a name'); return; } ed.rating = teamRating(ed); saveCustomTeam(ed); edIsNew = false; edDirty = false; toast('Team saved'); renderEditor(); },
    share: async () => {
      const code = await exportCode(ed);
      const m = modal(`<h3>Share ${esc(ed.name)}</h3><p class="note">Send this code to a mate. They paste it into Team Creator › Import.</p><textarea rows="6" readonly>${code}</textarea><div class="row center"><button class="big" data-act="copy">Copy</button><button class="ghost" data-act="no">Close</button></div>`);
      bind(m, { no: () => m.close(), copy: async () => { try { await navigator.clipboard.writeText(code); toast('Copied'); } catch { m.querySelector('textarea').select(); document.execCommand('copy'); toast('Copied'); } } });
    },
    del: () => { if (confirm(`Delete ${ed.name}?`)) { deleteCustomTeam(ed.id); stopPreview(); creatorList(); } },
    ...editorHandlers(),
  });
  // text inputs
  el.querySelectorAll('[data-field]').forEach(inp => inp.addEventListener('input', () => {
    const f = inp.dataset.field; let v = inp.value;
    if (f.startsWith('col:')) return;
    edDirty = true;
    if (f === 'short' || f === 'badgeText') v = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    if (f === 'name') { ed.name = v.slice(0, 26); el.querySelector('.topbar h1').textContent = ed.name || 'New team'; }
    else if (f === 'short') { if (ed.badge.text === ed.short) { ed.badge.text = v; const bt = el.querySelector('[data-field=badgeText]'); if (bt) bt.value = v; el.querySelector('.badgePrev').innerHTML = badgeSVG(ed.badge, 90); } ed.short = v; inp.value = v; }
    else if (f === 'city') ed.city = v.slice(0, 24);
    else if (f === 'badgeText') { ed.badge.text = v; inp.value = v; el.querySelector('.badgePrev').innerHTML = badgeSVG(ed.badge, 90); }
    else if (f === 'first' || f === 'last') ed.squad[edPlayer][f] = v.slice(0, 16);
    else if (f === 'num') ed.squad[edPlayer].num = Math.max(1, Math.min(99, parseInt(v, 10) || 1));
    else if (f.startsWith('stat:')) {
      const k = f.slice(5), p = ed.squad[edPlayer];
      const others = squadPoints(ed.squad) - p.stats[k];
      const max = Math.min(STAT_MAX, SQUAD_BUDGET - others);
      p.stats[k] = Math.max(STAT_MIN, Math.min(max, +v));
      inp.value = p.stats[k];
      inp.parentElement.querySelector('output').textContent = p.stats[k];
      el.querySelector('.budget').innerHTML = budgetHTML();
      el.querySelector('.ovr').textContent = ovr(p);
    }
  }));
  el.querySelectorAll('input[type=color]').forEach(inp => inp.addEventListener('change', () => setColour(inp.dataset.field.slice(4), inp.value)));
  el.querySelectorAll('select[data-pick]').forEach(s => s.addEventListener('change', () => {
    if (s.dataset.pick === 'pos') { ed.squad[edPlayer].pos = s.value; edDirty = true; renderEditor(); }
    if (s.dataset.pick === 'copy' && s.value) {
      const c = clubTeam(s.value);
      ed.kits = JSON.parse(JSON.stringify(c.kits)); ed.squad = JSON.parse(JSON.stringify(c.squad)); ed.formation = c.formation; ed.lineup = [...c.lineup];
      ed.name = c.name; ed.short = c.short; ed.badge.c1 = c.kits.home.c1; ed.badge.c2 = c.kits.home.c2 === c.kits.home.c1 ? '#ffffff' : c.kits.home.c2; ed.badge.text = c.short;
      edDirty = true; toast(`Copied ${c.name}. Now make it yours.`); renderEditor();
    }
  }));
  if (edTab === 'kits' || edTab === 'squad') startPreview(el.querySelector('.preview canvas')); else stopPreview();
  // drag to swap on the tactics board
  if (edTab === 'tactics') {
    let from = null;
    el.querySelectorAll('[data-slot]').forEach(s => {
      s.addEventListener('pointerdown', e => { from = s.dataset.slot; s.classList.add('lift'); e.preventDefault(); });
    });
    const up = e => {
      if (from === null) return;
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]');
      const f = from; from = null;
      el.querySelectorAll('.lift').forEach(x => x.classList.remove('lift'));
      if (!t) return;
      if (t.dataset.slot === f) { // a tap: tap-to-swap
        if (swapSel === null) { swapSel = f; t.classList.add('sel'); return; }
        doSwap(swapSel, f); swapSel = null; return;
      }
      doSwap(f, t.dataset.slot);
    };
    el.addEventListener('pointerup', up);
  }
}

function doSwap(a, b) {
  // slot ids: "s3" (starting slot 3) or "b12" (squad index on the bench)
  if (a === b) { renderEditor(); return; }
  const get = id => id[0] === 's' ? ed.lineup[+id.slice(1)] : +id.slice(1);
  const ia = get(a), ib = get(b);
  const setSlot = (id, v) => { if (id[0] === 's') ed.lineup[+id.slice(1)] = v; };
  if (a[0] === 's' && b[0] === 's') { setSlot(a, ib); setSlot(b, ia); }
  else if (a[0] === 's') setSlot(a, ib);
  else if (b[0] === 's') setSlot(b, ia);
  edDirty = true; renderEditor();
}

function ovr(p) {
  const s = p.stats;
  return Math.round(p.pos === 'GK' ? s.gk : p.pos === 'DEF' ? (s.def * 2 + s.pac + s.pas) / 4 : p.pos === 'MID' ? (s.pas * 2 + s.pac + s.sho + s.def) / 5 : (s.sho * 2 + s.pac + s.pas) / 4);
}
function budgetHTML() { const used = squadPoints(ed.squad); return `Squad points left: <b class="${SQUAD_BUDGET - used < 0 ? 'neg' : ''}">${SQUAD_BUDGET - used}</b>`; }

function swatches(target, current) {
  return `<div class="swatches">${PALETTE.map(c => `<button class="sw ${c.toLowerCase() === (current || '').toLowerCase() ? 'on' : ''}" style="background:${c}" data-act="colour" data-arg="${target}|${c}"></button>`).join('')}<label class="sw custom" title="Any colour"><input type="color" data-field="col:${target}" value="${current}">+</label></div>`;
}

function setColour(target, c) {
  edDirty = true;
  const [obj, key] = target.split('.');
  if (obj === 'badge') ed.badge[key] = c; else ed.kits[obj][key] = c;
  renderEditor();
}

function clubTab() {
  const b = ed.badge;
  return `<div class="cols">
    <div class="panel">
      <div class="field"><label>Team name</label><input data-field="name" maxlength="26" value="${esc(ed.name)}"></div>
      <div class="field two"><div><label>Short name (3)</label><input data-field="short" maxlength="3" value="${esc(ed.short)}"></div><div><label>Home city</label><input data-field="city" maxlength="24" value="${esc(ed.city || '')}"></div></div>
      <div class="field"><label>Start from a real club (copies kits and squad)</label><select data-pick="copy"><option value="">Choose a club…</option>${CLUBS.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
    </div>
    <div class="panel">
      <div class="badgeRow"><div class="badgePrev">${badgeSVG(b, 90)}</div><div class="field"><label>Badge letters</label><input data-field="badgeText" maxlength="3" value="${esc(b.text)}"></div></div>
      <div class="field"><label>Shape</label><div class="chips">${['Shield', 'Round', 'Diamond', 'Crest'].map((s, i) => `<button class="chip ${b.shape === i ? 'on' : ''}" data-act="badgeShape" data-arg="${i}">${s}</button>`).join('')}</div></div>
      <div class="field"><label>Badge colour</label>${swatches('badge.c1', b.c1)}</div>
      <div class="field"><label>Trim colour</label>${swatches('badge.c2', b.c2)}</div>
    </div></div>`;
}

function kitsTab() {
  const k = ed.kits[edKit];
  return `<div class="cols">
    <div class="preview"><canvas></canvas><div class="kitpick">${['home', 'away', 'gk'].map(x => `<button class="chip ${edKit === x ? 'on' : ''}" data-act="kit" data-arg="${x}">${shirtSVG(ed.kits[x], 26)} ${x === 'gk' ? 'Keeper' : x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div></div>
    <div class="panel">
      <div class="field"><label>Pattern</label><div class="chips">${PATTERNS.map(p => `<button class="chip ${k.pattern === p ? 'on' : ''}" data-act="pattern" data-arg="${p}">${shirtSVG({ ...k, pattern: p }, 22)} ${p[0].toUpperCase() + p.slice(1)}</button>`).join('')}</div></div>
      <div class="field"><label>Shirt</label>${swatches(edKit + '.c1', k.c1)}</div>
      <div class="field"><label>Second colour</label>${swatches(edKit + '.c2', k.c2)}</div>
      <div class="field"><label>Shorts</label>${swatches(edKit + '.shorts', k.shorts)}</div>
      <div class="field"><label>Socks</label>${swatches(edKit + '.socks', k.socks)}</div>
    </div></div>`;
}

function squadTab() {
  const p = ed.squad[edPlayer];
  const starters = new Set(ed.lineup);
  const list = ed.squad.map((q, i) => `<button class="prow ${i === edPlayer ? 'on' : ''} ${starters.has(i) ? '' : 'sub'}" data-act="player" data-arg="${i}"><span class="num">${q.num}</span><span class="pn">${esc(q.first[0] || '')}. ${esc(q.last)}</span><span class="pos ${q.pos}">${q.pos}</span><span class="o">${ovr(q)}</span></button>`).join('');
  const opts = (key, arr, cur) => `<div class="chips">${arr.map((n, i) => `<button class="chip ${cur === i ? 'on' : ''}" data-act="look" data-arg="${key}|${i}">${n}</button>`).join('')}</div>`;
  const colSw = (key, arr, cur) => `<div class="swatches">${arr.map((c, i) => `<button class="sw ${cur === i ? 'on' : ''}" style="background:${c}" data-act="look" data-arg="${key}|${i}"></button>`).join('')}</div>`;
  return `<div class="cols three">
    <div class="panel plist"><div class="row"><button class="ghost" data-act="randSquad">🎲 Whole squad</button></div>${list}</div>
    <div class="preview"><canvas></canvas><div class="pcard"><b class="ovr">${ovr(p)}</b><span>${esc(p.first)} ${esc(p.last)}</span></div></div>
    <div class="panel">
      <div class="field two"><div><label>First name</label><input data-field="first" maxlength="16" value="${esc(p.first)}"></div><div><label>Last name</label><input data-field="last" maxlength="16" value="${esc(p.last)}"></div></div>
      <div class="field two"><div><label>Number</label><input data-field="num" type="number" min="1" max="99" value="${p.num}"></div><div><label>Position</label><select data-pick="pos">${POSITIONS.map(x => `<option ${p.pos === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
      <div class="row"><button class="ghost" data-act="randPlayer">🎲 Randomise player</button><button class="ghost" data-act="randName">🎲 Name</button><button class="ghost" data-act="randLook">🎲 Look</button></div>
      <div class="field"><label>Skin tone</label>${colSw('skin', SKINS, p.skin)}</div>
      <div class="field"><label>Hair</label>${opts('hair', HAIR_STYLES, p.hair)}</div>
      <div class="field"><label>Hair colour</label>${colSw('hairCol', HAIR_COLS, p.hairCol)}</div>
      <div class="field"><label>Beard</label>${opts('beard', BEARDS, p.beard)}</div>
      <div class="field"><label>Height and build</label>${opts('build', BUILDS, p.build)}</div>
      <div class="field"><label>Boots</label>${colSw('boots', BOOTS, p.boots)}</div>
      <div class="field"><label>Stats</label><p class="budget">${budgetHTML()}</p>
        ${STAT_KEYS.map(k => `<div class="stat"><span>${STAT_NAMES[k]}</span><input type="range" min="${STAT_MIN}" max="${STAT_MAX}" value="${p.stats[k]}" data-field="stat:${k}"><output>${p.stats[k]}</output></div>`).join('')}
      </div>
    </div></div>`;
}

function tacticsTab() {
  const slots = FORMATIONS[ed.formation];
  const starters = new Set(ed.lineup);
  const bench = ed.squad.map((p, i) => i).filter(i => !starters.has(i));
  const chip = (id, i) => { const p = ed.squad[i]; return `<span class="slotname">${p.num} ${esc(p.last)}</span><span class="pos ${p.pos}">${p.pos}</span>`; };
  return `<div class="cols">
    <div class="panel">
      <div class="field"><label>Formation</label><div class="chips">${Object.keys(FORMATIONS).map(f => `<button class="chip ${ed.formation === f ? 'on' : ''}" data-act="formation" data-arg="${f}">${f}</button>`).join('')}</div></div>
      <p class="note">Drag a player onto another to swap them, or tap one then tap another. Drag bench players onto the pitch. A red outline means a player is out of position.</p>
      <div class="row"><button class="ghost" data-act="autopick">Best XI for me</button></div>
      <h3>Bench</h3><div class="bench">${bench.map(i => `<div class="slot ${swapSel === 'b' + i ? 'sel' : ''}" data-slot="b${i}">${chip('b' + i, i)}</div>`).join('')}</div>
    </div>
    <div class="pitchboard">${slots.map((s, k) => {
      const left = (s.x + 1) / 1.3 * 84 + 8, top = (s.z + 1) / 2 * 80 + 10;
      const p = ed.squad[ed.lineup[k]];
      return `<div class="slot onpitch ${s.r} ${p.pos !== s.r ? 'off' : ''} ${swapSel === 's' + k ? 'sel' : ''}" data-slot="s${k}" style="left:${left}%;top:${top}%"><span class="slotname">${p.num} ${esc(p.last)}</span></div>`;
    }).join('')}</div></div>`;
}

function editorHandlers() {
  return {
    badgeShape: i => { ed.badge.shape = +i; edDirty = true; renderEditor(); },
    colour: arg => { const [t, c] = arg.split('|'); setColour(t, c); },
    kit: k => { edKit = k; renderEditor(); },
    pattern: p => { ed.kits[edKit].pattern = p; edDirty = true; renderEditor(); },
    player: i => { edPlayer = +i; renderEditor(); },
    look: arg => { const [k, v] = arg.split('|'); ed.squad[edPlayer][k] = +v; edDirty = true; renderEditor(); },
    randPlayer: () => {
      const old = ed.squad[edPlayer];
      const others = squadPoints(ed.squad) - squadPoints([old]);
      let p, n = 0;
      do { p = randomPlayer(old.pos, 74 - n * 2, old.num); n++; } while (others + squadPoints([p]) > SQUAD_BUDGET && n < 20);
      ed.squad[edPlayer] = p; edDirty = true; renderEditor();
    },
    randName: () => { Object.assign(ed.squad[edPlayer], randomName()); edDirty = true; renderEditor(); },
    randLook: () => { Object.assign(ed.squad[edPlayer], randomLook()); edDirty = true; renderEditor(); },
    randSquad: () => {
      if (!confirm('Replace every player with new random ones?')) return;
      ed.squad = ed.squad.map(p => randomPlayer(p.pos, 70, p.num)); ed.lineup = autoLineup(ed.squad, ed.formation); edDirty = true; renderEditor();
    },
    formation: f => { ed.formation = f; ed.lineup = autoLineup(ed.squad, f); edDirty = true; renderEditor(); },
    autopick: () => { ed.lineup = autoLineup(ed.squad, ed.formation); edDirty = true; renderEditor(); },
  };
}

// ---------- 3D preview in the creator ----------
let pv = null;
function startPreview(canvas) {
  if (!canvas) return;
  if (!pv) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight('#ffffff', '#445544', 1.4));
    const d = new THREE.DirectionalLight('#ffffff', 1.4); d.position.set(2, 4, 3); s.add(d);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50); cam.position.set(0, 1.15, 4.6); cam.lookAt(0, 0.92, 0);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 24), new THREE.MeshLambertMaterial({ color: '#2f7d32' })); disc.position.y = -0.03; s.add(disc);
    pv = { r, s, cam, obj: null, key: '', run: false, t: 0 };
  }
  // swap the renderer's canvas into place
  canvas.replaceWith(pv.r.domElement);
  const host = pv.r.domElement.parentElement;
  const size = () => { const w = Math.min(host.clientWidth || 200, 420), h = Math.max(220, Math.min(w * 1.25, 320)); pv.r.setPixelRatio(Math.min(2, devicePixelRatio)); pv.r.setSize(w, h); pv.cam.aspect = w / h; pv.cam.updateProjectionMatrix(); };
  size();
  const p = edTab === 'squad' ? ed.squad[edPlayer] : { skin: 2, hair: 1, hairCol: 1, beard: 0, build: 1, boots: 0, num: 10 };
  const kit = edTab === 'kits' ? ed.kits[edKit] : (p.pos === 'GK' ? ed.kits.gk : ed.kits.home);
  const isGK = edTab === 'kits' ? edKit === 'gk' : p.pos === 'GK';
  const key = JSON.stringify([p, kit, isGK]);
  if (key !== pv.key) {
    if (pv.obj) pv.s.remove(pv.obj.root);
    pv.obj = makePlayer(p, kit, p.num || 10, isGK);
    pv.s.add(pv.obj.root); pv.key = key;
  }
  if (!pv.run) {
    pv.run = true;
    let last = performance.now();
    const loop = now => {
      if (!pv.run) return;
      requestAnimationFrame(loop);
      const dt = (now - last) / 1000; last = now; pv.t += dt;
      if (pv.obj) { pv.obj.root.rotation.y = pv.t * 0.7; pv.obj.armL.rotation.z = -0.1 - Math.sin(pv.t * 2) * 0.03; pv.obj.armR.rotation.z = 0.1 + Math.sin(pv.t * 2) * 0.03; }
      pv.r.render(pv.s, pv.cam);
    };
    requestAnimationFrame(loop);
  }
}
function stopPreview() { if (pv) pv.run = false; }

// ---------- entry ----------
export function initUI(a) {
  api = a; sound = a.sound; root = $('ui');
  title();
  return { home, title };
}
void makeKit;
