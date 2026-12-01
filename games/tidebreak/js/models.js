// Loads the Blender models and hands out copies.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const roots = new Map();
const VC = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const accentCache = new Map();
const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff1c4 });
const lamCache = new Map();

export function accentMat(hex) {
  if (!accentCache.has(hex)) accentCache.set(hex, new THREE.MeshLambertMaterial({ color: hex, flatShading: true, emissive: new THREE.Color(hex).multiplyScalar(0.25) }));
  return accentCache.get(hex);
}

export async function loadModels(onProgress) {
  const gltf = await new GLTFLoader().loadAsync('models/models.glb', e => onProgress && e.total && onProgress(e.loaded / e.total));
  for (const o of [...gltf.scene.children]) {
    o.removeFromParent();
    o.traverse(m => {
      if (!m.isMesh) return;
      const n = m.material.name;
      if (n === 'vc') m.material = VC;
      else if (n === 'glow') m.material = glowMat;
      else if (n === 'accent') m.material = accentMat('#c0392b');
      else {
        const key = m.material.color.getHexString();
        if (!lamCache.has(key)) lamCache.set(key, new THREE.MeshLambertMaterial({ color: m.material.color, flatShading: true }));
        m.material = lamCache.get(key);
      }
    });
    roots.set(o.name, o);
  }
  return roots;
}

export function has(name) { return roots.has(name); }
export function clone(name) {
  const r = roots.get(name);
  if (!r) { console.warn('missing model', name); return new THREE.Group(); }
  return r.clone(true);
}
export function geometry(name) { const r = roots.get(name); return r && r.isMesh ? r.geometry : (r && r.children[0] && r.children[0].geometry); }
export const vcMaterial = VC;

export function makeTower(type, lv, accent) {
  const g = new THREE.Group();
  if (type === 'wall_wood' || type === 'wall_stone') { g.add(clone(type)); return { group: g }; }
  const body = clone(`${type}_${lv}`); g.add(body);
  let acc = null, turret = null;
  if (has(`${type}_${lv}_accent`)) { acc = clone(`${type}_${lv}_accent`); acc.material = accentMat(accent); g.add(acc); }
  if (has(`${type}_${lv}_turret`)) { turret = clone(`${type}_${lv}_turret`); turret.position.y = [1.1, 1.5, 1.9][lv - 1]; g.add(turret); }
  return { group: g, accent: acc, turret };
}

const find = (root, prefix) => { let f = null; root.traverse(o => { if (!f && o.name.startsWith(prefix)) f = o; }); return f; };
export function makeHero(name) {
  const root = clone('hero_' + name);
  const P = { root, hips: find(root, 'Hips'), torso: find(root, 'Torso'), head: find(root, 'Head'), armL: find(root, 'ArmL'), armR: find(root, 'ArmR'), legL: find(root, 'LegL'), legR: find(root, 'LegR') };
  P.hipsY = P.hips.position.y;
  return P;
}

export function poseHero(P, state, t, k = 0) {
  const s = Math.sin(t);
  P.legL.rotation.x = 0; P.legR.rotation.x = 0; P.armL.rotation.set(0, 0, -0.08); P.armR.rotation.set(0, 0, 0.08);
  P.torso.rotation.set(0, 0, 0); P.hips.position.y = P.hipsY; P.root.rotation.x = 0; P.root.rotation.z = 0;
  if (state === 'walk') {
    P.legL.rotation.x = s * 0.7; P.legR.rotation.x = -s * 0.7; P.armL.rotation.x = -s * 0.6; P.armR.rotation.x = s * 0.6;
    P.hips.position.y = P.hipsY + Math.abs(Math.cos(t)) * 0.04;
  } else if (state === 'attack') {
    // k: 0..1 swing progress
    const w = Math.sin(Math.min(1, k) * Math.PI);
    P.armR.rotation.x = -2.2 * w + 0.4; P.torso.rotation.y = -0.3 * w; P.armL.rotation.x = -0.6 * w;
  } else if (state === 'shoot') {
    P.armL.rotation.x = -1.5; P.armR.rotation.x = -1.3 + Math.sin(Math.min(1, k) * Math.PI) * 0.4; P.torso.rotation.y = 0.3;
  } else if (state === 'cast') {
    P.armR.rotation.x = -2.6 - s * 0.1; P.armL.rotation.x = -2.4 + s * 0.1;
  } else if (state === 'down') {
    P.root.rotation.x = -1.4; P.hips.position.y = 0.2;
  } else { // idle
    P.armL.rotation.z = -0.1 - s * 0.02; P.armR.rotation.z = 0.1 + s * 0.02; P.hips.position.y = P.hipsY + s * 0.01;
  }
}
