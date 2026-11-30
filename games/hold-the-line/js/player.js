// First-person player: movement (walk/sprint/crouch/slide/vault/jump), look, recoil recovery, camera shake.
// Weapons and the viewmodel live in WeaponManager (weapons.js).
import * as THREE from 'three';
import { input, pollKeys } from './input.js';
import { heightAt, shoreZ, BEACH_HALF } from './terrain.js';
import { colliders } from './world.js';
import { fenceBlock } from './fence.js';
import { WeaponManager } from './weapons.js';
import * as SFX from './audio.js';
import { settings } from './settings.js';

const WALK = 4.6, SPRINT = 7.4, CROUCH = 2.4, ADSMOVE = 2.6, EYE = 1.65, EYE_CROUCH = 1.05, EYE_SLIDE = 0.8;


export class Player {
  constructor(camera, assets) {
    this.cam = camera;
    this.pos = new THREE.Vector3(0, heightAt(0, 20), 20);
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = -0.04; this.recoilP = 0; this.shake = 0;
    this.eye = EYE; this.onGround = true; this.crouching = false;
    this.bobT = 0; this.stepT = 0; this.landDip = 0;
    this.slideT = 0; this.vault = null;
    this.hp = 100; this.alive = true; this.lastHit = -99; this.invuln = 0; this.deadT = 0;
    this.armor = 0; this.maxArmor = 150; // armour plates: 50 each, soak damage before health
    // viewmodel overlay scene
    this.vmScene = new THREE.Scene();
    this.vmCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    this.vmScene.add(new THREE.HemisphereLight('#e6f2ff', '#8a7a5a', 2.6));
    this.vmScene.add(new THREE.AmbientLight('#ffffff', 1.1));
    const dl = new THREE.DirectionalLight('#fff1d6', 2.8); dl.position.set(1, 2, 2); this.vmScene.add(dl);
    this.flashLight = new THREE.PointLight('#ffb35a', 0, 9, 2);
    this.vmFlashLight = new THREE.PointLight('#ffb35a', 0, 2, 2); this.vmFlashLight.position.set(0.1, -0.05, -0.5); this.vmScene.add(this.vmFlashLight);
    this.weapons = new WeaponManager(this, assets);
  }

  // returns true if the hit landed (not invulnerable / already down)
  damage(dmg, melee) {
    if (!this.alive || this.invuln > 0) return false;
    if (this.armor > 0) {
      const soak = Math.min(this.armor, dmg * (melee ? 0.7 : 1));
      this.armor -= soak; dmg -= soak;
      if (this.armor <= 0) { this.armor = 0; this.plateBroke = true; }
    }
    this.hp -= dmg; this.lastHit = performance.now() / 1000;
    this.shake = Math.max(this.shake, melee ? 0.9 : 0.35);
    this.pitch += melee ? 0.04 : 0.012; this.yaw += (Math.random() - 0.5) * (melee ? 0.06 : 0.02);
    if (this.hp <= 0) { this.hp = 0; this.alive = false; this.deadT = 0; this.vel.set(0, 0, 0); this.slideT = 0; this.vault = null; }
    return true;
  }
  respawn(x, z) {
    this.pos.set(x, heightAt(x, z), z); this.vel.set(0, 0, 0);
    this.hp = 100; this.alive = true; this.invuln = 2.5; this.yaw = 0; this.pitch = -0.04; this.recoilP = 0;
    input.crouch = false; input.fire = false; input.ads = false;
  }

  get forward() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }

  // collider height test: can't walk through unless feet are above it
  blocks(c) { return this.pos.y < heightAt(c.x, c.z) + (c.h ?? 9) - 0.05; }

  update(dt, ctx) {
    pollKeys();
    this.invuln = Math.max(0, this.invuln - dt);
    if (!this.alive) {
      // down: camera slumps to the sand
      this.deadT += dt; input.look.x = input.look.y = 0; input.fire = false;
      const k = Math.min(1, this.deadT / 0.8);
      this.cam.position.set(this.pos.x, this.pos.y + 1.65 - k * 1.35, this.pos.z);
      this.cam.rotation.set(this.pitch + k * 0.5, this.yaw, k * 0.9, 'YXZ');
      for (const id in this.weapons.vms) this.weapons.vms[id].root.visible = false;
      return false;
    }
    if (performance.now() / 1000 - this.lastHit > 4 && this.hp < 100) this.hp = Math.min(100, this.hp + 32 * dt);
    const W = this.weapons, def = W.def;
    // ---- look
    const lookX = input.look.x, lookY = input.look.y;
    const scopeMul = W.scoped ? 0.3 : 1;
    const sens = input.sens * settings.sens * (1 + W.ads * (0.6 * settings.adsSens - 1)) * scopeMul;
    this.yaw -= lookX * sens; this.pitch -= lookY * sens * (settings.invert ? -1 : 1);
    input.look.x = input.look.y = 0;
    if (!input.fire) { const back = this.recoilP * Math.min(1, dt * 6); this.pitch -= back; this.recoilP -= back; }
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));

    // ---- stance
    let sprinting = input.sprint && input.move.y > 0.3 && W.ads < 0.3 && !this.crouching && this.slideT <= 0;
    if (sprinting && input.fire && W.state === 'idle') sprinting = false;
    // slide: crouch pressed while sprinting
    if (input.crouch !== this.lastCrouch) {
      if (input.crouch && (this.wasSprinting || this.slideT > 0) && this.onGround && this.slideT <= 0) {
        this.slideT = 0.75; const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        this.vel.x = f.x * SPRINT * 1.35; this.vel.z = f.z * SPRINT * 1.35; SFX.sfxSlide();
      }
      this.lastCrouch = input.crouch;
    }
    this.crouching = input.crouch;
    if (this.slideT > 0) { this.slideT -= dt; sprinting = false; if (input.jump) this.slideT = 0; }
    const sliding = this.slideT > 0;

    // ---- vault over low cover (jump near something knee-to-chest high)
    if (input.jump && this.onGround && !this.vault) {
      const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      for (const c of colliders) {
        if (c.h === undefined || c.h > 1.3) continue;
        const dx = c.x - this.pos.x, dz = c.z - this.pos.z, dist = Math.hypot(dx, dz);
        if (dist < c.r + 1.1 && (dx * f.x + dz * f.z) / dist > 0.6) {
          const end = this.pos.clone().addScaledVector(f, c.r * 2 + 1.3);
          end.y = heightAt(end.x, end.z);
          this.vault = { t: 0, dur: 0.45, from: this.pos.clone(), to: end, h: heightAt(c.x, c.z) + c.h + 0.15 };
          input.jump = false; SFX.sfxVault(); break;
        }
      }
    }
    const before = this.pos.clone();
    if (this.vault) {
      const v = this.vault; v.t += dt / v.dur;
      const k = Math.min(1, v.t), e = k * k * (3 - 2 * k);
      this.pos.lerpVectors(v.from, v.to, e);
      this.pos.y = Math.max(this.pos.y, v.from.y + (v.h - v.from.y) * Math.sin(k * Math.PI) + (v.to.y - v.from.y) * k);
      this.vel.set(0, 0, 0);
      if (k >= 1) { this.vault = null; this.landDip = 1; }
    } else {
      const speed = sliding ? 0 : sprinting ? SPRINT : this.crouching ? CROUCH : W.ads > 0.5 ? ADSMOVE : WALK;
      const depth = Math.max(0, -heightAt(this.pos.x, this.pos.z));
      const wade = 1 / (1 + depth * 1.2);
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const mv = new THREE.Vector3(fx * input.move.y + -fz * input.move.x, 0, fz * input.move.y + fx * input.move.x);
      if (mv.lengthSq() > 1) mv.normalize();
      const target = mv.multiplyScalar(speed * wade * (def.move || 1));
      if (this.lunge && this.lunge.t > 0) { this.lunge.t -= dt; this.vel.x = this.lunge.dir.x * 13; this.vel.z = this.lunge.dir.z * 13; }
      else if (sliding) { this.vel.x *= 1 - dt * 1.4; this.vel.z *= 1 - dt * 1.4; }
      else {
        const accel = this.onGround ? 12 : 2;
        this.vel.x += (target.x - this.vel.x) * Math.min(1, dt * accel);
        this.vel.z += (target.z - this.vel.z) * Math.min(1, dt * accel);
      }
      if (input.jump && this.onGround && !this.crouching) { this.vel.y = 5.4; this.onGround = false; }
      this.vel.y -= 16 * dt;
      this.pos.addScaledVector(this.vel, dt);
      for (const c of colliders) {
        if (!this.blocks(c)) continue;
        const dx = this.pos.x - c.x, dz = this.pos.z - c.z, d = Math.hypot(dx, dz), r = c.r + 0.35;
        if (d < r && d > 0.0001) { this.pos.x = c.x + dx / d * r; this.pos.z = c.z + dz / d * r; }
      }
      this.pos.x = Math.max(-BEACH_HALF + 8, Math.min(BEACH_HALF - 8, this.pos.x));
      this.pos.z = Math.max(shoreZ(this.pos.x) - 14, Math.min(165, this.pos.z));
      // stand on top of low cover if we landed on it
      let g = heightAt(this.pos.x, this.pos.z);
      for (const c of colliders) if (c.h !== undefined && c.h < 1.3 && Math.hypot(this.pos.x - c.x, this.pos.z - c.z) < c.r && !this.blocks(c)) g = Math.max(g, heightAt(c.x, c.z) + c.h);
      const wasAir = !this.onGround, fallV = this.vel.y;
      if (this.pos.y <= g) { this.pos.y = g; this.vel.y = 0; this.onGround = true; }
      else if (this.pos.y - g < 0.25 && this.vel.y <= 0) { this.pos.y = g; this.vel.y = 0; this.onGround = true; }
      else this.onGround = false;
      if (wasAir && this.onGround && fallV < -3) { this.landDip = Math.min(1, -fallV / 8); SFX.sfxStep(true); }
    }
    if (fenceBlock(before, this.pos, 0.35)) { this.pos.y = Math.max(this.pos.y, heightAt(this.pos.x, this.pos.z)); this.vault = null; }
    input.jump = false;
    this.wasSprinting = sprinting;
    const eyeT = sliding ? EYE_SLIDE : this.crouching ? EYE_CROUCH : EYE;
    this.eye += (eyeT - this.eye) * Math.min(1, dt * (sliding ? 14 : 10));
    this.landDip *= 1 - Math.min(1, dt * 7);

    // ---- head bob + footsteps
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && hs > 0.5 && !sliding) {
      this.bobT += dt * hs * 1.65; this.stepT += dt * hs;
      if (this.stepT > 2.1) { this.stepT = 0; SFX.sfxStep(true); }
    }
    const bobAmt = sliding ? 0 : Math.min(1, hs / SPRINT);
    const bobY = Math.abs(Math.sin(this.bobT)) * 0.06 * bobAmt, bobX = Math.cos(this.bobT) * 0.035 * bobAmt;

    // ---- weapons
    if (input.swap) { W.swap(); input.swap = false; }
    if (input.slot !== undefined) { W.swap(input.slot); input.slot = undefined; }
    if (input.meleeToggle) { W.toggleMelee(); input.meleeToggle = false; }
    if (input.grenade) { W.throwGrenade(ctx.throwGrenade); input.grenade = false; }
    const fired = W.update(dt, input, {
      sprinting, sliding, vaulting: !!this.vault, speed: hs, crouch: this.crouching, lookX, lookY,
      bobX, bobY, landDip: this.landDip, shoot: ctx.shoot, melee: ctx.melee,
    });
    const fl = W.flashT > 0 ? 6 : 0; this.flashLight.intensity = fl * 8; this.vmFlashLight.intensity = fl;

    // ---- camera
    this.shake *= 1 - Math.min(1, dt * 8);
    const sx = (Math.random() - 0.5) * this.shake * 0.03, sy = (Math.random() - 0.5) * this.shake * 0.03;
    // sniper scope sway (slow figure-eight), steadier when crouched
    let swX = 0, swY = 0;
    if (W.scoped) { const tt = performance.now() / 1000, amp = this.crouching ? 0.0012 : 0.0025; swX = Math.sin(tt * 0.9) * amp; swY = Math.sin(tt * 1.8) * amp * 0.6; }
    this.cam.position.set(this.pos.x, this.pos.y + this.eye + bobY * 0.6 - this.landDip * 0.12, this.pos.z);
    const roll = bobX * 0.15 * (1 - W.ads) + (sliding ? 0.06 : 0);
    this.cam.rotation.set(this.pitch + sy + swY, this.yaw + sx + swX, roll, 'YXZ');
    const FOV = settings.fov, fovT = sprinting ? FOV + 7 : FOV + (def.adsFov - FOV) * W.ads;
    this.cam.fov += (fovT - this.cam.fov) * Math.min(1, dt * (W.scoped ? 30 : 12)); this.cam.updateProjectionMatrix();
    this.flashLight.position.copy(this.cam.position).addScaledVector(this.forward, 1.2);
    this.vmCam.fov = 58 - W.ads * 12; this.vmCam.updateProjectionMatrix();
    this.sprinting = sprinting; this.sliding = sliding; this.speed = hs;
    return fired;
  }
}
