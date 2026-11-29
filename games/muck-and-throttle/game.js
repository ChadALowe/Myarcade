import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWorld, TRACKS, N } from './world.js';
import { initAudio, setSound, suspend as audioSuspend, resume as audioResume, updateAudio, sfx } from './audio.js';
import { makeParticles, makeRuts, addDirt, makeWindscreen } from './effects.js';
import { makeEnvironment } from './env.js';
import { makeLife } from './life.js';
import { EVENTS, makeEvent } from './events.js';
import { CUPS, PLACE_PRIZE, makeCareer, renderCups, renderShop, renderLicence, money } from './career.js';
import { LICENCES } from './licence.js';
import { PEOPLE, character, makeBanter, makeGhostRecorder, ghostPose, makeReplay, makeTvDirector } from './drama.js';
import { SPECS, newCar, putCar, gridCar, drive, think, collideCars, updateBales, SURF } from './vehicle.js';

const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const store = {
  get(k, d) { try { const v = localStorage.getItem('mt_' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mt_' + k, JSON.stringify(v)); } catch { /* private mode */ } }
};
const rr = (a, b) => a + Math.random() * (b - a);

/* ---------- renderer, sky and light ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 900);
const env = makeEnvironment(renderer, scene);

/* ---------- effects ---------- */
const parts = makeParticles(scene), ruts = makeRuts(scene), glassFx = makeWindscreen(document.getElementById('splat'));

/* ---------- settings and input ---------- */
const DEFAULTS = { weather: 'dry', time: 'day', manual: false, auto: true, high: true, sound: true, tab: 'quick', event: 'balerun', mode: 'race', track: 'farmyard', tractor: 'meadowlark', level: 'medium', cam: 0, paints: {} };
const settings = {};
for (const k in DEFAULTS) settings[k] = store.get(k, DEFAULTS[k]);
if (!SPECS[settings.tractor]) settings.tractor = DEFAULTS.tractor;
if (!TRACKS[settings.track] || TRACKS[settings.track].hidden) settings.track = DEFAULTS.track;
if (!['race', 'trial'].includes(settings.mode)) settings.mode = 'race';
if (!EVENTS[settings.event]) settings.event = DEFAULTS.event;
const save = (k, v) => { settings[k] = v; store.set(k, v); };
const career = makeCareer(store);
// what is being driven right now: a quick race, an event, or one round of a cup
let run = null, shopOpen = false, shopSel = null;
const keys = {}, pointers = new Map();
const input = { left: false, right: false, brake: false, boost: false, gas: false, shift: false };
let shiftQueued = false;
const ctls = [...document.querySelectorAll('.ctl')];
function refreshInput() {
  const held = new Set(pointers.values());
  const km = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], brake: ['ArrowDown', 'KeyS'], boost: ['Space', 'ShiftLeft'], gas: ['ArrowUp', 'KeyW'], shift: ['KeyE', 'Enter'] };
  const wasShift = input.shift;
  for (const k in input) input[k] = held.has(k) || km[k].some(c => keys[c]);
  if (input.shift && !wasShift) shiftQueued = true;
  for (const b of ctls) b.classList.toggle('on', input[b.dataset.k]);
}
const ctlAt = (x, y) => document.elementFromPoint(x, y)?.closest('.ctl')?.dataset.k || null;
addEventListener('pointerdown', e => { const k = ctlAt(e.clientX, e.clientY); if (k) { e.preventDefault(); pointers.set(e.pointerId, k); refreshInput(); } }, { passive: false });
addEventListener('pointermove', e => { // lets a thumb slide between buttons
  if (!pointers.has(e.pointerId)) return;
  const k = ctlAt(e.clientX, e.clientY); pointers.set(e.pointerId, k); refreshInput();
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (pointers.delete(e.pointerId)) refreshInput(); });
addEventListener('touchmove', e => { if (!e.target.closest('.screen .card')) e.preventDefault(); }, { passive: false });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  keys[e.code] = true; refreshInput();
  if (e.code === 'KeyR' && mode === 'race') resetToTrack();
  if (e.code === 'KeyC') nextCam();
  if (e.code === 'KeyH') horn();
  if (e.code === 'KeyV') wipe();
  if (e.code === 'Escape') mode === 'pause' ? resume() : pauseGame();
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; refreshInput(); });
const releaseAll = () => { pointers.clear(); for (const k in keys) keys[k] = false; refreshInput(); };
addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseAll(); pauseGame(); audioSuspend(); } });

/* ---------- models ---------- */
let life = null, models = null, W = null, player = null, rivals = [], cars = [];
const LAPS = 3;
async function loadModels() {
  const res = await fetch('./models.json');
  if (!res.ok) throw new Error('models: ' + res.status);
  const packed = await res.json(), loader = new GLTFLoader(), out = {};
  await Promise.all(Object.entries(packed).map(async ([name, b64]) => {
    const zipped = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const bytes = new Uint8Array(await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    out[name] = (await loader.parseAsync(bytes.buffer, '')).scene;
  }));
  return out;
}
function rigFrom(root) {
  const group = new THREE.Group(), chassis = new THREE.Group(), wheels = {}, parts = {};
  group.add(chassis);
  for (const child of [...root.children]) {
    if (child.name.startsWith('wheel_')) { const k = child.name.slice(6); wheels[k] = child; child.rotation.order = 'YXZ'; group.add(child); }
    else { chassis.add(child); parts[child.name.split('_')[0]] = child; }
  }
  const radius = { F: wheels.FL.position.y, R: wheels.RL.position.y };
  return { group, chassis, wheels, parts, radius, rearZ: wheels.RL.position.z, rearX: Math.abs(wheels.RL.position.x) };
}
const STEER_AXIS = new THREE.Vector3(0, 0.866, -0.5);
function playerRig(key, paint) {
  const rig = rigFrom(models[key].clone(true));
  rig.glass = []; rig.mats = []; rig.mud = { uDirt: { value: 0 }, uBase: { value: 0 } };
  const seen = new Map();
  rig.group.traverse(o => {
    if (!o.isMesh) return;
    if (!seen.has(o.material)) { const m = o.material.clone(); if (m.name !== 'glass') addDirt(m, rig.mud); seen.set(o.material, m); rig.mats.push(m); }
    o.material = seen.get(o.material);
    o.castShadow = o.receiveShadow = true;
    if (['lamp', 'tail', 'amber', 'trim', 'steel', 'skin', 'cap', ''].includes(o.material.name)) o.castShadow = false; // too small to need a shadow
    const m = o.material;
    if (m.name === 'paint') { m.color.set(paint); }
    if (m.name === 'glass') { m.depthWrite = false; o.castShadow = false; m.envMapIntensity = 2; rig.glass.push(o); }
  });
  const { steering, hands } = rig.parts;
  hands.position.sub(steering.position); steering.add(hands); hands.visible = false;
  rig.baseQuat = steering.quaternion.clone();
  rig.dial = makeDial(SPECS[key]); rig.chassis.add(rig.dial.mesh);
  fitExtras(rig);
  return rig;
}
const gold = new THREE.MeshStandardMaterial({ color: 0xd9a928, roughness: 0.28, metalness: 0.9 }); gold.userData.keep = true;
function fitExtras(rig) {
  rig.extraGeo = [];
  if (career.has('wheels')) for (const k in rig.wheels) rig.wheels[k].traverse(o => { if (o.isMesh && !['rubber', 'chassis'].includes(o.material.name)) o.material = gold; });
  rig.group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), top = (x, z, fallback) => { ray.set(new THREE.Vector3(x, 6, z), new THREE.Vector3(0, -1, 0)); return ray.intersectObject(rig.group, true)[0]?.point.y ?? fallback; };
  if (career.has('dog')) {
    const dog = models.props.getObjectByName('dog').clone(); const x = rig.rearX * 0.86, z = rig.rearZ;
    dog.position.set(x, top(x, z, 1.9) - 0.02, z); dog.traverse(o => { o.castShadow = true; }); rig.chassis.add(dog);
  }
  if (career.has('flag')) {
    const g = new THREE.CylinderGeometry(0.022, 0.022, 1.7, 6), c = new THREE.BufferGeometry();
    c.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.28, 0, 0, -0.28, 0, 0, 0, -0.85], 3)); c.computeVertexNormals();
    const pole = new THREE.Mesh(g, gold), cloth = new THREE.Mesh(c, new THREE.MeshStandardMaterial({ color: 0xd8301c, side: THREE.DoubleSide, roughness: 0.8 }));
    const x = -rig.rearX * 0.8, z = rig.rearZ - 0.5, y = top(x, z, 1.6);
    pole.position.set(x, y + 0.85, z); cloth.position.set(x, y + 1.42, z); rig.chassis.add(pole, cloth);
    rig.flag = cloth; rig.extraGeo.push(g, c, cloth.material);
  }
}
// rivals: bake material colours into vertices so each tractor costs only a handful of draw calls
const rivalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.22 });
const rivalGlass = new THREE.MeshStandardMaterial({ color: 0x8fb4bd, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.28, depthWrite: false });
function bake(nodes, paint, inverse, material) {
  const geos = [], glass = [];
  for (const node of nodes) node.traverse(o => {
    if (!o.isMesh) return;
    o.updateWorldMatrix(true, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', o.geometry.attributes.position.clone()); g.setAttribute('normal', o.geometry.attributes.normal.clone());
    g.setIndex(o.geometry.index.clone()); g.applyMatrix4(o.matrixWorld).applyMatrix4(inverse);
    if (o.material.name === 'glass') { glass.push(g); return; }
    const c = o.material.name === 'paint' ? new THREE.Color(paint) : o.material.color, n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); geos.push(g);
  });
  const mesh = new THREE.Mesh(mergeGeometries(geos), material); mesh.castShadow = mesh.receiveShadow = true;
  const out = [mesh];
  if (glass.length) out.push(new THREE.Mesh(mergeGeometries(glass), rivalGlass));
  return out;
}
function rivalRig(key, paint) {
  const root = models[key + '_lo'].clone(true); root.updateMatrixWorld(true);
  const group = new THREE.Group(), chassis = new THREE.Group(), wheels = {};
  group.add(chassis);
  const body = [], mud = { uDirt: { value: 0 }, uBase: { value: 0 } }, material = rivalMat.clone(); addDirt(material, mud);
  for (const child of root.children) {
    if (!child.name.startsWith('wheel_')) { body.push(child); continue; }
    const w = new THREE.Group(); w.position.copy(child.position); w.rotation.order = 'YXZ';
    w.add(...bake([child], paint, new THREE.Matrix4().makeTranslation(-child.position.x, -child.position.y, -child.position.z), material));
    wheels[child.name.slice(6)] = w; group.add(w);
  }
  chassis.add(...bake(body, paint, new THREE.Matrix4(), material));
  return { group, chassis, wheels, mud, material, radius: { F: wheels.FL.position.y, R: wheels.RL.position.y }, rearZ: wheels.RL.position.z, rearX: Math.abs(wheels.RL.position.x) };
}
function removeRig(rig) {
  if (!rig) return;
  scene.remove(rig.group);
  if (rig.mats) { rig.mats.forEach(m => m.dispose()); rig.dial.dispose(); rig.extraGeo.forEach(g => g.dispose()); }
  else { rig.group.traverse(o => o.geometry?.dispose()); rig.material.dispose(); }
}

/* ---------- cockpit instruments ---------- */
function makeDial(spec) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 160;
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(0.42, 0.175), mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...spec.dial); mesh.lookAt(new THREE.Vector3(...spec.eye)); mesh.visible = false;
  const needle = (x, y, r, f, label) => {
    g.lineWidth = 7; g.strokeStyle = '#3a382f'; g.beginPath(); g.arc(x, y, r, 2.36, 7.07); g.stroke();
    g.strokeStyle = '#f0a21c'; g.beginPath(); g.arc(x, y, r, 2.36, 2.36 + 4.71 * f); g.stroke();
    const a = 2.36 + 4.71 * f; g.strokeStyle = '#ff5b38'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * (r - 8), y + Math.sin(a) * (r - 8)); g.stroke();
    g.fillStyle = '#cfc6a8'; g.font = '700 15px system-ui,sans-serif'; g.fillText(label, x, y + r - 4);
  };
  return {
    mesh,
    draw(mph, rev, boost, place) {
      g.clearRect(0, 0, 384, 160); g.textAlign = 'center';
      g.fillStyle = '#14130f'; g.beginPath(); g.roundRect(2, 2, 380, 156, 46); g.fill(); g.strokeStyle = '#8d8878'; g.lineWidth = 4; g.stroke();
      needle(72, 78, 50, clamp(rev, 0, 1), 'REVS'); needle(312, 78, 50, clamp(boost, 0, 1), 'BOOST');
      g.fillStyle = '#f1e9d2'; g.font = '800 70px system-ui,sans-serif'; g.fillText(mph, 192, 88);
      g.font = '700 20px system-ui,sans-serif'; g.fillText('mph', 192, 114);
      if (place) { g.fillStyle = '#f0a21c'; g.fillText(place, 192, 142); }
      tex.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); tex.dispose(); }
  };
}

/* ---------- line-up ---------- */
const RIVALS = [
  ['Doris', 'oldbess', 0x2f6b4a], ['Big Ron', 'haymaker', 0xd99a0b], ['Priya', 'meadowlark', 0x1c4f8c],
  ['Gethin', 'redbaron', 0x333a40], ['Maggie', 'bramble', 0xb4551a]
];
const LEVELS = { easy: { pace: 0.87, nerve: 0.82, boosts: false }, medium: { pace: 0.945, nerve: 0.95, boosts: true }, hard: { pace: 1.0, nerve: 1.05, boosts: true } };
const paintFor = key => settings.paints[key] ?? SPECS[key].paint;
function setTrack(key) {
  if (W?.key === key) return;
  if (W) { life.dispose(); scene.remove(W.group); W.dispose(); }
  W = buildWorld(key, models.farm); scene.add(W.group);
  life = makeLife(W, models.props, sfx);
  applyDetail(); buildMap();
}
const trackFor = r => EVENTS[r.mode]?.track ?? r.track;
/** Works out what to drive from the menu, or from a cup round. */
function planRun(ref) {
  if (ref?.lic) return { mode: ref.lic, track: 'arena', tractor: settings.tractor, level: 'medium', weather: 'dry', time: 'day', cup: null };
  if (ref) {
    const e = CUPS[ref.cup].events[ref.ev];
    return { ...e, track: EVENTS[e.mode]?.track ?? e.track, tractor: career.state.tractor, cup: ref.cup, ev: ref.ev };
  }
  const inEvents = settings.tab === 'events', mode = inEvents ? settings.event : settings.mode;
  return { mode, track: EVENTS[mode]?.track ?? settings.track, tractor: settings.tractor, level: settings.level,
    weather: inEvents ? 'dry' : settings.weather, time: settings.time, cup: null };
}
function previewRun() {
  if (settings.tab === 'licence') return { mode: 'race', track: settings.track, tractor: settings.tractor, level: 'medium', weather: 'dry', time: 'day', cup: null };
  if (settings.tab !== 'career') return planRun();
  return { mode: 'race', track: settings.track, tractor: (shopOpen && shopSel) || career.state.tractor, level: 'medium', weather: 'dry', time: 'day', cup: null, garage: true };
}
const inCareer = () => run.cup != null || !!run.garage;
function setPlayer() {
  removeRig(player?.rig);
  const key = run.tractor;
  player = { name: 'You', car: newCar(inCareer() && career.state.owned[key] ? career.spec(key) : SPECS[key]), rig: playerRig(key, paintFor(key)) };
  player.hornKind = career.has('horn') ? 1 : 0;
  scene.add(player.rig.group);
  addLamps(player.rig, true, SPECS[key]);
  player.rig.chassis.add(headlight, headTarget); headlight.position.set(0, 1.75, Math.max(2.05, (SPECS[key].lamps?.[2] || 0) + 0.05)); headTarget.position.set(0, -1.2, 15);
}
function clearRivals() { rivals.forEach(r => removeRig(r.rig)); rivals = []; }
// each cup has its own pace, so new tractors and upgrades make a real difference
const CUP_PACE = [SPECS.oldbess, SPECS.meadowlark, { ...SPECS.meadowlark, max: 20.7, acc: 7.6 }];
function makeRivals() {
  clearRivals();
  // in a quick race pace is set relative to your tractor, so every choice can win
  const ref = run.cup != null ? CUP_PACE[run.cup] : player.car.spec, level = LEVELS[run.level], spread = [0.028, 0.014, 0, -0.014, -0.028];
  const order = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5);
  rivals = RIVALS.map(([name, key, paint], i) => {
    const who = PEOPLE[name];
    const spec = { ...SPECS[key], max: ref.max, acc: ref.acc, hand: ref.hand, stats: ref.stats, mudUp: (ref.mudUp || 0) + (who.mudUp || 0), mass: who.mass || 1 };
    const rig = rivalRig(key, paint); scene.add(rig.group); addLamps(rig, false, SPECS[key]);
    const lane = [-2.4, 2.1, -0.8, 1.2, -1.8][i], pace = spread[order[i]];
    return { name, car: newCar(spec), rig, ai: { power: level.pace + pace, nerve: level.nerve + pace + (who.nerve || 0), boosts: level.boosts, lane, home: lane, cur: 0 } };
  });
}
function lineUp() {
  const racing = mode !== 'menu' && run.mode === 'race';
  cars = [player, ...rivals];
  if (racing) {
    [...rivals, player].forEach((r, i) => { const lane = (i % 2 ? -1 : 1) * 2.5; gridCar(W, r.car, 5 + i * 4.3, lane); if (r.ai) r.ai.cur = lane; });
  } else gridCar(W, player.car, 4, 0);
  for (const b of W.bales) { [b.x, b.z] = b.home; b.vx = b.vz = 0; }
  for (const r of cars) r.ruts = null;
  ruts.clear(); parts.clear(); glassFx.clear(); shake = 0; life.reset(); resetWeather();
  camSnap = true;
}
const isEvent = m => !!EVENTS[m];
function endEvent() { game?.dispose(); game = null; }
function removeGhost() { if (!ghost) return; scene.remove(ghost.rig.group); ghost.rig.group.traverse(o => o.geometry?.dispose()); ghost.rig.material.dispose(); ghost = null; }
function loadGhost() {
  removeGhost();
  const saved = store.get(ghostKey(), null); if (!saved?.frames?.length) return;
  const rig = rivalRig(run.tractor, 0x9fdcff);
  Object.assign(rig.material, { transparent: true, opacity: 0.46, depthWrite: false }); rig.material.color.set(0xbfeaff); rig.material.emissive.set(0x1d5f78);
  rig.group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = false; });
  rig.group.visible = false; scene.add(rig.group); ghost = { rig, ...saved };
}
function showPreview() { endEvent(); removeGhost(); clearRivals(); run = previewRun(); setTrack(run.track); setPlayer(); lineUp(); }

/* ---------- weather and light ---------- */
let rainClock = 0, ghost = null;
const conditions = () => run;
function resetWeather() {
  const c = conditions(); rainClock = 0;
  W.rain = c.weather === 'rain' ? 1 : 0; W.setWet(Math.max(W.rain, W.def.damp || 0)); // some ground never dries out
  setLight(c.time);
}
function weather(dt) {
  if (mode === 'race' || mode === 'finished') rainClock += dt;
  if (conditions().weather === 'change' && rainClock > 22 && W.rain < 1) {
    if (W.rain === 0) flash('Here comes the rain!', 2.2, true);
    W.rain = Math.min(1, W.rain + dt / 9);
  }
  if (W.wet < W.rain) W.setWet(Math.min(W.rain, W.wet + dt / 12));
}
const headlight = new THREE.SpotLight(0xfff0cf, 0, 90, 0.66, 0.6, 1.05), headTarget = new THREE.Object3D();
headlight.target = headTarget;
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 1, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const glowMat = c => new THREE.SpriteMaterial({ map: glowTex, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
const frontGlow = glowMat(0xffe7b0), rearGlow = glowMat(0xff2a18);
function addLamps(rig, mine, spec) {
  const [fx, fy, fz, rx, ry, rz] = spec.lamps || [0.26, 1.55, 2.15, 0.95, 1.4, -1.9];
  const lamps = new THREE.Group();
  for (const s of [-1, 1]) {
    const f = new THREE.Sprite(frontGlow); f.position.set(s * fx, fy, fz); f.scale.setScalar(mine ? 0.5 : 1.1);
    const r = new THREE.Sprite(rearGlow); r.position.set(s * rx, ry, rz); r.scale.setScalar(0.55);
    lamps.add(f, r);
  }
  rig.chassis.add(lamps); rig.lamps = lamps;
}
function setLight(time) {
  env.setTime(time);
  const night = time === 'night';
  headlight.intensity = night ? 420 : 0; headlight.visible = night;
  for (const r of cars) if (r.rig.lamps) r.rig.lamps.visible = night;
  models.farm.traverse(o => { if (o.isMesh && o.material.name === 'window') { o.material.emissive.set(night ? 0xffb347 : 0x000000); o.material.emissiveIntensity = night ? 1.4 : 0; } });
}

/* ---------- race flow ---------- */
const banner = (name, line) => { $('quipName').textContent = name; $('quipText').textContent = line; show('quip', true); quipT = 2.8; };
let quipT = 0, replayT = 0, replaySubject = 0, finalState = null, director = null, careerNote = [];
const banter = makeBanter(banner), recorder = makeGhostRecorder(), replay = makeReplay();
let shake = 0, shiftPulse = false, mode = 'menu', resumeTo = 'race', raceTime = 0, count = 0, msgT = 0, camSnap = true, wrongT = 0, finishers = 0, resultsT = 0;
const fmt = t => t == null ? '–' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n % 10 < 4 && Math.floor(n / 10) !== 1 ? n % 10 : 0]);
// career upgrades change the tractor, so cup laps are never mixed with quick-race records
const bestKey = () => `best2_${run.track}_${run.tractor}${run.cup != null ? '_cup' : ''}`;
const ghostKey = () => `ghost_${run.track}_${run.tractor}`;
function flash(text, secs, small = false) { const m = $('msg'); m.textContent = text; m.classList.toggle('small', small); msgT = secs; }
const show = (id, on) => $(id).classList.toggle('hidden', !on);
function startRace(ref = null) {
  run = planRun(ref); careerNote = [];
  mode = 'count'; count = 3; raceTime = 0; finishers = 0; wrongT = 0; result = null;
  endEvent(); removeGhost(); setTrack(run.track); setPlayer();
  if (run.mode === 'race') makeRivals(); else clearRivals();
  lineUp(); player.best = store.get(bestKey(), null);
  banter.reset(); recorder.reset(); replay.reset(); finalState = null; show('quip', false); show('replayBar', false);
  if (run.mode === 'trial') loadGhost();
  if (isEvent(run.mode)) { game = makeEvent(run.mode, { W, player, props: models.props, parts, sfx, flash }); game.update(0.001, 0, false); camSnap = true; }
  show('lapWord', !game || !!game.laps); show('lapTimes', !game || !!game.laps); $('bAgain').textContent = game ? 'Try again' : 'Race again'; $('bMenu').textContent = run.cup != null ? 'Back to cups' : EVENTS[run.mode]?.licence ? 'Back to tests' : 'Menu';
  show('meter', !!game); show('map', !game || run.mode === 'balerun'); show('bReset', !game || run.mode === 'balerun');
  show('start', false); show('pause', false); show('results', false); show('hud', true);
  const noPedals = run.mode === 'pull', test = EVENTS[run.mode]?.licence, crawl = !!EVENTS[run.mode]?.pedals;
  show('gasBtn', (!settings.auto || crawl) && !noPedals); show('shiftBtn', run.mode === 'pull' || (settings.manual && run.mode !== 'plough' && !test)); show('boostBtn', run.mode !== 'plough' && !test); show('brakeBtn', !noPedals);
  $('brakeBtn').textContent = crawl ? 'REVERSE' : 'BRAKE'; $('hud').classList.toggle('crawl', crawl);
  if (crawl) banner('Examiner', 'GO to pull forward, REVERSE to back up'); show('posBox', run.mode === 'race'); shiftQueued = false;
  if (run.mode === 'trial' && ghost) banner('Ghost lap', `Your best, ${fmt(ghost.time)}, appears on lap 2`);
  $('best').textContent = fmt(player.best); $('last').textContent = '–'; $('now').textContent = fmt(0); $('msg').textContent = '';
}
function pauseGame() { if (mode !== 'race' && mode !== 'count') return; resumeTo = mode; mode = 'pause'; releaseAll(); show('pause', true); }
function resume() { if (mode !== 'pause') return; mode = resumeTo; show('pause', false); audioResume(); }
function toMenu() { mode = 'menu'; show('pause', false); show('results', false); show('hud', false); show('replayBar', false); show('quip', false); show('start', true); showPreview(); menuUI(); }
function resetToTrack() { putCar(W, player.car, player.car.idx); game?.reset(); camSnap = true; }
const standings = () => [...cars].sort((a, b) => (a.car.finish ?? 1e9) - (b.car.finish ?? 1e9) || b.car.prog - a.car.prog);
const placeOf = r => standings().indexOf(r) + 1;
function lapCheck(r) {
  const c = r.car, done = Math.floor(c.prog / N);
  if (done <= c.laps || c.finish != null) return;
  c.laps = done;
  if (game) { if (r === player && done < (game.laps || 0)) flash('Final lap', 2, true); return; }
  const lap = raceTime - c.lapStart; c.lapStart = raceTime;
  const racing = run.mode === 'race';
  if (run.mode === 'trial') {
    const frames = recorder.take();
    if (done > 1 && frames.length && (!ghost || lap < ghost.time)) { store.set(ghostKey(), { time: lap, frames }); loadGhost(); }
  }
  if (r === player) {
    const isBest = r.best == null || lap < r.best;
    // the first lap starts from the grid, so it only counts in a race result
    if (isBest && done > 1) { r.best = lap; store.set(bestKey(), lap); $('best').textContent = fmt(lap); }
    $('last').textContent = fmt(lap);
    if (!racing || done < LAPS) flash(racing && done === LAPS - 1 ? 'Final lap' : (isBest && done > 1 ? 'New best  ' : 'Lap  ') + fmt(lap), 2.2, true);
  }
  if (racing && done >= LAPS) {
    c.finish = raceTime; finishers++;
    if (r === player) {
      mode = 'finished'; releaseAll(); flash('Finished ' + ordinal(finishers) + '!', 3, true); resultsT = 2.6;
      if (finishers <= 3) sfx.medal();
      if (run.cup != null) payOut(Math.max(0, 4 - finishers), PLACE_PRIZE[finishers - 1]);
    }
  }
}
const MEDALS = ['No medal', 'Bronze medal', 'Silver medal', 'Gold medal'];
let game = null, result = null;
function finishEvent(res) {
  result = res; mode = 'finished'; releaseAll(); resultsT = 2.4;
  const key = `event_${run.mode}_${run.tractor}${run.cup != null ? '_cup' : ''}`, old = store.get(key, null);
  result.record = old == null || res.score > old; if (result.record) store.set(key, res.score);
  flash(res.title, 2.4, true); if (res.medal) sfx.medal();
  if (run.cup != null) payOut(res.medal, res.prize);
  if (EVENTS[run.mode].licence) {
    const gain = career.awardLicence(run.mode, res.medal);
    careerNote = [res.medal ? 'Test passed' : 'Not passed yet', ...(gain ? [`${money(gain)} added to your career bank`] : [])];
  }
}
function payOut(medal, base) {
  const prize = Math.round(base * CUPS[run.cup].pay / 10) * 10, opened = career.award(run.cup, run.ev, medal, prize);
  careerNote = [`${medal ? MEDALS[medal] : 'No medal'} · prize ${money(prize)} · bank ${money(career.state.money)}`, ...(opened ? [`${opened} unlocked!`] : [])];
}
function resultItem(cells, cls = '') {
  const li = document.createElement('li'); li.className = cls;
  for (const text of cells) { const s = document.createElement('span'); s.textContent = text; li.append(s); }
  return li;
}
function renderResults() {
  $('resultNote').textContent = careerNote.join('  ·  '); show('resultNote', careerNote.length > 0);
  show('bReplay', run.mode === 'race' && replay.length > 5);
  $('resultList').classList.toggle('pairs', !!result);
  if (result) {
    $('resultTitle').textContent = MEDALS[result.medal]; $('resultTitle').dataset.medal = result.medal;
    $('resultList').replaceChildren(...result.rows.map(r => resultItem(r)), ...(result.record ? [resultItem(['Personal best!', ''], 'me')] : []));
    return;
  }
  delete $('resultTitle').dataset.medal;
  const list = standings(), win = list[0].car.finish;
  $('resultTitle').textContent = 'You finished ' + ordinal(placeOf(player));
  $('resultList').replaceChildren(...list.map((r, i) => {
    const li = document.createElement('li'); if (r === player) li.className = 'me';
    const t = r.car.finish;
    for (const text of [i + 1, r.name, r.car.spec.name, t == null ? 'racing…' : i ? '+' + (t - win).toFixed(2) : fmt(t)]) { const s = document.createElement('span'); s.textContent = text; li.append(s); }
    return li;
  }));
}

function startReplay() {
  if (mode !== 'finished') return;
  finalState = cars.map(r => ({ ...r.car })); mode = 'replay'; replayT = 0; replaySubject = 0; director = makeTvDirector(W);
  show('results', false); show('hud', false); show('replayBar', true); show('quip', false); $('msg').textContent = '';
  ruts.clear(); parts.clear(); glassFx.clear(); for (const r of cars) r.ruts = null;
  $('replayWho').textContent = 'You';
}
function endReplay() {
  if (mode !== 'replay') return;
  cars.forEach((r, i) => Object.assign(r.car, finalState[i])); mode = 'finished'; resultsT = 0; camSnap = true;
  show('replayBar', false); parts.clear(); for (const r of cars) r.ruts = null;
}
function nextSubject() { replaySubject = (replaySubject + 1) % cars.length; director.cut(); $('replayWho').textContent = cars[replaySubject].name; }
function playReplay(dt) {
  replayT += dt;
  if (replayT > replay.length) { replayT = 0; director.cut(); for (const r of cars) r.ruts = null; }
  replay.apply(replayT, cars);
  for (const r of cars) {
    const c = r.car, n = W.nearest(c.x, c.z);
    c.idx = n.i; c.air = c.alt - W.height(c.x, c.z) > 0.3 ? 1 : 0;
    c.surf = W.inWater(c.x, c.z) ? SURF.water : W.bog?.(c.x, c.z) ? SURF.bog : W.inMud(c.x, c.z) ? SURF.mud : n.d < W.HALF + 0.4 ? SURF.road : SURF.grass;
    spray(r);
  }
}

const idle = { steer: 0, gas: false, brake: false, boost: false };
function simulate(dt) {
  if (mode === 'pause' || !W) return;
  if (mode === 'replay') return playReplay(dt);
  if (mode === 'count') {
    const was = Math.ceil(count); count -= dt;
    if (count <= 0) { mode = 'race'; flash('GO!', 0.9); }
    else if (Math.ceil(count) !== was || msgT <= 0) flash(String(Math.ceil(count)), 1.1);
  }
  const live = mode === 'race' || mode === 'finished';
  if (live) raceTime += dt;
  const others = cars.map(r => r.car), hazards = others.concat(life.obstacles());
  for (const r of cars) {
    const c = r.car;
    let ctl = idle, power = 1;
    if (r.ai) {
      if (live) {
        character(r.name, r, player, W);
        ctl = think(W, c, hazards, r.ai, dt);
        if (r.name === 'Gethin') ctl.boost = ctl.gas && !ctl.brake && Math.abs(ctl.steer) < 0.3 && c.boost > 0.06;
        // gentle catch-up, never more than 4 per cent either way
        const gap = (c.prog - player.car.prog) * W.ds;
        power = r.ai.power * (1 - clamp(gap / 900, -0.04, 0.04));
        if (c.finish != null) { ctl.gas = c.vf < 9; ctl.boost = false; }
      }
    } else if (mode === 'race') {
      ctl = { steer: (input.left ? 1 : 0) - (input.right ? 1 : 0), gas: (settings.auto || input.gas) && !input.brake, brake: input.brake, boost: input.boost, manual: settings.manual, shift: shiftQueued, pedal: input.gas };
      shiftQueued = false;
    } else if (mode === 'finished' && game) { ctl = { steer: 0, gas: false, brake: c.vf > 0.5, boost: false };
    } else if (mode === 'finished') { // cruise home while the rest finish
      ctl = think(W, c, others, player.cruise ??= { lane: 0, cur: 0, nerve: 0.7, boosts: false }, dt); ctl.gas = ctl.gas && c.vf < 9;
    }
    if (!r.ai && game) { ctl = { ...ctl }; if (mode === 'race') game.control(ctl); }
    drive(W, c, ctl, dt, power);
    spray(r, dt);
    handleEvents(r);
  }
  collideCars(others);
  updateBales(W, dt);
  const farm = [];
  life.update(dt, others, player.car, farm);
  for (const e of farm) if (e === 'gate' && mode === 'race') flash('Gate smashed!', 1, true);
  weather(dt);
  if (live) {
    if (run.mode === 'trial' && mode === 'race') recorder.sample(raceTime - player.car.lapStart, player.car);
    cars.forEach(lapCheck);
  }
  if (run.mode === 'race' && (live || mode === 'count')) replay.record(dt, cars);
  if (mode === 'race' && rivals.length && raceTime > 4) banter.update(dt, rivals, player);
  if (quipT > 0 && (quipT -= dt) <= 0) show('quip', false);
  if (game) { const res = game.update(dt, raceTime, mode === 'race'); if (res) finishEvent(res); }
  if (mode === 'race' && (!game || game.laps)) {
    const c = player.car, t = W.tangents[c.idx];
    wrongT = Math.sin(c.h) * t.x + Math.cos(c.h) * t.z < -0.35 && c.vf > 3 ? wrongT + dt : 0;
    if (wrongT > 1) flash('Wrong way', 0.3, true);
  }
  if (mode === 'finished') {
    resultsT -= dt;
    if (resultsT <= 0) { if ($('results').classList.contains('hidden')) { show('results', true); show('hud', false); } renderResults(); resultsT = 0.5; }
  }
  if (msgT > 0 && (msgT -= dt) <= 0) $('msg').textContent = '';
}
function spray(r) {
  const c = r.car, S = c.surf, mine = r === player;
  const fx = Math.sin(c.h), fz = Math.cos(c.h), back = r.rig.rearZ, rx = r.rig.rearX;
  const wheel = (s, off = 0) => [c.x + fx * (back + off) + fz * s * rx, c.z + fz * (back + off) - fx * s * rx];
  const soft = S.name === 'Mud!' || S.name === 'Deep mud!', water = S.name === 'Splash!';
  // ruts
  if (c.air <= 0 && Math.abs(c.vf) > 0.8 && !water && (mine || soft)) {
    const edges = [-1, 1].map(s => { const [x, z] = wheel(s), w = 0.23; return { x, z, l: [x - fz * w, W.height(x - fz * w, z + fx * w) + 0.1, z + fx * w], r: [x + fz * w, W.height(x + fz * w, z - fx * w) + 0.1, z - fx * w] }; });
    if (!r.ruts || Math.hypot(edges[0].x - r.ruts[0].x, edges[0].z - r.ruts[0].z) > 4) r.ruts = edges;
    else if (Math.hypot(edges[0].x - r.ruts[0].x, edges[0].z - r.ruts[0].z) > 0.7) {
      edges.forEach((e, i) => ruts.add(r.ruts[i], e, [0.035, 0.022, 0.01], soft ? 0.78 : S.name === 'Concrete' ? 0 : W.wet ? 0.4 : S.name === 'Grass' ? 0.26 : 0.16));
      r.ruts = edges;
    }
  } else r.ruts = null;
  if (c.air > 0 || Math.abs(c.vf) < 2) return;
  const chance = soft || water ? (mine ? 0.9 : 0.35) : S.puff * (mine ? 0.45 : 0.1) * Math.min(1.5, c.vf / 12) * (1 - (W.wet || 0));
  if (Math.random() > chance) return;
  const s = Math.random() < 0.5 ? 1 : -1, [x, z] = wheel(s, -0.8), y = c.alt + 0.35, v = -c.vf * 0.16;
  if (water) { for (let i = 0; i < 2; i++) parts.emit(x, y, z, fx * v + rr(-3, 3), rr(2.5, 6), fz * v + rr(-3, 3), S.dust, rr(0.25, 0.6), rr(0.5, 0.9), 14, 1.4, 0.8); }
  else if (soft) parts.emit(x, y, z, fx * v + rr(-2, 2), rr(2.5, 6.5), fz * v + rr(-2, 2), S.dust, rr(0.2, 0.55), rr(0.5, 0.9), 14, 0.2, 0.96);
  else parts.emit(x, y, z, fx * v + rr(-1, 1), rr(0.4, 1.2), fz * v + rr(-1, 1), S.dust, rr(0.6, 1.1), rr(0.7, 1.4));
  if (mine && soft && Math.random() < 0.09) glassFx.mud();
}
function smoke(r, amount) {
  const c = r.car, [ex, ey, ez] = c.spec.exhaust, sin = Math.sin(c.h), cos = Math.cos(c.h);
  const x = c.x + ex * cos + ez * sin, z = c.z - ex * sin + ez * cos;
  for (let i = 0; i < amount; i++) parts.emit(x + rr(-.08, .08), c.alt + ey + i * 0.12, z + rr(-.08, .08), c.vx * 0.55 + rr(-.4, .4), rr(1.2, 2.6), c.vz * 0.55 + rr(-.4, .4), '#17140f', rr(0.22, 0.4), rr(0.5, 1), -0.4, 3.2, 0.62);
}
function burstAt(c, colour, n, up, size) {
  for (let i = 0; i < n; i++) parts.emit(c.x + rr(-1.5, 1.5), c.alt + 0.3, c.z + rr(-1.5, 1.5), c.vx * 0.4 + rr(-4, 4), rr(1, up), c.vz * 0.4 + rr(-4, 4), colour, rr(size * 0.5, size), rr(0.5, 1.1), 9, 1, 0.8);
}
function handleEvents(r) {
  const c = r.car, mine = r === player;
  for (const e of c.events.splice(0)) {
    const close = mine || Math.hypot(c.x - player.car.x, c.z - player.car.z) < 25;
    if (e.type === 'shift' || e.type === 'perfect' || e.type === 'bog') { smoke(r, mine ? (e.type === 'bog' ? 7 : 4) : 2); if (mine) { sfx[e.type](); if (e.type === 'perfect') flash('Perfect shift!', 0.8, true); if (e.type === 'bog') flash('Too early', 0.8, true); } }
    else if (e.type === 'splash') { burstAt(c, '#e2f2f7', close ? 18 : 6, 7, 0.8); if (close) sfx.splash(); if (mine) { for (let i = 0; i < 10; i++) glassFx.drop(); } }
    else if (e.type === 'land') { burstAt(c, c.surf.dust, close ? 16 : 6, 4, 1.1); if (mine) { sfx.thud(clamp(e.hit / 6, 0.35, 1.2)); shake = Math.min(1, e.hit / 7); if (e.air > 0.45 && mode === 'race') flash(`Air time ${e.air.toFixed(1)}s`, 1, true); } }
    else if ((e.type === 'crash' || e.type === 'bump') && mine) { sfx.thud(clamp(e.hit / 12, 0.2, 0.9)); shake = Math.max(shake, Math.min(0.6, e.hit / 16)); }
    if (mine) {
      game?.onEvent(e);
      if (e.type === 'bump' && mode === 'race') { const other = rivals.find(o => o.car === e.other); if (other) banter.say(other.name, 'bump'); }
    }
  }
  // black smoke under hard throttle
  if (mine && c.boosting && Math.random() < 0.3) smoke(r, 1);
}
const q = new THREE.Quaternion();
function pose() {
  for (const r of cars) {
    const c = r.car, rig = r.rig;
    rig.group.position.set(c.x, c.alt, c.z); rig.group.rotation.set(-c.tp, c.h, c.tr, 'YXZ');
    rig.mud.uDirt.value = c.dirt; rig.mud.uBase.value = c.alt;
    rig.chassis.position.y = c.y; rig.chassis.rotation.set(c.pitch, 0, c.roll);
    for (const k in rig.wheels) { const f = k[0] === 'F'; rig.wheels[k].rotation.set(c.dist / rig.radius[k[0]], f ? c.steer * 0.55 : 0, 0); }
  }
  for (const r of rivals) {
    const near = Math.hypot(r.car.x - camera.position.x, r.car.z - camera.position.z) < 28;
    if (r.rig.near !== near) { r.rig.near = near; r.rig.group.traverse(o => { if (o.isMesh && o.material === r.rig.material) o.castShadow = near; }); }
  }
  const rig = player.rig;
  rig.parts.steering.quaternion.copy(rig.baseQuat).premultiply(q.setFromAxisAngle(STEER_AXIS, player.car.steer * 0.62));
}

/* ---------- cameras ---------- */
const CAMS = ['Chase view', 'Cockpit view', 'Bonnet view', 'High view'];
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), eyeV = new THREE.Vector3(), upV = new THREE.Vector3();
const nextCam = () => { save('cam', (settings.cam + 1) % CAMS.length); camSnap = true; flash(CAMS[settings.cam], 1.2, true); };
function cockpit(on) {
  const rig = player.rig;
  rig.parts.driver.visible = !on; rig.parts.hands.visible = on; rig.dial.mesh.visible = on;
  rig.glass.forEach(g => g.visible = !on);
  $('safe').classList.toggle('incab', on);
}
function updateCamera(dt, time) {
  const car = player.car, fx = Math.sin(car.h), fz = Math.cos(car.h), portrait = camera.aspect < 1;
  if (mode === 'replay') {
    cockpit(false); camera.clearViewOffset(); if (camera.near !== 0.3) camera.near = 0.3;
    const r = cars[replaySubject]; director.update(dt, camera, r.car, r.car.idx); camera.updateProjectionMatrix(); return;
  }
  const view = mode === 'menu' ? -1 : settings.cam;
  cockpit(view === 1);
  camera.up.set(0, 1, 0);
  const near = view === 1 ? 0.08 : 0.3; if (camera.near !== near) camera.near = near;
  if (view === -1) {
    const a = car.h + 0.75 + Math.sin(time * 0.12) * 0.55, d = portrait ? 12.5 : 8.8;
    camera.position.set(car.x + Math.sin(a) * d, 3.1 + car.alt, car.z + Math.cos(a) * d);
    camera.fov = 48;
    camera.lookAt(car.x, (portrait ? -0.6 : 1.35) + car.alt, car.z);
    const w = innerWidth, h = innerHeight; // keep the tractor clear of the menu card
    camera.setViewOffset(w, h, portrait ? 0 : -w * 0.21, 0, w, h);
    camSnap = true; return;
  }
  camera.clearViewOffset();
  const speedFov = clamp(Math.abs(car.vf) - 8, 0, 18) * 0.75 + (car.boosting ? 4 : 0);
  if (view === 1) { // sits in the seat and moves with the suspension
    const rig = player.rig, [ex, ey, ez] = car.spec.eye;
    rig.group.updateMatrixWorld(true);
    camera.position.copy(rig.chassis.localToWorld(eyeV.set(ex, ey, ez)));
    upV.set(0, 1, 0).transformDirection(rig.chassis.matrixWorld); camera.up.copy(upV);
    camera.lookAt(rig.chassis.localToWorld(eyeV.set(car.steer * 0.55, ey - 1.15, ez + 4.5)));
    camera.fov = (portrait ? 80 : 64) + speedFov * 0.5;
  } else if (game?.view && mode !== 'menu') {
    game.view(camera, portrait);
  } else {
    const V = view === 0 ? (game?.id === 'balerun' ? { d: 11.5, h: 6, look: 3, ly: 1.4 } : { d: 7.6, h: 3.75, look: 4.5, ly: 1.6 }) : view === 2 ? { d: -0.52, h: 2.72, look: 12, ly: 0.1 } : { d: 14, h: 8, look: 5, ly: 0.8 };
    const big = view === 2 ? 1 : car.spec.cam || 1, d = V.d * big * (portrait && view !== 2 ? 1.3 : 1);
    const base = car.ground ?? car.alt, lead = view === 2 ? car.alt : base + (car.alt - base) * 0.4; // let jumps lift the tractor in frame
    const want = new THREE.Vector3(car.x - fx * d, V.h * big + lead, car.z - fz * d), look = new THREE.Vector3(car.x + fx * V.look, V.ly + lead + (view === 2 ? Math.sin(car.tp) * V.look : 0), car.z + fz * V.look);
    if (view !== 2) want.y = Math.max(want.y, W.height(want.x, want.z) + 1.6);
    if (camSnap || view === 2) { camPos.copy(want); camLook.copy(look); camSnap = false; }
    else { camPos.lerp(want, 1 - Math.exp(-7 * dt)); camLook.lerp(look, 1 - Math.exp(-10 * dt)); }
    camera.position.copy(camPos); camera.lookAt(camLook);
    camera.fov = (portrait ? 72 : 58) + speedFov;
  }
  if (shake > 0.01) { camera.position.y += Math.sin(time * 57) * shake * 0.16; camera.position.x += Math.sin(time * 43) * shake * 0.07; }
  camera.updateProjectionMatrix();
}

/* ---------- minimap ---------- */
const mapG = $('map').getContext('2d'), mapBase = document.createElement('canvas'); mapBase.width = 208; mapBase.height = 184;
let mapXY = () => [0, 0];
function buildMap() {
  const xs = W.samples.map(p => p.x), zs = W.samples.map(p => p.z), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const k = Math.min(180 / (Math.max(...xs) - Math.min(...xs)), 156 / (Math.max(...zs) - Math.min(...zs)));
  mapXY = (x, z) => [104 - (x - cx) * k, 92 - (z - cz) * k];
  const g = mapBase.getContext('2d'); g.clearRect(0, 0, 208, 184); g.lineWidth = 8; g.lineJoin = 'round'; g.strokeStyle = '#e9dfc2'; g.beginPath();
  W.samples.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...mapXY(p.x, p.z))); g.closePath(); g.stroke();
  g.fillStyle = '#e34a2f'; const [sx, sy] = mapXY(W.samples[0].x, W.samples[0].z); g.fillRect(sx - 3, sy - 9, 6, 18);
}
function drawMap() {
  mapG.clearRect(0, 0, 208, 184); mapG.drawImage(mapBase, 0, 0);
  for (const r of [...rivals, player]) {
    const [x, y] = mapXY(r.car.x, r.car.z); mapG.fillStyle = r === player ? '#f0a21c' : '#5db8ff'; mapG.strokeStyle = '#16140f'; mapG.lineWidth = 3;
    mapG.beginPath(); mapG.arc(x, y, r === player ? 8 : 5.5, 0, 7); mapG.fill(); mapG.stroke();
  }
}

/* ---------- quality and resize ---------- */
function applyDetail() { if (W) for (const t of W.tufts) t.count = settings.high ? t.instanceMatrix.count : Math.floor(t.instanceMatrix.count * 0.45); }
function applyQuality() {
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, settings.high ? 1.75 : 1));
  env.sun.castShadow = settings.high; applyDetail(); resize();
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

/* ---------- menu ---------- */
const SWATCHES = [['Factory colour', null], ['Meadow green', 0x1f5a35], ['Barn red', 0x9c1a12], ['Vintage grey', 0x6f7e84], ['Harvest blue', 0x1c4f8c], ['Sunflower', 0xd99a0b], ['Slate', 0x30363d]];
const hex = c => '#' + c.toString(16).padStart(6, '0');
function seg(id, options, key, after) {
  $(id).replaceChildren(...options.map(([value, label]) => {
    const b = document.createElement('button'); b.className = 'seg'; b.textContent = label; b.dataset.v = value;
    b.onclick = () => { if (settings[key] === value) return; save(key, value); after?.(); menuUI(); };
    return b;
  }));
}
seg('mTab', [['quick', 'Quick race'], ['events', 'Events'], ['career', 'Career'], ['licence', 'Licence']], 'tab', () => { shopOpen = false; showPreview(); $('scroll').scrollTop = 0; });
seg('mMode', [['race', 'Race (6 tractors)'], ['trial', 'Time trial']], 'mode', showPreview);
seg('mEvents', Object.entries(EVENTS).filter(([, e]) => !e.licence).map(([k, e]) => [k, e.name]), 'event', showPreview);
$('mTrack').classList.add('grid');
seg('mTrack', Object.entries(TRACKS).filter(([, t]) => !t.hidden).map(([k, t]) => [k, t.name]), 'track', showPreview);
seg('mTractor', Object.entries(SPECS).map(([k, t]) => [k, t.name]), 'tractor', showPreview);
seg('mWeather', [['dry', 'Dry'], ['rain', 'Rain'], ['change', 'Changeable']], 'weather', () => resetWeather());
seg('mTime', [['day', 'Day'], ['sunset', 'Sunset'], ['night', 'Night']], 'time', () => resetWeather());
seg('mLevel', [['easy', 'Easy rivals'], ['medium', 'Medium'], ['hard', 'Hard']], 'level');
SWATCHES.forEach(([name, c]) => {
  const b = document.createElement('button'); b.className = 'sw'; if (c != null) b.style.background = hex(c); b.ariaLabel = name; b.dataset.c = c;
  b.onclick = () => { const colour = +b.dataset.c; save('paints', { ...settings.paints, [run.tractor]: colour }); player.rig.mats.find(m => m.name === 'paint').color.set(colour); menuUI(); };
  $('paints').append(b);
});
const eventName = e => e.mode !== 'race' ? EVENTS[e.mode].name + (e.time === 'night' ? ' · night' : '')
  : [TRACKS[e.track].name, { easy: 'easy', medium: 'medium', hard: 'hard' }[e.level], e.weather === 'rain' ? 'rain' : e.weather === 'change' ? 'changing sky' : '', e.time !== 'day' ? e.time : ''].filter(Boolean).join(' · ');
function careerUI() {
  const s = career.state;
  $('bank').textContent = `Bank ${money(s.money)} · driving ${SPECS[s.tractor].name}`;
  $('bShop').textContent = shopOpen ? 'Back to cups' : 'Tractor shed and shop';
  show('cups', !shopOpen); show('shop', shopOpen);
  if (!shopOpen) renderCups($('cups'), career, eventName, (c, i) => { initAudio(); startRace({ cup: c, ev: i }); });
  else renderShop($('shop'), career, shopSel || s.tractor, pick => { if (pick) shopSel = pick; showPreview(); menuUI(); });
}
function menuUI() {
  for (const n of document.querySelectorAll('[data-tabs]')) n.classList.toggle('off', !n.dataset.tabs.split(' ').includes(settings.tab));
  show('bStart', settings.tab !== 'career' && settings.tab !== 'licence');
  if (settings.tab === 'licence') renderLicence($('tests'), career, LICENCES, id => { initAudio(); startRace({ lic: id }); });
  show('paints', settings.tab !== 'career' || (shopOpen && !!career.state.owned[run.tractor]));
  if (settings.tab === 'career') careerUI();
  $('eventHelp').textContent = EVENTS[settings.event].help;
  for (const [id, key] of [['mTab', 'tab'], ['mEvents', 'event'], ['mMode', 'mode'], ['mTrack', 'track'], ['mTractor', 'tractor'], ['mLevel', 'level'], ['mWeather', 'weather'], ['mTime', 'time']])
    for (const b of $(id).children) b.classList.toggle('sel', b.dataset.v === settings[key]);
  show('mLevel', settings.mode === 'race');
  const factory = $('paints').firstElementChild; factory.dataset.c = SPECS[run.tractor].paint; factory.style.background = hex(SPECS[run.tractor].paint);
  let picked = false;
  for (const b of $('paints').children) { const on = !picked && +b.dataset.c === paintFor(run.tractor); b.classList.toggle('sel', on); picked ||= on; }
  const spec = SPECS[settings.tractor];
  $('blurb').textContent = spec.blurb;
  $('stats').replaceChildren(...['Speed', 'Pull', 'Handling', 'Mud'].map((n, i) => { const d = document.createElement('div'); d.textContent = n; const bar = document.createElement('i'); bar.style.setProperty('--v', spec.stats[i] * 20 + '%'); d.append(bar); return d; }));
  $('oGas').textContent = 'Accelerate: ' + (settings.auto ? 'Auto' : 'Pedal');
  $('oQual').textContent = 'Graphics: ' + (settings.high ? 'High' : 'Low');
  $('oSound').textContent = 'Sound: ' + (settings.sound ? 'On' : 'Off');
  $('oGear').textContent = 'Gears: ' + (settings.manual ? 'Manual' : 'Auto');
}
const toggle = (id, key, after) => { $(id).onclick = () => { save(key, !settings[key]); menuUI(); after?.(); }; };
toggle('oGas', 'auto'); toggle('oQual', 'high', applyQuality); toggle('oSound', 'sound', () => setSound(settings.sound)); toggle('oGear', 'manual');
const horn = () => {
  if (mode !== 'race' && mode !== 'count' && mode !== 'finished') return;
  sfx.horn(player.hornKind || 0);
  const near = rivals.map(r => ({ r, d: Math.hypot(r.car.x - player.car.x, r.car.z - player.car.z) })).sort((a, b) => a.d - b.d)[0];
  if (mode === 'race' && near && near.d < 15) banter.say(near.r.name, 'horn', true);
};
$('bShop').onclick = () => { shopOpen = !shopOpen; shopSel = null; showPreview(); menuUI(); $('scroll').scrollTop = 0; };
$('bReplay').onclick = startReplay; $('bReplayExit').onclick = endReplay; $('bReplayNext').onclick = nextSubject;
const wipe = () => { if (glassFx.wipe()) sfx.wipe(); };
$('bHorn').onclick = horn; $('bWipe').onclick = wipe; setSound(settings.sound);
$('bStart').onclick = () => { initAudio(); startRace(); };
$('bAgain').onclick = $('bRestart').onclick = () => { initAudio(); startRace(run.cup != null ? { cup: run.cup, ev: run.ev } : EVENTS[run.mode]?.licence ? { lic: run.mode } : null); };
$('bResume').onclick = resume; $('bGarage').onclick = $('bMenu').onclick = toMenu;
$('bPause').onclick = pauseGame; $('bCam').onclick = nextCam; $('bReset').onclick = () => { if (mode === 'race') resetToTrack(); };

/* ---------- main loop ---------- */
const focus = new THREE.Vector3(), clock = new THREE.Clock(); let time = 0, acc = 0, hudT = 0;
const STEP = 1 / 75;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1); time += dt;
  acc += dt; while (acc >= STEP) { simulate(STEP); acc -= STEP; }
  if (mode !== 'pause') { parts.update(dt); glassFx.update(dt); shake *= Math.exp(-5 * dt); }
  ruts.flush();
  pose(); updateCamera(dt, time);
  glassFx.show(mode !== 'menu' && mode !== 'replay' && settings.cam === 1);
  show('bWipe', settings.cam === 1);
  if (player.rig.flag) player.rig.flag.rotation.y = Math.sin(time * 9) * 0.22 - player.car.steer * 0.3;
  if (ghost) ghost.rig.group.visible = (mode === 'race' || mode === 'pause') && player.car.laps >= 1 && ghostPose(ghost.frames, raceTime - player.car.lapStart, ghost.rig.group);
  const car = mode === 'replay' ? cars[replaySubject].car : player.car;
  env.update(camera, focus.set(car.x, car.alt, car.z), W.wet, W.rain, mode === 'pause' ? 0 : dt);
  if (W.rain > 0.4 && mode !== 'pause' && settings.cam === 1 && Math.random() < W.rain * 0.5) glassFx.drop();
  updateAudio(car, mode === 'race' || mode === 'count' || mode === 'finished', mode === 'race' && (settings.auto || input.gas) && !input.brake ? 1 : 0.15, W.rain || 0);
  if (mode !== 'menu' && mode !== 'replay' && time - hudT > 0.066) {
    hudT = time;
    const mph = Math.round(Math.abs(car.vf) * 2.237), racing = run.mode === 'race';
    $('speed').firstChild.nodeValue = mph;
    $('surf').textContent = (car.air > 0.15 ? 'Airborne!' : game?.id === 'plough' ? 'Ploughing' : car.surf.name) + ' · Gear ' + car.gear;
    $('revfill').style.width = Math.min(100, car.rev * 100) + '%'; $('revfill').classList.toggle('sweet', car.rev >= 0.84); $('boostfill').style.width = (car.boost * 100) + '%';
    $('now').textContent = fmt(raceTime - car.lapStart);
    const lap = Math.max(1, car.laps + 1);
    $('lapn').textContent = racing ? `${Math.min(lap, LAPS)}/${LAPS}` : game?.laps ? `${Math.min(lap, game.laps)}/${game.laps}` : game ? '' : lap;
    if (game) { const g = game.meter(); $('meterText').textContent = g.label; $('meterFill').style.width = (g.value * 100) + '%'; $('meterFill').classList.toggle('hot', g.value > 0.6); $('now').textContent = fmt(raceTime); }
    const place = racing ? placeOf(player) : 0;
    if (racing) { $('pos').textContent = ordinal(place); }
    if (settings.cam === 1) {
      player.rig.dial.draw(mph, car.rev, car.boost, racing ? ordinal(place) + ' of ' + cars.length : '');
    }
    if (!game || game.laps) drawMap();
  }
  renderer.render(scene, camera);
}

loadModels().then(m => {
  models = m; applyQuality(); showPreview(); menuUI();
  $('bStart').disabled = false; $('bStart').textContent = 'Start';
  renderer.setAnimationLoop(frame);
  window.mt = { career, replay, get run() { return run; }, get ghost() { return ghost; }, startReplay, endReplay, shift: () => { shiftQueued = true; }, get game() { return game; }, get result() { return result; }, glassFx, parts, input, settings, simulate, renderer, standings, get player() { return player; }, get cars() { return cars; }, get world() { return W; }, think,
    get state() { return { mode, raceTime, count }; } };
}).catch(err => { $('bStart').textContent = 'Could not load. Reload the page.'; console.error(err); });
