// Signature events: Bale Run, Tractor Pull and the ploughing match.
import * as THREE from 'three';
import { gridCar } from './vehicle.js';
import { makeRuts } from './effects.js';
import { LICENCES, LICENCE_BUILDERS } from './licence.js';
const rr = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;
const medalFor = (v, [g, s, b]) => v >= g ? 3 : v >= s ? 2 : v >= b ? 1 : 0;

export const EVENTS = {
  balerun: { name: 'Bale Run', track: 'farmyard', help: 'Two laps with 12 bales on a trailer. Ease off for corners and jumps or you will shed them.' },
  pull: { name: 'Tractor Pull', track: 'arena', manual: true, help: 'Drag the sled as far as you can. Tap SHIFT when the rev bar turns green, save boost for the end, and stay between the lines.' },
  plough: { name: 'Ploughing Match', track: 'arena', help: 'Cut three straight furrows along the string line. Small taps steer best.' }
};

function cloneProp(props, name) {
  const o = props.getObjectByName(name).clone(); o.position.set(0, 0, 0);
  o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.shared = true; } });
  return o;
}
function label(text, w = 2, h = 1) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#ece3c6'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#23412b'; g.font = '900 64px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t })); m.scale.set(w, h, 1); return m;
}

/* ---------------- Bale Run ---------------- */
function baleRun({ W, player, root, props, sfx, flash }) {
  const LAPS = 2, trailer = cloneProp(props, 'trailer'); trailer.rotation.order = 'YXZ'; root.add(trailer);
  const cargo = [], fallen = [];
  for (let layer = 0; layer < 2; layer++) for (let row = 0; row < 3; row++) for (const s of [-1, 1]) {
    const b = cloneProp(props, 'sqbale'); b.position.set(s * 0.47, 1.1 + layer * 0.56, -0.95 + row * 1.05); trailer.add(b);
    cargo.push({ m: b, home: b.position.clone(), layer });
  }
  const T = { x: 0, z: 0, h: 0, strain: 0, wob: 0, lat: 0 };
  const hitch = () => { const c = player.car, back = 1.75 + (c.spec.tail || 0); return { x: c.x - Math.sin(c.h) * back, z: c.z - Math.cos(c.h) * back }; };
  function place() { const c = player.car, p = hitch(); T.h = c.h; T.x = p.x - Math.sin(c.h) * 2.9; T.z = p.z - Math.cos(c.h) * 2.9; }
  place();
  function drop(n, why) {
    for (let k = 0; k < n && cargo.length; k++) {
      const top = cargo.filter(b => b.layer === Math.max(...cargo.map(q => q.layer)));
      const b = top[(Math.random() * top.length) | 0]; cargo.splice(cargo.indexOf(b), 1);
      const wp = b.m.getWorldPosition(new THREE.Vector3()); trailer.remove(b.m); root.add(b.m); b.m.position.copy(wp);
      const side = -Math.sign(T.lat || rr(-1, 1)), c = player.car;
      fallen.push({ m: b.m, v: new THREE.Vector3(c.vx * 0.6 + Math.cos(T.h) * side * rr(2, 5), rr(2, 4.5), c.vz * 0.6 - Math.sin(T.h) * side * rr(2, 5)), spin: rr(-6, 6), rest: false });
      sfx.cargo();
    }
    flash(`${why} ${cargo.length} bales left`, 1.4, true);
  }
  return {
    laps: LAPS,
    control(ctl) { ctl.pull = 0.9; ctl.limit = (ctl.limit ?? 1) * 0.93; },
    onEvent(e) {
      if (e.type === 'land' && e.air > 0.47) drop(Math.min(3, 1 + Math.floor((e.air - 0.47) / 0.14)), 'Hard landing!');
      if (e.type === 'crash' && e.hit > 5) drop(1, 'Crunch!');
    },
    update(dt, time, live) {
      const c = player.car, p = hitch(), prev = T.h;
      let h = Math.atan2(p.x - T.x, p.z - T.z);
      let rel = Math.atan2(Math.sin(h - c.h), Math.cos(h - c.h)); rel = clamp(rel, -1.15, 1.15); h = c.h + rel;
      T.h = h; T.x = p.x - Math.sin(h) * 2.9; T.z = p.z - Math.cos(h) * 2.9;
      const turn = Math.atan2(Math.sin(h - prev), Math.cos(h - prev)) / Math.max(dt, 1e-3);
      T.lat += (turn * c.vf - T.lat) * Math.min(1, 5 * dt);
      // the load shifts when cornering forces build, and settles when you ease off
      const over = Math.max(0, Math.abs(T.lat) - 10.5) / 8 + (c.surf.name === 'Grass' && Math.abs(c.vf) > 12 ? 0.12 : 0);
      if (live) T.strain = Math.max(0, T.strain + (over * 1.5 - (over > 0 ? 0 : 0.7)) * dt);
      if (T.strain >= 1) { T.strain = 0.45; drop(1, 'Too fast!'); }
      const ground = W.height(T.x, T.z), hy = c.alt + 0.05;
      T.wob += dt * 17;
      trailer.position.set(T.x, ground, T.z);
      trailer.rotation.set(-Math.atan2(hy - ground, 2.9) * 0.8, h, clamp(T.lat * 0.006, -0.09, 0.09));
      for (const b of cargo) b.m.position.x = b.home.x + Math.sin(T.wob + b.home.z) * T.strain * 0.07 * (b.layer + 1) - clamp(T.lat * 0.003, -0.06, 0.06) * (b.layer + 1);
      for (const f of fallen) {
        if (f.rest) continue;
        f.v.y -= 14 * dt; f.m.position.addScaledVector(f.v, dt); f.m.rotation.x += f.spin * dt; f.m.rotation.z += f.spin * 0.6 * dt;
        const floor = W.height(f.m.position.x, f.m.position.z);
        if (f.m.position.y < floor) { f.m.position.y = floor; if (Math.abs(f.v.y) < 2) { f.rest = true; f.m.rotation.set(0, f.m.rotation.y, 0); } else { f.v.y *= -0.3; f.v.x *= 0.55; f.v.z *= 0.55; f.spin *= 0.5; } }
      }
      if (live && c.laps >= LAPS) {
        const n = cargo.length, medal = time <= 82 && n >= 10 ? 3 : time <= 96 && n >= 7 ? 2 : time <= 130 && n >= 4 ? 1 : 0;
        return { title: 'Delivered!', medal, score: n * 1000 - Math.round(time), prize: n * 60 + Math.max(0, Math.round(95 - time)) * 8,
          rows: [['Bales delivered', `${n} of 12`], ['Time', time.toFixed(1) + 's'], ['Gold needs', '10 bales in 82s']] };
      }
      return null;
    },
    meter() { return { label: `${cargo.length} bales · load`, value: T.strain }; },
    reset() { place(); },
    get bales() { return cargo.length; }, get strain() { return T.strain; }, get lat() { return T.lat; },
    dispose() {}
  };
}

/* ---------------- Tractor Pull ---------------- */
function tractorPull({ W, player, root, props, flash }) {
  const Z = -55, X0 = -86, car = player.car;
  Object.assign(car, { x: X0, z: Z, h: Math.PI / 2, ground: undefined, alt: W.height(X0, Z) });
  const sled = cloneProp(props, 'sled'), weight = cloneProp(props, 'sledweight'); sled.add(weight); weight.position.set(0, 0.4, 3.0); root.add(sled);
  const line = new THREE.MeshStandardMaterial({ color: 0xeee6cc, roughness: 0.9 });
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(178, 0.03, 0.22), line); m.position.set(X0 + 87, 0.13, Z + s * 4.2); root.add(m); }
  for (let d = 20; d <= 170; d += 10) { const s = label(d + 'm', 2.2, 1.1); s.position.set(X0 + d, 1.1, Z + 6.2); root.add(s); }
  let dist = 0, still = 0, done = false, drift = 0, phase = rr(0, 6);
  return {
    control(ctl) { ctl.manual = true; ctl.brake = false; ctl.gas = !done; ctl.steer *= 0.32; if (done) ctl.boost = false; },
    update(dt, time, live) {
      dist = Math.max(dist, car.x - X0);
      if (live && !done) {
        // the weight slides forward as you go, digging the sled in
        const drag = (0.9 + dist * 0.072) * (car.spec.sled || 1);
        car.vx -= Math.sin(car.h) * Math.sign(car.vf) * Math.min(Math.abs(car.vf), drag * dt); car.vz -= Math.cos(car.h) * Math.sign(car.vf) * Math.min(Math.abs(car.vf), drag * dt);
        phase += dt;
        drift = Math.sin(phase * 1.9) * 0.6 + Math.sin(phase * 3.7) * 0.4;
        car.h += drift * Math.min(1, dist / 60) * 0.11 * dt * Math.min(1, car.vf / 4);
        still = time > 2.5 && car.vf < 1.1 ? still + dt : 0;
        const out = Math.abs(car.z - Z) > 4.2;
        if (still > 0.8 || out || dist > 168) {
          done = true;
          const d = +dist.toFixed(1);
          return { title: out ? 'Over the line!' : d > 168 ? 'Full pull!' : 'Pull over', medal: medalFor(d, [140, 122, 95]), score: d, prize: Math.round(d * 6),
            rows: [['Distance', d + 'm'], ['Gold needs', '140m']] };
        }
      }
      const back = 2.1 + (car.spec.tail || 0), hx = car.x - Math.sin(car.h) * back, hz = car.z - Math.cos(car.h) * back;
      sled.position.set(hx, W.height(hx, hz), hz); sled.rotation.y = car.h + Math.PI;
      weight.position.z = 3.0 - Math.min(1, dist / 120) * 2.5;
      return null;
    },
    meter() { return { label: `${dist.toFixed(0)}m · lane`, value: Math.min(1, Math.abs(car.z - Z) / 4.2) }; },
    reset() {}, onEvent() {},
    get dist() { return dist; },
    dispose() {}
  };
}

/* ---------------- Ploughing ---------------- */
function ploughing({ W, player, root, props, parts, flash }) {
  const ROWS = [36, 46, 56], X0 = -38, X1 = 38, car = player.car;
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(94, 34), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: stubble(), polygonOffset: true, polygonOffsetFactor: -1 }));
  soil.rotation.x = -Math.PI / 2; soil.position.set(0, 0.04, 46); soil.receiveShadow = true; root.add(soil);
  const furrows = makeRuts(root, 2200);
  const plough = cloneProp(props, 'plough'); root.add(plough);
  const string = new THREE.Mesh(new THREE.BoxGeometry(76, 0.05, 0.17), new THREE.MeshBasicMaterial({ color: 0xffe14d })); root.add(string);
  const flags = [0, 1].map(() => {
    const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 6), new THREE.MeshStandardMaterial({ color: 0xece6d0 })), cloth = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.9), new THREE.MeshStandardMaterial({ color: 0xd8381f }));
    pole.position.y = 1.5; cloth.position.set(0, 2.7, 0.45); g.add(pole, cloth); root.add(g); return g;
  });
  let row = 0, dir = 1, sum = 0, n = 0, scores = [], last = null, wander = rr(0, 6), done = false, settle = 0;
  function startRow() {
    dir = row % 2 ? -1 : 1;
    const x = dir > 0 ? X0 - 3 : X1 + 3, off = (row % 2 ? -1 : 1) * 0.7;
    Object.assign(car, { x, z: ROWS[row] + off, h: dir * Math.PI / 2, vx: 0, vz: 0, vf: 0, yaw: 0, steer: 0, gear: 1, ground: undefined, alt: W.height(x, ROWS[row]) });
    string.position.set(0, 0.2, ROWS[row]);
    flags[0].position.set(X0 - 1, 0, ROWS[row]); flags[1].position.set(X1 + 1, 0, ROWS[row]);
    sum = 0; n = 0; last = null; settle = 1;
  }
  startRow();
  return {
    control(ctl) { ctl.limit = 0.34; ctl.boost = false; ctl.steer *= 0.24; ctl.manual = false; },
    update(dt, time, live) {
      const sin = Math.sin(car.h), cos = Math.cos(car.h);
      const hb = 1.8 + (car.spec.tail || 0); plough.position.set(car.x - sin * hb, W.height(car.x, car.z), car.z - cos * hb); plough.rotation.y = car.h;
      settle = Math.max(0, settle - dt);
      if (!live || done) return null;
      const inside = car.x > X0 && car.x < X1;
      // stones and soft patches nudge the nose, so the line needs minding
      wander += dt;
      if (inside) car.h += (Math.sin(wander * 1.4 + row) + Math.sin(wander * 2.9)) * 0.016 * dt * Math.min(1, car.vf / 4);
      if (inside) {
        const dev = car.z - ROWS[row]; sum += dev * dev * dt; n += dt;
        const edges = [];
        for (let k = 0; k < 3; k++) {
          const back = 2.9 + k * 0.62, side = -0.2 - k * 0.3, x = car.x - sin * back + cos * side, z = car.z - cos * back - sin * side;
          edges.push({ l: [x - cos * 0.2, 0.1, z + sin * 0.2], r: [x + cos * 0.2, 0.1, z - sin * 0.2], x, z });
        }
        if (!last) last = edges;
        else if (Math.hypot(edges[0].x - last[0].x, edges[0].z - last[0].z) > 0.45) {
          edges.forEach((e, i) => furrows.add(last[i], e, [0.032, 0.016, 0.006], 0.97)); last = edges;
          if (Math.random() < 0.4) parts.emit(edges[1].x, 0.2, edges[1].z, rr(-1, 1), rr(1, 2.5), rr(-1, 1), '#3b2816', 0.3, 0.5, 9, 0.6, 0.8);
        }
        furrows.flush();
      }
      if (!settle && (dir > 0 ? car.x > X1 + 2 : car.x < X0 - 2) || Math.abs(car.z - ROWS[row]) > 7) {
        const rms = n > 4 && Math.abs(car.z - ROWS[row]) <= 7 ? Math.sqrt(sum / n) : 9;
        const score = Math.round(100 * clamp(1 - (rms - 0.12) / 1.25, 0, 1)); scores.push(score);
        flash(`Furrow ${row + 1}: ${score} points`, 2, true);
        if (++row < ROWS.length) startRow();
        else {
          done = true;
          const total = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
          return { title: 'Ploughing judged', medal: medalFor(total, [85, 70, 50]), score: total, prize: total * 8,
            rows: [...scores.map((s, i) => [`Furrow ${i + 1}`, `${s} / 100`]), ['Overall (gold 85)', `${total} / 100`]] };
        }
      }
      return null;
    },
    meter() {
      const dev = car.z - ROWS[Math.min(row, 2)], metres = Math.abs(dev);
      return { label: `Furrow ${Math.min(row + 1, 3)}/3 · off line ${metres.toFixed(1)}m`, value: Math.min(1, metres / 1.5) };
    },
    reset() {}, onEvent() {},
    get target() { return { z: ROWS[Math.min(row, 2)], dir, row }; }, get scores() { return scores; },
    dispose() { furrows.clear(); soil.material.map.dispose(); }
  };
}
function stubble() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#d9c796'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3800; i++) { g.fillStyle = ['#f0dfa8', '#a89160', '#c4ad74', '#8a7449'][(Math.random() * 4) | 0]; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 5); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 5); t.colorSpace = THREE.SRGBColorSpace; return t;
}

Object.assign(EVENTS, LICENCES);

export function makeEvent(id, ctx) {
  const root = new THREE.Group(); ctx.W.group.add(root);
  const builder = { balerun: baleRun, pull: tractorPull, plough: ploughing }[id] ?? LICENCE_BUILDERS[id];
  const ev = builder({ ...ctx, root });
  ev.reset ??= () => {}; ev.onEvent ??= () => {};
  const dispose = ev.dispose ?? (() => {});
  ev.dispose = () => { dispose(); ctx.W.group.remove(root); };
  ev.id = id; return ev;
}
