// Rival personalities, ghost laps and TV-style replays.
import * as THREE from 'three';
import { N } from './dims.js';
const clamp = THREE.MathUtils.clamp, pick = a => a[(Math.random() * a.length) | 0];
const wrap = d => ((d % N) + N + N / 2) % N - N / 2;

export const PEOPLE = {
  Doris: { bio: 'polite blocker', pass: ['Excuse me, dear!', 'Coming through, sorry!'], passed: ['Oh, well driven!', 'Mind how you go.'], bump: ['Terribly sorry!', 'Oh! My fault.'], horn: ['No need to shout, love.'] },
  'Big Ron': { bio: 'barges', mass: 1.7, pass: ['SHIFT IT!', 'Too slow!'], passed: ['Oi!', 'I let you have that.'], bump: ["That's my bit of road!", 'Watch the paint!'], horn: ["I've got a louder one."] },
  Priya: { bio: 'precise lines', nerve: 0.05, pass: ['Textbook line.', 'Braked later.'], passed: ['Tidy move.', "You won't hold that."], bump: ['Was that necessary?'], horn: ['Noted.'] },
  Gethin: { bio: 'boost happy', boost: 0.12, pass: ['Full throttle!', 'Yeeha!'], passed: ["I'll have you back!", 'Out of puff!'], bump: ['Cracking!', 'Rubbing is racing!'], horn: ['Beep beep yourself!'] },
  Maggie: { bio: 'loves mud', mudUp: 0.16, pass: ['Mud suits me.', 'Eat my splatter!'], passed: ['Wait for the bog.', 'Nice one.'], bump: ['Steady on!'], horn: ['The sheep heard that.'] }
};

/** Tweaks one rival's lane choice according to character, before the shared driver runs. */
export function character(name, r, player, W) {
  const me = r.car, you = player.car, ai = r.ai;
  const ahead = wrap(me.idx - you.idx) * W.ds; // positive: rival is in front of you
  const p = W.samples[you.idx], t = W.tangents[you.idx], yourLane = (you.x - p.x) * t.z - (you.z - p.z) * t.x;
  ai.lane = ai.home;
  if (name === 'Doris' && ahead > 2 && ahead < 13) ai.lane = yourLane; // sits in your way
  if (name === 'Big Ron' && Math.abs(ahead) < 4 && Math.abs(yourLane - ai.cur) < 5) ai.lane = yourLane; // leans on you
}

export function makeBanter(show) {
  let quiet = 3, order = new Map();
  return {
    reset() { quiet = 4; order = new Map(); },
    say(name, kind, force = false) {
      const line = PEOPLE[name]?.[kind];
      if (!line || (quiet > 0 && !force)) return false;
      quiet = 6; show(name, pick(line)); return true;
    },
    update(dt, rivals, player) {
      quiet -= dt;
      for (const r of rivals) {
        const gap = r.car.prog - player.car.prog;
        if (Math.abs(gap) < 2.5) continue; // wait for a clear pass so lines do not flicker
        const front = gap > 0, was = order.get(r.name);
        if (was !== undefined && was !== front && Math.abs(gap) < 30 && r.car.finish == null) this.say(r.name, front ? 'pass' : 'passed');
        order.set(r.name, front);
      }
    }
  };
}

/* ---------- ghost lap ---------- */
const r2 = v => Math.round(v * 100) / 100;
export function makeGhostRecorder() {
  let frames = [], next = 0;
  return {
    reset() { frames = []; next = 0; },
    sample(t, c) { if (t >= next && frames.length < 1800) { frames.push([r2(c.x), r2(c.alt), r2(c.z), r2(c.h)]); next += 0.1; } },
    take() { const f = frames; frames = []; next = 0; return f; }
  };
}
export function ghostPose(frames, t, group) {
  const k = t / 0.1, i = Math.floor(k), u = k - i;
  if (i >= frames.length - 1) return false;
  const a = frames[i], b = frames[i + 1];
  group.position.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
  group.rotation.y = a[3] + Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3])) * u;
  return true;
}

/* ---------- replay ---------- */
const KEYS = ['x', 'alt', 'z', 'h', 'tp', 'tr', 'steer', 'dist', 'y', 'pitch', 'roll', 'dirt'];
export function makeReplay() {
  let frames = [], clock = 0;
  const RATE = 1 / 15;
  return {
    reset() { frames = []; clock = RATE; },
    record(dt, cars) { clock += dt; if (clock >= RATE && frames.length < 15 * 420) { clock -= RATE; frames.push(cars.map(r => KEYS.map(k => r.car[k]))); } },
    get length() { return Math.max(0, (frames.length - 1) * RATE); },
    apply(t, cars) {
      const k = clamp(t / RATE, 0, frames.length - 1.001), i = Math.floor(k), u = k - i, a = frames[i], b = frames[i + 1];
      cars.forEach((r, n) => {
        KEYS.forEach((key, j) => {
          let d = b[n][j] - a[n][j]; if (key === 'h') d = Math.atan2(Math.sin(d), Math.cos(d));
          r.car[key] = a[n][j] + d * u;
        });
        const dx = b[n][0] - a[n][0], dz = b[n][2] - a[n][2]; r.car.vx = dx / RATE; r.car.vz = dz / RATE; r.car.vf = Math.hypot(dx, dz) / RATE;
      });
    }
  };
}
/** Trackside cameras that pan and zoom, cutting to the next one as the tractor passes. */
export function makeTvDirector(W) {
  const spots = [];
  const count = Math.max(6, Math.round(W.length / 55));
  const clearOf = (x, z) => !W.boxes.some(q => Math.abs(x - q.x) < q.hx + 3 && Math.abs(z - q.z) < q.hz + 3) && !W.circles.some(q => Math.hypot(x - q.x, z - q.z) < q.r + 3.5);
  // nothing solid between the lens and the stretch of road it films
  const sees = (x, z, p) => {
    const dx = p.x - x, dz = p.z - z, len2 = dx * dx + dz * dz || 1;
    const hit = (ox, oz, r) => { const u = clamp(((ox - x) * dx + (oz - z) * dz) / len2, 0, 1); return Math.hypot(x + dx * u - ox, z + dz * u - oz) < r; };
    return !W.circles.some(q => hit(q.x, q.z, q.r + 1.6)) && !W.boxes.some(q => hit(q.x, q.z, Math.max(q.hx, q.hz) + 0.5));
  };
  for (let k = 0; k < count; k++) {
    const i = Math.floor((k + 0.5) / count * N), p = W.samples[i], t = W.tangents[i];
    const views = [-26, 0, 14].map(m => W.samples[(i + Math.round(m / W.ds) + N) % N]);
    for (const off of [1, -1, 0.75, -0.75, 0.45, -0.45, 1.5, -1.5]) {
      const x = p.x + t.z * off * (W.HALF + 5), z = p.z - t.x * off * (W.HALF + 5);
      if (clearOf(x, z) && views.every(v => sees(x, z, v))) { spots.push({ i, x, z, y: W.height(x, z) + (k % 3 === 0 ? 2.1 : k % 3 === 1 ? 3.6 : 6.8) }); break; }
    }
  }
  let cur = null, held = 0;
  const v = new THREE.Vector3();
  return {
    cut() { cur = null; },
    update(dt, camera, car, idx) {
      held += dt;
      // aim for the camera a little way ahead of the tractor
      const want = spots.reduce((best, s) => { const d = Math.abs(wrap(s.i - idx - Math.round(18 / W.ds))); return d < best.d ? { s, d } : best; }, { s: spots[0], d: 1e9 }).s;
      if (!cur || (want !== cur && held > 2.2)) { cur = want; held = 0; }
      camera.position.set(cur.x, cur.y, cur.z); camera.up.set(0, 1, 0); camera.lookAt(v.set(car.x, car.alt + 1.4, car.z));
      const d = Math.hypot(car.x - cur.x, car.z - cur.z);
      camera.fov = clamp(2 * Math.atan(4.6 / Math.max(d, 4)) * 57.3 * (camera.aspect < 1 ? 1.7 : 1), 11, 62);
    }
  };
}
