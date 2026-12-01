// Tidebreak simulation. Works in tile units: a tile's centre is (x + 0.5, y + 0.5).
import {
  W, H, TOWERS, WALLS, ENEMIES, HEROES, SHIP, BOSSES, LEVELS, LEVEL_MULT, LEVEL_RANGE, upgradeCost,
  generateMap, distanceField, walkable, BUILDABLE, makeWave, hpScale, heroLevel,
} from './data.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
let uid = 1;

export class Game {
  constructor({ levelIdx, endless, armoury = {}, heroXp = {}, unlockedHeroes }) {
    this.levelIdx = levelIdx; this.endless = !!endless;
    this.level = LEVELS[Math.min(levelIdx, 11)];
    this.map = generateMap(levelIdx);
    this.ar = armoury;
    const rank = k => armoury[k] || 0;
    this.mul = {
      phys: 1 + 0.12 * rank('fletchers'), magic: 1 + 0.12 * rank('arcane'), wall: 1 + 0.3 * rank('masons'),
      hero: 1 + 0.15 * rank('training'), upgrade: 1 - 0.08 * rank('quartermaster'),
    };
    this.gold = this.level.gold + 40 * rank('treasury') + (this.endless ? 150 : 0);
    this.maxLives = 20 + 3 * rank('keepers'); this.lives = this.maxLives;
    this.wave = 0; this.totalWaves = this.endless ? Infinity : this.level.waves;
    this.state = 'build'; this.timer = 0; this.time = 0;
    this.tide = 'high';
    this.occ = new Array(W * H).fill(null);
    this.structs = []; this.enemies = []; this.projectiles = []; this.pools = []; this.ships = []; this.boss = null;
    this.heroes = []; this.events = []; this.queue = []; this.zaps = [];
    this.kills = 0; this.leaked = 0;
    for (const key of (unlockedHeroes || ['knight'])) {
      const def = HEROES[key], lvl = heroLevel(heroXp[key]);
      const s = (1 + 0.08 * (lvl - 1)) * this.mul.hero;
      this.heroes.push({ id: uid++, key, def, lvl, placed: false, x: 0, y: 0, post: null, hp: def.hp * s, maxHp: def.hp * s, dmg: def.dmg * s,
        cd: 0, abilityCd: 0, down: 0, charmed: 0, rally: 0, engaged: [], face: 0, anim: 'idle', animT: 0, atkT: 0, kills: 0 });
    }
    this.recompute();
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  low() { return this.tide === 'low'; }
  tideFor(n) { return n % 2 === 0 ? 'low' : 'high'; }

  // ---------- paths ----------
  blockedFn(troll, extra) {
    return (x, y) => {
      if (extra && extra.x === x && extra.y === y) return true;
      const o = this.occ[y * W + x];
      if (!o) return false;
      if (troll && o.kind === 'wall') return 6;
      return true;
    };
  }
  recompute() {
    const low = this.low();
    this.dNorm = distanceField(this.map, low, this.blockedFn(false));
    this.dTroll = distanceField(this.map, low, this.blockedFn(true));
    for (const s of this.structs) s.flooded = !low && this.map.g[s.ty][s.tx] === ',';
  }
  activeSpawns() { return this.map.spawns.filter(s => !s.tidal || this.low()); }

  canBuild(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return 'off';
    const c = this.map.g[ty][tx];
    if (!BUILDABLE.has(c)) return 'ground';
    if (c === ',' && !this.low()) return 'water';
    if (this.occ[ty * W + tx]) return 'taken';
    for (const e of this.enemies) if (!e.dead && Math.abs(e.x - (tx + 0.5)) < 0.9 && Math.abs(e.y - (ty + 0.5)) < 0.9) return 'enemy';
    for (const h of this.heroes) if (h.placed && h.post.x === tx && h.post.y === ty) return 'hero';
    // never wall off the lighthouse, at either tide
    for (const low of [true, false]) {
      const d = distanceField(this.map, low, this.blockedFn(false, { x: tx, y: ty }));
      for (const s of this.map.spawns) if ((!s.tidal || low) && d[s.y * W + s.x] === Infinity) return 'block';
      if (low === this.low()) for (const e of this.enemies) if (!e.dead && !e.def.fly && d[Math.floor(e.y) * W + Math.floor(e.x)] === Infinity) return 'block';
    }
    return null;
  }

  build(kind, tx, ty) {
    const isWall = kind === 'wall_wood' || kind === 'wall_stone';
    const cost = isWall ? WALLS[kind].cost : TOWERS[kind].cost;
    if (this.gold < cost) return 'gold';
    const why = this.canBuild(tx, ty);
    if (why) return why;
    this.gold -= cost;
    const s = isWall
      ? { id: uid++, kind: 'wall', type: kind, tx, ty, hp: WALLS[kind].hp * this.mul.wall, maxHp: WALLS[kind].hp * this.mul.wall, spent: cost }
      : { id: uid++, kind: 'tower', type: kind, lv: 1, branch: null, tx, ty, cd: 0.3, stun: 0, spent: cost, aim: 0, dazzle: 0 };
    this.structs.push(s); this.occ[ty * W + tx] = s;
    this.recompute();
    this.emit('build', { s });
    return null;
  }

  upgradePrice(s) { return s.lv >= 3 ? 0 : Math.round(upgradeCost(s.type, s.lv) * this.mul.upgrade); }
  upgrade(s, branch) {
    if (s.kind !== 'tower' || s.lv >= 3) return 'max';
    const c = this.upgradePrice(s);
    if (this.gold < c) return 'gold';
    if (s.lv === 2 && !TOWERS[s.type].branches.some(x => x.id === branch)) return 'branch';
    this.gold -= c; s.spent += c; s.lv++; if (s.lv === 3) s.branch = branch;
    this.emit('upgrade', { s });
    return null;
  }
  sell(s) {
    const back = Math.round(s.spent * 0.7);
    this.gold += back;
    this.removeStruct(s);
    this.emit('sell', { s, gold: back });
  }
  removeStruct(s) {
    this.structs.splice(this.structs.indexOf(s), 1);
    this.occ[s.ty * W + s.tx] = null;
    this.recompute();
    this.emit('remove', { s });
  }

  // tower stats including level and branch
  stats(s) {
    const T = TOWERS[s.type], m = LEVEL_MULT[s.lv - 1];
    const b = s.lv === 3 ? s.branch : null;
    const typeMul = T.type === 'phys' ? this.mul.phys : this.mul.magic;
    const st = { range: T.range + LEVEL_RANGE[s.lv - 1], rate: T.rate, dmg: T.dmg * m * typeMul, type: T.type, aoe: T.aoe || 0, air: !!T.air,
      shipMul: 1, burn: 0, slow: 0, chain: 0, pierce: 0, pool: T.pool ? { ...T.pool } : null };
    if (b === 'fire') { st.burn = 8 * m * this.mul.magic; }
    if (b === 'longbow') { st.range += 1.8; st.dmg *= 1.35; st.shipMul = 2.2; }
    if (b === 'frost') { st.aoe = 1.5; st.slow = 0.45; }
    if (b === 'storm') { st.chain = 4; st.aoe = 0; st.rate *= 1.15; }
    if (b === 'heavy') { st.pierce = 3; st.dmg *= 1.25; }
    if (b === 'harpoon') { st.shipMul = 3; st.slow = 0.5; }
    if (b === 'plague') { st.pool.r = 1.6; st.pool.t = 5; }
    if (b === 'firepot') { st.type = 'fire'; st.dmg *= 1.6; st.burn = 6 * m; }
    if (s.type === 'beam') { st.slow = [0.25, 0.35, 0.45][s.lv - 1]; st.dmg = b === 'searing' ? 11 * m * this.mul.magic : 0; }
    return st;
  }

  // ---------- heroes ----------
  canPlaceHero(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
    const c = this.map.g[ty][tx];
    return (c === '.' || c === 'g') && !this.occ[ty * W + tx];
  }
  placeHero(h, tx, ty) {
    if (!this.canPlaceHero(tx, ty)) return false;
    h.post = { x: tx, y: ty };
    if (!h.placed) { h.placed = true; h.x = tx + 0.5; h.y = ty + 0.5; this.emit('heroPlaced', { h }); }
    return true;
  }
  useAbility(h, tx, ty) {
    if (!h.placed || h.abilityCd > 0 || h.down > 0) return false;
    const A = h.def.ability, p = { x: tx, y: ty };
    h.abilityCd = A.cd;
    if (A.id === 'rally') { h.rally = 6; for (const e of this.enemies) if (!e.dead && !e.def.fly && d2(e, h) < 3.2) { e.engaged = h; } }
    if (A.id === 'volley') { for (let i = 0; i < 14; i++) this.later(0.1 + i * 0.08, () => { const a = Math.random() * 6.28, r = Math.random() * 1.5; this.splash({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r }, 0.7, 24 * h.dmg / h.def.dmg, 'phys', null, 'volley'); }); }
    if (A.id === 'blessing') {
      for (const o of this.heroes) if (o.placed) { o.hp = o.maxHp; if (o.down > 0) { o.down = 0; o.x = o.post.x + 0.5; o.y = o.post.y + 0.5; } }
      for (const s of this.structs) if (s.kind === 'wall') s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.5);
    }
    if (A.id === 'bombard') { this.later(0.7, () => { this.splash(p, 1.8, 140 * h.dmg / h.def.dmg, 'fire', { stun: 1.2 }, 'bomb'); }); }
    this.emit('ability', { id: A.id, x: p.x, y: p.y, h });
    return true;
  }
  later(t, fn) { this.queue.push({ t: this.waveT + t, fn, real: this.time + t }); }

  // ---------- waves ----------
  startWave() {
    if (this.state === 'wave' || this.state === 'won' || this.state === 'lost') return;
    let bonus = 0;
    if (this.state === 'countdown' && this.timer > 0) { bonus = Math.ceil(this.timer) * 2; this.gold += bonus; }
    this.wave++;
    this.setTide(this.tideFor(this.wave));
    this.state = 'wave'; this.waveT = 0;
    const def = makeWave(this.levelIdx, this.wave, this.endless);
    this.spawnQ = [];
    const sp = this.activeSpawns();
    let k = Math.floor(Math.random() * sp.length);
    for (const g of def.groups) for (let i = 0; i < g.n; i++) this.spawnQ.push({ t: g.at + i * g.gap, type: g.type, sp: sp[(k++) % sp.length] });
    for (let i = 0; i < def.ships; i++) this.spawnQ.push({ t: 5 + i * 7, ship: true });
    if (def.boss) this.spawnQ.push({ t: def.length * 0.35, boss: def.boss });
    this.spawnQ.sort((a, b) => a.t - b.t);
    this.hpMul = hpScale(this.levelIdx, this.wave, this.endless);
    this.bossMul = (1 + 0.12 * Math.min(this.levelIdx, 11)) * (this.endless ? 1 + this.wave * 0.04 : 1);
    this.emit('waveStart', { n: this.wave, boss: def.boss, bonus });
  }

  setTide(t) {
    if (t === this.tide) return;
    this.tide = t; this.recompute();
    this.emit('tide', { tide: t });
  }

  spawnEnemy(type, sp, opts = {}) {
    const def = ENEMIES[type];
    const hp = def.hp * this.hpMul * (opts.hpMul || 1);
    const e = { id: uid++, type, def, x: sp.x + 0.5 + (opts.jitter ? rand(-0.3, 0.3) : 0), y: sp.y + 0.5 + rand(-0.2, 0.2), hp, maxHp: hp,
      lane: rand(-0.22, 0.22), slow: 0, slowT: 0, stun: 0, burn: 0, burnT: 0, revived: false, reviveT: 0, dead: false,
      engaged: null, reveal: 0, charmCd: rand(2, 4), face: Math.PI / 2, animT: Math.random() * 6, flash: 0, rise: 1, attackT: 0 };
    this.enemies.push(e);
    this.emit('spawn', { e });
    return e;
  }

  spawnShip(boss) {
    const y = 1.5 + Math.random() * (H - 3);
    const s = { id: uid++, kind: boss ? 'galleon' : 'ship', x: -6, y, tx: boss ? this.map.shore[Math.floor(clamp(y, 0, H - 1))] - 1.6 : -0.3 + Math.random() * 0.8, hp: boss ? BOSSES.lich.hp * this.bossMul : SHIP.hp * Math.sqrt(this.hpMul),
      fireCd: 3 + Math.random() * 2, life: boss ? 999 : 34, leaving: false, dead: false, raiseCd: 4, penaltyT: 80, flash: 0 };
    s.maxHp = s.hp;
    if (boss) { this.boss = s; s.y = clamp(this.map.light.y + 0.5, 2.5, H - 2.5); s.tx = this.map.shore[Math.floor(s.y)] - 1.6; }
    else this.ships.push(s);
    this.emit(boss ? 'bossIntro' : 'shipSpawn', { s, boss: boss ? 'lich' : null });
  }

  spawnBoss(kind) {
    if (kind === 'lich') return this.spawnShip(true);
    const ly = this.map.light.y + 0.5;
    if (kind === 'kraken') {
      const y = clamp(ly + (Math.random() < 0.5 ? -2 : 2), 2, H - 2);
      this.boss = { id: uid++, kind: 'kraken', x: this.map.shore[Math.floor(y)] - 1.3, y, hp: BOSSES.kraken.hp * this.bossMul, grabCd: 4, spawnCd: 10, penaltyT: 70, rise: 0,
        tentacles: [0, 1, 2, 3, 4, 5].map(i => ({ i, t: 0, target: null })), flash: 0 };
    } else {
      this.boss = { id: uid++, kind: 'dragon', x: -5, y: ly, sx: -5, sy: ly, hp: BOSSES.dragon.hp * this.bossMul, breathCd: 3, z: 5, fly: true, flash: 0 };
    }
    this.boss.maxHp = this.boss.hp;
    this.emit('bossIntro', { s: this.boss, boss: kind });
  }

  // ---------- update ----------
  update(dt) {
    this.time += dt;
    if (this.state === 'countdown') { this.timer -= dt; if (this.timer <= 0) this.startWave(); }
    if (this.state === 'wave') {
      this.waveT += dt;
      while (this.spawnQ.length && this.spawnQ[0].t <= this.waveT) {
        const q = this.spawnQ.shift();
        if (q.ship) this.spawnShip(false);
        else if (q.boss) this.spawnBoss(q.boss);
        else {
          let sp = q.sp;
          if (sp.tidal && !this.low()) sp = this.activeSpawns()[0];
          this.spawnEnemy(q.type, sp);
        }
      }
    }
    // delayed actions (volleys, bombs)
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].real <= this.time) { const q = this.queue[i]; this.queue.splice(i, 1); q.fn(); }
    if (this.state === 'wave' || this.state === 'countdown' || this.state === 'build') {
      this.updateHeroes(dt);
      this.updateEnemies(dt);
      this.updateTowers(dt);
      this.updateProjectiles(dt);
      this.updatePools(dt);
      this.updateShips(dt);
      this.updateBoss(dt);
    }
    this.zaps = this.zaps.filter(z => (z.t -= dt) > 0);
    if (this.state === 'wave' && !this.spawnQ.length && !this.enemies.length && !this.ships.some(s => !s.leaving) && !this.boss) this.endWave();
  }

  endWave() {
    const bonus = 20 + this.wave * 6;
    this.gold += bonus;
    for (const s of this.ships) s.leaving = true;
    if (this.wave >= this.totalWaves) { this.state = 'won'; this.emit('won', { stars: this.stars() }); return; }
    this.state = 'countdown'; this.timer = 16;
    this.setTide(this.tideFor(this.wave + 1));
    this.emit('waveEnd', { n: this.wave, bonus });
  }

  stars() { const f = this.lives / this.maxLives; return f >= 0.9 ? 3 : f >= 0.5 ? 2 : 1; }

  loseLives(n, why) {
    if (this.state === 'lost' || this.state === 'won') return;
    this.lives = Math.max(0, this.lives - n); this.leaked += n;
    this.emit('leak', { n, why });
    if (this.lives <= 0) { this.state = 'lost'; this.emit('lost', {}); }
  }

  // ---------- enemies ----------
  updateEnemies(dt) {
    const L = this.map.light;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.flash = Math.max(0, e.flash - dt * 4); e.reveal -= dt; e.rise = Math.min(1, e.rise + dt * 1.5);
      if (e.dead) {
        if (e.reviveT > 0) { e.reviveT -= dt; if (e.reviveT <= 0) { e.dead = false; e.revived = true; e.hp = e.maxHp * 0.5; e.rise = 0; this.emit('revive', { e }); } continue; }
        this.enemies.splice(i, 1); continue;
      }
      if (e.burnT > 0) { e.burnT -= dt; this.hurt(e, e.burn * dt, 'fire', null, true); if (e.dead) continue; }
      if (e.slowT > 0) e.slowT -= dt; else e.slow = 0;
      if (e.stun > 0) { e.stun -= dt; continue; }
      e.animT += dt * (e.def.speed * 4);
      // fighting a hero
      if (e.engaged) {
        const h = e.engaged;
        if (h.down > 0 || !h.placed || d2(e, h) > 1.6) { e.engaged = null; }
        else {
          e.face = Math.atan2(h.x - e.x, h.y - e.y);
          const dmg = e.def.hit * dt * (h.rally > 0 ? 0.5 : 1);
          h.hp -= dmg; e.attackT += dt;
          if (h.hp <= 0) this.heroDown(h);
          continue;
        }
      }
      // siren song
      if (e.def.charm) {
        e.charmCd -= dt;
        if (e.charmCd <= 0) {
          e.charmCd = 5;
          let best = null, bd = 2.8;
          for (const h of this.heroes) if (h.placed && h.down <= 0 && d2(h, e) < bd) { bd = d2(h, e); best = h; }
          if (best) { best.charmed = 2.5; best.charmer = e; this.emit('charm', { h: best, e }); }
        }
      }
      // walk
      const tx = Math.floor(e.x), ty = Math.floor(e.y);
      if (tx === L.x && ty === L.y) { this.loseLives(e.def.lives, e.type); e.dead = true; e.reviveT = 0; this.enemies.splice(i, 1); continue; }
      const f = e.def.smash ? this.dTroll : this.dNorm;
      const here = (tx >= 0 && ty >= 0 && tx < W && ty < H) ? f[ty * W + tx] : Infinity;
      let bx = L.x + 0.5, by = L.y + 0.5, best = here;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = tx + dx, ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        if (dx && dy) {
          const o1 = this.occ[ty * W + nx], o2 = this.occ[ny * W + tx];
          if (!walkable(this.map, nx, ty, this.low()) || !walkable(this.map, tx, ny, this.low()) || (o1 && !(e.def.smash && o1.kind === 'wall')) || (o2 && !(e.def.smash && o2.kind === 'wall'))) continue;
        }
        const v = f[ny * W + nx];
        if (v < best) { best = v; bx = nx + 0.5; by = ny + 0.5; }
      }
      if (best === here && here !== Infinity && !(tx === L.x && ty === L.y)) { bx = tx + 0.5; by = ty + 0.5; }
      // trolls smash walls in their way
      if (e.def.smash) {
        const o = this.occ[Math.floor(by) * W + Math.floor(bx)];
        if (o && o.kind === 'wall') {
          e.face = Math.atan2(bx - e.x, by - e.y); e.attackT += dt;
          o.hp -= e.def.hit * dt;
          if (o.hp <= 0) { this.emit('smash', { s: o }); this.removeStruct(o); }
          continue;
        }
      }
      // keep to a lane so they don't walk in single file
      const dx = bx - e.x, dy = by - e.y, dl = Math.hypot(dx, dy) || 1;
      const px = -dy / dl * e.lane, py = dx / dl * e.lane;
      const gx = bx + px - e.x, gy = by + py - e.y, gl = Math.hypot(gx, gy) || 1;
      const sp = e.def.speed * (1 - e.slow) * dt;
      e.x += gx / gl * Math.min(sp, gl + 0.05); e.y += gy / gl * Math.min(sp, gl + 0.05);
      e.face = Math.atan2(gx, gy);
      e.prog = here;
      // hero blockers step in
      for (const h of this.heroes) {
        if (!h.placed || h.down > 0 || !h.def.block || h.charmed > 0) continue;
        if (h.engaged.length < (h.rally > 0 ? 8 : h.def.block) && d2(h, e) < 0.85) { e.engaged = h; break; }
      }
    }
    for (const h of this.heroes) h.engaged = this.enemies.filter(e => e.engaged === h && !e.dead);
  }

  hurt(e, dmg, type, src, silent) {
    if (e.dead) return;
    const arm = e.def ? e.def.armour : (e.armour || 0);
    const m = type === 'phys' ? 1 - arm : type === 'fire' ? 1 - arm / 2 : 1;
    e.hp -= dmg * m;
    if (!silent) e.flash = 1;
    if (type === 'fire') e.lastFire = this.time;
    if (e.hp <= 0) this.kill(e, src);
  }

  kill(e, src) {
    e.dead = true; this.kills++;
    this.gold += e.def.gold;
    const burnt = e.burnT > 0 || (e.lastFire && this.time - e.lastFire < 0.6);
    if (e.def.revive && !e.revived && !burnt) { e.reviveT = 2.2; this.emit('fall', { e }); }
    this.emit('kill', { e, gold: e.def.gold, x: e.x, y: e.y });
    if (src && src.kills !== undefined) src.kills++;
  }

  heroDown(h) {
    h.down = 12; h.hp = 0; this.emit('heroDown', { h });
    for (const e of this.enemies) if (e.engaged === h) e.engaged = null;
  }

  // ---------- heroes ----------
  updateHeroes(dt) {
    for (const h of this.heroes) {
      if (!h.placed) continue;
      h.abilityCd = Math.max(0, h.abilityCd - dt); h.rally = Math.max(0, h.rally - dt); h.atkT = Math.max(0, h.atkT - dt);
      if (h.down > 0) {
        h.down -= dt; h.anim = 'down';
        if (h.down <= 0) { h.hp = h.maxHp; h.x = h.post.x + 0.5; h.y = h.post.y + 0.5; this.emit('heroUp', { h }); }
        continue;
      }
      // walking to a post (or lured by a siren)
      let goal = { x: h.post.x + 0.5, y: h.post.y + 0.5 };
      if (h.charmed > 0) { h.charmed -= dt; if (h.charmer && !h.charmer.dead) goal = h.charmer; }
      const dist = d2(h, goal);
      if (dist > 0.15 && !(h.engaged.length && h.charmed <= 0)) {
        const sp = Math.min(dist, 2.8 * dt);
        h.x += (goal.x - h.x) / dist * sp; h.y += (goal.y - h.y) / dist * sp; h.face = Math.atan2(goal.x - h.x, goal.y - h.y);
        h.anim = 'walk'; h.animT += dt * 9;
        if (h.charmed > 0) continue;
      }
      // healing and repairs
      if (h.def.heal) {
        for (const o of this.heroes) if (o.placed && o.down <= 0 && d2(o, h) < 3.2) o.hp = Math.min(o.maxHp, o.hp + h.def.heal * dt);
        for (const s of this.structs) if (s.kind === 'wall' && d2({ x: s.tx + 0.5, y: s.ty + 0.5 }, h) < 3.2) s.hp = Math.min(s.maxHp, s.hp + h.def.heal * 0.6 * dt);
      } else if (h.hp < h.maxHp && !h.engaged.length) h.hp = Math.min(h.maxHp, h.hp + 4 * dt);
      if (h.def.repair) for (const s of this.structs) if (s.kind === 'wall' && d2({ x: s.tx + 0.5, y: s.ty + 0.5 }, h) < 2.3) s.hp = Math.min(s.maxHp, s.hp + h.def.repair * dt);
      // attack
      h.cd -= dt;
      let target = h.engaged[0] || null;
      if (!target) {
        let bd = h.def.range + 0.2, bp = Infinity;
        for (const e of this.enemies) {
          if (e.dead || (e.def.invisible && e.reveal <= 0)) continue;
          const d = d2(e, h);
          if (d < bd && (e.prog ?? 99) < bp) { bp = e.prog ?? 99; target = e; }
        }
        if (!target && h.def.air) target = this.nearestBig(h, h.def.range);
      }
      if (target) {
        h.face = Math.atan2(target.x - h.x, target.y - h.y);
        if (h.cd <= 0) {
          h.cd = 1 / h.def.rate; h.atkT = 0.35;
          if (h.def.range > 1.5) this.fire(h, target, h.key === 'cleric' ? 'orb' : 'arrow', { dmg: h.dmg, type: h.def.type, speed: 18, src: h, from: { x: h.x, y: h.y, z: 1.3 } });
          else this.hurt(target, h.dmg, h.def.type, h);
        }
        h.anim = h.def.range > 1.5 ? (h.key === 'cleric' ? 'cast' : 'shoot') : 'attack';
      } else if (dist <= 0.15) h.anim = 'idle';
    }
  }

  nearestBig(p, range) {
    let best = null, bd = range;
    for (const s of this.ships) if (!s.dead && !s.leaving) { const d = d2(s, p); if (d < bd) { bd = d; best = s; } }
    if (this.boss) { const d = d2(this.boss, p); if (d < bd + (this.boss.kind === 'kraken' ? 1.5 : 0.5)) best = this.boss; }
    return best;
  }

  // ---------- towers ----------
  updateTowers(dt) {
    for (const s of this.structs) {
      if (s.kind !== 'tower') continue;
      s.stun = Math.max(0, s.stun - dt);
      if (s.stun > 0 || s.flooded) continue;
      const st = this.stats(s), c = { x: s.tx + 0.5, y: s.ty + 0.5 };
      if (s.type === 'beam') {
        s.cd -= dt; s.dazzle -= dt;
        const dz = s.branch === 'dazzle' && s.dazzle <= 0;
        if (dz) { s.dazzle = 3; this.emit('dazzle', { s }); }
        for (const e of this.enemies) {
          if (e.dead || d2(e, c) > st.range) continue;
          e.reveal = 0.5; e.slow = Math.max(e.slow, st.slow); e.slowT = Math.max(e.slowT, 0.3);
          if (st.dmg) this.hurt(e, st.dmg * dt, 'magic', s, true);
          if (dz) e.stun = Math.max(e.stun, 0.8);
        }
        if (st.dmg) { const b = this.nearestBig(c, st.range); if (b) this.hurtBig(b, st.dmg * dt, 1); }
        continue;
      }
      s.cd -= dt;
      if (s.cd > 0) continue;
      // first enemy along the path in range
      let target = null, bp = Infinity;
      for (const e of this.enemies) {
        if (e.dead || (e.def.invisible && e.reveal <= 0)) continue;
        if (d2(e, c) > st.range) continue;
        if ((e.prog ?? 99) < bp) { bp = e.prog ?? 99; target = e; }
      }
      if (!target && st.air) target = this.nearestBig(c, st.range);
      if (!target) continue;
      s.cd = 1 / st.rate;
      s.aim = Math.atan2(target.x - c.x, target.y - c.y);
      const T = TOWERS[s.type];
      if (st.chain) { this.chain(s, target, st); continue; }
      const top = s.type === 'archer' ? [2.6, 3.1, 3.8][s.lv - 1] : s.type === 'mage' ? [3.9, 4.7, 5.5][s.lv - 1] : s.type === 'ballista' ? [1.6, 2.0, 2.5][s.lv - 1] : 1.8;
      this.fire(s, target, T.proj, { dmg: st.dmg, type: st.type, speed: T.speed, st, src: s, from: { x: c.x, y: c.y, z: top } });
    }
  }

  chain(s, first, st) {
    const hit = [first], pts = [{ x: s.tx + 0.5, y: s.ty + 0.5, z: 5 }];
    let cur = first;
    for (let i = 1; i < st.chain; i++) {
      let nb = null, bd = 2.2;
      for (const e of this.enemies) if (!e.dead && !hit.includes(e) && d2(e, cur) < bd && !(e.def.invisible && e.reveal <= 0)) { bd = d2(e, cur); nb = e; }
      if (!nb) break; hit.push(nb); cur = nb;
    }
    for (const e of hit) {
      pts.push({ x: e.x, y: e.y, z: e.def ? 0.9 : 1.5 });
      if (e.def) this.hurt(e, st.dmg, 'magic', s); else this.hurtBig(e, st.dmg, 1);
    }
    this.zaps.push({ pts, t: 0.18, color: '#c9a6ff' });
    this.emit('zap', { s });
  }

  fire(src, target, kind, o) {
    const big = !target.def;
    const p = { kind, x: o.from.x, y: o.from.y, z: o.from.z, sx: o.from.x, sy: o.from.y, sz: o.from.z, target, tx: target.x, ty: target.y,
      speed: o.speed, dmg: o.dmg, type: o.type, st: o.st, src: o.src, t: 0, big };
    if (kind === 'flask' || kind === 'ball') { p.dur = Math.max(0.5, Math.hypot(target.x - p.x, target.y - p.y) / o.speed); }
    this.projectiles.push(p);
    this.emit('shoot', { kind, src });
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const tgt = p.target;
      if (tgt && !tgt.dead) { p.tx = tgt.x; p.ty = tgt.y; }
      p.t += dt;
      if (p.dur) {
        const k = Math.min(1, p.t / p.dur);
        p.x = p.sx + (p.tx - p.sx) * k; p.y = p.sy + (p.ty - p.sy) * k;
        const tz = p.tz ?? 0.3;
        p.z = p.sz + (tz - p.sz) * k + Math.sin(k * Math.PI) * (2 + p.dur * 2);
        if (k >= 1) { this.projectiles.splice(i, 1); this.land(p); }
        continue;
      }
      const tz = p.big ? (tgt && tgt.kind === 'dragon' ? 5 : 1.5) : 0.9;
      const dx = p.tx - p.x, dy = p.ty - p.y, dz = tz - p.z, d = Math.hypot(dx, dy, dz / 2);
      const step = p.speed * dt;
      if (d <= step + 0.1) { this.projectiles.splice(i, 1); this.land(p); continue; }
      p.x += dx / d * step; p.y += dy / d * step; p.z += dz / d * step;
    }
  }

  land(p) {
    const st = p.st || {};
    if (p.kind === 'ball') {
      // cannonball from a ship hits a tower
      const s = p.towerTarget;
      if (s && this.structs.includes(s)) { s.stun = Math.max(s.stun, 3); this.emit('stunTower', { s }); }
      this.emit('explode', { x: p.tx, y: p.ty, r: 0.8, color: '#555' });
      return;
    }
    if (p.kind === 'flask') {
      const pool = st.pool || { r: 1.1, t: 3 };
      this.pools.push({ x: p.tx, y: p.ty, r: pool.r, t: pool.t, max: pool.t, dps: p.dmg, type: st.type || 'poison', burn: st.burn, src: p.src, color: st.type === 'fire' ? '#ff5a1f' : p.src.branch === 'plague' ? '#5ccf6f' : '#7bd389' });
      this.emit('splash', { x: p.tx, y: p.ty, color: '#7bd389' });
      return;
    }
    const t = p.target;
    if (p.big) {
      if (t && !t.dead) this.hurtBig(t, p.dmg, st.shipMul || 1, st.slow);
      return;
    }
    if (st.aoe) {
      this.splash({ x: p.tx, y: p.ty }, st.aoe, p.dmg, p.type, { slow: st.slow }, p.kind === 'orb' ? (st.slow ? 'frost' : 'magic') : 'hit');
    } else if (t && !t.dead) {
      this.hurt(t, p.dmg, p.type, p.src);
      if (st.burn) { t.burn = st.burn; t.burnT = 3; }
      if (st.slow) { t.slow = Math.max(t.slow, st.slow); t.slowT = 1.5; }
    }
    if (st.pierce) {
      // the bolt carries on along its line
      const dx = p.tx - p.sx, dy = p.ty - p.sy, l = Math.hypot(dx, dy) || 1;
      let n = 0;
      for (const e of this.enemies) {
        if (e.dead || e === t || n >= st.pierce - 1) continue;
        const ex = e.x - p.tx, ey = e.y - p.ty, along = (ex * dx + ey * dy) / l, side = Math.abs((ex * dy - ey * dx) / l);
        if (along > 0 && along < 3 && side < 0.5) { this.hurt(e, p.dmg * 0.8, p.type, p.src); n++; }
      }
    }
    if (p.kind === 'arrow' && st.burn) this.emit('burn', { x: p.tx, y: p.ty });
  }

  splash(pt, r, dmg, type, fx, look) {
    for (const e of this.enemies) {
      if (e.dead || d2(e, pt) > r) continue;
      this.hurt(e, dmg, type, null);
      if (fx && fx.slow) { e.slow = Math.max(e.slow, fx.slow); e.slowT = 2; }
      if (fx && fx.stun) e.stun = Math.max(e.stun, fx.stun);
      if (type === 'fire') { e.burn = Math.max(e.burn, 6); e.burnT = Math.max(e.burnT, 2); }
    }
    const b = this.nearestBig(pt, r + 0.5); if (b && look === 'bomb') this.hurtBig(b, dmg, 1);
    this.emit('explode', { x: pt.x, y: pt.y, r, look });
  }

  hurtBig(b, dmg, mul, slow) {
    if (b.dead) return;
    b.hp -= dmg * mul * (b === this.boss ? 0.8 : 1); b.flash = 1;
    if (slow && b.kind === 'dragon') b.slowT = 1.5;
    if (b.hp <= 0) {
      b.dead = true;
      if (b === this.boss) {
        const kind = b.kind === 'galleon' ? 'lich' : b.kind;
        this.gold += BOSSES[kind].gold; this.boss = null;
        this.emit('bossDown', { kind, x: b.x, y: b.y });
        for (const s of this.ships) if (s === b) s.dead = true;
      } else {
        this.gold += SHIP.gold; this.emit('shipSunk', { s: b, gold: SHIP.gold });
        this.ships.splice(this.ships.indexOf(b), 1);
      }
    }
  }

  updatePools(dt) {
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i];
      p.t -= dt;
      if (p.t <= 0) { this.pools.splice(i, 1); continue; }
      for (const e of this.enemies) {
        if (e.dead || e.def.fly || d2(e, p) > p.r) continue;
        this.hurt(e, p.dps * dt, p.type, p.src, true);
        if (p.burn) { e.burn = Math.max(e.burn, p.burn); e.burnT = Math.max(e.burnT, 1); }
      }
    }
  }

  // ---------- ships and bosses ----------
  shipShoot(s, range) {
    const towers = this.structs.filter(t => t.kind === 'tower' && Math.hypot(t.tx + 0.5 - s.x, t.ty + 0.5 - s.y) < range);
    if (!towers.length) return;
    const t = towers[Math.floor(Math.random() * towers.length)];
    const p = { kind: 'ball', x: s.x, y: s.y, z: 1.4, sx: s.x, sy: s.y, sz: 1.4, tx: t.tx + 0.5, ty: t.ty + 0.5, tz: 1, target: null, towerTarget: t, t: 0, dur: 1.1, speed: 10 };
    this.projectiles.push(p);
    this.emit('cannon', { s });
  }

  updateShips(dt) {
    for (let i = this.ships.length - 1; i >= 0; i--) {
      const s = this.ships[i];
      s.flash = Math.max(0, s.flash - dt * 4);
      s.life -= dt;
      if (s.life <= 0 || s.leaving) { s.leaving = true; s.x -= dt * 1.6; if (s.x < -9) this.ships.splice(i, 1); continue; }
      s.x += (s.tx - s.x) * Math.min(1, dt * 0.6);
      s.y += Math.sin(this.time * 0.4 + s.id) * dt * 0.25;
      s.fireCd -= dt;
      if (s.fireCd <= 0 && Math.abs(s.x - s.tx) < 0.6) { s.fireCd = 4; this.shipShoot(s, 11); }
    }
  }

  updateBoss(dt) {
    const b = this.boss; if (!b) return;
    b.flash = Math.max(0, (b.flash || 0) - dt * 4);
    if (b.kind === 'galleon') {
      b.x += (b.tx - b.x) * Math.min(1, dt * 0.4);
      b.fireCd -= dt; b.raiseCd -= dt; b.penaltyT -= dt;
      if (b.fireCd <= 0) { b.fireCd = 3.5; this.shipShoot(b, 14); }
      if (b.raiseCd <= 0 && Math.abs(b.x - b.tx) < 1) {
        b.raiseCd = 5;
        const sp = this.activeSpawns();
        for (let i = 0; i < 2; i++) this.spawnEnemy('drowned', sp[Math.floor(Math.random() * sp.length)], { jitter: true });
        this.emit('raise', {});
      }
      if (b.penaltyT <= 0) { b.penaltyT = 60; this.loseLives(3, 'lich'); }
    } else if (b.kind === 'kraken') {
      b.rise = Math.min(1, b.rise + dt * 0.4);
      b.grabCd -= dt; b.spawnCd -= dt; b.penaltyT -= dt;
      for (const t of b.tentacles) { t.t = Math.max(0, t.t - dt); if (t.t <= 0) t.target = null; }
      if (b.grabCd <= 0) {
        b.grabCd = 4.5;
        const near = this.structs.filter(s => Math.hypot(s.tx + 0.5 - b.x, s.ty + 0.5 - b.y) < 9);
        if (near.length) {
          const s = near[Math.floor(Math.random() * near.length)];
          const free = b.tentacles.find(t => !t.target) || b.tentacles[0];
          free.target = { x: s.tx + 0.5, y: s.ty + 0.5 }; free.t = 2.2;
          if (s.kind === 'tower') s.stun = Math.max(s.stun, 5);
          else { s.hp -= 160; if (s.hp <= 0) this.removeStruct(s); }
          this.emit('grab', { s });
        }
      }
      if (b.spawnCd <= 0) { b.spawnCd = 11; const sp = this.activeSpawns(); for (let i = 0; i < 3; i++) this.spawnEnemy('goblin', sp[i % sp.length], { jitter: true }); }
      if (b.penaltyT <= 0) { b.penaltyT = 55; this.loseLives(3, 'kraken'); this.emit('slam', {}); }
    } else if (b.kind === 'dragon') {
      const L = this.map.light, gx = L.x + 0.5, gy = L.y + 0.5;
      const d = Math.hypot(gx - b.x, gy - b.y);
      b.slowT = Math.max(0, (b.slowT || 0) - dt);
      const sp = 0.5 * (b.slowT > 0 ? 0.6 : 1) * dt;
      if (b.returning) {
        const rd = Math.hypot(b.sx - b.x, b.sy - b.y);
        b.x += (b.sx - b.x) / rd * dt * 1.6; b.y += (b.sy - b.y) / rd * dt * 1.6;
        if (rd < 0.5) b.returning = false;
      } else {
        b.x += (gx - b.x) / d * sp; b.y += (gy - b.y) / d * sp;
        if (d < 1.2) { this.loseLives(8, 'dragon'); b.returning = true; this.emit('slam', {}); }
      }
      b.face = Math.atan2((b.returning ? b.sx : gx) - b.x, (b.returning ? b.sy : gy) - b.y);
      b.breathCd -= dt;
      if (b.breathCd <= 0 && b.x > 2) {
        b.breathCd = 2.8;
        const fx = b.x + Math.sin(b.face) * 1.5, fy = b.y + Math.cos(b.face) * 1.5;
        for (const s of this.structs) if (s.kind === 'tower' && Math.hypot(s.tx + 0.5 - fx, s.ty + 0.5 - fy) < 2.4) s.stun = Math.max(s.stun, 4);
        for (const h of this.heroes) if (h.placed && h.down <= 0 && Math.hypot(h.x - fx, h.y - fy) < 2.2) { h.hp -= 70; if (h.hp <= 0) this.heroDown(h); }
        this.emit('breath', { x: fx, y: fy, b });
      }
    }
  }
}
