import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildTerrain, buildSea, rayTerrain } from './terrain.js';
import { buildSky, placeProps, followShadow, crates } from './world.js';
import { initInput, input, isTouch, pollKeys } from './input.js';
import { Player } from './player.js';
import { Enemies } from './enemies.js';
import { Explosives } from './explosives.js';
import { WEAPONS, WEAPON_ORDER, CATEGORIES, fireMode } from './weapons.js';
import { FX } from './fx.js';
import { Ragdolls } from './ragdoll.js';
import { GearSystem, GEAR, GEAR_ORDER } from './gear.js';
import { Vehicles, MG50 } from './vehicles.js';
import { settings, saveSettings, quality, QUALITY } from './settings.js';
import * as SFX from './audio.js';
import { buildFence, FENCE_Z } from './fence.js';
import { Squad, RECRUITS, POSTS, SQUAD_MAX } from './squad.js';

const $ = s => document.querySelector(s);
const MODELS = ['raider_a', 'raider_b', 'raider_c', 'raider_robe', 'soldier', 'soldier_mg', 'soldier_dmr', 'w_lmg', 'w_m14', 'dinghy', 'sandbags', 'hedgehog', 'rocks', 'palm', 'checkpoint', 'watchtower', 'props',
  'w_m4', 'w_m1911', 'w_knife', 'w_ak', 'w_machete', 'w_rpg', 'projectiles', 'crates', 'gear', 'quad', 'truck']; // other weapon models load when picked at an armory

// ---------------- renderer ----------------
const renderer = new THREE.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
let MAX_PR = Math.min(devicePixelRatio, quality().pr);
let pixelRatio = MAX_PR;
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
renderer.shadowMap.enabled = quality().shadows; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = false;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.08, 2000);
camera.rotation.order = 'YXZ';

// ---------------- HUD ----------------
const hud = {
  el: $('#hud'),
  banner(t, s) { $('#banner h1').textContent = t; $('#banner p').textContent = s || ''; const b = $('#banner'); b.classList.add('show'); clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('show'), 2600); if (t.startsWith('WAVE') && !t.includes('CLEARED')) $('#waveLbl').textContent = t.replace(' · NIGHT', ''); },
  feed(t, c = '#fff') { const d = document.createElement('div'); d.textContent = t; d.style.color = c; $('#feed').prepend(d); setTimeout(() => d.remove(), 2500); while ($('#feed').children.length > 5) $('#feed').lastChild.remove(); },
  pts(t) { const d = document.createElement('div'); d.textContent = t; $('#pts').prepend(d); setTimeout(() => d.remove(), 900); while ($('#pts').children.length > 3) $('#pts').lastChild.remove(); },
  score(k) { $('#kills').textContent = 'KILLS ' + k; },
  through(n) { $('#brN').textContent = n; $('#breachFill').style.width = Math.min(100, n) + '%'; this.feed('RAIDER BREACHED THE CHECKPOINT', '#ff7a5a'); },
  gameOver(w, k) {
    let best = null; try { best = JSON.parse(localStorage.getItem('htl_best') || 'null'); } catch (_) {}
    const isBest = !best || w > best.wave || (w === best.wave && k > best.kills);
    if (isBest) try { localStorage.setItem('htl_best', JSON.stringify({ wave: w, kills: k, cash: eco.earned })); } catch (_) {}
    $('#overStats').textContent = `SURVIVED TO WAVE ${w} · ${k} KILLS · $${eco.earned.toLocaleString()} EARNED · ${deaths} DEATHS`;
    $('#overBest').textContent = isBest ? 'NEW BEST RUN' : `BEST: WAVE ${best.wave} · ${best.kills} KILLS`; setTimeout(() => { $('#over').style.display = 'flex'; menuOpen = true; document.exitPointerLock?.(); }, 1200); },
  hit(kill, head) { const h = $('#hm'); h.className = kill ? 'kill' : head ? 'head' : ''; h.style.transition = 'none'; h.style.opacity = 1; requestAnimationFrame(() => { h.style.transition = 'opacity .25s'; h.style.opacity = 0; }); },
};

// rotating tips on the loading / menu screen
const LOAD_TIPS = ['Headshots pay $50 extra.', 'Every 4th wave is at night: bring flares.', 'Shoot a boat\'s engine to stall it at sea.', 'Armour plates soak 50 damage each.',
  'Slide by crouching while sprinting.', 'Ammo crates are free. The shop is open between waves.', 'The Javelin locks onto boats and hits them from above.', 'Run raiders over in the quad for a roadkill bonus.',
  'Gunmen show as red dots on your compass when they fire.', 'Claymores face the way you are looking when you place them.', 'Hire up to four recruits in the SQUAD tab of the shop.', 'Your marksman can pick raiders out of their boats.'];
let tipI = Math.random() * LOAD_TIPS.length | 0;
const showLoadTip = () => { $('#loadTip').textContent = 'TIP: ' + LOAD_TIPS[tipI++ % LOAD_TIPS.length]; };
showLoadTip(); setInterval(showLoadTip, 4000);

// ---------------- load ----------------
// Models are glTF JSON with the binary buffer embedded as base64. The artifact host blocks fetching data: URLs,
// so we decode the buffer ourselves, rebuild a .glb in memory and parse that (no extra network requests).
const loader = new GLTFLoader();
const A = {};
let loaded = 0;
async function loadModel(n) {
  const res = await fetch(`models/${n}.json`);
  if (!res.ok) throw new Error(`models/${n}.json: HTTP ${res.status}`);
  const j = await res.json();
  const raw = atob(j.buffers[0].uri.split(',')[1]), bin = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
  delete j.buffers[0].uri;
  const js = new TextEncoder().encode(JSON.stringify(j));
  const jPad = (4 - js.length % 4) % 4, bPad = (4 - bin.length % 4) % 4;
  const jl = js.length + jPad, bl = bin.length + bPad, total = 12 + 8 + jl + 8 + bl;
  const glb = new Uint8Array(total), dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); glb.set(js, 20); glb.fill(0x20, 20 + js.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004E4942, true); glb.set(bin, 28 + jl);
  A[n] = await loader.parseAsync(glb.buffer, '');
  loaded++; $('#barFill').style.width = (loaded / MODELS.length * 100) + '%';
}
try { await Promise.all(MODELS.map(loadModel)); }
catch (e) { $('#loadTxt').textContent = 'COULD NOT LOAD: ' + (e.message || e); throw e; }
$('#loadTxt').textContent = 'BUILDING THE BEACH…';
await new Promise(r => setTimeout(r, 30));

const { sky, sun, dir, hemi } = buildSky(scene, renderer);
dir.shadow.mapSize.set(quality().shadowSize, quality().shadowSize);
const terrain = buildTerrain(scene);
const sea = buildSea(scene);
sea.material.uniforms.uFogColor.value.copy(scene.fog.color);
sea.material.uniforms.uFogNear.value = scene.fog.near; sea.material.uniforms.uFogFar.value = scene.fog.far;
sea.material.uniforms.uSun.value.copy(sun).normalize();
placeProps(scene, A, isTouch);
buildFence(scene);
const fx = new FX(scene);
const player = new Player(camera, A);
scene.add(player.flashLight);
const W = player.weapons;
W.loader = async id => { await loadModel(WEAPONS[id].model); };
const enemies = new Enemies(scene, A, fx, hud);
const boom = new Explosives(scene, A, fx, enemies, player);
const ragdolls = new Ragdolls(scene, isTouch);
const gear = new GearSystem(scene, A, fx, enemies, boom, player, hud);
const vehicles = new Vehicles(scene, A, fx, enemies, player, hud);
const squad = new Squad(scene, A, fx, enemies, player, hud);
enemies.squad = squad; boom.squad = squad; gear.squad = squad;
vehicles.engine = SFX.vehicleEngine;
boom.vehicles = vehicles; gear.vehicles = vehicles;
vehicles.onEjected = v => { player.vel.set(0, 0, 0); enemies.hooks.hitPlayer(45, v.pos.clone(), false); };
// gun flashlight (only lit at night)
const torch = new THREE.SpotLight('#fff8e8', 0, 60, 0.42, 0.55, 1.4); scene.add(torch); scene.add(torch.target);

// ---------------- day / night ----------------
const DAY = { sun: sun.clone(), dir: dir.intensity, hemi: hemi.intensity, fog: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far, exp: renderer.toneMappingExposure };
let night = false;
function setNight(on) {
  night = on; gear.night = on;
  const u = sky.material.uniforms;
  if (on) {
    sky.visible = false; scene.background = new THREE.Color('#0a1222'); sea.material.uniforms.uDim.value = 0.16;
    dir.intensity = 0.35; dir.color.set('#9fb4ff'); hemi.intensity = 0.28; hemi.color.set('#6f86b8');
    scene.fog.color.set('#0b1324'); scene.fog.near = 25; scene.fog.far = 260; renderer.toneMappingExposure = 0.9;
  } else {
    sky.visible = true; scene.background = null; sea.material.uniforms.uDim.value = 1;
    u.sunPosition.value.copy(DAY.sun); dir.intensity = DAY.dir; dir.color.set('#fff1d6'); hemi.intensity = DAY.hemi; hemi.color.set('#dfefff');
    scene.fog.color.copy(DAY.fog); scene.fog.near = DAY.near; scene.fog.far = DAY.far; renderer.toneMappingExposure = DAY.exp;
  }
  sea.material.uniforms.uFogColor.value.copy(scene.fog.color);
  sea.material.uniforms.uFogNear.value = scene.fog.near; sea.material.uniforms.uFogFar.value = scene.fog.far;
}
enemies.ragdolls = ragdolls; ragdolls.max = quality().ragdolls;
initInput(renderer.domElement, hud.el);

renderer.compile(scene, camera);
renderer.compile(player.vmScene, player.vmCam);
$('#loadTxt').textContent = 'READY';
try { const b = JSON.parse(localStorage.getItem('htl_best') || 'null'); if (b) $('#bestRun').textContent = `BEST RUN: WAVE ${b.wave} · ${b.kills} KILLS`; } catch (_) {}
ragdolls.load(terrain); // physics streams in the background; deaths use a simple fall until it's ready
$('#deploy').disabled = false;
$('#mSettings').disabled = false; $('#mHow').disabled = false;

// ---------------- shooting ----------------
const _dir = new THREE.Vector3();
function falloff(def, dist) {
  const [n, f] = def.dmg, [r0, r1] = def.range;
  if (dist <= r0) return n; if (dist >= r1) return f;
  return n + (f - n) * (dist - r0) / (r1 - r0);
}
function muzzleWorld() {
  const v = player.vehicle; if (v && player.seat === 'gunner') { v.root.updateMatrixWorld(true); return v.mg.localToWorld(v.muzzleLocal.clone()); }
  return camera.localToWorld(new THREE.Vector3(0.11 * (1 - W.ads), -0.1 * (1 - W.ads) - 0.03, -0.7)); }

function shoot(def, spread) {
  const o = camera.position.clone();
  if (def.gl) {
    _dir.set((Math.random() - 0.5) * 2 * spread, (Math.random() - 0.5) * 2 * spread + 0.06, -1).normalize().applyQuaternion(camera.quaternion);
    boom.fireGL(camera.localToWorld(new THREE.Vector3(0.1 * (1 - W.ads), -0.06, -0.8)), _dir.clone());
    return;
  }
  if (def.javelin) {
    _dir.set(0, 0.25, -1).normalize().applyQuaternion(camera.quaternion);
    boom.fireJavelin(camera.localToWorld(new THREE.Vector3(0.15, 0.0, -1.0)), _dir.clone(), lock.locked ? lock.target : null);
    fx.puff(camera.localToWorld(new THREE.Vector3(0.2, 0, 1.2)), '#cfcac0', 1.0, 5, 1.0, 0.5, 2);
    if (lock.locked) hud.feed('MISSILE AWAY · TOP ATTACK', '#f2c14e');
    lock.target = null; lock.t = 0; lock.locked = false;
    return;
  }
  if (def.rocket) {
    _dir.set((Math.random() - 0.5) * 2 * spread, (Math.random() - 0.5) * 2 * spread, -1).normalize().applyQuaternion(camera.quaternion);
    boom.fireRocket(camera.localToWorld(new THREE.Vector3(0.12 * (1 - W.ads), -0.05, -1.0)), _dir.clone());
    fx.puff(camera.localToWorld(new THREE.Vector3(0.2, 0, 1.2)), '#cfcac0', 1.2, 6, 1.2, 0.5, 2); // backblast
    return;
  }
  const pellets = def.pellets || 1;
  let anyHit = false, anyKill = false, anyHead = false;
  for (let k = 0; k < pellets; k++) {
    // shotgun: even cone; others: random within spread
    const a = Math.random() * Math.PI * 2, r = (pellets > 1 ? Math.sqrt(Math.random()) : Math.random()) * spread;
    _dir.set(Math.cos(a) * r, Math.sin(a) * r, -1).normalize().applyQuaternion(camera.quaternion);
    const d = _dir.clone();
    const ht = rayTerrain(o, d, 450);
    const maxT = ht ? ht.dist : 450;
    let end = ht ? ht.point : o.clone().addScaledVector(d, 300);
    const skip = new Set();
    let pierceLeft = def.pierce || 1, dmgMul = 1, from = o.clone(), travelled = 0;
    while (pierceLeft-- > 0) {
      const he = enemies.raycast(from, d, skip);
      if (!he || travelled + he.t > maxT) break;
      travelled += he.t;
      const hitP = from.clone().addScaledVector(d, he.t);
      let dmg = falloff(def, travelled) * dmgMul;
      if (he.kind === 'raider' && he.head) dmg *= def.head;
      const res = enemies.damage(he, dmg, d);
      fx.impact(hitP, he.kind === 'raider' ? 'blood' : 'boat');
      anyHit = true; anyKill ||= !!res.kill; anyHead ||= !!(he.head && he.kind === 'raider');
      end = hitP;
      if (he.kind !== 'raider') break;           // boats stop bullets
      skip.add(he.ref); from = hitP.clone().addScaledVector(d, 0.05); dmgMul *= 0.75;
    }
    if (end === (ht && ht.point)) { fx.impact(end, ht.kind); if (ht.kind === 'ground' && Math.random() < 0.6) fx.decal(end); }
    if (k === 0 || Math.random() < 0.25) if (Math.random() < (def.tracer ?? 0.5)) fx.tracer(muzzleWorld(), end);
  }
  if (anyHit) hud.hit(anyKill, anyHead);
}
// ---------------- melee ----------------
function meleeTarget(range, cone) {
  const f = player.forward; f.y = 0; f.normalize();
  const p = player.pos, c = new THREE.Vector3();
  let best = null, bd = 1e9;
  for (const r of enemies.raiders) {
    if (r.state !== 'run' && r.state !== 'boat' && r.state !== 'fight') continue;
    r.obj.getWorldPosition(c);
    const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
    if (d > range || Math.abs(c.y - p.y) > 2.5) continue;
    if ((dx * f.x + dz * f.z) / (d || 1) < Math.cos(cone) && d > 0.8) continue;
    if (d < bd) { bd = d; best = { r, dir: new THREE.Vector3(dx, 0, dz).normalize(), d }; }
  }
  return best;
}
function melee(phase, m) {
  if (phase === 'start') {
    const t = meleeTarget(m.lunge, 0.6);
    if (t && t.d > 1.6) player.lunge = { dir: t.dir, t: Math.min(0.22, (t.d - 1.2) / 13) };
    return;
  }
  const t = meleeTarget(m.range, 0.95);
  if (!t) return;
  const fling = t.dir.clone().multiplyScalar(m.fling + 1).setY(m.fling * 0.5 + 1);
  const res = enemies.damage({ kind: 'raider', ref: t.r, head: false }, m.dmg, t.dir, 'melee');
  if (res.kill && t.r.ragdoll) ragdolls.push(t.r.ragdoll, fling.clone().multiplyScalar(m.fling > 2 ? 1 : 0.5));
  else if (res.kill && m.fling > 2) { t.r.fling = fling; t.r.spinAxis = new THREE.Vector3(Math.random() - 0.5, 0.3, Math.random() - 0.5).normalize(); t.r.spinV = 6; }
  const c = new THREE.Vector3(); t.r.obj.getWorldPosition(c); c.y += 1.2;
  fx.impact(c, 'blood'); fx.impact(c, 'blood');
  SFX.sfxMeleeHit(m.dmg > 150); player.shake = Math.max(player.shake, 0.25);
  hud.hit(res.kill, false); if (res.kill) hud.feed('MELEE KILL', '#ff9a5a');
}

// ---------------- player damage ----------------
let deaths = 0, kiaT = 0, heartT = 0;
const indicators = [];
for (let i = 0; i < 6; i++) { const e = document.createElement('div'); e.className = 'hitind'; $('#hud').appendChild(e); indicators.push({ e, life: 0, from: new THREE.Vector3() }); }
let indI = 0;
enemies.hooks = {
  playerAlive: () => player.alive,
  fireRocket(from, dir) { boom.fireRocket(from, dir, { hostile: true }); },
  hitPlayer(dmg, from, melee) {
    const v = player.vehicle;
    if (v && !melee) { vehicles.damage(v, dmg); dmg *= player.seat === 'gunner' ? v.T.protectGun : v.T.protect; }
    if (!player.damage(dmg, melee)) return;
    SFX.sfxHurt(melee);
    const ind = indicators[indI++ % indicators.length]; ind.life = 1.4; ind.from.copy(from);
    if (!player.alive) {
      if (player.vehicle) vehicles.exit();
      deaths++; kiaT = 5; SFX.sfxDown(); input.fire = false; input.ads = false;
      $('#kia').style.display = 'flex';
    }
  },
};
function updateDamageHud(dt) {
  const hurt = 1 - player.hp / 100;
  const pulse = player.hp < 35 ? 0.15 * Math.sin(performance.now() / 180) : 0;
  $('#dmg').style.boxShadow = `inset 0 0 ${120 + hurt * 160}px rgba(150,0,0,${Math.min(0.92, hurt * 0.95 + pulse)})`;
  $('#dmg').style.background = hurt > 0.45 ? `radial-gradient(ellipse at center, transparent 45%, rgba(110,0,0,${(hurt - 0.45) * 0.7}) 100%)` : 'none';
  if (player.alive && player.hp < 35) { heartT -= dt; if (heartT <= 0) { SFX.sfxHeartbeat(); heartT = 0.85; } }
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw), rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  for (const ind of indicators) {
    if (ind.life <= 0) { ind.e.style.opacity = 0; continue; }
    ind.life -= dt;
    const dx = ind.from.x - player.pos.x, dz = ind.from.z - player.pos.z;
    const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
    ind.e.style.transform = `translate(-50%,-50%) rotate(${ang}rad) translateY(-${Math.min(innerWidth, innerHeight) * 0.22}px)`;
    ind.e.style.opacity = Math.min(1, ind.life);
  }
  if (!player.alive) {
    kiaT -= dt; $('#kiaT').textContent = Math.max(0, Math.ceil(kiaT));
    if (kiaT <= 0) {
      // redeploy on the road just in front of the barrier, facing the sea
      player.respawn(0, FENCE_Z - 4); $('#kia').style.display = 'none';
      hud.feed('REDEPLOYED', '#9fe07a');
    }
  }
}

// ---------------- javelin lock-on ----------------
const lock = { target: null, t: 0, locked: false, beepT: 0 };
const lockEl = $('#lock'), _v = new THREE.Vector3();
function updateLock(dt) {
  const d = W.def;
  if (!d.javelin || W.ads < 0.9) { lock.target = null; lock.t = 0; lock.locked = false; lockEl.style.display = 'none'; return; }
  const f = player.forward;
  let best = null, ba = 0.09;
  for (const b of enemies.boats) {
    if (b.state === 'sinking' || b.state === 'sunk') continue;
    _v.copy(b.pos).setY(0.6).sub(camera.position); const dist = _v.length(); if (dist > 380) continue;
    const ang = Math.acos(Math.min(1, _v.normalize().dot(f)));
    if (ang < ba) { ba = ang; best = b; }
  }
  if (best !== lock.target) { lock.target = best; lock.t = 0; lock.locked = false; }
  if (best) lock.t += dt;
  const was = lock.locked; lock.locked = lock.t > 1.3;
  if (lock.locked && !was) hud.feed('TARGET LOCKED', '#ff5a4a');
  lock.beepT -= dt;
  if (best && lock.beepT <= 0) { SFX.sfxLock(lock.locked); lock.beepT = lock.locked ? 0.12 : 0.35; }
  if (best) {
    _v.copy(best.pos).setY(0.8).project(camera);
    lockEl.style.display = 'block';
    lockEl.style.left = ((_v.x + 1) / 2 * innerWidth) + 'px'; lockEl.style.top = ((1 - _v.y) / 2 * innerHeight) + 'px';
    lockEl.className = lock.locked ? 'locked' : 'locking';
    const s = lock.locked ? 46 : 90 - Math.min(1, lock.t / 1.3) * 44; lockEl.style.width = lockEl.style.height = s + 'px';
  } else lockEl.style.display = 'none';
}

function throwGrenade() {
  const f = player.forward; f.y += 0.18; f.normalize();
  boom.throwGrenade(camera.localToWorld(new THREE.Vector3(-0.2, -0.1, -0.5)), f, player.vel);
}

// ---------------- economy ----------------
const eco = { cash: 500, owned: new Set(['m4', 'm1911', 'knife']), earned: 0 };
function award(n, label) {
  eco.cash += n; eco.earned += n; $('#cash').textContent = '$' + eco.cash.toLocaleString();
  hud.pts(`+$${n}${label ? ' ' + label : ''}`);
}
function spend(n) { if (eco.cash < n) { SFX.sfxDeny(); return false; } eco.cash -= n; $('#cash').textContent = '$' + eco.cash.toLocaleString(); SFX.sfxCash(); return true; }
enemies.hooks.onKill = (r, { head, src, type }) => {
  if (src === 'ally') return;   // no cash for your squad's kills
  let n = 100, tags = [];
  if (head) { n += 50; tags.push('HEADSHOT'); }
  if (src === 'melee') { n += 50; tags.push('MELEE'); }
  if (src === 'explosive') n += 25;
  if (src === 'vehicle') { n += 50; tags.push('ROADKILL'); }
  if (type === 'gunman') n += 50; else if (type === 'rusher') n += 25;
  award(n, tags.join(' '));
};
enemies.hooks.onBoat = () => award(250, 'BOAT');
enemies.hooks.waveStart = w => { setNight(w % 4 === 0); SFX.sfxSiren(); waveTips(w); };

// ---------------- intermission ----------------
let interT = 0, inIntermission = false;
const INTER = 30;
enemies.hooks.waveCleared = (wave, st) => {
  const bonus = 400 + wave * 100, perfect = st.breaches === 0 ? 500 : 0;
  award(bonus + perfect, 'WAVE CLEAR');
  squad.healAll();
  SFX.sfxWaveClear();
  hud.banner(`WAVE ${wave} CLEARED`, `${st.kills} kills · ${st.breaches} breached${perfect ? ' · PERFECT DEFENCE +$500' : ''}`);
  inIntermission = true; interT = INTER; $('#inter').style.display = 'block';
  if (wave === 1) tip('Spend cash in the SHOP between waves: armour plates, gear, and 33 weapons. Weapons you buy stay yours.');
};
function readyUp() {
  if (!inIntermission) return;
  inIntermission = false; $('#inter').style.display = 'none'; enemies.startWave();
}
$('#interReady').addEventListener('click', readyUp);
$('#interShop').addEventListener('click', () => openShop());

// ---------------- shop (armory crates during a wave, anywhere between waves) ----------------
let menuOpen = false, nearCrate = null;
const SHOP_TABS = ['EQUIPMENT', 'SQUAD', 'GEAR', ...CATEGORIES];
let armTab = 'EQUIPMENT';
const EQUIP = [
  { id: 'plate', name: 'ARMOR PLATE', desc: 'Soaks 50 damage before your health. Carry up to 3.', price: 400,
    can: () => player.armor < player.maxArmor, buy: () => { player.armor = Math.min(player.maxArmor, player.armor + 50); SFX.sfxPlateIn(); }, stat: () => `${Math.ceil(player.armor / 50)} / 3 PLATES` },
  { id: 'nades', name: 'FRAG GRENADES ×2', desc: 'Two more frags (carry up to 4).', price: 300,
    can: () => W.grenades < 4, buy: () => { W.grenades = Math.min(4, W.grenades + 2); }, stat: () => `${W.grenades} / 4 CARRIED` },
  { id: 'ammo', name: 'FULL AMMO', desc: 'Max reserve ammo for every weapon you carry, right now.', price: 250,
    can: () => true, buy: () => { W.refill(false); }, stat: () => 'ALL SLOTS' },
  { id: 'heal', name: 'FIELD DRESSING', desc: 'Instantly restore full health.', price: 150,
    can: () => player.hp < 100, buy: () => { player.hp = 100; }, stat: () => `${Math.round(player.hp)} HP` },
];
function buildArmory() {
  $('#shopCash').textContent = '$' + eco.cash.toLocaleString();
  const tabs = $('#armTabs'); tabs.innerHTML = '';
  for (const c of SHOP_TABS) {
    const b = document.createElement('button'); b.className = 'atab' + (c === armTab ? ' on' : ''); b.textContent = c === 'ASSAULT RIFLE' ? 'ASSAULT' : c;
    b.addEventListener('click', () => { armTab = c; buildArmory(); }); tabs.appendChild(b);
  }
  const grid = $('#armGrid'); grid.innerHTML = '';
  const bar = (v, max) => `<i style="width:${Math.round(Math.max(0.04, Math.min(1, v / max)) * 100)}%"></i>`;
  if (armTab === 'GEAR') {
    for (const k of GEAR_ORDER) {
      const gdef = GEAR[k], ok = gear.canBuy(k), afford = eco.cash >= gdef.price;
      const placed = gear.count(k);
      const card = document.createElement('button');
      card.className = 'wcard' + (!ok ? ' maxed' : !afford ? ' poor' : '');
      card.innerHTML = `<div class="wt">${gdef.persist ? 'PLACEABLE · STAYS ALL GAME' : k === 'uav' ? 'CALL-IN' : k === 'flare' ? 'THROWABLE' : 'PLACEABLE'}</div><div class="wn">${gdef.name}</div><div class="desc">${gdef.desc}</div>
        <div class="desc"><b>${gear.inv[k]} IN PACK${placed ? ' · ' + placed + ' DEPLOYED' : ''} · MAX ${gdef.max}</b></div><div class="price">${ok ? '$' + gdef.price : 'MAX'}</div>`;
      card.addEventListener('click', () => { if (!gear.canBuy(k)) { SFX.sfxDeny(); return; } if (spend(gdef.price)) { gear.give(k); hud.feed(`${gdef.name} ADDED TO PACK`, '#9fe07a'); } buildArmory(); });
      grid.appendChild(card);
    }
    return;
  }
  if (armTab === 'SQUAD') {
    for (const [key, post] of Object.entries(POSTS)) for (const [type, T] of Object.entries(RECRUITS)) {
      const card = document.createElement('button');
      card.className = 'wcard' + (squad.full ? ' maxed' : eco.cash < T.price ? ' poor' : '');
      card.innerHTML = `<div class="wt">SQUAD ${squad.size} / ${SQUAD_MAX}</div><div class="wn">${T.name}</div>
        <div class="desc">${T.desc}</div>
        <div class="desc"><b>${post.label}</b></div><div class="price">${squad.full ? 'SQUAD FULL' : '$' + T.price.toLocaleString()}</div>`;
      card.addEventListener('click', () => {
        if (squad.full) { SFX.sfxDeny(); return; }
        if (spend(T.price)) { squad.hire(type, key); hud.feed(`${T.name} HIRED · ${post.label}`, '#9fe07a'); tip('Your squad show green tags. If one goes down, get to him and press E (USE on touch) within 20 seconds.'); }
        buildArmory();
      });
      grid.appendChild(card);
    }
    return;
  }
  if (armTab === 'EQUIPMENT') {
    for (const e of EQUIP) {
      const card = document.createElement('button');
      const ok = e.can(), afford = eco.cash >= e.price;
      card.className = 'wcard' + (!ok ? ' maxed' : !afford ? ' poor' : '');
      card.innerHTML = `<div class="wt">EQUIPMENT</div><div class="wn">${e.name}</div><div class="desc">${e.desc}</div>
        <div class="desc"><b>${e.stat()}</b></div><div class="price">${ok ? '$' + e.price : 'MAX'}</div>`;
      card.addEventListener('click', () => { if (!e.can()) { SFX.sfxDeny(); return; } if (spend(e.price)) { e.buy(); hud.feed(`${e.name} BOUGHT`, '#9fe07a'); } buildArmory(); });
      grid.appendChild(card);
    }
    return;
  }
  for (const id of WEAPON_ORDER) {
    const d = WEAPONS[id];
    if (d.cat !== armTab) continue;
    const owned = eco.owned.has(id), carried = W.slots.includes(id);
    const priceTag = carried ? (W.slots[W.cur] === id ? 'IN HAND' : 'CARRIED') : owned ? 'OWNED · FREE' : '$' + d.price.toLocaleString();
    const card = document.createElement('button');
    card.className = 'wcard' + (carried ? ' own' : '') + (!owned && eco.cash < d.price ? ' poor' : '');
    if (d.melee) {
      card.innerHTML = `<div class="wt">MELEE · SLOT 3</div><div class="wn">${d.name}</div>
        <div class="st"><span>DAMAGE</span><b>${bar(d.melee.dmg, 220)}</b></div>
        <div class="st"><span>SPEED</span><b>${bar(1 / d.melee.time, 2.4)}</b></div>
        <div class="st"><span>REACH</span><b>${bar(d.melee.range - 1.5, 1.4)}</b></div>
        <div class="st"><span>MOBILITY</span><b>${bar(d.move - 0.6, 0.55)}</b></div>
        <div class="price">${priceTag}</div>`;
    } else {
      const dps = d.rocket ? 400 : d.dmg[0] * (d.pellets || 1);
      card.innerHTML = `<div class="wt">${fireMode(d)} · ${d.slot === 0 ? 'PRIMARY' : 'SECONDARY'}</div><div class="wn">${d.name}</div>
        <div class="st"><span>DAMAGE</span><b>${bar(d.gl ? 230 : d.javelin ? 700 : dps, d.rocket || d.gl || d.javelin ? 700 : 260)}</b></div>
        <div class="st"><span>FIRE RATE</span><b>${bar(d.rpm, 800)}</b></div>
        <div class="st"><span>RANGE</span><b>${bar(d.rocket || d.javelin ? 380 : d.gl ? 200 : d.range[1], 400)}</b></div>
        <div class="st"><span>MOBILITY</span><b>${bar(d.move - 0.6, 0.4)}</b></div>
        <div class="price">${priceTag}</div>`;
    }
    card.addEventListener('click', () => pick(id));
    grid.appendChild(card);
  }
}
async function pick(id) {
  const d = WEAPONS[id];
  if (W.slots.includes(id)) { closeArmory(); W.swap(d.slot); return; }
  if (!eco.owned.has(id)) { if (!spend(d.price)) { hud.feed('NOT ENOUGH CASH', '#ff5a4a'); return; } eco.owned.add(id); }
  $('#armGrid').style.opacity = 0.5;
  try { await W.give(id); } catch (e) { hud.feed('COULD NOT LOAD ' + d.name, '#ff5a4a'); }
  $('#armGrid').style.opacity = 1;
  SFX.sfxPickup(); hud.feed(`${d.name} EQUIPPED`, '#f2c14e'); closeArmory();
}
function openShop() {
  if (!player.alive) return;
  menuOpen = true; input.fire = false; input.ads = false; buildArmory();
  $('#armory').style.display = 'flex'; document.exitPointerLock?.();
}
const openArmory = openShop;
function closeArmory() {
  $('#armory').style.display = 'none'; menuOpen = false;
  if (!isTouch) { try { renderer.domElement.requestPointerLock()?.catch?.(() => {}); } catch (_) {} }
}
$('#armClose').addEventListener('click', closeArmory);
$('#bPause').addEventListener('click', () => { if (!running) return; paused = true; input.fire = false; input.ads = false; $('#pause').style.display = 'flex'; });
function useCrate() {
  if (!nearCrate) return;
  if (nearCrate.type === 'ammo') { W.refill(); SFX.sfxPickup(); hud.feed('AMMO REFILLED', '#9fe07a'); }
  else openShop();
}
addEventListener('keydown', e => {
  if (!running || menuOpen) return;
  if (e.code === 'KeyB' && inIntermission) openShop();
  if ((e.code === 'Enter' || e.code === 'KeyN') && inIntermission) readyUp();
});

// ---------------- vehicles ----------------
function driveFrame(dt) {
  pollKeys();
  const v = player.vehicle;
  player.invuln = Math.max(0, player.invuln - dt);
  if (performance.now() / 1000 - player.lastHit > 4 && player.hp < 100) player.hp = Math.min(100, player.hp + 32 * dt);
  for (const id in W.vms) W.vms[id].root.visible = false;
  if (player.seat === 'gunner') {
    vehicles.fireCd -= dt;
    if (input.fire && vehicles.canFire()) {
      vehicles.fired(); SFX.sfxShot('dmr'); player.shake = Math.max(player.shake, 0.12);
      shoot(MG50, 0.007);
      fx.puff(muzzleWorld(), '#ffc060', 0.5, 1, 0.05, 0, 0, { fire: true, grow: 0.3 });
    }
  }
  vehicles.camera(camera, dt, input.look);
  input.look.x = input.look.y = 0;
  player.shake *= 1 - Math.min(1, dt * 8);
  if (player.shake > 0.02) { camera.rotation.x += (Math.random() - 0.5) * player.shake * 0.02; camera.rotation.y += (Math.random() - 0.5) * player.shake * 0.02; }
}
function updateVehHud() {
  const v = player.vehicle, el = $('#vehHud');
  if (!v) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  $('#vehName').textContent = v.T.name + (player.seat === 'gunner' ? ' · .50 CAL' : '');
  $('#vehSpeed').textContent = player.seat === 'gunner' ? '' : Math.round(Math.abs(v.speed) * 3.6) + ' km/h';
  $('#vehHp i').style.width = Math.max(0, v.hp / v.T.hp * 100) + '%';
  $('#vehHeat').style.display = player.seat === 'gunner' ? 'block' : 'none';
  $('#vehHeat i').style.width = vehicles.heat * 100 + '%';
  $('#vehHeat i').style.background = vehicles.overheat > 0 ? '#ff3b2f' : vehicles.heat > 0.7 ? '#ff9a3a' : '#f2c14e';
}
boom.onHostile = (dmg, pos) => enemies.hooks.hitPlayer(dmg, pos, false);

// ---------------- gear bar ----------------
let gearSel = 0, gearSig = '';
function gearTypesHeld() { return GEAR_ORDER.filter(k => gear.inv[k] > 0); }
function buildGearBar() {
  const held = gearTypesHeld();
  const sig = held.map(k => k + gear.inv[k]).join() + '|' + gearSel;
  if (sig === gearSig) return; gearSig = sig;
  const bar = $('#gearBar'); bar.innerHTML = '';
  if (gearSel >= held.length) gearSel = 0;
  held.forEach((k, i) => {
    const b = document.createElement('button'); b.className = 'gb' + (!isTouch && i === gearSel ? ' sel' : '');
    b.innerHTML = `${GEAR[k].short}<b>${gear.inv[k]}</b>`;
    b.addEventListener('touchstart', ev => { ev.preventDefault(); ev.stopPropagation(); gear.deploy(k); }, { passive: false });
    b.addEventListener('click', () => gear.deploy(k));
    bar.appendChild(b);
  });
  $('#gearHint').style.display = !isTouch && held.length ? 'block' : 'none';
}
addEventListener('keydown', e => {
  if (!running || menuOpen || paused) return;
  const held = gearTypesHeld();
  if (e.code === 'KeyT' && held.length) { gearSel = (gearSel + 1) % held.length; }
  if (e.code === 'KeyZ' && held.length) gear.deploy(held[gearSel % held.length]);
});

// ---------------- settings / how-to / tips ----------------
let settingsFrom = 'menu';
function openSettings(from) {
  settingsFrom = from;
  const el = $('#settings'); el.style.display = 'flex';
  const q = $('#sQuality'); q.innerHTML = Object.entries(QUALITY).map(([k, v]) => `<option value="${k}" ${settings.quality === k ? 'selected' : ''}>${v.label}</option>`).join('');
  $('#sSens').value = settings.sens; $('#sAds').value = settings.adsSens; $('#sFov').value = settings.fov; $('#sVol').value = settings.volume;
  $('#sInvert').checked = settings.invert; $('#sFps').checked = settings.fps; refreshSettingLabels();
}
function refreshSettingLabels() {
  $('#vSens').textContent = (+settings.sens).toFixed(2) + '×'; $('#vAds').textContent = (+settings.adsSens).toFixed(2) + '×';
  $('#vFov').textContent = settings.fov + '°'; $('#vVol').textContent = Math.round(settings.volume * 100) + '%';
}
function applySettings() {
  SFX.setVolume(settings.volume);
  $('#fps').style.display = settings.fps ? 'block' : 'none';
  const q = quality();
  MAX_PR = Math.min(devicePixelRatio, q.pr); pixelRatio = MAX_PR; renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight);
  if (renderer.shadowMap.enabled !== q.shadows) { renderer.shadowMap.enabled = q.shadows; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); }); }
  if (dir.shadow.mapSize.x !== q.shadowSize) { dir.shadow.mapSize.set(q.shadowSize, q.shadowSize); dir.shadow.map?.dispose(); dir.shadow.map = null; }
  ragdolls.max = q.ragdolls;
}
for (const [id, key, num] of [['#sSens', 'sens', 1], ['#sAds', 'adsSens', 1], ['#sFov', 'fov', 1], ['#sVol', 'volume', 1]])
  $(id).addEventListener('input', e => { settings[key] = num ? +e.target.value : e.target.value; refreshSettingLabels(); saveSettings(); applySettings(); });
$('#sQuality').addEventListener('change', e => { settings.quality = e.target.value; saveSettings(); applySettings(); });
$('#sInvert').addEventListener('change', e => { settings.invert = e.target.checked; saveSettings(); });
$('#sFps').addEventListener('change', e => { settings.fps = e.target.checked; saveSettings(); applySettings(); });
$('#sBack').addEventListener('click', () => { $('#settings').style.display = 'none'; });
$('#sReset').addEventListener('click', () => { Object.assign(settings, { sens: 1, adsSens: 1, invert: false, fov: 75, volume: 0.8, fps: false }); saveSettings(); applySettings(); openSettings(settingsFrom); });
$('#mSettings').addEventListener('click', () => openSettings('menu'));
$('#mHow').addEventListener('click', () => { $('#howto').style.display = 'flex'; });
$('#hBack').addEventListener('click', () => { $('#howto').style.display = 'none'; });
applySettings();

// first-run tips (each shown once per device)
let seenTips = {}; try { seenTips = JSON.parse(localStorage.getItem('htl_tips') || '{}'); } catch (_) {}
function tip(text) {
  if (seenTips[text]) return; seenTips[text] = 1; try { localStorage.setItem('htl_tips', JSON.stringify(seenTips)); } catch (_) {}
  const el = $('#tip'); el.textContent = 'TIP · ' + text; el.classList.add('show'); clearTimeout(tip._t); tip._t = setTimeout(() => el.classList.remove('show'), 7000);
}
function waveTips(w) {
  if (w === 1) setTimeout(() => tip('Sink boats before they land: shoot the hull, or the outboard engine to stall them.'), 4000);
  if (w === 2) setTimeout(() => tip('A quad bike and a technical with a .50 cal wait at the motor pool behind the dunes.'), 5000);
  if (w === 3) setTimeout(() => tip('RPG gunners target vehicles first. Keep moving or fight on foot.'), 5000);
  if (w === 4) setTimeout(() => tip('Night wave: throw flares and buy searchlights so you can see the raiders.'), 4000);
}

// ---------------- game flow ----------------
let running = false, paused = false;
async function deploy() {
  SFX.initAudio();
  try { if (isTouch && !document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch (_) {}
  try { await screen.orientation?.lock?.('landscape'); } catch (_) {}
  if (!isTouch) { try { await renderer.domElement.requestPointerLock(); } catch (_) {} }
  $('#loading').style.display = 'none'; hud.el.classList.remove('hidden');
  if (!running) { running = true; setTimeout(() => enemies.startWave(), 1500); }
  paused = false; $('#pause').style.display = 'none';
}
$('#deploy').addEventListener('click', deploy);
$('#resume').addEventListener('click', deploy);
$('#pSettings').addEventListener('click', () => openSettings('pause'));
$('#pQuit').addEventListener('click', () => location.reload());
$('#again').addEventListener('click', () => location.reload());
document.addEventListener('pointerlockchange', () => {
  if (!isTouch && running && !menuOpen && document.pointerLockElement !== renderer.domElement) {
    paused = true; input.fire = false; input.ads = false; $('#pause').style.display = 'flex';
  }
});
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  player.vmCam.aspect = camera.aspect; player.vmCam.updateProjectionMatrix();
});
dispatchEvent(new Event('resize'));

// ---------------- compass ----------------
const compass = $('#compass');
const ticks = [];
for (let a = 0; a < 360; a += 15) {
  const t = document.createElement('div'); t.className = 'tick';
  t.textContent = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[a] ?? (a % 45 === 0 ? a : '·');
  compass.appendChild(t); ticks.push({ el: t, a });
}
const marks = [], marks2 = [];
function updateCompass() {
  const hdg = (-player.yaw * 180 / Math.PI % 360 + 360) % 360, Wd = compass.clientWidth, span = 120;
  for (const t of ticks) {
    const d = ((t.a - hdg + 540) % 360) - 180;
    t.el.style.display = Math.abs(d) > span / 2 ? 'none' : ''; t.el.style.left = (Wd / 2 + d / span * Wd) + 'px';
  }
  const cs = enemies.contacts();
  while (marks.length < cs.length) { const m = document.createElement('div'); m.className = 'mk'; compass.appendChild(m); marks.push(m); }
  const ss = enemies.shooters();
  while (marks2.length < ss.length) { const m = document.createElement('div'); m.className = 'mk2'; compass.appendChild(m); marks2.push(m); }
  marks2.forEach((m, i) => {
    if (i >= ss.length) { m.style.display = 'none'; return; }
    const p = ss[i], ang = Math.atan2(p.x - player.pos.x, -(p.z - player.pos.z)) * 180 / Math.PI;
    const d = ((ang - hdg + 540) % 360) - 180;
    m.style.display = Math.abs(d) > span / 2 ? 'none' : ''; m.style.left = (Wd / 2 + d / span * Wd) + 'px';
  });
  marks.forEach((m, i) => {
    if (i >= cs.length) { m.style.display = 'none'; return; }
    const p = cs[i], ang = Math.atan2(p.x - player.pos.x, -(p.z - player.pos.z)) * 180 / Math.PI;
    const d = ((ang - hdg + 540) % 360) - 180;
    m.style.display = Math.abs(d) > span / 2 ? 'none' : ''; m.style.left = (Wd / 2 + d / span * Wd) + 'px';
  });
}

// ---------------- loop ----------------
const clock = new THREE.Timer(); clock.connect?.(document);
let t = 0, fpsAcc = 0, fpsN = 0, fpsShowT = 0, fpsShowN = 0;
const xh = { t: $('#xh .t'), b: $('#xh .b'), l: $('#xh .l'), r: $('#xh .r'), root: $('#xh') };
const hudEls = { mag: $('#ammo .mag'), res: $('#ammo .res'), wpn: $('#ammo .wpn'), ammo: $('#ammo'), nades: $('#nades'), reload: $('#reloadMsg'),
  scope: $('#scope'), prompt: $('#prompt'), use: $('#bUse'), swap: $('#bSwap') };
let lastW = '';
const mmCanvas = $('#minimap'), mmCtx = mmCanvas.getContext('2d'); let mmT = 0;
mmCanvas.width = mmCanvas.height = isTouch ? 120 : 160;
const armorSeg = [...document.querySelectorAll('#armorBar i')];
function frame() {
  requestAnimationFrame(frame);
  clock.update(); const dt = Math.min(0.05, clock.getDelta());
  if (running && !paused && !menuOpen) {
    t += dt;
    if (player.vehicle) driveFrame(dt);
    else player.update(dt, { shoot, throwGrenade, melee });
    vehicles.update(dt, t, input);
    updateLock(dt);
    const eng = enemies.update(dt, t, player);
    squad.update(dt);
    updateDamageHud(dt);
    boom.update(dt, t);
    ragdolls.update(dt, t);
    SFX.updateAmbience(t, eng, night, dt);
    gear.update(dt, t);
    buildGearBar();
    if ((mmT -= dt) <= 0) { mmT = 0.1; gear.drawMinimap(mmCtx, mmCanvas.width, crates); }
    torch.intensity = night && player.alive ? 140 : 0;
    if (torch.intensity) { torch.position.copy(camera.position).add(new THREE.Vector3(0, -0.15, 0)); torch.target.position.copy(camera.position).addScaledVector(player.forward, 10); }
    // crates
    nearCrate = null;
    if (!player.vehicle) for (const c of crates) if (Math.hypot(c.x - player.pos.x, c.z - player.pos.z) < 2.4) { nearCrate = c; break; }
    const nearDown = !player.vehicle && player.alive ? squad.reviveTarget(player.pos) : null;
    if (nearDown) nearCrate = null;   // reviving comes first
    const nearVeh = !player.vehicle && !nearCrate && !nearDown && player.alive ? vehicles.nearest(player.pos) : null;
    if (input.use) {
      input.use = false;
      if (player.vehicle) vehicles.exit();
      else if (nearDown) nearDown.revive();
      else if (nearCrate) useCrate();
      else if (nearVeh) vehicles.enter(nearVeh, 'driver');
    }
    if (input.seat) { input.seat = false; if (player.vehicle) vehicles.switchSeat(); else if (nearVeh && nearVeh.type === 'truck') vehicles.enter(nearVeh, 'gunner'); }
    const label = nearDown ? 'REVIVE' : nearCrate ? (nearCrate.type === 'ammo' ? 'REFILL AMMO' : 'ARMORY') : nearVeh ? `DRIVE ${nearVeh.T.name}` : player.vehicle ? 'EXIT' : '';
    hudEls.prompt.textContent = isTouch || player.vehicle ? '' : nearDown ? `[E] REVIVE ${nearDown.T.name}` : nearCrate ? `[E] ${label}` : nearVeh ? `[E] DRIVE ${nearVeh.T.name}${nearVeh.type === 'truck' ? ' · [X] MAN THE .50 CAL' : ''}` : '';
    hudEls.use.style.display = (nearDown || nearCrate || nearVeh || player.vehicle) && isTouch ? 'flex' : 'none'; hudEls.use.textContent = label;
    $('#bSeat').style.display = isTouch && ((player.vehicle && player.vehicle.type === 'truck') || (nearVeh && nearVeh.type === 'truck')) ? 'flex' : 'none';
    $('#bSeat').textContent = player.vehicle ? (player.seat === 'gunner' ? 'DRIVE' : 'GUNNER') : '.50 CAL';
    updateVehHud();
    // HUD
    const d = W.def, a = W.a;
    hudEls.mag.textContent = d.melee ? '—' : a.mag; hudEls.res.textContent = d.melee ? '' : '/ ' + a.reserve;
    if (lastW !== W.weaponId + W.slots.join()) {
      lastW = W.weaponId + W.slots.join();
      hudEls.wpn.textContent = `${d.name} · ${fireMode(d)}`;
      hudEls.swap.textContent = WEAPONS[W.slots[W.cur === 0 ? 1 : 0]].name;
      $('#bMelee').textContent = W.cur === 2 ? 'GUN' : WEAPONS[W.slots[2]].name.split(' ').pop();
      hudEls.scope.className = d.scope === 'dmr' || d.scope === 'clu' ? d.scope : '';
    }
    hudEls.nades.textContent = '● '.repeat(W.grenades).trim() || '—';
    for (let k = 0; k < 3; k++) armorSeg[k].style.width = Math.max(0, Math.min(1, (player.armor - k * 50) / 50)) * 100 + '%';
    $('#armorBar').style.display = player.armor > 0 ? 'flex' : 'none';
    if (player.plateBroke) { player.plateBroke = false; SFX.sfxPlateBreak(); hud.feed('ARMOR BROKEN', '#7fb6ff'); }
    if (inIntermission) {
      interT -= dt; $('#interT').textContent = Math.max(0, Math.ceil(interT));
      if (interT <= 0) readyUp();
    }

    hudEls.ammo.classList.toggle('low', !d.melee && a.mag <= Math.ceil(d.mag * 0.25));
    hudEls.reload.style.display = W.state === 'reload' || W.state === 'reloadShell' ? 'block' : 'none';
    hudEls.scope.style.display = W.scoped ? 'block' : 'none';
    const base = d.pellets ? 26 : d.melee ? 3 : 7;
    const gap = base + (W.spread * 22 + player.speed * 2.2) * (1 - W.ads);
    xh.t.style.top = -(gap + 9) + 'px'; xh.b.style.top = gap + 'px'; xh.l.style.left = -(gap + 9) + 'px'; xh.r.style.left = gap + 'px';
    xh.root.style.opacity = player.vehicle ? (player.seat === 'gunner' ? 1 : 0) : W.ads > 0.6 || player.sprinting || W.state === 'swapOut' ? 0 : 1;
    updateCompass();
    $('#squadStat').textContent = squad.status();
    // adaptive resolution on phones
    fpsAcc += dt; fpsN++; fpsShowN++;
    if ((fpsShowT += dt) > 0.5) { if (settings.fps) $('#fps').textContent = Math.round(fpsShowN / fpsShowT) + ' FPS'; fpsShowN = 0; fpsShowT = 0; }
    if (fpsAcc > 2) {
      const fps = fpsN / fpsAcc; fpsAcc = fpsN = 0;
      if (fps < 40 && pixelRatio > 0.8) { pixelRatio -= 0.15; renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight); }
      else if (fps > 57 && pixelRatio < MAX_PR) { pixelRatio = Math.min(MAX_PR, pixelRatio + 0.1); renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight); }
    }
  } else if (!running) {
    t += dt;
    camera.position.set(Math.sin(t * 0.05) * 40, 9, 34); camera.rotation.set(-0.12, Math.sin(t * 0.05) * 0.3, 0);
    enemies.update(dt, t, camera.position);
    ragdolls.update(dt, t);
  }
  fx.update(dt);
  sea.material.uniforms.uTime.value = t;
  followShadow(dir, sun, camera.position);
  renderer.clear();
  squad.drawTags(camera, running && !menuOpen && player.alive);
  renderer.render(scene, camera);
  if (running && !W.scoped) { renderer.clearDepth(); renderer.render(player.vmScene, player.vmCam); }
}
frame();

// test hooks (used by automated screenshots)
window.__game = { squad, vehicles, gear, setNight, eco, readyUp, openShop, interRef: () => ({ inIntermission, interT }), ragdolls, deathsRef: () => deaths, player, enemies, camera, input, scene, deploy, hud, W, boom, crates, openArmory, lock, WEAPONS };
