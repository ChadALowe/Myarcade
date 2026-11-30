// All sound is synthesised with WebAudio (no audio files needed).
let ctx = null, master, noiseBuf, engineOsc, engineGain, sea, verb, crickets, vol = 0.8, gullT = 5;
export function setVolume(v) { vol = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); }

export function initAudio() {
  if (ctx) { ctx.resume?.(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
  master = ctx.createGain(); master.gain.value = vol;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // outdoor reverb: short decaying noise impulse
  verb = ctx.createConvolver();
  const ir = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3.2) * (i < 900 ? 0.2 : 1); }
  verb.buffer = ir; const vg = ctx.createGain(); vg.gain.value = 0.35; verb.connect(vg).connect(master);
  // surf ambience
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
  sea = ctx.createGain(); sea.gain.value = 0.12;
  src.connect(lp).connect(sea).connect(master); src.start();
  // night crickets: high band-passed noise, amplitude-modulated
  { const s2 = ctx.createBufferSource(); s2.buffer = noiseBuf; s2.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4800; bp.Q.value = 12;
    const am = ctx.createGain(); am.gain.value = 0; const lfo = ctx.createOscillator(); lfo.frequency.value = 22; const lg = ctx.createGain(); lg.gain.value = 0.5;
    lfo.connect(lg).connect(am.gain); crickets = ctx.createGain(); crickets.gain.value = 0;
    s2.connect(bp).connect(am).connect(crickets).connect(master); s2.start(); lfo.start(); }
  // boat engines (one shared voice)
  engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 48;
  const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 380;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineOsc.connect(ef).connect(engineGain).connect(master); engineOsc.start();
}

export function updateAmbience(t, engineLevel, night = false, dt = 0.016) {
  if (!ctx) return;
  crickets.gain.setTargetAtTime(night ? 0.12 : 0, ctx.currentTime, 1.5);
  if (!night && (gullT -= dt) <= 0) { gullT = 6 + Math.random() * 10; sfxGull(); }
  sea.gain.setTargetAtTime(0.09 + 0.06 * (Math.sin(t * 0.5) * 0.5 + 0.5), ctx.currentTime, 0.3);
  engineGain.gain.setTargetAtTime(Math.min(0.12, engineLevel * 0.12), ctx.currentTime, 0.2);
  engineOsc.frequency.setTargetAtTime(44 + engineLevel * 14 + Math.sin(t * 7) * 2, ctx.currentTime, 0.1);
}

function noise(dur, type, freq, q, vol, when = 0, toVerb = 0, sweepTo = 0) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); const t = ctx.currentTime + when;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master);
  if (toVerb) { const vg = ctx.createGain(); vg.gain.value = toVerb; g.connect(vg).connect(verb); }
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function thump(f0, f1, dur, vol, when = 0, type = 'sine') {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + when;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function click(freq, vol, when = 0, dur = 0.04) { noise(dur, 'bandpass', freq, 6, vol, when); }

const SHOTS = {
  rifle: () => { noise(0.08, 'highpass', 1800, 0.7, 0.5); noise(0.2, 'lowpass', 1000, 0.8, 0.85, 0, 0.5); thump(150, 40, 0.15, 0.8); },
  ak: () => { noise(0.09, 'highpass', 1400, 0.7, 0.5); noise(0.26, 'lowpass', 750, 0.9, 1.0, 0, 0.6); thump(120, 34, 0.18, 0.95); },
  lmg: () => { noise(0.08, 'highpass', 1600, 0.7, 0.45); noise(0.22, 'lowpass', 850, 0.8, 0.9, 0, 0.5); thump(130, 38, 0.16, 0.9); },
  sniper: () => { noise(0.12, 'highpass', 1500, 0.7, 0.8); noise(0.5, 'lowpass', 700, 0.8, 1.2, 0, 1.2); thump(90, 25, 0.35, 1.2); },
  shotgun: () => { noise(0.1, 'highpass', 1200, 0.7, 0.6); noise(0.4, 'lowpass', 600, 0.8, 1.2, 0, 0.9); thump(100, 30, 0.3, 1.2); },
  smg: () => { noise(0.06, 'highpass', 2200, 0.7, 0.4); noise(0.15, 'lowpass', 1300, 0.8, 0.6, 0, 0.35); thump(180, 60, 0.1, 0.5); },
  supp: () => { noise(0.05, 'bandpass', 1800, 1.2, 0.35); thump(220, 90, 0.06, 0.25); click(3500, 0.15, 0.01); },
  pistol: () => { noise(0.07, 'highpass', 2000, 0.7, 0.45); noise(0.18, 'lowpass', 1100, 0.8, 0.6, 0, 0.4); thump(170, 50, 0.12, 0.6); },
  magnum: () => { noise(0.1, 'highpass', 1500, 0.7, 0.7); noise(0.35, 'lowpass', 800, 0.8, 1.1, 0, 0.9); thump(110, 30, 0.25, 1.1); },
  dmr: () => { noise(0.1, 'highpass', 1600, 0.7, 0.6); noise(0.35, 'lowpass', 800, 0.8, 1.0, 0, 0.9); thump(100, 30, 0.25, 1.0); },
  barrett: () => { noise(0.15, 'highpass', 1200, 0.7, 0.9); noise(0.7, 'lowpass', 600, 0.8, 1.4, 0, 1.4); thump(70, 20, 0.45, 1.4); },
  gl: () => { thump(90, 50, 0.12, 0.9); noise(0.12, 'lowpass', 700, 0.8, 0.6); click(1800, 0.2, 0.05); },
  javelin: () => { thump(60, 40, 0.2, 0.7); noise(0.3, 'lowpass', 900, 0.8, 0.5); noise(1.6, 'bandpass', 1800, 0.8, 0.5, 0.35, 0.3, 500); },
  rpg: () => { noise(0.5, 'lowpass', 1400, 0.6, 0.9, 0, 0.6); thump(70, 30, 0.35, 1.0); noise(1.2, 'bandpass', 2500, 0.8, 0.35, 0.05, 0, 600); },
};
export function sfxShot(kind = 'rifle') { if (ctx) (SHOTS[kind] || SHOTS.rifle)(); }

export function sfxExplosion(dist = 10, water = false) {
  if (!ctx) return;
  const v = Math.max(0.15, Math.min(1.3, 30 / (dist + 10)));
  const delay = Math.min(0.6, dist / 340);
  noise(1.6, 'lowpass', water ? 500 : 900, 0.7, 1.2 * v, delay, 1.0, 120);
  thump(70, 18, 0.9, 1.4 * v, delay);
  noise(0.15, 'highpass', 900, 0.5, 0.6 * v, delay);
  if (water) noise(1.2, 'bandpass', 1400, 0.6, 0.5 * v, delay + 0.15);
  else noise(0.9, 'bandpass', 2400, 1.5, 0.12 * v, delay + 0.25); // debris patter
}
export function sfxHit(head) { if (!ctx) return; thump(head ? 1900 : 1400, head ? 1800 : 1300, 0.06, 0.12, 0, 'square'); }
export function sfxKill() { if (!ctx) return; thump(900, 700, 0.09, 0.14, 0, 'triangle'); noise(0.05, 'bandpass', 3500, 3, 0.15); }
export function sfxBoatHit() { if (ctx) noise(0.15, 'bandpass', 300, 1.5, 0.5); }
export function sfxSplash(vol = 0.3) { if (ctx) noise(0.5, 'bandpass', 900, 0.6, vol); }
export function sfxReload(id) {
  if (!ctx) return;
  if (id === 'rpg') { click(1200, 0.3, 0.6, 0.08); click(800, 0.4, 1.6, 0.1); return; }
  if (id === 'sniper') { click(2600, 0.3, 0.3); click(1800, 0.4, 1.3); click(3000, 0.35, 2.2); return; }
  if (id === 'lmg') { click(2500, 0.3, 0.4); click(1500, 0.4, 1.4, 0.08); click(2000, 0.35, 3.0); click(3200, 0.4, 4.0); return; }
  click(2500, 0.3, 0.2); click(1800, 0.35, 0.9); click(3000, 0.35, 1.6);
}
export function sfxShell() { if (ctx) { click(1600, 0.3, 0, 0.05); click(2400, 0.2, 0.08); } }
export function sfxCycle(id) { if (ctx) { click(id === 'sniper' ? 2200 : 1300, 0.35, 0, 0.06); click(id === 'sniper' ? 3000 : 1800, 0.35, 0.22, 0.05); } }
export function sfxSwap() { if (ctx) { click(1500, 0.18, 0, 0.05); click(2500, 0.15, 0.2); } }
export function sfxPin() { if (ctx) { click(4000, 0.25, 0, 0.03); click(2800, 0.2, 0.12); } }
export function sfxEmpty() { if (ctx) click(3500, 0.25, 0, 0.03); }
export function sfxStep(sand) { if (ctx) noise(0.08, 'lowpass', sand ? 700 : 1500, 0.5, 0.06); }
export function sfxSlide() { if (ctx) noise(0.6, 'lowpass', 900, 0.5, 0.25, 0, 0, 300); }
export function sfxVault() { if (ctx) { noise(0.2, 'lowpass', 600, 0.5, 0.2); noise(0.12, 'lowpass', 500, 0.5, 0.15, 0.35); } }
export function sfxPickup() { if (ctx) { click(1800, 0.3); click(2600, 0.3, 0.1); thump(500, 700, 0.12, 0.08, 0.15, 'triangle'); } }
export function sfxBounce() { if (ctx) click(900, 0.2, 0, 0.05); }
export function sfxSwing(kind) { if (ctx) noise(kind === 'stab' ? 0.12 : 0.22, 'bandpass', kind === 'stab' ? 2500 : 1200, 1.2, 0.25, 0, 0, kind === 'stab' ? 4000 : 500); }
export function sfxMeleeHit(heavy) { if (!ctx) return; thump(heavy ? 120 : 200, 40, 0.12, 0.8); noise(0.1, 'lowpass', 900, 0.8, 0.6); }
export function sfxLock(locked) { if (!ctx) return; thump(locked ? 1400 : 900, locked ? 1400 : 900, locked ? 0.05 : 0.04, 0.12, 0, 'square'); }
export function sfxEnemyShot(dist) {
  if (!ctx) return;
  const v = Math.max(0.05, Math.min(0.6, 14 / (dist + 8))), delay = Math.min(0.4, dist / 340);
  noise(0.06, 'highpass', 1500, 0.7, 0.45 * v, delay); noise(0.25, 'lowpass', 800, 0.8, 0.8 * v, delay, 0.8); thump(120, 40, 0.15, 0.6 * v, delay);
}
export function sfxWhiz() { if (ctx) noise(0.12, 'bandpass', 3200, 2.5, 0.35, 0, 0, 1200); }
export function sfxHurt(melee) { if (!ctx) return; thump(melee ? 90 : 140, 40, 0.18, 0.9); noise(0.12, 'lowpass', melee ? 500 : 1200, 0.8, 0.5); }
export function sfxHeartbeat() { if (!ctx) return; thump(60, 40, 0.12, 0.7); thump(55, 38, 0.12, 0.55, 0.22); }
export function sfxDown() { if (!ctx) return; thump(110, 30, 1.2, 0.9); noise(1.5, 'lowpass', 400, 0.6, 0.4, 0.1, 1.0); }
export function sfxPlateBreak() { if (!ctx) return; noise(0.25, 'bandpass', 2600, 1.5, 0.5); thump(400, 120, 0.15, 0.4, 0, 'triangle'); }
export function sfxPlateIn() { if (!ctx) return; click(1400, 0.35, 0, 0.06); thump(220, 180, 0.12, 0.3, 0.05, 'triangle'); }
export function sfxCash() { if (!ctx) return; thump(1300, 1300, 0.05, 0.1, 0, 'triangle'); thump(1750, 1750, 0.08, 0.1, 0.06, 'triangle'); }
export function sfxWaveClear() { if (!ctx) return; [523, 659, 784].forEach((f, i) => thump(f, f, 0.25, 0.14, i * 0.12, 'triangle')); }
export function sfxDeny() { if (!ctx) return; thump(180, 150, 0.15, 0.2, 0, 'square'); }
let vOsc = null, vGain = null, vF = null;
export function vehicleEngine(level) {
  if (!ctx) return;
  if (!vOsc) { vOsc = ctx.createOscillator(); vOsc.type = 'sawtooth'; vF = ctx.createBiquadFilter(); vF.type = 'lowpass'; vF.frequency.value = 500; vGain = ctx.createGain(); vGain.gain.value = 0; vOsc.connect(vF).connect(vGain).connect(master); vOsc.start(); }
  vGain.gain.setTargetAtTime(level > 0 ? 0.06 + level * 0.08 : 0, ctx.currentTime, 0.1);
  vOsc.frequency.setTargetAtTime(38 + level * 90, ctx.currentTime, 0.08);
  vF.frequency.setTargetAtTime(350 + level * 900, ctx.currentTime, 0.1);
}
export function sfxGull() {
  if (!ctx) return;
  const n = 2 + (Math.random() * 3 | 0), base = 1400 + Math.random() * 500;
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(), t = ctx.currentTime + i * 0.22 + 0.2;
    o.type = 'triangle'; f.type = 'bandpass'; f.frequency.value = base; f.Q.value = 2;
    o.frequency.setValueAtTime(base * 1.25, t); o.frequency.exponentialRampToValueAtTime(base * 0.7, t + 0.18);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + 0.22);
  }
}
export function sfxSiren() {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(), t = ctx.currentTime;
  o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 1400;
  o.frequency.setValueAtTime(260, t); o.frequency.linearRampToValueAtTime(620, t + 1.3); o.frequency.linearRampToValueAtTime(420, t + 2.4); o.frequency.linearRampToValueAtTime(640, t + 3.4); o.frequency.linearRampToValueAtTime(240, t + 4.6);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.4); g.gain.setValueAtTime(0.09, t + 3.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.6);
  o.connect(f).connect(g).connect(master); if (verb) { const vg = ctx.createGain(); vg.gain.value = 0.6; g.connect(vg).connect(verb); }
  o.start(t); o.stop(t + 4.7);
}
