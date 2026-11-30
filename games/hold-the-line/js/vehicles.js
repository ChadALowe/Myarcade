// Drivable vehicles: quad bike + pickup technical with a .50 cal turret.
// Arcade physics over the heightfield (jumps off dunes), collisions, run-overs, damage, destruction and respawn.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { heightAt, CHECKPOINT } from './terrain.js';
import { colliders } from './world.js';
import { fenceBlock } from './fence.js';
import * as SFX from './audio.js';

const TYPES = {
  quad: { name: 'QUAD', file: 'quad', body: 'Quad', wheels: ['QWheelFL', 'QWheelFR', 'QWheelRL', 'QWheelRR'], r: 0.3,
    maxSpeed: 25, accel: 13, brake: 26, reverse: 7, steer: 0.62, wheelbase: 1.24, track: 1.1, clear: 0.0, hp: 260, radius: 1.2,
    seat: new THREE.Vector3(0, 0.55, -0.35), cam: { dist: 6, height: 2.6 }, protect: 0.65, spawn: { x: 9, z: 66, h: Math.PI } },
  truck: { name: 'TECHNICAL', file: 'truck', body: 'Truck', wheels: ['TWheelFL', 'TWheelFR', 'TWheelRL', 'TWheelRR'], r: 0.45,
    maxSpeed: 21, accel: 8.5, brake: 18, reverse: 6, steer: 0.55, wheelbase: 3.2, track: 1.76, clear: 0.0, hp: 650, radius: 2.4,
    seat: new THREE.Vector3(-0.45, 0.65, 0.75), gunner: new THREE.Vector3(0, 0.95, -1.75), cam: { dist: 10, height: 3.8 }, protect: 0.25, protectGun: 0.55,
    spawn: { x: -10, z: 66, h: Math.PI } },
};
export const MG50 = { name: '.50 CAL', dmg: [60, 45], range: [90, 300], head: 1.5, pierce: 2, tracer: 1, pellets: 1, rpm: 520 };

export class Vehicles {
  constructor(scene, A, fx, enemies, player, hud) {
    Object.assign(this, { scene, A, fx, enemies, player, hud });
    this.list = [];
    this.ctrl = { throttle: 0, steer: 0 };
    this.camYaw = 0; this.camPitch = 0.12; this.lookIdle = 0;
    this.heat = 0; this.overheat = 0; this.fireCd = 0;
    for (const k of ['quad', 'truck']) this.list.push(this.make(k));
    // a soldier model for the driver / gunner (third person)
    this.rider = SkeletonUtils.clone(A.soldier.scene);
    this.rider.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    this.riderMix = new THREE.AnimationMixer(this.rider);
    this.riderAct = {}; for (const c of A.soldier.animations) this.riderAct[c.name] = this.riderMix.clipAction(c);
    this.rider.visible = false; scene.add(this.rider);
    this.engine = null;
  }

  make(type) {
    const T = TYPES[type], g = this.A[T.file].scene.clone(true);
    const root = new THREE.Group(); root.add(g);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const wheels = T.wheels.map(n => g.getObjectByName(n));
    const v = { type, T, root, g, wheels, pos: new THREE.Vector3(), heading: 0, speed: 0, vy: 0, steer: 0, pitch: 0, roll: 0, y: 0,
      hp: T.hp, dead: false, respawnT: 0, burnT: 0, seat: null, spin: 0, air: 0 };
    if (type === 'truck') {
      v.turret = g.getObjectByName('Turret'); v.mg = g.getObjectByName('MG');
      // re-parent the gun to the turret so it yaws with it
      v.turret.attach(v.mg);
      v.muzzleLocal = new THREE.Vector3(0, 0.02, 1.18);
    }
    this.scene.add(root);
    this.reset(v);
    return v;
  }

  reset(v) {
    const s = v.T.spawn;
    v.pos.set(s.x, heightAt(s.x, s.z), s.z); v.heading = s.h; v.speed = 0; v.vy = 0; v.hp = v.T.hp; v.dead = false; v.burnT = 0;
    v.y = v.pos.y; v.root.visible = true;
    v.g.traverse(o => { if (o.isMesh && o.userData.burnt) { o.material = o.userData.mat0; o.userData.burnt = false; } });
  }

  // ---------- enter / exit ----------
  nearest(p, max = 3.4) {
    let best = null, bd = max;
    for (const v of this.list) { if (v.dead) continue; const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z) - v.T.radius * 0.5; if (d < bd) { bd = d; best = v; } }
    return best;
  }
  enter(v, seat = 'driver') {
    const p = this.player;
    p.vehicle = v; p.seat = seat; v.seat = seat;
    this.camYaw = 0; this.camPitch = seat === 'gunner' ? 0 : 0.12;
    this.rider.visible = seat === 'driver';
    this.riderAct.Sit.reset().play(); this.riderAct.Aim.stop();
    SFX.sfxSwap(); document.body.classList.add('invehicle'); document.body.classList.toggle('gunner', seat === 'gunner');
    if (seat === 'gunner') { this.gunYaw = v.heading; this.gunPitch = 0.02; }
  }
  switchSeat() { const p = this.player, v = p.vehicle; if (!v || v.type !== 'truck') return; this.enter(v, p.seat === 'driver' ? 'gunner' : 'driver'); }
  exit() {
    const p = this.player, v = p.vehicle; if (!v) return;
    // step out beside the vehicle
    const side = new THREE.Vector3(Math.cos(v.heading), 0, -Math.sin(v.heading)).multiplyScalar(v.T.track * 0.5 + 1.1);
    const out = v.pos.clone().add(side); fenceBlock(v.pos, out, 0.35); out.y = heightAt(out.x, out.z);
    p.pos.copy(out); p.vel.set(0, 0, 0); p.yaw = v.heading + Math.PI; p.pitch = -0.05;
    p.vehicle = null; p.seat = null; v.seat = null; this.rider.visible = false;
    document.body.classList.remove('invehicle', 'gunner'); SFX.sfxSwap();
    if (this.engine) this.engine(0);
  }

  // ---------- damage ----------
  damage(v, dmg) {
    if (v.dead) return;
    v.hp -= dmg;
    if (v.hp <= 0) this.destroy(v);
    else if (v.hp < v.T.hp * 0.35 && Math.random() < 0.3) this.fx.puff(v.pos.clone().setY(v.y + 1.2), '#222', 0.8, 1, 1.5, 1.5, 0.5);
  }
  blast(pos, radius, power) {
    for (const v of this.list) {
      if (v.dead) continue;
      const d = v.pos.distanceTo(pos) - v.T.radius * 0.5;
      if (d < radius) { this.damage(v, power * (1 - Math.max(0, d) / radius) * 1.1); v.vy += 4 * (1 - d / radius); }
    }
  }
  destroy(v) {
    v.dead = true; v.respawnT = 30; v.burnT = 10; v.speed = 0;
    this.onDestroyed?.(v);
    v.g.traverse(o => { if (o.isMesh) { o.userData.mat0 = o.material; o.userData.burnt = true; o.material = o.material.clone(); o.material.color = new THREE.Color('#2a2622'); } });
    this.hud.feed(`${v.T.name} DESTROYED`, '#ff7a5a');
    if (this.player.vehicle === v) { this.exit(); this.onEjected?.(v); }
  }

  // ---------- per frame ----------
  update(dt, t, input) {
    const p = this.player;
    for (const v of this.list) {
      if (v.dead) {
        v.burnT -= dt; v.respawnT -= dt;
        if (v.burnT > 0 && Math.random() < dt * 14) {
          this.fx.puff(v.pos.clone().setY(v.y + 1), '#ff8a30', 1.2, 1, 0.5, 2.5, 0.8, { fire: true });
          this.fx.puff(v.pos.clone().setY(v.y + 1.6), '#2a2622', 1.6, 1, 2.5, 2.5, 0.6, { grav: -0.6, grow: 2, op: 0.8 });
        }
        if (v.respawnT <= 0) { this.reset(v); this.hud.feed(`${v.T.name} READY AT THE MOTOR POOL`, '#9fe07a'); }
        if (v.burnT <= 0 && v.respawnT > 0) v.root.visible = v.respawnT > 25;
        continue;
      }
      const driving = p.vehicle === v && p.seat === 'driver';
      let thr = 0, st = 0;
      if (driving) { thr = input.move.y; st = -input.move.x; }
      const before = v.pos.clone();
      this.drive(v, dt, thr, st);
      this.place(v, dt);
      this.collide(v, dt);
      if (fenceBlock(before, v.pos, v.T.radius * 0.55)) {
        if (Math.abs(v.speed) > 6) { this.damage(v, Math.abs(v.speed) * 1.6); SFX.sfxBoatHit(); p.shake = Math.max(p.shake, 0.6); }
        v.speed *= -0.25; v.root.position.x = v.pos.x; v.root.position.z = v.pos.z;
      }
    }
    // rider
    const v = p.vehicle;
    if (v) {
      this.riderMix.update(dt);
      const seat = p.seat === 'gunner' ? v.T.gunner : v.T.seat;
      const wp = v.root.localToWorld(seat.clone());
      this.rider.position.copy(wp).add(new THREE.Vector3(0, -0.48, 0).applyQuaternion(v.root.quaternion));
      this.rider.quaternion.copy(v.root.quaternion);
      p.pos.copy(wp).setY(wp.y - (p.seat === 'gunner' ? 0 : 0.3));
      p.vel.set(Math.sin(v.heading) * v.speed, 0, Math.cos(v.heading) * v.speed);
      if (this.engine) this.engine(p.seat === 'driver' ? Math.min(1, Math.abs(v.speed) / v.T.maxSpeed) : 0.15);
    }
    this.sinceShot = (this.sinceShot || 0) + dt;
    if (this.sinceShot > 0.35) this.heat = Math.max(0, this.heat - dt * 0.32);
    if (this.overheat > 0) this.overheat -= dt;
  }

  drive(v, dt, thr, st) {
    const T = v.T;
    v.steer += (st * T.steer * (1 - Math.min(0.6, Math.abs(v.speed) / T.maxSpeed * 0.6)) - v.steer) * Math.min(1, dt * 6);
    const onGround = v.air <= 0;
    if (onGround) {
      if (thr > 0) v.speed += (v.speed < 0 ? T.brake : T.accel) * thr * dt;
      else if (thr < 0) v.speed += (v.speed > 0 ? -T.brake : -T.accel * 0.7) * -thr * dt;
      else v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 3.5 * dt);
      v.speed -= Math.sin(v.pitch) * 9 * dt;                  // slopes
      const depth = Math.max(0, -heightAt(v.pos.x, v.pos.z));
      if (depth > 0.25) v.speed *= 1 - Math.min(1, dt * depth * 2.2);   // surf drags you down
      v.speed = Math.max(-T.reverse, Math.min(T.maxSpeed * (depth > 0.9 ? 0.25 : 1), v.speed));
      v.heading += v.speed / T.wheelbase * Math.tan(v.steer) * dt;
    }
    v.pos.x += Math.sin(v.heading) * v.speed * dt;
    v.pos.z += Math.cos(v.heading) * v.speed * dt;
    v.spin += v.speed * dt / T.r;
  }

  place(v, dt) {
    const T = v.T, f = new THREE.Vector3(Math.sin(v.heading), 0, Math.cos(v.heading)), r = new THREE.Vector3(f.z, 0, -f.x);
    const hb = T.wheelbase / 2, ht = T.track / 2;
    const h = (a, b) => heightAt(v.pos.x + f.x * a + r.x * b, v.pos.z + f.z * a + r.z * b);
    const fl = h(hb, ht), fr = h(hb, -ht), rl = h(-hb, ht), rr = h(-hb, -ht);
    const ground = Math.max((fl + fr + rl + rr) / 4, -0.9);
    // simple suspension + airtime: follow the ground unless we've been launched over a crest
    v.vy -= 16 * dt; v.y += v.vy * dt;
    if (v.y <= ground) {
      if (v.air > 0.25 && v.vy < -6) { this.fx.impact(v.pos.clone().setY(ground), 'ground'); SFX.sfxStep(true); }
      const slopeV = (ground - v.y) / Math.max(dt, 1e-3);
      v.y = ground; v.vy = Math.max(0, Math.min(slopeV, 6)) * 0.0; v.air = 0;
      // launch off sharp crests
      const ahead = heightAt(v.pos.x + f.x * 2.5, v.pos.z + f.z * 2.5);
      if (ground - ahead > 0.6 && v.speed > 12) { v.vy = (ground - ahead) * v.speed * 0.25; v.air = 0.01; }
    } else v.air = (v.air || 0) + dt;
    const tp = Math.atan2(((fl + fr) - (rl + rr)) / 2, T.wheelbase), tr = Math.atan2(((fl + rl) - (fr + rr)) / 2, T.track);
    const k = Math.min(1, dt * (v.air > 0 ? 2 : 10));
    v.pitch += (tp - v.pitch) * k; v.roll += (tr - v.roll) * k;
    v.root.position.set(v.pos.x, v.y + T.clear, v.pos.z);
    v.root.rotation.set(0, 0, 0);
    v.root.rotateY(v.heading); v.root.rotateX(-v.pitch); v.root.rotateZ(v.roll);
    v.wheels.forEach((w, i) => { w.rotation.set(v.spin, i < 2 ? v.steer : 0, 0, 'YXZ'); });
  }

  collide(v, dt) {
    const R = v.T.radius * 0.55;
    for (const c of colliders) {
      if (c.h !== undefined && c.h < 0.5) continue;
      const dx = v.pos.x - c.x, dz = v.pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + R;
      if (d < m && d > 0.01) {
        v.pos.x = c.x + dx / d * m; v.pos.z = c.z + dz / d * m;
        if (Math.abs(v.speed) > 6) { this.damage(v, Math.abs(v.speed) * 1.6); SFX.sfxBoatHit(); this.player.shake = Math.max(this.player.shake, 0.6); }
        v.speed *= -0.25;
      }
    }
    for (const o of this.list) {
      if (o === v || o.dead) continue;
      const dx = v.pos.x - o.pos.x, dz = v.pos.z - o.pos.z, d = Math.hypot(dx, dz), m = (v.T.radius + o.T.radius) * 0.5;
      if (d < m && d > 0.01) { v.pos.x = o.pos.x + dx / d * m; v.pos.z = o.pos.z + dz / d * m; v.speed *= 0.5; }
    }
    // run-overs
    if (Math.abs(v.speed) > 4) {
      const f = new THREE.Vector3(Math.sin(v.heading), 0, Math.cos(v.heading));
      for (const r of this.enemies.raiders) {
        if (r.state !== 'run' && r.state !== 'fight') continue;
        const o = r.obj.position;
        if (Math.hypot(o.x - v.pos.x, o.z - v.pos.z) < v.T.radius * 0.6 + 0.4 && Math.abs(o.y - v.y) < 2) {
          const fling = f.clone().multiplyScalar(v.speed * 0.8).setY(Math.abs(v.speed) * 0.35 + 2);
          r.hp = 0; this.enemies.kill(r, f, false, false, fling, 6, 'vehicle');
          this.fx.impact(o.clone().setY(o.y + 1), 'blood'); SFX.sfxMeleeHit(true);
          this.damage(v, 6); v.speed *= 0.93; this.player.shake = Math.max(this.player.shake, 0.3);
        }
      }
    }
  }

  // ---------- turret (.50 cal) ----------
  aimTurret(v, dt, look) {
    this.gunYaw -= look.x * 0.0028; this.gunPitch = Math.max(-0.35, Math.min(0.5, this.gunPitch - look.y * 0.0028));
    // turret yaw is relative to the truck
    v.turret.rotation.set(0, this.gunYaw - v.heading, 0);
    v.mg.rotation.set(-this.gunPitch, 0, 0);
  }
  canFire() { return this.overheat <= 0 && this.fireCd <= 0; }
  fired() { this.fireCd = 60 / MG50.rpm; this.heat += 0.03; this.sinceShot = 0; if (this.heat >= 1) { this.overheat = 2.8; this.heat = 1; this.hud.feed('.50 CAL OVERHEATED', '#ff7a5a'); } }

  // camera placement while in a vehicle
  camera(cam, dt, look) {
    const p = this.player, v = p.vehicle;
    if (p.seat === 'gunner') {
      this.aimTurret(v, dt, look);
      v.root.updateMatrixWorld(true);
      const eye = v.mg.localToWorld(new THREE.Vector3(0, 0.62, -1.25));
      cam.position.copy(eye);
      cam.rotation.set(this.gunPitch, this.gunYaw + Math.PI, 0, 'YXZ');
      if (cam.fov !== 70) { cam.fov = 70; cam.updateProjectionMatrix(); }
      return;
    }
    // chase camera; drag to look around, eases back behind the vehicle
    if (Math.abs(look.x) + Math.abs(look.y) > 0) { this.camYaw -= look.x * 0.005; this.camPitch = Math.max(-0.1, Math.min(0.8, this.camPitch + look.y * 0.004)); this.lookIdle = 0; }
    else { this.lookIdle += dt; if (this.lookIdle > 1.2) { this.camYaw *= 1 - Math.min(1, dt * 2); } }
    const C = v.T.cam, a = v.heading + Math.PI + this.camYaw;
    const target = new THREE.Vector3(v.pos.x, v.y + 1.3, v.pos.z);
    const want = new THREE.Vector3(target.x + Math.sin(a) * C.dist * Math.cos(this.camPitch), target.y + C.height * 0.5 + Math.sin(this.camPitch) * C.dist, target.z + Math.cos(a) * C.dist * Math.cos(this.camPitch));
    want.y = Math.max(want.y, heightAt(want.x, want.z) + 0.6);
    cam.position.lerp(want, Math.min(1, dt * 8));
    cam.lookAt(target);
    const fov = 72 + Math.min(10, Math.abs(v.speed) * 0.4);
    if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
  }

  // shots / rockets that hit a vehicle body (for enemy fire)
  hitTest(pos, extra = 0) { for (const v of this.list) if (!v.dead && pos.distanceTo(v.pos.clone().setY(v.y + 1)) < v.T.radius * 0.6 + extra) return v; return null; }
}
