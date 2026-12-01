// Terrace Kings: boot, renderer, camera, HUD, replays and the match lifecycle.
import * as THREE from 'three';
import { loadModels } from './models.js?v=202612011447';
import { buildStadium, PITCH } from './stadium.js?v=202612011447';
import { Match } from './match.js?v=202612011447';
import { Input } from './input.js?v=202612011447';
import { Sound } from './audio.js?v=202612011447';
import { settings, saveSettings } from './store.js?v=202612011447';
import { colourDist, GK_KITS, lum } from './teams.js?v=202612011447';
import { initUI } from './ui.js?v=202612011447';

const $ = id => document.getElementById(id);
const canvas = $('game');
const coarse = matchMedia('(pointer: coarse)').matches;

let quality = settings.graphics === 'auto' ? (coarse ? 'low' : 'high') : settings.graphics;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'high', powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5);
renderer.setPixelRatio(pixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0d1a2b');
scene.fog = new THREE.Fog('#0d1a2b', 140, 260);
const camera = new THREE.PerspectiveCamera(38, 2, 0.5, 600);
scene.add(new THREE.HemisphereLight('#dfe9ff', '#2d4a2d', 1.15));
const sun = new THREE.DirectionalLight('#fff6e6', 1.6); sun.position.set(-30, 60, 25); scene.add(sun);

const sound = new Sound(); sound.on = settings.sound;
const input = new Input($('hud'));

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1.4 ? 52 : 38;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let stadium = null, stadiumKey = '';
function ensureStadium(homeKit, awayKit) {
  const key = JSON.stringify([homeKit, awayKit, quality]);
  if (key === stadiumKey) return;
  if (stadium) stadium.dispose();
  stadium = buildStadium(scene, homeKit, awayKit, quality);
  stadiumKey = key;
}

// ---------- kits ----------
function pickKits(home, away) {
  const hk = home.kits.home;
  let ak = away.kits.home;
  const clash = (a, b) => colourDist(a.c1, b.c1) < 130 || (colourDist(a.c1, b.c2) < 60 && colourDist(a.c2, b.c1) < 60);
  if (clash(hk, ak)) ak = away.kits.away;
  if (clash(hk, ak)) ak = { pattern: 'plain', c1: lum(hk.c1) > 0.5 ? '#1b1b2f' : '#f5f5f5', c2: hk.c2, shorts: lum(hk.c1) > 0.5 ? '#1b1b2f' : '#f5f5f5', socks: lum(hk.c1) > 0.5 ? '#1b1b2f' : '#f5f5f5' };
  const outfield = [hk.c1, ak.c1];
  const gk = base => {
    if (outfield.every(c => colourDist(c, base.c1) > 120)) return base;
    return GK_KITS.find(k => outfield.every(c => colourDist(c, k.c1) > 120)) || GK_KITS[0];
  };
  let hg = gk(home.kits.gk), ag = gk(away.kits.gk);
  if (colourDist(hg.c1, ag.c1) < 100) ag = GK_KITS.find(k => outfield.every(c => colourDist(c, k.c1) > 120) && colourDist(k.c1, hg.c1) > 100) || ag;
  return { hk, ak, hg, ag };
}

// ---------- match lifecycle ----------
let match = null, matchCfg = null, mode = 'menu', paused = false;
let replay = null;
let camPos = new THREE.Vector3(0, 30, 50), camLook = new THREE.Vector3();
let fpsAvg = 60, lowFpsT = 0;

function startMatch(cfg) {
  matchCfg = cfg;
  const { home, away } = cfg;
  const k = pickKits(home, away);
  ensureStadium(k.hk, k.ak);
  if (match) match.dispose();
  match = new Match({
    scene, sound, difficulty: settings.difficulty, halfSeconds: settings.half * 60, needWinner: !!cfg.needWinner,
    teams: [{ data: home, kit: k.hk, gkKit: k.hg, user: cfg.userSide === 0 }, { data: away, kit: k.ak, gkKit: k.ag, user: cfg.userSide === 1 }],
  });
  mode = 'match'; paused = false; replay = null;
  $('ui').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('pauseMenu').classList.add('hidden'); $('resultBox').classList.add('hidden');
  setScoreboard();
  sound.init();
  input.reset();
  banner(`${home.short} v ${away.short}`, cfg.title || 'Kick-off', 2.2);
  camPos.set(0, 40, 70);
  hint(cfg.userSide === null ? '' : coarse ? 'Left thumb: move · PASS · hold SHOOT for power · SPRINT' : 'Move: WASD/arrows · Pass: J · Shoot: K (hold) · Sprint: L', 5);
}

function endMatchToMenu(result) {
  if (match) { match.dispose(); match = null; }
  mode = 'menu';
  $('hud').classList.add('hidden'); $('ui').classList.remove('hidden');
  const cb = matchCfg && matchCfg.onEnd; matchCfg = null;
  if (cb) cb(result); else ui.home();
}

// ---------- HUD ----------
function setScoreboard() {
  const [a, b] = match.T;
  $('hName').textContent = a.short; $('aName').textContent = b.short;
  $('hName').style.background = a.kit.c1; $('hName').style.color = lum(a.kit.c1) > 0.55 ? '#111' : '#fff';
  $('aName').style.background = b.kit.c1; $('aName').style.color = lum(b.kit.c1) > 0.55 ? '#111' : '#fff';
  $('hName').style.borderBottomColor = a.kit.c2; $('aName').style.borderBottomColor = b.kit.c2;
}
let bannerT = 0, hintT = 0, ctrlT = 0;
function banner(big, small = '', t = 2.5) { $('banner').querySelector('b').textContent = big; $('banner').querySelector('span').textContent = small; $('banner').classList.add('show'); bannerT = t; }
function hint(text, t = 4) { $('hint').textContent = text; $('hint').classList.toggle('show', !!text); hintT = t; }

function updateHUD(dt) {
  const [a, b] = match.T;
  $('hGoals').textContent = a.score; $('aGoals').textContent = b.score;
  const m = match.state === 'shootout' ? 'PENS' : match.state === 'over' ? 'FT' : match.state === 'halftime' ? 'HT' : `${match.minute()}'`;
  $('clock').textContent = m;
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').classList.remove('show'); }
  if (hintT > 0) { hintT -= dt; if (hintT <= 0) $('hint').classList.remove('show'); }
  if (ctrlT > 0) { ctrlT -= dt; if (ctrlT <= 0) $('ctrlName').classList.remove('show'); }
  // buttons
  const u = match.T.find(t => t.user);
  let A = 'PASS', B = 'SHOOT';
  if (u) {
    const ball = match.ball, c = u.ctrl;
    if (match.state === 'shootout') {
      const so = match.so;
      if (so.turn === u.i) { A = 'SHOOT'; B = 'SHOOT'; } else { A = 'DIVE'; B = 'DIVE'; }
    } else if (match.state === 'setpiece' && match.sp.type === 'penalty') {
      if (match.sp.team === u) { A = 'SHOOT'; B = 'SHOOT'; } else { A = 'DIVE'; B = 'DIVE'; }
    } else if (match.state === 'setpiece' && match.sp.team === u) {
      const t = match.sp.type; A = t === 'throw' ? 'THROW' : 'PASS'; B = t === 'corner' ? 'CROSS' : t === 'goalkick' ? 'LONG' : t === 'throw' ? 'THROW' : t === 'freekick' ? 'SHOOT' : 'PASS';
    } else if (ball.owner && ball.owner.team === u) {
      if (ball.owner === c) { A = c.holding ? 'THROW' : 'PASS'; B = c.holding ? 'KICK' : 'SHOOT'; } else { A = 'CALL'; B = '—'; }
    } else { A = 'SWITCH'; B = 'TACKLE'; }
  }
  if ($('bA').textContent !== A) $('bA').textContent = A;
  if ($('bB').textContent !== B) $('bB').textContent = B;
  // power bar
  const charging = input.btn.B ? input.holdTime('B') : input.btn.A && match.state === 'shootout' ? input.holdTime('A') : 0;
  const showPow = charging > 0.08 && u && (match.ball.owner === u.ctrl || match.state === 'shootout' || match.state === 'setpiece');
  $('power').classList.toggle('show', !!showPow);
  if (showPow) $('power').firstElementChild.style.width = Math.min(100, charging / 0.9 * 100) + '%';
  drawRadar();
}

const radar = $('radar'), rg = radar.getContext('2d');
function drawRadar() {
  const W = radar.width, H = radar.height;
  rg.clearRect(0, 0, W, H);
  rg.fillStyle = 'rgba(20,60,25,0.55)'; rg.fillRect(0, 0, W, H);
  rg.strokeStyle = 'rgba(255,255,255,0.5)'; rg.lineWidth = 1;
  rg.strokeRect(1, 1, W - 2, H - 2); rg.beginPath(); rg.moveTo(W / 2, 0); rg.lineTo(W / 2, H); rg.stroke();
  const X = x => (x / PITCH.L + 0.5) * W, Z = z => (z / PITCH.W + 0.5) * H;
  for (const t of match.T) {
    rg.fillStyle = t.kit.c1;
    rg.strokeStyle = lum(t.kit.c1) > 0.6 ? '#000' : '#fff';
    for (const p of t.players) {
      if (p.off) continue;
      rg.beginPath(); rg.arc(X(p.x), Z(p.z), p === t.ctrl ? 4 : 3, 0, 7); rg.fill(); rg.stroke();
    }
  }
  rg.fillStyle = '#fff'; rg.beginPath(); rg.arc(X(match.ball.pos.x), Z(match.ball.pos.z), 2.2, 0, 7); rg.fill();
}

function handleEvents() {
  for (const e of match.events) {
    switch (e.type) {
      case 'goal': {
        const t = match.T[e.team];
        banner('GOAL!', `${e.name} ${e.min}'  ·  ${match.T[0].short} ${match.T[0].score}-${match.T[1].score} ${match.T[1].short}`, 3.3);
        $('banner').style.setProperty('--team', t.kit.c1);
        sound.roar(t.user || !match.T.some(x => x.user) ? 1 : 0.55);
        sound.whistle(1);
        break;
      }
      case 'whistle': if (e.n) sound.whistle(e.n); break;
      case 'halftime': banner('HALF-TIME', `${match.T[0].short} ${match.T[0].score}-${match.T[1].score} ${match.T[1].short}`, 2.8); break;
      case 'setpiece': {
        if (e.kind && e.kind !== 'Kick-off' && e.spType !== 'penalty') banner(e.kind, match.T[e.team].short, 1.1);
        const u = match.T.find(t => t.user);
        if (u && e.spType === 'penalty') hint(e.team === u.i ? 'Aim with the stick, then hold and release SHOOT' : 'Hold the stick left or right and tap DIVE before the kick', 5);
        else if (u && e.spType === 'freekick' && e.team === u.i) hint('Free kick: hold SHOOT to bend it over the wall, or PASS', 4);
        break;
      }
      case 'foul': {
        const t = match.T[e.team];
        if (e.card === 'red') banner('RED CARD', `${e.name} is sent off${e.pen ? ' · PENALTY' : ''}`, 2.2);
        else if (e.card === 'yellow') banner('YELLOW CARD', `${e.name}${e.pen ? ' · PENALTY' : ''}`, 2);
        else banner(e.pen ? 'PENALTY!' : 'FOUL', e.pen ? `to ${t.short}` : `Free kick to ${t.short}`, 1.5);
        $('banner').dataset.card = e.card || '';
        setTimeout(() => { $('banner').dataset.card = ''; }, 2200);
        if (e.pen) sound.roar(0.5);
        break;
      }
      case 'ctrl': $('ctrlName').textContent = e.name; $('ctrlName').classList.add('show'); ctrlT = 1.6; break;
      case 'save': if (Math.random() < 0.7) banner('SAVE!', '', 1); break;
      case 'woodwork': banner('OFF THE WOODWORK!', '', 1.2); break;
      case 'banner': banner(e.text, e.sub || '', 2.5); break;
      case 'replay': startReplay(); break;
      case 'shootout': shootoutHUD(); break;
      case 'penalty': shootoutHUD(); banner(e.scored ? 'SCORED!' : e.result === 'save' ? 'SAVED!' : 'MISSED!', '', 1.6); break;
      case 'fulltime': showResult(e.result); break;
    }
  }
  match.events.length = 0;
}

function shootoutHUD() {
  const so = match.so, el = $('pens');
  el.classList.add('show');
  el.innerHTML = match.T.map((t, i) => {
    const marks = so.marks[i].map(s => `<i class="${s ? 'y' : 'n'}"></i>`).join('');
    const empty = Math.max(0, 5 - so.marks[i].length);
    return `<div><b>${t.short}</b>${marks}${'<i></i>'.repeat(empty)}</div>`;
  }).join('');
  const u = match.T.find(t => t.user);
  if (u && match.state === 'shootout') hint(so.turn === u.i ? 'Aim with the stick, then hold and release SHOOT' : 'Hold the stick left or right and tap DIVE before the kick', 4);
}

function showResult(r) {
  const [a, b] = match.T;
  const box = $('resultBox');
  const sc = i => r.scorers.filter(s => s.team === i).map(s => `${s.name} ${s.min}'`).join(', ') || '&nbsp;';
  const cd = i => (match.cards || []).filter(c => c.team === i).map(c => `<i class="card ${c.card}"></i>${c.name} ${c.min}'`).join(', ') || '&nbsp;';
  box.innerHTML = `<h2>FULL-TIME</h2>
    <div class="fs"><span style="background:${a.kit.c1};color:${lum(a.kit.c1) > .55 ? '#111' : '#fff'}">${a.name}</span><b>${a.score} - ${b.score}</b><span style="background:${b.kit.c1};color:${lum(b.kit.c1) > .55 ? '#111' : '#fff'}">${b.name}</span></div>
    ${r.pens ? `<p class="pen">${r.pens[0]} - ${r.pens[1]} on penalties</p>` : ''}
    <div class="scorers"><p>${sc(0)}</p><p>${sc(1)}</p></div>
    ${(match.cards || []).length ? `<div class="scorers cards"><p>${cd(0)}</p><p>${cd(1)}</p></div>` : ''}
    <button class="big" id="resultGo">Continue</button>`;
  box.classList.remove('hidden');
  $('pens').classList.remove('show');
  $('resultGo').onclick = () => { sound.click(); box.classList.add('hidden'); endMatchToMenu(r); };
}

// ---------- replays ----------
function startReplay() {
  const frames = match.replayFrames();
  if (frames.length < 20) { match.afterReplay(); return; }
  replay = { frames, i: 0, side: Math.sign(frames[frames.length - 1][0]) || 1 };
  $('tag').classList.add('show'); $('skipBtn').classList.add('show'); $('controls').classList.add('dim');
}
function endReplay() {
  replay = null; $('tag').classList.remove('show'); $('skipBtn').classList.remove('show'); $('controls').classList.remove('dim');
  match.afterReplay();
}
$('skipBtn').addEventListener('click', e => { e.stopPropagation(); if (replay) endReplay(); });

// ---------- camera ----------
const tmpV = new THREE.Vector3();
function penaltyView() {
  if (!match) return 0;
  if (match.state === 'setpiece' && match.sp.type === 'penalty') return match.sp.team.dir;
  if (match.penCam > 0 && match.lastPoss) return Math.sign(match.ball.vel.x) || match.lastPoss.dir;
  return 0;
}
function cameraFwd() {
  if (match && match.state === 'shootout') return { x: 1, z: 0 };
  const pv = penaltyView();
  if (pv) return { x: pv, z: 0 };
  return { x: 0, z: -1 };
}
function updateCamera(dt) {
  if (mode !== 'match' || !match) {
    const t = performance.now() / 1000 * 0.06;
    camPos.set(Math.sin(t) * 75, 32, Math.cos(t) * 62); camLook.set(0, 0, 0);
    camera.position.copy(camPos); camera.lookAt(camLook); return;
  }
  const b = match.ball.pos;
  let want, look;
  if (window.__tkCam) { camera.position.copy(window.__tkCam.pos); camera.lookAt(window.__tkCam.look); return; }
  if (replay) {
    const s = replay.side;
    want = tmpV.set(s * (PITCH.HL + 10), 5, b.z * 0.4 + 14 * (replay.i < replay.frames.length / 2 ? 1 : -1) * 0.3);
    look = new THREE.Vector3(b.x, 1, b.z);
    camPos.lerp(want, Math.min(1, dt * 2.5)); camLook.lerp(look, Math.min(1, dt * 6));
  } else if (penaltyView()) {
    const d = penaltyView(), gx = d * PITCH.HL;
    want = tmpV.set(gx - d * 17.5, 2.7, -1.9 * d); look = new THREE.Vector3(gx, 1.0, 0.3 * d);
    camPos.lerp(want, Math.min(1, dt * 5)); camLook.lerp(look, Math.min(1, dt * 5));
  } else if (match.state === 'shootout') {
    want = tmpV.set(PITCH.HL - 11 - 6.5, 2.7, -1.9); look = new THREE.Vector3(PITCH.HL, 1.0, 0.3);
    camPos.lerp(want, Math.min(1, dt * 4)); camLook.lerp(look, Math.min(1, dt * 4));
  } else {
    const close = settings.camera === 'close';
    const tx = THREE.MathUtils.clamp(b.x, -PITCH.HL + (close ? 5 : 9), PITCH.HL - (close ? 5 : 9));
    const tz = THREE.MathUtils.clamp(b.z * 0.85, -26, 26);
    look = new THREE.Vector3(tx, 0, tz + (close ? 0.5 : 1));
    // never let the camera drift back over the near-side stand: rise instead
    const wantZ = tz + (close ? 12.5 : 21), maxZ = PITCH.HW + 8;
    const over = Math.max(0, wantZ - maxZ);
    want = tmpV.set(tx * 0.97, (close ? 9.5 : 15) + over * 0.9, Math.min(wantZ, maxZ));
    camPos.lerp(want, Math.min(1, dt * 3)); camLook.lerp(look, Math.min(1, dt * 4));
  }
  camera.position.copy(camPos); camera.lookAt(camLook);
}

// ---------- pause ----------
$('pauseBtn').addEventListener('click', () => { sound.click(); setPaused(true); });
function setPaused(v) {
  paused = v; $('pauseMenu').classList.toggle('hidden', !v);
  if (v) { $('pmCam').textContent = 'Camera: ' + (settings.camera === 'close' ? 'Close' : 'Broadcast'); $('pmSound').textContent = 'Sound: ' + (settings.sound ? 'On' : 'Off'); }
  input.reset();
}
$('pmResume').onclick = () => { sound.click(); setPaused(false); };
$('pmCam').onclick = () => { settings.camera = settings.camera === 'close' ? 'broadcast' : 'close'; saveSettings(); setPaused(true); };
$('pmSound').onclick = () => { settings.sound = !settings.sound; sound.setOn(settings.sound); saveSettings(); setPaused(true); };
$('pmQuit').onclick = () => {
  sound.click(); setPaused(false);
  const cfg = matchCfg;
  if (cfg && cfg.forfeitOnQuit) { const r = { goals: cfg.userSide === 0 ? [0, 3] : [3, 0], pens: null, winner: 1 - cfg.userSide, scorers: [], forfeit: true }; endMatchToMenu(r); }
  else { matchCfg = null; endMatchToMenu(null); ui.home(); }
};

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (document.hidden) return;
  const fps = 1 / Math.max(dt, 0.001); fpsAvg += (fps - fpsAvg) * 0.05;
  if (mode === 'match' && match) {
    input.poll();
    if (input.pause) { input.pause = false; if (!replay && match.state !== 'over') setPaused(!paused); }
    if (!paused) {
      if (replay) {
        replay.i += dt * 30 * 0.7;
        const f = replay.frames[Math.min(replay.frames.length - 1, Math.floor(replay.i))];
        match.applyReplayFrame(f);
        if (replay.i >= replay.frames.length - 1 || input.pressed.A || input.pressed.B) endReplay();
        input.endFrame();
      } else {
        match.update(dt, input, cameraFwd());
        match.render(dt);
      }
      handleEvents();
      updateHUD(dt);
      sound.update(dt, match.excite, true);
    }
    // auto quality: drop resolution if the phone is struggling
    if (settings.graphics === 'auto') {
      if (fpsAvg < 38) lowFpsT += dt; else lowFpsT = Math.max(0, lowFpsT - dt);
      if (lowFpsT > 3 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); lowFpsT = 0; }
    }
  } else sound.update(dt, 0, false);
  if (stadium) stadium.update(dt, now / 1000, mode === 'match' && match ? match.excite : 0.05);
  updateCamera(dt);
  renderer.render(scene, camera);
}

// ---------- fullscreen + landscape ----------
async function goFullscreen() {
  const el = document.documentElement;
  try { if (!document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' }); else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen(); } catch { /* iOS Safari: not allowed */ }
  try { await screen.orientation.lock('landscape'); } catch { /* not supported */ }
}

// ---------- boot ----------
let ui;
(async () => {
  try {
    await loadModels(p => { $('loadBar').style.width = Math.round(p * 100) + '%'; });
  } catch (e) {
    $('loadMsg').textContent = 'Could not load the game models. Check your connection and refresh.';
    console.error(e); return;
  }
  ensureStadium({ pattern: 'sleeves', c1: '#6b0e37', c2: '#95bfe5', shorts: '#fff', socks: '#95bfe5' }, { pattern: 'plain', c1: '#fdb913', c2: '#231f20', shorts: '#231f20', socks: '#fdb913' });
  ui = initUI({
    startMatch, sound, settings, saveSettings, goFullscreen,
    applyGraphics(q) { settings.graphics = q; saveSettings(); quality = q === 'auto' ? (coarse ? 'low' : 'high') : q; pixelRatio = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5); renderer.setPixelRatio(pixelRatio); resize(); stadiumKey = ''; },
  });
  $('loading').classList.add('hidden');
  requestAnimationFrame(frame);
})();

// let the page be inspected from tests
window.__tk = { get match() { return match; }, get mode() { return mode; }, startMatch, get fps() { return fpsAvg; } };
