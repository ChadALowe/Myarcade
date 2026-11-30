// Sky, lighting and prop placement (instanced where possible for mobile).
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { heightAt, shoreZ, BEACH_HALF, CHECKPOINT, ROAD_X, ROAD_H } from './terrain.js';

export const colliders = []; // {x, z, r, h?}  h = height (vaultable if low); no h = tall
export const crates = [];    // {type:'ammo'|'armory', x, y, z}
export const spawnPoints = []; // fighting positions (respawn spots)

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

function meshesOf(gltfScene) {
  const out = [];
  gltfScene.updateMatrixWorld(true);
  gltfScene.traverse(o => { if (o.isMesh) out.push(o); });
  return out;
}

// place many copies of a (static) GLB as InstancedMeshes. items: [{x,y,z,ry,s}]
function instance(scene, gltf, items, { shadow = true } = {}) {
  const meshes = meshesOf(gltf.scene);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  for (const src of meshes) {
    const im = new THREE.InstancedMesh(src.geometry, src.material, items.length);
    items.forEach((it, i) => {
      e.set(it.rx || 0, it.ry || 0, it.rz || 0); q.setFromEuler(e);
      v.set(it.x, it.y, it.z); s.setScalar(it.s || 1);
      m4.compose(v, q, s).multiply(src.matrixWorld);
      im.setMatrixAt(i, m4);
    });
    im.castShadow = shadow; im.receiveShadow = true;
    im.computeBoundingSphere();
    im.matrixAutoUpdate = false; im.updateMatrix();   // static scenery: skip per-frame matrix work
    scene.add(im);
  }
}

export function buildSky(scene, renderer) {
  const sky = new Sky();
  sky.scale.setScalar(4000);
  const u = sky.material.uniforms;
  u.turbidity.value = 3; u.rayleigh.value = 1.2; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.85;
  const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(58), THREE.MathUtils.degToRad(35));
  u.sunPosition.value.copy(sun);
  scene.add(sky);
  scene.fog = new THREE.Fog('#c9d6d8', 120, 650);
  const hemi = new THREE.HemisphereLight('#dfefff', '#b59b6b', 1.25);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight('#fff1d6', 2.6);
  dir.position.copy(sun).multiplyScalar(100);
  dir.castShadow = true;
  const sc = dir.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
  dir.shadow.bias = -0.0006; dir.shadow.normalBias = 0.04;
  scene.add(dir); scene.add(dir.target);
  return { sky, sun, dir, hemi };
}

export function followShadow(dir, sun, p) {
  dir.target.position.set(p.x, 0, p.z);
  dir.position.set(p.x + sun.x * 120, sun.y * 120, p.z + sun.z * 120);
}

export function placeProps(scene, A, isMobile) {
  const R = rng(12345);
  const onGround = (x, z, sink = 0) => heightAt(x, z) - sink;
  const free = (x, z, r) => colliders.every(c => Math.hypot(c.x - x, c.z - z) > c.r + r) && Math.abs(x - ROAD_X) > 6 + r;

  // checkpoint (single model) on the road
  const cp = A.checkpoint.scene;
  cp.position.set(CHECKPOINT.x, ROAD_H, CHECKPOINT.z);
  cp.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(cp); cp.updateMatrixWorld(true); cp.traverse(o => { o.matrixAutoUpdate = false; });
  colliders.push({ x: 4.2, z: CHECKPOINT.z, r: 1.6 }, { x: 5.6, z: CHECKPOINT.z + 1.3, r: 0.3 });
  for (const [x, y] of [[-1.6, -4.0], [1.6, -7.0], [-4.6, 0], [6.8, 0]]) // jersey barriers (blender y -> -z)
    for (const k of [-0.8, 0, 0.8]) colliders.push({ x: x + k, z: CHECKPOINT.z - y, r: 0.45, h: 0.82 });

  // sandbag positions (player fighting positions)
  const bags = [];
  const fight = [[0, 26], [-62, 30], [66, 28], [-140, 31], [145, 30], [-200, 33], [205, 32]];
  for (const [x, z] of fight) spawnPoints.push({ x, z: z + 5 });
  for (const [fx, fz] of fight) {
    for (let k = -1; k <= 1; k++) {
      const a = k * 0.55;
      const x = fx + Math.sin(a) * 4.2, z = fz - Math.cos(a) * 4.2;
      bags.push({ x, y: onGround(x, z, 0.05), z, ry: -a });
      for (const o of [-1.1, 0, 1.1]) colliders.push({ x: x + Math.cos(a) * o, z: z + Math.sin(a) * o, r: 0.5, h: 0.8 });
    }
  }
  // a couple of walls by the checkpoint
  for (const [x, z, ry] of [[-6, CHECKPOINT.z - 10, 0], [7, CHECKPOINT.z - 12, 0.2]]) {
    bags.push({ x, y: onGround(x, z, 0.05), z, ry });
    for (const o of [-1.1, 0, 1.1]) colliders.push({ x: x + o, z, r: 0.5, h: 0.8 });
  }
  instance(scene, A.sandbags, bags);

  // hedgehogs along the tideline
  const hh = [];
  for (let i = 0; i < (isMobile ? 34 : 50); i++) {
    const x = -BEACH_HALF + 25 + R() * (BEACH_HALF * 2 - 50), d = 1 + R() * 14, z = shoreZ(x) + d;
    if (!free(x, z, 1.2)) continue;
    hh.push({ x, y: onGround(x, z, 0.15), z, ry: R() * 6.28 });
    colliders.push({ x, z, r: 0.9, h: 1.15 });
  }
  instance(scene, A.hedgehog, hh);

  // rocks: separate meshes inside rocks.glb -> place each type
  const rockMeshes = meshesOf(A.rocks.scene);
  rockMeshes.forEach((rm, idx) => {
    const items = [];
    for (let i = 0; i < 18; i++) {
      const side = R() < 0.5 ? -1 : 1;
      let x, z;
      if (i < 12) { x = side * (BEACH_HALF - 30 + R() * 40); z = shoreZ(x) - 15 + R() * 70; }
      else { x = -BEACH_HALF + 30 + R() * (BEACH_HALF * 2 - 60); z = shoreZ(x) - 4 - R() * 18; }
      const s = 0.8 + R() * 1.8;
      items.push({ x: x - rm.position.x * s, y: onGround(x, z, 0.4 * s), z, ry: R() * 6.28, s });
      colliders.push({ x, z, r: 1.2 * s });
    }
    const g = { scene: new THREE.Group() };
    const c = rm.clone(); c.position.set(0, 0, 0); g.scene.add(c);
    instance(scene, g, items);
  });

  // palms on the dunes
  const palms = [];
  for (let i = 0; i < (isMobile ? 45 : 70); i++) {
    const x = -BEACH_HALF + 15 + R() * (BEACH_HALF * 2 - 30), z = shoreZ(x) + 38 + R() * 70;
    if (!free(x, z, 1)) continue;
    palms.push({ x, y: onGround(x, z, 0.2), z, ry: R() * 6.28, s: 0.85 + R() * 0.5 });
    colliders.push({ x, z, r: 0.35 });
  }
  instance(scene, A.palm, palms);

  // watchtowers
  const towers = [[-26, 52], [95, 50], [-120, 54]];
  instance(scene, A.watchtower, towers.map(([x, z]) => ({ x, y: onGround(x, z, 0.1), z, ry: Math.PI })));
  for (const [x, z] of towers) for (const dx of [-1.2, 1.2]) for (const dz of [-1.2, 1.2]) colliders.push({ x: x + dx, z: z + dz, r: 0.3 });

  // crates / barrels / wrecks from props.glb (named meshes)
  const pm = {}; meshesOf(A.props.scene).forEach(m => pm[m.name] = m);
  const mk = (name, items) => {
    const g = { scene: new THREE.Group() }; const c = pm[name].clone(); c.position.set(0, 0, 0); g.scene.add(c); instance(scene, g, items);
  };
  const crateProps = [], barrels = [];
  for (const [fx, fz] of fight.concat([[3, CHECKPOINT.z - 3], [-5, CHECKPOINT.z + 4]])) {
    for (let k = 0; k < 2; k++) {
      const x = fx + (R() - 0.5) * 6, z = fz + 2 + R() * 3;
      if (!free(x, z, 0.7)) continue;
      (k ? barrels : crateProps).push({ x, y: onGround(x, z, 0.05), z, ry: R() * 6.28 });
      colliders.push({ x, z, r: k ? 0.35 : 0.6, h: 0.9 });
    }
  }
  mk('Crate', crateProps); mk('Barrel', barrels);
  const wrecks = [[-92, 5, 0.6], [118, 8, -0.9], [30, -3, 2.0]].map(([x, d, ry]) => {
    const z = shoreZ(x) + d; colliders.push({ x, z, r: 2.2, h: 1.3 }, { x: x + Math.sin(ry) * 2, z: z + Math.cos(ry) * 2, r: 1.5, h: 1.3 });
    return { x, y: onGround(x, z, 0.3), z, ry, rz: 0.25 };
  });
  mk('Wreck', wrecks);

  // supply crates: ammo at every fighting position, armories at three of them
  const cm = {}; meshesOf(A.crates.scene).forEach(m => cm[m.name] = m);
  const mkC = (name, items) => { const g = { scene: new THREE.Group() }; const c = cm[name].clone(); c.position.set(0, 0, 0); g.scene.add(c); instance(scene, g, items); };
  const ammo = [], arm = [];
  for (const [fx, fz] of fight) {
    const x = fx + 2.4, z = fz + 3.2;
    ammo.push({ x, y: onGround(x, z, 0.03), z, ry: 0.3 }); crates.push({ type: 'ammo', x, y: onGround(x, z), z });
    colliders.push({ x, z, r: 0.45, h: 0.5 });
  }
  for (const [fx, fz] of [fight[0], fight[3], fight[4], [-4, CHECKPOINT.z - 6]]) {
    const x = fx - 2.6, z = fz + 3.4;
    arm.push({ x, y: onGround(x, z, 0.03), z, ry: Math.PI }); crates.push({ type: 'armory', x, y: onGround(x, z), z });
    colliders.push({ x: x - 0.5, z, r: 0.45 }, { x: x + 0.5, z, r: 0.45 });
  }
  mkC('AmmoCrate', ammo); mkC('Armory', arm);
}
