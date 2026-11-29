import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + rnd() * (b - a);
import { BX, BZ, N } from './dims.js';
import { makeTerrain, GRID, CELL } from './terrain.js';
import { MORE_TRACKS } from './tracks.js';
export { BX, BZ, N };

export const TRACKS = {
  farmyard: {
    name: 'Farmyard Sprint', half: 6.2, surface: 'gravel',
    points: [[0,-48],[34,-48],[52,-36],[50,-17],[31,-7],[27,10],[44,22],[46,41],[28,52],[5,46],[-8,29],[-26,25],[-38,42],[-56,39],[-61,17],[-45,3],[-43,-16],[-58,-31],[-47,-48],[-23,-50]],
    concrete: [[0.86, 1], [0, 0.17]], mud: [0.55], water: [0.295],
    hills: [[-52,28,17,2.6],[34,40,19,2.2],[-52,-34,15,1.6],[-82,50,26,4.5],[78,58,28,4],[-20,78,30,3.5]], rolling: 0.16,
    jumps: [[0.415,1.15,8,3.2],[0.735,0.95,8,3.4]],
    flocks: [0.43, 0.69], hens: [[-4,-40],[18,-40],[-36,-40]], shortcut: [[50,-17],[44,22]],
    buildings: [['barn',4,-26,Math.PI/2],['house',-23,-20,0],['barn',7,10,0],['barn',34,-30,0],['barn',-16,-66,Math.PI/2],['barn',22,-66,Math.PI/2],['barn',70,14,0],['house',-78,-10,0]],
    silos: [[-24,7],[-19,3],[-27,-66],[66,-34],[70,-28]],
    bales: [[0.20,1],[0.215,1],[0.23,1],[0.36,-1],[0.375,-1],[0.46,1],[0.475,1],[0.49,1],[0.66,-1],[0.675,-1],[0.77,1],[0.785,1],[0.80,1]],
    trees: [[-4,-6],[14,30],[-40,22],[-6,56],[66,56],[-78,46],[-76,-44],[64,-56],[-30,56],[24,-2],[-5,-34],[80,-6]],
    wheat: [[-30,-8,-6,2],[52,-6,62,10],[-104,-92,-70,-60],[60,60,104,90],[-100,56,-66,90]]
  },
  testfield: {
    name: 'Test Field', half: 5.8, surface: 'dirt',
    points: [[0,-62],[48,-63],[81,-45],[77,-10],[49,4],[43,28],[67,49],[49,74],[5,68],[-27,46],[-58,63],[-88,40],[-72,4],[-89,-31],[-62,-61]],
    concrete: [], mud: [0.36, 0.79], water: [0.565],
    hills: [[72,-52,22,3],[56,62,24,3.6],[-74,40,26,4.2],[-78,-44,22,3],[0,20,30,3],[-30,-20,20,2]], rolling: 0.2,
    jumps: [[0.105,1.3,9,3.4],[0.47,1.1,8,3.2],[0.875,1.25,9,3.6]],
    flocks: [0.2, 0.52, 0.72], hens: [[-30,-17],[14,2]], shortcut: [[77,-10],[67,49]],
    buildings: [['barn',8,14,Math.PI/2],['house',-30,-8,0],['barn',92,8,0]],
    silos: [[19,15],[22.5,10]],
    bales: [[0.135,1],[0.15,1],[0.165,1],[0.18,1],[0.27,-1],[0.285,-1],[0.47,1],[0.485,1],[0.50,1],[0.60,-1],[0.615,-1],[0.71,1],[0.725,1],[0.88,1],[0.895,1],[0.91,1]],
    trees: [[18,-30],[26,-34],[-42,16],[-38,24],[16,42],[-22,-36],[60,18],[100,20],[-101,68],[96,-82],[24,90],[-55,-82],[63,-24]],
    wheat: [[-45,-45,5,-24],[-52,-8,-42,6],[84,56,108,92],[-108,-95,-90,-62],[16,-40,56,-18]]
  }
};
Object.assign(TRACKS, MORE_TRACKS);
TRACKS.arena = {
  name: 'Show Arena', half: 6.5, surface: 'dirt', hidden: true, flat: true,
  points: [[-90,-55],[-55,-55],[-20,-55],[15,-55],[50,-55],[88,-55],[103,-36],[95,-8],[58,6],[0,8],[-58,6],[-95,-8],[-103,-36]],
  concrete: [], mud: [], buildings: [['barn',-40,-20,Math.PI/2],['house',45,-22,Math.PI/2],['barn',82,46,0]], silos: [[-8,-18],[-2,-22]], bales: [],
  trees: [[-70,30],[68,30],[-62,70],[60,72],[0,82],[-85,55],[20,-20]], wheat: [[-105,60,-65,90]]
};
function plain(mesh, matrix) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', mesh.geometry.attributes.position.clone()); g.setAttribute('normal', mesh.geometry.attributes.normal.clone());
  g.setIndex(mesh.geometry.index.clone()); return g.applyMatrix4(matrix);
}
const SIZE = { barn: [13.4, 9.4], house: [7.4, 10.4] }; // footprint at rotation: barn turned 90, house unturned
/* ---------- procedural textures ---------- */
function canvasTex(size, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, 8);
  return t;
}
function speckle(g, s, base, cols, count, w, h) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < count; i++) {
    g.fillStyle = cols[(rnd() * cols.length) | 0];
    const x = rnd() * s, y = rnd() * s, a = rr(w[0], w[1]), b = rr(h[0], h[1]);
    for (const ox of [0, -s, s]) for (const oy of [0, -s, s]) g.fillRect(x + ox, y + oy, a, b);
  }
}
const grassTex = canvasTex(512, (g, s) => speckle(g, s, '#5b6b2e', ['#68782f', '#4d5d27', '#778438', '#566a2a', '#847f42', '#435222'], 9000, [1, 3], [2, 9]));
const trackTex = canvasTex(512, (g, s) => {
  speckle(g, s, '#8a6d4b', ['#97795654', '#6f553a80', '#a88b66', '#5f4a33', '#7d6244'], 7000, [1, 5], [1, 5]);
  for (const cx of [0.31, 0.69]) { // wheel ruts run along v
    const gr = g.createLinearGradient((cx - 0.1) * s, 0, (cx + 0.1) * s, 0);
    gr.addColorStop(0, 'rgba(60,42,26,0)'); gr.addColorStop(0.5, 'rgba(60,42,26,.55)'); gr.addColorStop(1, 'rgba(60,42,26,0)');
    g.fillStyle = gr; g.fillRect((cx - 0.1) * s, 0, 0.2 * s, s);
    g.fillStyle = 'rgba(45,30,18,.4)';
    for (let y = 0; y < s; y += 32) { g.save(); g.translate(cx * s, y); g.rotate(0.45); g.fillRect(-30, 0, 28, 8); g.rotate(-0.9); g.fillRect(2, 0, 28, 8); g.restore(); }
  }
});
// soft ragged edges for the track
const edgeTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
  g.fillStyle = '#fff'; g.fillRect(s * 0.07, 0, s * 0.86, s);
  for (let i = 0; i < 900; i++) {
    const side = rnd() < 0.5 ? 0.07 : 0.93;
    g.fillStyle = rnd() < 0.5 ? '#fff' : '#000';
    g.beginPath(); g.arc(side * s + rr(-12, 12), rnd() * s, rr(1, 6), 0, 7); g.fill();
  }
});
edgeTex.colorSpace = THREE.NoColorSpace;

const gravelTex = canvasTex(512, (g, s) => {
  speckle(g, s, '#968d7e', ['#aaa293', '#7b7366', '#b9b1a0', '#6d665b', '#8f8677'], 11000, [1, 5], [1, 5]);
  for (const cx of [0.31, 0.69]) { const gr = g.createLinearGradient((cx - 0.1) * s, 0, (cx + 0.1) * s, 0); gr.addColorStop(0, 'rgba(70,60,48,0)'); gr.addColorStop(0.5, 'rgba(70,60,48,.42)'); gr.addColorStop(1, 'rgba(70,60,48,0)'); g.fillStyle = gr; g.fillRect((cx - 0.1) * s, 0, 0.2 * s, s); }
});
const concreteTex = canvasTex(512, (g, s) => {
  speckle(g, s, '#a4a198', ['#aeaba2', '#98958c', '#b7b3a8', '#8d8a81'], 6000, [1, 4], [1, 4]);
  for (let i = 0; i < 14; i++) { const x = rnd() * s, y = rnd() * s, r = rr(14, 50), gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(70,62,48,.28)'); gr.addColorStop(1, 'rgba(70,62,48,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  g.fillStyle = 'rgba(55,52,46,.75)'; g.fillRect(0, 0, s, 3); g.fillRect(s / 2, 0, 3, s); g.fillRect(0, s / 2, s, 2);
});
const leafTex = canvasTex(256, (g) => {
  for (let i = 0; i < 2100; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()), x = 128 + Math.cos(a) * r * 116, y = 128 + Math.sin(a) * r * 110;
    const L = 20 + (1 - y / 256) * 20 + rr(-6, 6);
    g.fillStyle = `hsl(${rr(72, 100)},42%,${L}%)`;
    g.beginPath(); g.ellipse(x, y, rr(4, 9), rr(2, 5), rnd() * 3, 0, 7); g.fill();
  }
}, false);
function bladeTex(cols, head) {
  return canvasTex(128, g => {
    for (let i = 0; i < 60; i++) {
      const x = rr(10, 118), tx = x + rr(-20, 20), ty = rr(10, 70);
      g.strokeStyle = cols[(rnd() * cols.length) | 0]; g.lineWidth = rr(2, 4);
      g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x, 80, tx, ty); g.stroke();
      if (head) { g.fillStyle = head; g.beginPath(); g.ellipse(tx, ty, 3, 9, 0, 0, 7); g.fill(); }
    }
  }, false);
}
const grassBlades = bladeTex(['#6f8434', '#566b28', '#8b9147']);
const wheatBlades = bladeTex(['#c3a253', '#a8883d', '#d4b868'], '#e0c272');

/** Builds one track into a group. farm = loaded prop scene. */
export function buildWorld(key, farm) {
  seed = 1234;
  const def = TRACKS[key], HALF = def.half, world = new THREE.Group(), owned = [];
  const circles = [], boxes = [], bales = [], tuftGroup = [];
  const curve = new THREE.CatmullRomCurve3(def.points.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal');
  const length = curve.getLength(), ds = length / N;
  const samples = curve.getSpacedPoints(N).slice(0, N);
  const tangents = samples.map((p, i) => samples[(i + 1) % N].clone().sub(samples[(i - 1 + N) % N]).normalize());
  const curvature = samples.map((_, i) => Math.acos(clamp(tangents[(i + N - 4) % N].dot(tangents[(i + 4) % N]), -1, 1)) / (8 * ds));
  const nearestSample = (x, z) => { let bi = 0, bd = 1e9; samples.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
  function nearest(x, z, from, span = 45) {
    let bi = 0, bd = 1e9;
    const lo = from === undefined ? 0 : from - span, hi = from === undefined ? N - 1 : from + span;
    for (let k = lo; k <= hi; k++) { const i = (k + N) % N, d = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    return { i: bi, d: Math.sqrt(bd) };
  }
  const footprint = ([name, , , a]) => { const turned = Math.abs(Math.sin(a)) > 0.5; const [w, d] = SIZE[name]; return name === 'barn' ? (turned ? [w, d] : [d, w]) : (turned ? [d, w] : [w, d]); };
  const solids = def.buildings.map(b => { const [w, d] = footprint(b); return { x: b[1], z: b[2], hx: w / 2, hz: d / 2 }; });
  const clear = (x, z) => !solids.some(q => Math.abs(x - q.x) < q.hx + 0.8 && Math.abs(z - q.z) < q.hz + 0.8) && !def.silos.some(q => Math.hypot(x - q[0], z - q[1]) < 2.9);
  const patch = (t, off, rx, rz) => { const i = Math.floor(t * N), p = samples[i], tg = tangents[i]; return { x: p.x + off * tg.z, z: p.z - off * tg.x, a: Math.atan2(tg.x, tg.z), rx, rz }; };
  const MUD = def.mud.map((t, k) => patch(t, k ? 1.3 : -1.3, 3.9, 8));
  const WATER = (def.water || []).map(t => patch(t, 0, HALF + 1.2, 4.6));
  const inPatch = (list, x, z) => list.some(m => { const dx = x - m.x, dz = z - m.z, s = Math.sin(m.a), c = Math.cos(m.a); return ((dx * c - dz * s) / m.rx) ** 2 + ((dx * s + dz * c) / m.rz) ** 2 < 1; });
  // a gated farm lane that cuts a corner, with a bog in the middle
  let shortcut = null;
  if (def.shortcut) {
    const [[ax, az], [bx, bz]] = def.shortcut, len = Math.hypot(bx - ax, bz - az);
    const ia = nearestSample(ax, az), ib = nearestSample(bx, bz);
    shortcut = { ax, az, bx, bz, len, ia, ib, span: (ib - ia + N) % N,
      at(x, z) { const u = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len), 0, 1); return { u, d: Math.hypot(x - ax - (bx - ax) * u, z - az - (bz - az) * u) }; },
      bog: { x: (ax + bx) / 2, z: (az + bz) / 2, a: Math.atan2(bx - ax, bz - az), rx: 4.2, rz: len * 0.19 } };
  }
  const BOG = shortcut ? [shortcut.bog] : [];
  const bog = (x, z) => inPatch(BOG, x, z);
  const inMud = (x, z) => inPatch(MUD, x, z), inWater = (x, z) => inPatch(WATER, x, z);
  const { height, data } = makeTerrain(def, samples, tangents, HALF, solids.concat(def.silos.map(([x, z]) => ({ x, z, hx: 2.2, hz: 2.2 }))));
  const isConcrete = i => def.concrete.some(([a, b]) => i / N >= a && i / N <= b);
/* ---------- ground ---------- */
{
  const tex = grassTex.clone(); tex.repeat.set(1, 1); owned.push(tex);
  const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 1, envMapIntensity: 0.4 });
  const colour = (x, z, col) => { const v = Math.sin(x * 0.047 + Math.sin(z * 0.031) * 2) * Math.sin(z * 0.058 + x * 0.013); const [tr, tg, tb] = def.tint || [1, 1, 1]; col.push((0.93 + v * 0.17 + rr(-.03, .03)) * tr, (0.95 + v * 0.1) * tg, (0.9 + v * 0.06) * tb); };
  const make = (pos, idx) => {
    const uv = [], col = [];
    for (let i = 0; i < pos.length; i += 3) { uv.push(pos[i] / 6, pos[i + 2] / 6); colour(pos[i], pos[i + 2], col); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; world.add(m);
  };
  const { X0, Z0, NX, NZ } = GRID, CH = 28; // chunks let the camera skip what it cannot see
  for (let cz = 0; cz < NZ - 1; cz += CH) for (let cx = 0; cx < NX - 1; cx += CH) {
    const w = Math.min(CH, NX - 1 - cx), d = Math.min(CH, NZ - 1 - cz), pos = [], idx = [];
    for (let j = 0; j <= d; j++) for (let i = 0; i <= w; i++) pos.push(X0 + (cx + i) * CELL, data[(cz + j) * NX + cx + i], Z0 + (cz + j) * CELL);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { const v = j * (w + 1) + i; idx.push(v, v + w + 1, v + 1, v + 1, v + w + 1, v + w + 2); }
    make(pos, idx);
  }
  const x1 = X0 + (NX - 1) * CELL, z1 = Z0 + (NZ - 1) * CELL;
  for (const [ax, az, bx, bz] of [[-450, -450, 450, Z0], [-450, z1, 450, 450], [-450, Z0, X0, z1], [x1, Z0, 450, z1]]) make([ax, 0, az, bx, 0, az, ax, 0, bz, bx, 0, bz], [0, 2, 1, 1, 2, 3]);
}
const ribbon = (i0, i1, halfW, lift, across, vScale, uMax) => {
  const pos = [], uv = [], idx = [];
  for (let i = i0; i <= i1; i++) {
    const p = samples[i % N], t = tangents[i % N];
    for (let k = 0; k <= across; k++) {
      const f = 1 - 2 * k / across, x = p.x + t.z * f * halfW, z = p.z - t.x * f * halfW;
      pos.push(x, height(x, z) + lift, z); uv.push((1 - k / across) * uMax, i * vScale);
    }
    if (i < i1) for (let k = 0; k < across; k++) { const v = (i - i0) * (across + 1) + k; idx.push(v, v + across + 1, v + 1, v + 1, v + across + 1, v + across + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
};
{
  const m = new THREE.Mesh(ribbon(0, N, HALF + 0.7, 0.05, 6, Math.round(length / 9) / N, 1), new THREE.MeshStandardMaterial({ map: def.surface === 'gravel' ? gravelTex : trackTex, alphaMap: edgeTex, transparent: true, depthWrite: false, roughness: 0.97, envMapIntensity: 0.35, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.receiveShadow = true; m.renderOrder = 1; world.add(m);
}
// a patch draped over the ground
const drape = (p, w, d, lift) => {
  const g = new THREE.PlaneGeometry(w, d, 6, 12); g.rotateX(-Math.PI / 2); g.rotateY(p.a); g.translate(p.x, 0, p.z);
  const a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, height(a.getX(i), a.getZ(i)) + lift);
  g.computeVertexNormals(); return g;
};
{ // mud wallows
  const mudTex = canvasTex(256, (g, s) => {
    // ragged, splattered outline rather than a clean oval
    g.fillStyle = 'rgba(78,53,31,.96)'; g.beginPath();
    for (let i = 0; i <= 48; i++) { const a = i / 48 * 6.2832, r = s * (0.40 + 0.04 * Math.sin(a * 5) + 0.025 * Math.sin(a * 11 + 2) + rr(-.015, .015)); g[i ? 'lineTo' : 'moveTo'](s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r); }
    g.fill();
    for (let i = 0; i < 240; i++) { const a = rnd() * 6.2832, r = s * rr(0.37, 0.49); g.fillStyle = 'rgba(78,53,31,.8)'; g.beginPath(); g.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, rr(1, 5), 0, 7); g.fill(); }
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 260; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(30,20,12,.45)' : 'rgba(110,86,58,.35)'; g.beginPath(); g.ellipse(rnd() * s, rnd() * s, rr(2, 12), rr(2, 7), rnd() * 3, 0, 7); g.fill(); }
  }, false);
  const mm = new THREE.MeshStandardMaterial({ map: mudTex, transparent: true, depthWrite: false, roughness: 0.5, envMapIntensity: 0.22 });
  mm.polygonOffset = true; mm.polygonOffsetFactor = -4; mm.polygonOffsetUnits = -4;
  for (const m of MUD.concat(BOG)) { const o = new THREE.Mesh(drape(m, m.rx * 2.25, m.rz * 2.2, 0.075), mm); o.receiveShadow = true; o.renderOrder = 2; world.add(o); }
  const wm = new THREE.MeshStandardMaterial({ map: mudTex, color: 0x9fc4cf, emissive: 0x16303a, transparent: true, opacity: 0.9, depthWrite: false, roughness: 0.04, metalness: 0.75, envMapIntensity: 1.5, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  for (const m of WATER) { const o = new THREE.Mesh(drape(m, m.rx * 2.2, m.rz * 2.25, 0.1), wm); o.receiveShadow = true; o.renderOrder = 2.5; world.add(o); }
}
if (shortcut) {
  const { ax, az, bx, bz, len } = shortcut, a = Math.atan2(bx - ax, bz - az), mid = { x: (ax + bx) / 2, z: (az + bz) / 2, a };
  const lm = new THREE.MeshStandardMaterial({ map: trackTex, alphaMap: edgeTex, transparent: true, opacity: 0.85, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const g = new THREE.PlaneGeometry(6, len - 6, 6, 40); g.rotateX(-Math.PI / 2); g.rotateY(a); g.translate(mid.x, 0, mid.z);
  const at = g.attributes.position; for (let i = 0; i < at.count; i++) at.setY(i, height(at.getX(i), at.getZ(i)) + 0.045); g.computeVertexNormals();
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len / 9);
  const lane = new THREE.Mesh(g, lm); lane.receiveShadow = true; lane.renderOrder = 0.8; world.add(lane);
}
{ // start line
  const t = canvasTex(128, (g, s) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#1b1a17' : '#e9e3d0'; g.fillRect(x * 8, y * 64, 8, 64); } }, false);
  const g = new THREE.PlaneGeometry(HALF * 2, 1.6); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
  m.position.set(samples[0].x, 0.05, samples[0].z); m.rotation.y = Math.atan2(tangents[0].x, tangents[0].z); m.renderOrder = 3; world.add(m);
  const post = new THREE.MeshStandardMaterial({ color: 0x5b3f28, roughness: 0.95 });
  const gate = new THREE.Group();
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.4, 0.35), post); p.position.set(s * (HALF + 1.1), 2.7, 0); p.castShadow = true; gate.add(p); }
  const bt = canvasTex(512, (g) => { g.fillStyle = '#e9e0c4'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#23412b'; g.font = '900 54px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(256, 256); g.scale(1, 4.6); g.fillText('MUCK & THROTTLE', 0, 0, 490); g.restore(); }, false);
  const banner = new THREE.Mesh(new THREE.BoxGeometry((HALF + 1.1) * 2, 1.15, 0.12), [post, post, post, post, new THREE.MeshStandardMaterial({ map: bt }), new THREE.MeshStandardMaterial({ map: bt })]);
  banner.position.y = 4.85; banner.castShadow = true; gate.add(banner);
  gate.position.copy(samples[0]); gate.rotation.y = m.rotation.y; world.add(gate);
}

/* ---------- vegetation, fences, hills ---------- */
function instanced(geo, mat, list, shadow = false) {
  const m = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D(), c = new THREE.Color();
  list.forEach((t, i) => {
    d.position.set(t.x, (t.y || 0) + height(t.x, t.z), t.z); d.rotation.set(t.rx || 0, t.a || 0, 0, 'YXZ'); d.scale.setScalar(t.s || 1); d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
    if (t.c !== undefined) m.setColorAt(i, c.setScalar(t.c));
  });
  m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); world.add(m); return m;
}
function cards(w, h, n, y0 = 0) {
  const gs = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.PlaneGeometry(w, h); g.translate(0, y0 + h / 2, 0); g.rotateY(i * Math.PI / n);
    const nor = g.attributes.normal; for (let k = 0; k < nor.count; k++) nor.setXYZ(k, 0, 1, 0); // light like foliage, not flat card
    gs.push(g);
  }
  const g = mergeGeometries(gs), ix = [...g.index.array];
  // add the back faces ourselves so both sides keep the same upward lighting
  for (let k = 0, n = ix.length; k < n; k += 3) ix.push(ix[k], ix[k + 2], ix[k + 1]);
  g.setIndex(ix);
  return g;
}
const cutout = map => new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, roughness: 1, envMapIntensity: 0.4 });
{
  const trees = [];
  const add = (x, z, s) => { trees.push({ x, z, s, a: rnd() * 6, c: rr(0.82, 1.15) }); };
  for (let i = 0; i < 150; i++) {
    const side = i % 4, u = rr(-1.15, 1.15), off = rr(6, 38);
    add(side < 2 ? u * BX : (side === 2 ? -1 : 1) * (BX + off), side < 2 ? (side ? 1 : -1) * (BZ + off) : u * BZ, rr(0.8, 1.5));
  }
  for (const [x, z] of def.trees) {
    if (nearest(x, z).d > HALF + 4) { add(x, z, rr(0.85, 1.2)); circles.push({ x, z, r: 0.6 }); }
  }
  const trunk = new THREE.CylinderGeometry(0.22, 0.42, 3.2, 7); trunk.translate(0, 1.6, 0);
  instanced(trunk, new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }), trees, true);
  const crown = mergeGeometries([cards(5.4, 5.0, 3, 2.2), cards(3.8, 3.4, 3, 4.6).rotateY(0.5), cards(3.4, 3.0, 2, 2.0).translate(1.3, 0.3, 0.7)]);
  const cm = cutout(leafTex); cm.emissive.set(0x0c1405);
  const inst = instanced(crown, cm, trees, true);
  inst.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.45 });
}
{
  const list = [];
  while (list.length < 1500) {
    const i = (rnd() * N) | 0, p = samples[i], t = tangents[i], off = (rnd() < 0.5 ? -1 : 1) * rr(HALF + 0.9, HALF + 12);
    const x = p.x + t.z * off, z = p.z - t.x * off;
    if (nearest(x, z).d > HALF + 0.8 && clear(x, z) && !(def.flat && Math.abs(x) < 48 && z > 27 && z < 65) && !(shortcut && shortcut.at(x, z).d < 3.5)) list.push({ x, z, s: rr(0.6, 1.3), a: rnd() * 6, c: rr(0.85, 1.2) });
  }
  tuftGroup.push(instanced(cards(1.0, 0.5, 2), cutout(grassBlades), list));
  const wheat = [];
  for (const [x0, z0, x1, z1] of def.wheat)
    for (let x = x0, gap = def.wheatGap || 1.25; x < x1; x += gap) for (let z = z0; z < z1; z += gap)
      if (nearest(x, z).d > HALF + 3 && clear(x, z) && !(def.flat && Math.abs(x) < 52 && z > 24 && z < 68) && !(shortcut && shortcut.at(x, z).d < 4.5)) wheat.push({ x: x + rr(-.4, .4), z: z + rr(-.4, .4), s: rr(0.85, 1.15), a: rnd() * 6, c: rr(0.9, 1.15) });
  // standing crop right up to the verge: [from, to, side]
  for (const [a, b, side] of def.verge || [])
    for (let i = Math.floor(a * N); i < b * N; i += 2) for (let k = 0; k < 3; k++) {
      const p = samples[i], t = tangents[i], off = side * (HALF + 1.9 + k * 1.35 + rr(-.4, .4)), x = p.x + t.z * off, z = p.z - t.x * off;
      if (nearest(x, z).d > HALF + 1.5 && clear(x, z) && !(shortcut && shortcut.at(x, z).d < 4.5)) wheat.push({ x, z, s: rr(0.85, 1.15), a: rnd() * 6, c: rr(0.9, 1.15) });
    }
  tuftGroup.push(instanced(cards(1.7, 1.0, 2), cutout(wheatBlades), wheat));
}
{ // post and rail fence round the field
  const posts = [], rails = [];
  const run = (x0, z0, x1, z1) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 3.2), a = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i < n; i++) {
      posts.push({ x: lerp(x0, x1, i / n), z: lerp(z0, z1, i / n), a });
      rails.push({ x: lerp(x0, x1, (i + .5) / n), z: lerp(z0, z1, (i + .5) / n), a });
    }
  };
  run(-BX, -BZ, BX, -BZ); run(BX, -BZ, BX, BZ); run(BX, BZ, -BX, BZ); run(-BX, BZ, -BX, -BZ);
  const wood = new THREE.MeshStandardMaterial({ color: 0x6d5640, roughness: 1 });
  const pg = new THREE.BoxGeometry(0.2, 1.35, 0.2); pg.translate(0, 0.67, 0);
  const rg = mergeGeometries([0.55, 1.05].map(y => new THREE.BoxGeometry(0.09, 0.14, 3.25).translate(0, y, 0)));
  instanced(pg, wood, posts, true); instanced(rg, wood, rails, true);
}
{ // distant hills
  const g = new THREE.CylinderGeometry(430, 270, 1, 96, 6, true);
  const p = g.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), t = p.getY(i) + 0.5;
    const peak = 30 + 14 * Math.sin(a * 3 + 1) + 9 * Math.sin(a * 7) + 4 * Math.sin(a * 17);
    p.setY(i, t * peak - 0.5);
    c.setHSL(0.23 + 0.05 * Math.sin(a * 23 + t * 9), 0.32, 0.17 + 0.07 * Math.sin(a * 41 + t * 17)); col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  world.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
}


  for (const [a, b] of def.concrete) { // yard slabs laid over the gravel
    const g = ribbon(Math.floor(a * N), Math.min(N, Math.ceil(b * N)), HALF + 0.35, 0.07, 6, ds / 6, 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.88, envMapIntensity: 0.4, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    m.receiveShadow = true; m.renderOrder = 1.5; world.add(m);
  }
  const prop = name => { const o = farm.getObjectByName(name).clone(); o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.userData.shared = true; } }); return o; };
  const still = [];
  def.buildings.forEach((b, i) => { const o = prop(b[0]); o.position.set(b[1], 0, b[2]); o.rotation.y = b[3]; still.push(o); boxes.push(solids[i]); });
  for (const [x, z] of def.silos) { const o = prop('silo'); o.position.set(x, 0, z); o.rotation.y = 0.4; still.push(o); circles.push({ x, z, r: 2.2 }); }
  // buildings never move, so draw each of their materials in one go
  const byMaterial = new Map();
  for (const o of still) { o.updateMatrixWorld(true); o.traverse(m => { if (m.isMesh) (byMaterial.get(m.material) ?? byMaterial.set(m.material, []).get(m.material)).push(plain(m, m.matrixWorld)); }); }
  for (const [material, geos] of byMaterial) { const m = new THREE.Mesh(mergeGeometries(geos), material); m.castShadow = m.receiveShadow = true; world.add(m); }
  // each loose bale becomes a single mesh
  const baleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  let baleGeo = null;
  const baleMesh = () => {
    if (!baleGeo) {
      const root = prop('bale'); root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.updateMatrixWorld(true); const geos = [];
      root.traverse(m => { if (!m.isMesh) return; const g = plain(m, m.matrixWorld), n = g.attributes.position.count, a = new Float32Array(n * 3), c = m.material.color; for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); geos.push(g); });
      baleGeo = mergeGeometries(geos);
    }
    const m = new THREE.Mesh(baleGeo, baleMat); m.castShadow = m.receiveShadow = true; return m;
  };
  for (const [f, s] of def.bales) {
    const i = Math.floor(f * N), p = samples[i], tg = tangents[i], x = p.x + tg.z * s * (HALF + 1.2), z = p.z - tg.x * s * (HALF + 1.2), a = Math.atan2(tg.x, tg.z);
    const o = baleMesh(); o.position.set(x, height(x, z), z); o.rotation.y = a; world.add(o);
    bales.push({ o, x, z, a, home: [x, z], vx: 0, vz: 0, r: 0.75 });
  }
  const pm = new THREE.MeshStandardMaterial({ color: 0x39464c, transparent: true, opacity: 0, depthWrite: false, roughness: 0.03, metalness: 0.8, envMapIntensity: 1.3, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const puddles = new THREE.Group(); puddles.visible = false; world.add(puddles);
  for (let i = 25; i < N; i += 23) {
    const p = samples[i], t = tangents[i], off = rr(-HALF * 0.65, HALF * 0.65), c = new THREE.CircleGeometry(1, 14);
    c.rotateX(-Math.PI / 2); c.scale(rr(0.5, 1.3), 1, rr(1.2, 2.8)); c.rotateY(Math.atan2(t.x, t.z)); c.translate(p.x + t.z * off, 0, p.z - t.x * off);
    const a = c.attributes.position; for (let k = 0; k < a.count; k++) a.setY(k, height(a.getX(k), a.getZ(k)) + 0.085);
    puddles.add(new THREE.Mesh(c, pm));
  }
  let shown = -1;
  function setWet(w) {
    api.wet = w;
    if (Math.abs(w - shown) < 0.01) return; shown = w;
    puddles.visible = w > 0.15; pm.opacity = clamp((w - 0.15) * 1.1, 0, 0.82);
    for (const m of shiny) { m.material.roughness = lerp(m.rough, 0.42, w); m.material.envMapIntensity = lerp(m.env, 0.75, w); m.material.color.setScalar(1 - w * 0.3); }
  }
  const dispose = () => {
    world.traverse(o => { if (o.isMesh && !o.userData.shared) { o.geometry.dispose(); for (const m of [].concat(o.material)) m.dispose(); } });
    owned.forEach(t => t.dispose());
  };
  const shiny = [];
  world.traverse(o => { if (o.isMesh && o.renderOrder >= 0.8 && o.renderOrder <= 1.5) shiny.push({ material: o.material, rough: o.material.roughness, env: o.material.envMapIntensity }); });
  const api = { shortcut, bog, setWet, wet: 0, rain: 0, key, def, HALF, group: world, samples, tangents, curvature, ds, length, nearest, inMud, inWater, isConcrete, height, drape, owned, prop, MUD, WATER, circles, boxes, bales, tufts: tuftGroup, dispose };
  return api;
}
