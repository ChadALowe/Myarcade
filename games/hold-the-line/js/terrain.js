// Beach terrain + sea. World axes: X runs along the beach, -Z is out to sea, +Z is inland.
import * as THREE from 'three';

export const BEACH_HALF = 230;          // beach runs x = -230..230
export const ROAD_X = 0;                // inland road runs along Z at x = 0
export const CHECKPOINT = new THREE.Vector3(0, 0, 82);
export const ROAD_H = 5.2;

// ---------- deterministic noise ----------
function hash(x, z) { let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z) { return vnoise(x, z) * 0.55 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.15; }
const smooth = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };

export function shoreZ(x) { return 3 * Math.sin(x * 0.021) + 2 * Math.sin(x * 0.053 + 1.0); }

export function heightAt(x, z) {
  const d = z - shoreZ(x);
  let h;
  if (d < 0) h = Math.max(d * 0.09, -14) + (fbm(x * 0.1, z * 0.1) - 0.5) * 0.3 * Math.min(1, -d / 10);
  else if (d < 42) h = d * 0.055 + (fbm(x * 0.08, z * 0.08) - 0.5) * 0.25 * smooth(0, 10, d);
  else {
    const t = d - 42;
    h = 2.31 + Math.min(t, 18) * 0.16 + (fbm(x * 0.045, z * 0.06) - 0.35) * 3.2 * smooth(0, 14, t);
  }
  // end walls: rocky headlands at both ends of the beach
  const ex = Math.abs(x) - BEACH_HALF + 20;
  if (ex > 0) h += ex * ex * 0.02 * (0.7 + fbm(x * 0.1, z * 0.1) * 0.6);
  // flatten inland road (along Z at x=0) and the track behind the beach
  const roadMask = (1 - smooth(4.5, 9, Math.abs(x - ROAD_X))) * smooth(46, 58, d);
  h = h + (ROAD_H - h) * roadMask;
  return h;
}

// sea waves (shared with GLSL below)
export function waveAt(x, z, t) {
  return 0.22 * Math.sin(x * 0.045 + t * 0.9) * Math.cos(z * 0.06 - t * 0.7)
       + 0.14 * Math.sin((x + z) * 0.11 + t * 1.6)
       + 0.06 * Math.sin(z * 0.31 + t * 2.3);
}

export function buildTerrain(scene) {
  const W = 520, D = 260, SX = 208, SZ = 104;
  const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 40);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), wet = new THREE.Color('#b89a6a'), sand = new THREE.Color('#e9d3a0'), dry = new THREE.Color('#dcc48e'),
    under = new THREE.Color('#8f7a52'), grass = new THREE.Color('#7f9a4a'), grass2 = new THREE.Color('#5f7d3a'), dirt = new THREE.Color('#9b8461'), rock = new THREE.Color('#8b857a');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const d = z - shoreZ(x), n = fbm(x * 0.3, z * 0.3);
    if (d < -1) c.copy(under);
    else if (d < 3) c.copy(wet).lerp(sand, smooth(-1, 3, d) * 0.3);
    else if (d < 40) c.copy(sand).lerp(dry, n);
    else c.copy(dry).lerp(n > 0.5 ? grass : grass2, smooth(40, 52, d) * (0.6 + n * 0.4));
    const roadMask = (1 - smooth(3.2, 4.2, Math.abs(x - ROAD_X))) * smooth(48, 54, d);
    c.lerp(dirt, roadMask);
    if (Math.abs(x) > BEACH_HALF - 22) c.lerp(rock, smooth(BEACH_HALF - 22, BEACH_HALF - 5, Math.abs(x)) * 0.85);
    c.offsetHSL(0, 0, (n - 0.5) * 0.06);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false; mesh.updateMatrix();
  scene.add(mesh);
  return mesh;
}

export function buildSea(scene) {
  const geo = new THREE.PlaneGeometry(1400, 700, 160, 80);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -300);
  const uniforms = {
    uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.5, 0.4, -0.7).normalize() },
    uFogColor: { value: new THREE.Color() }, uFogNear: { value: 1 }, uFogFar: { value: 1000 }, uDim: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true,
    vertexShader: /* glsl */`
      uniform float uTime; varying vec3 vW; varying float vH; varying float vFog;
      float wave(vec2 p, float t){
        return 0.22*sin(p.x*0.045+t*0.9)*cos(p.y*0.06-t*0.7) + 0.14*sin((p.x+p.y)*0.11+t*1.6) + 0.06*sin(p.y*0.31+t*2.3);
      }
      void main(){
        vec4 w = modelMatrix*vec4(position,1.0);
        float h = wave(w.xz, uTime);
        w.y += h; vH = h; vW = w.xyz;
        vec4 mv = viewMatrix*w; vFog = -mv.z;
        gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uSun; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar; uniform float uDim;
      varying vec3 vW; varying float vH; varying float vFog;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float shoreZ(float x){return 3.0*sin(x*0.021)+2.0*sin(x*0.053+1.0);}
      void main(){
        float d = vW.z - shoreZ(vW.x);            // <0 offshore
        float depth = clamp(-d*0.09, 0.0, 14.0);
        vec3 shallow = vec3(0.30,0.78,0.74), mid = vec3(0.07,0.45,0.58), deep = vec3(0.03,0.22,0.38);
        vec3 col = mix(shallow, mid, smoothstep(0.0,2.5,depth));
        col = mix(col, deep, smoothstep(3.0,14.0,depth));
        // normals from analytic-ish derivative for sparkle
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
        if(n.y<0.0) n=-n;
        vec3 V = normalize(cameraPosition - vW);
        vec3 R = reflect(-uSun, n);
        float spec = pow(max(dot(R,V),0.0), 80.0)*1.2;
        float fres = pow(1.0-max(dot(n,V),0.0), 4.0);
        col += vec3(0.55,0.7,0.8)*fres*0.5 + vec3(1.0,0.93,0.8)*spec;
        col += vH*0.12;
        // foam: shore break + wave crests
        float n1 = noise(vW.xz*0.35 + vec2(uTime*0.3, uTime*0.2));
        float band = sin(d*1.6 + uTime*1.8 + n1*3.0)*0.5+0.5;
        float shore = smoothstep(-6.0, 0.2, d) * (1.0 - smoothstep(0.2, 1.2, d));
        float foam = shore * smoothstep(0.45, 0.7, band*0.6 + n1*0.6);
        foam += smoothstep(0.26, 0.34, vH) * smoothstep(0.55,0.8,n1) * 0.7;
        col = mix(col, vec3(0.97,0.98,0.96), clamp(foam,0.0,1.0));
        float alpha = mix(0.55, 0.95, smoothstep(0.0, 2.0, depth)) ;
        alpha = max(alpha, foam);
        alpha *= 1.0 - smoothstep(-0.3, 1.4, d);
        col *= uDim;
        float fogF = smoothstep(uFogNear, uFogFar, vFog);
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  mesh.matrixAutoUpdate = false; mesh.updateMatrix();
  scene.add(mesh);
  return mesh;
}

// ray vs heightfield + water. returns {point, kind:'ground'|'water', dist} or null
export function rayTerrain(origin, dir, maxDist = 400) {
  let prevT = 0, step = 0.6;
  const p = new THREE.Vector3();
  for (let t = step; t < maxDist; t += step) {
    p.copy(origin).addScaledVector(dir, t);
    const g = heightAt(p.x, p.z), water = 0;
    const below = p.y < Math.max(g, water);
    if (below) {
      let a = prevT, b = t;
      for (let i = 0; i < 10; i++) {
        const m = (a + b) / 2; p.copy(origin).addScaledVector(dir, m);
        if (p.y < Math.max(heightAt(p.x, p.z), water)) b = m; else a = m;
      }
      p.copy(origin).addScaledVector(dir, b);
      return { point: p.clone(), kind: heightAt(p.x, p.z) < -0.05 ? 'water' : 'ground', dist: b };
    }
    prevT = t;
    if (t > 40) step = 1.2;
  }
  return null;
}
