// Driving physics, collisions, race progress and rival drivers. Players and rivals share drive().
import * as THREE from 'three';
import { N, BX, BZ } from './dims.js';
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const wrap = d => ((d % N) + N + N / 2) % N - N / 2;

export const SPECS = {
  oldbess: { name: 'Old Bess', blurb: '1950s open-seat classic', stats: [2, 2, 3, 3], max: 18.2, acc: 6.8, hand: 1.04, pitch: 0.88, paint: 0x6f7e84,
    exhaust: [0.37, 2.45, 0.75], eye: [0, 2.46, -0.80], dial: [0, 1.87, 0.17] },
  meadowlark: { name: 'Meadowlark', blurb: 'Everyday utility, easy to drive', stats: [3, 3, 3, 3], max: 19.6, acc: 7.4, hand: 1.0, pitch: 1.0, paint: 0x1f5a35,
    exhaust: [0.34, 3.0, 0.4], eye: [0, 2.56, -0.72], dial: [0, 2.01, 0.22] },
  redbaron: { name: 'Red Baron', blurb: '1970s muscle: quick, but runs wide', stats: [4, 3, 2, 3], max: 21.0, acc: 7.5, hand: 0.91, pitch: 1.12, paint: 0x9c1a12,
    exhaust: [0.3, 3.02, 0.55], eye: [0, 2.56, -0.72], dial: [0, 2.01, 0.22] },
  // lamps: front x, y, z then rear x, y, z. tail: how much further back a hitch sits.
  pip: { name: 'Pip 25', blurb: 'Tiny, nippy and turns on a sixpence', stats: [1, 4, 5, 2], max: 17.4, acc: 8.1, hand: 1.14, pitch: 1.35, paint: 0xde6810,
    mass: 0.7, sled: 1.12, tail: -0.3, lamps: [0.13, 1.22, 1.56, 0.78, 0.98, -1.48], exhaust: [0.2, 2.22, 0.5], eye: [0, 2.22, -0.59], dial: [0, 1.67, 0.35] },
  hedgehopper: { name: 'Hedgehopper', blurb: 'Narrow orchard tractor that darts through gaps', stats: [2, 3, 5, 2], max: 18.4, acc: 7.4, hand: 1.13, pitch: 1.2, paint: 0x7e8e26,
    mass: 0.8, sled: 1.06, tail: -0.1, lamps: [0.1, 1.25, 1.93, 0.7, 1.14, -1.66], exhaust: [-0.4, 2.1, 0.03], eye: [0, 2.3, -0.72], dial: [0, 1.75, 0.22] },
  bramble: { name: 'Bramble 4x4', blurb: 'Hill farm workhorse that shrugs off mud', stats: [2, 3, 3, 5], max: 18.5, acc: 7.4, hand: 1.0, pitch: 0.96, paint: 0x682042,
    mass: 1.15, sled: 0.95, tail: 0.05, lamps: [0.23, 1.84, 1.98, 1.1, 1.48, -1.98], exhaust: [0.37, 3.14, 0.4], eye: [0, 2.58, -0.72], dial: [0, 2.03, 0.22] },
  haymaker: { name: 'Haymaker', blurb: 'Big modern row-crop: fast, but takes its time', stats: [4, 2, 2, 4], max: 20.8, acc: 6.8, hand: 0.92, pitch: 0.8, paint: 0x0e6c70,
    mass: 1.35, sled: 0.92, tail: 0.28, cam: 1.08, lamps: [0.15, 1.68, 2.35, 1.28, 1.88, -2.02], exhaust: [0.64, 3.36, 0.5], eye: [0, 2.74, -0.72], dial: [0, 2.19, 0.22] },
  roadrunner: { name: 'Road Runner', blurb: 'High-speed haulage: flies on the lanes, hates mud', stats: [5, 3, 3, 1], max: 22.0, acc: 7.4, hand: 1.0, pitch: 1.18, paint: 0x164aa8,
    mass: 1.0, sled: 1.03, tail: 0, lamps: [0.22, 1.3, 2.22, 1.05, 1.2, -1.96], exhaust: [0.56, 3.24, -1.25], eye: [0, 2.54, -0.72], dial: [0, 1.99, 0.22] },
  ox: { name: 'The Ox', blurb: 'Giant on twin tyres: slow to wake, hard to stop', stats: [3, 1, 1, 5], max: 19.6, acc: 6.4, hand: 0.85, pitch: 0.65, paint: 0xc47a08,
    mass: 1.9, sled: 0.86, tail: 0.25, cam: 1.18, lamps: [0.34, 2.14, 2.46, 1.5, 1.93, -1.74], exhaust: [0.74, 3.62, 0.44], eye: [0, 2.92, -0.66], dial: [0, 2.37, 0.28] },
  thundermuck: { name: 'Thunder Muck', blurb: 'Tractor-pull monster: ferocious in a straight line', stats: [5, 5, 1, 3], max: 22.0, acc: 8.8, hand: 0.84, pitch: 0.72, paint: 0x141218,
    mass: 1.25, sled: 0.84, tail: 0.38, cam: 1.08, lamps: [0.1, 1.08, 2.3, 0.5, 1.3, -1.34], exhaust: [0.6, 2.68, 0.62], eye: [0, 2.96, -0.74], dial: [0, 2.01, 0.24] }
};
export const SURF = {
  concrete: { name: 'Concrete', max: 1.02, acc: 1.05, grip: 8.6, bump: 0.12, dust: '#c9c4b6', puff: 0.06 },
  road: { name: 'Track', max: 1, acc: 1, grip: 7.5, bump: 0.35, dust: '#b39770', puff: 0.4 },
  grass: { name: 'Grass', max: 0.70, acc: 0.75, grip: 5.2, bump: 1.0, dust: '#8d8458', puff: 0.2 },
  mud: { name: 'Mud!', max: 0.52, acc: 0.6, grip: 2.4, bump: 0.6, dust: '#3d2a1a', puff: 1 },
  bog: { name: 'Deep mud!', max: 0.55, acc: 0.65, grip: 2.2, bump: 0.8, dust: '#332214', puff: 1 },
  water: { name: 'Splash!', max: 0.66, acc: 0.65, grip: 4.2, bump: 0.5, dust: '#cfe3ea', puff: 1 }
};
const GEARS = [0.38, 0.6, 0.81, 1.0], PULL = [1.14, 1.06, 1.0, 0.96], GRAV = 14, AXLE_F = 1.45, AXLE_R = -0.9;

export function newCar(spec) {
  return { spec, x: 0, z: 0, h: 0, vx: 0, vz: 0, vf: 0, yaw: 0, steer: 0, boost: 1, boosting: false, surf: SURF.road, spin: 0, dist: 0,
    pitch: 0, pv: 0, roll: 0, rv: 0, y: 0, yv: 0, lane: 0, alt: 0, vy: 0, air: 0, tp: 0, tr: 0, gear: 1, rev: 0, surge: 0, bogged: 0, dirt: 0, events: [], idx: 0, prog: 0, laps: 0, lapStart: 0, finish: null, stuck: 0, off: 0 };
}
export function putCar(W, car, i, lateral = 0) {
  const p = W.samples[i], t = W.tangents[i];
  const x = p.x + t.z * lateral, z = p.z - t.x * lateral;
  Object.assign(car, { lane: 0, ground: undefined, x, z, h: Math.atan2(t.x, t.z), vx: 0, vz: 0, vf: 0, yaw: 0, steer: 0, idx: i, stuck: 0, off: 0, alt: W.height(x, z), vy: 0, air: 0, tp: 0, tr: 0, gear: 1, surge: 0, bogged: 0 });
}
export function gridCar(W, car, back, lateral) {
  const k = Math.round(back / W.ds);
  putCar(W, car, (N - k) % N, lateral);
  Object.assign(car, { prog: -k, laps: 0, lapStart: 0, finish: null, boost: 1, dirt: 0, events: [], pitch: 0, roll: 0, y: 0, pv: 0, rv: 0, yv: 0 });
}

/** ctl: {steer:-1..1, gas, brake, boost}; power scales rivals' pace; turn is how fast the wheel moves */
export function drive(W, car, ctl, dt, power = 1) {
  const sp = car.spec, near = W.nearest(car.x, car.z);
  const was = car.surf;
  const S = W.inWater(car.x, car.z) ? SURF.water : W.bog?.(car.x, car.z) ? SURF.bog : W.inMud(car.x, car.z) ? SURF.mud
    : near.d < W.HALF + 0.4 ? (W.isConcrete(near.i) ? SURF.concrete : SURF.road) : W.shortcut && W.shortcut.at(car.x, car.z).d < 3.4 ? SURF.road : SURF.grass;
  car.surf = S;
  if (S === SURF.water && was !== SURF.water && Math.abs(car.vf) > 4 && car.air <= 0) car.events.push({ type: 'splash', v: car.vf });
  // rain makes loose ground slippery; mud tyres and a good mud rating help
  const wet = W.wet || 0, mudSkill = ((sp.stats?.[3] ?? 3) - 3) * 0.045 + (sp.mudUp || 0);
  const soft = S === SURF.mud || S === SURF.bog;
  const sMax = S.max + (soft ? mudSkill : 0), sGrip = S.grip * (1 - wet * 0.3) * (soft ? 1 + mudSkill * 2 : 1);
  let fx = Math.sin(car.h), fz = Math.cos(car.h);
  let vf = car.vx * fx + car.vz * fz;
  const lx = car.vx - fx * vf, lz = car.vz - fz * vf, before = vf;
  const flying = car.air > 0.08;
  car.boosting = !flying && !!ctl.boost && car.boost > 0.02 && vf > 1;
  car.boost = clamp(car.boost + (car.boosting ? -0.36 / (sp.tank || 1) : 0.085) * dt, 0, 1);
  car.surge = Math.max(0, car.surge - dt); car.bogged = Math.max(0, car.bogged - dt);
  const top = sp.max * sMax * power, max = top * (car.boosting ? 1.22 : 1) * (car.surge > 0 ? 1.1 : 1) * (ctl.limit ?? 1);
  // gearbox
  const gearTop = g => top * GEARS[g - 1];
  car.rev = clamp(Math.abs(vf) / gearTop(car.gear), 0, 1.05);
  if (ctl.manual) {
    if (ctl.shift && car.gear < 4) {
      const r = car.rev; car.gear++;
      if (r >= 0.84) { car.surge = 1.2; car.boost = Math.min(1, car.boost + 0.16); car.events.push({ type: 'perfect' }); }
      else if (r < 0.62) { car.bogged = 0.8; car.events.push({ type: 'bog' }); }
      else car.events.push({ type: 'shift' });
    }
  } else if (car.gear < 4 && vf > gearTop(car.gear) * 0.93) { car.gear++; car.events.push({ type: 'shift' }); }
  while (car.gear > 1 && Math.abs(vf) < gearTop(car.gear - 1) * 0.68) car.gear--;
  let acc = sp.acc * S.acc * power * (car.boosting ? 1.6 : 1) * (car.surge > 0 ? 1.45 : 1) * (car.bogged > 0 ? 0.35 : 1) * PULL[car.gear - 1] * (ctl.pull ?? 1);
  if (ctl.manual && car.gear < 4 && vf >= gearTop(car.gear)) acc = 0; // on the rev limiter
  if (flying) { /* wheels off the ground: no drive or brakes */ }
  else if (ctl.brake) vf = vf > 0.25 ? Math.max(0, vf - 15 * (1 - wet * 0.25) * dt) : Math.max(-5, vf - 4 * dt);
  else if (ctl.gas || car.boosting) {
    if (vf < max) vf = Math.min(max, vf + acc * (1 - 0.72 * (clamp(vf, 0, max) / max) ** 2) * dt);
    else vf -= (vf - max) * 1.4 * dt;
  } else vf -= vf * Math.min(1, 0.9 * dt);
  if (!flying && (ctl.gas || Math.abs(vf) > 0.3)) vf -= 5.5 * Math.sin(car.tp) * dt; // slopes
  const want = clamp(ctl.steer, -1, 1);
  const rate = (want === 0 || Math.sign(want) !== Math.sign(car.steer)) ? 6 : 2.9;
  car.steer += clamp(want - car.steer, -rate * dt, rate * dt);
  const angle = car.steer * lerp(0.60, 0.30, clamp(Math.abs(vf) / 18, 0, 1));
  const cap = 1.52 * sp.hand;
  const yawT = clamp(vf / 2.4 * Math.tan(angle), -cap, cap);
  car.yaw += ((flying ? car.yaw * 0.6 : yawT) - car.yaw) * Math.min(1, (flying ? 0.8 : sGrip * sp.hand + 1.5) * dt);
  car.h += car.yaw * dt;
  const keep = flying ? 1 : Math.exp(-sGrip * sp.hand * dt);
  car.vx = fx * vf + lx * keep; car.vz = fz * vf + lz * keep;
  car.x += car.vx * dt; car.z += car.vz * dt;
  fx = Math.sin(car.h); fz = Math.cos(car.h);
  collideScenery(W, car, fx, fz);
  car.vf = car.vx * fx + car.vz * fz;
  settle(W, car, fx, fz, dt);
  // mud cakes on, water washes it off
  const moving = Math.min(1, Math.abs(car.vf) / 8);
  car.dirt = clamp(car.dirt + (soft ? 0.22 : S === SURF.water ? -0.45 : wet * 0.008) * moving * dt, 0, 1);
  // body on its springs
  const accel = clamp((vf - before) / Math.max(dt, 1e-3), -15, 9), latA = car.yaw * car.vf;
  car.pv += ((-accel * 0.0048 - car.pitch) * 90 - car.pv * 9) * dt; car.pitch += car.pv * dt;
  car.rv += ((clamp(latA * 0.0048, -0.09, 0.09) - car.roll) * 70 - car.rv * 7) * dt; car.roll += car.rv * dt;
  const k = Math.min(1, Math.abs(car.vf) / 14);
  car.yv += (-car.y * 160 - car.yv * 8) * dt + (flying ? 0 : (Math.random() - 0.5) * S.bump * k * 54 * dt);
  car.y = clamp(car.y + car.yv * dt, -0.2, 0.14);
  car.dist += car.vf * dt;
  track(W, car);
}
// race progress only moves while close to the road, so cutting across the field earns nothing
// height, jumps and the angle the ground puts on the tractor
function settle(W, car, fx, fz, dt) {
  const hf = W.height(car.x + fx * AXLE_F, car.z + fz * AXLE_F), hr = W.height(car.x + fx * AXLE_R, car.z + fz * AXLE_R);
  const hl = W.height(car.x + fz * 1, car.z - fx * 1), hrt = W.height(car.x - fz * 1, car.z + fx * 1);
  const ground = hr + (hf - hr) * (-AXLE_R / (AXLE_F - AXLE_R));
  const rate = clamp((ground - (car.ground ?? ground)) / dt, -9, 9);
  car.ground = ground;
  const fall = car.alt + car.vy * dt - 0.5 * GRAV * dt * dt;
  if (fall > ground + 0.002 && fall - ground < 12) {
    car.alt = fall; car.vy -= GRAV * dt;
    const before = car.air; car.air += dt;
    if (before <= 0.12 && car.air > 0.12 && car.alt - ground > 0.12) car.events.push({ type: 'takeoff' });
    car.tp += (-0.07 - car.tp) * Math.min(1, 1.1 * dt);
  } else {
    if (car.air > 0.22) {
      const hit = clamp(rate - car.vy, 0, 12);
      car.events.push({ type: 'land', hit, air: car.air });
      car.yv -= hit * 0.2; car.pv += hit * 0.045; car.vx *= 1 - hit * 0.008; car.vz *= 1 - hit * 0.008;
    }
    car.alt = ground; car.vy = rate; car.air = 0;
    car.tp += (Math.atan2(hf - hr, AXLE_F - AXLE_R) - car.tp) * Math.min(1, 14 * dt);
  }
  car.tr += ((car.air > 0.08 ? 0 : Math.atan2(hl - hrt, 2)) - car.tr) * Math.min(1, 10 * dt);
}
function track(W, car) {
  const sc = W.shortcut;
  if (sc) { // taking the farm lane is allowed to skip the corner it cuts
    const at = sc.at(car.x, car.z);
    if (at.d < 5 && at.u > 0.3 && at.u < 0.7 && Math.abs(wrap(car.idx - sc.ia)) < 70) car.lane = 6;
  }
  if (car.lane > 0) {
    const g = W.nearest(car.x, car.z), d = wrap(g.i - car.idx);
    if (g.d < W.HALF + 3 && d > 0 && d < sc.span + 45 && sc.at(car.x, car.z).u > 0.72) { car.prog += d; car.idx = g.i; car.lane = 0; return; }
    if (sc.at(car.x, car.z).d > 14) car.lane = 0;
  }
  const n = W.nearest(car.x, car.z, car.idx);
  if (n.d < W.HALF + 8) { car.prog += wrap(n.i - car.idx); car.idx = n.i; car.off = 0; }
  else {
    const g = W.nearest(car.x, car.z), d = wrap(g.i - car.idx);
    if (g.d < W.HALF + 4 && Math.abs(d) < 60) { car.prog += d; car.idx = g.i; }
  }
}

const HULL = [{ f: 1.35, r: 1.05 }, { f: -0.7, r: 1.2 }];
function collideScenery(W, car, fx, fz) {
  for (const c of HULL) {
    let cx = car.x + fx * c.f, cz = car.z + fz * c.f;
    const push = (nx, nz, depth) => {
      car.x += nx * depth; car.z += nz * depth; cx += nx * depth; cz += nz * depth;
      const vn = car.vx * nx + car.vz * nz;
      if (vn < 0) { car.vx -= nx * vn * 1.25; car.vz -= nz * vn * 1.25; car.vx *= 0.97; car.vz *= 0.97; if (vn < -3) { car.pv += 0.35; car.yv += 0.5; car.events.push({ type: 'crash', hit: -vn }); } }
    };
    if (cx - c.r < -BX) push(1, 0, -BX - cx + c.r);
    if (cx + c.r > BX) push(-1, 0, cx + c.r - BX);
    if (cz - c.r < -BZ) push(0, 1, -BZ - cz + c.r);
    if (cz + c.r > BZ) push(0, -1, cz + c.r - BZ);
    for (const o of W.circles) { const dx = cx - o.x, dz = cz - o.z, d = Math.hypot(dx, dz), m = c.r + o.r; if (d < m && d > 0.001) push(dx / d, dz / d, m - d); }
    for (const b of W.boxes) {
      const dx = cx - clamp(cx, b.x - b.hx, b.x + b.hx), dz = cz - clamp(cz, b.z - b.hz, b.z + b.hz), d = Math.hypot(dx, dz);
      if (d < c.r && d > 0.001) push(dx / d, dz / d, c.r - d);
    }
    for (const b of W.bales) {
      const dx = b.x - cx, dz = b.z - cz, d = Math.hypot(dx, dz), m = c.r + b.r;
      if (d < m && d > 0.001) {
        const nx = dx / d, nz = dz / d; b.x += nx * (m - d); b.z += nz * (m - d);
        const rel = (car.vx - b.vx) * nx + (car.vz - b.vz) * nz;
        if (rel > 0) { b.vx += nx * rel * 1.15; b.vz += nz * rel * 1.15; car.vx -= nx * rel * 0.25; car.vz -= nz * rel * 0.25; car.yv += 0.12; }
      }
    }
  }
}
export function collideCars(cars) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 36 || Math.abs(a.alt - b.alt) > 2) continue;
    for (const ca of HULL) for (const cb of HULL) {
      const dx = b.x + Math.sin(b.h) * cb.f - a.x - Math.sin(a.h) * ca.f, dz = b.z + Math.cos(b.h) * cb.f - a.z - Math.cos(a.h) * ca.f;
      const d = Math.hypot(dx, dz), m = (ca.r + cb.r) * 0.92;
      if (d >= m || d < 0.001) continue;
      const nx = dx / d, nz = dz / d, o = (m - d) / 2;
      a.x -= nx * o; a.z -= nz * o; b.x += nx * o; b.z += nz * o;
      const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (rel > 0) { const ma = a.spec.mass || 1, mb = b.spec.mass || 1, k = rel * 1.2 / (ma + mb); a.vx -= nx * k * mb; a.vz -= nz * k * mb; b.vx += nx * k * ma; b.vz += nz * k * ma; if (rel > 3) { a.rv += 0.25; b.rv -= 0.25; a.yv += 0.3; b.yv += 0.3; a.events.push({ type: 'bump', other: b, hit: rel }); b.events.push({ type: 'bump', other: a, hit: rel }); } }
    }
  }
}
export function updateBales(W, dt) {
  for (const b of W.bales) {
    if (Math.abs(b.vx) + Math.abs(b.vz) > 0.02) {
      b.x = clamp(b.x + b.vx * dt, -BX + 1, BX - 1); b.z = clamp(b.z + b.vz * dt, -BZ + 1, BZ - 1);
      const k = Math.exp(-1.8 * dt); b.vx *= k; b.vz *= k;
      const solid = W.circles.concat(W.boxes.map(q => ({ x: q.x, z: q.z, r: Math.min(q.hx, q.hz) })));
      for (const o of solid) {
        const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz);
        if (d < o.r + b.r && d > 0.01) { b.x = o.x + dx / d * (o.r + b.r); b.z = o.z + dz / d * (o.r + b.r); b.vx *= -0.4; b.vz *= -0.4; }
      }
    }
    b.o.position.set(b.x, W.height(b.x, b.z), b.z);
  }
}

const lateralOf = (W, c) => { const p = W.samples[c.idx], t = W.tangents[c.idx]; return (c.x - p.x) * t.z - (c.z - p.z) * t.x; };
/** Rival driver: aims ahead along its lane, brakes for corners, moves over to pass. */
export function think(W, car, others, ai, dt) {
  const v = Math.max(0, car.vf);
  let lane = ai.lane;
  for (const o of others) {
    if (o === car) continue;
    const ahead = wrap(o.idx - car.idx) * W.ds;
    if (ahead > 0.5 && ahead < (o.spec ? 5 + v * 0.45 : 7 + v * 0.7) && o.vf < car.vf + 1.5) {
      const ol = lateralOf(W, o);
      if (Math.abs(ol - ai.cur) < 2.9) lane = ol > 0 ? ol - 3.4 : ol + 3.4;
    }
  }
  const limit = W.HALF - 2.1;
  ai.cur += clamp(clamp(lane, -limit, limit) - ai.cur, -3.2 * dt, 3.2 * dt);
  const j = (car.idx + Math.round((4.5 + v * 0.36) / W.ds)) % N, p = W.samples[j], t = W.tangents[j];
  let e = Math.atan2(p.x + t.z * ai.cur - car.x, p.z - t.x * ai.cur - car.z) - car.h;
  e = Math.atan2(Math.sin(e), Math.cos(e));
  let allowed = 99;
  for (let m = 0; m < 46; m += 3) {
    const k = W.curvature[(car.idx + Math.round(m / W.ds)) % N];
    if (k < 0.004) continue;
    const corner = Math.min(Math.sqrt(13.5 * car.spec.hand * ai.nerve * (1 - (W.wet || 0) * 0.22) / k), 1.28 * car.spec.hand / k);
    allowed = Math.min(allowed, Math.sqrt(corner * corner + 2 * 9 * Math.max(0, m - 3)));
  }
  // free a tractor wedged against scenery
  car.stuck = Math.abs(car.vf) < 1.2 ? car.stuck + dt : 0;
  car.off = W.nearest(car.x, car.z, car.idx).d > W.HALF + 5 ? car.off + dt : 0;
  if (car.stuck > 2.5 || car.off > 3) { putCar(W, car, car.idx, ai.cur); car.vx = Math.sin(car.h) * 5; car.vz = Math.cos(car.h) * 5; }
  return { steer: e * 2.7, brake: v > allowed + 1.6, gas: v < allowed, boost: ai.boosts && allowed > v + 7 && Math.abs(e) < 0.12 && car.boost > 0.45 };
}
