// Sheep, hens, field gates and the debris they leave.
import * as THREE from 'three';
import { N, BX, BZ } from './dims.js';
const rr = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;

function herd(scene, prop, count) {
  const parts = [];
  prop.updateMatrixWorld(true);
  prop.traverse(o => { if (o.isMesh) { const g = o.geometry.clone().applyMatrix4(o.matrixWorld); const m = new THREE.InstancedMesh(g, o.material, count); m.castShadow = true; m.frustumCulled = false; scene.add(m); parts.push(m); } });
  const d = new THREE.Object3D();
  return {
    set(i, x, y, z, a, tilt, s = 1) { d.position.set(x, y, z); d.rotation.set(tilt, a, 0, 'YXZ'); d.scale.setScalar(s); d.updateMatrix(); for (const m of parts) m.setMatrixAt(i, d.matrix); },
    commit() { for (const m of parts) m.instanceMatrix.needsUpdate = true; },
    dispose() { for (const m of parts) { scene.remove(m); m.geometry.dispose(); m.dispose(); } }
  };
}

export function makeLife(W, props, sfx) {
  const root = new THREE.Group(); W.group.add(root);
  const get = n => props.getObjectByName(n);
  const sheep = [], hens = [], gates = [], debris = [];
  for (const t of W.def.flocks || []) {
    const i = Math.floor(t * N), p = W.samples[i], tg = W.tangents[i], side = Math.random() < 0.5 ? 1 : -1;
    const flock = { i, side, timer: rr(3, 9) };
    for (let k = 0; k < 4; k++) sheep.push({ flock, along: rr(-5, 5), off: side * rr(W.HALF + 1.5, W.HALF + 6), goal: 0, x: 0, z: 0, a: rr(0, 6), hop: 0, run: 0, idx: i, vf: 0, spec: null });
  }
  for (const s of sheep) { const f = s.flock, p = W.samples[f.i], t = W.tangents[f.i]; s.x = p.x + t.x * s.along + t.z * s.off; s.z = p.z + t.z * s.along - t.x * s.off; }
  for (const [x, z] of W.def.hens || []) for (let k = 0; k < 5; k++) hens.push({ home: [x + rr(-3, 3), z + rr(-3, 3)], x: x + rr(-3, 3), z: z + rr(-3, 3), a: rr(0, 6), hop: 0, vx: 0, vz: 0, peck: rr(0, 6) });
  const sheepMesh = sheep.length ? herd(root, get('sheep'), sheep.length) : null;
  const henMesh = hens.length ? herd(root, get('hen'), hens.length) : null;

  const solid = o => { const c = o.clone(); c.traverse(m => { if (m.isMesh) { m.castShadow = true; m.userData.shared = true; } }); return c; };
  if (W.shortcut) {
    const { ax, az, bx, bz } = W.shortcut, a = Math.atan2(bx - ax, bz - az);
    for (const u of [0.2, 0.82]) {
      const x = ax + (bx - ax) * u, z = az + (bz - az) * u, g = solid(get('gate'));
      g.position.set(x, W.height(x, z), z); g.rotation.y = a; g.scale.x = 1.7; root.add(g);
      for (const s of [-1, 1]) { const post = solid(get('plank')); post.position.set(x + Math.cos(a) * s * 3.1, W.height(x, z) + 0.7, z - Math.sin(a) * s * 3.1); post.rotation.z = Math.PI / 2; post.scale.set(1.4, 2.4, 2.4); root.add(post); }
      gates.push({ x, z, a, mesh: g, broken: false });
    }
  }
  function smash(g, car) {
    g.broken = true; g.mesh.visible = false; sfx.smash();
    car.vx *= 0.9; car.vz *= 0.9; car.pv += 0.3;
    for (let k = 0; k < 14; k++) {
      const m = solid(get('plank')); m.position.set(g.x + rr(-2.5, 2.5) * Math.cos(g.a), W.height(g.x, g.z) + rr(0.3, 1.3), g.z - rr(-2.5, 2.5) * Math.sin(g.a)); root.add(m);
      debris.push({ m, v: new THREE.Vector3(car.vx * rr(0.5, 1.2) + rr(-4, 4), rr(2, 8), car.vz * rr(0.5, 1.2) + rr(-4, 4)), s: new THREE.Vector3(rr(-7, 7), rr(-7, 7), rr(-7, 7)), rest: false });
    }
  }
  let baaT = 0;
  // where a point sits relative to a tractor: along its nose and across it
  const local = (c, x, z) => { const dx = x - c.x, dz = z - c.z, s = Math.sin(c.h), k = Math.cos(c.h); return { along: dx * s + dz * k, across: dx * k - dz * s }; };
  function update(dt, cars, player, events) {
    baaT -= dt;
    for (const f of new Set(sheep.map(s => s.flock))) { // now and then the flock wanders over the road
      f.timer -= dt;
      if (f.timer <= 0) { f.side *= -1; f.timer = rr(9, 18); for (const s of sheep) if (s.flock === f) { s.off = f.side * rr(W.HALF + 1.5, W.HALF + 6); s.along = rr(-5, 5); s.delay = rr(0, 2.2); } if (Math.hypot(W.samples[f.i].x - player.x, W.samples[f.i].z - player.z) < 40) sfx.baa(); }
    }
    for (const s of sheep) {
      const p = W.samples[s.flock.i], t = W.tangents[s.flock.i];
      let tx = p.x + t.x * s.along + t.z * s.off, tz = p.z + t.z * s.along - t.x * s.off, speed = 1.7;
      if (s.delay > 0) { s.delay -= dt; speed = 0; }
      s.run = Math.max(0, s.run - dt);
      for (const c of cars) {
        const d = Math.hypot(s.x - c.x, s.z - c.z), v = Math.hypot(c.vx, c.vz);
        if (d > 4 + v * 0.7 || v < 1.5) continue;
        const l = local(c, s.x, s.z);
        if (l.along < -2.5 || Math.abs(l.across) > 5) continue;
        const dir = l.across >= 0 ? 1 : -1;
        s.fx = Math.cos(c.h) * dir; s.fz = -Math.sin(c.h) * dir;
        if (s.run <= 0 && baaT <= 0 && c === player) { sfx.baa(); baaT = 0.7; events.push('sheep'); }
        s.run = 0.8; s.delay = 0;
        // they always get away: a startled sheep leaps clear of the wheels
        if (Math.abs(l.across) < 2.1 && l.along < 4.2) {
          const need = 2.2 - Math.abs(l.across);
          s.x += s.fx * need; s.z += s.fz * need; if (s.hop <= 0) { s.hop = 0.5; c.vx *= 0.95; c.vz *= 0.95; }
        }
      }
      if (s.run > 0) { tx = s.x + s.fx * 6; tz = s.z + s.fz * 6; speed = 8.5; }
      const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
      if (d > 0.3 && speed > 0) {
        const step = Math.min(d, speed * dt); s.x = clamp(s.x + dx / d * step, -BX + 2, BX - 2); s.z = clamp(s.z + dz / d * step, -BZ + 2, BZ - 2);
        let turn = Math.atan2(dx, dz) - s.a; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); s.a += turn * Math.min(1, 8 * dt);
        s.gait = (s.gait || 0) + step * 5;
      }
      for (const q of W.boxes) if (Math.abs(s.x - q.x) < q.hx + 0.4 && Math.abs(s.z - q.z) < q.hz + 0.4) s.x = q.x + Math.sign(s.x - q.x || 1) * (q.hx + 0.4);
      s.hop = Math.max(0, s.hop - dt);
      const n = W.nearest(s.x, s.z, s.flock.i, 40); s.idx = n.i; s.onRoad = n.d < W.HALF;
    }
    sheep.forEach((s, i) => sheepMesh.set(i, s.x, W.height(s.x, s.z) + Math.sin((s.hop / 0.5) * Math.PI) * 0.9 + Math.abs(Math.sin(s.gait || 0)) * 0.06, s.z, s.a, Math.sin(s.gait || 0) * 0.04));
    sheepMesh?.commit();
    for (const h of hens) {
      for (const c of cars) {
        const d = Math.hypot(h.x - c.x, h.z - c.z);
        if (d < 6 && Math.hypot(c.vx, c.vz) > 2) {
          const l = local(c, h.x, h.z), dir = l.across >= 0 ? 1 : -1;
          h.vx = Math.cos(c.h) * dir * 7 + rr(-2, 2); h.vz = -Math.sin(c.h) * dir * 7 + rr(-2, 2);
          if (h.hop <= 0) { h.hop = rr(0.6, 1.1); if (c === player && Math.random() < 0.5) sfx.cluck(); }
          if (d < 2.4) { h.x += Math.cos(c.h) * dir * (2.5 - Math.abs(l.across)); h.z -= Math.sin(c.h) * dir * (2.5 - Math.abs(l.across)); }
        }
      }
      if (h.hop > 0) { h.hop -= dt; h.x += h.vx * dt; h.z += h.vz * dt; h.a = Math.atan2(h.vx, h.vz); }
      else { const dx = h.home[0] - h.x, dz = h.home[1] - h.z, d = Math.hypot(dx, dz); if (d > 0.4) { h.x += dx / d * 0.9 * dt; h.z += dz / d * 0.9 * dt; h.a = Math.atan2(dx, dz); } }
      h.peck += dt;
    }
    hens.forEach((h, i) => henMesh.set(i, h.x, W.height(h.x, h.z) + (h.hop > 0 ? 0.35 + Math.abs(Math.sin(h.hop * 18)) * 0.5 : 0), h.z, h.a, h.hop > 0 ? -0.3 : Math.max(0, Math.sin(h.peck * 5)) * 0.6, 1.15));
    henMesh?.commit();
    for (const g of gates) if (!g.broken) for (const c of cars) {
      const dx = c.x - g.x, dz = c.z - g.z, through = dx * Math.sin(g.a) + dz * Math.cos(g.a), across = dx * Math.cos(g.a) - dz * Math.sin(g.a);
      if (Math.abs(through) < 2.5 && Math.abs(across) < 3.8) { smash(g, c); if (c === player) events.push('gate'); break; }
    }
    for (const d of debris) {
      if (d.rest) continue;
      d.v.y -= 14 * dt; d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += d.s.x * dt; d.m.rotation.y += d.s.y * dt; d.m.rotation.z += d.s.z * dt;
      const floor = W.height(d.m.position.x, d.m.position.z) + 0.08;
      if (d.m.position.y < floor) { d.m.position.y = floor; if (Math.abs(d.v.y) < 2) { d.rest = true; d.m.rotation.set(0, d.m.rotation.y, 0); } else { d.v.y *= -0.35; d.v.x *= 0.6; d.v.z *= 0.6; d.s.multiplyScalar(0.6); } }
    }
  }
  function reset() {
    for (const g of gates) { g.broken = false; g.mesh.visible = true; }
    for (const d of debris) root.remove(d.m); debris.length = 0;
  }
  return { update, reset, sheep, hens, gates, obstacles: () => sheep.filter(s => s.onRoad), dispose() { sheepMesh?.dispose(); henMesh?.dispose(); W.group.remove(root); } };
}
