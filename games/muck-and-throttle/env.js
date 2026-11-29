// Sky, sunlight, time of day and rain.
import * as THREE from 'three';

const TIMES = {
  day: { sun: [-0.55, 0.62, 0.45], sunCol: 0xffe6bd, sunI: 2.7, hemiSky: 0xcfe0ff, hemiGround: 0x6b5a3c, hemiI: 0.95, low: [0.50, 0.60, 0.66], high: [0.13, 0.27, 0.52], cloud: [0.85, 0.85, 0.84], glow: [1.0, 0.82, 0.55], fog: 0xb9c8cf, env: 0.75, exposure: 1.0, stars: 0 },
  sunset: { sun: [-0.86, 0.17, 0.30], sunCol: 0xff9a45, sunI: 3.1, hemiSky: 0xffc7a0, hemiGround: 0x4a3424, hemiI: 0.8, low: [0.98, 0.46, 0.18], high: [0.17, 0.17, 0.38], cloud: [1.0, 0.55, 0.38], glow: [1.0, 0.52, 0.16], fog: 0xd39a72, env: 0.8, exposure: 1.05, stars: 0 },
  night: { sun: [0.35, 0.7, -0.3], sunCol: 0x8fa8e8, sunI: 0.85, hemiSky: 0x4a66a0, hemiGround: 0x1d1a14, hemiI: 0.95, low: [0.030, 0.050, 0.095], high: [0.004, 0.008, 0.025], cloud: [0.05, 0.065, 0.10], glow: [0.55, 0.65, 0.9], fog: 0x0b1120, env: 0.35, exposure: 1.15, stars: 1 }
};

export function makeEnvironment(renderer, scene) {
  const SUN = new THREE.Vector3(...TIMES.day.sun).normalize();
  const u = { sun: { value: SUN }, low: { value: new THREE.Vector3() }, high: { value: new THREE.Vector3() }, cloud: { value: new THREE.Vector3() }, glow: { value: new THREE.Vector3() }, stars: { value: 0 }, over: { value: 0 } };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 sun, low, high, cloud, glow; uniform float stars, over; varying vec3 d;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.0);
        vec3 c=mix(low,high,pow(y,0.55));
        vec2 p=v.xz/(v.y+0.18)*1.6; float f=n(p)*0.55+n(p*2.3)*0.28+n(p*5.1)*0.17;
        c=mix(c,cloud,smoothstep(0.50-over*0.34,0.78-over*0.2,f)*smoothstep(0.01,0.16,v.y));
        if(stars>0.0){ vec2 q=floor(v.xz/(v.y+0.3)*170.0); c+=vec3(step(0.9965,h(q)))*stars*(1.0-over)*smoothstep(0.05,0.25,v.y)*0.8; }
        float s=max(dot(v,sun),0.0); c+=glow*(pow(s,900.0)*4.0+pow(s,12.0)*0.2)*(1.0-over*0.9);
        float grey=dot(c,vec3(0.33)); c=mix(c,vec3(grey)*0.78,over*0.75);
        if(v.y<0.0) c=mix(c,low*0.22,min(-v.y*8.0,1.0));
        gl_FragColor=vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), skyMat); sky.renderOrder = -1; scene.add(sky);
  scene.fog = new THREE.Fog(0xb9c8cf, 90, 380);
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6b5a3c, 0.95);
  const sun = new THREE.DirectionalLight(0xffe6bd, 2.7);
  sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 140 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target);

  const RN = 700, rp = new Float32Array(RN * 6), drops = [];
  for (let i = 0; i < RN; i++) drops.push([Math.random() * 44 - 22, Math.random() * 18 - 4, Math.random() * 44 - 22]);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xc4d6e4, transparent: true, opacity: 0.42, depthWrite: false }));
  rain.frustumCulled = false; rain.visible = false; scene.add(rain);

  let cur = TIMES.day, key = null, envTex = null, applied = -1;
  const pm = new THREE.PMREMGenerator(renderer);
  function reflections() {
    const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), skyMat); s.add(m);
    envTex?.dispose(); envTex = pm.fromScene(s, 0.02); scene.environment = envTex.texture; m.geometry.dispose();
  }
  function overcast(k) {
    if (Math.abs(k - applied) < 0.004) return; applied = k;
    u.over.value = k;
    sun.intensity = cur.sunI * (1 - k * 0.72); hemi.intensity = cur.hemiI * (1 + k * 0.12);
    scene.fog.color.set(cur.fog).lerp(new THREE.Color(cur.stars ? 0x0a0e16 : 0x7d868c), k * 0.75);
    scene.fog.near = 90 - k * 50; scene.fog.far = 380 - k * 190;
    scene.environmentIntensity = cur.env * (1 - k * 0.25);
  }
  function setTime(k) {
    if (k === key) return; key = k; cur = TIMES[k];
    SUN.set(...cur.sun).normalize();
    for (const n of ['low', 'high', 'cloud', 'glow']) u[n].value.set(...cur[n]);
    u.stars.value = cur.stars; sun.color.set(cur.sunCol); hemi.color.set(cur.hemiSky); hemi.groundColor.set(cur.hemiGround);
    renderer.toneMappingExposure = cur.exposure;
    applied = -1; overcast(0); reflections();
  }
  setTime('day');
  return {
    sky, sun, SUN, setTime, get time() { return key; },
    update(camera, focus, wet, raining, dt) {
      sky.position.copy(camera.position);
      sun.position.copy(focus).addScaledVector(SUN, 65); sun.target.position.copy(focus);
      overcast(raining);
      rain.visible = raining > 0.03;
      if (!rain.visible) return;
      const n = Math.floor(RN * raining);
      for (let i = 0; i < n; i++) {
        const d = drops[i]; d[1] -= 24 * dt; if (d[1] < -4) { d[1] += 18; }
        rp.set([d[0], d[1], d[2], d[0] + 0.05, d[1] + 0.55, d[2] + 0.02], i * 6);
      }
      rg.setDrawRange(0, n * 2); rg.attributes.position.needsUpdate = true;
      rain.position.copy(camera.position);
    }
  };
}
