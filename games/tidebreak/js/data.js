// Tidebreak: towers, enemies, heroes, the twelve beaches, map generation and waves.

export const W = 24, H = 13, TILE = 2;

// ---------- towers ----------
// dmgType: phys (armour applies), magic, poison (ignores armour), fire (half armour, burns)
export const TOWERS = {
  archer: {
    name: 'Archer Post', cost: 60, range: 3.6, rate: 1.4, dmg: 14, type: 'phys', proj: 'arrow', speed: 24, air: true,
    desc: 'Quick, cheap arrows. Hits ships.', icon: '🏹',
    branches: [
      { id: 'fire', name: 'Fire Arrows', color: '#ff7b00', desc: 'Sets enemies alight. Burnt Drowned stay down.' },
      { id: 'longbow', name: 'Longbow Nest', color: '#2e9d4a', desc: 'Huge range and heavy hits on ships.' },
    ],
  },
  mage: {
    name: 'Mage Spire', cost: 90, range: 3.1, rate: 0.8, dmg: 20, type: 'magic', proj: 'orb', speed: 14, aoe: 1.0, air: true,
    desc: 'Magic blasts that hit a small area.', icon: '🔮',
    branches: [
      { id: 'frost', name: 'Frost', color: '#5ad1ff', desc: 'Bigger blasts that slow everything they hit.' },
      { id: 'storm', name: 'Storm', color: '#a66bff', desc: 'Lightning that chains through four enemies.' },
    ],
  },
  ballista: {
    name: 'Ballista', cost: 110, range: 5.0, rate: 0.45, dmg: 62, type: 'phys', proj: 'bolt', speed: 30, air: true,
    desc: 'Huge single hits. Long range. Great on ships and bosses.', icon: '🎯',
    branches: [
      { id: 'heavy', name: 'Heavy Bolts', color: '#d4a017', desc: 'Bolts punch through three enemies in a line.' },
      { id: 'harpoon', name: 'Harpoon', color: '#2f6fd1', desc: 'Triple damage to ships and bosses, and slows them.' },
    ],
  },
  cauldron: {
    name: "Alchemist's Cauldron", cost: 80, range: 3.0, rate: 0.5, dmg: 12, type: 'poison', proj: 'flask', speed: 9, pool: { r: 1.15, t: 3 },
    desc: 'Lobs potions that leave poison pools. Ignores armour.', icon: '⚗️',
    branches: [
      { id: 'plague', name: 'Plague Brew', color: '#7bd389', desc: 'Bigger, longer pools.' },
      { id: 'firepot', name: 'Firepot', color: '#ff5a1f', desc: 'Burning pools. Burnt Drowned stay down.' },
    ],
  },
  beam: {
    name: 'Lighthouse Beam', cost: 70, range: 2.6, rate: 4, dmg: 0, type: 'magic', aura: true, air: true,
    desc: 'Slows everything nearby and reveals invisible Wisps.', icon: '🔦',
    branches: [
      { id: 'searing', name: 'Searing Light', color: '#ffcf33', desc: 'The beam burns everything it touches.' },
      { id: 'dazzle', name: 'Dazzle', color: '#ff6ec7', desc: 'Flashes that stun everything nearby.' },
    ],
  },
};
export const TOWER_ORDER = ['archer', 'mage', 'ballista', 'cauldron', 'beam'];
export const LEVEL_MULT = [1, 1.6, 2.5];
export const LEVEL_RANGE = [0, 0.35, 0.7];
export const upgradeCost = (t, lv) => Math.round(TOWERS[t].cost * (lv === 1 ? 0.8 : 1.3));
export const WALLS = {
  wall_wood: { name: 'Driftwood Barricade', cost: 10, hp: 120, icon: '🪵', desc: 'Cheap. Blocks the path so enemies walk the long way.' },
  wall_stone: { name: 'Stone Wall', cost: 25, hp: 380, icon: '🧱', desc: 'Tougher, so Sea Trolls take longer to smash it.' },
};

// ---------- enemies ----------
export const ENEMIES = {
  goblin: { name: 'Goblin Corsair', hp: 30, speed: 1.35, gold: 5, armour: 0, lives: 1, hit: 6, scale: 1, desc: 'Fast and come in swarms.' },
  drowned: { name: 'Drowned Dead', hp: 62, speed: 0.8, gold: 6, armour: 0, lives: 1, hit: 9, scale: 1, revive: true, desc: 'Rise again unless you burn them.' },
  crab: { name: 'Crab Knight', hp: 95, speed: 0.85, gold: 9, armour: 0.5, lives: 1, hit: 12, scale: 1, desc: 'Armoured shells halve arrows and bolts. Poison and magic work well.' },
  siren: { name: 'Siren', hp: 75, speed: 1.0, gold: 10, armour: 0, lives: 1, hit: 0, scale: 1, charm: true, desc: 'Sings your heroes out of position.' },
  troll: { name: 'Sea Troll', hp: 380, speed: 0.55, gold: 18, armour: 0.25, lives: 3, hit: 30, scale: 1, smash: true, desc: 'Ignores your maze and smashes straight through barricades.' },
  wisp: { name: 'Wisp', hp: 55, speed: 1.25, gold: 8, armour: 0, lives: 1, hit: 8, scale: 1, invisible: true, desc: 'Invisible. Only a Lighthouse Beam can reveal them.' },
};

export const SHIP = { name: 'Ghost Ship', hp: 230, gold: 30, desc: 'Fires on your towers from the sea and knocks them out for a moment.' };
export const BOSSES = {
  kraken: { name: 'The Kraken', hp: 2600, gold: 200, desc: 'Tentacles grab and stun towers. Kill it before it drags the lighthouse down.' },
  lich: { name: 'The Lich Admiral', hp: 2400, gold: 220, desc: 'His ghost galleon keeps raising Drowned on the beach.' },
  dragon: { name: 'The Sea Dragon', hp: 4800, gold: 300, desc: 'Flies straight for the lighthouse, burning towers below.' },
};

// ---------- heroes ----------
export const HEROES = {
  knight: { name: 'Sir Brannoc', role: 'Knight', hp: 260, dmg: 16, rate: 1.0, range: 1.0, block: 3, type: 'phys', unlock: 0, color: '#9aa0a8',
    ability: { id: 'rally', name: 'Rally', cd: 24, desc: 'Draws every enemy nearby to him and halves damage for 6 seconds.' } },
  ranger: { name: 'Wren', role: 'Ranger', hp: 140, dmg: 14, rate: 1.3, range: 4.3, block: 0, type: 'phys', unlock: 1, color: '#4a7a3f', air: true,
    ability: { id: 'volley', name: 'Volley', cd: 18, target: true, desc: 'Rains arrows on a spot you choose.' } },
  cleric: { name: 'Sister Maren', role: 'Cleric', hp: 160, dmg: 9, rate: 0.8, range: 3.0, block: 0, type: 'magic', unlock: 4, color: '#efe9d8', air: true, heal: 12,
    ability: { id: 'blessing', name: 'Blessing', cd: 30, desc: 'Heals every hero and barricade, and wakes fallen heroes.' } },
  dwarf: { name: 'Thorin Saltbeard', role: 'Engineer', hp: 230, dmg: 20, rate: 0.9, range: 1.0, block: 2, type: 'phys', unlock: 8, color: '#7a4b2a', repair: 10,
    ability: { id: 'bombard', name: 'Bombard', cd: 22, target: true, desc: 'A powder keg that blasts a spot you choose.' } },
};
export const HERO_ORDER = ['knight', 'ranger', 'cleric', 'dwarf'];
export const heroLevel = xp => Math.min(10, 1 + Math.floor((xp || 0) / 120));

// ---------- the twelve beaches ----------
export const ISLANDS = [
  { id: 'sunny', name: 'Sunny Sands', sub: 'Island I', sand: '#e9cf94', grass: '#79b84f', rock: '#9a9a92', water: '#1fb5c9', deep: '#0d7fa6', sky: '#9fd8f5', fog: '#bfe6f7', tree: 'palm', light: 1.0, night: 0 },
  { id: 'misty', name: 'The Misty Wrecks', sub: 'Island II', sand: '#c9bfa6', grass: '#5f7d4e', rock: '#7d7f82', water: '#3e8a91', deep: '#24525e', sky: '#8d9aa3', fog: '#9aa6ad', tree: 'palm', light: 0.8, night: 0.4, wrecks: true },
  { id: 'frozen', name: 'The Frozen Fjord', sub: 'Island III', sand: '#dfe8ef', grass: '#b7cbd6', rock: '#8b97a3', water: '#2a6f9e', deep: '#173f63', sky: '#1d2b4a', fog: '#2c3d5e', tree: 'pine', light: 0.65, night: 1 },
];

export const LEVELS = [
  { name: 'Gull Bay', island: 0, waves: 6, gold: 300, pool: ['goblin'], newE: 'goblin', ships: false, ridges: 1, bars: 1 },
  { name: 'Shell Cove', island: 0, waves: 7, gold: 310, pool: ['goblin', 'crab'], newE: 'crab', ships: false, ridges: 2, bars: 2 },
  { name: "Smuggler's Steps", island: 0, waves: 8, gold: 320, pool: ['goblin', 'crab'], ships: true, newE: 'ship', ridges: 2, bars: 2 },
  { name: 'Kraken Point', island: 0, waves: 8, gold: 340, pool: ['goblin', 'crab'], ships: true, boss: 'kraken', ridges: 2, bars: 2 },
  { name: 'Fogmoor Strand', island: 1, waves: 8, gold: 340, pool: ['goblin', 'drowned', 'crab'], newE: 'drowned', ships: true, ridges: 2, bars: 2 },
  { name: "Wreckers' Reach", island: 1, waves: 9, gold: 350, pool: ['goblin', 'drowned', 'crab'], ships: true, ridges: 3, bars: 3, newE: 'wall_stone' },
  { name: 'Siren Rocks', island: 1, waves: 9, gold: 360, pool: ['goblin', 'drowned', 'crab', 'siren'], newE: 'siren', ships: true, ridges: 3, bars: 2 },
  { name: 'Graveyard of Ships', island: 1, waves: 10, gold: 380, pool: ['drowned', 'crab', 'siren', 'goblin'], ships: true, boss: 'lich', ridges: 3, bars: 3 },
  { name: 'Iceflow Inlet', island: 2, waves: 10, gold: 390, pool: ['goblin', 'drowned', 'crab', 'siren'], ships: true, ridges: 3, bars: 3 },
  { name: 'Troll Ford', island: 2, waves: 10, gold: 400, pool: ['goblin', 'crab', 'troll', 'drowned'], newE: 'troll', ships: true, ridges: 3, bars: 2 },
  { name: 'Wisp Hollow', island: 2, waves: 11, gold: 410, pool: ['goblin', 'wisp', 'troll', 'siren', 'crab'], newE: 'wisp', ships: true, ridges: 3, bars: 3 },
  { name: 'Dragonfall', island: 2, waves: 12, gold: 440, pool: ['goblin', 'drowned', 'crab', 'siren', 'troll', 'wisp'], ships: true, boss: 'dragon', ridges: 4, bars: 3 },
];

// ---------- random ----------
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- map generation ----------
// Tiles: '~' sea, ',' sandbar (land at low tide, sea at high tide), '.' sand, 'g' grass, '#' rock, 'T' tree,
//        'S' spawn (in the surf), 'L' lighthouse.
export const WALKABLE = new Set(['.', 'g', ',', 'S', 'L']);
export const BUILDABLE = new Set(['.', 'g', ',']);

export function generateMap(levelIdx, attempt = 0) {
  const L = LEVELS[levelIdx] || LEVELS[(levelIdx % 12)];
  const r = rng(1013 * (levelIdx + 1) + attempt * 7919);
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  // shoreline
  const shore = [];
  let s = 4;
  for (let y = 0; y < H; y++) { s = Math.max(3, Math.min(5, s + (r() < 0.3 ? (r() < 0.5 ? -1 : 1) : 0))); shore.push(s); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x < shore[y]) g[y][x] = '~';
    else if (x > 9 + r() * 4) g[y][x] = 'g';
  }
  // sandbars reaching out to sea
  const barRows = [];
  for (let i = 0; i < (L.bars || 1); i++) {
    let y; let k = 0;
    do { y = 1 + Math.floor(r() * (H - 2)); k++; } while (barRows.some(b => Math.abs(b - y) < 3) && k < 30);
    barRows.push(y);
    for (let x = 0; x < shore[y]; x++) g[y][x] = ',';
    if (r() < 0.6 && y + 1 < H) for (let x = 1; x < shore[y + 1]; x++) g[y + 1][x] = ',';
  }
  // a few tidal patches on the beach itself
  for (let i = 0; i < 4; i++) { const y = Math.floor(r() * H), x = shore[y]; if (g[y][x] === '.') g[y][x] = ','; }
  // lighthouse
  const ly = 3 + Math.floor(r() * (H - 6));
  g[ly][W - 2] = 'L';
  // rock ridges with gaps
  for (let i = 0; i < (L.ridges || 1); i++) {
    const x0 = 8 + Math.floor(r() * 10);
    const y0 = Math.floor(r() * 4), len = 5 + Math.floor(r() * 6);
    let x = x0;
    const gap = y0 + 1 + Math.floor(r() * (len - 2));
    for (let y = y0; y < Math.min(H, y0 + len); y++) {
      if (Math.abs(y - gap) <= 0 || (Math.abs(x - (W - 2)) < 2 && Math.abs(y - ly) < 2)) continue;
      if (g[y][x] !== 'L') g[y][x] = '#';
      if (r() < 0.25) x += r() < 0.5 ? -1 : 1;
    }
  }
  // trees and boulders scattered inland
  for (let i = 0; i < 16; i++) {
    const x = 7 + Math.floor(r() * (W - 9)), y = Math.floor(r() * H);
    if ((g[y][x] === '.' || g[y][x] === 'g') && !(Math.abs(x - (W - 2)) < 2 && Math.abs(y - ly) < 2)) g[y][x] = r() < 0.65 ? 'T' : '#';
  }
  // spawns: the tip of each sandbar, plus surf spawns along the shore
  const spawns = [];
  for (const y of barRows) { g[y][0] = 'S'; spawns.push({ x: 0, y, tidal: true }); }
  const surf = 2 + Math.floor(r() * 2);
  const used = new Set(barRows);
  for (let i = 0; i < surf; i++) {
    let y, k = 0;
    do { y = 1 + Math.floor(r() * (H - 2)); k++; } while ([...used].some(b => Math.abs(b - y) < 2) && k < 40);
    used.add(y);
    const x = shore[y] - 1;
    if (g[y][x] === '~') { g[y][x] = 'S'; spawns.push({ x, y, tidal: false }); }
  }
  const map = { g, spawns, light: { x: W - 2, y: ly }, shore };
  // make sure every spawn can reach the lighthouse at both tides
  for (const low of [true, false]) {
    const d = distanceField(map, low, () => false);
    for (const sp of spawns) if ((sp.tidal ? low : true) && d[sp.y * W + sp.x] === Infinity) return attempt < 40 ? generateMap(levelIdx, attempt + 1) : map;
    if (!spawns.some(sp => !sp.tidal)) return generateMap(levelIdx, attempt + 1);
  }
  return map;
}

export function walkable(map, x, y, low) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const c = map.g[y][x];
  if (c === ',') return low;
  return WALKABLE.has(c);
}

// Dijkstra from the lighthouse. blocked(x,y) -> true | false | number (extra cost, for trolls)
const HEAP = { k: new Float32Array(W * H * 8), v: new Int32Array(W * H * 8), n: 0 };
function hpush(key, val) {
  let i = HEAP.n++; const k = HEAP.k, v = HEAP.v;
  while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
  k[i] = key; v[i] = val;
}
function hpop() {
  const k = HEAP.k, v = HEAP.v, top = v[0], n = --HEAP.n, lk = k[n], lv = v[n];
  let i = 0;
  while (true) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; }
  k[i] = lk; v[i] = lv;
  return top;
}
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
export function distanceField(map, low, blocked) {
  const d = new Float32Array(W * H).fill(Infinity);
  // walkability and blocking, precomputed once per call
  const ok = new Uint8Array(W * H), extra = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!walkable(map, x, y, low)) continue;
    const b = blocked(x, y);
    if (b === true) continue;
    ok[y * W + x] = 1; if (typeof b === 'number') extra[y * W + x] = b;
  }
  const L = map.light, li = L.y * W + L.x;
  d[li] = 0; ok[li] = 1; HEAP.n = 0; hpush(0, li);
  while (HEAP.n) {
    const i = hpop(), x = i % W, y = (i / W) | 0, cd = d[i];
    for (const [dx, dy, c] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (!ok[ni]) continue;
      if (dx && dy && (!ok[y * W + nx] || !ok[ny * W + x])) continue;
      const nd = cd + c + extra[ni];
      if (nd < d[ni]) { d[ni] = nd; hpush(nd, ni); }
    }
  }
  return d;
}

// ---------- waves ----------
export function hpScale(levelIdx, wave, endless) {
  const base = (1 + 0.09 * (wave - 1)) * (1 + 0.07 * levelIdx);
  return endless ? base * (1 + Math.max(0, wave - 10) * 0.06) : base;
}

// A wave is a list of spawn groups: {type, n, gap, at} plus optional ships and boss.
export function makeWave(levelIdx, wave, endless) {
  const L = LEVELS[Math.min(levelIdx, 11)];
  const r = rng(levelIdx * 131 + wave * 977 + (endless ? 5 : 0));
  const pool = endless ? ['goblin', 'drowned', 'crab', 'siren', 'troll', 'wisp'].slice(0, Math.min(6, 2 + Math.floor(wave / 3))) : L.pool;
  const cost = { goblin: 1, drowned: 1.6, crab: 2.2, siren: 2.6, troll: 7, wisp: 2 };
  let budget = (3 + wave * 4) * (1 + levelIdx * 0.09) * (endless ? 1 + wave * 0.02 : 1);
  const groups = [];
  let at = 0;
  // newest enemy features in the middle waves
  while (budget > 0.9) {
    let type = pool[Math.floor(r() * pool.length)];
    if (type === 'troll' && wave < 3) type = 'goblin';
    const c = cost[type];
    const n = Math.max(1, Math.min(Math.floor(budget / c), type === 'troll' ? 1 + Math.floor(wave / 5) : 3 + Math.floor(r() * 6)));
    groups.push({ type, n, gap: type === 'goblin' ? 0.55 : type === 'troll' ? 2.2 : 0.95, at });
    at += n * (type === 'goblin' ? 0.55 : 0.95) + 1.2 + r() * 1.5;
    budget -= n * c;
  }
  const ships = (L.ships || endless) && wave >= 2 && (wave % 3 === 0 || (endless && wave % 2 === 0)) ? Math.min(3, 1 + Math.floor(wave / 7)) : 0;
  let boss = null;
  if (!endless && L.boss && wave === L.waves) boss = L.boss;
  if (endless && wave % 10 === 0) boss = ['kraken', 'lich', 'dragon'][(wave / 10 - 1) % 3];
  return { groups, ships, boss, length: at };
}

// ---------- Armoury (spent with stars) ----------
export const ARMOURY = [
  { id: 'treasury', name: 'Royal Treasury', desc: '+40 starting gold per rank', cost: [2, 3, 4] },
  { id: 'fletchers', name: "Fletchers' Guild", desc: '+12% arrow and bolt damage per rank', cost: [2, 3, 4] },
  { id: 'arcane', name: 'Arcane College', desc: '+12% magic, poison and fire damage per rank', cost: [2, 3, 4] },
  { id: 'masons', name: 'Masons', desc: '+30% barricade health per rank', cost: [1, 2, 3] },
  { id: 'keepers', name: 'Lighthouse Keepers', desc: '+3 lighthouse lives per rank', cost: [2, 3, 4] },
  { id: 'training', name: 'Hero Training', desc: '+15% hero health and damage per rank', cost: [2, 3, 4] },
  { id: 'quartermaster', name: 'Quartermaster', desc: 'Upgrades cost 8% less per rank', cost: [2, 3, 4] },
];
