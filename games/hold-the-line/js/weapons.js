// Data-driven arsenal + first-person viewmodel animation.
// Slots: 0 primary, 1 secondary, 2 melee. Models load on demand (see WeaponManager.loader).
import * as THREE from 'three';
import { flashTex } from './fx.js';
import * as SFX from './audio.js';

const AR = 'ASSAULT RIFLE', SMG = 'SMG', LMG = 'LMG', DMR = 'MARKSMAN', SNP = 'SNIPER', SG = 'SHOTGUN', PST = 'PISTOL', LCH = 'LAUNCHER', MEL = 'MELEE';
export const CATEGORIES = [AR, SMG, LMG, DMR, SNP, SG, PST, LCH, MEL];
const SLOT_OF = { [AR]: 0, [SMG]: 0, [LMG]: 0, [DMR]: 0, [SNP]: 0, [SG]: 0, [PST]: 1, [LCH]: 1, [MEL]: 2 };

// dmg: [near, far] across range: [falloff start, falloff end] (m). recoil in radians per shot.
const base = { auto: true, head: 1.6, hip: 0.032, ads: 0.0018, adsTime: 0.18, adsFov: 52, adsDist: 0.3, move: 1, sound: 'rifle', shell: 'brass', tracer: 0.5 };
const W = (o) => Object.assign({}, base, o);
export const WEAPONS = {
  // ---- assault rifles
  m4: W({ cat: AR, name: 'M4A1', model: 'w_m4', rpm: 780, dmg: [34, 24], range: [45, 140], head: 1.7, mag: 30, reserve: 240, reload: 2.0, reloadEmpty: 2.45, adsTime: 0.17, adsDist: 0.17, recoil: { v: 0.0105, h: 0.0042, kick: 0.045 } }),
  ak: W({ cat: AR, name: 'AK-47', model: 'w_ak', rpm: 620, dmg: [42, 31], range: [40, 130], mag: 30, reserve: 240, reload: 2.3, reloadEmpty: 2.8, hip: 0.036, ads: 0.0024, adsTime: 0.2, adsFov: 56, adsDist: 0.4, recoil: { v: 0.0155, h: 0.0075, kick: 0.06 }, move: 0.97, sound: 'ak', shell: 'steel' }),
  m16: W({ cat: AR, name: 'M16A4', model: 'w_m16', auto: false, burst: 3, burstDelay: 0.3, rpm: 900, dmg: [40, 30], range: [55, 160], mag: 30, reserve: 240, reload: 2.1, reloadEmpty: 2.5, adsDist: 0.36, recoil: { v: 0.009, h: 0.003, kick: 0.045 }, move: 0.98 }),
  fal: W({ cat: AR, name: 'FAL', model: 'w_fal', rpm: 560, dmg: [49, 38], range: [50, 160], head: 1.5, mag: 20, reserve: 160, reload: 2.4, reloadEmpty: 2.9, adsTime: 0.21, adsDist: 0.36, recoil: { v: 0.017, h: 0.006, kick: 0.065 }, move: 0.95, sound: 'ak', shell: 'steel' }),
  scar: W({ cat: AR, name: 'SCAR-H', model: 'w_scar', rpm: 600, dmg: [45, 34], range: [45, 150], mag: 20, reserve: 180, reload: 2.2, reloadEmpty: 2.6, adsTime: 0.2, adsDist: 0.17, recoil: { v: 0.014, h: 0.006, kick: 0.06 }, move: 0.96, sound: 'ak' }),
  g36: W({ cat: AR, name: 'G36C', model: 'w_g36', rpm: 750, dmg: [33, 25], range: [40, 130], mag: 30, reserve: 240, reload: 2.0, reloadEmpty: 2.4, adsTime: 0.16, adsDist: 0.17, recoil: { v: 0.009, h: 0.004, kick: 0.04 }, move: 1 }),
  aug: W({ cat: AR, name: 'AUG', model: 'w_aug', rpm: 680, dmg: [36, 28], range: [50, 150], mag: 30, reserve: 240, reload: 2.4, reloadEmpty: 2.8, adsTime: 0.2, adsDist: 0.17, recoil: { v: 0.009, h: 0.0035, kick: 0.04 }, move: 0.98 }),
  famas: W({ cat: AR, name: 'FAMAS', model: 'w_famas', auto: false, burst: 3, burstDelay: 0.24, rpm: 1100, dmg: [33, 26], range: [45, 140], mag: 25, reserve: 225, reload: 2.2, reloadEmpty: 2.6, adsDist: 0.36, recoil: { v: 0.008, h: 0.003, kick: 0.04 }, move: 1 }),
  // ---- SMGs
  mp5: W({ cat: SMG, name: 'MP5', model: 'w_mp5', rpm: 800, dmg: [30, 18], range: [15, 45], head: 1.4, mag: 30, reserve: 300, reload: 1.9, reloadEmpty: 2.3, hip: 0.024, ads: 0.0025, adsTime: 0.13, adsFov: 58, adsDist: 0.34, recoil: { v: 0.006, h: 0.004, kick: 0.03 }, move: 1.06, sound: 'smg' }),
  mp7: W({ cat: SMG, name: 'MP7', model: 'w_mp7', rpm: 950, dmg: [26, 16], range: [15, 40], head: 1.4, mag: 40, reserve: 320, reload: 1.8, reloadEmpty: 2.2, hip: 0.022, ads: 0.0025, adsTime: 0.12, adsFov: 58, adsDist: 0.17, recoil: { v: 0.005, h: 0.004, kick: 0.025 }, move: 1.08, sound: 'supp', tracer: 0.2 }),
  uzi: W({ cat: SMG, name: 'UZI', model: 'w_uzi', rpm: 900, dmg: [28, 15], range: [12, 35], head: 1.4, mag: 32, reserve: 320, reload: 1.8, reloadEmpty: 2.2, hip: 0.026, ads: 0.003, adsTime: 0.12, adsFov: 60, adsDist: 0.32, recoil: { v: 0.007, h: 0.006, kick: 0.03 }, move: 1.08, sound: 'smg' }),
  p90: W({ cat: SMG, name: 'P90', model: 'w_p90', rpm: 900, dmg: [26, 17], range: [18, 45], head: 1.4, mag: 50, reserve: 300, reload: 2.6, reloadEmpty: 3.0, hip: 0.024, ads: 0.0024, adsTime: 0.14, adsFov: 58, adsDist: 0.17, recoil: { v: 0.005, h: 0.0035, kick: 0.025 }, move: 1.06, sound: 'smg' }),
  vector: W({ cat: SMG, name: 'VECTOR', model: 'w_vector', rpm: 1150, dmg: [27, 15], range: [12, 35], head: 1.4, mag: 25, reserve: 300, reload: 1.8, reloadEmpty: 2.1, hip: 0.024, ads: 0.0028, adsTime: 0.12, adsFov: 58, adsDist: 0.17, recoil: { v: 0.0045, h: 0.004, kick: 0.025 }, move: 1.08, sound: 'smg' }),
  // ---- LMGs
  lmg: W({ cat: LMG, name: 'M249 SAW', model: 'w_lmg', rpm: 760, dmg: [36, 28], range: [50, 160], head: 1.5, mag: 100, reserve: 300, reload: 4.6, reloadEmpty: 5.0, hip: 0.05, ads: 0.003, adsTime: 0.3, adsFov: 54, adsDist: 0.17, recoil: { v: 0.0085, h: 0.0065, kick: 0.05 }, move: 0.86, sound: 'lmg', tracer: 0.75 }),
  pkm: W({ cat: LMG, name: 'PKM', model: 'w_pkm', rpm: 650, dmg: [45, 36], range: [55, 170], head: 1.5, mag: 100, reserve: 300, reload: 5.0, reloadEmpty: 5.4, hip: 0.055, ads: 0.0035, adsTime: 0.32, adsFov: 56, adsDist: 0.42, recoil: { v: 0.012, h: 0.008, kick: 0.06 }, move: 0.84, sound: 'ak', shell: 'steel', tracer: 0.75 }),
  // ---- marksman
  m14: W({ cat: DMR, name: 'M14 EBR', model: 'w_m14', auto: false, rpm: 420, dmg: [70, 56], range: [80, 250], head: 2, mag: 20, reserve: 140, reload: 2.4, reloadEmpty: 2.8, hip: 0.06, ads: 0.0008, adsTime: 0.28, adsFov: 30, scope: 'dmr', recoil: { v: 0.02, h: 0.006, kick: 0.07 }, move: 0.95, sound: 'dmr', pierce: 2, tracer: 0.8 }),
  svd: W({ cat: DMR, name: 'DRAGUNOV', model: 'w_svd', auto: false, rpm: 300, dmg: [88, 70], range: [90, 280], head: 2, mag: 10, reserve: 80, reload: 2.6, reloadEmpty: 3.0, hip: 0.07, ads: 0.0006, adsTime: 0.3, adsFov: 25, scope: 'dmr', recoil: { v: 0.026, h: 0.008, kick: 0.08 }, move: 0.94, sound: 'dmr', shell: 'steel', pierce: 2, tracer: 0.8 }),
  // ---- snipers
  sniper: W({ cat: SNP, name: 'AX-50', model: 'w_sniper', auto: false, bolt: 1.05, rpm: 60, dmg: [260, 220], range: [100, 400], head: 2, mag: 5, reserve: 35, reload: 3.0, reloadEmpty: 3.4, hip: 0.09, ads: 0, adsTime: 0.36, adsFov: 13, adsDist: 0.25, scope: 'sniper', recoil: { v: 0.05, h: 0.01, kick: 0.12 }, move: 0.9, sound: 'sniper', pierce: 3, tracer: 1 }),
  barrett: W({ cat: SNP, name: 'BARRETT .50', model: 'w_barrett', auto: false, rpm: 140, dmg: [400, 350], range: [120, 450], head: 2, mag: 10, reserve: 40, reload: 3.4, reloadEmpty: 3.8, hip: 0.1, ads: 0, adsTime: 0.42, adsFov: 11, scope: 'sniper', recoil: { v: 0.07, h: 0.015, kick: 0.15 }, move: 0.82, sound: 'barrett', pierce: 4, tracer: 1 }),
  // ---- shotguns
  shotgun: W({ cat: SG, name: 'R9-0', model: 'w_shotgun', auto: false, pump: 0.62, rpm: 90, pellets: 9, dmg: [24, 5], range: [7, 26], head: 1.2, mag: 7, reserve: 42, reloadShell: 0.48, hip: 0.075, ads: 0.05, adsFov: 62, recoil: { v: 0.04, h: 0.01, kick: 0.14 }, sound: 'shotgun', shell: 'red', tracer: 0.4 }),
  aa12: W({ cat: SG, name: 'AA-12', model: 'w_aa12', rpm: 300, pellets: 8, dmg: [18, 4], range: [6, 20], head: 1.2, mag: 20, reserve: 100, reload: 3.0, reloadEmpty: 3.3, hip: 0.08, ads: 0.055, adsFov: 62, adsDist: 0.17, recoil: { v: 0.022, h: 0.012, kick: 0.09 }, move: 0.95, sound: 'shotgun', shell: 'red', tracer: 0.3 }),
  db: W({ cat: SG, name: 'DOUBLE BARREL', model: 'w_db', auto: false, rpm: 400, pellets: 12, dmg: [22, 5], range: [8, 22], head: 1.2, mag: 2, reserve: 40, reload: 2.2, reloadEmpty: 2.2, hip: 0.085, ads: 0.06, adsFov: 64, adsDist: 0.32, recoil: { v: 0.06, h: 0.015, kick: 0.2 }, sound: 'shotgun', shell: null, tracer: 0.3 }),
  // ---- pistols (secondary)
  m1911: W({ cat: PST, name: 'M1911', model: 'w_m1911', auto: false, rpm: 450, dmg: [45, 28], range: [15, 45], head: 1.5, mag: 8, reserve: 64, reload: 1.6, reloadEmpty: 1.9, hip: 0.03, ads: 0.004, adsTime: 0.11, adsFov: 60, adsDist: 0.44, recoil: { v: 0.02, h: 0.005, kick: 0.08 }, move: 1.1, sound: 'pistol', pistol: true }),
  deagle: W({ cat: PST, name: 'DESERT EAGLE', model: 'w_deagle', auto: false, rpm: 260, dmg: [80, 55], range: [18, 50], head: 1.6, mag: 7, reserve: 49, reload: 1.9, reloadEmpty: 2.2, hip: 0.04, ads: 0.004, adsTime: 0.13, adsFov: 60, adsDist: 0.44, recoil: { v: 0.05, h: 0.01, kick: 0.2 }, move: 1.08, sound: 'magnum', pistol: true }),
  glock: W({ cat: PST, name: 'GLOCK 18', model: 'w_glock', rpm: 1100, dmg: [24, 14], range: [10, 30], head: 1.5, mag: 33, reserve: 198, reload: 1.6, reloadEmpty: 1.9, hip: 0.03, ads: 0.005, adsTime: 0.11, adsFov: 60, adsDist: 0.44, recoil: { v: 0.008, h: 0.007, kick: 0.05 }, move: 1.1, sound: 'pistol', pistol: true }),
  magnum: W({ cat: PST, name: '.357 MAGNUM', model: 'w_magnum', auto: false, rpm: 220, dmg: [90, 65], range: [18, 50], head: 1.6, mag: 6, reserve: 42, reload: 2.6, reloadEmpty: 2.6, hip: 0.04, ads: 0.004, adsTime: 0.13, adsFov: 60, adsDist: 0.44, recoil: { v: 0.045, h: 0.01, kick: 0.18 }, move: 1.08, sound: 'magnum', shell: null, pistol: true }),
  // ---- launchers (secondary)
  rpg: W({ cat: LCH, name: 'RPG-7', model: 'w_rpg', auto: false, rpm: 40, rocket: true, dmg: [0, 0], range: [0, 0], mag: 1, reserve: 5, reload: 2.8, reloadEmpty: 2.8, hip: 0.02, ads: 0.004, adsTime: 0.35, adsFov: 55, adsDist: 0.42, recoil: { v: 0.035, h: 0.01, kick: 0.16 }, move: 0.85, sound: 'rpg', shell: null, hipPos: [0.2, -0.12, -0.34] }),
  m32: W({ cat: LCH, name: 'M32 MGL', model: 'w_m32', auto: false, rpm: 200, gl: true, dmg: [0, 0], range: [0, 0], mag: 6, reserve: 18, reloadShell: 0.55, hip: 0.02, ads: 0.004, adsTime: 0.25, adsFov: 58, adsDist: 0.17, recoil: { v: 0.03, h: 0.008, kick: 0.12 }, move: 0.92, sound: 'gl', shell: null }),
  javelin: W({ cat: LCH, name: 'JAVELIN', model: 'w_javelin', auto: false, rpm: 20, javelin: true, dmg: [0, 0], range: [0, 0], mag: 1, reserve: 3, reload: 3.2, reloadEmpty: 3.2, hip: 0.02, ads: 0.002, adsTime: 0.5, adsFov: 30, adsDist: 0.3, scope: 'clu', recoil: { v: 0.02, h: 0.005, kick: 0.1 }, move: 0.8, sound: 'javelin', shell: null, hipPos: [0.22, -0.16, -0.38] }),
  // ---- melee
  knife: W({ cat: MEL, name: 'COMBAT KNIFE', model: 'w_knife', melee: { range: 2.3, dmg: 150, time: 0.42, hitAt: 0.14, lunge: 4.5, kind: 'stab', fling: 1, rest: [0.35, 0.2, 0.1] }, move: 1.12, mag: 0, reserve: 0 }),
  machete: W({ cat: MEL, name: 'MACHETE', model: 'w_machete', melee: { range: 2.6, dmg: 150, time: 0.6, hitAt: 0.22, lunge: 4, kind: 'slash', fling: 2, rest: [0.55, 0.25, -0.15] }, move: 1.08, mag: 0, reserve: 0 }),
  axe: W({ cat: MEL, name: 'FIRE AXE', model: 'w_axe', melee: { range: 2.7, dmg: 220, time: 0.8, hitAt: 0.32, lunge: 3.5, kind: 'chop', fling: 4, rest: [0.95, 0.3, -0.4] }, move: 1.0, mag: 0, reserve: 0 }),
  bat: W({ cat: MEL, name: 'BASEBALL BAT', model: 'w_bat', melee: { range: 2.8, dmg: 130, time: 0.7, hitAt: 0.28, lunge: 3.5, kind: 'swing', fling: 9, rest: [1.0, 0.35, -0.45] }, move: 1.04, mag: 0, reserve: 0 }),
};
export const WEAPON_ORDER = Object.keys(WEAPONS);
export const PRICES = {m4: 2000, ak: 2200, m16: 1800, fal: 2600, scar: 2800, g36: 2000, aug: 2400, famas: 1800, mp5: 1400, mp7: 1600, uzi: 1200, p90: 1800, vector: 2000, lmg: 3500, pkm: 3800, m14: 2800, svd: 3000, sniper: 3500, barrett: 5000, shotgun: 1500, aa12: 3200, db: 1000, m1911: 300, deagle: 1200, glock: 1000, magnum: 1100, rpg: 3000, m32: 4000, javelin: 6000, knife: 0, machete: 400, axe: 800, bat: 500};
for (const k in WEAPONS) { WEAPONS[k].id = k; WEAPONS[k].slot = SLOT_OF[WEAPONS[k].cat]; WEAPONS[k].price = PRICES[k] ?? 1000; }
export const fireMode = d => d.melee ? 'MELEE' : d.burst ? 'BURST' : d.pump ? 'PUMP' : d.bolt ? 'BOLT' : d.auto ? 'AUTO' : 'SEMI';

const HIP = new THREE.Vector3(0.15, -0.2, -0.44), HIP_PISTOL = new THREE.Vector3(0.11, -0.13, -0.33), HIP_MELEE = new THREE.Vector3(0.17, -0.15, -0.3);
const dotTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,70,50,1)'); gr.addColorStop(0.3, 'rgba(240,20,10,1)'); gr.addColorStop(0.42, 'rgba(240,20,10,.3)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

class Viewmodel {
  constructor(id, gltf, vmScene) {
    this.id = id; const d = this.def = WEAPONS[id];
    this.root = new THREE.Group();
    const m = gltf.scene.clone(true);
    m.rotation.y = Math.PI;
    m.traverse(o => {
      if (!o.isMesh) return;
      if (o.name === 'Glass') { o.material = new THREE.MeshBasicMaterial({ color: '#8fd0d8', transparent: true, opacity: 0.1, depthWrite: false }); o.renderOrder = 5; return; }
      o.material = o.material.clone(); o.material.metalness = 0; o.material.roughness = 0.65;
    });
    this.root.add(m); this.model = m;
    const g = n => m.getObjectByName(n);
    this.muzzle = g('Muzzle'); this.sight = g('Sight'); this.eject = g('Eject');
    this.part = g('Mag') || g('Pump') || g('Bolt') || g('Warhead') || g('Slide') || g('Cyl') || g('Lever');
    this.partName = this.part ? this.part.name : null;
    this.armL = g('ArmL');
    this.partRest = this.part ? this.part.position.clone() : null;
    this.partRot = this.part ? this.part.rotation.clone() : null;
    this.armLRest = this.armL ? this.armL.position.clone() : null;
    const s = this.sight.position;
    this.adsPos = new THREE.Vector3(s.x, -s.y, -d.adsDist + s.z);
    this.hipPos = d.hipPos ? new THREE.Vector3(...d.hipPos) : d.melee ? HIP_MELEE.clone() : d.pistol ? HIP_PISTOL.clone() : HIP.clone();
    if (!d.melee) {
      this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      this.flash.scale.setScalar(d.pellets ? 0.34 : d.cat === LMG ? 0.26 : d.rocket || d.javelin ? 0.45 : d.pistol ? 0.16 : d.sound === 'supp' ? 0.08 : 0.22);
      this.flash.visible = false; this.muzzle.add(this.flash);
    }
    if (m.getObjectByName('Glass')) {
      this.dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, depthTest: false, transparent: true, toneMapped: false }));
      this.dot.scale.setScalar(0.005); this.dot.renderOrder = 10; this.sight.add(this.dot); this.dot.position.set(0, 0, 0.03);
    }
    this.root.visible = false;
    vmScene.add(this.root);
  }
}

const lerp = (a, b, k) => a + (b - a) * k;
// piecewise pose curve: keys [[t, value], ...]
function curve(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
    const [t0, a] = keys[i - 1], [t1, b] = keys[i]; let k = (t - t0) / (t1 - t0); k = k * k * (3 - 2 * k);
    return Array.isArray(a) ? a.map((v, j) => lerp(v, b[j], k)) : lerp(a, b, k);
  }
  return keys[keys.length - 1][1];
}
// melee poses: [x, y, z, rx, ry, rz] offsets
const REST = [0, 0, 0, 0, 0, 0];
const SWINGS = {
  stab: (h) => [[0, REST], [h * 0.6, [0.02, 0.02, 0.07, 0.15, 0, 0]], [h * 1.15, [-0.08, 0.05, -0.26, -0.2, 0.15, 0]], [h * 2.2, [-0.04, 0.03, -0.12, -0.1, 0.1, 0]], [1, REST]],
  slash: (h) => [[0, REST], [h * 0.7, [0.14, 0.12, 0.02, 0.2, -0.7, -1.0]], [h * 1.35, [-0.3, -0.08, -0.12, -0.2, 0.9, 0.7]], [h * 2.4, [-0.2, -0.1, -0.04, -0.1, 0.5, 0.4]], [1, REST]],
  swing: (h) => [[0, REST], [h * 0.7, [0.2, 0.08, 0.06, 0.1, -0.9, -0.6]], [h * 1.35, [-0.35, -0.04, -0.15, -0.1, 1.1, 0.5]], [h * 2.4, [-0.25, -0.08, -0.05, 0, 0.6, 0.3]], [1, REST]],
  chop: (h) => [[0, REST], [h * 0.75, [0.02, 0.2, 0.06, 1.2, 0, -0.1]], [h * 1.3, [-0.04, -0.18, -0.15, -0.7, 0.1, 0.1]], [h * 2.3, [0, -0.12, -0.06, -0.4, 0.05, 0]], [1, REST]],
  bash: (h) => [[0, REST], [h * 0.8, [0.04, 0.0, 0.05, 0.1, -0.2, 0.2]], [h * 1.3, [-0.14, 0.04, -0.16, 0.0, 0.6, 0.5]], [1, REST]],
};

export class WeaponManager {
  constructor(player, assets, loadout = ['m4', 'm1911', 'knife']) {
    this.p = player; this.assets = assets;
    this.vms = {}; this.ammo = {};
    this.slots = loadout.slice(); this.cur = 0; this.lastGun = 0;
    this.loader = null; // set by main: async id -> loads the weapon model into assets
    for (const id of this.slots) this.ensureVm(id);
    this.grenades = 2;
    this.state = 'idle'; this.t = 0; this.cd = 0; this.burst = 0; this.burstLeft = 0; this.spread = 0;
    this.swapT = 0; this.reloadT = 0; this.reloadDur = 0; this.cycleT = 0; this.throwT = 0; this.swingT = 0; this.slideKick = 0;
    this.kick = 0; this.ads = 0; this.sprintBlend = 0; this.swayX = 0; this.swayY = 0;
    this.shells = [];
    const sg = new THREE.CylinderGeometry(0.004, 0.004, 0.018, 6); sg.rotateZ(Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#c9a443', roughness: 0.4, metalness: 0.3 }));
      mesh.visible = false; player.vmScene.add(mesh); this.shells.push({ mesh, v: new THREE.Vector3(), life: 0 });
    }
    this.si = 0;
    this.show(this.weaponId);
  }
  ensureVm(id) {
    if (!this.vms[id] && this.assets[WEAPONS[id].model]) this.vms[id] = new Viewmodel(id, this.assets[WEAPONS[id].model], this.p.vmScene);
    if (!this.ammo[id]) this.ammo[id] = { mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve };
    return this.vms[id];
  }
  get weaponId() { return this.slots[this.cur]; }
  get def() { return WEAPONS[this.weaponId]; }
  get vm() { return this.vms[this.weaponId]; }
  get a() { return this.ammo[this.weaponId]; }
  show(id) { for (const k in this.vms) this.vms[k].root.visible = k === id; }

  swap(to) {
    if (to === undefined) to = this.cur === 2 ? this.lastGun : this.cur === 0 ? 1 : 0; // primary <-> secondary; from melee back to last gun
    if (to === this.cur || this.state === 'swapOut' || this.state === 'swapIn') return;
    if (this.state === 'swing') return;
    this.state = 'swapOut'; this.swapT = 0; this.swapTo = to; SFX.sfxSwap();
  }
  toggleMelee() { this.swap(this.cur === 2 ? this.lastGun : 2); }
  // armory: weapon goes into the slot for its category; switch to it
  async give(id) {
    const d = WEAPONS[id];
    if (!this.assets[d.model] && this.loader) await this.loader(id);
    this.ensureVm(id);
    this.ammo[id] = { mag: d.mag, reserve: d.reserve };
    const slot = d.slot;
    this.slots[slot] = id;
    if (slot === this.cur) { this.state = 'swapIn'; this.swapT = 0; this.show(id); SFX.sfxSwap(); }
    else { this.state = 'idle'; this.swap(slot); }
  }
  refill(nades = true) {
    for (const id of this.slots) this.ammo[id].reserve = WEAPONS[id].reserve;
    if (nades) this.grenades = Math.max(this.grenades, 2);
  }
  startReload() {
    const d = this.def, a = this.a;
    if (d.melee || this.state !== 'idle' || a.mag >= d.mag || a.reserve <= 0) return;
    if (d.reloadShell) { this.state = 'reloadShell'; this.reloadT = 0; this.reloadDur = d.reloadShell; }
    else { this.state = 'reload'; this.reloadT = 0; this.reloadDur = a.mag === 0 ? d.reloadEmpty : d.reload; }
    SFX.sfxReload(d.rocket || d.javelin ? 'rpg' : d.scope === 'sniper' ? 'sniper' : d.cat === LMG ? 'lmg' : 'rifle');
  }
  throwGrenade(throwFn) {
    if (this.grenades <= 0 || ['throw', 'swapOut', 'swapIn', 'swing'].includes(this.state)) return;
    this.grenades--; this.state = 'throw'; this.throwT = 0; this.throwFn = throwFn; SFX.sfxPin();
  }
  // quick melee with whatever is in hand (gun-butt bash, or a swing if holding a melee weapon)
  quickMelee(ctx) {
    if (['swapOut', 'swapIn', 'throw', 'swing'].includes(this.state)) return;
    const d = this.def;
    const m = d.melee || { range: 2.1, dmg: 60, time: 0.5, hitAt: 0.16, lunge: 2.5, kind: 'bash', fling: 2 };
    this.state = 'swing'; this.swingT = 0; this.swing = m; this.swingHit = false;
    ctx.melee('start', m); SFX.sfxSwing(m.kind);
  }

  update(dt, input, ctx) {
    const d = this.def, a = this.a, vm = this.vm, p = this.p;
    this.cd -= dt; this.t += dt;
    this.spread = Math.max(0, this.spread - dt * 2.8);
    const canAds = !d.melee && (this.state === 'idle' || this.state === 'cycle') && !ctx.sprinting && !ctx.sliding;
    const adsT = input.ads && canAds ? 1 : 0;
    this.ads += Math.sign(adsT - this.ads) * Math.min(Math.abs(adsT - this.ads), dt / d.adsTime);
    let fired = false;

    // ---- state machine
    const swapSpeed = d.pistol ? 0.7 : d.melee ? 0.6 : 1;
    if (this.state === 'swapOut') {
      this.swapT += dt / (0.22 * swapSpeed);
      if (this.swapT >= 1) {
        if (this.cur !== 2) this.lastGun = this.cur;
        this.cur = this.swapTo; this.ensureVm(this.weaponId); this.show(this.weaponId); this.state = 'swapIn'; this.swapT = 0;
      }
    } else if (this.state === 'swapIn') {
      this.swapT += dt / (0.3 * swapSpeed);
      if (this.swapT >= 1) { this.state = 'idle'; this.swapT = 0; }
    } else if (this.state === 'reload') {
      this.reloadT += dt;
      if (this.reloadT >= this.reloadDur) { const take = Math.min(d.mag - a.mag, a.reserve); a.mag += take; a.reserve -= take; this.state = 'idle'; }
    } else if (this.state === 'reloadShell') {
      this.reloadT += dt;
      if (this.reloadT >= this.reloadDur) {
        a.mag++; a.reserve--; this.reloadT = 0; SFX.sfxShell();
        if (a.mag >= d.mag || a.reserve <= 0) { if (d.pump) { this.state = 'cycle'; this.cycleT = 0; this.cycleDur = d.pump; } else this.state = 'idle'; }
      }
      if (input.fire && a.mag > 0) this.state = 'idle';
    } else if (this.state === 'cycle') {
      this.cycleT += dt; if (this.cycleT >= this.cycleDur) this.state = 'idle';
    } else if (this.state === 'throw') {
      this.throwT += dt;
      if (this.throwT >= 0.32 && this.throwFn) { this.throwFn(); this.throwFn = null; }
      if (this.throwT >= 0.7) this.state = 'idle';
    } else if (this.state === 'swing') {
      this.swingT += dt / this.swing.time;
      if (!this.swingHit && this.swingT >= this.swing.hitAt / this.swing.time * 1.0) { this.swingHit = true; ctx.melee('hit', this.swing); }
      if (this.swingT >= 1) this.state = 'idle';
    }

    if (input.reload) { this.startReload(); input.reload = false; }
    if (input.bash) { input.bash = false; this.quickMelee(ctx); }

    // ---- melee weapon: fire = swing
    if (d.melee) {
      if (input.fire && this.state === 'idle' && !ctx.vaulting) this.quickMelee(ctx);
    } else {
      // ---- guns
      let wantFire = d.auto ? input.fire : (input.fire && !this.triggerHeld);
      if (this.burstLeft > 0) wantFire = true;
      if (wantFire && this.state === 'idle' && this.cd <= 0 && !ctx.sprinting && !ctx.vaulting) {
        if (a.mag > 0) {
          if (d.burst && this.burstLeft === 0) this.burstLeft = d.burst;
          a.mag--; this.cd = 60 / d.rpm; fired = true; this.burst++;
          if (d.burst) { this.burstLeft--; if (this.burstLeft === 0) this.cd = d.burstDelay; }
          this.applyRecoil(d);
          vm.flash.visible = true; vm.flash.material.rotation = Math.random() * 6.28; this.flashT = d.rocket || d.javelin ? 0.09 : 0.045;
          if ((d.rocket || d.javelin) && vm.part) vm.part.visible = false;
          this.slideKick = 1;
          SFX.sfxShot(d.sound);
          ctx.shoot(d, this.currentSpread(ctx), this.weaponId);
          if (d.shell) this.ejectShell(d.shell);
          if (d.pump || d.bolt) { this.state = 'cycle'; this.cycleT = 0; this.cycleDur = d.pump || d.bolt; setTimeout(() => SFX.sfxCycle(d.bolt ? 'sniper' : 'shotgun'), 140); }
          if (a.mag === 0 && a.reserve > 0) { this.burstLeft = 0; setTimeout(() => { if (this.state === 'idle' || this.state === 'cycle') { this.state = 'idle'; this.startReload(); } }, d.rocket ? 350 : 220); }
        } else if (!this.triggerHeld) { this.burstLeft = 0; SFX.sfxEmpty(); this.startReload(); }
      }
    }
    this.triggerHeld = input.fire;
    if (!input.fire && this.burstLeft === 0) this.burst = 0;
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0 && vm.flash) vm.flash.visible = false; }
    if ((d.rocket || d.javelin) && vm.part && !vm.part.visible && a.mag > 0 && this.state === 'idle') vm.part.visible = true;

    this.animate(dt, ctx);
    this.updateShells(dt);
    return fired;
  }

  currentSpread(ctx) {
    const d = this.def;
    const move = Math.min(1, ctx.speed / 7);
    const hip = d.hip * (ctx.crouch ? 0.7 : 1) * (1 + move * 0.8) + this.spread * d.hip * 0.8;
    const ads = d.ads + this.spread * d.ads * 1.5 + move * d.ads;
    const sp = ads + (hip - ads) * (1 - this.ads);
    this.spread = Math.min(1, this.spread + 0.14);
    return sp;
  }
  applyRecoil(d) {
    const p = this.p, i = this.burst, r = d.recoil;
    const adsMul = 1 - this.ads * 0.3, crouchMul = p.crouching ? 0.8 : 1;
    const v = r.v * (1 + Math.min(i, 8) * 0.045) * adsMul * crouchMul;
    const drift = i < 4 ? 0.15 : Math.sin((i - 4) * 0.42) * 1.0;
    const h = r.h * (drift + (Math.random() - 0.5) * 0.6) * adsMul * crouchMul;
    p.pitch += v; p.recoilP += v; p.yaw -= h;
    this.kick = Math.min(1.6, this.kick + 1);
    p.shake = Math.max(p.shake, d.rocket || d.javelin ? 0.5 : d.scope === 'sniper' ? 0.3 : 0.08);
  }
  ejectShell(kind) {
    if (!this.vm.eject) return;
    const s = this.shells[this.si++ % this.shells.length];
    this.vm.eject.getWorldPosition(s.mesh.position);
    s.mesh.material.color.set(kind === 'red' ? '#b02a1e' : kind === 'steel' ? '#9a8a5a' : '#c9a443');
    s.mesh.scale.setScalar(kind === 'red' ? 2.2 : 1);
    s.v.set(1.2 + Math.random() * 0.6, 1.0 + Math.random() * 0.6, 0.3 + Math.random() * 0.3);
    s.mesh.visible = true; s.life = 0.55; s.spin = (Math.random() - 0.5) * 30;
  }
  updateShells(dt) {
    for (const s of this.shells) if (s.life > 0) {
      s.life -= dt; if (s.life <= 0) { s.mesh.visible = false; continue; }
      s.v.y -= 9 * dt; s.mesh.position.addScaledVector(s.v, dt);
      s.mesh.rotation.x += s.spin * dt; s.mesh.rotation.z += s.spin * 0.7 * dt;
    }
  }

  animate(dt, ctx) {
    const vm = this.vm, d = this.def;
    if (!vm) return;
    this.swayX *= 1 - Math.min(1, dt * 8); this.swayY *= 1 - Math.min(1, dt * 8);
    this.swayX += ctx.lookX * 0.00025; this.swayY += ctx.lookY * 0.00025;
    this.sprintBlend += ((ctx.sprinting ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 9);
    this.kick += (0 - this.kick) * Math.min(1, dt * (d.rocket || d.javelin ? 6 : 16));
    this.slideKick += (0 - this.slideKick) * Math.min(1, dt * 25);
    const ads = this.ads;
    const pos = new THREE.Vector3().lerpVectors(vm.hipPos, vm.adsPos, ads);
    const sw = 1 - ads * 0.85;
    pos.x += ctx.bobX * 0.6 * sw - this.swayX * sw;
    pos.y += -ctx.bobY * 0.5 * sw + this.swayY * sw + ctx.landDip * 0.04;
    pos.z += this.kick * (d.recoil ? d.recoil.kick : 0);
    let rx = this.kick * (d.rocket ? 0.12 : d.pistol ? 0.25 : 0.05) * (1 - ads * 0.6), ry = this.swayX * 2, rz = 0;
    if (d.melee) { rx += d.melee.rest[0]; ry += d.melee.rest[1]; rz += d.melee.rest[2]; } // ready pose
    pos.y += Math.sin(this.t * 1.6) * 0.003 * sw; pos.x += Math.cos(this.t * 0.8) * 0.002 * sw;
    const sb = this.sprintBlend;
    if (d.melee) { pos.y -= 0.03 * sb; rx += 0.2 * sb; rz -= 0.2 * sb; }
    else { pos.x -= 0.07 * sb; pos.y -= 0.06 * sb; rx -= 0.3 * sb; ry += 0.65 * sb; rz += 0.3 * sb; }
    if (ctx.sliding) { rz -= 0.25; pos.x -= 0.02; }
    if (this.state === 'swapOut' || this.state === 'swapIn') {
      const k = this.state === 'swapOut' ? this.swapT : 1 - this.swapT;
      const e = k * k * (3 - 2 * k); pos.y -= 0.35 * e; rx -= 0.7 * e;
    }
    if (this.state === 'throw') { const k = Math.sin(Math.min(1, this.throwT / 0.7) * Math.PI); pos.y -= 0.3 * k; rx -= 0.6 * k; rz += 0.2 * k; }
    if (this.state === 'swing') {
      const h = this.swing.hitAt / this.swing.time;
      const o = curve(SWINGS[this.swing.kind](h), Math.min(1, this.swingT));
      pos.x += o[0]; pos.y += o[1]; pos.z += o[2]; rx += o[3]; ry += o[4]; rz += o[5];
    }
    // moving parts
    if (vm.part) { vm.part.position.copy(vm.partRest); vm.part.rotation.copy(vm.partRot); if (!d.rocket && !d.javelin) vm.part.visible = true; }
    if (vm.armL) vm.armL.position.copy(vm.armLRest);
    if (vm.partName === 'Slide') vm.part.position.z -= 0.035 * this.slideKick;
    if (vm.partName === 'Cyl') vm.part.rotation.z = (this.t * 0) + this.slideKick * 0.9;
    if (this.state === 'reload') {
      const k = this.reloadT / this.reloadDur;
      const tilt = Math.sin(Math.min(1, k) * Math.PI);
      pos.y -= 0.06 * tilt; rz += 0.45 * tilt; rx += 0.12 * tilt; ry -= 0.15 * tilt;
      if (vm.partName === 'Mag') {
        if (k > 0.15 && k < 0.75) {
          const out = Math.min(1, (k - 0.15) / 0.2), inn = Math.max(0, (k - 0.55) / 0.2);
          vm.part.position.y -= 0.28 * out * (1 - inn);
          vm.part.visible = !(k > 0.35 && k < 0.55);
          if (vm.armL) vm.armL.position.y -= 0.12 * Math.sin(Math.min(1, (k - 0.15) / 0.6) * Math.PI);
        }
      } else if (vm.partName === 'Warhead') {
        const inn = Math.min(1, Math.max(0, (k - 0.35) / 0.4));
        vm.part.visible = k > 0.35; vm.part.position.z += (1 - inn) * 0.35;
      } else if (vm.partName === 'Bolt') {
        vm.part.position.z -= 0.06 * Math.sin(Math.min(1, k * 1.2) * Math.PI);
      } else if (vm.partName === 'Slide') {
        if (k > 0.75) vm.part.position.z -= 0.04 * Math.sin((k - 0.75) / 0.25 * Math.PI);
        if (vm.armL) vm.armL.position.y -= 0.1 * Math.sin(Math.min(1, k / 0.7) * Math.PI);
      } else if (vm.partName === 'Cyl' || vm.partName === 'Lever') {
        vm.part.position.x -= 0.04 * Math.sin(Math.min(1, k) * Math.PI); rz += 0.25 * tilt;
      }
    }
    if (this.state === 'reloadShell') {
      const k = this.reloadT / this.reloadDur;
      rz += 0.35; pos.y -= 0.04; rx += 0.08 * Math.sin(k * Math.PI);
      if (vm.armL) { vm.armL.position.y -= 0.08 * Math.sin(k * Math.PI); vm.armL.position.z -= 0.04 * Math.sin(k * Math.PI); }
    }
    if (this.state === 'cycle') {
      const k = Math.min(1, this.cycleT / this.cycleDur);
      if (vm.partName === 'Pump') {
        const b = k < 0.25 ? 0 : Math.sin(Math.min(1, (k - 0.25) / 0.6) * Math.PI);
        vm.part.position.z -= 0.1 * b; if (vm.armL) vm.armL.position.z -= 0.1 * b; rx += 0.05 * b;
      } else if (vm.partName === 'Bolt') {
        const b = k < 0.2 ? 0 : Math.sin(Math.min(1, (k - 0.2) / 0.7) * Math.PI);
        vm.part.position.z -= 0.07 * b; vm.part.rotation.z = -0.9 * b;
        if (!d.scope || this.ads < 0.5) { rz += 0.15 * b; pos.y -= 0.02 * b; }
      }
    }
    vm.root.position.lerp(pos, Math.min(1, dt * (this.state === 'swing' ? 40 : 22)));
    const rs = Math.min(1, dt * (this.state === 'swing' ? 30 : 14));
    vm.root.rotation.x += (rx - vm.root.rotation.x) * rs;
    vm.root.rotation.y += (ry - vm.root.rotation.y) * rs;
    vm.root.rotation.z += (rz - vm.root.rotation.z) * rs;
    if (vm.dot) vm.dot.visible = ads > 0.8;
    this.scoped = !!d.scope && ads > 0.92;
    for (const k in this.vms) if (this.vms[k] !== vm) this.vms[k].root.visible = false;
    vm.root.visible = !this.scoped && this.state !== 'loading';
  }
}
