// Pooled visual effects: tracers, impact puffs (sand / water / blood), splashes, boat wakes.
import * as THREE from 'three';

function radialTex(inner, outer, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const puffTex = radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
export const flashTex = (() => {
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
  g.translate(s / 2, s / 2);
  for (let i = 0; i < 7; i++) {
    g.rotate(Math.PI * 2 / 7 + Math.random() * 0.3);
    const gr = g.createLinearGradient(0, 0, s / 2, 0); gr.addColorStop(0, 'rgba(255,240,180,1)'); gr.addColorStop(1, 'rgba(255,140,30,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -5); g.lineTo(s / 2 * (0.6 + Math.random() * 0.4), 0); g.lineTo(0, 5); g.fill();
  }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, s / 4); gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(1, 'rgba(255,170,60,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, s / 4, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();

export class FX {
  constructor(scene) {
    this.scene = scene;
    // tracers
    this.tracers = [];
    const tg = new THREE.BoxGeometry(0.025, 0.025, 1); tg.translate(0, 0, -0.5);
    const tm = new THREE.MeshBasicMaterial({ color: '#ffd37a', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(tg, tm); m.visible = false; scene.add(m); this.tracers.push({ m, life: 0 }); }
    // sprite puffs
    this.puffs = [];
    for (let i = 0; i < 160; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false }));
      s.visible = false; scene.add(s); this.puffs.push({ s, life: 0, max: 1, v: new THREE.Vector3(), grow: 1, drag: 1.5, grav: 2.5 });
    }
    // additive pool for fire
    this.fires = [];
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      s.visible = false; scene.add(s); this.fires.push({ s, life: 0, max: 1, v: new THREE.Vector3(), grow: 1, drag: 3, grav: -1 });
    }
    this.pi = 0; this.ti = 0; this.fi = 0;
    // ground decals (bullet marks, blood): flat discs from a fixed pool
    this.decals = []; this.di = 0;
    const dg = new THREE.CircleGeometry(0.5, 10); dg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ map: puffTex, color: '#000', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.visible = false; m.renderOrder = 2; m.matrixAutoUpdate = false; scene.add(m); this.decals.push(m);
    }
  }
  tracer(from, to) {
    const t = this.tracers[this.ti++ % this.tracers.length];
    const len = from.distanceTo(to);
    t.m.position.copy(from); t.m.lookAt(to); t.m.scale.set(1, 1, Math.min(len, 18));
    t.m.visible = true; t.life = 0.06; t.from = from.clone(); t.dir = to.clone().sub(from).normalize(); t.len = len; t.travel = 0;
  }
  puff(pos, color, size = 0.6, count = 4, life = 0.7, up = 1.5, spread = 1.2, opt = {}) {
    for (let k = 0; k < count; k++) {
      const p = opt.fire ? this.fires[this.fi++ % this.fires.length] : this.puffs[this.pi++ % this.puffs.length];
      p.drag = opt.drag ?? (opt.fire ? 3 : 1.5); p.grav = opt.grav ?? (opt.fire ? -1 : 2.5); p.op = opt.op ?? 0.9;
      p.s.position.copy(pos); p.s.material.color.set(color); p.s.material.opacity = 0.9;
      p.s.scale.setScalar(size * (0.6 + Math.random() * 0.5)); p.s.visible = true;
      p.life = p.max = life * (0.7 + Math.random() * 0.6); p.size = p.s.scale.x; p.grow = opt.grow ?? 1.8;
      p.v.set((Math.random() - 0.5) * spread, up * (0.5 + Math.random()), (Math.random() - 0.5) * spread);
    }
  }
  impact(pos, kind) {
    if (kind === 'water') this.puff(pos, '#e8f6f8', 0.5, 6, 0.6, 3.2, 0.8);
    else if (kind === 'blood') this.puff(pos, '#8a1010', 0.35, 5, 0.45, 0.8, 1.6);
    else if (kind === 'boat') this.puff(pos, '#444444', 0.3, 3, 0.4, 1, 1.4);
    else this.puff(pos, '#d9c290', 0.55, 5, 0.8, 1.6, 1.4);
  }
  decal(pos, kind = 'bullet') {
    const m = this.decals[this.di++ % this.decals.length];
    const blood = kind === 'blood';
    m.material.color.set(blood ? '#6a0b0b' : '#5a4630'); m.material.opacity = blood ? 0.75 : 0.45;
    const s = blood ? 1.6 + Math.random() * 1.2 : 0.22 + Math.random() * 0.12;
    m.position.set(pos.x, pos.y + 0.03, pos.z); m.scale.set(s, 1, s * (0.8 + Math.random() * 0.4)); m.rotation.y = Math.random() * 6;
    m.updateMatrix(); m.visible = true;
  }
  splashBig(pos) { this.puff(pos, '#ffffff', 1.4, 14, 1.2, 5, 4); }
  explosion(pos) {
    this.puff(pos, '#ffb040', 3.6, 14, 0.5, 5, 8, { fire: true, grow: 1.3 });
    this.puff(pos, '#ff6a1a', 1.8, 8, 0.7, 6, 4, { fire: true, grow: 1.5 });
    this.puff(pos, '#3b3631', 3.4, 16, 3.2, 3.5, 5, { grav: -0.4, drag: 1.1, grow: 1.8, op: 0.85 });
    this.puff(pos, '#cbb385', 1.2, 14, 1.2, 7, 9, { grav: 9, drag: 0.6, grow: 0.8 });
  }
  waterBlast(pos) {
    this.puff(pos, '#ffffff', 1.6, 24, 1.6, 11, 2.5, { grav: 9, drag: 0.4, grow: 1.2 });
    this.puff(pos, '#dff2f2', 3, 10, 1.4, 1.5, 6, { grav: 0, drag: 1.5, grow: 1.4 });
    this.puff(pos, '#ffb040', 2, 4, 0.25, 2, 3, { fire: true });
  }
  trail(pos) { this.puff(pos, '#d8d4cc', 0.5, 1, 1.4, 0.3, 0.4, { grav: -0.2, drag: 2, grow: 3, op: 0.6 }); }
  wake(pos) { this.puff(pos, '#ffffff', 0.9, 1, 1.4, 0.2, 0.6); }
  update(dt) {
    for (const t of this.tracers) if (t.visible !== false && t.life > 0) {
      t.life -= dt; t.travel += dt * 700;
      if (t.life <= 0 || t.travel > t.len) { t.m.visible = false; t.life = 0; continue; }
      t.m.position.copy(t.from).addScaledVector(t.dir, t.travel);
      t.m.scale.z = Math.min(18, t.len - t.travel);
    }
    for (const pool of [this.puffs, this.fires]) for (const p of pool) if (p.life > 0) {
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      const k = 1 - p.life / p.max;
      p.s.position.addScaledVector(p.v, dt); p.v.y -= dt * p.grav; p.v.multiplyScalar(Math.max(0, 1 - dt * p.drag));
      p.s.scale.setScalar(p.size * (1 + k * p.grow)); p.s.material.opacity = p.op * (1 - k);
    }
  }
}
