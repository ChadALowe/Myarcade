// Recruitable teammates (up to four): they hold a post, use cover, fight, can be knocked down and revived.
// An Ally exposes the same fields the enemy AI reads from the player (pos, crouching, ...), so raiders can target him.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { heightAt } from './terrain.js';
import { spawnPoints } from './world.js';
import { losBlocked, steer } from './ai.js';
import { fenceBlock } from './fence.js';
import * as SFX from './audio.js';

// acc: [min, max, base, metres per 1.0 lost]. Hit chance = base - distance / falloff, clamped.
export const RECRUITS = {
  rifleman: { name: 'RIFLEMAN', short: 'RIFLE', price: 1000, model: 'soldier', gun: 'w_m4', hp: 150, range: 80, mag: 30, reload: 2.5, dmg: [28, 38],
    acc: [0.16, 0.5, 0.6, 170], burst: [4, 4], rof: 0.11, pause: [0.4, 0.75], aim: [0.25, 0.45], engage: [2.5, 4.5], duck: [0.7, 1.5],
    desc: 'All-rounder for closer raiders.' },
  gunner: { name: 'MACHINE GUNNER', short: 'GUNNER', price: 2000, model: 'soldier_mg', gun: 'w_lmg', hp: 190, range: 75, mag: 100, reload: 5, dmg: [24, 34],
    acc: [0.14, 0.4, 0.5, 230], burst: [9, 15], rof: 0.085, pause: [0.5, 0.9], aim: [0.5, 0.8], engage: [5, 8], duck: [0.8, 1.5], groups: true,
    desc: 'Long bursts into groups. Tough, but slow to reload.' },
  marksman: { name: 'MARKSMAN', short: 'MARKSMAN', price: 2500, model: 'soldier_dmr', gun: 'w_m14', hp: 130, range: 190, mag: 5, reload: 4, dmg: [115, 160],
    acc: [0.3, 0.65, 0.75, 500], burst: [1, 1], rof: 0.1, pause: [2.6, 3.6], aim: [0.8, 1.4], engage: [6, 9], duck: [1, 2], boats: true,
    desc: 'Slow, accurate long shots, including into boats. Fragile.' },
};
export const SQUAD_MAX = 4;
export const REVIVE_TIME = 20;
const REVIVE_RANGE = 2.4;
const MAX_ATTACKERS = 3;               // raiders that will pick on one teammate while the player is alive

// each post has four spots just behind cover, filled in order
export const POSTS = {
  barrier: { label: 'AT THE BARRIER', slots: () => [[-6.7, 73.2], [6.3, 71.3], [-5.2, 73.2], [7.8, 71.4]] },
  // the sandbag position closest to where you are now (spawnPoints sit 5 m behind each one's centre)
  sandbags: { label: 'AT THE SANDBAGS NEAREST YOU', slots: p => {
    const s = spawnPoints.reduce((a, b) => Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a);
    return [[0.8, -8], [-0.8, -8], [2.3, -7.4], [-2.3, -7.4]].map(([x, z]) => [s.x + x, s.z + z]);
  } },
};

const _v = new THREE.Vector3(), _t = new THREE.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);

class Ally {
  constructor(type, post, squad) {
    this.type = type; this.T = RECRUITS[type]; this.squad = squad; this.post = post;
    const A = squad.A, model = A[this.T.model];
    this.obj = SkeletonUtils.clone(model.scene);
    this.obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    this.mixer = new THREE.AnimationMixer(this.obj);
    this.act = {}; for (const c of model.animations) this.act[c.name] = this.mixer.clipAction(c);
    this.forearmR = this.obj.getObjectByName('forearmR') || this.obj.getObjectByName('forearm.R');
    this.holder = new THREE.Group();
    const gun = new THREE.Group();
    A[this.T.gun].scene.traverse(o => { if (o.isMesh && (o.name === 'Gun' || o.name === 'Mag')) { const m = o.clone(); m.castShadow = true; gun.add(m); } });
    gun.position.set(0, 0.1, 0.11); this.holder.add(gun); this.holder.scale.setScalar(0.85);
    this.muzzle = A[this.T.gun].scene.getObjectByName('Muzzle').position.clone().add(gun.position);
    // run in from a few metres behind the post
    this.obj.position.set(post.x, heightAt(post.x, post.z + 5), post.z + 5);
    squad.scene.add(this.obj); squad.scene.add(this.holder);
    // the fields enemy AI treats as a target
    this.pos = this.obj.position; this.isAlly = true; this.crouching = false; this.sprinting = false; this.sliding = false; this.vehicle = null;
    this.hp = this.T.hp; this.mag = this.T.mag; this.invuln = 2; this.sinceHit = 99;
    this.state = 'moving'; this.t = 0; this.shotT = 0; this.burst = 0; this.scanT = 0; this.target = null; this.moveT = 0; this.cur = null;
    this.play('Run');
    this.hooks = { playerAlive: () => this.up, hitPlayer: dmg => this.damage(dmg), fireRocket: (f, d) => squad.enemies.hooks.fireRocket(f, d) };
  }
  get up() { return this.state !== 'down' && this.state !== 'lost'; }

  play(name, fade = 0.2) {
    const a = this.act[name]; if (!a || this.cur === a) return;
    a.paused = false; a.reset().fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a;
  }
  face(x, z, dt, rate = 10) {
    const want = Math.atan2(x - this.pos.x, z - this.pos.z);
    let da = want - this.obj.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
    this.obj.rotation.set(0, this.obj.rotation.y + da * Math.min(1, dt * rate), 0);
  }

  damage(dmg) {
    if (!this.up || this.invuln > 0) return false;
    this.hp -= dmg; this.sinceHit = 0;
    this.squad.fx.impact(this.pos.clone().setY(this.pos.y + (this.crouching ? 0.8 : 1.2)), 'blood');
    if (this.state === 'engage' && Math.random() < 0.3) this.t = Math.min(this.t, 0.4);   // duck when shot at
    if (this.hp <= 0) this.knockDown();
    return true;
  }
  knockDown() {
    this.hp = 0; this.state = 'down'; this.t = REVIVE_TIME; this.crouching = true; this.target = null;
    this.mixer.stopAllAction(); this.cur = null; const idle = this.act.Idle; idle.reset().play(); idle.paused = true; this.mixer.update(0);
    this.obj.rotation.set(0, this.obj.rotation.y, 0); this.obj.rotateX(-Math.PI / 2 * 0.97);
    this.pos.y = heightAt(this.pos.x, this.pos.z) + 0.15;
    this.holder.position.set(this.pos.x + 0.6, heightAt(this.pos.x + 0.6, this.pos.z) + 0.06, this.pos.z);
    this.holder.rotation.set(0, Math.random() * 6, Math.PI / 2);
    this.squad.hud.feed(`${this.T.name} DOWN · REVIVE HIM WITHIN ${REVIVE_TIME} s`, '#ff9a5a');
    SFX.sfxDown();
  }
  revive() {
    if (this.state !== 'down') return false;
    this.hp = Math.round(this.T.hp * 0.6); this.invuln = 3; this.mag = this.T.mag;
    this.obj.rotation.set(0, this.obj.rotation.y, 0); this.pos.y = heightAt(this.pos.x, this.pos.z);
    this.act.Idle.paused = false; this.state = 'moving'; this.moveT = 0; this.play('Run');
    this.squad.hud.feed(`${this.T.name} REVIVED`, '#9fe07a'); SFX.sfxPlateIn();
    return true;
  }

  chestOf(r) {
    if (r.state === 'boat') { r.obj.updateWorldMatrix(true, true); const h = r.head.getWorldPosition(new THREE.Vector3()); h.y -= 0.15; return h; }
    r.obj.getWorldPosition(_t); return _t.clone().setY(_t.y + (r.ai && r.ai.mode === 'cover' ? 0.8 : 1.15));
  }
  // who this recruit is able to shoot at: only the marksman picks people out of boats
  valid(r) { return r.state === 'run' || r.state === 'fight' || (!!this.T.boats && r.state === 'boat'); }
  inRange(r) { return r.obj.getWorldPosition(_t).distanceTo(this.pos) < this.T.range; }
  canSee(r) {
    const eye = _v.set(this.pos.x, heightAt(this.pos.x, this.pos.z) + 1.45, this.pos.z);
    return !losBlocked(eye, this.chestOf(r));
  }
  findTarget() {
    const raiders = this.squad.enemies.raiders.filter(r => this.valid(r));
    const scored = [];
    for (const r of raiders) {
      const p = r.obj.getWorldPosition(new THREE.Vector3()), d = p.distanceTo(this.pos);
      if (d >= this.T.range) continue;
      let score = d;
      if (r.type === 'rusher' && d < 15) score *= 0.3;                    // deal with anyone charging him first
      if (this.T.boats && r.state === 'fight') score *= 0.5;              // marksman: pick off dug-in shooters
      if (this.T.groups) score -= 7 * raiders.filter(q => q !== r && q.obj.position.distanceTo(r.obj.position) < 8 && q.state === r.state).length;
      scored.push({ r, score });
    }
    scored.sort((a, b) => a.score - b.score);
    return scored.find(c => this.canSee(c.r))?.r || null;
  }

  fire() {
    const r = this.target, E = this.squad.enemies, fx = this.squad.fx;
    this.obj.updateMatrixWorld(true);
    const from = this.holder.localToWorld(this.muzzle.clone());
    const to = this.chestOf(r), d = from.distanceTo(to);
    SFX.sfxEnemyShot(from.distanceTo(this.squad.player.pos));
    fx.puff(from, '#ffd070', 0.25, 1, 0.06, 0, 0, { fire: true, grow: 0.2 });
    this.mag--;
    const blocked = losBlocked(from, to);
    if (blocked) { fx.tracer(from, blocked); return; }
    const [lo, hi, top, fall] = this.T.acc;
    let p = Math.max(lo, Math.min(hi, top - d / fall));              // deliberately worse than a good player
    if (r.state === 'run' || r.state === 'boat') p *= 0.8;
    if (Math.random() >= p) { fx.tracer(from, to.add(new THREE.Vector3(rand(-1.5, 1.5), rand(-0.5, 1.2), rand(-1.5, 1.5)))); return; }
    fx.tracer(from, to); fx.impact(to, 'blood');
    r.hp -= rand(...this.T.dmg);
    if (r.hp <= 0) { const dir = to.clone().sub(from).setY(0).normalize(); E.kill(r, dir, false, false, null, 4, 'ally'); this.target = null; }
  }

  update(dt) {
    if (this.state === 'lost') { this.t -= dt; return; }
    if (this.state === 'down') {
      this.t -= dt;
      if (this.t <= 0) { this.state = 'lost'; this.t = 5; this.squad.hud.feed(`${this.T.name} LOST · HIRE A REPLACEMENT IN THE SHOP`, '#ff5a4a'); }
      return;
    }
    this.mixer.update(dt);
    this.invuln = Math.max(0, this.invuln - dt); this.sinceHit += dt;
    if (this.sinceHit > 4 && this.hp < this.T.hp) this.hp = Math.min(this.T.hp, this.hp + 20 * dt);
    const o = this.pos;
    if (this.state === 'moving') {
      this.crouching = false;
      const dx = this.post.x - o.x, dz = this.post.z - o.z, dist = Math.hypot(dx, dz);
      this.moveT += dt;
      if (dist < 0.5 || this.moveT > 5) {
        o.x = this.post.x; o.z = this.post.z; this.state = 'cover'; this.t = 0.4; this.play('Crouch', 0.25);
        this.obj.rotation.set(0, Math.PI, 0);                       // face the sea
      } else {
        const v = _v.set(dx / dist, 0, dz / dist); if (dist > 2) steer(this, v, dt);
        const before = { x: o.x, z: o.z };
        o.x += v.x * Math.min(dist, 5.4 * dt); o.z += v.z * Math.min(dist, 5.4 * dt);
        fenceBlock(before, o, 0.35);
        this.face(o.x + v.x, o.z + v.z, dt);
      }
    } else {
      this.t -= dt; this.scanT -= dt;
      if (this.target && !this.valid(this.target)) this.target = null;
      // stay on one raider until he's dead or out of sight, unless a machete is closing in
      if (this.scanT <= 0) {
        this.scanT = 0.4;
        const c = this.target, keep = c && this.inRange(c) && this.canSee(c);
        const n = this.findTarget();
        if (!keep || (n && n.type === 'rusher' && n.obj.position.distanceTo(this.pos) < 15)) this.target = n;
      }
      if (this.target) { const tp = this.target.obj.getWorldPosition(_t); this.face(tp.x, tp.z, dt); }
      if (this.state === 'cover') {
        this.crouching = true;
        if (this.t <= 0) {
          if (this.mag <= 0) this.mag = this.T.mag;
          if (this.target) { this.state = 'engage'; this.t = rand(...this.T.engage); this.shotT = rand(...this.T.aim); this.burst = 0; this.play('Aim', 0.18); }
        }
      } else {
        this.crouching = false; this.shotT -= dt;
        if (this.target && this.shotT <= 0 && this.mag > 0) {
          if (this.burst <= 0) { this.burst = Math.round(rand(...this.T.burst)); if (!this.canSee(this.target)) { this.target = null; this.burst = 0; } }
          if (this.target) { this.fire(); this.burst--; this.shotT = this.burst > 0 && this.mag > 0 ? this.T.rof : rand(...this.T.pause); }
        }
        if (this.mag <= 0) { this.state = 'cover'; this.t = this.T.reload; this.play('Crouch', 0.2); SFX.sfxShell(); }
        else if (this.t <= 0) { this.state = 'cover'; this.t = rand(...this.T.duck); this.play('Crouch', 0.2); }
      }
    }
    if (this.state !== 'moving') o.y = heightAt(o.x, o.z);
    else o.y = Math.max(heightAt(o.x, o.z), -1.2);
    // rifle in hand: pointed at the target when standing to shoot, held low otherwise
    this.obj.updateMatrixWorld(true);
    const hand = this.forearmR.localToWorld(new THREE.Vector3(0, 0.26, 0));
    this.holder.position.copy(hand);
    if (this.state === 'engage' && this.target) this.holder.lookAt(this.chestOf(this.target));
    else this.holder.lookAt(hand.x + Math.sin(this.obj.rotation.y), hand.y - 0.55, hand.z + Math.cos(this.obj.rotation.y));
  }
}

export class Squad {
  constructor(scene, assets, fx, enemies, player, hud) {
    Object.assign(this, { scene, A: assets, fx, enemies, player, hud });
    this.allies = [];
  }
  get size() { return this.allies.filter(a => a.state !== 'lost').length; }
  get full() { return this.size >= SQUAD_MAX; }
  hire(type, postKey) {
    if (this.full) return null;
    const slots = POSTS[postKey].slots(this.player.pos);
    const free = slots.find(([x, z]) => !this.allies.some(a => a.state !== 'lost' && Math.hypot(a.post.x - x, a.post.z - z) < 1)) || slots[0];
    const a = new Ally(type, { x: free[0], z: free[1] }, this);
    this.allies.push(a);
    return a;
  }
  update(dt) {
    for (const a of this.allies) a.update(dt);
    this.allies = this.allies.filter(a => {
      if (a.state !== 'lost' || a.t > 0) return true;
      this.scene.remove(a.obj); this.scene.remove(a.holder); return false;
    });
  }
  healAll() { for (const a of this.allies) if (a.up) { a.hp = a.T.hp; a.mag = a.T.mag; } }
  // a downed teammate close enough to revive
  reviveTarget(p) {   // if two are in reach, the one with the least time left
    return this.allies.filter(a => a.state === 'down' && Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < REVIVE_RANGE).sort((a, b) => a.t - b.t)[0] || null;
  }

  // who should this raider fight: the player or a teammate? Re-decided every couple of seconds.
  foeFor(r, player, dt) {
    r.foeT = (r.foeT || 0) - dt;
    if (r.foe && !r.foe.up) { r.foe = null; r.foeT = 0; }
    if (r.foeT <= 0) {
      r.foeT = rand(1.5, 2.5);
      const o = r.obj.getWorldPosition(_v);
      const dp = player.alive ? Math.hypot(o.x - player.pos.x, o.z - player.pos.z) : Infinity;
      let best = null, bd = dp * 0.9;
      for (const a of this.allies) {
        if (!a.up) continue;
        const busy = this.enemies.raiders.filter(q => q !== r && q.foe === a && q.state !== 'dead').length;
        if (player.alive && busy >= MAX_ATTACKERS) continue;
        const d = Math.hypot(o.x - a.pos.x, o.z - a.pos.z);
        if (d < bd) { bd = d; best = a; }
      }
      r.foe = best;
    }
    return r.foe;
  }
  // enemy rockets
  hitTest(p) { return this.allies.some(a => a.up && p.distanceTo(_v.set(a.pos.x, a.pos.y + 1, a.pos.z)) < 1.2); }
  blast(pos, radius, power) {
    for (const a of this.allies) {
      const d = pos.distanceTo(_v.set(a.pos.x, a.pos.y + 1, a.pos.z));
      if (d < radius) a.damage(power * 0.32 * (1 - d / radius));
    }
  }

  // floating name tags; a downed teammate's tag stays pinned to the screen edge so you can find him
  drawTags(camera, show) {
    this.tags ||= [];
    while (this.tags.length < this.allies.length) { const e = document.createElement('div'); e.className = 'allytag shadow'; document.querySelector('#hud').appendChild(e); this.tags.push(e); }
    let pinned = 0;
    this.tags.forEach((e, i) => {
      const a = this.allies[i];
      if (!a || !show || a.state === 'lost') { e.style.display = 'none'; return; }
      const down = a.state === 'down', dist = Math.hypot(a.pos.x - this.player.pos.x, a.pos.z - this.player.pos.z);
      camera.updateMatrixWorld();
      const v = _v.set(a.pos.x, a.pos.y + (down ? 0.9 : a.crouching ? 1.7 : 2.15), a.pos.z).applyMatrix4(camera.matrixWorldInverse);
      const behind = v.z > 0; v.applyMatrix4(camera.projectionMatrix);
      let x = behind ? -v.x : v.x, y = behind ? -v.y : v.y;
      const off = behind || Math.abs(x) > 0.85 || y > 0.6 || y < -0.6;
      if (off && !down) { e.style.display = 'none'; return; }
      if (off) {
        if (behind) { x = x < 0 ? -0.74 : 0.74; y = 0; }
        x = Math.max(-0.74, Math.min(0.74, x)); y = Math.max(-0.35, Math.min(0.4, y));
      }
      // stack pinned tags so two downed teammates don't hide each other
      const lift = off ? pinned++ * 26 : 0;
      if (!down && dist > 120) { e.style.display = 'none'; return; }
      e.style.display = 'block'; e.classList.toggle('down', down);
      e.style.left = ((x + 1) / 2 * innerWidth) + 'px'; e.style.top = ((1 - y) / 2 * innerHeight - lift) + 'px';
      e.textContent = down ? `✚ REVIVE ${a.T.short} ${Math.ceil(a.t)}s · ${Math.round(dist)} m` : `▼ ${a.T.name}`;
    });
  }
  status() {   // one line per teammate
    return this.allies.map(a => `${a.T.short} ${a.state === 'down' ? `DOWN ${Math.ceil(a.t)}s` : a.state === 'lost' ? 'LOST' : `${Math.ceil(a.hp / a.T.hp * 100)}%`}`).join('\n');
  }
}
