// Spray, exhaust smoke, wheel ruts, caked mud and the dirty cab window.
import * as THREE from 'three';
const rr = (a, b) => a + Math.random() * (b - a);

export function makeParticles(scene, count = 260) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c), list = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false; s.renderOrder = 5; scene.add(s); list.push({ s, life: 0, max: 1, v: new THREE.Vector3(), grav: 0, grow: 0, size: 1, alpha: 1 });
  }
  let next = 0;
  return {
    emit(x, y, z, vx, vy, vz, colour, size, life, grav = 0, grow = 2.4, alpha = 0.34) {
      const p = list[next = (next + 1) % count];
      p.s.position.set(x, y, z); p.v.set(vx, vy, vz); p.life = p.max = life; p.grav = grav; p.grow = grow; p.size = size; p.alpha = alpha;
      p.s.material.color.set(colour); p.s.scale.setScalar(size); p.s.visible = true;
    },
    update(dt) {
      for (const p of list) {
        if (!p.s.visible) continue;
        p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; }
        p.v.y -= p.grav * dt; p.s.position.addScaledVector(p.v, dt);
        const k = 1 - p.life / p.max;
        p.s.scale.setScalar(p.size * (1 + k * p.grow)); p.s.material.opacity = p.alpha * (1 - k);
      }
    },
    clear() { for (const p of list) p.s.visible = false; },
    spread: rr
  };
}

/** Ribbons laid on the ground behind the wheels; the oldest are reused. */
export function makeRuts(scene, quads = 900) {
  const pos = new Float32Array(quads * 12), col = new Float32Array(quads * 16), idx = [];
  for (let i = 0; i < quads; i++) { const v = i * 4; idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 }));
  mesh.frustumCulled = false; mesh.renderOrder = 3.2; scene.add(mesh);
  let next = 0, dirty = false;
  return {
    /** a and b are {l:[x,y,z], r:[x,y,z]} edges */
    add(a, b, rgb, alpha) {
      pos.set([...a.l, ...a.r, ...b.l, ...b.r], next * 12);
      for (let k = 0; k < 4; k++) col.set([rgb[0], rgb[1], rgb[2], alpha], next * 16 + k * 4);
      next = (next + 1) % quads; dirty = true;
    },
    flush() { if (dirty) { g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; dirty = false; } },
    clear() { pos.fill(0); col.fill(0); dirty = true; }
  };
}

/** Adds caked mud to a material. uniforms = {uDirt, uBase} shared by one tractor. */
export function addDirt(material, uniforms) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMudP; varying float vMudH; uniform float uBase;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMudP = position; vMudH = (modelMatrix * vec4(position,1.0)).y - uBase;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vMudP; varying float vMudH; uniform float uDirt;
      float mh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float mn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(mh(i),mh(i+vec3(1,0,0)),f.x),mix(mh(i+vec3(0,1,0)),mh(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(mh(i+vec3(0,0,1)),mh(i+vec3(1,0,1)),f.x),mix(mh(i+vec3(0,1,1)),mh(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      float mudAmt = 0.0;
      if (uDirt > 0.01) {
        float reach = clamp(1.35 - vMudH * 0.42, 0.0, 1.0);
        float grain = mn(vMudP * 5.0) * 0.65 + mn(vMudP * 19.0) * 0.35;
        float edge = 0.92 - uDirt * reach * 0.78;
        mudAmt = smoothstep(edge - 0.04, edge + 0.05, grain);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.095, 0.055, 0.026) * (0.7 + mn(vMudP * 31.0) * 0.7), mudAmt);
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, mudAmt);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - mudAmt;');
  };
  material.customProgramCacheKey = () => 'mud';
}

/** Splashes and raindrops on the cab window, cleared by wipers. */
export function makeWindscreen(canvas) {
  const g = canvas.getContext('2d');
  let wiping = 0, marks = 0, shown = false;
  const size = () => { const w = Math.round(innerWidth), h = Math.round(innerHeight); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; marks = 0; } };
  const spot = () => [rr(0.04, 0.96) * canvas.width, Math.pow(Math.random(), 0.8) * canvas.height * 0.72];
  return {
    get marks() { return marks; }, get wiping() { return wiping > 0; },
    show(on) { if (on !== shown) { shown = on; canvas.style.display = on ? 'block' : 'none'; if (on) size(); } },
    mud() {
      if (!shown || marks > 110) return; size();
      const [x, y] = spot(), r = rr(4, 17);
      g.fillStyle = `rgba(${rr(55, 85) | 0},${rr(36, 55) | 0},${rr(18, 30) | 0},${rr(0.6, 0.92)})`;
      g.beginPath(); for (let i = 0; i <= 12; i++) { const a = i / 12 * 6.283, k = r * rr(0.6, 1.35); g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } g.fill();
      for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(x + rr(-2.6, 2.6) * r, y + rr(-2.6, 2.6) * r, rr(1, 3.5), 0, 7); g.fill(); }
      marks++;
    },
    drop() {
      if (!shown || marks > 260) return; size();
      const [x, y] = spot(), r = rr(1.5, 4.5);
      g.fillStyle = 'rgba(200,222,235,.34)'; g.beginPath(); g.ellipse(x, y, r, r * 1.35, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x - r * 0.4, y - r * 0.6, 1.5, 1.5); marks++;
    },
    wipe() { if (wiping <= 0 && shown) { wiping = 0.0001; return true; } return false; },
    clear() { size(); g.clearRect(0, 0, canvas.width, canvas.height); marks = 0; wiping = 0; },
    update(dt) {
      if (wiping <= 0) return;
      const prev = Math.sin(Math.min(1, wiping / 0.75) * Math.PI);
      wiping += dt;
      const now = Math.sin(Math.min(1, wiping / 0.75) * Math.PI), w = canvas.width, h = canvas.height;
      g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
      for (const [px, dir] of [[w * 0.27, 1], [w * 0.73, -1]]) {
        const a0 = -Math.PI / 2 + dir * (-1.35 + 2.7 * prev), a1 = -Math.PI / 2 + dir * (-1.35 + 2.7 * now);
        g.beginPath(); g.moveTo(px, h * 0.95); g.arc(px, h * 0.95, Math.max(w * 0.4, h), Math.min(a0, a1) - 0.06, Math.max(a0, a1) + 0.06); g.fill();
      }
      g.restore();
      if (wiping >= 0.75) { wiping = 0; marks = Math.floor(marks * 0.1); }
    }
  };
}
