// Combat AI for gunmen (cover -> peek -> burst fire -> advance) and machete rushers (hunt -> hack).
import * as THREE from 'three';
import { heightAt, shoreZ, rayTerrain } from './terrain.js';
import { colliders } from './world.js';
import { fenceBlock, viaGap, sameSide } from './fence.js';
import * as SFX from './audio.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3();

let COVER = null;
// low-ish obstacles on the beach a raider can crouch behind (hedgehogs, wrecks, rocks, crates, sandbags)
export function coverPoints() {
  if (COVER) return COVER;
  COVER = colliders.filter(c => {
    const d = c.z - shoreZ(c.x);
    if (d < -3 || d > 50) return false;
    return (c.h !== undefined && c.h >= 0.75 && c.h <= 1.6) || (c.h === undefined && c.r >= 0.8 && c.r < 4);
  });
  return COVER;
}

// returns the point where the line from->to is blocked by terrain or cover, or null if clear
export function losBlocked(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz);
  // terrain
  const steps = Math.ceil(len / 1.5);
  for (let i = 1; i < steps; i++) {
    const k = i / steps, x = from.x + dx * k, y = from.y + dy * k, z = from.z + dz * k;
    if (y < heightAt(x, z) - 0.05) return new THREE.Vector3(x, heightAt(x, z), z);
  }
  // cover objects
  const minx = Math.min(from.x, to.x) - 4, maxx = Math.max(from.x, to.x) + 4, minz = Math.min(from.z, to.z) - 4, maxz = Math.max(from.z, to.z) + 4;
  const l2 = dx * dx + dz * dz;
  let best = null, bk = 2;
  for (const c of colliders) {
    if (c.x < minx || c.x > maxx || c.z < minz || c.z > maxz) continue;
    const k = Math.max(0, Math.min(1, ((c.x - from.x) * dx + (c.z - from.z) * dz) / l2));
    if (k < 0.02 || k > 0.98) continue;
    const px = from.x + dx * k, pz = from.z + dz * k;
    if (Math.hypot(px - c.x, pz - c.z) > c.r) continue;
    const y = from.y + dy * k;
    if (y < heightAt(c.x, c.z) + (c.h ?? 5) && k < bk) { bk = k; best = new THREE.Vector3(px, y, pz); }
  }
  return best;
}

// steering: slide around obstacles (tangent) instead of pushing straight back; detour if stuck
export function steer(r, v, dt) {
  const o = r.obj.position;
  for (const c of colliders) {
    const ox = c.x - o.x, oz = c.z - o.z, dd = Math.hypot(ox, oz);
    if (dd > c.r + 1.8 || dd < 0.01) continue;
    const ahead = (ox * v.x + oz * v.z) / dd;
    if (ahead > 0) {
      const side = (v.x * oz - v.z * ox) > 0 ? -1 : 1;
      v.x += (-oz / dd) * side * 1.3 * ahead; v.z += (ox / dd) * side * 1.3 * ahead;
    }
    v.x -= ox / dd * 0.35; v.z -= oz / dd * 0.35;
    if (dd < c.r + 0.35) { o.x = c.x - ox / dd * (c.r + 0.35); o.z = c.z - oz / dd * (c.r + 0.35); }
  }
  // stuck detector: if we've barely moved for a second, sidestep for a moment
  r.stk = r.stk || { t: 0, x: o.x, z: o.z, det: 0, side: 1 };
  const s = r.stk; s.t += dt;
  if (s.t > 1) {
    if (Math.hypot(o.x - s.x, o.z - s.z) < 1.0) { s.det = 1.2; s.side = Math.random() < 0.5 ? -1 : 1; }
    s.t = 0; s.x = o.x; s.z = o.z;
  }
  if (s.det > 0) { s.det -= dt; const px = -v.z * s.side, pz = v.x * s.side; v.x = v.x * 0.3 + px * 1.5; v.z = v.z * 0.3 + pz * 1.5; }
  const l = Math.hypot(v.x, v.z) || 1; v.x /= l; v.z /= l;
  return v;
}

function face(r, tx, tz, dt, rate = 8) {
  const want = Math.atan2(tx - r.obj.position.x, tz - r.obj.position.z);
  let da = want - r.obj.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
  r.obj.rotation.set(0, r.obj.rotation.y + da * Math.min(1, dt * rate), 0);
}

// steer toward (tx,tz) around colliders; returns distance remaining
function moveTo(r, tx, tz, speed, dt) {
  const o = r.obj.position;
  const dist = Math.hypot(tx - o.x, tz - o.z); if (dist < 0.05) return dist;
  const [wx, wz] = viaGap(o, tx, tz);
  const v = _a.set(wx - o.x, 0, wz - o.z).normalize();
  const before = { x: o.x, z: o.z };
  steer(r, v, dt);
  const depth = Math.max(0, -heightAt(o.x, o.z));
  const sp = speed / (1 + depth * 1.5);
  o.x += v.x * sp * dt; o.z += v.z * sp * dt;
  fenceBlock(before, o, 0.35);
  o.y = Math.max(heightAt(o.x, o.z), -1.2);
  face(r, o.x + v.x, o.z + v.z, dt);
  return dist;
}

export class CombatAI {
  constructor(enemies, fx) { this.E = enemies; this.fx = fx; }

  playerChest(player) { return _b.set(player.pos.x, player.pos.y + (player.crouching || player.sliding ? 0.85 : 1.3), player.pos.z).clone(); }

  pickCover(r, pp) {
    const o = r.obj.position, cps = coverPoints();
    const rd = Math.hypot(o.x - pp.x, o.z - pp.z);
    let best = null, bs = 1e9;
    for (const c of cps) {
      const dc = Math.hypot(c.x - o.x, c.z - o.z); if (dc > 38) continue;
      const dp = Math.hypot(c.x - pp.x, c.z - pp.z);
      if (dp < 14 || dp > 110 || dp > rd + 4) continue;
      if (this.E.raiders.some(q => q !== r && q.ai && q.ai.cover === c)) continue;
      const s = dc + dp * 0.45 + Math.random() * 10;
      if (s < bs) { bs = s; best = c; }
    }
    if (!best) return null;
    const ax = best.x - pp.x, az = best.z - pp.z, l = Math.hypot(ax, az);
    return { c: best, x: best.x + ax / l * (best.r + 0.55), z: best.z + az / l * (best.r + 0.55) };
  }

  // one enemy bullet
  shoot(r, from, player, accMul, hooks) {
    const chest = this.playerChest(player);
    const dist = from.distanceTo(chest);
    SFX.sfxEnemyShot(player.isAlly && this.E.listener ? from.distanceTo(this.E.listener) : dist);
    this.fx.puff(from, '#ffc060', 0.25, 1, 0.06, 0, 0, { fire: true, grow: 0.2 });
    r.lastShot = performance.now();
    const blocked = losBlocked(from, chest);
    if (blocked) { this.fx.tracer(from, blocked); this.fx.impact(blocked, 'ground'); return; }
    let p = Math.max(0.04, Math.min(0.27, 0.29 - dist / 360)) * accMul;
    if (player.crouching) p *= 0.75;
    if (player.sprinting) p *= 0.6;
    if (player.sliding) p *= 0.45;
    p *= 1 + Math.min(0.3, (this.E.wave - 1) * 0.025);
    if (Math.random() < p && hooks.playerAlive()) {
      this.fx.tracer(from, chest.clone().add(new THREE.Vector3(0, -0.2, 0)));
      hooks.hitPlayer(Math.round(8 + Math.random() * 4 + Math.min(5, this.E.wave * 0.5)), from);
    } else {
      // miss: aim point offset around the player, continue past them
      const off = new THREE.Vector3((Math.random() - 0.5) * 3.4, (Math.random() - 0.3) * 2.0, (Math.random() - 0.5) * 3.4);
      const end = chest.clone().add(off);
      const dir = end.clone().sub(from).normalize();
      const hit = rayTerrain(from, dir, dist + 40);
      const stop = hit ? hit.point : from.clone().addScaledVector(dir, dist + 40);
      this.fx.tracer(from, stop);
      if (hit) this.fx.impact(hit.point, hit.kind);
      // near miss whizz
      const tt = chest.clone().sub(from).dot(dir), closest = from.clone().addScaledVector(dir, tt);
      if (!player.isAlly && tt > 0 && closest.distanceTo(chest) < 2.8) SFX.sfxWhiz();
    }
  }

  gunman(r, dt, player, hooks) {
    const ai = r.ai || (r.ai = { mode: 'seek', t: 0, peeks: 0, burst: 0, shotT: 0 });
    const o = r.obj.position, pp = player.pos;
    const dist = Math.hypot(pp.x - o.x, pp.z - o.z);
    const alive = hooks.playerAlive();
    if (ai.mode === 'seek') {
      const cv = this.pickCover(r, pp);
      if (cv) { ai.cover = cv.c; ai.tx = cv.x; ai.tz = cv.z; ai.mode = 'move'; r.play('Run', 0.2, 1.05); }
      else if (dist > 28) { // no cover: push forward in the open
        ai.cover = null; const k = (dist - 24) / dist; ai.tx = o.x + (pp.x - o.x) * k * 0.6; ai.tz = o.z + (pp.z - o.z) * k * 0.6; ai.mode = 'move'; r.play('Run', 0.2, 1.05);
      } else { ai.mode = 'peek'; ai.t = 2 + Math.random() * 2; r.play('Aim', 0.2); }
    } else if (ai.mode === 'move') {
      const left = moveTo(r, ai.tx, ai.tz, 5.4, dt);
      if (left < 0.6) {
        ai.mode = ai.cover ? 'cover' : 'peek'; ai.t = ai.cover ? 0.8 + Math.random() * 1.2 : 2 + Math.random() * 2;
        r.play(ai.cover ? 'Crouch' : 'Aim', 0.25);
      }
    } else if (ai.mode === 'cover') {
      face(r, pp.x, pp.z, dt, 4); ai.t -= dt;
      if (ai.t <= 0 && alive) { ai.mode = 'peek'; ai.t = 1.6 + Math.random() * 1.6; ai.shotT = r.type === 'rpg' ? 0.9 + Math.random() * 0.6 : 0.35 + Math.random() * 0.3; ai.burst = 0; r.play('Aim', 0.18); }
    } else if (ai.mode === 'peek') {
      face(r, pp.x, pp.z, dt, 10); ai.t -= dt; ai.shotT -= dt;
      if (r.type === 'rpg') {
        if (ai.shotT <= 0 && alive && dist < 170 && hooks.fireRocket) {
          // rockets go for vehicles first, otherwise at you (with lead + error)
          const v = player.vehicle;
          const tgt = v ? v.pos.clone().setY(v.y + 1).add(new THREE.Vector3(Math.sin(v.heading), 0, Math.cos(v.heading)).multiplyScalar(v.speed * dist / 75 * 0.8)) : this.playerChest(player);
          const from = r.muzzleWorld();
          const dir = tgt.sub(from).normalize();
          dir.x += (Math.random() - 0.5) * 0.06; dir.y += (Math.random() - 0.4) * 0.04; dir.z += (Math.random() - 0.5) * 0.06; dir.normalize();
          hooks.fireRocket(from, dir); r.lastShot = performance.now();
          ai.shotT = 6 + Math.random() * 3; ai.t = Math.min(ai.t, 0.8);
        }
      } else if (ai.shotT <= 0 && alive && dist < 140) {
        if (ai.burst <= 0) ai.burst = 3 + ((Math.random() * 4) | 0);
        this.shoot(r, r.muzzleWorld(), player, 1, hooks);
        ai.burst--; ai.shotT = ai.burst > 0 ? 0.1 : 0.5 + Math.random() * 0.5;
      }
      if (ai.t <= 0 && dist > 11) {
        ai.peeks++;
        if (ai.peeks >= 2 + ((Math.random() * 2) | 0)) { ai.peeks = 0; ai.mode = 'seek'; ai.cover = null; }
        else if (ai.cover) { ai.mode = 'cover'; ai.t = 1.0 + Math.random() * 1.8; r.play('Crouch', 0.2); }
        else ai.t = 1.5;
      }
    }
  }

  // gunmen take pot shots from the boats on the way in (poor accuracy)
  boatGunner(r, dt, player, hooks) {
    const ai = r.ai || (r.ai = { mode: 'boat', shotT: 2 + Math.random() * 3, burst: 0 });
    const d = r.obj.getWorldPosition(_a).distanceTo(player.pos);
    ai.shotT -= dt;
    if (d < 110 && ai.shotT <= 0 && hooks.playerAlive()) {
      if (ai.burst <= 0) ai.burst = 2 + ((Math.random() * 2) | 0);
      this.shoot(r, r.muzzleWorld(), player, 0.35, hooks);
      ai.burst--; ai.shotT = ai.burst > 0 ? 0.12 : 1.5 + Math.random() * 2;
    }
  }

  rusher(r, dt, player, hooks) {
    const ai = r.ai || (r.ai = { mode: 'chase', t: 0 });
    const o = r.obj.position, pp = player.pos;
    const dist = Math.hypot(pp.x - o.x, pp.z - o.z);
    if (!hooks.playerAlive()) { if (ai.mode !== 'wait') { ai.mode = 'wait'; r.play('Idle', 0.3); } return; }
    if (ai.mode === 'wait') { ai.mode = 'chase'; r.play('Sprint', 0.2, 1.15); }
    if (ai.mode === 'chase') {
      if (r.cur !== r.act.Sprint) r.play('Sprint', 0.2, 1.15);
      moveTo(r, pp.x, pp.z, r.speed + 0.8, dt);
      if (dist < 1.8 && Math.abs(pp.y - o.y) < 1.5 && sameSide(o, pp)) { ai.mode = 'attack'; ai.t = 0; ai.struck = false; r.play('Machete', 0.1, 1.25); SFX.sfxSwing('slash'); }
    } else if (ai.mode === 'attack') {
      ai.t += dt; face(r, pp.x, pp.z, dt, 12);
      if (!ai.struck && ai.t > 0.36) {
        ai.struck = true;
        if (dist < 2.4 && Math.abs(pp.y - o.y) < 1.5 && sameSide(o, pp)) hooks.hitPlayer(38 + Math.min(12, this.E.wave * 2), o.clone().setY(o.y + 1.2), true);
      }
      if (ai.t > 0.7) { ai.mode = 'chase'; r.play('Sprint', 0.15, 1.15); }
    }
  }
}
