// Sound made in code: surf, horns, bowstrings, magic, cannons and jingles.
export class Sound {
  constructor() { this.ctx = null; this.on = true; this.last = {}; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.7 : 0; this.master.connect(c.destination);
    const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let l = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; l = (l + 0.03 * w) / 1.03; d[i] = l * 3.5; }
    this.brown = buf;
    const wb = c.createBuffer(1, c.sampleRate, c.sampleRate), wd = wb.getChannelData(0); for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    this.white = wb;
    // surf: brown noise swelling slowly
    const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
    this.surf = c.createGain(); this.surf.gain.value = 0.0;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.12; lg.gain.value = 0.08; lfo.connect(lg).connect(this.surf.gain);
    s.connect(f).connect(this.surf).connect(this.master); s.start(); lfo.start();
  }
  setOn(v) { this.on = v; if (this.master) this.master.gain.value = v ? 0.7 : 0; }
  ambience(v) { if (this.surf) this.surf.gain.setTargetAtTime(v ? 0.16 : 0, this.ctx.currentTime, 0.5); }
  ok(name, gap = 0.05) { if (!this.ctx) return false; const t = this.ctx.currentTime; if (this.last[name] && t - this.last[name] < gap) return false; this.last[name] = t; return true; }
  env(g, t, a, p, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(p, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  tone(freq, type, dur, vol, slide, when = 0) {
    const c = this.ctx, t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    o.connect(g).connect(this.master); this.env(g, t, 0.005, vol, dur); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, vol, freq, type = 'bandpass', q = 1, when = 0) {
    const c = this.ctx, t = c.currentTime + when, n = c.createBufferSource(); n.buffer = this.white;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); n.connect(f).connect(g).connect(this.master); this.env(g, t, 0.004, vol, dur); n.start(t); n.stop(t + dur + 0.05);
  }
  bow() { if (this.ok('bow', 0.06)) { this.tone(420, 'triangle', 0.08, 0.08, 180); this.noise(0.06, 0.05, 3000); } }
  zap() { if (this.ok('zap', 0.08)) { this.tone(900, 'sawtooth', 0.12, 0.05, 200); this.noise(0.12, 0.05, 5000, 'highpass'); } }
  magic() { if (this.ok('magic', 0.08)) { this.tone(660, 'sine', 0.18, 0.07, 1320); } }
  thunk() { if (this.ok('thunk', 0.1)) { this.tone(120, 'square', 0.12, 0.12, 50); this.noise(0.1, 0.08, 800); } }
  lob() { if (this.ok('lob', 0.1)) this.tone(300, 'sine', 0.15, 0.06, 500); }
  splash() { if (this.ok('splash', 0.08)) this.noise(0.3, 0.12, 1200, 'lowpass'); }
  boom(big) { if (this.ok('boom', 0.05)) { this.tone(90, 'sine', big ? 0.6 : 0.3, big ? 0.4 : 0.2, 30); this.noise(big ? 0.6 : 0.3, big ? 0.3 : 0.15, 500, 'lowpass'); } }
  coin() { if (this.ok('coin', 0.05)) { this.tone(1320, 'square', 0.05, 0.03); this.tone(1760, 'square', 0.08, 0.03, null, 0.05); } }
  build() { this.noise(0.15, 0.15, 400, 'lowpass'); this.tone(180, 'square', 0.08, 0.06, 120, 0.05); }
  error() { this.tone(200, 'square', 0.15, 0.06, 140); }
  click() { if (this.ctx) this.tone(880, 'triangle', 0.05, 0.05); }
  hit() { if (this.ok('hit', 0.04)) this.noise(0.05, 0.05, 1800); }
  leak() { this.tone(330, 'square', 0.25, 0.08, 165); }
  horn() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    for (const [f, d] of [[146, 0], [220, 0.02]]) {
      const o = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.94, t + d); o.frequency.linearRampToValueAtTime(f, t + d + 0.25);
      fl.type = 'lowpass'; fl.frequency.value = 900;
      o.connect(fl).connect(g).connect(this.master);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.2); g.gain.setValueAtTime(0.18, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.start(t); o.stop(t + 1.7);
    }
  }
  roar() { if (!this.ctx) return; this.tone(80, 'sawtooth', 1.4, 0.25, 40); this.noise(1.4, 0.2, 300, 'lowpass'); }
  jingle(win) {
    if (!this.ctx) return;
    const notes = win ? [523, 659, 784, 1047] : [392, 349, 311, 262];
    notes.forEach((f, i) => this.tone(f, 'triangle', 0.3, 0.1, null, i * 0.16));
  }
}
