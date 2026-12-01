// Loads the Blender models and dresses players in kits, skin, hair and boots.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SKINS, HAIR_COLS, BOOTS, lum } from './teams.js?v=202612011447';

let T = null; // templates

export async function loadModels(onProgress) {
  const gltf = await new GLTFLoader().loadAsync('models/models.glb', e => onProgress && e.total && onProgress(e.loaded / e.total));
  const byName = n => gltf.scene.getObjectByName(n);
  T = { player: byName('Player'), ball: byName('Ball'), goal: byName('Goal'), flood: byName('Floodlight'), flag: byName('CornerFlag') };
  for (const k in T) T[k].removeFromParent();
  // Lambert + flat shading suits low poly and is cheap on phones.
  const lam = new Map();
  for (const k of ['ball', 'goal', 'flood', 'flag']) {
    T[k].traverse(o => {
      if (!o.isMesh) return;
      const src = o.material;
      if (!lam.has(src.name)) {
        const m = new THREE.MeshLambertMaterial({ color: src.color, flatShading: true, emissive: src.emissive, name: src.name });
        if (src.name === 'lamp') m.emissive = new THREE.Color(1, 0.96, 0.85);
        lam.set(src.name, m);
      }
      o.material = lam.get(src.name);
    });
  }
  return T;
}

export const templates = () => T;

const matCache = new Map();
function lambert(key, colour, extra) {
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color: colour, flatShading: true, ...extra }));
  return matCache.get(key);
}

function shade(hex, f) {
  const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString();
}

export function kitTexture(kit) {
  const key = 'tex' + JSON.stringify(kit);
  if (matCache.has(key)) return matCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = kit.c1; g.fillRect(0, 0, 128, 128);
  g.fillStyle = kit.c2;
  switch (kit.pattern) {
    case 'stripes': for (let i = 1; i < 8; i += 2) g.fillRect(i * 16, 0, 16, 128); break;
    case 'hoops': for (let i = 0; i < 8; i += 2) g.fillRect(0, i * 16 + 8, 128, 16); break;
    case 'halves': g.fillRect(64, 0, 64, 128); break;
    case 'sash': g.beginPath(); g.moveTo(0, 22); g.lineTo(22, 0); g.lineTo(128, 106); g.lineTo(106, 128); g.closePath(); g.fill(); break;
    default: break;
  }
  // collar and hem trim
  g.fillStyle = kit.pattern === 'plain' || kit.pattern === 'sleeves' ? kit.c2 : shade(kit.c1, 0.7);
  g.fillRect(44, 0, 40, 6);
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 122, 128, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  matCache.set(key, t);
  return t;
}

function kitMats(kit) {
  const key = 'kit' + JSON.stringify(kit);
  if (matCache.has(key)) return matCache.get(key);
  const m = {
    shirt: new THREE.MeshLambertMaterial({ map: kitTexture(kit), flatShading: true }),
    sleeveL: lambert('c' + (kit.pattern === 'sleeves' ? kit.c2 : kit.c1), kit.pattern === 'sleeves' ? kit.c2 : kit.c1),
    sleeveR: lambert('c' + (kit.pattern === 'sleeves' || kit.pattern === 'halves' ? kit.c2 : kit.c1), kit.pattern === 'sleeves' || kit.pattern === 'halves' ? kit.c2 : kit.c1),
    shorts: lambert('c' + kit.shorts, kit.shorts),
    sock: lambert('c' + kit.socks, kit.socks),
  };
  matCache.set(key, m);
  return m;
}

const numCache = new Map();
function numberMat(num, kit) {
  const ink = kit.pattern === 'plain' || kit.pattern === 'sleeves' ? (lum(kit.c1) > 0.55 ? '#111' : '#fff') : (lum(kit.c1) > 0.55 ? '#111' : '#fff');
  const key = num + ink + (kit.pattern !== 'plain' && kit.pattern !== 'sleeves' ? 'box' : '');
  if (numCache.has(key)) return numCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  if (kit.pattern !== 'plain' && kit.pattern !== 'sleeves') { g.fillStyle = lum(kit.c1) > 0.55 ? '#fff' : '#111'; g.globalAlpha = 0.0; }
  g.globalAlpha = 1;
  g.font = 'bold 46px Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 5; g.strokeStyle = ink === '#fff' ? '#111' : '#fff'; g.strokeText(String(num), 32, 35);
  g.fillStyle = ink; g.fillText(String(num), 32, 35);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false;
  const m = new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.3, depthWrite: false });
  numCache.set(key, m);
  return m;
}

const SCALES = [[0.97, 0.92], [1, 1], [1.04, 1.07]];

// Build one player. look: {skin, hair, hairCol, beard, build, boots}
export function makePlayer(look, kit, num, isKeeper) {
  const root = T.player.clone(true);
  const km = kitMats(kit);
  const skin = lambert('skin' + look.skin, SKINS[look.skin] || SKINS[1]);
  const hairHex = HAIR_COLS[look.hairCol] || HAIR_COLS[0];
  const hair = lambert('hair' + hairHex, hairHex);
  const beard = lambert('beard' + hairHex, shade(hairHex, 0.85));
  const boot = lambert('boot' + look.boots, BOOTS[look.boots] || BOOTS[0]);
  const eye = lambert('eye', '#141418');
  const glove = lambert('glove', '#f2f2f2');
  const nm = numberMat(num, kit);
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = false;
    const n = o.material.name;
    const isLeft = /L$/.test(o.name);
    o.material = n === 'shirt' ? km.shirt : n === 'sleeve' ? (isLeft ? km.sleeveL : km.sleeveR) : n === 'shorts' ? km.shorts
      : n === 'sock' ? km.sock : n === 'skin' ? skin : n === 'hair' ? hair : n === 'beard' ? beard : n === 'boot' ? boot
        : n === 'number' ? nm : n === 'glove' ? glove : eye;
    if (o.name.startsWith('Glove')) o.visible = !!isKeeper;
    if (o.name.startsWith('Hand') && isKeeper) o.visible = false;
  });
  for (let i = 1; i <= 7; i++) { const h = root.getObjectByName('hair_' + i); if (h) h.visible = look.hair === i; }
  for (let i = 1; i <= 3; i++) { const b = root.getObjectByName('beard_' + i); if (b) b.visible = look.beard === i; }
  const [w, h] = SCALES[look.build] || SCALES[1];
  root.scale.set(w, h, w);
  const get = n => root.getObjectByName(n);
  const parts = { root, hips: get('Hips'), torso: get('Torso'), head: get('Head'), armL: get('ArmL'), armR: get('ArmR'), legL: get('LegL'), legR: get('LegR'), shinL: get('ShinL'), shinR: get('ShinR') };
  parts.hipsY = parts.hips.position.y;
  return parts;
}

export function makeBall() { return T.ball.clone(true); }
export function makeGoal() { return T.goal.clone(true); }
export function makeFloodlight() { return T.flood.clone(true); }
export function makeFlag() { return T.flag.clone(true); }

// Pose: state = 'idle' | 'run' | 'kick' | 'slide' | 'dive' | 'celebrate' | 'throw'
export function pose(p, state, phase, amount, extra = 0) {
  const s = Math.sin(phase), c = Math.cos(phase);
  const P = p;
  P.torso.rotation.set(0, 0, 0); P.hips.rotation.set(0, 0, 0); P.hips.position.y = P.hipsY;
  P.root.rotation.x = 0; P.root.rotation.z = 0;
  P.armL.rotation.set(0, 0, -0.08); P.armR.rotation.set(0, 0, 0.08);
  P.head.rotation.set(0, 0, 0);
  if (state === 'run' || state === 'idle') {
    const a = state === 'idle' ? 0.05 : amount;
    P.legL.rotation.x = s * 0.9 * a; P.legR.rotation.x = -s * 0.9 * a;
    P.shinL.rotation.x = Math.max(0, -c) * 1.3 * a + 0.05; P.shinR.rotation.x = Math.max(0, c) * 1.3 * a + 0.05;
    P.armL.rotation.x = -s * 0.8 * a; P.armR.rotation.x = s * 0.8 * a;
    P.torso.rotation.x = 0.18 * a;
    P.hips.position.y = P.hipsY + Math.abs(c) * 0.05 * a;
    if (state === 'idle') { P.armR.rotation.z = 0.12 + s * 0.02; P.armL.rotation.z = -0.12 - s * 0.02; }
  } else if (state === 'kick') {
    // extra: 0..1 progress
    const k = Math.sin(Math.min(1, extra) * Math.PI);
    const swing = extra < 0.45 ? 0.9 * (extra / 0.45) : 0.9 - 2.2 * ((extra - 0.45) / 0.55);
    P.legR.rotation.x = swing; P.shinR.rotation.x = extra < 0.45 ? 1.2 : 0.2;
    P.legL.rotation.x = -0.1; P.shinL.rotation.x = 0.2;
    P.armR.rotation.z = 0.5 * k + 0.1; P.armL.rotation.z = -0.5 * k - 0.1; P.armL.rotation.x = 0.4 * k;
    P.torso.rotation.x = 0.15 * k;
  } else if (state === 'slide') {
    P.root.rotation.x = 0; P.hips.position.y = 0.35; P.torso.rotation.x = -0.9;
    P.legL.rotation.x = -1.35; P.legR.rotation.x = -1.2; P.shinL.rotation.x = 0.3; P.shinR.rotation.x = 0.6;
    P.armR.rotation.z = 0.9; P.armL.rotation.z = -0.9;
  } else if (state === 'dive') {
    // extra: -1 left .. +1 right ; amount 0..1 progress
    P.root.rotation.z = -extra * Math.min(1, amount * 1.6) * 1.35;
    P.armR.rotation.z = 2.8; P.armL.rotation.z = -2.8;
    P.legL.rotation.x = 0.2; P.legR.rotation.x = -0.2;
  } else if (state === 'celebrate') {
    P.armR.rotation.z = 2.6 + s * 0.25; P.armL.rotation.z = -2.6 - s * 0.25;
    P.legL.rotation.x = s * 0.6; P.legR.rotation.x = -s * 0.6;
    P.hips.position.y = P.hipsY + Math.abs(s) * 0.12;
  } else if (state === 'throw') {
    const k = Math.min(1, extra);
    P.armL.rotation.x = -3.0 + k * 2.2; P.armR.rotation.x = -3.0 + k * 2.2;
    P.torso.rotation.x = -0.3 + k * 0.5;
  } else if (state === 'down') {
    P.root.rotation.x = -1.45; P.hips.position.y = 0.18;
    P.armR.rotation.z = 0.4; P.armL.rotation.z = -0.4;
  }
}
