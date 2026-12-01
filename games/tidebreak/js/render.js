// Draws the game: terrain, sea and tide, structures, heroes, enemies, ships, bosses and effects.
import * as THREE from 'three';
import { W, H, TILE, TOWERS, ISLANDS, ENEMIES } from './data.js';
import { clone, geometry, makeTower, makeHero, poseHero, accentMat, vcMaterial } from './models.js';

export const wx = x => (x - W / 2) * TILE;
export const wz = y => (y - H / 2) * TILE;
const DEFAULT_ACCENT = { archer: '#c0392b', mage: '#7a5cff', ballista: '#d1a33a', cauldron: '#7bd389', beam: '#ffe9a8' };
const rnd = (a, b) => a + Math.random() * (b - a);

export class View {
  constructor(scene, game) {
    this.scene = scene; this.g = game;
    this.root = new THREE.Group(); scene.add(this.root);
    this.isle = ISLANDS[game.level.island];
    this.time = 0;
    this.buildWorld();
    this.structViews = new Map(); this.heroViews = new Map(); this.bigViews = new Map();
    this.makeInstancing();
    this.makeEffects();
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse(o => { if (o.geometry && o.userData.own) o.geometry.dispose(); });
  }

  // ---------- world ----------
  buildWorld() {
    const g = this.g, I = this.isle, map = g.map;
    // lights
    const night = I.night;
    this.hemi = new THREE.HemisphereLight(new THREE.Color(I.sky).lerp(new THREE.Color('#ffffff'), 0.5), '#4a5a3a', 1.25 - night * 0.45);
    this.sun = new THREE.DirectionalLight(night > 0.6 ? '#b8c8ff' : '#fff2dc', 1.7 - night * 0.8);
    this.sun.position.set(-20, 40, 25);
    this.root.add(this.hemi, this.sun);
    this.scene.background = new THREE.Color(I.sky);
    this.scene.fog = new THREE.Fog(I.fog, 60, I.id === 'misty' ? 120 : 170);

    // sea: a wobbling low-poly plane
    const seaGeo = new THREE.PlaneGeometry(220, 150, 70, 48); seaGeo.rotateX(-Math.PI / 2);
    seaGeo.userData.own = true;
    this.seaBase = seaGeo.attributes.position.array.slice();
    this.sea = new THREE.Mesh(seaGeo, new THREE.MeshLambertMaterial({ color: I.water, flatShading: true, transparent: true, opacity: 0.88 }));
    this.sea.position.set(-20, 0.05, 0); this.root.add(this.sea);
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(220, 150), new THREE.MeshLambertMaterial({ color: I.deep }));
    bed.rotation.x = -Math.PI / 2; bed.position.set(-20, -1.4, 0); this.root.add(bed);

    // land tiles (instanced boxes)
    const tiles = [];
    const sand = new THREE.Color(I.sand), grass = new THREE.Color(I.grass);
    const addTile = (x, y, kind) => tiles.push({ x, y, kind });
    for (let y = -3; y < H + 3; y++) for (let x = 0; x < W + 8; x++) {
      const inside = y >= 0 && y < H && x < W;
      const c = inside ? map.g[y][x] : null;
      if (inside) {
        if (c === '~' || c === 'S' || c === ',') continue;
        addTile(x, y, c === 'g' ? 'grass' : c === '#' ? 'rockbase' : c === 'T' ? (x > 9 ? 'grass' : 'sand') : 'sand');
      } else {
        // scenery beyond the play area: inland meadow and cliffs top and bottom
        const sx = y < 0 || y >= H ? 0 : map.shore[Math.min(H - 1, Math.max(0, y))];
        if (x < (y < 0 || y >= H ? map.shore[y < 0 ? 0 : H - 1] : sx)) continue;
        addTile(x, y, y < 0 || y >= H ? 'cliff' : 'grass');
      }
    }
    const box = new THREE.BoxGeometry(TILE, 1, TILE); box.translate(0, -0.5, 0); box.userData.own = true;
    const mat = new THREE.MeshLambertMaterial({ flatShading: true });
    const inst = new THREE.InstancedMesh(box, mat, tiles.length);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    tiles.forEach((t, i) => {
      const top = t.kind === 'grass' ? 0.5 : t.kind === 'cliff' ? 0.8 + Math.random() * 0.5 + (t.y < -1 || t.y > H ? 0.8 : 0) : t.kind === 'rockbase' ? 0.55 : 0.35;
      m4.makeScale(1, top + 1.5, 1); m4.setPosition(wx(t.x + 0.5), top, wz(t.y + 0.5));
      inst.setMatrixAt(i, m4);
      const base = t.kind === 'grass' ? grass : t.kind === 'cliff' ? new THREE.Color(I.rock) : t.kind === 'rockbase' ? grass : sand;
      col.copy(base).multiplyScalar(0.93 + Math.random() * 0.1);
      if (t.kind === 'cliff' && I.night > 0.5) col.lerp(new THREE.Color('#ffffff'), 0.5);
      inst.setColorAt(i, col);
    });
    this.root.add(inst);

    // sandbars that rise and sink with the tide
    this.bars = [];
    const wet = new THREE.Color(I.sand).multiplyScalar(0.82);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (map.g[y][x] === ',') {
      const m = new THREE.Mesh(box, new THREE.MeshLambertMaterial({ color: wet.clone().multiplyScalar(0.95 + Math.random() * 0.08), flatShading: true }));
      m.scale.y = 1.7; m.position.set(wx(x + 0.5), 0.25, wz(y + 0.5));
      this.root.add(m); this.bars.push(m);
    }
    this.barY = g.low() ? 0.25 : -0.55;

    // props
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = map.g[y][x];
      if (c === '#') { const r = clone('rock_' + ((x * 7 + y * 3) % 3)); r.position.set(wx(x + 0.5), 0.5, wz(y + 0.5)); r.rotation.y = x * 1.7 + y; r.scale.setScalar(1.05); if (I.night > 0.5) this.snowCap(r); this.root.add(r); }
      if (c === 'T') { const t = clone(I.tree); t.position.set(wx(x + 0.5), x > 9 ? 0.5 : 0.35, wz(y + 0.5)); t.rotation.y = (x * 13 + y * 7) % 6; this.root.add(t); }
    }
    for (let i = 0; i < 40; i++) {
      const x = W + 0.5 + Math.random() * 7, y = -2 + Math.random() * (H + 4);
      const t = clone(Math.random() < 0.8 ? I.tree : 'rock_1'); t.position.set(wx(x), y < 0 || y >= H ? 1.2 : 0.5, wz(y)); t.rotation.y = Math.random() * 6; this.root.add(t);
    }
    for (let i = 0; i < 6; i++) {
      const x = 7 + Math.random() * 12, y = Math.random() * H, tx = Math.floor(x), ty = Math.floor(y);
      if (map.g[ty][tx] === '.' || map.g[ty][tx] === 'g') { const p = clone(Math.random() < 0.5 ? 'crate' : 'barrel'); p.position.set(wx(x) + rnd(-0.6, 0.6), map.g[ty][tx] === 'g' ? 0.5 : 0.35, wz(ty + 0.5) + rnd(-0.7, 0.7)); p.scale.setScalar(0.7); p.rotation.y = Math.random() * 6; p.userData.prop = { tx, ty }; this.root.add(p); }
    }
    if (I.wrecks) for (let i = 0; i < 3; i++) { const w = clone('wreck'); w.position.set(wx(-2 - i * 2.5), -0.2, wz(2 + i * 4)); w.rotation.y = i * 2; this.root.add(w); }

    // lighthouse
    const L = map.light;
    const lh = clone('lighthouse'); lh.position.set(wx(L.x + 0.5), 0.5, wz(L.y + 0.5)); lh.rotation.y = -Math.PI / 2; this.root.add(lh);
    const lamp = clone('lh_lamp'); lamp.position.copy(lh.position); lamp.rotation.y = lh.rotation.y; this.root.add(lamp);
    this.lampLight = new THREE.PointLight('#ffd98a', 1.5 + I.night * 40, 30, 1.6); this.lampLight.position.set(lh.position.x, 8, lh.position.z); this.root.add(this.lampLight);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.2, 16, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.12 + I.night * 0.12, depthWrite: false, side: THREE.DoubleSide }));
    cone.geometry.translate(0, -8, 0); cone.geometry.rotateZ(Math.PI / 2);
    this.beamPivot = new THREE.Group(); this.beamPivot.position.set(lh.position.x, 8.0, lh.position.z); this.beamPivot.add(cone); this.root.add(this.beamPivot);
    this.lighthouse = lh;

    // spawn whirlpools
    this.spawnRings = map.spawns.map(sp => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.12, 6, 18), new THREE.MeshBasicMaterial({ color: '#e5f8ff', transparent: true, opacity: 0.7 }));
      r.rotation.x = -Math.PI / 2; r.position.set(wx(sp.x + 0.5), 0.15, wz(sp.y + 0.5)); r.userData.sp = sp; this.root.add(r);
      return r;
    });

    // selection marker and range ring
    this.sel = new THREE.Mesh(new THREE.PlaneGeometry(TILE * 0.96, TILE * 0.96), new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.35, depthWrite: false }));
    this.sel.rotation.x = -Math.PI / 2; this.sel.visible = false; this.root.add(this.sel);
    this.range = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false }));
    this.range.rotation.x = -Math.PI / 2; this.range.visible = false; this.root.add(this.range);
    this.rangeFill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.08, depthWrite: false }));
    this.rangeFill.rotation.x = -Math.PI / 2; this.rangeFill.visible = false; this.root.add(this.rangeFill);
    // build grid shown while placing
    const gridPts = [];
    for (let y = 0; y <= H; y++) gridPts.push(wx(0), 0, wz(y), wx(W), 0, wz(y));
    for (let x = 0; x <= W; x++) gridPts.push(wx(x), 0, wz(0), wx(x), 0, wz(H));
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
    this.grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12 }));
    this.grid.position.y = 0.55; this.grid.visible = false; this.root.add(this.grid);
  }

  snowCap(o) { void o; }

  groundY(tx, ty) {
    const c = this.g.map.g[ty] && this.g.map.g[ty][tx];
    return c === 'g' ? 0.5 : c === ',' ? this.barY : c === '#' ? 0.55 : 0.35;
  }

  // ---------- instanced crowds ----------
  makeInstancing() {
    this.inst = {};
    const mk = (name, n, mat) => { const m = new THREE.InstancedMesh(geometry(name), mat || vcMaterial, n); m.count = 0; m.frustumCulled = false; this.root.add(m); return m; };
    for (const k of Object.keys(ENEMIES)) {
      this.inst[k] = mk(k, 200, k === 'wisp' ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.85, emissive: '#3a6f80' }) : null);
    }
    this.inst.wispHidden = mk('wisp', 100, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.18, depthWrite: false }));
    this.inst.arrow = mk('arrow', 200); this.inst.bolt = mk('bolt', 60); this.inst.flask = mk('flask', 60);
    const orbGeo = new THREE.IcosahedronGeometry(0.22, 0); orbGeo.userData.own = true;
    this.inst.orb = new THREE.InstancedMesh(orbGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 80); this.inst.orb.count = 0; this.inst.orb.frustumCulled = false; this.root.add(this.inst.orb);
    const ballGeo = new THREE.IcosahedronGeometry(0.25, 0); ballGeo.userData.own = true;
    this.inst.ball = new THREE.InstancedMesh(ballGeo, new THREE.MeshLambertMaterial({ color: '#222' }), 40); this.inst.ball.count = 0; this.inst.ball.frustumCulled = false; this.root.add(this.inst.ball);
    // health bars
    const bg = new THREE.PlaneGeometry(1, 0.14); bg.userData.own = true;
    this.barsBg = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: '#1a1a1a', depthTest: false, transparent: true, opacity: 0.8 }), 300);
    this.barsFg = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false }), 300);
    for (const b of [this.barsBg, this.barsFg]) { b.count = 0; b.frustumCulled = false; b.renderOrder = 10; this.root.add(b); }
    // blob shadows
    const sg = new THREE.CircleGeometry(0.5, 10); sg.rotateX(-Math.PI / 2); sg.userData.own = true;
    this.shadows = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25, depthWrite: false }), 260);
    this.shadows.count = 0; this.shadows.frustumCulled = false; this.root.add(this.shadows);
  }

  // ---------- effects ----------
  makeEffects() {
    const g = new THREE.BoxGeometry(0.18, 0.18, 0.18); g.userData.own = true;
    this.parts = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#fff' }), 500);
    this.parts.count = 0; this.parts.frustumCulled = false; this.root.add(this.parts);
    this.plist = [];
    this.poolMeshes = [];
    this.zapLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#d9c2ff' }));
    this.zapLines.frustumCulled = false; this.root.add(this.zapLines);
    this.rings = [];
  }

  burst(x, y, z, color, n, speed = 4, life = 0.7, up = 3, size = 1) {
    for (let i = 0; i < n && this.plist.length < 500; i++) {
      const a = Math.random() * 6.28, s = speed * (0.4 + Math.random() * 0.6);
      this.plist.push({ x, y, z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: up * (0.5 + Math.random()), life, max: life, c: new THREE.Color(color), s: size * (0.6 + Math.random() * 0.6) });
    }
  }
  ringFx(x, z, color, r) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    m.geometry.userData.own = true; m.rotation.x = -Math.PI / 2; m.position.set(x, 0.6, z); m.userData = { t: 0, r };
    this.root.add(m); this.rings.push(m);
  }

  event(e) {
    const g = this.g;
    switch (e.type) {
      case 'explode': {
        const X = wx(e.x), Z = wz(e.y);
        const color = e.look === 'frost' ? '#9fe8ff' : e.look === 'bomb' ? '#ff8a2a' : e.look === 'magic' ? '#c9a6ff' : e.look === 'volley' ? '#d8c39a' : '#bbbbbb';
        this.burst(X, 0.8, Z, color, e.look === 'bomb' ? 30 : 8, e.look === 'bomb' ? 7 : 3, 0.6, e.look === 'bomb' ? 6 : 2);
        if (e.look === 'bomb' || e.look === 'frost') this.ringFx(X, Z, color, e.r * 2);
        break;
      }
      case 'kill': this.burst(wx(e.x), 0.8, wz(e.y), '#f2c14e', 4, 2, 0.6, 4, 0.8); this.burst(wx(e.x), 0.6, wz(e.y), e.e.type === 'wisp' ? '#bff3ff' : '#8a8a8a', 6, 2.5, 0.5, 2); break;
      case 'splash': this.burst(wx(e.x), 0.5, wz(e.y), e.color, 10, 3, 0.5, 2.5); break;
      case 'build': case 'upgrade': { const s = e.s; this.burst(wx(s.tx + 0.5), 0.6, wz(s.ty + 0.5), '#d8c39a', 14, 3, 0.6, 3); this.syncStruct(s, true); break; }
      case 'remove': case 'sell': this.removeStruct(e.s); break;
      case 'smash': this.burst(wx(e.s.tx + 0.5), 0.8, wz(e.s.ty + 0.5), '#8a5a33', 20, 5, 0.8, 5); break;
      case 'stunTower': this.burst(wx(e.s.tx + 0.5), 2.5, wz(e.s.ty + 0.5), '#555', 10, 2, 1.2, 1.5, 1.6); break;
      case 'grab': this.burst(wx(e.s.tx + 0.5), 1.5, wz(e.s.ty + 0.5), '#7fd4ff', 18, 3, 0.8, 3); break;
      case 'breath': for (let i = 0; i < 4; i++) this.burst(wx(e.x) + rnd(-1.5, 1.5), 1 + i * 0.4, wz(e.y) + rnd(-1.5, 1.5), i % 2 ? '#ff5a1f' : '#ffcf33', 16, 3, 0.9, 2.5, 1.5); break;
      case 'shipSunk': case 'bossDown': this.burst(wx(e.s ? e.s.x : e.x), 1, wz(e.s ? e.s.y : e.y), '#e5f8ff', 40, 6, 1.2, 6, 1.4); break;
      case 'revive': this.burst(wx(e.e.x), 0.4, wz(e.e.y), '#7ff5d0', 10, 1.5, 0.8, 3); break;
      case 'dazzle': this.ringFx(wx(e.s.tx + 0.5), wz(e.s.ty + 0.5), '#ff9bdc', g.stats(e.s).range * 2 * 1); break;
      case 'ability': {
        const X = wx(e.x + 0.5), Z = wz(e.y + 0.5);
        if (e.id === 'blessing') for (const h of g.heroes) if (h.placed) this.burst(wx(h.x), 1, wz(h.y), '#fff2a8', 20, 2, 1, 4);
        if (e.id === 'rally') this.ringFx(wx(e.h.x), wz(e.h.y), '#ffe14d', 6.4);
        if (e.id === 'volley' || e.id === 'bombard') this.ringFx(X, Z, e.id === 'volley' ? '#d8c39a' : '#ff8a2a', 3);
        break;
      }
      case 'leak': this.burst(this.lighthouse.position.x, 3, this.lighthouse.position.z, '#ff4b3e', 12, 3, 0.8, 4); break;
      case 'charm': this.burst(wx(e.h.x), 2, wz(e.h.y), '#ff6ec7', 10, 1.5, 1, 2); break;
      case 'tide': break;
    }
  }

  // ---------- structures ----------
  syncStruct(s, rebuild) {
    let v = this.structViews.get(s.id);
    if (v && !rebuild) return v;
    if (v) this.root.remove(v.group);
    const accent = s.kind === 'tower' ? (s.branch ? TOWERS[s.type].branches.find(b => b.id === s.branch).color : DEFAULT_ACCENT[s.type]) : null;
    v = makeTower(s.type, s.lv || 1, accent);
    v.group.position.set(wx(s.tx + 0.5), this.groundY(s.tx, s.ty), wz(s.ty + 0.5));
    v.group.rotation.y = s.kind === 'wall' ? this.wallAngle(s) : -Math.PI / 2;
    if (s.type === 'beam') {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9, 5, 10, 1, true), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
      cone.geometry.translate(0, -2.5, 0); cone.geometry.rotateZ(Math.PI / 2.4); cone.geometry.userData.own = true;
      v.cone = new THREE.Group(); v.cone.position.y = [3.3, 3.9, 4.5][(s.lv || 1) - 1]; v.cone.add(cone); v.group.add(v.cone);
    }
    v.group.scale.setScalar(0.01); v.pop = 0;
    this.root.add(v.group); this.structViews.set(s.id, v);
    return v;
  }
  wallAngle(s) {
    // line the barricade up across the direction enemies travel
    const d = this.g.dNorm, i = s.ty * W + s.tx;
    const L = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? Infinity : d[y * W + x];
    const hx = Math.min(L(s.tx - 1, s.ty), L(s.tx + 1, s.ty)), hy = Math.min(L(s.tx, s.ty - 1), L(s.tx, s.ty + 1));
    void i;
    return hx < hy ? Math.PI / 2 : 0;
  }
  removeStruct(s) {
    const v = this.structViews.get(s.id);
    if (v) { this.root.remove(v.group); this.structViews.delete(s.id); this.burst(wx(s.tx + 0.5), 0.6, wz(s.ty + 0.5), '#8a8a8a', 12, 3, 0.6, 3); }
  }

  // ---------- per frame ----------
  update(dt, camera) {
    const g = this.g; this.time += dt;
    const t = this.time;
    // sea
    const pos = this.sea.geometry.attributes.position, a = pos.array, b = this.seaBase;
    for (let i = 0; i < a.length; i += 3) a[i + 1] = Math.sin(b[i] * 0.25 + t * 1.4) * 0.12 + Math.cos(b[i + 2] * 0.3 + t * 1.1) * 0.1;
    pos.needsUpdate = true; this.sea.geometry.computeVertexNormals();
    // tide
    const want = g.low() ? 0.25 : -0.55;
    this.barY += (want - this.barY) * Math.min(1, dt * 0.8);
    for (const m of this.bars) m.position.y = this.barY;
    for (const r of this.spawnRings) { const on = !r.userData.sp.tidal || g.low(); r.visible = on; r.rotation.z += dt * 2; r.material.opacity = 0.5 + Math.sin(t * 3) * 0.2; r.scale.setScalar(1 + Math.sin(t * 2) * 0.08); }
    this.beamPivot.rotation.y = t * 0.6;
    this.lampLight.intensity = (1.5 + this.isle.night * 40) * (0.85 + Math.sin(t * 2) * 0.15);

    // structures
    const q = new THREE.Quaternion();
    for (const s of g.structs) {
      const v = this.syncStruct(s, false);
      if (v.pop < 1) { v.pop = Math.min(1, v.pop + dt * 4); const k = v.pop; v.group.scale.setScalar(0.6 + 0.4 * (1 - Math.pow(1 - k, 3)) + Math.sin(k * Math.PI) * 0.12); }
      if (s.ty !== undefined) v.group.position.y = this.groundY(s.tx, s.ty);
      if (v.turret) v.turret.rotation.y = s.aim + Math.PI / 2 + Math.PI / 2;
      if (v.cone) { v.cone.rotation.y = t * 1.5 + s.id; v.cone.visible = !s.flooded && s.stun <= 0; }
      if (v.accent && s.type === 'mage') v.accent.position.y = Math.sin(t * 2 + s.id) * 0.12;
      const dim = s.stun > 0 || s.flooded;
      if (v.dim !== dim) { v.dim = dim; v.group.traverse(o => { if (o.isMesh) o.visible = true; }); }
      if (s.stun > 0 && Math.random() < dt * 6) this.burst(v.group.position.x, 3, v.group.position.z, '#666', 1, 0.5, 1.2, 1.5, 1.5);
      if (s.flooded && Math.random() < dt * 2) this.burst(v.group.position.x, 0.2, v.group.position.z, '#e5f8ff', 1, 0.8, 0.6, 1);
    }

    // heroes
    for (const h of g.heroes) {
      if (!h.placed) continue;
      let v = this.heroViews.get(h.id);
      if (!v) {
        v = makeHero(h.key); this.root.add(v.root);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 20), new THREE.MeshBasicMaterial({ color: h.def.color, transparent: true, opacity: 0.8, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; this.root.add(ring); v.ring = ring;
        this.heroViews.set(h.id, v);
      }
      const tx = Math.floor(h.x), ty = Math.floor(h.y);
      v.root.position.set(wx(h.x), this.groundY(Math.min(W - 1, tx), Math.min(H - 1, ty)), wz(h.y));
      v.root.rotation.y = h.face;
      const st = h.down > 0 ? 'down' : h.anim;
      poseHero(v, st, h.animT || t * 2, h.atkT > 0 ? 1 - h.atkT / 0.35 : 0);
      v.ring.position.set(v.root.position.x, v.root.position.y + 0.04, v.root.position.z);
      v.ring.material.opacity = h.down > 0 ? 0.2 : h.charmed > 0 ? 0.4 + Math.sin(t * 10) * 0.3 : 0.8;
      v.ring.material.color.set(h.charmed > 0 ? '#ff6ec7' : h.rally > 0 ? '#ffe14d' : h.def.color);
    }

    // enemies (instanced)
    const counts = {}; for (const k of Object.keys(this.inst)) counts[k] = 0;
    const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), e3 = new THREE.Euler(), col = new THREE.Color();
    let bars = 0, shadows = 0;
    camera.getWorldQuaternion(q);
    const addBar = (x, y, z, frac, w, colr) => {
      if (bars >= 300) return;
      m4.compose(p.set(x, y, z), q, s3.set(w, 1, 1)); this.barsBg.setMatrixAt(bars, m4);
      const off = new THREE.Vector3(-(1 - frac) * w / 2, 0, 0.001).applyQuaternion(q);
      m4.compose(p.set(x + off.x, y + off.y, z + off.z), q, s3.set(Math.max(0.001, w * frac), 0.7, 1)); this.barsFg.setMatrixAt(bars, m4);
      this.barsFg.setColorAt(bars, col.set(colr || (frac > 0.5 ? '#5cd65c' : frac > 0.25 ? '#ffcc33' : '#ff4b3e'))); bars++;
    };
    const addShadow = (x, z, s) => { if (shadows >= 260) return; m4.compose(p.set(x, 0.42, z), new THREE.Quaternion(), s3.set(s, 1, s)); this.shadows.setMatrixAt(shadows++, m4); };
    for (const e of g.enemies) {
      if (e.dead && e.reviveT <= 0) continue;
      const key = e.type === 'wisp' && e.reveal <= 0 ? 'wispHidden' : e.type;
      const im = this.inst[key], i = counts[key]++;
      if (i >= im.instanceMatrix.count) continue;
      const tx = Math.floor(e.x), ty = Math.floor(e.y);
      const inWater = tx < 0 || ty < 0 || tx >= W || ty >= H || '~S'.includes(g.map.g[ty][tx]) || (g.map.g[ty][tx] === ',' && !g.low());
      const gy = inWater ? -0.3 : this.groundY(tx, ty);
      const bob = e.type === 'wisp' ? Math.sin(t * 3 + e.id) * 0.2 + 0.3 : Math.abs(Math.sin(e.animT)) * 0.08;
      let y = gy + bob - (1 - e.rise) * 1.5;
      let rx = 0, rz = Math.sin(e.animT) * 0.06;
      if (e.dead) { rx = -1.4; y = gy - 0.1; }
      if (e.stun > 0) rz = Math.sin(t * 20) * 0.1;
      m4.compose(p.set(wx(e.x), y, wz(e.y)), new THREE.Quaternion().setFromEuler(e3.set(rx, e.face, rz, 'YXZ')), s3.setScalar(e.type === 'troll' ? 1 : 1));
      im.setMatrixAt(i, m4);
      col.setRGB(1, 1, 1);
      if (e.flash > 0) col.setRGB(1, 1 - e.flash * 0.6, 1 - e.flash * 0.6);
      else if (e.burnT > 0) col.setRGB(1, 0.75, 0.5);
      else if (e.slowT > 0) col.setRGB(0.7, 0.85, 1.2);
      im.setColorAt(i, col);
      if (!e.dead && e.hp < e.maxHp && key !== 'wispHidden') addBar(wx(e.x), y + (e.type === 'troll' ? 3.0 : e.type === 'goblin' ? 1.3 : 2.0), wz(e.y), e.hp / e.maxHp, e.type === 'troll' ? 1.4 : 0.8);
      if (!inWater) addShadow(wx(e.x), wz(e.y), e.type === 'troll' ? 1.8 : e.type === 'crab' ? 1.6 : 1);
    }
    for (const h of g.heroes) if (h.placed && h.down <= 0 && h.hp < h.maxHp) addBar(wx(h.x), 2.4, wz(h.y), h.hp / h.maxHp, 1.0, '#5ab0ff');
    for (const s of g.structs) if (s.kind === 'wall' && s.hp < s.maxHp) addBar(wx(s.tx + 0.5), 2, wz(s.ty + 0.5), s.hp / s.maxHp, 1.2, '#d8c39a');

    // projectiles
    for (const pr of g.projectiles) {
      const key = pr.kind; const im = this.inst[key]; if (!im) continue;
      const i = counts[key]++; if (i >= im.instanceMatrix.count) continue;
      const x = wx(pr.x), z = wz(pr.y), y = pr.z;
      const dx = pr.tx - pr.x, dy = pr.ty - pr.y;
      const yaw = Math.atan2(dx, dy);
      m4.compose(p.set(x, y, z), new THREE.Quaternion().setFromEuler(e3.set(0, yaw + Math.PI, 0)), s3.setScalar(key === 'orb' ? 1 : 1));
      if (key === 'flask') m4.compose(p, new THREE.Quaternion().setFromEuler(e3.set(t * 8, 0, t * 6)), s3.setScalar(1));
      im.setMatrixAt(i, m4);
      if (key === 'orb') { const src = pr.src; const c = src && src.branch === 'frost' ? '#8be3ff' : src && src.key === 'cleric' ? '#fff2a8' : '#c9a6ff'; im.setColorAt(i, col.set(c)); if (Math.random() < 0.4) this.burst(x, y, z, c, 1, 0.3, 0.3, 0); }
      if (key === 'arrow' && pr.st && pr.st.burn && Math.random() < 0.5) this.burst(x, y, z, '#ff7b00', 1, 0.2, 0.3, 0.3);
    }
    for (const k of Object.keys(this.inst)) { const im = this.inst[k]; im.count = Math.min(counts[k], im.instanceMatrix.count); im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }

    // ships and bosses
    const bigs = [...g.ships]; if (g.boss) bigs.push(g.boss);
    const seen = new Set();
    for (const b of bigs) {
      seen.add(b.id);
      let v = this.bigViews.get(b.id);
      if (!v) v = this.makeBig(b);
      this.updateBig(b, v, dt, t);
      addBar(wx(b.x), b.kind === 'dragon' ? 8 : b.kind === 'kraken' ? 5 : b.kind === 'galleon' ? 9 : 6, wz(b.y), Math.max(0, b.hp / b.maxHp), b === g.boss ? 4 : 2, b === g.boss ? '#ff4b3e' : null);
      if (b.kind === 'dragon') addShadow(wx(b.x), wz(b.y), 5);
    }
    for (const [id, v] of this.bigViews) if (!seen.has(id)) { this.root.remove(v.root); this.bigViews.delete(id); }

    this.barsBg.count = bars; this.barsFg.count = bars; this.barsBg.instanceMatrix.needsUpdate = true; this.barsFg.instanceMatrix.needsUpdate = true;
    if (this.barsFg.instanceColor) this.barsFg.instanceColor.needsUpdate = true;
    // hero shadows
    for (const h of g.heroes) if (h.placed) addShadow(wx(h.x), wz(h.y), 1);
    this.shadows.count = shadows; this.shadows.instanceMatrix.needsUpdate = true;

    // pools
    while (this.poolMeshes.length < g.pools.length) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      m.geometry.userData.own = true; m.rotation.x = -Math.PI / 2; this.root.add(m); this.poolMeshes.push(m);
    }
    this.poolMeshes.forEach((m, i) => {
      const pl = g.pools[i]; m.visible = !!pl; if (!pl) return;
      const tx = Math.floor(pl.x), ty = Math.floor(pl.y);
      m.position.set(wx(pl.x), (tx >= 0 && ty >= 0 && tx < W && ty < H ? this.groundY(tx, ty) : 0.1) + 0.05, wz(pl.y));
      m.scale.setScalar(pl.r * TILE * (0.9 + Math.sin(t * 5 + i) * 0.04)); m.material.color.set(pl.color); m.material.opacity = 0.55 * Math.min(1, pl.t / 0.5);
      if (Math.random() < dt * 8) this.burst(m.position.x + rnd(-1, 1) * pl.r, m.position.y, m.position.z + rnd(-1, 1) * pl.r, pl.color, 1, 0.3, 0.6, 1.2);
    });

    // lightning
    const zp = [];
    for (const z of g.zaps) for (let i = 0; i < z.pts.length - 1; i++) {
      const A = z.pts[i], B = z.pts[i + 1];
      let px = wx(A.x), py = A.z, pz = wz(A.y);
      for (let k = 1; k <= 4; k++) {
        const f = k / 4, nx = wx(A.x + (B.x - A.x) * f) + (k < 4 ? rnd(-0.4, 0.4) : 0), ny = A.z + (B.z - A.z) * f + (k < 4 ? rnd(-0.3, 0.3) : 0), nz = wz(A.y + (B.y - A.y) * f) + (k < 4 ? rnd(-0.4, 0.4) : 0);
        zp.push(px, py, pz, nx, ny, nz); px = nx; py = ny; pz = nz;
      }
    }
    this.zapLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(zp, 3));

    // particles
    let n = 0;
    for (let i = this.plist.length - 1; i >= 0; i--) {
      const P = this.plist[i];
      P.life -= dt; if (P.life <= 0) { this.plist.splice(i, 1); continue; }
      P.vy -= 9 * dt; P.x += P.vx * dt; P.y = Math.max(0.1, P.y + P.vy * dt); P.z += P.vz * dt;
      const k = P.life / P.max;
      m4.compose(p.set(P.x, P.y, P.z), new THREE.Quaternion(), s3.setScalar(P.s * k));
      this.parts.setMatrixAt(n, m4); this.parts.setColorAt(n, P.c); n++;
    }
    this.parts.count = n; this.parts.instanceMatrix.needsUpdate = true; if (this.parts.instanceColor) this.parts.instanceColor.needsUpdate = true;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.userData.t += dt;
      const k = r.userData.t / 0.6;
      if (k >= 1) { this.root.remove(r); this.rings.splice(i, 1); continue; }
      r.scale.setScalar(r.userData.r * k * 0.5 * TILE / 2 + 0.1); r.material.opacity = 0.8 * (1 - k);
    }
  }

  makeBig(b) {
    const v = { root: new THREE.Group() };
    if (b.kind === 'ship' || b.kind === 'galleon') { v.hull = clone(b.kind === 'ship' ? 'ghostship' : 'galleon'); v.root.add(v.hull); }
    if (b.kind === 'kraken') {
      v.body = clone('kraken_body'); v.root.add(v.body);
      v.tents = b.tentacles.map((tt, i) => { const g = new THREE.Group(); const m = clone('kraken_tentacle'); g.add(m); const a = (i / 6) * Math.PI * 2; g.position.set(Math.cos(a) * 1.8, 0, Math.sin(a) * 1.8); g.userData.a = a; v.root.add(g); return g; });
    }
    if (b.kind === 'dragon') {
      v.body = clone('dragon_body'); v.root.add(v.body);
      v.wl = clone('dragon_wing'); v.wr = clone('dragon_wing'); v.wr.scale.x = -1;
      v.wl.position.set(0.5, 2.0, 0); v.wr.position.set(-0.5, 2.0, 0);
      v.body.add(v.wl, v.wr);
    }
    v.root.userData.flashMats = [];
    this.root.add(v.root); this.bigViews.set(b.id, v);
    return v;
  }

  updateBig(b, v, dt, t) {
    const X = wx(b.x), Z = wz(b.y);
    if (b.kind === 'ship' || b.kind === 'galleon') {
      v.root.position.set(X, -0.1 + Math.sin(t * 1.2 + b.id) * 0.12, Z);
      v.root.rotation.set(Math.sin(t * 0.9 + b.id) * 0.05, b.leaving ? -Math.PI / 2 : Math.PI / 2 * 0 + (b.x < b.tx - 0.3 ? Math.PI / 2 : 0), Math.sin(t * 1.1) * 0.04);
      v.root.rotation.y = b.leaving ? -Math.PI / 2 : Math.abs(b.x - b.tx) > 0.4 ? Math.PI / 2 : Math.PI;
    } else if (b.kind === 'kraken') {
      v.root.position.set(X, -2.5 + b.rise * 2.3 + Math.sin(t) * 0.15, Z);
      v.body.rotation.y = Math.PI / 2 + Math.sin(t * 0.5) * 0.2;
      v.tents.forEach((g, i) => {
        const tt = b.tentacles[i];
        if (tt.target) {
          const dx = wx(tt.target.x) - (X + g.position.x), dz = wz(tt.target.y) - (Z + g.position.z), d = Math.hypot(dx, dz);
          g.rotation.set(0, 0, 0);
          g.lookAt(new THREE.Vector3(X + g.position.x + dx, 0, Z + g.position.z + dz));
          g.rotateX(Math.PI / 2 - 0.25 + Math.sin(t * 6) * 0.05);
          g.scale.set(1.3, Math.max(1, d / 4), 1.3);
        } else {
          g.rotation.set(Math.sin(t * 1.5 + i) * 0.4, g.userData.a, Math.cos(t * 1.2 + i * 2) * 0.4 + 0.2);
          g.scale.set(1, 0.9 + Math.sin(t + i) * 0.1, 1);
        }
      });
    } else if (b.kind === 'dragon') {
      v.root.position.set(X, 4.5 + Math.sin(t * 2) * 0.4, Z);
      v.root.rotation.y = b.face ?? Math.PI / 2;
      const f = Math.sin(t * 5) * 0.7;
      v.wl.rotation.set(0, 0, f); v.wr.rotation.set(0, 0, -f);
    }
    if (b.flash > 0.5 && Math.random() < 0.3) this.burst(X, 2, Z, '#ffffff', 2, 2, 0.3, 2);
  }

  // ---------- selection helpers ----------
  showSelect(tx, ty, ok, range) {
    this.sel.visible = tx !== null;
    if (tx === null) { this.range.visible = this.rangeFill.visible = false; return; }
    const y = Math.max(0.4, this.groundY(tx, ty)) + 0.06;
    this.sel.position.set(wx(tx + 0.5), y, wz(ty + 0.5));
    this.sel.material.color.set(ok ? '#5cd65c' : '#ff4b3e');
    this.range.visible = this.rangeFill.visible = !!range;
    if (range) {
      for (const m of [this.range, this.rangeFill]) { m.position.set(wx(tx + 0.5), y + 0.02, wz(ty + 0.5)); m.scale.setScalar(range * TILE); }
    }
  }
}
