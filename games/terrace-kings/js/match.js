// The match engine: ball physics, players, AI, rules, set pieces and penalty shootouts.
import * as THREE from 'three';
import { PITCH } from './stadium.js?v=202612011447';
import { FORMATIONS } from './teams.js?v=202612011447';
import { makePlayer, makeBall, pose } from './models.js?v=202612011447';

const G = 9.81, R = 0.16;
const { HL, HW } = PITCH;
const GW = PITCH.GOAL_W / 2, GH = PITCH.GOAL_H;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const norm01 = s => clamp((s - 20) / 79, 0, 1);

// distance travelled by a ground ball starting at speed v (matches rolling friction below)
function rollDistance(v) { let d = 0; const dt = 1 / 60; while (v > 0.3) { d += v * dt; v -= (1.1 + 0.22 * v) * dt; } return d; }
const ROLL = []; for (let v = 0; v <= 40; v += 0.5) ROLL.push(rollDistance(v));
function speedFor(d) { for (let i = 0; i < ROLL.length; i++) if (ROLL[i] >= d) return i * 0.5; return 40; }

function distToSegment(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / L, 0, 1);
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

const DIFF = [
  { stat: 0.86, think: 0.42, react: 0.32, tackle: 0.75, aim: 1.35 },
  { stat: 1.0, think: 0.28, react: 0.22, tackle: 1.0, aim: 1.0 },
  { stat: 1.1, think: 0.17, react: 0.13, tackle: 1.2, aim: 0.8 },
];

class Player {
  constructor(match, team, data, slotIdx, num) {
    this.m = match; this.team = team; this.data = data; this.slotIdx = slotIdx;
    this.slot = FORMATIONS[team.formation][slotIdx];
    this.role = this.slot.r; this.isGK = this.role === 'GK';
    const st = data.stats, mul = team.user ? 1 : match.diff.stat;
    this.s = { pac: norm01(st.pac * mul), sho: norm01(st.sho * mul), pas: norm01(st.pas * mul), def: norm01(st.def * mul), gk: norm01(st.gk * mul) };
    this.maxSpeed = 6.3 + this.s.pac * 2.6;
    this.x = 0; this.z = 0; this.vx = 0; this.vz = 0; this.face = 0;
    this.state = 'normal'; this.stateT = 0; this.kickCd = 0; this.tackleCd = 0; this.stun = 0;
    this.phase = Math.random() * 6; this.anim = 'idle'; this.animX = 0;
    this.think = Math.random() * 0.3; this.runT = 0; this.runX = 0; this.runZ = 0;
    this.expect = 0; this.holding = false; this.dive = null;
    this.parts = makePlayer(data, this.isGK ? team.gkKit : team.kit, num, this.isGK);
    match.scene.add(this.parts.root);
    this.shadow = new THREE.Mesh(match.shadowGeo, match.shadowMat); this.shadow.rotation.x = -Math.PI / 2; this.shadow.scale.setScalar(0.9);
    match.scene.add(this.shadow);
    this.name = data.last;
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  fx() { return Math.sin(this.face); }
  fz() { return Math.cos(this.face); }
  setState(s, t) { this.state = s; this.stateT = t; }
}

export class Match {
  constructor(opts) {
    Object.assign(this, opts); // scene, teams:[{data, kit, gkKit, user}], halfSeconds, difficulty, sound, needWinner, shootoutOnly
    this.diff = DIFF[this.difficulty ?? 1];
    this.events = [];
    this.shadowGeo = new THREE.CircleGeometry(0.5, 12);
    this.shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
    this.T = this.teams.map((t, i) => ({
      i, data: t.data, kit: t.kit, gkKit: t.gkKit, user: !!t.user, formation: t.data.formation,
      dir: i === 0 ? 1 : -1, score: 0, players: [], ctrl: null, short: t.data.short, name: t.data.name,
    }));
    for (const team of this.T) {
      team.data.lineup.forEach((sqIdx, slotIdx) => {
        const d = team.data.squad[sqIdx];
        team.players.push(new Player(this, team, d, slotIdx, d.num));
      });
      team.gk = team.players.find(p => p.isGK) || team.players[0];
    }
    this.all = [...this.T[0].players, ...this.T[1].players];
    this.ball = { pos: new THREE.Vector3(0, R, 0), vel: new THREE.Vector3(), curve: 0, owner: null, last: null, mesh: makeBall(), live: true };
    this.ballSpinQ = new THREE.Quaternion();
    this.scene.add(this.ball.mesh);
    this.ballShadow = new THREE.Mesh(this.shadowGeo, this.shadowMat); this.ballShadow.rotation.x = -Math.PI / 2; this.scene.add(this.ballShadow);
    // indicator over the controlled player
    const ind = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 4), new THREE.MeshBasicMaterial({ color: 0xffe14d }));
    ind.rotation.x = Math.PI; this.indicator = ind; this.scene.add(ind);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 20), new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.85, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; this.ring = ring; this.scene.add(ring);
    const aim = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.34, 20), new THREE.MeshBasicMaterial({ color: 0xffe14d, side: THREE.DoubleSide, depthTest: false }));
    aim.rotation.y = Math.PI / 2; aim.visible = false; this.aimMark = aim; this.scene.add(aim);

    this.clock = 0; this.half = 1; this.kickoffTeam = 0; this.excite = 0.2;
    this.scorers = [];
    this.replay = []; this.recT = 0;
    this.time = 0;
    if (this.shootoutOnly) this.startShootout(); else this.setKickoff(0, true);
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  other(team) { return this.T[1 - team.i]; }
  minute() { const f = this.clock / this.halfSeconds; return Math.min(this.half === 1 ? 45 : 90, Math.floor((this.half - 1) * 45 + f * 45)); }

  // ---------- positioning ----------
  formationSpot(p, kickoff = false) {
    const team = p.team, b = this.ball.pos, dir = team.dir;
    if (p.isGK) return { x: -dir * (HL - 1), z: 0 };
    const slot = p.slot;
    if (kickoff) {
      let x = Math.min(slot.x * 0.92, -0.04), z = slot.z * 0.85;
      return { x: dir * x * HL, z: z * HW };
    }
    const own = this.ball.owner ? this.ball.owner.team === team : (this.lastPoss === team);
    const bx = clamp(b.x * dir / HL, -1, 1), bz = clamp(b.z / HW, -1, 1);
    let x = slot.x * 0.62 + bx * 0.48 + (own ? 0.22 : -0.02);
    if (slot.r === 'FWD' && own) x += 0.08;
    if (slot.r === 'DEF') x = Math.min(x, bx + (own ? 0.05 : -0.08));
    x = clamp(x, -0.9, 0.86);
    const z = clamp(slot.z * (own ? 0.95 : 0.75) + bz * 0.28, -0.93, 0.93);
    return { x: dir * x * HL, z: z * HW };
  }

  placeAll(kickoff) {
    for (const p of this.all) {
      if (p.off) continue;
      const s = this.formationSpot(p, kickoff);
      p.x = s.x; p.z = s.z; p.vx = p.vz = 0; p.face = p.team.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      p.state = 'normal'; p.stun = 0; p.kickCd = 0; p.holding = false; p.dive = null; p.expect = 0;
    }
  }

  // ---------- restarts ----------
  setKickoff(teamIdx, first = false) {
    this.kickoffTeam = first ? teamIdx : this.kickoffTeam;
    const team = this.T[teamIdx];
    this.resetBall(0, 0);
    this.placeAll(true);
    const ps = team.players.filter(p => !p.isGK && !p.off).sort((a, b) => (Math.abs(a.x) + Math.abs(a.z)) - (Math.abs(b.x) + Math.abs(b.z)));
    const taker = ps[0], mate = ps[1];
    taker.x = -team.dir * 0.4; taker.z = 0.3; mate.x = -team.dir * 1.2; mate.z = -5;
    const opp = this.other(team);
    for (const p of opp.players) { const d = Math.hypot(p.x, p.z); if (d < 9.6) { const k = 9.6 / (d || 1); p.x *= k; p.z = p.z * k || 0.1; } }
    this.sp = { type: 'kickoff', team, taker, t: 0, x: 0, z: 0 };
    this.state = 'setpiece';
    taker.face = team.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    this.setControl(team, taker);
    if (this.other(team).user) this.setControl(this.other(team), this.nearestTo(this.other(team), this.ball.pos, true));
    this.emit('setpiece', { kind: 'Kick-off', team: team.i });
    if (first) this.emit('whistle', { n: 1 });
  }

  resetBall(x, z, y = R) {
    const b = this.ball; b.pos.set(x, y, z); b.vel.set(0, 0, 0); b.curve = 0; b.owner = null; b.live = true; b.goalDone = false; b.outDone = false;
    for (const p of this.all) p.holding = false;
  }

  setPiece(type, team, x, z) {
    this.resetBall(x, z);
    let taker;
    if (type === 'penalty') {
      taker = team.players.filter(p => !p.isGK && !p.off).sort((a, b) => b.s.sho - a.s.sho)[0];
    } else if (type === 'goalkick') {
      taker = team.gk;
      for (const p of this.all) if (!p.isGK && !p.off) { const s = this.formationSpot(p); p.x = s.x; p.z = s.z; p.vx = p.vz = 0; }
    } else {
      taker = this.nearestTo(team, { x, z }, true);
    }
    const dir = team.dir;
    // stand the taker behind the ball, facing the pitch
    const inward = type === 'throw' ? { x: 0, z: -Math.sign(z) } : type === 'corner' ? { x: -dir * 0.5, z: -Math.sign(z) }
      : type === 'freekick' ? { x: dir * HL - x, z: -z * 0.6 } : { x: dir, z: 0 };
    const l = Math.hypot(inward.x, inward.z); inward.x /= l; inward.z /= l;
    taker.x = x - inward.x * 0.7; taker.z = z - inward.z * 0.7; taker.vx = taker.vz = 0;
    taker.face = Math.atan2(inward.x, inward.z);
    taker.state = 'normal'; taker.holding = type === 'throw';
    for (const p of this.all) p.dive = null;
    if (type === 'corner') {
      // attackers and defenders crowd the box
      const gx = dir * HL;
      let a = 0, d = 0;
      for (const p of team.players) if (p !== taker && !p.isGK && !p.off && p.role !== 'DEF' && a < 5) { p.x = gx - dir * rand(6, 14); p.z = rand(-9, 9); a++; }
      for (const p of this.other(team).players) if (!p.isGK && !p.off && d < 7) { p.x = gx - dir * rand(4, 12); p.z = rand(-8, 8); d++; }
    }
    if (type === 'throw') for (const p of this.other(team).players) if (dist(p, taker) < 3) { p.z -= Math.sign(z) * 3; }
    const opp = this.other(team), gx = dir * HL;
    if (type === 'freekick') {
      taker.x = x - inward.x * 1.6; taker.z = z - inward.z * 1.6;
      // everyone from the other side back 9.15m
      for (const p of opp.players) {
        if (p.off || p.isGK) continue;
        const d = dist(p, { x, z });
        if (d < 9.3) { const k = 9.3 / (d || 1); p.x = x + (p.x - x) * k || x - dir * 9.3; p.z = z + (p.z - z) * k; }
      }
      // a wall if we're in shooting range
      const dg = Math.hypot(gx - x, z);
      if (dg < 34) {
        const ux = (gx - x) / dg, uz = -z / dg, n = dg < 24 ? 4 : 3;
        const wall = opp.players.filter(p => !p.isGK && !p.off).sort((a, b) => dist(a, { x, z }) - dist(b, { x, z })).slice(0, n);
        wall.forEach((p, i) => { const o = (i - (n - 1) / 2) * 0.75; p.x = x + ux * 9.15 - uz * o; p.z = z + uz * 9.15 + ux * o; p.vx = p.vz = 0; p.face = Math.atan2(-ux, -uz); p.wall = true; });
        // a couple of attackers drift into the box
        let a = 0;
        for (const p of team.players) if (p !== taker && !p.isGK && !p.off && p.role !== 'DEF' && a < 3) { p.x = gx - dir * rand(8, 14); p.z = rand(-10, 10); a++; }
      }
    }
    if (type === 'penalty') {
      // everyone except taker and keeper out of the box and the D
      for (const p of this.all) {
        if (p === taker || p.off || p === opp.gk) continue;
        if (p.isGK) continue;
        if (Math.abs(p.x - gx) < 21 && Math.abs(p.z) < 22) { p.x = gx - dir * rand(21.5, 25); p.z = clamp(p.z, -18, 18); p.vx = p.vz = 0; }
      }
      const k = opp.gk; k.x = gx - dir * 0.3; k.z = 0; k.face = Math.atan2(-dir, 0); k.vx = k.vz = 0; k.state = 'normal'; k.dive = null;
      taker.x = x - dir * 2.2; taker.z = 1.1 * dir; taker.face = Math.atan2(dir, 0);
    }
    this.sp = { type, team, taker, t: 0, x, z, aimZ: 0, aimY: 1.0, diveChoice: null, cpuAim: { z: rand(-3.1, 3.1), y: rand(0.3, 2.1) } };
    this.state = 'setpiece';
    this.setControl(team, taker);
    const o = this.other(team);
    if (o.user) this.setControl(o, this.nearestTo(o, this.ball.pos, true));
    this.emit('setpiece', { kind: { throw: 'Throw-in', corner: 'Corner', goalkick: 'Goal kick', freekick: 'Free kick', penalty: 'Penalty' }[type], team: team.i, spType: type });
  }

  nearestTo(team, pt, excludeGK) {
    let best = null, bd = 1e9;
    for (const p of team.players) { if ((excludeGK && p.isGK) || p.off) continue; const d = dist(p, pt); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  setControl(team, p) {
    if (!team.user || !p) return;
    if (team.ctrl !== p) { team.ctrl = p; this.emit('ctrl', { name: `${p.data.num}. ${p.data.first[0]}. ${p.data.last}` }); }
  }

  // ---------- kicking ----------
  kickBall(p, vx, vy, vz, curve = 0, power = 0.5) {
    const b = this.ball;
    if (b.owner) b.owner.holding = false;
    b.owner = null; b.vel.set(vx, vy, vz); b.curve = curve; b.last = p; this.lastPoss = p.team;
    if (b.pos.y < R) b.pos.y = R;
    p.kickCd = 0.32; p.setState('kick', 0.32); p.holding = false;
    this.sound && this.sound.kick(power);
  }

  passTo(p, target, lofted) {
    const b = this.ball;
    let tx = target.x, tz = target.z;
    let d = Math.hypot(tx - b.pos.x, tz - b.pos.z);
    // lead a moving receiver
    if (target.vx !== undefined) {
      const tt = lofted ? 0.9 + d / 22 : d / 16;
      tx += target.vx * tt * 0.8; tz += target.vz * tt * 0.8;
      d = Math.hypot(tx - b.pos.x, tz - b.pos.z);
      target.expect = 2.2;
    }
    const err = (1 - p.s.pas) * 0.1 * (p.team.user ? 1 : this.diff.aim);
    let ang = Math.atan2(tx - b.pos.x, tz - b.pos.z) + gauss() * err;
    if (lofted) {
      const vy = clamp(3.5 + d * 0.2, 5, 15), T = 2 * vy / G, h = clamp((d * 0.86) / T, 4, 28);
      this.kickBall(p, Math.sin(ang) * h, vy, Math.cos(ang) * h, 0, 0.6);
    } else {
      const v = clamp(speedFor(d) + 2.5, 7, 27);
      this.kickBall(p, Math.sin(ang) * v, 0.4, Math.cos(ang) * v, 0, 0.35);
    }
    if (target.team === p.team && target instanceof Player) this.setControl(p.team, target);
  }

  // aim: world direction or null; returns teammate in that direction
  pickReceiver(p, aim, maxAngle = 0.9) {
    let best = null, bs = -1e9;
    for (const t of p.team.players) {
      if (t === p || t.off) continue;
      const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      if (d < 3 || d > 48) continue;
      let s;
      if (aim) {
        const cos = (dx * aim.x + dz * aim.z) / d;
        if (cos < Math.cos(maxAngle)) continue;
        s = cos * 3 - d * 0.035;
      } else s = this.passScore(p, t);
      if (t.isGK) s -= 3;
      if (s > bs) { bs = s; best = t; }
    }
    return best;
  }

  passScore(c, t) {
    const opp = this.other(c.team).players;
    let lane = 99, space = 99;
    for (const o of opp) { lane = Math.min(lane, distToSegment(o, c, t)); space = Math.min(space, dist(o, t)); }
    const d = dist(c, t), fwd = (t.x - c.x) * c.team.dir;
    let s = fwd * 0.11 + Math.min(space, 8) * 0.35 + Math.min(lane, 6) * 0.32 - (d > 30 ? (d - 30) * 0.12 : 0) - (d < 6 ? 1 : 0);
    if (lane < 1.3) s -= 3.5;
    const inBox = Math.abs(t.x - c.team.dir * HL) < 16.5 && Math.abs(t.z) < 20;
    if (inBox) s += 0.8;
    return s;
  }

  shoot(p, aim, power, freeKick = false) {
    const team = p.team, gx = team.dir * HL, keeper = this.other(team).gk;
    let tz;
    if (aim && Math.abs(aim.z) > 0.25) tz = Math.sign(aim.z) * rand(2.2, 3.2);
    else tz = (keeper.z > 0 ? -1 : 1) * rand(1.6, 3.1);
    const d = Math.hypot(gx - p.x, tz - p.z);
    const spread = ((1 - p.s.sho) * 1.9 + power * power * 0.9 + d / 32) * (team.user ? 0.85 : this.diff.aim);
    tz += gauss() * spread * 0.55;
    let ty = 0.25 + power * 1.25 + Math.abs(gauss()) * spread * 0.35 + (d > 25 ? 0.4 : 0);
    if (freeKick) ty = clamp(1.3 + power * 0.9 + gauss() * spread * 0.25, 0.9, 2.9);
    if (power > 0.92) ty += rand(0, 1.2);
    const v = 15 + power * 15 * (0.72 + 0.28 * p.s.sho);
    const dx = gx + team.dir * 0.5 - this.ball.pos.x, dz = tz - this.ball.pos.z, dh = Math.hypot(dx, dz);
    const t = dh / v;
    const vy = (ty - R + 0.5 * G * t * t) / t;
    let curve = (Math.random() - 0.5) * 1.2 * p.s.sho;
    let vyy = clamp(vy, 0, 12);
    if (freeKick) {
      // dip it over the wall: a little slower and higher, with bend
      const fv = v * 0.82, ft = dh / fv;
      vyy = clamp((ty - R + 0.5 * G * ft * ft) / ft, 3, 12);
      curve = (Math.random() < 0.5 ? -1 : 1) * (0.6 + p.s.sho * 0.6);
      this.kickBall(p, dx / dh * fv, vyy, dz / dh * fv, curve * 0.2, 0.6 + power * 0.4);
      this.shotPending = { team, t: 2 }; this.excite = Math.max(this.excite, 0.7);
      return;
    }
    this.kickBall(p, dx / dh * v, vyy, dz / dh * v, curve, 0.6 + power * 0.4);
    this.shotPending = { team, t: 1.6 };
    this.excite = Math.max(this.excite, 0.6);
  }

  // ---------- main update ----------
  update(dt, input, camFwd) {
    this.time += dt;
    for (const p of this.all) { p.kickCd -= dt; p.tackleCd -= dt; p.stun -= dt; p.expect -= dt; if (p.stateT > 0) { p.stateT -= dt; if (p.stateT <= 0 && p.state !== 'normal') this.endState(p); } }
    this.excite = Math.max(0.15, this.excite - dt * 0.12);
    if (this.shotPending) { this.shotPending.t -= dt; if (this.shotPending.t < 0) this.shotPending = null; }
    if (this.penCam > 0) this.penCam -= dt;

    // control input -> world direction
    let mx = 0, mz = 0;
    if (input) {
      const f = camFwd, r = { x: -f.z, z: f.x };
      mx = r.x * input.move.x + f.x * input.move.y; mz = r.z * input.move.x + f.z * input.move.y;
    }
    this.inputDir = Math.hypot(mx, mz) > 0.15 ? { x: mx, z: mz } : null;
    this.input = input;

    switch (this.state) {
      case 'play': this.clock += dt; this.updatePlay(dt); break;
      case 'setpiece': this.updateSetPiece(dt); this.movePlayers(dt, true); break;
      case 'dead': this.stateTimer -= dt; this.movePlayers(dt, false); this.physicsBall(dt); if (this.stateTimer <= 0) this.afterDead(); break;
      case 'goal': this.stateTimer -= dt; this.celebrate(dt); this.physicsBall(dt); if (this.stateTimer <= 0) { this.emit('replay'); this.state = 'waitreplay'; } break;
      case 'waitreplay': break;
      case 'halftime': this.stateTimer -= dt; if (this.stateTimer <= 0) this.secondHalf(); break;
      case 'shootout': this.updateShootout(dt); break;
      case 'over': break;
    }
    this.record(dt);
    if (input) input.endFrame();
  }

  updatePlay(dt) {
    // time up?
    if (this.clock >= this.halfSeconds && !this.ball.owner?.holding && (!this.shotPending)) {
      if (this.half === 1) { this.state = 'halftime'; this.stateTimer = 3; this.emit('whistle', { n: 2 }); this.emit('halftime'); return; }
      this.endMatch(); return;
    }
    this.userControl(this.T[0]); this.userControl(this.T[1]);
    this.ai();
    this.movePlayers(dt, false);
    this.physicsBall(dt);
    this.possession();
    this.keepers(dt);
    this.rules();
  }

  endMatch() {
    this.emit('whistle', { n: 3 });
    const [a, b] = this.T;
    if (this.needWinner && a.score === b.score) { this.emit('banner', { text: 'PENALTIES', sub: 'Level after 90 minutes' }); this.startShootout(); return; }
    this.state = 'over';
    this.emit('fulltime', { result: this.result() });
  }

  result() {
    const [a, b] = this.T;
    const pens = this.so ? [this.so.goals[0], this.so.goals[1]] : null;
    let winner = a.score > b.score ? 0 : b.score > a.score ? 1 : -1;
    if (winner < 0 && pens) winner = pens[0] > pens[1] ? 0 : 1;
    return { goals: [a.score, b.score], pens, winner, scorers: this.scorers };
  }

  secondHalf() {
    this.half = 2; this.clock = 0;
    for (const t of this.T) t.dir *= -1;
    this.setKickoff(1 - this.kickoffTeam);
    this.emit('whistle', { n: 1 });
  }

  // ---------- user ----------
  userControl(team) {
    if (!team.user) return;
    const inp = this.input, b = this.ball;
    let c = team.ctrl;
    if (!c) { this.setControl(team, this.nearestTo(team, b.pos, true)); c = team.ctrl; }
    if (b.owner && b.owner.team === team && b.owner !== c) {
      // teammate on the ball: A = call for it
      if (inp.pressed.A && !b.owner.isGK) { const o = b.owner; this.passTo(o, c, dist(o, c) > 26); return; }
      if (b.owner.isGK && b.owner.holding) this.setControl(team, b.owner);
      c = team.ctrl;
    }
    if (b.owner === c) {
      c.user = true;
      if (c.holding) {
        // keeper with ball in hands
        if (inp.released.A) { const t = this.pickReceiver(c, this.inputDir, 1.2) || this.pickReceiver(c, null); if (t) { this.passTo(c, t, dist(c, t) > 22); } }
        else if (inp.released.B) { const t = this.pickReceiver(c, this.inputDir || { x: team.dir, z: 0 }, 1.0) || this.pickReceiver(c, null); if (t) this.passTo(c, t, true); }
        return;
      }
      if (inp.released.A) {
        const lofted = inp.heldFor.A > 0.3;
        const aim = this.inputDir || { x: c.fx(), z: c.fz() };
        const t = this.pickReceiver(c, aim);
        if (t) this.passTo(c, t, lofted);
        else { const d = lofted ? 28 : 16; this.passTo(c, { x: c.x + aim.x / Math.hypot(aim.x, aim.z) * d, z: c.z + aim.z / Math.hypot(aim.x, aim.z) * d }, lofted); }
      } else if (inp.released.B) {
        const power = clamp(inp.heldFor.B / 0.9, 0.15, 1);
        this.shoot(c, this.inputDir, power);
      }
    } else if (!(b.owner && b.owner.team === team)) {
      // defending or ball loose
      if (inp.pressed.A) {
        let best = null, bd = 1e9;
        for (const p of team.players) { if (p === c || p.isGK || p.off) continue; const d = dist(p, b.pos) + (p.x - b.pos.x) * team.dir * 0.3; if (d < bd) { bd = d; best = p; } }
        this.setControl(team, best);
      }
      if (inp.pressed.B && c.state === 'normal' && c.tackleCd <= 0) {
        const car = b.owner;
        if (car && car.team !== team && dist(c, car) < 1.9) this.standTackle(c, car);
        else this.slide(c, this.inputDir);
      }
    }
    // auto switch when the ball comes loose near another teammate
    if (!b.owner && b.last && b.last.team !== team && this.time - (this.lastAutoSwitch || 0) > 0.6) {
      const n = this.nearestTo(team, b.pos, true);
      if (n !== team.ctrl && dist(n, b.pos) + 3 < dist(team.ctrl, b.pos) && !this.inputDir) { this.setControl(team, n); this.lastAutoSwitch = this.time; }
    }
  }

  standTackle(t, car) {
    if (this.state !== 'play') return;
    t.tackleCd = 0.7; t.setState('kick', 0.25);
    const mul = t.team.user ? 1 : this.diff.tackle;
    const p = clamp((0.42 + (t.s.def - (car.s.pac * 0.5 + car.s.pas * 0.5)) * 0.55) * mul, 0.15, 0.85);
    if (Math.random() < p) {
      const b = this.ball; b.owner = null;
      car.stun = 0.6; car.kickCd = 0.5;
      if (Math.random() < 0.6) { b.owner = t; b.last = t; this.lastPoss = t.team; this.setControl(t.team, t); }
      else { b.vel.set((t.x - car.x) * 2 + rand(-2, 2), 0.5, (t.z - car.z) * 2 + rand(-2, 2)); b.last = t; }
      this.sound && this.sound.kick(0.3);
    } else {
      t.stun = 0.35;
      if (Math.random() < 0.16) this.foul(t, car, false);
    }
  }

  foul(fouler, victim, reckless) {
    if (this.state !== 'play') return;
    const b = this.ball, team = victim.team, opp = fouler.team;
    victim.setState('down', 1.3); victim.stun = 1.3;
    b.owner = null; b.vel.set(0, 0, 0); b.last = fouler;
    // cards
    let card = null;
    if (!fouler.isGK && (reckless ? Math.random() < 0.7 : Math.random() < 0.12)) {
      fouler.yellows = (fouler.yellows || 0) + 1;
      card = fouler.yellows >= 2 ? 'red' : 'yellow';
    }
    // in the box? then it's a penalty
    const gx = -opp.dir * HL;
    const spot = { x: clamp(victim.x, -HL + 1, HL - 1), z: clamp(victim.z, -HW + 1, HW - 1) };
    const inBox = Math.abs(spot.x - gx) < 16.5 && Math.abs(spot.z) < 20.16;
    this.cards = this.cards || [];
    if (card) this.cards.push({ team: opp.i, name: fouler.data.last, card, min: this.minute() + 1 });
    this.emit('foul', { team: team.i, name: fouler.data.last, card, pen: inBox });
    this.excite = Math.max(this.excite, inBox ? 0.9 : 0.5);
    if (card === 'red') this.sendOff(fouler);
    this.ball.live = false;
    this.next = inBox ? { type: 'penalty', team, x: gx + opp.dir * 11, z: 0 } : { type: 'freekick', team, x: spot.x, z: spot.z };
    this.state = 'dead'; this.stateTimer = card ? 2.2 : 1.4;
    this.sound && this.sound.whistle(card ? 2 : 1);
  }

  sendOff(p) {
    p.off = true; p.state = 'normal'; p.vx = p.vz = 0;
    p.x = (p.team.i ? 1 : -1) * 6; p.z = HW + 6;
    p.parts.root.visible = false; p.shadow.visible = false;
    if (p.team.ctrl === p) { p.team.ctrl = null; this.setControl(p.team, this.nearestTo(p.team, this.ball.pos, true)); }
  }

  slide(p, dir) {
    if (this.state !== 'play') return;
    if (!dir) dir = { x: p.fx(), z: p.fz() };
    const l = Math.hypot(dir.x, dir.z); p.face = Math.atan2(dir.x / l, dir.z / l);
    const sp = Math.max(p.speed, 6) + 3;
    p.vx = Math.sin(p.face) * sp; p.vz = Math.cos(p.face) * sp;
    p.setState('slide', 0.6); p.tackleCd = 1.3; p.slideDone = false;
  }

  endState(p) {
    if (p.state === 'slide') { p.setState('down', 0.35); return; }
    if (p.state === 'dive') { p.setState('down', 0.7); p.dive = null; return; }
    p.state = 'normal';
  }

  // ---------- AI ----------
  ai() {
    const b = this.ball;
    // who chases the ball on each team
    for (const team of this.T) {
      let best = null, bt = 1e9, second = null, st = 1e9;
      for (const p of team.players) {
        if (p.isGK || p.off) continue;
        const t = dist(p, b.pos) / p.maxSpeed;
        if (t < bt) { second = best; st = bt; best = p; bt = t; } else if (t < st) { second = p; st = t; }
      }
      team.chaser = best; team.second = second;
    }
    const ownerTeam = b.owner ? b.owner.team : null;
    for (const p of this.all) {
      p.tx = undefined; p.sprint = false;
      if (p.isGK || p.off || p.state !== 'normal' || p.stun > 0) continue;
      const team = p.team, user = team.user && team.ctrl === p;
      if (user && (this.inputDir || b.owner === p)) continue; // user steering
      if (b.owner === p) { this.carrierAI(p); continue; }
      if (ownerTeam === team) { this.supportAI(p); continue; }
      // defending or loose ball
      if (p === team.chaser || (p.expect > 0 && !b.owner)) {
        const lead = b.owner ? 0.25 : clamp(dist(p, b.pos) / 12, 0.1, 0.8);
        p.tx = b.pos.x + b.vel.x * lead; p.tz = b.pos.z + b.vel.z * lead; p.sprint = true;
        if (b.owner && b.owner.team !== team && !user) {
          const d = dist(p, b.owner);
          p.think -= 1 / 60;
          if (d < 1.6 && p.tackleCd <= 0 && p.think <= 0) { p.think = this.diff.think * 2; if (Math.random() < 0.55) this.standTackle(p, b.owner); else p.tackleCd = 0.4; }
          else if (d < 3.2 && d > 2 && p.tackleCd <= 0 && Math.random() < 0.006 * (this.difficulty + 1)) this.slide(p, { x: b.owner.x - p.x, z: b.owner.z - p.z });
        }
        continue;
      }
      if (p === team.second && ownerTeam && ownerTeam !== team) {
        // cover: sit between ball and own goal
        const gx = -team.dir * HL;
        p.tx = b.pos.x + (gx - b.pos.x) * 0.25; p.tz = b.pos.z * 0.8; continue;
      }
      const s = this.formationSpot(p);
      // mark the nearest attacker in our half
      if (ownerTeam && ownerTeam !== team && p.role === 'DEF') {
        let m = null, md = 9;
        for (const o of ownerTeam.players) { const d = Math.hypot(o.x - s.x, o.z - s.z); if (d < md && o !== b.owner) { md = d; m = o; } }
        if (m) { const gx = -team.dir * HL; s.x = m.x + (gx - m.x) * 0.08; s.z = m.z + (0 - m.z) * 0.08; }
      }
      p.tx = s.x; p.tz = s.z;
    }
  }

  supportAI(p) {
    const s = this.formationSpot(p);
    p.runT -= 1 / 60;
    if (p.runT <= 0) {
      p.runT = rand(2, 4);
      const attack = p.role === 'FWD' || (p.role === 'MID' && Math.random() < 0.4);
      p.runX = attack ? p.team.dir * rand(3, 11) : rand(-3, 3); p.runZ = rand(-6, 6);
    }
    let tx = s.x + p.runX, tz = s.z + p.runZ;
    // a simple offside line: don't stray past the second-last defender
    const opp = this.other(p.team), dir = p.team.dir;
    const line = opp.players.filter(o => !o.off).map(o => o.x * dir).sort((a, b) => b - a)[1];
    tx = dir * Math.min(tx * dir, Math.max(line, this.ball.pos.x * dir) + 0.5);
    p.tx = clamp(tx, -HL + 2, HL - 2); p.tz = clamp(tz, -HW + 1.5, HW - 1.5);
    p.sprint = p.role === 'FWD' && p.runX * dir > 4;
  }

  carrierAI(p) {
    const team = p.team, dir = team.dir, gx = dir * HL;
    const opp = this.other(team).players;
    let pressure = 99, presser = null;
    for (const o of opp) { const d = dist(o, p); if (d < pressure) { pressure = d; presser = o; } }
    p.think -= 1 / 60;
    // default: dribble towards goal, steering away from opponents
    let ax = gx - p.x, az = (Math.abs(p.z) > 12 ? -p.z * 0.3 : 0) - (p.z * 0.1);
    const l = Math.hypot(ax, az); ax /= l; az /= l;
    for (const o of opp) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
      if (d < 6 && (o.x - p.x) * dir > -1) { ax += dx / d * (6 - d) * 0.22; az += dz / d * (6 - d) * 0.35; }
    }
    if (Math.abs(p.z) > HW - 3) az -= Math.sign(p.z) * 0.8;
    p.tx = p.x + ax * 5; p.tz = p.z + az * 5; p.sprint = pressure > 4;
    if (p.think > 0) return;
    p.think = this.diff.think * rand(0.7, 1.3);
    if (p.holding) return;
    const dGoal = Math.hypot(gx - p.x, p.z);
    const angleOk = Math.abs(p.z) < 18 || dGoal < 14;
    if (team.user && team.ctrl === p) return;
    if ((dGoal < 11 && angleOk) || (dGoal < 24 && angleOk && Math.random() < (pressure < 3 ? 0.55 : 0.28)) || (dGoal < 30 && Math.random() < 0.03 && p.s.sho > 0.7)) {
      this.shoot(p, null, clamp(dGoal / 28, 0.45, 0.92)); return;
    }
    // crossing from wide areas
    if (Math.abs(gx - p.x) < 20 && Math.abs(p.z) > 18) {
      const targets = team.players.filter(t => t !== p && Math.abs(gx - t.x) < 16 && Math.abs(t.z) < 12);
      if (targets.length && Math.random() < 0.5) { const t = targets[Math.floor(Math.random() * targets.length)]; this.passTo(p, t, true); return; }
    }
    let best = null, bs = -1e9;
    for (const t of team.players) { if (t === p || t.off) continue; const d = dist(t, p); if (d < 4 || d > 42) continue; const s = this.passScore(p, t) - (t.isGK ? 2 : 0); if (s > bs) { bs = s; best = t; } }
    if (best && (pressure < 2.4 || (bs > 2.6 && Math.random() < 0.35) || (p.isGK))) {
      const d = dist(best, p), lofted = d > 26 || (d > 14 && this.laneBlocked(p, best));
      this.passTo(p, best, lofted); return;
    }
    void presser;
  }

  laneBlocked(a, b) { for (const o of this.other(a.team).players) if (distToSegment(o, a, b) < 1.4) return true; return false; }

  // ---------- movement ----------
  movePlayers(dt, setPiece) {
    const b = this.ball, inp = this.input;
    for (const p of this.all) {
      if (p.off) continue;
      if (p.isGK && !(p.team.user && p.team.ctrl === p && b.owner === p && !p.holding)) { if (this.state !== 'play') this.keeperIdle(p, dt); continue; }
      let dvx = 0, dvz = 0, sp = 0;
      if (p.state === 'slide') { p.vx *= 1 - dt * 1.6; p.vz *= 1 - dt * 1.6; this.integrate(p, dt); continue; }
      if (p.state === 'down' || p.state === 'kick' && p.speed < 0.5) { p.vx *= 0.85; p.vz *= 0.85; this.integrate(p, dt); continue; }
      const userCtrl = p.team.user && p.team.ctrl === p;
      if (setPiece) {
        if (p === this.sp.taker) { p.vx = p.vz = 0; if (userCtrl && this.inputDir) p.face = Math.atan2(this.inputDir.x, this.inputDir.z); continue; }
        const s = this.formationSpot(p, this.sp.type === 'kickoff');
        if (this.sp.type === 'corner' || this.sp.type === 'freekick' || this.sp.type === 'penalty') { p.tx = p.x; p.tz = p.z; } else { p.tx = s.x; p.tz = s.z; }
      }
      if (userCtrl && this.inputDir && !setPiece) {
        const m = Math.min(1, Math.hypot(this.inputDir.x, this.inputDir.z));
        sp = p.maxSpeed * (inp && inp.btn.S ? 1 : 0.74) * m * (b.owner === p ? 0.92 : 1);
        const l = Math.hypot(this.inputDir.x, this.inputDir.z);
        dvx = this.inputDir.x / l * sp; dvz = this.inputDir.z / l * sp;
      } else if (userCtrl && b.owner === p && !setPiece) {
        dvx = 0; dvz = 0;
      } else if (p.tx !== undefined) {
        const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
        if (d > 0.35) {
          sp = Math.min(p.maxSpeed * (p.sprint ? 1 : 0.68) * (b.owner === p ? 0.9 : 1), d * 2.2);
          dvx = dx / d * sp; dvz = dz / d * sp;
        }
      }
      if (p.stun > 0) { dvx *= 0.3; dvz *= 0.3; }
      const acc = Math.min(1, dt * (b.owner === p ? 5 : 7));
      p.vx += (dvx - p.vx) * acc; p.vz += (dvz - p.vz) * acc;
      this.integrate(p, dt);
      // facing
      if (p.speed > 0.6) p.face = turnTo(p.face, Math.atan2(p.vx, p.vz), dt * 10);
      else if (!(setPiece && p === this.sp?.taker)) p.face = turnTo(p.face, Math.atan2(b.pos.x - p.x, b.pos.z - p.z), dt * 5);
    }
    // keep players apart
    const A = this.all;
    for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const p = A[i], q = A[j], dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz;
      if (p.off || q.off) continue;
      if (d2 < 0.64 && d2 > 1e-6) { const d = Math.sqrt(d2), push = (0.8 - d) / 2; p.x -= dx / d * push; p.z -= dz / d * push; q.x += dx / d * push; q.z += dz / d * push; }
    }
  }

  integrate(p, dt) {
    p.x += p.vx * dt; p.z += p.vz * dt;
    p.x = clamp(p.x, -HL - 4, HL + 4); p.z = clamp(p.z, -HW - 3, HW + 3);
    p.phase += dt * (2 + p.speed * 1.45);
  }

  // ---------- keepers ----------
  keepers(dt) {
    for (const team of this.T) {
      const k = team.gk, b = this.ball, gx = -team.dir * HL, dir = team.dir;
      if (k.state === 'dive') { this.diveStep(k, dt); continue; }
      if (k.state === 'down') { k.vx *= 0.8; k.vz *= 0.8; continue; }
      if (b.owner === k) {
        // ball in hands or at feet: distribute
        k.holdT = (k.holdT || 0) + dt;
        if (team.user && team.ctrl === k && k.holdT < 5) { if (!k.holding) this.keeperMove(k, dt, k.x, k.z, 0); continue; }
        if (k.holdT > 1.4) { k.holdT = 0; const t = this.pickReceiver(k, null) || this.nearestTo(team, k, true); this.passTo(k, t, dist(k, t) > 20); }
        continue;
      }
      k.holdT = 0;
      const shot = b.owner === null && b.vel.x * -dir > 4;
      if (shot) {
        const t = (gx + dir * 0.6 - b.pos.x) / b.vel.x;
        if (t > 0 && t < 1.6) {
          const cz = b.pos.z + b.vel.z * t, cy = b.pos.y + b.vel.y * t - 0.5 * G * t * t;
          if (Math.abs(cz) < GW + 1.2 && cy < GH + 1) {
            k.react = (k.react ?? (this.diff.react * (team.user ? 0.8 : 1) * (1.3 - k.s.gk * 0.5))) - dt;
            if (k.react <= 0) {
              const lat = cz - k.z;
              if (Math.abs(lat) > 0.9 || cy > 1.9) { this.startDive(k, cz, cy, t); continue; }
              this.keeperMove(k, dt, gx + dir * 0.6, cz, 1);
              continue;
            }
          }
        }
      } else if (k.react !== 99 || !this.shotPending) k.react = undefined;
      // positioning: on the line between ball and goal centre
      const bd = Math.hypot(b.pos.x - gx, b.pos.z);
      const inBox = Math.abs(b.pos.x - gx) < 16.5 && Math.abs(b.pos.z) < 20.2;
      const nearestDef = this.nearestTo(team, b.pos, true);
      const free = !b.owner && b.pos.y < 2.4;
      if (inBox && free && dist(k, b.pos) < dist(nearestDef, b.pos) + 1 && b.vel.length() < 16) {
        this.keeperMove(k, dt, b.pos.x, b.pos.z, 1); continue;
      }
      if (inBox && b.owner && b.owner.team !== team && bd < 12 && dist(k, b.owner) < dist(nearestDef, b.owner)) {
        this.keeperMove(k, dt, b.owner.x - (b.owner.x - gx) * 0.25, b.owner.z * 0.85, 1); continue;
      }
      const out = clamp(bd * 0.07, 0.5, 3.5);
      const ux = (b.pos.x - gx) / (bd || 1), uz = b.pos.z / (bd || 1);
      this.keeperMove(k, dt, gx + ux * out, clamp(uz * out * 1.6, -GW + 0.4, GW - 0.4), 0);
    }
  }

  keeperMove(k, dt, tx, tz, urgent) {
    const dx = tx - k.x, dz = tz - k.z, d = Math.hypot(dx, dz);
    const sp = d > 0.1 ? Math.min((5 + k.s.gk * 2.5) * (urgent ? 1.1 : 0.7), d * 4) : 0;
    const dvx = d > 0.1 ? dx / d * sp : 0, dvz = d > 0.1 ? dz / d * sp : 0;
    k.vx += (dvx - k.vx) * Math.min(1, dt * 9); k.vz += (dvz - k.vz) * Math.min(1, dt * 9);
    this.integrate(k, dt);
    const b = this.ball;
    const look = Math.atan2(b.pos.x - k.x, b.pos.z - k.z);
    k.face = turnTo(k.face, look, dt * 8);
    // stay in the box
    const gx = -k.team.dir * HL;
    k.x = k.team.dir > 0 ? clamp(k.x, gx, gx + 16) : clamp(k.x, gx - 16, gx);
    k.z = clamp(k.z, -20, 20);
  }

  keeperIdle(k, dt) {
    if (k.state === 'dive') { this.diveStep(k, dt); return; }
    if (this.state === 'setpiece' && this.sp && this.sp.taker === k) { k.vx = k.vz = 0; return; }
    if (this.state === 'shootout') return;
    const gx = -k.team.dir * HL;
    this.keeperMove(k, dt, gx + k.team.dir * 1, clamp(this.ball.pos.z * 0.1, -2, 2), 0);
  }

  startDive(k, cz, cy, t) {
    const lat = cz - k.z;
    const reach = 1.3 + k.s.gk * 1.3;
    k.dive = { side: Math.sign(lat) || 1, vz: clamp(lat / Math.max(0.25, t), -reach * 3.2, reach * 3.2), high: cy > 1.6, t: 0 };
    k.vx = 0; k.vz = k.dive.vz;
    // local side for the animation: + means the keeper's right on screen
    const lx = Math.cos(k.face), lz = -Math.sin(k.face);
    k.dive.anim = Math.sign(0 * lx + lat * lz) || 1;
    k.setState('dive', 0.75);
  }

  diveStep(k, dt) {
    const d = k.dive; if (!d) return;
    d.t += dt;
    k.z += k.vz * dt * (d.t < 0.45 ? 1 : 0.2);
    k.z = clamp(k.z, -GW - 1.6, GW + 1.6);
    k.phase = d.t;
    const b = this.ball;
    if (this.state === 'play' && !b.owner && !d.done) {
      const hy = d.high ? 1.5 : 0.75;
      const dd = Math.hypot(b.pos.x - k.x, b.pos.z - k.z);
      if (dd < 0.95 + k.s.gk * 0.45 && Math.abs(b.pos.y - hy) < 1.05) {
        d.done = true;
        const sp = b.vel.length();
        b.last = k; this.lastPoss = k.team;
        if (sp < 17 + k.s.gk * 9 && Math.random() < 0.45 + k.s.gk * 0.35) {
          b.owner = k; k.holding = true; b.vel.set(0, 0, 0);
        } else {
          b.vel.set(k.team.dir * rand(3, 7), rand(1.5, 4.5), (Math.sign(b.pos.z - k.z) || 1) * rand(3, 7));
          k.kickCd = 0.6;
        }
        this.shotPending = null;
        this.sound && this.sound.kick(0.5);
        this.emit('save'); this.excite = 0.8;
      }
    }
  }

  // ---------- ball ----------
  physicsBall(dt) {
    const b = this.ball;
    if (b.owner) {
      const p = b.owner;
      if (p.holding) {
        b.pos.set(p.x + p.fx() * 0.35, p.state === 'normal' ? 1.15 : 1.3, p.z + p.fz() * 0.35);
        if (this.state === 'setpiece' && this.sp && this.sp.type === 'throw') b.pos.y = 2.1;
        b.vel.set(0, 0, 0); return;
      }
      const tx = p.x + p.fx() * 0.58 + p.vx * 0.06, tz = p.z + p.fz() * 0.58 + p.vz * 0.06;
      const k = Math.min(1, dt * 14);
      const nx = b.pos.x + (tx - b.pos.x) * k, nz = b.pos.z + (tz - b.pos.z) * k;
      b.vel.set((nx - b.pos.x) / dt, 0, (nz - b.pos.z) / dt);
      b.pos.set(nx, R, nz);
      return;
    }
    const steps = b.vel.lengthSq() > 200 ? 3 : 1, h = dt / steps;
    for (let s = 0; s < steps; s++) {
      const v = b.vel;
      if (b.pos.y > R + 0.02 || v.y > 0.1) {
        v.y -= G * h;
        // curve perpendicular to flight
        const sp = Math.hypot(v.x, v.z);
        if (sp > 1 && b.curve) { v.x += (-v.z / sp) * b.curve * sp * 0.12 * h; v.z += (v.x / sp) * b.curve * sp * 0.12 * h; }
        v.multiplyScalar(1 - 0.05 * h);
      } else {
        const sp = Math.hypot(v.x, v.z);
        if (sp > 0) { const ns = Math.max(0, sp - (1.1 + 0.22 * sp) * h); v.x *= ns / sp; v.z *= ns / sp; }
      }
      b.curve *= 1 - h * 0.9;
      b.pos.addScaledVector(v, h);
      if (b.pos.y < R) {
        b.pos.y = R;
        if (v.y < -1.6) { v.y = -v.y * 0.5; v.x *= 0.82; v.z *= 0.82; } else v.y = 0;
      }
      this.frame(b);
    }
  }

  frame(b) {
    // posts and crossbar
    for (const d of [-1, 1]) {
      const gx = d * HL;
      if (Math.abs(b.pos.x - gx) > 1.2) continue;
      for (const pz of [-GW, GW]) {
        const dx = b.pos.x - gx, dz = b.pos.z - pz, dd = Math.hypot(dx, dz);
        if (dd < R + 0.07 && b.pos.y < GH + 0.07) this.bounce(b, dx / dd, 0, dz / dd, R + 0.07 - dd);
      }
      if (Math.abs(b.pos.z) < GW) {
        const dx = b.pos.x - gx, dy = b.pos.y - GH, dd = Math.hypot(dx, dy);
        if (dd < R + 0.07) this.bounce(b, dx / dd, dy / dd, 0, R + 0.07 - dd);
      }
      // inside the net
      const inside = (b.pos.x - gx) * d > 0 && Math.abs(b.pos.z) < GW && b.pos.y < GH;
      if (inside || b.goalDone && (b.pos.x - gx) * d > 0) {
        const back = gx + d * 1.8;
        if ((b.pos.x - back) * d > 0) { b.pos.x = back; b.vel.x *= -0.15; b.vel.z *= 0.4; }
        if (Math.abs(b.pos.z) > GW - R) { b.pos.z = Math.sign(b.pos.z) * (GW - R); b.vel.z *= -0.2; }
        if (b.pos.y > GH - R) { b.pos.y = GH - R; b.vel.y = -Math.abs(b.vel.y) * 0.2; }
      }
    }
  }

  bounce(b, nx, ny, nz, pen) {
    const v = b.vel, vn = v.x * nx + v.y * ny + v.z * nz;
    if (vn < 0) { v.x -= 1.7 * vn * nx; v.y -= 1.7 * vn * ny; v.z -= 1.7 * vn * nz; if (vn < -6) { this.sound && this.sound.post(); this.emit('woodwork'); this.excite = 0.9; } }
    b.pos.x += nx * pen; b.pos.y += ny * pen; b.pos.z += nz * pen;
  }

  possession() {
    const b = this.ball;
    if (b.owner) {
      // slide tackles knocking the ball away
      for (const p of this.all) {
        if (p.state !== 'slide' || p.off || p.slideDone || p.team === b.owner.team || b.owner.holding) continue;
        const car = b.owner;
        const fx = p.x + p.fx() * 0.8, fz = p.z + p.fz() * 0.8;
        // from behind: the slider is heading the same way the carrier faces
        const behind = Math.cos(p.face - car.face) > 0.55;
        if (Math.hypot(fx - b.pos.x, fz - b.pos.z) < 1.0) {
          p.slideDone = true;
          if (behind && Math.random() < 0.45) { this.foul(p, car, true); return; }
          b.owner = null; car.stun = 0.8; car.kickCd = 0.6;
          if (Math.random() < 0.35) car.setState('down', 0.8);
          b.vel.set(p.fx() * rand(4, 8) + rand(-2, 2), 0.6, p.fz() * rand(4, 8) + rand(-2, 2)); b.last = p; this.lastPoss = p.team;
          this.sound && this.sound.kick(0.4);
        } else if (dist(p, car) < 1.0) {
          // caught the player, not the ball
          p.slideDone = true;
          this.foul(p, car, behind);
          return;
        }
      }
      return;
    }
    let best = null, bd = 9;
    const sp = b.vel.length();
    for (const p of this.all) {
      if (p.off || p.kickCd > 0 || p.stun > 0 || p.state === 'down') continue;
      if (p.isGK && p.state === 'dive') continue;
      const fx = p.x + p.fx() * 0.25, fz = p.z + p.fz() * 0.25;
      const d = Math.hypot(fx - b.pos.x, fz - b.pos.z);
      const gkBox = p.isGK && Math.abs(b.pos.x - (-p.team.dir * HL)) < 16.5 && Math.abs(b.pos.z) < 20.2;
      const reachY = gkBox ? 2.5 : 0.95;
      const reachD = (gkBox ? 1.15 : 0.85) + (p.state === 'slide' ? 0.4 : 0);
      if (b.pos.y < reachY && d < reachD && d < bd) { best = p; bd = d; }
      // headers
      else if (!p.isGK && b.pos.y > 1.2 && b.pos.y < 2.5 && d < 0.75 && sp > 4) { this.header(p); return; }
    }
    if (!best) return;
    const p = best;
    const gkBox = p.isGK && Math.abs(b.pos.x - (-p.team.dir * HL)) < 16.5 && Math.abs(b.pos.z) < 20.2;
    if (sp > 15 && !gkBox) {
      // fast ball: control it or deflect
      const ok = Math.random() < 0.35 + p.s.pas * 0.35 + (p.state === 'slide' ? 0.2 : 0);
      if (!ok) { b.vel.multiplyScalar(-0.35); b.vel.x += rand(-3, 3); b.vel.z += rand(-3, 3); b.vel.y = Math.abs(b.vel.y) * 0.3 + 1; b.last = p; p.kickCd = 0.3; return; }
    }
    if (p.state === 'slide') { b.vel.set(p.fx() * 7, 0.4, p.fz() * 7); b.last = p; p.kickCd = 0.3; this.lastPoss = p.team; return; }
    b.owner = p; b.last = p; this.lastPoss = p.team; b.curve = 0;
    p.holding = gkBox;
    if (gkBox && sp > 6) { this.emit('save'); this.excite = 0.6; }
    if (p.team.user) { if (!p.isGK || p.holding) this.setControl(p.team, p); }
  }

  header(p) {
    const b = this.ball, team = p.team, gx = team.dir * HL;
    p.kickCd = 0.4; p.setState('kick', 0.25); b.last = p; this.lastPoss = team;
    const nearGoal = Math.abs(gx - p.x) < 18 && Math.abs(p.z) < 14;
    if (nearGoal) {
      const tz = rand(-GW + 0.4, GW - 0.4) + gauss() * (1 - p.s.sho) * 2, ty = rand(0.3, 2.2);
      const dx = gx - b.pos.x, dz = tz - b.pos.z, d = Math.hypot(dx, dz), v = 11 + p.s.sho * 6, t = d / v;
      b.vel.set(dx / d * v, (ty - b.pos.y + 0.5 * G * t * t) / t, dz / d * v);
      this.shotPending = { team, t: 1.6 }; this.excite = 0.7;
    } else {
      const t = this.pickReceiver(p, { x: team.dir, z: 0 }, 1.2);
      const ang = t ? Math.atan2(t.x - p.x, t.z - p.z) : Math.atan2(team.dir, 0) + rand(-0.6, 0.6);
      b.vel.set(Math.sin(ang) * 10, 4, Math.cos(ang) * 10);
    }
    this.sound && this.sound.kick(0.3);
  }

  // ---------- rules ----------
  rules() {
    const b = this.ball;
    if (!b.live) return;
    const ax = Math.abs(b.pos.x), az = Math.abs(b.pos.z);
    if (ax > HL + R && az < GW && b.pos.y < GH) {
      // GOAL
      const scoringTeam = this.T.find(t => Math.sign(t.dir) === Math.sign(b.pos.x));
      const scorer = b.last && b.last.team === scoringTeam ? b.last : null;
      scoringTeam.score++;
      const own = b.last && b.last.team !== scoringTeam;
      const name = scorer ? scorer.data.last : (own && b.last ? b.last.data.last + ' (og)' : 'Unknown');
      this.scorers.push({ team: scoringTeam.i, name, min: this.minute() + 1 });
      this.goalRec = this.recCount;
      b.live = false; b.goalDone = true;
      this.state = 'goal'; this.stateTimer = 3.4; this.goalScorer = scorer || this.nearestTo(scoringTeam, b.pos, true);
      this.concede = this.other(scoringTeam).i;
      this.excite = 1;
      this.emit('goal', { team: scoringTeam.i, name, min: this.minute() + 1, user: scoringTeam.user });
      return;
    }
    if (az > HW + R) {
      const team = this.other(b.last ? b.last.team : this.T[0]);
      this.deadBall({ type: 'throw', team, x: clamp(b.pos.x, -HL + 1, HL - 1), z: Math.sign(b.pos.z) * (HW - 0.15) });
      return;
    }
    if (ax > HL + R) {
      const attacking = this.T.find(t => Math.sign(t.dir) === Math.sign(b.pos.x));
      const defending = this.other(attacking);
      if (b.last && b.last.team === defending) this.deadBall({ type: 'corner', team: attacking, x: Math.sign(b.pos.x) * (HL - 0.4), z: Math.sign(b.pos.z || 1) * (HW - 0.4) });
      else this.deadBall({ type: 'goalkick', team: defending, x: Math.sign(b.pos.x) * (HL - 5.5), z: Math.sign(b.pos.z || 1) * 4 });
      if (this.shotPending) { this.sound && this.sound.groan(); this.emit('miss'); }
    }
  }

  deadBall(next) {
    this.ball.live = false; this.next = next; this.state = 'dead'; this.stateTimer = 1.1;
    this.sound && this.sound.whistle(1);
  }
  afterDead() { const n = this.next; this.setPiece(n.type, n.team, n.x, n.z); }

  updateSetPiece(dt) {
    const sp = this.sp; sp.t += dt;
    const team = sp.team, taker = sp.taker, inp = this.input, user = team.user;
    this.physicsBall(dt);
    if (sp.type === 'throw') { taker.holding = true; this.ball.owner = taker; }
    if (sp.type === 'penalty') return this.updatePenaltySP(dt);
    const ready = sp.t > (sp.type === 'corner' || sp.type === 'freekick' ? 1.6 : 0.9);
    if (!ready) return;
    let act = null;
    if (user) {
      if (inp.released.A) act = 'A'; else if (inp.released.B) act = 'B'; else if (sp.t > 8) act = 'auto';
    } else if (sp.t > ({ kickoff: 1.2, throw: 1.4, corner: 2.2, goalkick: 1.8, freekick: 2.2 }[sp.type])) act = 'auto';
    if (!act) return;
    for (const p of this.all) p.wall = false;
    this.state = 'play';
    if (sp.type !== 'kickoff') this.emit('restart');
    else this.emit('whistle', { n: 0 });
    const aim = user ? this.inputDir : null;
    const b = this.ball; b.owner = null; taker.holding = false;
    if (sp.type === 'kickoff') {
      const t = this.pickReceiver(taker, aim || { x: -team.dir * 0.3, z: -1 }, 1.5) || this.nearestTo(team, taker, true);
      this.passTo(taker, t, false);
    } else if (sp.type === 'throw') {
      taker.setState('throw', 0.4);
      const t = (aim && this.pickReceiver(taker, aim, 1.0)) || this.pickReceiver(taker, null) || this.nearestTo(team, taker, true);
      const d = Math.min(dist(taker, t), 20), ang = Math.atan2(t.x - b.pos.x, t.z - b.pos.z);
      b.pos.y = 2.0; const v = clamp(d * 0.75, 6, 13);
      this.kickBall(taker, Math.sin(ang) * v, 3, Math.cos(ang) * v, 0, 0.1);
      taker.setState('throw', 0.4); t.expect = 2;
      this.setControl(team, t);
    } else if (sp.type === 'corner') {
      const gx = team.dir * HL;
      if (act === 'A') { const t = this.pickReceiver(taker, aim, 1.2) || this.nearestTo(team, b.pos, true); this.passTo(taker, t, false); }
      else {
        const inBox = team.players.filter(p => Math.abs(gx - p.x) < 15 && Math.abs(p.z) < 12 && p !== taker);
        const t = inBox.length ? inBox[Math.floor(Math.random() * inBox.length)] : { x: gx - team.dir * 9, z: rand(-4, 4) };
        const target = { x: gx - team.dir * rand(5, 11), z: clamp(t.z, -6, 6) };
        if (aim && user) { target.z = clamp(-Math.sign(sp.z) * 2 + aim.z * 6, -8, 8); }
        this.passTo(taker, target, true);
        for (const p of inBox) p.expect = 2.5;
      }
    } else if (sp.type === 'freekick') {
      const gx = team.dir * HL, dg = Math.hypot(gx - b.pos.x, b.pos.z);
      const shootIt = act === 'B' || (act === 'auto' && !user && dg < 30 && Math.abs(b.pos.z) < 20 && Math.random() < 0.6);
      if (shootIt && dg < 40) {
        const power = user && act === 'B' ? clamp(inp.heldFor.B / 0.9, 0.2, 1) : clamp(dg / 30, 0.55, 0.9);
        this.shoot(taker, aim, power, true);
      } else {
        const t = (aim && this.pickReceiver(taker, aim, 1.0)) || this.pickReceiver(taker, null) || this.nearestTo(team, taker, true);
        this.passTo(taker, t, act === 'B' || dist(taker, t) > 24);
      }
    } else if (sp.type === 'goalkick') {
      if (act === 'A') { const t = this.pickReceiver(taker, aim, 1.2) || this.pickReceiver(taker, null); this.passTo(taker, t, dist(taker, t) > 22); }
      else {
        const t = this.pickReceiver(taker, aim || { x: team.dir, z: 0 }, 0.8) || team.players.find(p => p.role === 'FWD') || this.pickReceiver(taker, null);
        this.passTo(taker, t, true);
      }
    }
  }

  updatePenaltySP(dt) {
    const sp = this.sp, team = sp.team, inp = this.input, dir = team.dir, opp = this.other(team);
    const k = opp.gk, taker = sp.taker, b = this.ball;
    const gx = dir * HL;
    k.vx = k.vz = 0;
    this.aimMark.visible = team.user && sp.t > 1;
    if (team.user) {
      sp.aimZ = clamp(sp.aimZ + inp.move.x * dir * dt * 6, -3.4, 3.4);
      sp.aimY = clamp(sp.aimY + inp.move.y * dt * 3, 0.25, 2.3);
      this.aimMark.position.set(gx + dir * 0.05, sp.aimY, sp.aimZ);
    }
    if (opp.user && (inp.pressed.A || inp.pressed.B)) sp.diveChoice = inp.move.x < -0.3 ? -dir : inp.move.x > 0.3 ? dir : 0;
    if (sp.t < 1.2) return;
    let go = null;
    if (team.user) { if (inp.released.B || inp.released.A) go = { z: sp.aimZ, y: sp.aimY, p: clamp(inp.heldFor.B || inp.heldFor.A || 0.4, 0.2, 1.2) }; else if (sp.t > 12) go = { z: sp.aimZ, y: sp.aimY, p: 0.6 }; }
    else if (sp.t > 2.4) go = { z: sp.cpuAim.z, y: sp.cpuAim.y, p: rand(0.45, 0.85) };
    if (sp.t > 1.4 && !go) taker.x = dir > 0 ? Math.min(taker.x + dt * 1.0, b.pos.x - 0.75) : Math.max(taker.x - dt * 1.0, b.pos.x + 0.75);
    if (!go) return;
    this.aimMark.visible = false;
    this.state = 'play';
    this.penaltyKick(taker, k, go.z, go.y, go.p, dir, opp.user, sp.diveChoice);
    this.penCam = 1.6;
  }

  penaltyKick(taker, k, z, y, power, dir, userKeeper, diveChoice) {
    const b = this.ball;
    const err = (1 - taker.s.sho) * 0.9 + Math.max(0, power - 0.85) * 3;
    z += gauss() * err * 0.5; y += gauss() * err * 0.35 + Math.max(0, power - 0.95) * 1.5;
    const v = 18 + power * 9;
    const dx = dir * (HL + 0.4) - b.pos.x, dz = z - b.pos.z, d = Math.hypot(dx, dz), t = d / v;
    this.kickBall(taker, dx / d * v, (y - R + 0.5 * G * t * t) / t, dz / d * v, 0, 0.8);
    this.shotPending = { team: taker.team, t: 2 };
    let side;
    if (userKeeper) side = diveChoice;
    else {
      const right = Math.random() < 0.3 + k.s.gk * 0.25 * this.diff.stat;
      side = right ? (Math.abs(z) < 0.8 ? 0 : Math.sign(z)) : [-1, 0, 1][Math.floor(Math.random() * 3)];
    }
    k.react = 99; // the keeper commits now; no second reaction
    if (side) this.startDive(k, k.z + side * (2.2 + k.s.gk * 0.8), y, 0.45);
    else if (side === 0) k.z = clamp(z * 0.3, -0.6, 0.6);
    return side;
  }

  // ---------- goal celebration ----------
  celebrate(dt) {
    const s = this.goalScorer;
    for (const p of this.all) {
      if (p.off) continue;
      p.state = p.state === 'dive' || p.state === 'down' ? p.state : 'normal';
      let tx = p.x, tz = p.z;
      if (s && p.team === s.team && !p.isGK) {
        if (p === s) { tx = s.team.dir * (HL - 6); tz = (s.z > 0 ? 1 : -1) * (HW - 4); }
        else { tx = s.x - s.team.dir * 2 + (p.slotIdx % 3); tz = s.z + (p.slotIdx % 4) - 1.5; }
      }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      const sp = d > 0.5 ? Math.min(7, d * 2) : 0;
      p.vx += ((d > 0.5 ? dx / d * sp : 0) - p.vx) * Math.min(1, dt * 5); p.vz += ((d > 0.5 ? dz / d * sp : 0) - p.vz) * Math.min(1, dt * 5);
      this.integrate(p, dt);
      if (p.speed > 0.5) p.face = turnTo(p.face, Math.atan2(p.vx, p.vz), dt * 8);
      p.celebrating = s && p.team === s.team && !p.isGK;
    }
  }

  afterReplay() {
    for (const p of this.all) p.celebrating = false;
    this.setKickoff(this.concede);
    this.kickoffTeam = this.half === 1 ? this.kickoffTeam : this.kickoffTeam;
  }

  // ---------- penalty shootout ----------
  startShootout() {
    this.state = 'shootout';
    const order = t => t.players.filter(p => !p.isGK && !p.off).sort((a, b) => b.s.sho - a.s.sho);
    this.so = { goals: [0, 0], taken: [0, 0], marks: [[], []], order: [order(this.T[0]), order(this.T[1])], turn: 0, phase: 'setup', t: 0 };
    this.soSetup();
  }

  soSetup() {
    const so = this.so, shooter = this.T[so.turn], keeperTeam = this.T[1 - so.turn];
    const taker = so.order[so.turn][so.taken[so.turn] % so.order[so.turn].length];
    const k = keeperTeam.gk, spot = HL - 11;
    this.resetBall(spot, 0);
    for (const p of this.all) {
      if (p.off) continue;
      p.state = 'normal'; p.dive = null; p.vx = p.vz = 0; p.holding = false;
      const i = p.slotIdx, side = p.team.i ? 1 : -1;
      p.x = -2 + (i % 5) * 1.2; p.z = side * (3 + Math.floor(i / 5) * 1.3) ; p.face = Math.PI / 2;
    }
    taker.x = spot - 2.2; taker.z = 1.1; taker.face = Math.PI / 2 - 0.35;
    k.x = HL - 0.3; k.z = 0; k.face = -Math.PI / 2;
    so.taker = taker; so.keeper = k; so.phase = 'aim'; so.t = 0; so.aimZ = 0; so.aimY = 1.0; so.result = null; so.diveChoice = null;
    so.cpuAim = { z: rand(-3.1, 3.1), y: rand(0.3, 2.1) };
    this.setControl(shooter, taker); this.setControl(keeperTeam, k);
    this.emit('shootout', { turn: so.turn });
  }

  updateShootout(dt) {
    const so = this.so, inp = this.input, b = this.ball;
    so.t += dt;
    const shooterTeam = this.T[so.turn], keeperTeam = this.T[1 - so.turn];
    const taker = so.taker, k = so.keeper;
    for (const p of this.all) if (p !== taker && p !== k) { p.vx = p.vz = 0; }
    if (so.phase === 'aim') {
      this.aimMark.visible = shooterTeam.user;
      if (shooterTeam.user) {
        so.aimZ = clamp(so.aimZ + inp.move.x * dt * 6, -3.4, 3.4);
        so.aimY = clamp(so.aimY + inp.move.y * dt * 3, 0.25, 2.3);
        this.aimMark.position.set(HL + 0.05, so.aimY, so.aimZ);
        if (inp.released.B || inp.released.A) { this.soKick(so.aimZ, so.aimY, clamp(inp.heldFor.B || inp.heldFor.A || 0.4, 0.2, 1.2) / 1.0); }
        else if (so.t > 12) this.soKick(so.aimZ, so.aimY, 0.6);
      } else {
        // CPU run-up; the user may pick a dive direction
        if (keeperTeam.user && (inp.pressed.A || inp.pressed.B)) so.diveChoice = inp.move.x < -0.3 ? -1 : inp.move.x > 0.3 ? 1 : 0;
        if (so.t > 1.8) this.soKick(so.cpuAim.z, so.cpuAim.y, rand(0.45, 0.85));
      }
      // run-up animation
      if (so.t > 0.5 && so.phase === 'aim') { taker.x = Math.min(taker.x + dt * 1.2, b.pos.x - 0.75); taker.z = Math.max(0.35, taker.z - dt * 0.4); }
      return;
    }
    if (so.phase === 'kick') {
      this.aimMark.visible = false;
      this.physicsBall(dt);
      if (k.state === 'dive') this.diveStep(k, dt);
      this.stepStates(dt, [taker, k]);
      // keeper save check
      if (!so.result && k.dive) {
        const hx = k.x - 0.2, hz = k.z + k.dive.side * Math.min(1, k.dive.t * 2.4) * 0.6, hy = k.dive.high ? 1.6 : 0.8;
        const d = Math.hypot(b.pos.x - hx, b.pos.z - hz) + Math.abs(b.pos.y - hy) * 0.5;
        if (d < 0.85 + k.s.gk * 0.35 && b.pos.x < HL) { so.result = 'save'; b.vel.set(-rand(3, 7), rand(1, 4), rand(-5, 5)); this.sound && this.sound.kick(0.5); }
      } else if (!so.result && !k.dive && Math.hypot(b.pos.x - k.x, b.pos.z - k.z) < 0.7 && b.pos.y < 2) { so.result = 'save'; b.vel.set(-4, 2, rand(-3, 3)); }
      if (!so.result && b.pos.x > HL + R) {
        so.result = Math.abs(b.pos.z) < GW && b.pos.y < GH ? 'goal' : 'miss';
        if (so.result === 'goal') b.goalDone = true;
      }
      if (!so.result && so.t > 2.2) so.result = 'miss';
      if (so.result && !so.reported) {
        so.reported = true;
        const scored = so.result === 'goal';
        if (scored) so.goals[so.turn]++;
        so.marks[so.turn].push(scored);
        so.taken[so.turn]++;
        this.sound && (scored ? this.sound.roar(shooterTeam.user ? 1 : 0.6) : this.sound.groan());
        this.excite = 1;
        this.emit('penalty', { team: so.turn, scored, result: so.result, goals: so.goals.slice(), marks: so.marks.map(m => m.slice()) });
        so.after = 2.2;
      }
      if (so.reported) {
        so.after -= dt;
        if (so.after <= 0) {
          so.reported = false;
          if (this.soDecided()) { this.state = 'over'; this.emit('fulltime', { result: this.result() }); return; }
          so.turn = 1 - so.turn; so.phase = 'setup'; this.soSetup();
        }
      }
    }
  }

  stepStates(dt, ps) { for (const p of ps) if (p.state === 'kick' && p.stateT <= 0) p.state = 'normal'; }

  soKick(z, y, power) {
    const so = this.so, taker = so.taker, k = so.keeper, b = this.ball;
    so.phase = 'kick'; so.t = 0; so.result = null;
    this.shotPending = null;
    this.penaltyKick(taker, k, z, y, power, 1, this.T[1 - so.turn].user, so.diveChoice);
    this.shotPending = null;
    void b;
  }

  soDecided() {
    const so = this.so, [a, b] = so.goals, [ta, tb] = so.taken;
    if (ta <= 5 && tb <= 5) {
      const remA = 5 - ta, remB = 5 - tb;
      if (a + remA < b || b + remB < a) return true;
      if (ta === 5 && tb === 5) return a !== b;
      return false;
    }
    return ta === tb && a !== b;
  }

  // ---------- replay recording ----------
  record(dt) {
    if (this.state === 'waitreplay' || this.state === 'shootout') return;
    this.recT += dt;
    if (this.recT < 1 / 30) return;
    this.recT = 0;
    const f = new Float32Array(3 + this.all.length * 6);
    f[0] = this.ball.pos.x; f[1] = this.ball.pos.y; f[2] = this.ball.pos.z;
    this.all.forEach((p, i) => {
      const o = 3 + i * 6, a = this.animOf(p);
      f[o] = p.x; f[o + 1] = p.z; f[o + 2] = p.face; f[o + 3] = ANIMS.indexOf(a.state); f[o + 4] = a.phase; f[o + 5] = a.extra;
    });
    this.replay.push(f); this.recCount = (this.recCount || 0) + 1;
    if (this.replay.length > 30 * 10) this.replay.shift();
  }

  replayFrames() {
    const after = 36, before = 150;
    const goalIdx = this.replay.length - ((this.recCount || 0) - (this.goalRec || 0));
    const end = clamp(goalIdx + after, 0, this.replay.length), start = clamp(goalIdx - before, 0, end);
    return this.replay.slice(start, end);
  }

  animOf(p) {
    if (p.celebrating && this.state === 'goal') return { state: 'celebrate', phase: this.time * 9 + p.slotIdx, extra: 0 };
    if (p.state === 'slide') return { state: 'slide', phase: 0, extra: 0 };
    if (p.state === 'down') return { state: 'down', phase: 0, extra: 0 };
    if (p.state === 'dive' && p.dive) return { state: 'dive', phase: p.dive.t, extra: p.dive.anim };
    if (p.state === 'throw' || (p.holding && !p.isGK)) return { state: 'throw', phase: 0, extra: p.state === 'throw' ? 1 - p.stateT / 0.4 : 0 };
    if (p.state === 'kick') return { state: 'kick', phase: 0, extra: 1 - p.stateT / 0.32 };
    const sp = p.speed;
    return sp > 0.4 ? { state: 'run', phase: p.phase, extra: clamp(sp / 8, 0.3, 1) } : { state: 'idle', phase: this.time * 2 + p.slotIdx, extra: 0 };
  }

  // ---------- rendering ----------
  render(dt) {
    for (const p of this.all) {
      if (p.off) continue;
      const r = p.parts.root;
      r.position.set(p.x, 0, p.z); r.rotation.y = p.face;
      const a = this.animOf(p);
      if (a.state === 'run') pose(p.parts, 'run', a.phase, a.extra);
      else if (a.state === 'dive') pose(p.parts, 'dive', 0, a.phase * 2, a.extra);
      else pose(p.parts, a.state, a.phase, 1, a.extra);
      if (a.state === 'dive') { r.position.y = Math.sin(Math.min(1, a.phase * 2) * Math.PI) * 0.5 * (p.dive && p.dive.high ? 1.6 : 0.8); }
      p.shadow.position.set(p.x, 0.02, p.z);
    }
    this.renderBall(dt);
    // controlled player marker
    const u = this.T.find(t => t.user);
    const c = u && u.ctrl;
    this.indicator.visible = this.ring.visible = !!c && this.state !== 'goal' && this.state !== 'over' && this.state !== 'shootout' && !(this.state === 'setpiece' && this.sp.type === 'penalty') && !(this.penCam > 0);
    if (c) {
      this.indicator.position.set(c.x, 2.35 + Math.sin(this.time * 6) * 0.08, c.z);
      this.ring.position.set(c.x, 0.03, c.z);
      const charging = this.input && (this.input.btn.B || this.input.btn.A) && this.ball.owner === c;
      this.ring.material.color.setHex(charging ? 0xff6b3d : 0xffe14d);
    }
  }

  renderBall(dt) {
    const b = this.ball, m = b.mesh;
    m.position.copy(b.pos);
    const sp = Math.hypot(b.vel.x, b.vel.z);
    if (sp > 0.05) {
      const axis = new THREE.Vector3(b.vel.z, 0, -b.vel.x).normalize();
      this.ballSpinQ.setFromAxisAngle(axis, sp * dt / R);
      m.quaternion.premultiply(this.ballSpinQ);
    }
    this.ballShadow.position.set(b.pos.x, 0.025, b.pos.z);
    this.ballShadow.scale.setScalar(clamp(0.42 - b.pos.y * 0.04, 0.15, 0.42));
  }

  applyReplayFrame(f) {
    const b = this.ball;
    const prev = b.pos.clone();
    b.pos.set(f[0], f[1], f[2]);
    b.vel.set((b.pos.x - prev.x) * 30, 0, (b.pos.z - prev.z) * 30);
    this.all.forEach((p, i) => {
      const o = 3 + i * 6, r = p.parts.root;
      r.position.set(f[o], 0, f[o + 1]); r.rotation.y = f[o + 2];
      const st = ANIMS[f[o + 3]] || 'idle';
      if (st === 'run') pose(p.parts, 'run', f[o + 4], f[o + 5]);
      else if (st === 'dive') { pose(p.parts, 'dive', 0, f[o + 4] * 2, f[o + 5]); r.position.y = Math.sin(Math.min(1, f[o + 4] * 2) * Math.PI) * 0.6; }
      else pose(p.parts, st, f[o + 4], 1, f[o + 5]);
      p.shadow.position.set(f[o], 0.02, f[o + 1]);
    });
    this.indicator.visible = this.ring.visible = false;
    this.renderBall(1 / 30);
  }

  dispose() {
    for (const p of this.all) { this.scene.remove(p.parts.root); this.scene.remove(p.shadow); }
    for (const o of [this.ball.mesh, this.ballShadow, this.indicator, this.ring, this.aimMark]) this.scene.remove(o);
  }
}

const ANIMS = ['idle', 'run', 'kick', 'slide', 'dive', 'celebrate', 'throw', 'down'];

function turnTo(a, b, k) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, k);
}
