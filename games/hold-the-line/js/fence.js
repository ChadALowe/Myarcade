// Wire perimeter fence along the checkpoint line. The only way through is the gap at the barrier.
// Built in code (not Blender) so it follows the dunes exactly. It is NOT in `colliders`, so bullets,
// rockets, grenades and enemy line of sight all pass through the wire; only movement is blocked.
import * as THREE from 'three';
import { heightAt, CHECKPOINT } from './terrain.js';

export const FENCE_Z = CHECKPOINT.z;
const GAP_L = -3.2, GAP_R = 3.0;                 // walkable opening (boom gate)
const RUNS = [[-236, -5.7], [7.9, 236]];         // visible wire: joins the concrete barrier / guard booth
const HEIGHT = 2.2, SPACING = 3;

const inGap = x => x > GAP_L && x < GAP_R;

// stop something that was at `prev` and is now at `pos` from crossing the fence; returns true if it was blocked
export function fenceBlock(prev, pos, radius) {
  if (Math.abs(pos.z - FENCE_Z) >= radius && (prev.z - FENCE_Z) * (pos.z - FENCE_Z) > 0) return false;
  if (inGap(pos.x)) return false;
  // sliding sideways into the end of the fence while standing in the opening
  if (inGap(prev.x) && Math.abs(prev.z - FENCE_Z) < radius) { pos.x = Math.max(GAP_L + 0.01, Math.min(GAP_R - 0.01, pos.x)); return true; }
  const side = prev.z < FENCE_Z ? -1 : 1;
  pos.z = FENCE_Z + side * radius;
  return true;
}

export const sameSide = (a, b) => (a.z - FENCE_Z) * (b.z - FENCE_Z) > 0 || inGap(a.x) || inGap(b.x);

// where to walk next when the destination is on the other side of the fence
export function viaGap(o, tx, tz) {
  const side = o.z < FENCE_Z ? -1 : 1;
  if ((tz - FENCE_Z) * side >= 0) return [tx, tz];
  if (Math.abs(o.x) > 2) return [0, FENCE_Z + side * 4];
  return [0, FENCE_Z - side * 3];
}

function meshTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.strokeStyle = '#ffffff'; g.lineWidth = 3.5;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export function buildFence(scene) {
  const posts = [], panel = { p: [], uv: [], i: [] }, wire = { p: [], i: [] };
  const quad = (a, i) => { const n = a.p.length / 3 - 4; a.i.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); };
  // a thin cross-shaped strand from point a to b, visible from any angle
  const strand = (ax, ay, az, bx, by, bz, w) => {
    wire.p.push(ax, ay - w, az, bx, by - w, bz, ax, ay + w, az, bx, by + w, bz); quad(wire);
    wire.p.push(ax, ay, az - w, bx, by, bz - w, ax, ay, az + w, bx, by, bz + w); quad(wire);
  };
  for (const [x0, x1] of RUNS) {
    const n = Math.ceil((x1 - x0) / SPACING), step = (x1 - x0) / n;
    for (let k = 0; k <= n; k++) {
      const x = x0 + k * step;
      posts.push({ x, y: heightAt(x, FENCE_Z), end: k === 0 || k === n });
      if (k === n) break;
      // two sub-segments per bay so the wire hugs the ground
      for (let s = 0; s < 2; s++) {
        const a = x + step * s / 2, b = x + step * (s + 1) / 2, ya = heightAt(a, FENCE_Z), yb = heightAt(b, FENCE_Z);
        panel.p.push(a, ya - 0.1, FENCE_Z, b, yb - 0.1, FENCE_Z, a, ya + HEIGHT - 0.25, FENCE_Z, b, yb + HEIGHT - 0.25, FENCE_Z);
        panel.uv.push(a / 0.28, 0, b / 0.28, 0, a / 0.28, HEIGHT / 0.28, b / 0.28, HEIGHT / 0.28); quad(panel);
        for (const h of [0.12, 1.05, HEIGHT - 0.25, HEIGHT - 0.05, HEIGHT + 0.14]) strand(a, ya + h, FENCE_Z, b, yb + h, FENCE_Z, 0.014);
        // barbs on the two top strands
        for (let j = 0; j < 4; j++) {
          const f = (j + 0.5) / 4, bx = a + (b - a) * f, by = ya + (yb - ya) * f;
          for (const h of [HEIGHT - 0.05, HEIGHT + 0.14]) { strand(bx - 0.05, by + h - 0.06, FENCE_Z, bx + 0.05, by + h + 0.06, FENCE_Z, 0.01); strand(bx - 0.05, by + h + 0.06, FENCE_Z, bx + 0.05, by + h - 0.06, FENCE_Z, 0.01); }
        }
      }
    }
  }
  const freeze = m => { m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m; };
  const geom = a => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3));
    if (a.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
    g.setIndex(a.i); g.computeVertexNormals(); return g;
  };
  // flat-coloured (unlit-looking) metal that still dims at night
  const metal = color => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  const mesh = metal('#aeb6b4'); mesh.map = meshTexture(); mesh.transparent = true; mesh.alphaTest = 0.04; mesh.depthWrite = false;
  freeze(new THREE.Mesh(geom(panel), mesh)).renderOrder = 3;
  freeze(new THREE.Mesh(geom(wire), metal('#6d7475')));
  const pg = new THREE.CylinderGeometry(0.065, 0.075, HEIGHT + 0.55, 6); pg.translate(0, (HEIGHT + 0.55) / 2 - 0.3, 0);
  const im = new THREE.InstancedMesh(pg, new THREE.MeshLambertMaterial({ color: '#5b5f4b', flatShading: true }), posts.length);
  const m4 = new THREE.Matrix4();
  posts.forEach((q, k) => { const s = q.end ? 2 : 1; m4.makeScale(s, q.end ? 1.12 : 1, s).setPosition(q.x, q.y, FENCE_Z); im.setMatrixAt(k, m4); });
  im.castShadow = true; im.computeBoundingSphere(); freeze(im);
}
