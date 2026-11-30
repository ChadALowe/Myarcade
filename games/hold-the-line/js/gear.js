// Deployable gear: sentry gun, radar mast, UAV, motion sensors, claymores, landmines, flares, searchlights.
// Also draws the minimap. Lights are pre-allocated so placing gear never triggers a shader recompile.
import * as THREE from 'three';
import { heightAt, shoreZ, waveAt, BEACH_HALF, CHECKPOINT } from './terrain.js';
import { colliders, spawnPoints } from './world.js';
import { losBlocked } from './ai.js';
import { puffTex } from './fx.js';
import * as SFX from './audio.js';

export const GEAR = {
  sentry: { name: 'SENTRY GUN', short: 'SENTRY', price: 1200, max: 2, persist: true, desc: 'Tripod gun. Fires on raiders by itself within 75 m. Kills earn no cash.' },
  radar: { name: 'RADAR MAST', short: 'RADAR', price: 1500, max: 1, persist: true, desc: 'Boats and landed raiders within 220 m show on the minimap.' },
  uav: { name: 'UAV DRONE', short: 'UAV', price: 750, max: 2, desc: 'Circles overhead for 30 s and reveals every enemy.' },
  sensor: { name: 'MOTION SENSOR', short: 'SENSOR', price: 200, max: 6, desc: 'Pings when raiders pass within 8 m and marks them.' },
  claymore: { name: 'CLAYMORE', short: 'CLAYMORE', price: 350, max: 4, desc: 'Directional mine. Faces where you look.' },
  mine: { name: 'LANDMINE', short: 'MINE', price: 250, max: 6, desc: 'Buried charge. Goes off underfoot.' },
  flare: { name: 'FLARE', short: 'FLARE', price: 150, max: 4, desc: 'Thrown. Lights up the area for 25 s — vital at night.' },
  searchlight: { name: 'SEARCHLIGHT', short: 'LIGHT', price: 900, max: 2, persist: true, desc: 'Sweeping spotlight. Lights raiders at night.' },
};
export const GEAR_ORDER = Object.keys(GEAR);

const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,200,180,.8)'); gr.addColorStop(1, 'rgba(255,60,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

export class GearSystem {
  constructor(scene, A, fx, enemies, boom, player, hud) {
    Object.assign(this, { scene, fx, enemies, boom, player, hud });
    this.src = {}; A.gear.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; this.src[o.name] = o; } });
    this.inv = Object.fromEntries(GEAR_ORDER.map(k => [k, 0]));
    this.placed = []; this.flares = []; this.uavT = 0; this.marks = [];
    this.night = false;
    // light pool
    this.flareLights = [0, 1].map(() => { const l = new THREE.PointLight('#ff5a3a', 0, 38, 1.6); scene.add(l); return l; });
    this.searchLights = [0, 1].map(() => { const l = new THREE.SpotLight('#fff3d0', 0, 140, 0.2, 0.4, 1.2); scene.add(l); scene.add(l.target); return l; });
    this.uav = null;
  }
  mesh(name) { const m = this.src[name].clone(); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); return m; }
  count(type) { return this.placed.filter(p => p.type === type).length; }
  owned(type) { return this.inv[type] + (GEAR[type].persist ? this.count(type) : 0); }
  canBuy(type) { return this.owned(type) < GEAR[type].max; }
  give(type) { this.inv[type]++; }

  deploy(type) {
    if (!this.inv[type] || !this.player.alive) return false;
    const p = this.player, yaw = p.yaw;
    const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const at = p.pos.clone().addScaledVector(f, type === 'mine' ? 1.0 : 1.4);
    at.y = heightAt(at.x, at.z);
    if (type === 'uav') {
      this.inv.uav--; this.uavT = 30;
      if (!this.uav) { this.uav = this.mesh('UAV'); this.uav.scale.setScalar(1.6); this.scene.add(this.uav); }
      this.uav.visible = true; this.hud.feed('UAV ONLINE · 30 s', '#7fb6ff'); SFX.sfxPickup();
      return true;
    }
    if (type === 'flare') {
      this.inv.flare--;
      const m = this.mesh('Flare'); m.scale.setScalar(1.5);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      glow.scale.setScalar(1.6); m.add(glow);
      const g = new THREE.Group(); g.add(m);
      g.position.copy(p.cam.position).addScaledVector(f, 0.5);
      const v = p.forward.multiplyScalar(15).add(new THREE.Vector3(0, 5, 0));
      this.scene.add(g); this.flares.push({ g, v, life: 25, landed: false, glow });
      SFX.sfxPin(); return true;
    }
    const g = new THREE.Group();
    g.position.copy(at); g.rotation.y = yaw + Math.PI;   // gear's +Z faces where the player looks
    const rec = { type, g, pos: at.clone(), yaw, armed: 0 };
    if (type === 'sentry') {
      g.add(this.mesh('SentryBase')); rec.head = this.mesh('SentryHead'); rec.head.position.set(0, 1.0, 0); rec.head.rotation.order = 'YXZ'; g.add(rec.head);
      rec.aim = 0; rec.pitch = 0; rec.target = null; rec.scan = 0; rec.burst = 0; rec.shotT = 0.6; rec.restT = 0;
    } else if (type === 'radar') {
      g.add(this.mesh('RadarBase')); rec.head = this.mesh('RadarDish'); rec.head.position.set(0, 6.2, 0); g.add(rec.head);
    } else if (type === 'searchlight') {
      g.add(this.mesh('SearchBase')); rec.head = this.mesh('SearchHead'); rec.head.position.set(0, 1.5, 0); g.add(rec.head);
      rec.light = this.searchLights[this.count('searchlight')];
      rec.sweep = Math.random() * 6;
    } else if (type === 'sensor') { g.add(this.mesh('Sensor')); rec.cool = 0; rec.id = this.count('sensor') + 1; }
    else if (type === 'claymore') { const m = this.mesh('Claymore'); m.scale.setScalar(1.4); g.add(m); rec.armed = 1.5; }
    else if (type === 'mine') { const m = this.mesh('Mine'); m.position.y = -0.04; g.add(m); rec.armed = 1.5; }
    this.inv[type]--;
    this.scene.add(g); this.placed.push(rec);
    if (['sentry', 'radar', 'searchlight'].includes(type)) colliders.push({ x: at.x, z: at.z, r: type === 'radar' ? 1.1 : 0.35, h: type === 'radar' ? undefined : undefined });
    SFX.sfxPlateIn();
    this.hud.feed(`${GEAR[type].name} DEPLOYED`, '#9fe07a');
    return true;
  }

  // Sentry gun: picks the nearest raider it can see, swings round, fires short bursts. Weaker than a recruit on purpose.
  updateSentry(rec, dt, raiders) {
    const RANGE = 75, ACC = [0.12, 0.4, 0.5, 220], DMG = [16, 24];
    const head = rec.head, from = head.getWorldPosition(new THREE.Vector3()); from.y += 0.12;
    rec.scan -= dt;
    if (rec.target && !raiders.includes(rec.target)) rec.target = null;
    if (rec.scan <= 0) {
      rec.scan = 0.35; let best = null, bd = RANGE;
      for (const r of raiders) {
        const d = r.obj.position.distanceTo(rec.pos);
        if (d < bd) { const to = r.obj.position.clone().setY(r.obj.position.y + 1.1); if (!losBlocked(from, to)) { best = r; bd = d; } }
      }
      rec.target = best;
    }
    const t = rec.target;
    if (!t) { rec.aim += (Math.sin(performance.now() / 2500 + rec.pos.x) * 0.6 - rec.aim) * Math.min(1, dt * 1.2); rec.pitch += (0 - rec.pitch) * Math.min(1, dt * 2); head.rotation.set(rec.pitch, rec.aim, 0); return; }
    const to = t.obj.position.clone().setY(t.obj.position.y + 1.1), dx = to.x - from.x, dz = to.z - from.z, hd = Math.hypot(dx, dz);
    let want = Math.atan2(dx, dz) - rec.g.rotation.y;                      // local yaw
    let diff = Math.atan2(Math.sin(want - rec.aim), Math.cos(want - rec.aim));
    rec.aim += Math.max(-4 * dt, Math.min(4 * dt, diff));
    const wp = -Math.atan2(to.y - from.y, hd);
    rec.pitch += Math.max(-3 * dt, Math.min(3 * dt, wp - rec.pitch));
    head.rotation.set(rec.pitch, rec.aim, 0);
    rec.restT -= dt; rec.shotT -= dt;
    if (rec.restT > 0 || rec.shotT > 0 || Math.abs(diff) > 0.1) return;
    head.updateMatrixWorld(true);
    const muzzle = head.localToWorld(new THREE.Vector3(0, 0.12, 0.85)), d = muzzle.distanceTo(to);
    SFX.sfxEnemyShot(muzzle.distanceTo(this.player.pos));
    this.fx.puff(muzzle, '#ffd070', 0.25, 1, 0.06, 0, 0, { fire: true, grow: 0.2 });
    if (--rec.burst <= 0) { rec.burst = 4; rec.restT = 0.9 + Math.random() * 0.5; }
    rec.shotT = 0.11;
    const blocked = losBlocked(muzzle, to);
    if (blocked) { this.fx.tracer(muzzle, blocked); return; }
    let p = Math.max(ACC[0], Math.min(ACC[1], ACC[2] - d / ACC[3])); if (t.state === 'run') p *= 0.8;
    if (Math.random() >= p) { this.fx.tracer(muzzle, to.add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 1.5 - 0.5, (Math.random() - 0.5) * 3))); return; }
    this.fx.tracer(muzzle, to); this.fx.impact(to, 'blood');
    t.hp -= DMG[0] + Math.random() * (DMG[1] - DMG[0]);
    if (t.hp <= 0) { this.enemies.kill(t, to.clone().sub(muzzle).setY(0).normalize(), false, false, null, 4, 'ally'); rec.target = null; }
  }

  remove(rec) { this.scene.remove(rec.g); this.placed = this.placed.filter(p => p !== rec); }

  livingRaiders() { return this.enemies.raiders.filter(r => r.state === 'run' || r.state === 'fight'); }

  update(dt, t) {
    const raiders = this.livingRaiders();
    const _p = new THREE.Vector3();
    for (const rec of this.placed.slice()) {
      if (rec.type === 'radar') rec.head.rotation.y += dt * 1.6;
      else if (rec.type === 'sentry') this.updateSentry(rec, dt, raiders);
      else if (rec.type === 'sensor') {
        rec.cool -= dt;
        if (rec.cool <= 0) for (const r of raiders) {
          if (r.obj.position.distanceTo(rec.pos) < 8) {
            rec.cool = 4; SFX.sfxLock(true); this.hud.feed(`SENSOR ${rec.id} TRIPPED`, '#ff7a5a');
            for (const q of raiders) if (q.obj.position.distanceTo(rec.pos) < 14) this.marks.push({ r: q, t: 6 });
            break;
          }
        }
      } else if (rec.type === 'mine' || rec.type === 'claymore') {
        rec.armed -= dt; if (rec.armed > 0) continue;
        const f = new THREE.Vector3(-Math.sin(rec.yaw), 0, -Math.cos(rec.yaw));
        for (const r of raiders) {
          const d = _p.copy(r.obj.position).sub(rec.pos); d.y = 0; const dist = d.length();
          const trig = rec.type === 'mine' ? dist < 1.8 : dist < 3.4 && d.dot(f) / (dist || 1) > 0.35;
          if (trig) {
            this.remove(rec);
            const c = rec.type === 'mine' ? rec.pos.clone().setY(rec.pos.y + 0.2) : rec.pos.clone().addScaledVector(f, 1.6).setY(rec.pos.y + 0.6);
            this.boom.explode(c, rec.type === 'mine' ? 5.5 : 6.5, rec.type === 'mine' ? 320 : 360);
            this.hud.feed(rec.type === 'mine' ? 'LANDMINE DETONATED' : 'CLAYMORE DETONATED', '#ffb040');
            break;
          }
        }
      } else if (rec.type === 'searchlight') {
        rec.sweep += dt * 0.35;
        const a = Math.sin(rec.sweep) * 0.9;
        rec.head.rotation.set(-0.08, a, 0);
        const L = rec.light;
        L.intensity = this.night ? 900 : 0;
        rec.head.updateMatrixWorld(true);
        rec.head.getWorldPosition(L.position);
        L.target.position.copy(rec.head.localToWorld(new THREE.Vector3(0, -2.5, 60)));
      }
    }
    // flares: arc, land, burn
    let li = 0;
    for (const fl of this.flares) {
      if (!fl.landed) {
        fl.v.y -= 12 * dt; fl.g.position.addScaledVector(fl.v, dt);
        fl.g.rotation.x += dt * 8;
        const g = Math.max(heightAt(fl.g.position.x, fl.g.position.z), 0);
        if (fl.g.position.y <= g + 0.05) { fl.landed = true; fl.g.position.y = g + 0.05; fl.g.rotation.set(0, Math.random() * 6, Math.PI / 2); }
      }
      fl.life -= dt;
      if (Math.random() < dt * 8) this.fx.puff(fl.g.position.clone().setY(fl.g.position.y + 0.2), '#e8b0a8', 0.5, 1, 2.5, 1.2, 0.4, { grav: -0.5, grow: 3, op: 0.5 });
      fl.glow.material.opacity = 0.75 + Math.random() * 0.25;
      if (li < this.flareLights.length && fl.life > 0) {
        const L = this.flareLights[li++]; L.position.copy(fl.g.position).setY(fl.g.position.y + 0.6);
        L.intensity = (this.night ? 260 : 60) * (0.85 + Math.random() * 0.3) * Math.min(1, fl.life);
      }
    }
    for (; li < this.flareLights.length; li++) this.flareLights[li].intensity = 0;
    this.flares = this.flares.filter(fl => { if (fl.life <= 0) { this.scene.remove(fl.g); return false; } return true; });
    // UAV circles the player
    if (this.uavT > 0) {
      this.uavT -= dt;
      const a = t * 0.18, R = 110, c = this.player.pos;
      this.uav.position.set(c.x + Math.cos(a) * R, 70, c.z + Math.sin(a) * R);
      this.uav.rotation.set(0, -a + Math.PI, 0.35);
      if (this.uavT <= 0) { this.uav.visible = false; this.hud.feed('UAV OFFLINE', '#7fb6ff'); }
    }
    this.marks = this.marks.filter(m => (m.t -= dt) > 0 && m.r.state !== 'dead');
  }

  // ---------------- minimap ----------------
  contacts() {
    const out = [];
    const radar = this.placed.find(p => p.type === 'radar');
    const all = this.uavT > 0;
    for (const b of this.enemies.boats) {
      if (b.state !== 'approach') continue;
      if (all || (radar && b.pos.distanceTo(radar.pos) < 260)) out.push({ p: b.pos, boat: true });
    }
    for (const r of this.livingRaiders()) {
      const p = r.obj.position;
      if (all || (radar && p.distanceTo(radar.pos) < 220) || this.marks.some(m => m.r === r)) out.push({ p, type: r.type });
    }
    const now = performance.now();
    for (const r of this.enemies.raiders) if (r.lastShot && now - r.lastShot < 2500 && r.state !== 'dead' && !out.some(o => o.p === r.obj.position)) out.push({ p: r.obj.position, type: 'gunman' });
    return out;
  }

  drawMinimap(ctx, size, crates) {
    const p = this.player, R = 130, s = size / 2 / R;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(10,18,14,0.62)'; ctx.fillRect(0, 0, size, size);
    ctx.translate(size / 2, size / 2);
    ctx.rotate(p.yaw);                                    // player's view direction points up
    const W = (x, z) => [(x - p.pos.x) * s, (z - p.pos.z) * s];
    // sea + shoreline
    ctx.fillStyle = 'rgba(40,110,140,0.55)'; ctx.beginPath();
    for (let x = p.pos.x - R * 1.5; x <= p.pos.x + R * 1.5; x += 6) { const [a, b] = W(x, shoreZ(x)); x === p.pos.x - R * 1.5 ? ctx.moveTo(a, b) : ctx.lineTo(a, b); }
    { const [a] = W(p.pos.x + R * 1.5, 0); ctx.lineTo(a, -R * 3 * s); const [c] = W(p.pos.x - R * 1.5, 0); ctx.lineTo(c, -R * 3 * s); }
    ctx.closePath(); ctx.fill();
    // dunes line + road + checkpoint
    ctx.strokeStyle = 'rgba(200,180,120,0.35)'; ctx.lineWidth = 7 * s; ctx.beginPath();
    { let [a, b] = W(0, 55); ctx.moveTo(a, b); [a, b] = W(0, 160); ctx.lineTo(a, b); } ctx.stroke();
    { const [a, b] = W(CHECKPOINT.x, CHECKPOINT.z); ctx.fillStyle = '#f2c14e'; ctx.fillRect(a - 4, b - 4, 8, 8); }
    // crates + gear
    for (const c of crates) { const [a, b] = W(c.x, c.z); ctx.fillStyle = c.type === 'armory' ? '#f2c14e' : '#9fe07a'; ctx.fillRect(a - 2, b - 2, 4, 4); }
    for (const g of this.placed) {
      const [a, b] = W(g.pos.x, g.pos.z);
      ctx.fillStyle = g.type === 'sentry' ? '#ff9a3c' : g.type === 'radar' ? '#7fb6ff' : g.type === 'sensor' ? '#3cff6a' : g.type === 'searchlight' ? '#fff3a0' : '#c8a040';
      ctx.beginPath(); ctx.arc(a, b, g.type === 'radar' ? 4 : 2.5, 0, 7); ctx.fill();
    }
    // vehicles
    if (this.vehicles) for (const v of this.vehicles.list) { if (v.dead) continue; const [a, b] = W(v.pos.x, v.pos.z); ctx.fillStyle = '#ffffff'; ctx.fillRect(a - 3, b - 3, 6, 6); }
    // squad: green dots, flashing while down
    if (this.squad) for (const q of this.squad.allies) { if (q.state === 'lost' || (q.state === 'down' && performance.now() % 600 < 250)) continue; const [a, b] = W(q.pos.x, q.pos.z); ctx.fillStyle = '#3cff6a'; ctx.beginPath(); ctx.arc(a, b, 3.5, 0, 7); ctx.fill(); }
    // enemies
    for (const c of this.contacts()) {
      const [a, b] = W(c.p.x, c.p.z);
      ctx.fillStyle = '#ff3b2f';
      if (c.boat) ctx.fillRect(a - 4, b - 2.5, 8, 5);
      else { ctx.beginPath(); ctx.arc(a, b, c.type === 'gunman' ? 3.2 : 2.6, 0, 7); ctx.fill(); }
    }
    ctx.restore();
    // player arrow
    ctx.fillStyle = '#ffffff'; ctx.beginPath();
    ctx.moveTo(size / 2, size / 2 - 7); ctx.lineTo(size / 2 + 5, size / 2 + 5); ctx.lineTo(size / 2, size / 2 + 2); ctx.lineTo(size / 2 - 5, size / 2 + 5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2); ctx.stroke();
    if (this.uavT > 0) { ctx.fillStyle = '#7fb6ff'; ctx.font = 'bold 10px Rajdhani, sans-serif'; ctx.fillText('UAV ' + Math.ceil(this.uavT), 6, 12); }
  }
}
