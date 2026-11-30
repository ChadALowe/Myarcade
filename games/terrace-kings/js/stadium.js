// Pitch, goals, stands, crowd and floodlights.
import * as THREE from 'three';
import { makeGoal, makeFloodlight, makeFlag } from './models.js';

export const PITCH = { L: 105, W: 68, HL: 52.5, HW: 34, GOAL_W: 7.32, GOAL_H: 2.44 };

function pitchTexture() {
  const ppm = 10; // pixels per metre
  const AL = 125, AW = 88; // texture covers pitch plus apron
  const c = document.createElement('canvas'); c.width = 1024 * 1.25; c.height = Math.round(c.width * AW / AL);
  const s = c.width / AL;
  const g = c.getContext('2d');
  g.fillStyle = '#2f7d32'; g.fillRect(0, 0, c.width, c.height);
  // mown stripes across the length
  for (let i = 0; i < 22; i++) {
    g.fillStyle = i % 2 ? '#3a8f3a' : '#33843a';
    g.fillRect((i * AL / 22) * s, 0, (AL / 22) * s + 1, c.height);
  }
  // subtle noise
  const img = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 10; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n * 0.5; }
  g.putImageData(img, 0, 0);
  const X = x => (x + AL / 2) * s, Z = z => (z + AW / 2) * s;
  g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = 0.14 * s * 1.4; g.fillStyle = 'rgba(255,255,255,0.92)';
  const { HL, HW } = PITCH;
  g.strokeRect(X(-HL), Z(-HW), PITCH.L * s, PITCH.W * s);
  g.beginPath(); g.moveTo(X(0), Z(-HW)); g.lineTo(X(0), Z(HW)); g.stroke();
  g.beginPath(); g.arc(X(0), Z(0), 9.15 * s, 0, Math.PI * 2); g.stroke();
  const dot = (x, z) => { g.beginPath(); g.arc(X(x), Z(z), 0.3 * s, 0, Math.PI * 2); g.fill(); };
  dot(0, 0);
  for (const d of [-1, 1]) {
    const gx = d * HL;
    g.strokeRect(Math.min(X(gx), X(gx - d * 16.5)), Z(-20.16), 16.5 * s, 40.32 * s);
    g.strokeRect(Math.min(X(gx), X(gx - d * 5.5)), Z(-9.16), 5.5 * s, 18.32 * s);
    dot(gx - d * 11, 0);
    g.beginPath();
    const a = Math.acos(5.5 / 9.15);
    if (d > 0) g.arc(X(gx - 11), Z(0), 9.15 * s, Math.PI - a, Math.PI + a); else g.arc(X(gx + 11), Z(0), 9.15 * s, -a, a);
    g.stroke();
    for (const e of [-1, 1]) {
      g.beginPath();
      const cx = X(gx), cz = Z(e * HW);
      const start = d > 0 ? (e > 0 ? Math.PI : Math.PI / 2) : (e > 0 ? -Math.PI / 2 : 0);
      g.arc(cx, cz, 1 * s, start, start + Math.PI / 2); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { tex: t, AL, AW };
}

function netTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2;
  for (let i = 0; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(64, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const SPONSORS = ['TERRACE KINGS', 'PIE & PEAS', 'BLACK COUNTRY BUILDERS', 'KICK OFF COFFEE', 'GAFFER TAPE CO', 'MIDLAND METRO MOTORS', 'ONE NIL BETTER', 'BOVRIL-ISH', 'THE SHED ARCADE'];
function boardTexture(colA, colB) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 64;
  const g = c.getContext('2d');
  let x = 0, i = 0;
  while (x < c.width) {
    const w = 256;
    g.fillStyle = i % 2 ? colA : colB; g.fillRect(x, 0, w, 64);
    g.fillStyle = i % 2 ? '#fff' : '#111'; g.font = 'bold 30px Arial Black, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(SPONSORS[i % SPONSORS.length], x + w / 2, 33, w - 16);
    x += w; i++;
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function buildStadium(scene, homeKit, awayKit, quality) {
  const group = new THREE.Group(); scene.add(group);
  const { HL, HW } = PITCH;
  // pitch
  const pt = pitchTexture();
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(pt.AL, pt.AW), new THREE.MeshLambertMaterial({ map: pt.tex }));
  pitch.rotation.x = -Math.PI / 2; group.add(pitch);
  const surround = new THREE.Mesh(new THREE.PlaneGeometry(220, 180), new THREE.MeshLambertMaterial({ color: '#2a3a2a' }));
  surround.rotation.x = -Math.PI / 2; surround.position.y = -0.02; group.add(surround);

  // goals + nets
  const netMat = new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.9 });
  const goals = [];
  for (const d of [-1, 1]) {
    const gl = makeGoal();
    gl.position.set(d * HL, 0, 0); if (d < 0) gl.rotation.y = Math.PI;
    group.add(gl);
    const W = PITCH.GOAL_W, H = PITCH.GOAL_H, D = 2;
    const mk = (w, h, rep) => { const m = netMat.clone(); m.map = netMat.map.clone(); m.map.repeat.set(rep[0], rep[1]); m.map.needsUpdate = true; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); };
    const back = mk(W, H * 0.55 + 0.01, [W * 3, H * 1.6]); back.position.set(d * (HL + D), H * 0.275, 0); back.rotation.y = Math.PI / 2;
    const top = mk(D, W, [D * 3, W * 3]); top.rotation.x = -Math.PI / 2; top.position.set(d * (HL + D / 2), H, 0);
    group.add(back, top);
    for (const e of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BufferGeometry(), netMat);
      const v = new Float32Array([0, 0, 0, D, 0, 0, D, H * 0.55, 0, 0, H, 0, D, H, 0]);
      side.geometry.setAttribute('position', new THREE.BufferAttribute(v, 3));
      side.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, D * 3, 0, D * 3, H * 1.6, 0, H * 3, D * 3, H * 3]), 2));
      side.geometry.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4]);
      side.position.set(d * HL, 0, e * W / 2); if (d < 0) side.scale.x = -1;
      group.add(side);
    }
    // sloping back net from crossbar line to back bar
    const sl = new THREE.Mesh(new THREE.BufferGeometry(), netMat);
    const sv = new Float32Array([0, H, -W / 2, 0, H, W / 2, D, H * 0.55, W / 2, D, H * 0.55, -W / 2]);
    sl.geometry.setAttribute('position', new THREE.BufferAttribute(sv, 3));
    sl.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, W * 3, 0, W * 3, 4, 0, 4]), 2));
    sl.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    sl.position.set(d * HL, 0, 0); if (d < 0) sl.scale.x = -1;
    group.add(sl);
    top.visible = false; // the sloped net replaces the flat roof
    goals.push(gl);
  }
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) { const f = makeFlag(); f.position.set(dx * HL, 0, dz * HW); group.add(f); }

  // advertising boards
  const bt = boardTexture('#14213d', '#fca311');
  const boards = [];
  const addBoard = (len, x, z, ry) => {
    const t = bt.clone(); t.needsUpdate = true; t.repeat.set(len / 40, 1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.15), [new THREE.MeshLambertMaterial({ color: '#222' }), new THREE.MeshLambertMaterial({ color: '#222' }), new THREE.MeshLambertMaterial({ color: '#222' }), new THREE.MeshLambertMaterial({ color: '#222' }), new THREE.MeshBasicMaterial({ map: t }), new THREE.MeshBasicMaterial({ map: t })]);
    m.position.set(x, 0.45, z); m.rotation.y = ry; group.add(m); boards.push(t);
  };
  addBoard(112, 0, -(HW + 4), 0); addBoard(112, 0, HW + 4, Math.PI);
  addBoard(76, -(HL + 5), 0, Math.PI / 2); addBoard(76, HL + 5, 0, -Math.PI / 2);

  // stands
  const standMat = new THREE.MeshLambertMaterial({ color: '#3b4250', flatShading: true });
  const roofMat = new THREE.MeshLambertMaterial({ color: '#c9ced6', flatShading: true, side: THREE.DoubleSide });
  const rows = quality === 'low' ? 7 : 12;
  const rowD = 0.85, rowH = 0.5, seat = 0.62;
  const seats = [];
  const stand = (len, cx, cz, ry, offset, away) => {
    const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; group.add(g);
    // stepped concrete tiers (local: rows go toward -z away from pitch)
    for (let r = 0; r < rows; r++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, 0.7 + r * rowH, rowD), standMat);
      b.position.set(0, (0.7 + r * rowH) / 2, -offset - r * rowD); g.add(b);
    }
    const backH = 0.7 + rows * rowH + 5;
    const back = new THREE.Mesh(new THREE.BoxGeometry(len, backH, 0.6), standMat);
    back.position.set(0, backH / 2, -offset - rows * rowD - 0.3); g.add(back);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 2, 0.3, rows * rowD + 4), roofMat);
    roof.position.set(0, backH + 0.2, -offset - rows * rowD / 2 + 1.5); roof.rotation.x = -0.08; g.add(roof);
    g.updateMatrixWorld(true);
    for (let r = 0; r < rows; r++) {
      for (let x = -len / 2 + 0.5; x < len / 2 - 0.4; x += seat) {
        if (Math.random() < 0.1) continue;
        const p = new THREE.Vector3(x + (Math.random() - 0.5) * 0.15, 0.7 + r * rowH, -offset - r * rowD - 0.1).applyMatrix4(g.matrixWorld);
        const isAway = away && Math.abs(x) < len * 0.32;
        seats.push({ p, ry, away: isAway });
      }
    }
  };
  stand(116, 0, -(HW + 7), 0, 0, false);          // far side main stand
  stand(116, 0, HW + 9, Math.PI, 0, false);        // near side (behind camera)
  stand(80, -(HL + 8), 0, Math.PI / 2, 0, false);  // left end
  stand(80, HL + 8, 0, -Math.PI / 2, 0, true);     // right end with away fans

  // crowd as one instanced mesh, bobbing in the vertex shader
  const fanGeo = new THREE.BoxGeometry(0.42, 0.72, 0.32); fanGeo.translate(0, 0.36, 0);
  const fanMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const uniforms = { uTime: { value: 0 }, uJump: { value: 0.15 } };
  fanMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uniforms.uTime; sh.uniforms.uJump = uniforms.uJump;
    sh.vertexShader = 'uniform float uTime; uniform float uJump;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
       float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
       transformed.y += uJump * max(0.0, sin(uTime * (6.0 + fract(ph) * 3.0) + ph)) * 0.55;
       #endif`);
  };
  const crowd = new THREE.InstancedMesh(fanGeo, fanMat, seats.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color();
  const homeCols = [homeKit.c1, homeKit.c1, homeKit.c2, homeKit.c1, '#d9d9d9', '#2b2b2b', '#5c4a3a', homeKit.shorts];
  const awayCols = [awayKit.c1, awayKit.c1, awayKit.c2, '#2b2b2b', awayKit.c1];
  seats.forEach((s, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.ry + (Math.random() - 0.5) * 0.3);
    const h = 0.88 + Math.random() * 0.25; sc.set(1, h, 1);
    m4.compose(s.p, q, sc); crowd.setMatrixAt(i, m4);
    const list = s.away ? awayCols : homeCols;
    col.set(list[Math.floor(Math.random() * list.length)]).multiplyScalar(0.75 + Math.random() * 0.3);
    crowd.setColorAt(i, col);
  });
  crowd.instanceMatrix.needsUpdate = true; if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  crowd.frustumCulled = false;
  group.add(crowd);

  // floodlights from Blender
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    const f = makeFloodlight(); f.position.set(dx * (HL + 14), 0, dz * (HW + 15));
    f.lookAt(0, 0, 0);
    group.add(f);
  }

  let jump = 0.15, boardScroll = 0;
  return {
    group, goals,
    update(dt, t, excitement) {
      const target = 0.12 + excitement * 0.9;
      jump += (target - jump) * Math.min(1, dt * 3);
      uniforms.uJump.value = jump; uniforms.uTime.value = t;
      boardScroll += dt * 0.02; boards.forEach(b => { b.offset.x = boardScroll; });
    },
    dispose() { scene.remove(group); group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); },
  };
}
