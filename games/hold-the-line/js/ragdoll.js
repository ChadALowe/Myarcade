// Rapier ragdolls: 11 rigid bodies per raider, mapped 1:1 onto the skeleton built in Blender.
// Rapier (~4 MB, WASM embedded) loads in the background; until it's ready deaths use the simple fall.
import * as THREE from 'three';
import { waveAt, heightAt } from './terrain.js';
import { colliders } from './world.js';

const RAPIER_URL = 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';
let R = null;

// bone -> body shape. len = bone length (m). Joint: knees/elbows are hinges with limits, the rest ball joints.
const PARTS = [
  { b: 'hips', p: null, len: 0.12, shape: ['box', 0.16, 0.09, 0.11] },
  { b: 'spine', p: 'hips', len: 0.42, shape: ['box', 0.19, 0.2, 0.12] },
  { b: 'head', p: 'spine', len: 0.34, shape: ['ball', 0.15], center: 0.16 },
  { b: 'upperarmL', p: 'spine', len: 0.27, shape: ['cap', 0.08, 0.065] },
  { b: 'forearmL', p: 'upperarmL', len: 0.25, shape: ['cap', 0.09, 0.058], hinge: [-2.5, 0.05] },
  { b: 'upperarmR', p: 'spine', len: 0.27, shape: ['cap', 0.08, 0.065] },
  { b: 'forearmR', p: 'upperarmR', len: 0.25, shape: ['cap', 0.09, 0.058], hinge: [-2.5, 0.05] },
  { b: 'thighL', p: 'hips', len: 0.42, shape: ['cap', 0.13, 0.088] },
  { b: 'shinL', p: 'thighL', len: 0.41, shape: ['cap', 0.13, 0.072], hinge: [-0.05, 2.5] },
  { b: 'thighR', p: 'hips', len: 0.42, shape: ['cap', 0.13, 0.088] },
  { b: 'shinR', p: 'thighR', len: 0.41, shape: ['cap', 0.13, 0.072], hinge: [-0.05, 2.5] },
];
const GROUP_STATIC = (0xffff << 16) | 0xffff;
const GROUP_RAG = (0x0002 << 16) | 0x0001; // ragdolls collide with the world, not with each other (cheap)

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();

export class Ragdolls {
  constructor(scene, isMobile) {
    this.scene = scene; this.max = isMobile ? 8 : 14;
    this.active = []; this.ready = false; this.acc = 0;
  }

  async load(terrainMesh) {
    try {
      const mod = await import(RAPIER_URL);
      R = mod.default; await R.init();
    } catch (e) { console.warn('physics unavailable, using simple deaths', e); return false; }
    const w = this.world = new R.World({ x: 0, y: -12, z: 0 });
    w.timestep = 1 / 60;
    // terrain as a static triangle mesh
    const g = terrainMesh.geometry, pos = g.attributes.position.array, idx = g.index.array;
    const ground = w.createRigidBody(R.RigidBodyDesc.fixed());
    w.createCollider(R.ColliderDesc.trimesh(new Float32Array(pos), new Uint32Array(idx)).setFriction(0.9).setCollisionGroups(GROUP_STATIC), ground);
    // props: sandbags, hedgehogs, rocks, crates, wrecks... as cylinders
    for (const c of colliders) {
      const h = c.h ?? 3.5;
      const b = w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(c.x, this.groundY(c) + h / 2, c.z));
      w.createCollider(R.ColliderDesc.cylinder(h / 2, c.r * 0.92).setFriction(0.8).setCollisionGroups(GROUP_STATIC), b);
    }
    this.ready = true;
    return true;
  }
  groundY(c) { return heightAt(c.x, c.z); }
  push(rd, v) { if (!rd || rd.frozen) return; for (const { body } of rd.parts) { const lv = body.linvel(); body.setLinvel({ x: lv.x + v.x, y: lv.y + v.y, z: lv.z + v.z }, true); } }

  // build a ragdoll from the raider's current pose. impulse: {vel: all-body velocity, hit: Vector3 extra velocity on part `at`}
  spawn(raider, { vel = null, hit = null, at = 'spine' } = {}) {
    if (!this.ready) return null;
    while (this.active.length >= this.max) this.freeze(this.active[0]);
    const obj = raider.obj; obj.updateMatrixWorld(true);
    const rd = { raider, bodies: {}, bones: {}, parts: [], age: 0, still: 0 };
    for (const P of PARTS) {
      const bone = obj.getObjectByName(P.b) || obj.getObjectByName(P.b.replace(/([LR])$/, '.$1'));
      if (!bone) return null;
      bone.matrixWorld.decompose(_p, _q, _v);
      const yAx = new THREE.Vector3(0, 1, 0).applyQuaternion(_q);
      const off = P.center ?? P.len / 2;
      const c = _p.clone().addScaledVector(yAx, off);
      const body = this.world.createRigidBody(R.RigidBodyDesc.dynamic()
        .setTranslation(c.x, c.y, c.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
        .setLinearDamping(0.15).setAngularDamping(P.b === 'head' ? 3 : 1.6).setCcdEnabled(P.b === 'spine' || P.b === 'hips'));
      const s = P.shape;
      const cd = s[0] === 'box' ? R.ColliderDesc.cuboid(s[1], s[2], s[3]) : s[0] === 'ball' ? R.ColliderDesc.ball(s[1]) : R.ColliderDesc.capsule(s[1], s[2]);
      cd.setDensity(P.b === 'spine' || P.b === 'hips' ? 1100 : 900).setFriction(0.9).setRestitution(0.05).setCollisionGroups(GROUP_RAG);
      this.world.createCollider(cd, body);
      rd.bodies[P.b] = body; rd.bones[P.b] = bone;
      rd.parts.push({ P, body, bone, off });
    }
    // joints
    for (const { P, body, bone } of rd.parts) {
      if (!P.p) continue;
      const parent = rd.bodies[P.p];
      bone.getWorldPosition(_p);                          // child's joint = its bone head
      const pt = parent.translation(), pr = parent.rotation();
      _q.set(pr.x, pr.y, pr.z, pr.w).invert();
      const a1 = _p.clone().sub(_v.set(pt.x, pt.y, pt.z)).applyQuaternion(_q);
      const off = P.center ?? P.len / 2;
      const a2 = { x: 0, y: -off, z: 0 };
      let jd;
      if (P.hinge) jd = R.JointData.revolute({ x: a1.x, y: a1.y, z: a1.z }, a2, { x: 1, y: 0, z: 0 });
      else jd = R.JointData.spherical({ x: a1.x, y: a1.y, z: a1.z }, a2);
      const j = this.world.createImpulseJoint(jd, parent, body, true);
      if (P.hinge) j.setLimits(P.hinge[0], P.hinge[1]);
    }
    // momentum + the killing blow
    for (const { P, body } of rd.parts) {
      const v = { x: 0, y: 0, z: 0 };
      if (vel) { v.x += vel.x; v.y += vel.y; v.z += vel.z; }
      if (hit && (P.b === at || (at === 'spine' && (P.b === 'hips' || P.b === 'head')))) { const k = P.b === at ? 1 : 0.6; v.x += hit.x * k; v.y += hit.y * k; v.z += hit.z * k; }
      body.setLinvel(v, true);
      if (vel && vel.lengthSq() > 30) body.setAngvel({ x: (Math.random() - 0.5) * 8, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 8 }, true);
    }
    raider.mixer.stopAllAction();
    this.active.push(rd); raider.ragdoll = rd;
    return rd;
  }

  freeze(rd) {
    if (rd.frozen) return;
    rd.frozen = true;
    for (const { body } of rd.parts) this.world.removeRigidBody(body);
    this.active = this.active.filter(x => x !== rd);
  }
  remove(rd) { if (rd && !rd.frozen) this.freeze(rd); }

  // explosion shove on live ragdolls; frozen corpses nearby get re-ragdolled
  blast(pos, radius, power, raiders) {
    if (!this.ready) return;
    for (const r of raiders) {
      if (r.state !== 'dead' || !r.ragdoll) continue;
      let rd = r.ragdoll;
      const hp = rd.bones.hips.getWorldPosition(_v);
      const d = hp.distanceTo(pos); if (d > radius) continue;
      const k = 1 - d / radius;
      const out = hp.clone().sub(pos).setY(0).normalize().multiplyScalar(4 + 10 * k).setY(4 + 8 * k);
      if (rd.frozen) { if (r.deadT > 12) continue; rd = this.spawn(r, { vel: out }); if (!rd) continue; }
      else for (const { body } of rd.parts) { const lv = body.linvel(); body.setLinvel({ x: lv.x + out.x, y: lv.y + out.y, z: lv.z + out.z }, true); }
      rd.age = 0; rd.still = 0;
    }
  }

  update(dt, t) {
    if (!this.ready) return;
    // buoyancy + drag for bodies in the surf
    for (const rd of this.active) {
      for (const { body } of rd.parts) {
        const p = body.translation(), wy = waveAt(p.x, p.z, t);
        if (p.y < wy + 0.05) {
          const depth = Math.min(1, (wy + 0.05 - p.y) / 0.3), m = body.mass();
          body.applyImpulse({ x: 0, y: m * 13.5 * depth * dt, z: 0 }, true);
          const lv = body.linvel(); const k = 1 - Math.min(1, dt * 2.5);
          body.setLinvel({ x: lv.x * k, y: lv.y * k, z: lv.z * k }, true);
        }
      }
    }
    this.acc = Math.min(this.acc + dt, 3 / 60);
    while (this.acc >= 1 / 60) { this.world.step(); this.acc -= 1 / 60; }
    // drive the skeleton from the bodies (parents first)
    for (const rd of this.active) {
      rd.age += dt;
      let maxV = 0;
      for (const { P, body, bone, off } of rd.parts) {
        const tr = body.translation(), ro = body.rotation();
        _q.set(ro.x, ro.y, ro.z, ro.w);
        _p.set(0, -off, 0).applyQuaternion(_q).add(_v.set(tr.x, tr.y, tr.z));
        _m.compose(_p, _q, _s);                                  // bone world matrix
        _m2.copy(bone.parent.matrixWorld).invert().multiply(_m); // -> local
        _m2.decompose(bone.position, bone.quaternion, _v);
        bone.updateMatrix(); bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix);
        const lv = body.linvel(); maxV = Math.max(maxV, Math.abs(lv.x) + Math.abs(lv.y) + Math.abs(lv.z));
      }
      rd.still = maxV < 0.25 ? rd.still + dt : 0;
    }
    // settle: freeze bodies that have come to rest (or after a while) to save CPU
    for (const rd of this.active.slice()) if (rd.still > 1.2 || rd.age > 9) this.freeze(rd);
  }
}
