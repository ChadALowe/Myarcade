// Boats (dinghies) carrying raiders in from the sea; raiders sprint for the checkpoint.
// Stage-1 deaths are a simple fall; proper ragdolls replace this in stage 4.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, shoreZ, waveAt, CHECKPOINT, BEACH_HALF } from './terrain.js';
import { colliders } from './world.js';
import { fenceBlock, FENCE_Z } from './fence.js';
import * as SFX from './audio.js';
import { CombatAI, steer } from './ai.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// closest approach of ray (o,d) to segment a-b; returns {t, dist}
function raySeg(o, d, a, b) {
  const u = d, v = _v.copy(b).sub(a), w = _w.copy(o).sub(a);
  const A = 1, B = u.dot(v), C = v.dot(v), D = u.dot(w), E = v.dot(w);
  const den = A * C - B * B;
  let sc, tc;
  if (den < 1e-6) { sc = 0; tc = E / C; } else { sc = (B * E - C * D) / den; tc = (A * E - B * D) / den; }
  tc = Math.max(0, Math.min(1, tc));
  sc = Math.max(0, (tc * B - D)); // re-project
  const px = o.x + u.x * sc - (a.x + v.x * tc), py = o.y + u.y * sc - (a.y + v.y * tc), pz = o.z + u.z * sc - (a.z + v.z * tc);
  return { t: sc, dist: Math.hypot(px, py, pz) };
}
function rayAABB(o, d, min, max) {
  let t0 = 0, t1 = 1e9;
  for (const k of ['x', 'y', 'z']) {
    const inv = 1 / (d[k] || 1e-9);
    let a = (min[k] - o[k]) * inv, b = (max[k] - o[k]) * inv;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t1 < t0) return -1;
  }
  return t0;
}

const SEATS = [[-0.4, 0.3], [0.4, 0.3], [-0.4, -0.8], [0.4, -0.8], [0, -1.5]];
const HULL_MIN = new THREE.Vector3(-1.1, 0, -2.3), HULL_MAX = new THREE.Vector3(1.1, 0.95, 2.3);
const ENG_MIN = new THREE.Vector3(-0.22, 0.1, -2.55), ENG_MAX = new THREE.Vector3(0.22, 1.0, -2.0);

function weaponMeshes(gltf, names) {
  const g = new THREE.Group();
  gltf.scene.traverse(o => { if (o.isMesh && names.includes(o.name)) { const m = o.clone(); m.castShadow = true; g.add(m); } });
  return g;
}

class Raider {
  constructor(src, scene, type = 'runner', A = null) {
    this.type = type;
    this.obj = SkeletonUtils.clone(src.scene);
    this.obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    this.mixer = new THREE.AnimationMixer(this.obj);
    this.act = {};
    for (const c of src.animations) this.act[c.name] = this.mixer.clipAction(c);
    this.head = this.obj.getObjectByName('head'); this.hips = this.obj.getObjectByName('hips');
    this.hp = 100; this.state = 'boat'; this.scene = scene; this.cur = null;
    this.speed = 5.6 + Math.random() * 1.6; this.wob = Math.random() * 10;
    this.offX = (Math.random() - 0.5) * 3;
    this.forearmR = this.obj.getObjectByName('forearmR') || this.obj.getObjectByName('forearm.R');
    if (type === 'gunman' && A) {
      // AK held in the right hand; positioned every frame (aimed at the player when firing)
      this.holder = new THREE.Group();
      const gun = weaponMeshes(A.w_ak, ['Gun', 'Mag']); gun.position.set(0, 0.1, 0.11);
      this.holder.add(gun); this.holder.scale.setScalar(0.85); scene.add(this.holder);
      this.hp = 100;
    }
    if (type === 'rpg' && A) {
      this.holder = new THREE.Group();
      const gun = weaponMeshes(A.w_rpg, ['Gun', 'Warhead']); gun.position.set(0, 0.12, 0.18);
      this.holder.add(gun); this.holder.scale.setScalar(0.9); scene.add(this.holder);
    }
    if (type === 'rusher' && A) {
      const m = weaponMeshes(A.w_machete, ['Gun']); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.26, 0);
      this.forearmR.add(m);
      this.speed = 6.2 + Math.random() * 0.8;
    }
  }
  muzzleWorld() { return this.holder ? this.holder.localToWorld(new THREE.Vector3(0.0, 0.005, 0.86)) : this.head.getWorldPosition(new THREE.Vector3()); }
  updateHolder(target) {
    if (!this.holder || this.state === 'dead') return;
    const hand = this.forearmR.localToWorld(new THREE.Vector3(0, 0.26, 0));
    this.holder.position.copy(hand);
    if (target) this.holder.lookAt(target);
    else {
      const f = new THREE.Vector3(Math.sin(this.obj.rotation.y), -0.55, Math.cos(this.obj.rotation.y));
      if (this.state === 'boat') this.obj.getWorldDirection(f).setY(-0.3);
      this.holder.lookAt(hand.clone().add(f));
    }
  }
  play(name, fade = 0.2, ts = 1) {
    const a = this.act[name]; if (this.cur === a) return;
    a.reset().setEffectiveTimeScale(ts).fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a;
  }
  hitTest(o, d) {
    this.obj.updateMatrixWorld(true);
    const hp = new THREE.Vector3(), hd = new THREE.Vector3(), base = new THREE.Vector3();
    this.hips.getWorldPosition(hp); this.head.getWorldPosition(hd); this.obj.getWorldPosition(base);
    const headC = hd.clone().addScaledVector(UP, 0.15);
    let best = null;
    const h = raySeg(o, d, headC, headC.clone().addScaledVector(UP, 0.02));
    if (h.dist < 0.19) best = { t: h.t, head: true };
    const b = raySeg(o, d, hp, hd);
    if (b.dist < 0.27 && (!best || b.t < best.t - 0.1)) best = { t: b.t, head: false };
    if (this.state !== 'boat') {
      const l = raySeg(o, d, base.clone().addScaledVector(UP, 0.1), hp);
      if (l.dist < 0.2 && (!best || l.t < best.t - 0.1)) best = { t: l.t, head: false, legs: true };
    }
    return best;
  }
}

export class Enemies {
  constructor(scene, assets, fx, hud) {
    this.scene = scene; this.A = assets; this.fx = fx; this.hud = hud;
    this.boats = []; this.raiders = [];
    this.wave = 0; this.toSpawn = 0; this.spawnT = 3; this.breakT = 6;
    this.betweenWaves = false; this.waveBreaches = 0; this.waveKills = 0; this.hpMul = 1;
    this.through = 0; this.kills = 0; this.over = false;
    this.raiderSrc = [assets.raider_a, assets.raider_b, assets.raider_c, assets.raider_robe];   // robe: fictional invader faction
    this.ai = new CombatAI(this, fx);
    this.hooks = null; // set by main: { hitPlayer(dmg, from, melee), playerAlive() }
  }

  startWave() {
    this.wave++; this.toSpawn = 2 + this.wave; this.spawnT = 1.5;
    this.betweenWaves = false; this.waveBreaches = 0; this.waveKills = 0;
    const w = this.wave;
    this.hpMul = 1 + Math.max(0, w - 5) * 0.07;            // raiders toughen up from wave 6
    this.hooks?.waveStart?.(w);
    this.pGun = Math.min(0.38, 0.14 + (w - 1) * 0.05);
    this.pRush = w < 2 ? 0 : Math.min(0.26, 0.08 + (w - 2) * 0.04);
    this.pRpg = w < 3 ? 0 : Math.min(0.12, 0.05 + (w - 3) * 0.015);
    const extra = w === 1 ? 'Some carry rifles — watch for muzzle flashes' : w === 2 ? 'Machete rushers incoming' : 'Gunmen and rushers in the mix';
    this.hud.banner(`WAVE ${this.wave}${w % 4 === 0 ? ' · NIGHT' : ''}`, `${this.toSpawn} boats inbound · ${w % 4 === 0 ? 'Use flares and searchlights' : extra}`);
  }
  rollType() { const r = Math.random(); return r < this.pRpg ? 'rpg' : r < this.pRpg + this.pGun ? 'gunman' : r < this.pRpg + this.pGun + this.pRush ? 'rusher' : 'runner'; }

  spawnBoat() {
    const g = this.A.dinghy.scene.clone(true);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const x0 = (Math.random() * 2 - 1) * (BEACH_HALF - 50);
    const x1 = Math.max(-BEACH_HALF + 40, Math.min(BEACH_HALF - 40, x0 + (Math.random() - 0.5) * 60));
    const boat = {
      g, engine: g.getObjectByName('Engine'), pos: new THREE.Vector3(x0, 0, -190 - Math.random() * 40),
      target: new THREE.Vector3(x1, 0, shoreZ(x1) + 0.5), hp: 220, engHp: 70, state: 'approach', speed: 11,
      riders: [], wakeT: 0, sinkT: 0, smokeT: 0, unloadT: 0,
    };
    const n = 4 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const type = this.wave > 0 ? this.rollType() : 'runner';
      const src = type === 'gunman' ? this.A.raider_b : type === 'rusher' ? this.A.raider_a : type === 'rpg' ? this.A.raider_c : this.raiderSrc[(Math.random() * 3) | 0];
      const r = new Raider(src, this.scene, type, this.A);
      r.hp = 100 * this.hpMul;
      r.boat = boat; r.seat = SEATS[i];
      r.obj.position.set(r.seat[0], -0.48, r.seat[1]);
      r.play('Sit', 0); r.mixer.update(Math.random());
      g.add(r.obj); boat.riders.push(r); this.raiders.push(r);
    }
    this.scene.add(g); this.boats.push(boat);
  }

  // ray test against all boats/raiders; returns nearest {t, kind, ref, head}
  raycast(o, d, skip) {
    let best = null;
    for (const r of this.raiders) {
      if (r.state === 'dead' || r.state === 'through' || (skip && skip.has(r))) continue;
      _o.copy(r.obj.getWorldPosition(_o)); if (_o.distanceTo(o) > 450) continue;
      const h = r.hitTest(o, d);
      if (h && (!best || h.t < best.t)) best = { t: h.t, kind: 'raider', ref: r, head: h.head };
    }
    for (const b of this.boats) {
      if (b.state === 'sunk') continue;
      _m.copy(b.g.matrixWorld).invert();
      const lo = o.clone().applyMatrix4(_m), ld = d.clone().transformDirection(_m);
      const te = rayAABB(lo, ld, ENG_MIN, ENG_MAX);
      if (te >= 0 && (!best || te < best.t)) best = { t: te, kind: 'engine', ref: b };
      const th = rayAABB(lo, ld, HULL_MIN, HULL_MAX);
      if (th >= 0 && (!best || th < best.t)) best = { t: th, kind: 'boat', ref: b };
    }
    return best;
  }

  damage(hit, dmg, dir, src = 'bullet') {
    if (hit.kind === 'raider') {
      const r = hit.ref;
      r.hp -= dmg;
      if (r.hp <= 0) { SFX.sfxKill(); this.kill(r, dir, hit.head, false, !this.ragdolls?.ready && dmg > 150 ? dir.clone().multiplyScalar(4).setY(1.5) : null, Math.min(14, 3 + dmg / 15), src); }
      else SFX.sfxHit(hit.head);
      return { marker: true, kill: r.hp <= 0, head: hit.head };
    }
    const b = hit.ref; SFX.sfxBoatHit();
    if (hit.kind === 'engine' && b.engHp > 0) {
      b.engHp -= dmg;
      if (b.engHp <= 0) { this.hud.feed('ENGINE DISABLED'); }
    }
    b.hp -= dmg * (hit.kind === 'engine' ? 0.5 : 1);
    if (b.hp <= 0 && b.state !== 'sinking' && b.state !== 'sunk') this.sinkBoat(b);
    return { marker: true, boat: true };
  }

  sinkBoat(b, blastPos) {
    b.state = 'sinking'; this.hud.feed('BOAT DESTROYED', '#ffcf5a'); this.hooks?.onBoat?.();
    this.fx.splashBig(b.pos.clone().setY(0.3)); SFX.sfxSplash(0.6);
    for (const r of b.riders) if (r.state === 'boat') {
      const out = new THREE.Vector3((Math.random() - 0.5), 0, (Math.random() - 0.5)).normalize();
      const fling = blastPos ? out.clone().multiplyScalar(4 + Math.random() * 6).setY(6 + Math.random() * 6) : null;
      this.kill(r, out, false, true, fling, 6, 'explosive');
    }
  }

  detach(r) {
    r.obj.updateMatrixWorld(true);
    const p = new THREE.Vector3(), q = new THREE.Quaternion();
    r.obj.getWorldPosition(p); r.obj.getWorldQuaternion(q);
    this.scene.add(r.obj); r.obj.position.copy(p); r.obj.quaternion.copy(q);
    r.boat = null;
  }

  kill(r, dir, head, drown, fling, force = 6, src = 'bullet') {
    this.waveKills++;
    this.hooks?.onKill?.(r, { head, src, type: r.type });
    let carry = null;
    if (r.state === 'boat' && r.boat) {
      const b = r.boat; carry = b.state === 'approach' ? new THREE.Vector3(Math.sin(b.heading || 0), 0, Math.cos(b.heading || 0)).multiplyScalar(b.engHp > 0 ? Math.min(b.speed, 8) : 1) : new THREE.Vector3();
    }
    if (r.state === 'boat') this.detach(r);
    r.state = 'dead'; r.deadT = 0; if (src !== 'ally') this.kills++;   // KILLS counts yours only
    // physics ragdoll (falls back to the simple fall below if physics isn't loaded)
    if (this.ragdolls && this.ragdolls.ready) {
      const vel = (carry || (r.vel ? r.vel.clone() : new THREE.Vector3())).clone();
      let hit = null;
      if (fling) vel.add(fling); else { hit = dir.clone().setY(0).normalize().multiplyScalar(force); hit.y = force * 0.12; }
      if (this.ragdolls.spawn(r, { vel, hit, at: head ? 'head' : 'spine' })) fling = null;
    }
    if (fling) { r.fling = fling.clone(); r.spinAxis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); r.spinV = 6 + Math.random() * 8; }
    r.fallDir = Math.atan2(dir.x, dir.z); r.drown = drown || heightAt(r.obj.position.x, r.obj.position.z) < -0.3;
    r.mixer.stopAllAction();
    if (r.holder) { const hp = r.holder.position; r.holder.position.set(hp.x + (Math.random() - 0.5), heightAt(hp.x, hp.z) + 0.05, hp.z + (Math.random() - 0.5)); r.holder.rotation.set(0, Math.random() * 6, Math.PI / 2); }
    if (!r.ragdoll) { const pose = r.act['Idle']; pose.reset().play(); pose.paused = true; }
    r.startRot = r.obj.rotation.y;
    if (src === 'ally') this.hud.feed('SQUAD KILL', '#9fe07a');
    else this.hud.feed(head ? 'HEADSHOT' : fling && fling.y > 3 ? 'EXPLOSIVE KILL' : drown ? 'THROWN OVERBOARD' : 'KILL', head ? '#ff5a4a' : fling && fling.y > 3 ? '#ffb040' : '#ffffff');
    this.hud.score(this.kills);
  }

  update(dt, t, player) {
    const playerPos = player.pos || player;
    const hooks = this.hooks && player.pos ? this.hooks : null;
    // wave flow
    if (!this.over && this.wave > 0) {
      if (this.toSpawn > 0) {
        this.spawnT -= dt;
        if (this.spawnT <= 0) { this.spawnBoat(); this.toSpawn--; this.spawnT = 5 + Math.random() * 4; }
      } else if (!this.betweenWaves && this.boats.every(b => b.state !== 'approach') && this.raiders.every(r => r.state === 'dead' || r.state === 'through' || r.state === 'gone')) {
        this.betweenWaves = true;
        if (this.hooks?.waveCleared) this.hooks.waveCleared(this.wave, { breaches: this.waveBreaches, kills: this.waveKills });
        else { this.breakT = 8; }
      } else if (this.betweenWaves && !this.hooks?.waveCleared) {
        this.breakT -= dt; if (this.breakT <= 0) this.startWave();
      }
    }
    let engine = 0;
    // boats
    for (const b of this.boats) {
      const toT = _d.copy(b.target).sub(b.pos); toT.y = 0;
      const dist = toT.length();
      if (b.state === 'approach') {
        const stalled = b.engHp <= 0;
        const sp = stalled ? 1.0 : Math.min(b.speed, 2.5 + dist * 0.35);
        toT.normalize();
        b.pos.addScaledVector(toT, sp * dt);
        b.heading = Math.atan2(toT.x, toT.z);
        const ground = heightAt(b.pos.x + toT.x * 2, b.pos.z + toT.z * 2);
        if (ground > -0.35 || dist < 0.6) { b.state = 'beached'; b.unloadT = 0.4; }
        if (!stalled) {
          engine += Math.max(0, 1 - b.pos.distanceTo(playerPos) / 140);
          b.wakeT -= dt; if (b.wakeT <= 0) {
            b.wakeT = 0.09; this.fx.wake(b.g.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.1, -2.6)));
            if (sp > 6) this.fx.puff(b.g.localToWorld(new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * 0.7, 0.3, 1.9)), '#ffffff', 0.45, 1, 0.6, 1.8, 1.6);
          }
        } else { b.smokeT -= dt; if (b.smokeT <= 0) { b.smokeT = 0.15; this.fx.puff(b.g.localToWorld(new THREE.Vector3(0, 1.1, -2.25)), '#333333', 0.5, 1, 1.5, 1.5, 0.4); } }
      } else if (b.state === 'beached') {
        b.unloadT -= dt;
        const rider = b.riders.find(r => r.state === 'boat');
        if (rider && b.unloadT <= 0) {
          b.unloadT = 0.35;
          this.detach(rider);
          const side = rider.seat[0] < 0 ? -1 : 1;
          rider.obj.position.add(new THREE.Vector3(Math.cos(b.heading) * side * 1.3, 0, -Math.sin(b.heading) * side * 1.3));
          if (rider.type === 'runner') { rider.state = 'run'; rider.play('Sprint', 0.25, 1.15); }
          else { rider.state = 'fight'; rider.ai = null; rider.play(rider.type === 'rusher' ? 'Sprint' : 'Run', 0.25, 1.1); }
        }
      } else if (b.state === 'sinking') {
        b.sinkT += dt;
        if (b.sinkT > 6) { b.state = 'sunk'; this.scene.remove(b.g); }
      }
      // float on waves
      const gy = heightAt(b.pos.x, b.pos.z);
      const wy = waveAt(b.pos.x, b.pos.z, t);
      let y = b.state === 'sinking' ? wy - b.sinkT * 0.45 : Math.max(wy + 0.02, gy + 0.03);
      b.g.position.set(b.pos.x, y, b.pos.z);
      const fw = new THREE.Vector3(Math.sin(b.heading || 0), 0, Math.cos(b.heading || 0));
      const pitch = b.state === 'sinking' ? -0.25 - b.sinkT * 0.05 :
        b.state === 'beached' ? -0.06 : (waveAt(b.pos.x + fw.x * 2, b.pos.z + fw.z * 2, t) - waveAt(b.pos.x - fw.x * 2, b.pos.z - fw.z * 2, t)) * -0.25 - 0.08;
      const roll = b.state === 'sinking' ? b.sinkT * 0.12 : (waveAt(b.pos.x + fw.z, b.pos.z - fw.x, t) - wy) * 0.4;
      b.g.rotation.set(pitch, b.heading || 0, roll, 'YXZ');
    }
    this.boats = this.boats.filter(b => b.state !== 'sunk');

    // raiders
    this.listener = playerPos;
    for (const r of this.raiders) {
      if (!r.ragdoll) r.mixer.update(dt);
      if (r.state === 'run' || r.state === 'fight') {  // track velocity so ragdolls keep momentum
        const o = r.obj.position;
        if (heightAt(o.x, o.z) < -0.08 && r.lastPos && (r.splT = (r.splT || 0) - dt) <= 0) { r.splT = 0.22; this.fx.puff(new THREE.Vector3(o.x, 0.05, o.z), '#eef8f8', 0.35, 2, 0.5, 1.6, 0.8); }
        if (r.lastPos && dt > 0) (r.vel || (r.vel = new THREE.Vector3())).copy(o).sub(r.lastPos).divideScalar(dt);
        (r.lastPos || (r.lastPos = new THREE.Vector3())).copy(o);
      }
      // armed raiders fight whichever of you or your squad they have picked
      const ally = hooks && this.squad && r.type !== 'runner' && (r.state === 'fight' || r.state === 'boat') ? this.squad.foeFor(r, player, dt) : null;
      const foe = ally || player, fh = ally ? ally.hooks : hooks;
      if (hooks && r.state === 'fight') {
        if (r.type === 'gunman' || r.type === 'rpg') this.ai.gunman(r, dt, foe, fh);
        else if (r.type === 'rusher') this.ai.rusher(r, dt, foe, fh);
      } else if (hooks && r.state === 'boat' && r.type === 'gunman' && r.boat && r.boat.state === 'approach') this.ai.boatGunner(r, dt, foe, fh);
      if (r.holder && r.state !== 'dead') { r.obj.updateMatrixWorld(true); r.updateHolder((r.ai && r.ai.mode === 'peek') || (r.state === 'boat' && r.ai && r.ai.burst > 0) ? (player.pos ? this.ai.playerChest(foe) : null) : null); }
      if (r.state === 'run') {
        const o = r.obj.position;
        const tgt = _d.set(CHECKPOINT.x + r.offX, 0, CHECKPOINT.z + 2).sub(o); tgt.y = 0;
        // head for the road when close to the dunes, else straight
        const dist = tgt.length();
        // line up with the opening in the fence before going through the barrier
        const gx = r.offX;
        if (Math.abs(o.x - gx) > 1.2 && o.z < FENCE_Z - 3) tgt.set(gx - o.x, 0, FENCE_Z - 6 - o.z);
        tgt.normalize();
        r.wob += dt;
        tgt.x += Math.sin(r.wob * 1.3) * 0.15;
        tgt.normalize(); steer(r, tgt, dt);
        const depth = Math.max(0, -heightAt(o.x, o.z));
        const sp = r.speed / (1 + depth * 1.5);
        const before = { x: o.x, z: o.z };
        o.x += tgt.x * sp * dt; o.z += tgt.z * sp * dt;
        fenceBlock(before, o, 0.35);
        o.y = Math.max(heightAt(o.x, o.z), -1.2);
        const want = Math.atan2(tgt.x, tgt.z);
        let da = want - r.obj.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
        r.obj.rotation.set(0, r.obj.rotation.y + da * Math.min(1, dt * 8), 0);
        if (dist < 3.5) {
          r.state = 'through'; this.scene.remove(r.obj); this.through++; this.waveBreaches++;
          this.hud.through(this.through);
          if (this.through >= 100 && !this.over) { this.over = true; this.hud.gameOver(this.wave, this.kills); }
        }
      } else if (r.state === 'dead' && r.ragdoll) {
        r.deadT += dt;
        if (!r.pool && (r.ragdoll.frozen || r.deadT > 3)) {   // blood pool once the body settles on dry ground
          r.pool = true; const hp = r.ragdoll.bones.hips.getWorldPosition(new THREE.Vector3()), gy = heightAt(hp.x, hp.z);
          if (gy > 0.05 && hp.y - gy < 0.6) this.fx.decal(hp.setY(gy), 'blood');
        }
        if (r.deadT > 16) r.obj.position.y -= dt * 0.25;  // sink into the sand before removal
        if (r.deadT > 20) { this.ragdolls.remove(r.ragdoll); this.scene.remove(r.obj); if (r.holder) this.scene.remove(r.holder); r.state = 'gone'; }
      } else if (r.state === 'dead' && r.fling) {
        // airborne body from an explosion (proper ragdolls arrive in stage 4)
        const o = r.obj.position;
        r.fling.y -= 14 * dt; o.addScaledVector(r.fling, dt);
        r.obj.rotateOnWorldAxis(r.spinAxis, r.spinV * dt);
        const g = heightAt(o.x, o.z);
        if (o.y <= Math.max(g, -0.3) && r.fling.y < 0) {
          if (g < -0.3) { this.fx.impact(o.clone().setY(0.2), 'water'); r.drown = true; }
          else this.fx.impact(o.clone(), 'ground');
          r.fallDir = Math.atan2(-r.fling.x, -r.fling.z); r.fling = null; r.deadT = 0.3;
        }
      } else if (r.state === 'dead') {
        r.deadT += dt;
        if (!r.pool && r.deadT > 0.8) { r.pool = true; const o = r.obj.position, gy = heightAt(o.x, o.z); if (gy > 0.05) this.fx.decal(new THREE.Vector3(o.x, gy, o.z), 'blood'); }
        const k = Math.min(1, r.deadT / 0.45), e = k * k;
        r.obj.rotation.set(0, r.fallDir + Math.PI, 0);
        r.obj.rotateX(-e * Math.PI / 2 * 0.97);
        const o = r.obj.position;
        if (r.drown) { o.y = Math.max(o.y - dt * 0.6, heightAt(o.x, o.z) - 0.5); if (!r.splashed) { r.splashed = 1; this.fx.impact(o.clone().setY(0.2), 'water'); SFX.sfxSplash(0.25); } }
        else o.y = heightAt(o.x, o.z) + 0.1;
        if (r.deadT > 14) { o.y -= dt * 0.3; }
        if (r.deadT > 18) { this.scene.remove(r.obj); if (r.holder) this.scene.remove(r.holder); r.state = 'gone'; }
      }
    }
    this.raiders = this.raiders.filter(r => r.state !== 'gone' && r.state !== 'through');
    return engine;
  }

  // explosion: area damage, bodies flung outward, boats holed
  blast(pos, radius, power) {
    const c = new THREE.Vector3();
    for (const r of this.raiders) {
      if (r.state === 'through' || r.state === 'gone') continue;
      r.obj.getWorldPosition(c); c.y += 0.9;
      const d = c.distanceTo(pos);
      if (d > radius) continue;
      const k = 1 - d / radius;
      const out = c.clone().sub(pos); out.y = 0; if (out.lengthSq() < 0.01) out.set(Math.random() - 0.5, 0, Math.random() - 0.5); out.normalize();
      const fling = out.multiplyScalar(5 + 10 * k).setY(5 + 9 * k);
      if (r.state === 'dead') { if (r.ragdoll) continue; if (!r.fling && r.deadT < 12) { r.fling = fling; r.spinAxis = new THREE.Vector3(Math.random() - 0.5, 0.2, Math.random() - 0.5).normalize(); r.spinV = 8; } continue; }
      r.hp -= power * (0.25 + 0.75 * k);
      if (r.hp <= 0) this.kill(r, out, false, false, fling, 6, 'explosive');
    }
    for (const b of this.boats) {
      if (b.state === 'sinking' || b.state === 'sunk') continue;
      const d = b.pos.distanceTo(pos.clone().setY(b.pos.y));
      if (d > radius + 2.5) continue;
      b.hp -= power * (1 - Math.max(0, d - 2.5) / radius);
      b.engHp -= power * 0.5;
      if (b.hp <= 0) this.sinkBoat(b, pos);
    }
    if (this.ragdolls) this.ragdolls.blast(pos, radius, power, this.raiders);
  }

  // for the HUD compass: inbound boats
  contacts() { return this.boats.filter(b => b.state === 'approach').map(b => b.pos); }
  // gunmen who fired in the last 2.5 s (shown on the compass like CoD's red pings)
  shooters() { const now = performance.now(); return this.raiders.filter(r => r.state !== 'dead' && r.lastShot && now - r.lastShot < 2500).map(r => r.obj.getWorldPosition(new THREE.Vector3())); }
}
