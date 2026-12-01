// Tidebreak: renderer, camera, touch controls, HUD and the level lifecycle.
import * as THREE from 'three';
import { loadModels } from './models.js';
import { Game } from './game.js';
import { View, wx, wz } from './render.js';
import { Sound } from './audio.js';
import { W, H, TILE, TOWERS, TOWER_ORDER, WALLS, HEROES, ENEMIES, BOSSES, SHIP, LEVELS, LEVEL_MULT } from './data.js';
import { S, persist, heroesFor } from './store.js';
import { initUI } from './ui.js';

const $ = id => document.getElementById(id);
const coarse = matchMedia('(pointer: coarse)').matches;
const canvas = $('c');
let quality = S.settings.quality === 'auto' ? (coarse ? 'low' : 'high') : S.settings.quality;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', powerPreference: 'high-performance' });
let pr = Math.min(devicePixelRatio || 1, quality === 'high' ? 2 : 1.5);
renderer.setPixelRatio(pr);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 2, 0.5, 400);
export const sound = new Sound(); sound.on = S.settings.sound !== false;

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (cam) cam.fit = fitDistance();
}
addEventListener('resize', resize);

// ---------- camera ----------
const TILT = 0.98; // radians below horizontal (about 56 degrees)
let cam = null;
function fitDistance() {
  const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  const byW = (W * TILE / 2 + 2) / Math.tan(hf / 2);
  const byH = (H * TILE / 2 + 3) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.sin(TILT);
  return Math.max(byW, byH) * 0.98;
}
function camReset() { cam = { x: 0, z: 1.2, dist: 0, fit: 0 }; cam.fit = fitDistance(); cam.dist = cam.fit; }
function camApply(dt) {
  const minD = cam.fit * 0.42, maxD = cam.fit * 1.12;
  cam.dist = THREE.MathUtils.clamp(cam.dist, minD, maxD);
  const slack = 1 - (cam.dist - minD) / (maxD - minD);
  cam.x = THREE.MathUtils.clamp(cam.x, -W * TILE / 2 * slack - 4, W * TILE / 2 * slack + 4);
  cam.z = THREE.MathUtils.clamp(cam.z, -H * TILE / 2 * slack, H * TILE / 2 * slack + 2);
  const y = Math.sin(TILT) * cam.dist, back = Math.cos(TILT) * cam.dist;
  camera.position.set(cam.x, y, cam.z + back);
  camera.lookAt(cam.x, 0, cam.z);
  void dt;
}

// menu backdrop: slow orbit
function menuCamera(t) {
  const r = 60;
  camera.position.set(Math.sin(t * 0.05) * r * 0.6 - 10, 26, Math.cos(t * 0.05) * r * 0.5 + 20);
  camera.lookAt(-4, 0, 0);
}

// ---------- pointer: pan, pinch, tap ----------
const ptrs = new Map();
let gesture = null;
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
  if (ptrs.size === 1) gesture = { moved: false };
  if (ptrs.size === 2) { gesture.moved = true; gesture.pinch = pinchState(); }
});
canvas.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p || !cam || mode !== 'play') return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (Math.hypot(p.x - p.sx, p.y - p.sy) > 9) gesture.moved = true;
  if (ptrs.size === 1 && gesture.moved) {
    const k = cam.dist * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight;
    cam.x -= dx * k; cam.z -= dy * k / Math.sin(TILT);
  } else if (ptrs.size === 2 && gesture.pinch) {
    const now = pinchState();
    cam.dist *= gesture.pinch.d / Math.max(10, now.d);
    gesture.pinch = now;
  }
});
const endPtr = e => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  ptrs.delete(e.pointerId);
  if (ptrs.size === 0 && gesture && !gesture.moved && performance.now() - p.t < 450) tap(e.clientX, e.clientY);
  if (ptrs.size === 0) gesture = null;
};
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('wheel', e => { if (cam) { cam.dist *= 1 + Math.sign(e.deltaY) * 0.1; e.preventDefault(); } }, { passive: false });
function pinchState() { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) }; }

const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4), hitV = new THREE.Vector3();
function screenToTile(x, y) {
  ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  if (!ray.ray.intersectPlane(plane, hitV)) return null;
  return { tx: Math.floor(hitV.x / TILE + W / 2), ty: Math.floor(hitV.z / TILE + H / 2), fx: hitV.x / TILE + W / 2, fy: hitV.z / TILE + H / 2 };
}

// ---------- level lifecycle ----------
let game = null, view = null, mode = 'menu', speed = 1, paused = false, ui;
let pick = null;        // {tx, ty}
let action = null;      // {kind:'hero', h} | {kind:'ability', h}
let pending = null;     // build type awaiting second tap
let current = null;     // {levelIdx, endless}

export function startLevel(levelIdx, endless) {
  current = { levelIdx, endless };
  if (view) view.dispose();
  game = new Game({ levelIdx, endless, armoury: S.armoury, heroXp: S.heroXp, unlockedHeroes: heroesFor(endless ? 11 : levelIdx).filter(k => endless ? HEROES[k].unlock <= highestBeaten() : true) });
  view = new View(scene, game);
  mode = 'play'; paused = false; speed = 1; pick = null; action = null; pending = null;
  camReset();
  $('ui').classList.add('hidden'); $('hud').classList.remove('hidden'); $('overlay').classList.add('hidden');
  closeSheet(); buildHeroTray();
  sound.init(); sound.ambience(true);
  const L = LEVELS[Math.min(levelIdx, 11)];
  toast(endless ? 'Endless Tide' : L.name, endless ? 'Hold as long as you can' : `${game.totalWaves} waves · build, then press Start`, 3);
  hint(coarse ? 'Tap the sand to build · drag to look around · pinch to zoom' : 'Click the sand to build · drag to pan · scroll to zoom', 6);
  updateHUD(true);
}
function highestBeaten() { let m = 0; S.stars.forEach((s, i) => { if (s > 0) m = i + 1; }); return m; }

function endLevel() {
  if (view) { view.dispose(); view = null; }
  game = null; mode = 'menu';
  $('hud').classList.add('hidden'); $('overlay').classList.add('hidden'); $('ui').classList.remove('hidden');
  scene.background = new THREE.Color('#9fd8f5');
  sound.ambience(false);
  menuBackdrop();
}

// a pretty island behind the menus
let menuGame = null, menuView = null;
function menuBackdrop() {
  if (menuView) return;
  menuGame = new Game({ levelIdx: 0, unlockedHeroes: [] });
  for (const [t, x, y] of [['archer', 12, 4], ['mage', 15, 8], ['ballista', 18, 5], ['beam', 10, 9]]) { if (!menuGame.canBuild(x, y)) { menuGame.gold = 999; menuGame.build(t, x, y); } }
  menuView = new View(scene, menuGame);
}
function dropMenuBackdrop() { if (menuView) { menuView.dispose(); menuView = null; menuGame = null; } }

// ---------- taps on the map ----------
function tap(x, y) {
  if (mode !== 'play' || !game || paused) return;
  const t = screenToTile(x, y); if (!t) return;
  const { tx, ty } = t;
  if (action && action.kind === 'hero') {
    if (game.placeHero(action.h, tx, ty)) { sound.click(); action = null; hint(''); closeSheet(); buildHeroTray(); }
    else { sound.error(); hint("Heroes stand on open sand or grass. Tap another spot."); }
    return;
  }
  if (action && action.kind === 'ability') {
    if (game.useAbility(action.h, t.fx - 0.5, t.fy - 0.5)) { action = null; hint(''); } else sound.error();
    return;
  }
  if (tx < 0 || ty < 0 || tx >= W || ty >= H) { closeSheet(); return; }
  // a hero standing here?
  const h = game.heroes.find(o => o.placed && Math.abs(o.x - t.fx) < 0.7 && Math.abs(o.y - t.fy) < 0.7);
  if (h) { selectHero(h); return; }
  const s = game.occ[ty * W + tx];
  if (s) { openStruct(s); return; }
  const why = game.canBuild(tx, ty);
  if (why === 'ground' || why === 'off') { closeSheet(); return; }
  openBuild(tx, ty, why);
}

// ---------- bottom sheet ----------
let sheetHtml = '';
function setSheet(html) {
  // only touch the DOM when something changed, so a button never moves under a finger
  if (html !== sheetHtml || $('sheet').classList.contains('hidden')) { $('sheet').innerHTML = html; sheetHtml = html; }
  $('sheet').classList.remove('hidden');
}
function closeSheet() { $('sheet').classList.add('hidden'); pick = null; pending = null; if (view) { view.showSelect(null); view.grid.visible = false; } }
function openBuild(tx, ty, why) {
  pick = { tx, ty }; pending = null;
  view.grid.visible = true;
  renderBuild(why);
}
function renderBuild(why) {
  const { tx, ty } = pick;
  view.showSelect(tx, ty, !why, pending && TOWERS[pending] ? game.stats({ type: pending, lv: 1 }).range : 0);
  const items = [...TOWER_ORDER.map(k => ({ k, d: TOWERS[k] })), ...Object.keys(WALLS).filter(k => k !== 'wall_stone' || game.levelIdx >= 5 || game.endless).map(k => ({ k, d: WALLS[k] }))];
  const msg = { water: 'Under water at high tide. Wait for low tide.', enemy: 'Enemies are standing here.', block: 'That would block every path to the lighthouse.', taken: '', hero: 'A hero is standing here.' }[why] || '';
  const sel = pending ? items.find(i => i.k === pending) : null;
  setSheet(`<div class="sheetHead"><b>${sel ? sel.d.name : 'Build here'}</b><span>${sel ? sel.d.desc : msg || 'Tap one to see its range, tap again to build.'}</span><button class="x" data-a="close">✕</button></div>
    <div class="cards">${items.map(({ k, d }) => `<button class="card ${pending === k ? 'on' : ''} ${game.gold < d.cost || why ? 'poor' : ''}" data-a="build" data-k="${k}"><i>${d.icon}</i><small>${d.name.replace("Alchemist's ", '').replace('Lighthouse ', '')}</small><em>🪙${d.cost}</em>${pending === k ? '<u>Tap to build</u>' : ''}</button>`).join('')}</div>`);
}
function openStruct(s) {
  pick = { tx: s.tx, ty: s.ty, s }; pending = null;
  const isT = s.kind === 'tower';
  const st = isT ? game.stats(s) : null;
  view.showSelect(s.tx, s.ty, true, isT ? st.range : 0); view.grid.visible = false;
  const T = isT ? TOWERS[s.type] : WALLS[s.type];
  const lvl = isT ? '★'.repeat(s.lv) + '☆'.repeat(3 - s.lv) : '';
  const price = isT ? game.upgradePrice(s) : 0;
  const branch = isT && s.branch ? T.branches.find(b => b.id === s.branch) : null;
  let actions = '';
  if (isT && s.lv === 1) actions += `<button class="act ${game.gold < price ? 'poor' : ''}" data-a="up">Upgrade <em>🪙${price}</em><small>+${Math.round((LEVEL_MULT[1] - 1) * 100)}% damage, more range</small></button>`;
  if (isT && s.lv === 2) actions += T.branches.map(b => `<button class="act br ${game.gold < price ? 'poor' : ''}" data-a="branch" data-b="${b.id}" style="--c:${b.color}"><b>${b.name}</b> <em>🪙${price}</em><small>${b.desc}</small></button>`).join('');
  actions += `<button class="act sell" data-a="sell">Sell <em>+🪙${Math.round(s.spent * 0.7)}</em></button>`;
  const info = isT
    ? (s.type === 'beam' ? `Slows ${Math.round(st.slow * 100)}% · reveals Wisps${st.dmg ? ` · ${Math.round(st.dmg)} dmg/s` : ''}` : `${Math.round(st.dmg)} dmg · ${st.rate.toFixed(1)}/s · range ${st.range.toFixed(1)}${st.aoe ? ' · splash' : ''}`)
    : `${Math.round(s.hp)} / ${Math.round(s.maxHp)} health`;
  setSheet(`<div class="sheetHead"><b>${T.name} ${lvl}${branch ? ` · <span style="color:${branch.color}">${branch.name}</span>` : ''}</b><span>${info}${s.flooded ? ' · <b class="warn">flooded at high tide</b>' : ''}${s.stun > 0 ? ' · <b class="warn">knocked out</b>' : ''}</span><button class="x" data-a="close">✕</button></div><div class="acts">${actions}</div>`);
}
$('sheet').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || !game) return;
  const a = b.dataset.a;
  if (a === 'close') { sound.click(); closeSheet(); return; }
  if (a === 'build') {
    const k = b.dataset.k;
    if (pending !== k) { sound.click(); pending = k; renderBuild(game.canBuild(pick.tx, pick.ty)); return; }
    const r = game.build(k, pick.tx, pick.ty);
    if (r) { sound.error(); toastSmall(r === 'gold' ? 'Not enough gold' : r === 'block' ? 'That would block every path to the lighthouse' : r === 'water' ? 'That spot floods at high tide' : r === 'enemy' ? 'Enemies are in the way' : "Can't build there"); return; }
    sound.build(); closeSheet(); updateHUD(true);
    return;
  }
  const s = pick && pick.s; if (!s) return;
  if (a === 'up' || a === 'branch') {
    const r = game.upgrade(s, b.dataset.b);
    if (r) { sound.error(); toastSmall(r === 'gold' ? 'Not enough gold' : 'Choose a path'); return; }
    sound.build(); openStruct(s); updateHUD(true);
  }
  if (a === 'sell') { game.sell(s); sound.coin(); closeSheet(); updateHUD(true); }
});

// ---------- heroes ----------
const HERO_ICON = { knight: '🛡️', ranger: '🏹', cleric: '✨', dwarf: '⚒️' };
const ABIL_ICON = { rally: '📯', volley: '🎯', blessing: '💖', bombard: '💣' };
function buildHeroTray() {
  $('heroes').innerHTML = game.heroes.map(h => `<div class="hero" data-h="${h.id}">
    <button class="por" data-a="hero" style="--c:${h.def.color}"><i>${HERO_ICON[h.key]}</i><span class="lv">${h.lvl}</span><span class="hp"><b></b></span>${h.placed ? '' : '<u>Place</u>'}</button>
    <button class="abil" data-a="abil" title="${h.def.ability.name}"><i>${ABIL_ICON[h.def.ability.id]}</i><span class="cd"></span></button></div>`).join('');
}
function selectHero(h) {
  sound.click(); closeSheet();
  action = { kind: 'hero', h };
  hint(`${h.def.name}: tap where ${h.placed ? 'to move' : 'to stand'}${h.def.block ? '. Stand on the path to block enemies' : ''}`, 8);
}
$('heroes').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || !game) return;
  const h = game.heroes.find(o => o.id === +b.closest('.hero').dataset.h);
  if (b.dataset.a === 'hero') { if (action && action.h === h) { action = null; hint(''); } else selectHero(h); }
  if (b.dataset.a === 'abil') {
    if (!h.placed || h.abilityCd > 0 || h.down > 0) { sound.error(); return; }
    if (h.def.ability.target) { action = { kind: 'ability', h }; closeSheet(); hint(`${h.def.ability.name}: tap a spot on the map`, 6); sound.click(); }
    else { game.useAbility(h, h.x, h.y); }
  }
});

// ---------- HUD ----------
let toastT = 0, hintT = 0, smallT = 0;
function toast(big, small = '', t = 2.5) { $('toast').innerHTML = `<b>${big}</b>${small ? `<span>${small}</span>` : ''}`; $('toast').classList.add('show'); toastT = t; }
function toastSmall(text) { $('small').textContent = text; $('small').classList.add('show'); smallT = 2; }
function hint(text, t = 4) { $('hint').textContent = text; $('hint').classList.toggle('show', !!text); hintT = text ? t : 0; }
let lastHud = {};
function updateHUD(force) {
  const g = game; if (!g) return;
  const set = (id, v) => { if (force || lastHud[id] !== v) { $(id).innerHTML = v; lastHud[id] = v; } };
  set('lives', `<i>🏮</i>${g.lives}`);
  set('gold', `<i>🪙</i>${Math.floor(g.gold)}`);
  set('waveP', g.endless ? `Wave ${g.wave}` : `Wave ${g.wave}/${g.totalWaves}`);
  const nextLow = g.state === 'wave' ? g.low() : g.low();
  set('tide', nextLow ? '<i>🏖️</i>Low tide' : '<i>🌊</i>High tide');
  $('tide').classList.toggle('low', nextLow);
  const cb = $('callBtn');
  if (g.state === 'build') { cb.classList.remove('hidden'); set('callBtn', '⚔ Start wave 1'); }
  else if (g.state === 'countdown') { cb.classList.remove('hidden'); set('callBtn', `⚔ Wave ${g.wave + 1} in ${Math.ceil(g.timer)}<small>Call now +🪙${Math.ceil(g.timer) * 2}</small>`); }
  else cb.classList.add('hidden');
  // heroes
  for (const h of g.heroes) {
    const el = document.querySelector(`.hero[data-h="${h.id}"]`); if (!el) continue;
    el.querySelector('.hp b').style.width = (h.placed ? Math.max(0, h.hp / h.maxHp) * 100 : 100) + '%';
    el.classList.toggle('down', h.down > 0); el.classList.toggle('sel', !!(action && action.h === h));
    const ab = el.querySelector('.abil'); const cd = h.abilityCd / h.def.ability.cd;
    ab.classList.toggle('ready', h.placed && cd <= 0 && h.down <= 0);
    ab.querySelector('.cd').style.background = cd > 0 ? `conic-gradient(rgba(0,0,0,.6) ${cd * 360}deg, transparent 0)` : 'none';
  }
  // boss bar
  const bb = $('bossBar');
  if (g.boss) {
    bb.classList.remove('hidden');
    const name = g.boss.kind === 'galleon' ? BOSSES.lich.name : BOSSES[g.boss.kind].name;
    set('bossName', name); bb.querySelector('i').style.width = Math.max(0, g.boss.hp / g.boss.maxHp * 100) + '%';
  } else bb.classList.add('hidden');
  if (pick && pick.s && !$('sheet').classList.contains('hidden') && Math.random() < 0.1) openStruct(pick.s);
}

$('callBtn').addEventListener('click', () => { if (!game) return; sound.init(); game.startWave(); closeSheet(); updateHUD(true); });
$('speedBtn').addEventListener('click', () => { speed = speed === 1 ? 2 : speed === 2 ? 3 : 1; $('speedBtn').textContent = `▶ ${speed}×`; sound.click(); });
$('pauseBtn').addEventListener('click', () => { sound.click(); setPaused(true); });
function setPaused(v) {
  paused = v;
  if (!v) { $('overlay').classList.add('hidden'); return; }
  $('overlay').innerHTML = `<div class="box"><h2>Paused</h2>
    <button class="big" data-o="resume">Resume</button>
    <button class="ghost" data-o="sound">Sound: ${sound.on ? 'On' : 'Off'}</button>
    <button class="ghost" data-o="restart">Restart beach</button>
    <button class="ghost danger" data-o="quit">Quit to map</button></div>`;
  $('overlay').classList.remove('hidden');
}
$('overlay').addEventListener('click', e => {
  const b = e.target.closest('[data-o]'); if (!b) return;
  sound.click();
  const o = b.dataset.o;
  if (o === 'resume') setPaused(false);
  if (o === 'sound') { sound.setOn(!sound.on); S.settings.sound = sound.on; persist(); setPaused(true); }
  if (o === 'restart') startLevel(current.levelIdx, current.endless);
  if (o === 'quit') { endLevel(); ui.map(); }
  if (o === 'next') { endLevel(); ui.levelIntro(current.levelIdx + 1); }
  if (o === 'map') { endLevel(); ui.map(); }
  if (o === 'retry') startLevel(current.levelIdx, current.endless);
});

// ---------- events from the game ----------
function handleEvents() {
  for (const e of game.events) {
    view.event(e);
    switch (e.type) {
      case 'shoot': if (e.kind === 'arrow') sound.bow(); else if (e.kind === 'bolt') sound.thunk(); else if (e.kind === 'orb') sound.magic(); else if (e.kind === 'flask') sound.lob(); break;
      case 'zap': sound.zap(); break;
      case 'kill': sound.coin(); break;
      case 'explode': if (e.look === 'bomb') sound.boom(true); else if (e.look !== 'volley') sound.hit(); break;
      case 'splash': sound.splash(); break;
      case 'cannon': sound.boom(false); break;
      case 'leak': sound.leak(); flash(); break;
      case 'waveStart':
        sound.horn();
        toast(`Wave ${e.n}`, e.boss ? 'Something big is coming…' : e.bonus ? `Called early: +🪙${e.bonus}` : '', 2);
        break;
      case 'waveEnd': toast(`Wave ${e.n} held`, `+🪙${e.bonus} · next: ${game.low() ? 'LOW tide, the sandbars open' : 'HIGH tide, the sandbars flood'}`, 3); break;
      case 'tide': if (game.state !== 'wave') hint(e.tide === 'low' ? 'Low tide: enemies can cross the sandbars, and you can build on them' : 'High tide: sandbars flood and towers on them stop working', 5); break;
      case 'bossIntro': {
        const k = e.boss === 'lich' ? 'lich' : e.s.kind === 'galleon' ? 'lich' : e.s.kind;
        if (BOSSES[k]) { sound.roar(); toast(BOSSES[k].name, BOSSES[k].desc, 4); } else if (e.s.kind === 'ship') { toastSmall('A Ghost Ship is firing on your towers!'); }
        break;
      }
      case 'shipSpawn': if (!seenShipToast) { seenShipToast = true; toast('Ghost Ship!', SHIP.desc, 3); } break;
      case 'shipSunk': sound.boom(true); toastSmall(`Ship sunk +🪙${e.gold}`); break;
      case 'bossDown': sound.boom(true); toast('Victory over the deep!', `${BOSSES[e.kind].name} is beaten`, 3); break;
      case 'heroDown': toastSmall(`${e.h.def.name} is down! Back in 12s`); break;
      case 'heroPlaced': buildHeroTray(); break;
      case 'ability': sound.magic(); break;
      case 'breath': sound.boom(false); break;
      case 'grab': sound.splash(); break;
      case 'smash': sound.boom(false); break;
      case 'spawn': if (!S.seen.includes(e.e.type)) { S.seen.push(e.e.type); persist(); const d = ENEMIES[e.e.type]; toast(`New: ${d.name}`, d.desc, 4); } break;
      case 'won': finish(true, e.stars); break;
      case 'lost': finish(false, 0); break;
    }
  }
  game.events.length = 0;
}
let seenShipToast = false;
function flash() { const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }

function finish(won, stars) {
  const g = game, li = current.levelIdx;
  const xp = won ? 60 + 12 * li : 20 + g.wave * 3;
  for (const h of g.heroes) if (h.placed) S.heroXp[h.key] = (S.heroXp[h.key] || 0) + xp;
  let best = false;
  if (current.endless) { const k = 'w' + li; if (g.wave - 1 > (S.endless[k] || 0)) { S.endless[k] = g.wave - 1; best = true; } }
  else if (won && stars > S.stars[li]) S.stars[li] = stars;
  persist();
  sound.jingle(won || current.endless);
  setTimeout(() => {
    paused = true; $('toast').classList.remove('show'); hint('');
    const starsHtml = current.endless ? '' : `<div class="stars">${[1, 2, 3].map(i => `<span class="${i <= stars ? 'on' : ''}">★</span>`).join('')}</div>`;
    const title = current.endless ? 'The tide wins' : won ? 'Beach held!' : 'The lighthouse fell';
    const sub = current.endless ? `You held for <b>${g.wave - 1}</b> waves${best ? ' · new best!' : ''}` : won ? `${g.lives} of ${g.maxLives} lives left · ${g.kills} raiders beaten` : `You reached wave ${g.wave} of ${g.totalWaves}`;
    const next = !current.endless && won && li < LEVELS.length - 1;
    $('overlay').innerHTML = `<div class="box result ${won ? 'win' : ''}"><h2>${title}</h2>${starsHtml}<p>${sub}</p><p class="xp">Heroes gained ${xp} XP</p>
      ${next ? '<button class="big" data-o="next">Next beach ▸</button>' : ''}
      ${!won || current.endless ? '<button class="big" data-o="retry">Try again</button>' : '<button class="ghost" data-o="retry">Replay</button>'}
      <button class="ghost" data-o="map">Island map</button></div>`;
    $('overlay').classList.remove('hidden');
  }, won ? 1200 : 800);
}

// ---------- loop ----------
let last = performance.now(), fpsAvg = 60, lowT = 0, clock = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  if (document.hidden) return;
  fpsAvg += (1 / Math.max(dt, 0.001) - fpsAvg) * 0.05;
  if (mode === 'play' && game) {
    if (!paused) {
      let left = dt * speed;
      while (left > 1e-4) { const step = Math.min(left, 1 / 30); game.update(step); left -= step; }
      handleEvents();
    }
    view.update(paused ? 0 : dt * speed, camera);
    if (pick && !pick.s && Math.random() < 0.1 && !$('sheet').classList.contains('hidden')) renderBuildRefresh();
    updateHUD(false);
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');
    if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('show');
    if (smallT > 0 && (smallT -= dt) <= 0) $('small').classList.remove('show');
    camApply(dt);
    if (S.settings.quality === 'auto') {
      if (fpsAvg < 35) lowT += dt; else lowT = Math.max(0, lowT - dt);
      if (lowT > 3 && pr > 0.75) { pr = Math.max(0.75, pr - 0.25); renderer.setPixelRatio(pr); resize(); lowT = 0; }
    }
  } else {
    if (menuView) menuView.update(dt, camera);
    menuCamera(clock);
  }
  renderer.render(scene, camera);
}
function renderBuildRefresh() { if (pick) { const why = game.canBuild(pick.tx, pick.ty); renderBuild(why); } }

// ---------- fullscreen ----------
export async function goFullscreen() {
  const el = document.documentElement;
  try { if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' }); } catch { /* iOS */ }
  try { await screen.orientation.lock('landscape'); } catch { /* unsupported */ }
}

// ---------- boot ----------
(async () => {
  resize();
  try { await loadModels(p => { $('loadBar').style.width = Math.round(p * 100) + '%'; }); }
  catch (e) { console.error(e); $('loadMsg').textContent = 'Could not load the models. Check your connection and refresh.'; return; }
  menuBackdrop();
  ui = initUI({ startLevel: (i, endless) => { dropMenuBackdrop(); startLevel(i, endless); }, sound, goFullscreen });
  $('loading').classList.add('hidden');
  requestAnimationFrame(frame);
})();

// test hook
window.__tb = { get game() { return game; }, get view() { return view; }, startLevel: (i, e) => { dropMenuBackdrop(); startLevel(i, e); }, tap, get fps() { return fpsAvg; }, camera, setCam: (x, z, d) => { if (cam) { cam.x = x; cam.z = z; if (d) cam.dist = cam.fit * d; } } };
void wx; void wz;
