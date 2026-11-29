// Height field shared by the physics and the ground meshes.
import { BX, BZ } from './dims.js';
export const CELL = 1.6;
const X0 = -BX - 8, Z0 = -BZ - 8, NX = Math.ceil((2 * BX + 16) / CELL) + 1, NZ = Math.ceil((2 * BZ + 16) / CELL) + 1;
export const GRID = { X0, Z0, NX, NZ };
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function makeTerrain(def, samples, tangents, HALF, solids) {
  const N = samples.length;
  const jumps = (def.jumps || []).map(([t, h, rise, fall]) => { const i = Math.floor(t * N); return { x: samples[i].x, z: samples[i].z, tx: tangents[i].x, tz: tangents[i].z, h, rise, fall }; });
  function raw(x, z) {
    let y = 0;
    for (const [hx, hz, r, h] of def.hills || []) y += h * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (r * r));
    if (def.rolling) y += def.rolling * Math.sin(x * 0.085 + Math.sin(z * 0.05)) * Math.sin(z * 0.075 + 1.3);
    // level pads under buildings and the start grid, and level ground at the fence
    let k = 1;
    for (const q of solids) k *= smooth(1.5, 11, Math.hypot(Math.max(Math.abs(x - q.x) - q.hx, 0), Math.max(Math.abs(z - q.z) - q.hz, 0)));
    k *= smooth(14, 34, Math.hypot(x - samples[0].x, z - samples[0].z));
    k *= smooth(0, 14, BX - Math.abs(x)) * smooth(0, 14, BZ - Math.abs(z));
    y *= k;
    // kickers: a ramp up the road with a sharp lip
    for (const j of jumps) {
      const dx = x - j.x, dz = z - j.z, s = dx * j.tx + dz * j.tz, l = Math.abs(dx * j.tz - dz * j.tx);
      if (s < -j.rise || s > j.fall || l > HALF + 7) continue;
      const along = s <= 0 ? Math.pow((s + j.rise) / j.rise, 1.6) : Math.pow(1 - s / j.fall, 2);
      y += j.h * along * (1 - smooth(HALF + 0.5, HALF + 7, l));
    }
    return y;
  }
  const data = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) data[j * NX + i] = raw(X0 + i * CELL, Z0 + j * CELL);
  // sampled exactly as the triangles are drawn, so wheels sit on the visible surface
  function height(x, z) {
    const fx = (x - X0) / CELL, fz = (z - Z0) / CELL, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) return 0;
    const u = fx - i, v = fz - j, a = data[j * NX + i], b = data[j * NX + i + 1], c = data[(j + 1) * NX + i], d = data[(j + 1) * NX + i + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  return { height, data };
}
