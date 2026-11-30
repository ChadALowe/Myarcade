// All sound is made in code with WebAudio: crowd, chants, whistle, kicks.
export class Sound {
  constructor() { this.ctx = null; this.on = true; this.excite = 0; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.8 : 0; this.master.connect(c.destination);
    // brown-ish noise buffer for crowd
    const len = c.sampleRate * 3, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = last * 3.2; }
    this.noise = buf;
    const white = c.createBuffer(1, c.sampleRate, c.sampleRate), wd = white.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = white;
    // crowd bed
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.5;
    this.crowdGain = c.createGain(); this.crowdGain.gain.value = 0;
    src.connect(bp).connect(this.crowdGain).connect(this.master); src.start();
    this.crowdFilter = bp;
    this.chantT = 4 + Math.random() * 6;
  }

  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? 0.8 : 0; }

  // call each frame during a match
  update(dt, excitement, inMatch) {
    if (!this.ctx) return;
    const target = inMatch ? 0.18 + excitement * 0.55 : 0.0;
    const g = this.crowdGain.gain;
    g.value += (target - g.value) * Math.min(1, dt * 2);
    this.crowdFilter.frequency.value = 600 + excitement * 500;
    if (inMatch) {
      this.chantT -= dt;
      if (this.chantT < 0) { this.chant(); this.chantT = 14 + Math.random() * 16; }
    }
  }

  env(node, t0, a, peak, dcy) {
    const g = node.gain; g.cancelScheduledValues(t0); g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(peak, t0 + a); g.exponentialRampToValueAtTime(0.0001, t0 + a + dcy);
  }

  kick(power = 0.5) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(140 + power * 60, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.12);
    o.connect(g).connect(this.master); this.env(g, t, 0.004, 0.35 + power * 0.4, 0.14); o.start(t); o.stop(t + 0.2);
    const n = c.createBufferSource(); n.buffer = this.white;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
    const ng = c.createGain(); n.connect(f).connect(ng).connect(this.master); this.env(ng, t, 0.002, 0.12 + power * 0.1, 0.05); n.start(t); n.stop(t + 0.1);
  }

  whistle(blasts = 1) {
    if (!this.ctx) return;
    const c = this.ctx;
    for (let i = 0; i < blasts; i++) {
      const t = c.currentTime + i * 0.42, dur = blasts === 3 && i === 2 ? 0.9 : 0.32;
      const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.type = 'square'; o.frequency.value = 2750; lfo.frequency.value = 28; lg.gain.value = 90;
      lfo.connect(lg).connect(o.frequency);
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2900; f.Q.value = 3;
      o.connect(f).connect(g).connect(this.master);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      g.gain.setValueAtTime(0.2, t + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); lfo.start(t); o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
    }
  }

  roar(strength = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.4;
    const g = c.createGain();
    n.connect(f).connect(g).connect(this.master);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9 * strength, t + 0.35);
    g.gain.setValueAtTime(0.9 * strength, t + 2.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 5);
    f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1200, t + 0.5); f.frequency.linearRampToValueAtTime(800, t + 4);
    n.start(t); n.stop(t + 5.1);
  }

  groan() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const n = c.createBufferSource(); n.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(300, t + 1.5);
    const g = c.createGain(); n.connect(f).connect(g).connect(this.master);
    this.env(g, t, 0.15, 0.5, 1.4); n.start(t); n.stop(t + 1.8);
  }

  // A terrace chant: a sung "ohhh" melody (formant filtered saws) over rhythmic claps.
  chant() {
    if (!this.ctx) return;
    const c = this.ctx, t0 = c.currentTime + 0.05;
    const melody = [[0, 0.5], [0, 0.25], [2, 0.25], [4, 0.5], [2, 0.5], [0, 0.5], [-3, 0.5], [0, 1.0]];
    const base = 196;
    const out = c.createGain(); out.gain.value = 0.16; out.connect(this.master);
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 570; f1.Q.value = 4;
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 840; f2.Q.value = 5;
    f1.connect(out); f2.connect(out);
    for (let rep = 0; rep < 2; rep++) {
      let t = t0 + rep * 4;
      for (const [semi, dur] of melody) {
        for (const det of [-9, 0, 7, 13]) {
          const o = c.createOscillator(); o.type = 'sawtooth';
          o.frequency.value = base * Math.pow(2, semi / 12); o.detune.value = det + (Math.random() - 0.5) * 12;
          const g = c.createGain(); o.connect(g); g.connect(f1); g.connect(f2);
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.06);
          g.gain.setValueAtTime(0.25, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.start(t); o.stop(t + dur + 0.02);
        }
        t += dur;
      }
    }
    for (let i = 0; i < 3; i++) this.clap(t0 + 8.2 + i * 0.5);
  }

  clap(t) {
    const c = this.ctx;
    const n = c.createBufferSource(); n.buffer = this.white;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.8;
    const g = c.createGain(); n.connect(f).connect(g).connect(this.master);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    n.start(t); n.stop(t + 0.2);
  }

  click() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = 880; o.type = 'triangle'; o.connect(g).connect(this.master); this.env(g, t, 0.003, 0.12, 0.06); o.start(t); o.stop(t + 0.08);
  }

  post() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    for (const fq of [620, 1240, 1870]) {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = fq;
      o.connect(g).connect(this.master); this.env(g, t, 0.002, 0.18 / (fq / 620), 0.5); o.start(t); o.stop(t + 0.6);
    }
  }
}
