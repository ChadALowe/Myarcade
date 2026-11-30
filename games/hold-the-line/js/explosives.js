// RPG rockets, frag grenades and explosions (area damage to raiders + boats, fireball, smoke, shake).
import * as THREE from 'three';
import { heightAt, waveAt } from './terrain.js';
import { colliders } from './world.js';
import * as SFX from './audio.js';

export class Explosives {
  constructor(scene, assets, fx, enemies, player) {
    this.scene = scene; this.fx = fx; this.enemies = enemies; this.player = player;
    const pm = {}; assets.projectiles.scene.traverse(o => { if (o.isMesh) pm[o.name] = o; });
    this.rocketSrc = pm.Rocket; this.grenadeSrc = pm.Grenade;
    this.rockets = []; this.grenades = []; this.gls = []; this.missiles = [];
    this.light = new THREE.PointLight('#ffa040', 0, 40, 2); scene.add(this.light); this.lightT = 0;
  }

  fireRocket(origin, dir, opts = {}) {
    const m = this.rocketSrc.clone(); m.position.set(0, 0, 0);
    const g = new THREE.Group(); g.add(m);
    m.rotation.x = 0; // rocket geometry points along +Z (warhead at -Y blender -> +Z)
    g.position.copy(origin); this.scene.add(g);
    this.rockets.push({ g, vel: dir.clone().multiplyScalar(14), dir: dir.clone(), life: 0, trailT: 0, hostile: !!opts.hostile });
    if (opts.hostile) SFX.sfxShot('rpg');
  }

  // 40mm grenade: fast arcing round that bursts on impact
  fireGL(origin, dir) {
    const g = this.grenadeSrc.clone(); g.position.copy(origin); g.scale.setScalar(1.3); this.scene.add(g);
    this.gls.push({ g, vel: dir.clone().multiplyScalar(52), life: 0 });
  }
  // Javelin: soft launch, climbs, then dives onto a locked boat (top attack); dumb-fires straight without a lock
  fireJavelin(origin, dir, target) {
    const m = this.rocketSrc.clone(); m.position.set(0, 0, 0); m.scale.setScalar(1.7);
    const g = new THREE.Group(); g.add(m); g.position.copy(origin); this.scene.add(g);
    this.missiles.push({ g, vel: dir.clone().multiplyScalar(8), dir: dir.clone(), target, life: 0, trailT: 0,
      apex: target ? Math.max(28, target.pos.distanceTo(origin) * 0.35) : 0 });
  }

  throwGrenade(origin, dir, inherit) {
    const g = this.grenadeSrc.clone(); g.position.copy(origin); g.scale.setScalar(1.6); this.scene.add(g);
    const v = dir.clone().multiplyScalar(17).add(new THREE.Vector3(0, 4.5, 0)).addScaledVector(inherit, 0.6);
    this.grenades.push({ g, vel: v, fuse: 3.2, spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, 0), water: false });
  }

  explode(pos, radius, power, { water = false, hostile = false } = {}) {
    const dist = pos.distanceTo(this.player.cam.position);
    SFX.sfxExplosion(dist, water);
    this.player.shake = Math.max(this.player.shake, Math.min(2.2, 30 / (dist + 4)));
    this.light.position.copy(pos).setY(pos.y + 2); this.light.intensity = 160; this.lightT = 0.25;
    if (water) this.fx.waterBlast(pos); else this.fx.explosion(pos);
    this.enemies.blast(pos, radius, power);
    if (this.vehicles) this.vehicles.blast(pos, radius, hostile ? power * 1.3 : power * 0.5);
    if (hostile && this.squad) this.squad.blast(pos, radius, power);   // only enemy explosions hurt your squad
    if (hostile && this.onHostile) {
      const d = pos.distanceTo(this.player.pos.clone().setY(this.player.pos.y + 1));
      if (d < radius) this.onHostile(power * 0.32 * (1 - d / radius), pos);
    }
  }

  update(dt, t) {
    if (this.lightT > 0) { this.lightT -= dt; this.light.intensity = Math.max(0, this.lightT / 0.25) * 160; }
    // rockets: boost up to 75 m/s, slight drop, smoke trail, impact on ground/water/raiders/boats
    for (const r of this.rockets) {
      r.life += dt;
      const sp = Math.min(75, 14 + r.life * 300);
      r.vel.copy(r.dir).multiplyScalar(sp); r.vel.y -= r.life * 1.5;
      const prev = r.g.position.clone();
      r.g.position.addScaledVector(r.vel, dt);
      r.g.lookAt(r.g.position.clone().add(r.vel));
      r.trailT -= dt;
      if (r.trailT <= 0) { r.trailT = 0.016; this.fx.trail(r.g.position.clone().addScaledVector(r.dir, -0.3)); }
      const p = r.g.position;
      const segDir = p.clone().sub(prev); const segLen = segDir.length(); segDir.normalize();
      let hit = null;
      if (!r.hostile) {
        const e = this.enemies.raycast(prev, segDir);
        if (e && e.t <= segLen + 0.5) hit = { pos: prev.clone().addScaledVector(segDir, e.t) };
      } else if (r.life > 0.15) {
        const pc = this.player.pos.clone().setY(this.player.pos.y + 1.1);
        if (p.distanceTo(pc) < 1.4) hit = { pos: p.clone() };
        if (!hit && this.vehicles && this.vehicles.hitTest(p, 0.3)) hit = { pos: p.clone() };
        if (!hit && this.squad && this.squad.hitTest(p)) hit = { pos: p.clone() };
      }
      const g = heightAt(p.x, p.z);
      if (!hit && p.y <= g) hit = { pos: p.clone().setY(g + 0.2) };
      if (!hit && g < 0 && p.y <= waveAt(p.x, p.z, t)) hit = { pos: p.clone().setY(0.1), water: true };
      if (!hit) for (const c of colliders) {
        if (Math.hypot(p.x - c.x, p.z - c.z) < c.r && p.y < heightAt(c.x, c.z) + (c.h ?? 6)) { hit = { pos: p.clone() }; break; }
      }
      if (!hit && r.life > 6) hit = { pos: p.clone() };
      if (hit) { r.dead = true; this.scene.remove(r.g); this.explode(hit.pos, r.hostile ? 6 : 7.5, r.hostile ? 300 : 450, { water: hit.water, hostile: r.hostile }); }
    }
    this.rockets = this.rockets.filter(r => !r.dead);
    // 40mm rounds
    for (const n of this.gls) {
      n.life += dt; n.vel.y -= 9.8 * dt;
      const prev = n.g.position.clone(); n.g.position.addScaledVector(n.vel, dt); n.g.rotation.x += dt * 20;
      const p = n.g.position, seg = p.clone().sub(prev), len = seg.length(); seg.normalize();
      const e = this.enemies.raycast(prev, seg);
      let hit = e && e.t <= len + 0.3 ? { pos: prev.clone().addScaledVector(seg, e.t) } : null;
      const g = heightAt(p.x, p.z);
      if (!hit && p.y <= g) hit = { pos: p.clone().setY(g + 0.15) };
      if (!hit && g < 0 && p.y <= 0.05) hit = { pos: p.clone().setY(0.1), water: true };
      if (!hit) for (const c of colliders) if (Math.hypot(p.x - c.x, p.z - c.z) < c.r && p.y < heightAt(c.x, c.z) + (c.h ?? 6)) { hit = { pos: p.clone() }; break; }
      if (!hit && n.life > 8) hit = { pos: p.clone() };
      if (hit) { n.dead = true; this.scene.remove(n.g); this.explode(hit.pos, 5.5, 230, { water: hit.water }); }
      else if (Math.random() < 0.5) this.fx.trail(p.clone());
    }
    this.gls = this.gls.filter(n => !n.dead);
    // javelin missiles
    for (const m of this.missiles) {
      m.life += dt;
      const p = m.g.position;
      if (m.life < 0.35) { m.vel.multiplyScalar(1 - dt * 2); m.vel.y -= 4 * dt; }  // soft launch: pops out, then the motor lights
      else {
        let want;
        const tb = m.target && m.target.state !== 'sunk' ? m.target : null;
        let turn = 3;
        if (tb) {
          // lead the boat: where it will be when we arrive
          const bv = tb.state === 'approach' ? new THREE.Vector3(Math.sin(tb.heading || 0), 0, Math.cos(tb.heading || 0)).multiplyScalar(tb.engHp > 0 ? Math.min(tb.speed, 8) : 1) : new THREE.Vector3();
          const tgo = tb.pos.distanceTo(p) / 60;
          const tp = tb.pos.clone().addScaledVector(bv, tgo).setY(0.5);
          const flat = Math.hypot(tp.x - p.x, tp.z - p.z);
          if (!m.diving && flat > m.apex * 0.9) want = tp.clone().setY(m.apex + 15).sub(p).normalize();
          else { m.diving = true; want = tp.sub(p).normalize(); turn = 9; }
        } else want = m.dir.clone();
        m.dir.lerp(want, Math.min(1, dt * turn)).normalize();
        const sp = Math.min(60, 10 + (m.life - 0.35) * 120);
        m.vel.copy(m.dir).multiplyScalar(sp);
        m.trailT -= dt; if (m.trailT <= 0) { m.trailT = 0.016; this.fx.trail(p.clone().addScaledVector(m.dir, -0.5)); }
      }
      const prev = p.clone(); p.addScaledVector(m.vel, dt);
      m.g.lookAt(p.clone().add(m.vel));
      let hit = null;
      const g = heightAt(p.x, p.z);
      if (m.target && m.target.state !== 'sunk' && p.distanceTo(m.target.pos.clone().setY(0.5)) < 3.5) hit = { pos: p.clone() };
      if (!hit && m.life > 0.35) { const seg = p.clone().sub(prev), len = seg.length(); seg.normalize(); const e = this.enemies.raycast(prev, seg); if (e && e.t <= len + 0.3) hit = { pos: p.clone() }; }
      if (!hit && p.y <= g) hit = { pos: p.clone().setY(g + 0.2) };
      if (!hit && g < 0 && p.y <= 0.05) hit = { pos: p.clone().setY(0.1), water: !m.target };
      if (!hit && m.life > 12) hit = { pos: p.clone() };
      if (hit) { m.dead = true; this.scene.remove(m.g); this.explode(hit.pos, 9, 700, { water: hit.water }); }
    }
    this.missiles = this.missiles.filter(m => !m.dead);
    // grenades: bounce, roll, sink in water, explode on fuse
    for (const n of this.grenades) {
      n.fuse -= dt;
      const p = n.g.position;
      const g = heightAt(p.x, p.z);
      if (!n.water) {
        n.vel.y -= 14 * dt;
        p.addScaledVector(n.vel, dt);
        n.g.rotation.x += n.spin.x * dt; n.g.rotation.y += n.spin.y * dt;
        for (const c of colliders) {
          const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
          if (d < c.r && p.y < heightAt(c.x, c.z) + (c.h ?? 6)) {
            const nx = dx / d, nz = dz / d, vn = n.vel.x * nx + n.vel.z * nz;
            if (vn < 0) { n.vel.x -= 1.6 * vn * nx; n.vel.z -= 1.6 * vn * nz; SFX.sfxBounce(); }
            p.x = c.x + nx * c.r; p.z = c.z + nz * c.r;
          }
        }
        if (g < -0.2 && p.y < 0) { n.water = true; this.fx.impact(p.clone().setY(0.1), 'water'); SFX.sfxSplash(0.2); }
        else if (p.y < g + 0.05) {
          p.y = g + 0.05;
          if (n.vel.y < -1.5) SFX.sfxBounce();
          n.vel.y = Math.abs(n.vel.y) * 0.3; n.vel.x *= 0.6; n.vel.z *= 0.6; n.spin.multiplyScalar(0.6);
          if (Math.abs(n.vel.y) < 0.6) n.vel.y = 0;
        }
      } else { p.y = Math.max(g + 0.05, p.y - dt * 1.5); n.vel.multiplyScalar(0.9); }
      if (n.fuse <= 0) {
        n.dead = true; this.scene.remove(n.g);
        this.explode(p.clone().setY(n.water ? 0.1 : p.y + 0.3), 6.5, 260, { water: n.water });
      }
    }
    this.grenades = this.grenades.filter(n => !n.dead);
  }
}
