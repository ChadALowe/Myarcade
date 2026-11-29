// Farm Licence: four short driving tests in the show arena.
import * as THREE from 'three';
const clamp = THREE.MathUtils.clamp;
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));

export const LICENCES = {
  lic_stop: { name: 'Stop at the gate', licence: true, track: 'arena', help: 'Reach 25 mph, then stop with your nose as close to the line as you can. Going over fails.' },
  lic_slalom: { name: 'Cone slalom', licence: true, track: 'arena', help: 'Weave past six cones on the side shown at the top. Hit one: +2s. Wrong side: +5s.' },
  lic_bay: { name: 'Reverse into the bay', licence: true, track: 'arena', pedals: true, help: 'Back the tractor into the marked bay and stop straight. Hold REVERSE to go backwards, GO to pull forwards.' },
  lic_trailer: { name: 'Reverse the trailer', licence: true, track: 'arena', pedals: true, help: 'Put the trailer in the bay. When reversing, steer the opposite way first, then follow it round.' }
};

const paint = (c, extra) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...extra });
function box(root, mat, w, h, d, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = h > 0.2; m.receiveShadow = true; root.add(m); return m; }
function sign(root, text, x, y, z, w = 3) {
  const c = document.createElement('canvas'); c.width = 384; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#ece3c6'; g.fillRect(0, 0, 384, 128); g.fillStyle = '#23412b'; g.font = '900 62px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 192, 66, 360);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t })); s.scale.set(w, w / 3, 1); s.position.set(x, y, z); root.add(s); return s;
}
/** Things that fall over when touched. */
function markers(root, sfx) {
  const list = [], orange = paint(0xe8580c), white = paint(0xeee8d8), timber = paint(0x6a4a2c);
  return {
    hits: 0,
    cone(x, z, y = 0.1) {
      const g = new THREE.Group(), body = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.05, 14), orange), band = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.18, 14), white);
      body.position.y = 0.55; band.position.y = 0.57; body.castShadow = true; g.add(body, band); g.position.set(x, y, z); root.add(g); list.push({ g, x, z, r: 0.35, down: 0 });
    },
    post(x, z, y = 0.1) { const g = new THREE.Group(); box(g, timber, 0.24, 1.4, 0.24, 0, 0.7, 0); box(g, white, 0.26, 0.2, 0.26, 0, 1.25, 0); g.position.set(x, y, z); root.add(g); list.push({ g, x, z, r: 0.18, down: 0 }); },
    /** circles: [x, z, radius] covering whatever is being driven */
    check(dt, circles) {
      for (const m of list) {
        if (!m.down) for (const [x, z, r] of circles) {
          const d = Math.hypot(m.x - x, m.z - z);
          if (d < r + m.r) { m.down = 0.001; m.ax = (m.z - z) / (d || 1); m.az = -(m.x - x) / (d || 1); this.hits++; sfx.thud(0.35); break; }
        }
        if (m.down && m.down < 1) { m.down = Math.min(1, m.down + dt * 3.5); m.g.setRotationFromAxisAngle(new THREE.Vector3(m.ax, 0, m.az).normalize(), m.down * 1.45); }
      }
    }
  };
}
// the tractor's own footprint, a little tighter than its crash hull so near misses count as clean
const body = car => { const k = car.spec.mass > 1.6 ? 1.3 : car.spec.mass < 0.85 ? 0.85 : 1, s = Math.sin(car.h), c = Math.cos(car.h); return [1.2, 0, -1.0].map(f => [car.x + s * f, car.z + c * f, 1.0 * k]); };
const place = (W, car, x, z, h) => Object.assign(car, { x, z, h, vx: 0, vz: 0, vf: 0, yaw: 0, steer: 0, gear: 1, ground: undefined, alt: W.height(x, z) });
const result = (title, medal, score, rows) => ({ title, medal, score, prize: 0, rows });
const grade = (v, [g, s, b]) => v <= g ? 3 : v <= s ? 2 : v <= b ? 1 : 0;

function stopTest({ W, player, root, sfx }) {
  const Z = -55, LINE = 30, car = player.car, nose = (car.spec.lamps?.[2] ?? 2.15) + 0.15;
  place(W, car, -72, Z, Math.PI / 2);
  box(root, paint(0xd8301c), 0.45, 0.04, 11, LINE + 0.22, 0.13, Z);
  for (const s of [-1, 1]) box(root, paint(0x6a4a2c), 0.3, 2.2, 0.3, LINE + 0.6, 1.1, Z + s * 5.8);
  for (const d of [30, 20, 10]) sign(root, d + 'm', LINE - d, 1, Z + 7.2, 2.2);
  sign(root, 'STOP', LINE + 0.6, 2.9, Z + 5.8, 3);
  let peak = 0, done = false;
  const toGo = () => LINE - (car.x + nose);
  return {
    control(ctl) { ctl.steer *= 0.3; ctl.boost = false; if (done) { ctl.gas = false; ctl.brake = car.vf > 0.3; } },
    update(dt, time, live) {
      if (!live || done) return null;
      peak = Math.max(peak, car.vf);
      const gap = toGo(), stopped = time > 2 && car.vf < 0.3;
      if (!stopped && gap > -5) return null;
      done = true;
      const fast = peak >= 11.1, medal = fast && gap >= -0.05 ? grade(gap, [1.2, 3, 6]) : 0;
      return result(gap < -0.05 ? 'Over the line!' : !fast ? 'Not fast enough' : 'Stopped', medal, medal * 1000 - Math.round(Math.abs(gap) * 10),
        [['Stopped short by', gap < 0 ? 'over' : gap.toFixed(1) + 'm'], ['Top speed', Math.round(peak * 2.237) + ' mph'], ['Gold needs', 'within 1.2m at 25+ mph']]);
    },
    meter() { const mph = Math.round(peak * 2.237); return { label: `${Math.max(0, toGo()).toFixed(0)}m to the line · ${mph >= 25 ? 'fast enough ✓' : 'reach 25 mph'}`, value: clamp(1 - toGo() / 80, 0, 1) }; },
    get toGo() { return toGo(); }, get peak() { return peak; }
  };
}

function slalomTest({ W, player, root, sfx, flash }) {
  const Z = -55, car = player.car, XS = [-46, -29, -12, 5, 22, 39], FINISH = 54;
  place(W, car, -72, Z, Math.PI / 2);
  const m = markers(root, sfx); XS.forEach(x => m.cone(x, Z, 0.12));
  // heading east, your left is the -Z side
  const side = i => i % 2 ? 1 : -1, word = i => side(i) < 0 ? '← LEFT' : 'RIGHT →';
  const signs = XS.map((x, i) => sign(root, word(i), x, 3.6, Z, 1.7));
  box(root, paint(0xeee6cc), 0.4, 0.04, 11, FINISH, 0.13, Z);
  let next = 0, misses = 0, done = false;
  const total = time => time + m.hits * 2 + misses * 5;
  return {
    control(ctl) { ctl.boost = false; ctl.limit = 0.72; if (done) { ctl.gas = false; ctl.brake = car.vf > 0.3; } },
    update(dt, time, live) {
      if (!live || done) return null;
      const before = m.hits; m.check(dt, body(car)); if (m.hits > before) flash('Cone down  +2s', 0.9, true);
      if (next < XS.length && car.x > XS[next]) { if (Math.sign(car.z - Z) !== side(next)) { misses++; flash('Wrong side  +5s', 0.9, true); } signs[next++].visible = false; }
      if (car.x < FINISH && time < 90) return null;
      done = true;
      const t = total(time), medal = car.x >= FINISH ? grade(t, [13, 16, 24]) : 0;
      return result(medal ? 'Clear round' : 'Try again', medal, medal * 1000 - Math.round(t * 10), [['Time with penalties', t.toFixed(1) + 's'], ['Cones hit', String(m.hits)], ['Wrong side', String(misses)], ['Gold needs', '13s']]);
    },
    meter() { return { label: next < XS.length ? `Cone ${next + 1}: pass ${word(next)}` : 'To the finish line', value: next / XS.length }; },
    get target() { return next < XS.length ? { x: XS[next], z: Z + side(next) * 2.7 } : { x: FINISH + 10, z: Z }; }
  };
}

function reverseTest({ W, player, root, sfx, flash, props }, towing) {
  const car = player.car, back = 1.75 + (car.spec.tail || 0);
  const wide = car.spec.mass > 1.6 ? 5.4 : towing ? 4.4 : 4.3;
  const bay = towing ? { x: -17, z: 49, len: 7, wide: 4.5 } : { x: -15, z: 48, len: 6.4, wide };
  place(W, car, towing ? 9 : 4, towing ? 45.5 : 44, Math.PI / 2);
  const m = markers(root, sfx), y = W.height(bay.x, bay.z) + 0.02, white = paint(0xf0ead6), x0 = bay.x - bay.len / 2, x1 = bay.x + bay.len / 2;
  const floor = box(root, paint(0x5b8f3c, { transparent: true, opacity: 0.45 }), bay.len, 0.03, bay.wide, bay.x, y + 0.06, bay.z);
  for (const s of [-1, 1]) {
    const z = bay.z + s * bay.wide / 2;
    box(root, white, bay.len, 0.05, 0.16, bay.x, y + 0.09, z);
    for (const x of [x0, bay.x, x1]) m.post(x, z, y);
  }
  box(root, white, 0.16, 0.05, bay.wide, x0, y + 0.09, bay.z);
  sign(root, 'BAY', x0 - 0.4, 2.3, bay.z, 2.2);
  let trailer = null; const T = { x: 0, z: 0, h: car.h };
  const hitch = () => ({ x: car.x - Math.sin(car.h) * back, z: car.z - Math.cos(car.h) * back });
  const poseTrailer = () => { trailer.position.set(T.x, W.height(T.x, T.z), T.z); trailer.rotation.y = T.h; };
  if (towing) {
    trailer = props.getObjectByName('trailer').clone(); trailer.position.set(0, 0, 0);
    trailer.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.shared = true; } }); root.add(trailer);
    const p = hitch(); T.x = p.x - Math.sin(T.h) * 2.9; T.z = p.z - Math.cos(T.h) * 2.9; poseTrailer();
  }
  let still = 0, done = false, folded = false, jacks = 0, coasting = false;
  const thing = () => towing ? { x: T.x, z: T.z, h: T.h } : { x: car.x, z: car.z, h: car.h };
  const inBay = () => { const o = thing(); return o.x > x0 + (towing ? 1.2 : 1.4) && o.x < x1 - (towing ? 1.6 : 1.7) && Math.abs(o.z - bay.z) < (towing ? 0.8 : 0.7) && Math.abs(angle(o.h - Math.PI / 2)) < (towing ? 0.26 : 0.2); };
  return {
    // GO and REVERSE only, at a walking pace
    control(ctl) { coasting = !ctl.pedal && !ctl.brake; ctl.gas = ctl.pedal && !ctl.brake && !done; ctl.boost = false; ctl.limit = 0.24; if (done) ctl.brake = Math.abs(car.vf) > 0.3; },
    update(dt, time, live) {
      if (coasting) { const k = Math.exp(-4 * dt); car.vx *= k; car.vz *= k; car.vf *= k; } // let go and it stops
      if (car.vf < -2.3) { const k = -2.3 / car.vf; car.vx *= k; car.vz *= k; car.vf = -2.3; }
      if (towing) {
        const p = hitch(); let h = Math.atan2(p.x - T.x, p.z - T.z), rel = angle(h - car.h);
        const over = Math.abs(rel) > 1.2;
        if (over) { rel = clamp(rel, -1.2, 1.2); h = car.h + rel; if (!folded) { jacks++; flash('Jackknifed! Pull forward', 1.4, true); } if (car.vf < 0) { car.x -= car.vx * dt; car.z -= car.vz * dt; car.vx = car.vz = car.vf = 0; } }
        folded = over || (folded && Math.abs(rel) > 1.0);
        T.h = h; T.x = p.x - Math.sin(h) * 2.9; T.z = p.z - Math.cos(h) * 2.9; poseTrailer();
      }
      if (!live || done) return null;
      const circles = body(car);
      if (towing) for (const f of [0.9, -1.0]) circles.push([T.x + Math.sin(T.h) * f, T.z + Math.cos(T.h) * f, 1.25]);
      const before = m.hits; m.check(dt, circles); if (m.hits > before) flash('Post down  +5s', 0.9, true);
      const there = inBay();
      floor.material.color.set(there ? 0xffc928 : 0x5b8f3c);
      still = there && Math.abs(car.vf) < 0.25 ? still + dt : 0;
      if (still < 0.8 && time < 180) return null;
      done = true;
      const t = time + m.hits * 5, parked = still >= 0.8, medal = parked ? grade(t, towing ? [35, 60, 180] : [18, 32, 180]) || 1 : 0;
      return result(parked ? 'Parked!' : 'Out of time', medal, medal * 1000 - Math.round(t), [['Time with penalties', t.toFixed(1) + 's'], ['Posts hit', String(m.hits)], ...(towing ? [['Jackknifes', String(jacks)]] : []), ['Gold needs', towing ? '35s' : '18s']]);
    },
    meter() {
      const o = thing(), d = Math.hypot(o.x - bay.x, o.z - bay.z);
      return { label: inBay() ? 'In the bay: hold still' : `${d.toFixed(0)}m to the bay · posts hit ${m.hits}`, value: inBay() ? still / 0.8 : clamp(1 - d / 30, 0, 1) };
    },
    // watch from beyond the bay, so the tractor backs towards you and left stays left
    view(camera, portrait) {
      // frame the tractor and the bay together, kept clear of the buttons along the bottom
      const o = thing(), front = Math.max(car.x + 3, o.x + 3), rear = Math.min(bay.x - bay.len / 2, o.x - 3);
      const span = Math.max(12, front - rear), mz = (o.z + bay.z) / 2, lx = (front + rear) / 2 - span * (portrait ? 0.06 : 0.12);
      const slant = (portrait ? 14 : 10) + span * (portrait ? 1.15 : 1.35), tilt = 0.96;
      camera.position.set(lx - slant * Math.cos(tilt), slant * Math.sin(tilt), mz);
      camera.lookAt(lx, 0, mz); camera.fov = portrait ? 66 : 50;
    },
    get state() { return { car: { x: car.x, z: car.z, h: car.h }, trailer: towing ? { ...T } : null, bay }; }
  };
}

export const LICENCE_BUILDERS = {
  lic_stop: stopTest, lic_slalom: slalomTest,
  lic_bay: ctx => reverseTest(ctx, false), lic_trailer: ctx => reverseTest(ctx, true)
};
