// All sound is synthesised, so there is nothing extra to download.
let A = null, enabled = true;
export function initAudio() {
  if (A) { A.ctx.resume(); return; }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const osc = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
    const loop = to => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(to); s.start(); };
    // diesel: two firing tones, a sub, a clatter of filtered noise, all pulsing with the cylinders
    const engine = gain(0, master), lp = filter('lowpass', 420, 2.5, engine), chug = gain(0.6, lp);
    const o1 = osc('sawtooth', 50, chug), o2 = osc('square', 25, gain(0.35, chug)), sub = osc('sine', 25, gain(0.7, engine));
    const clatterG = gain(0.0, chug), clatter = filter('bandpass', 900, 0.8, clatterG); loop(clatter);
    const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0.38; lfoDepth.connect(chug.gain);
    const lfo = osc('square', 12, lfoDepth);
    const turboG = gain(0, master), turbo = osc('sine', 1800, turboG);
    const roadG = gain(0, master), roadF = filter('lowpass', 500, 0.5, roadG); loop(roadF);
    const rainG = gain(0, master), rainF = filter('highpass', 1800, 0.4, rainG); loop(rainF);
    A = { ctx, master, noise, engine, lp, o1, o2, sub, lfo, clatterG, turbo, turboG, roadG, roadF, rainG };
  } catch { A = null; }
}
export const setSound = on => { enabled = on; if (A) A.master.gain.value = on ? 0.9 : 0; };
export const suspend = () => A?.ctx.suspend();
export const resume = () => A?.ctx.resume();
export function updateAudio(car, running, load, rain = 0) {
  if (!A || !car) return;
  const t = A.ctx.currentTime, set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k);
  const rev = Math.abs(car.vf) < 0.5 ? load * 0.12 : Math.min(1.1, car.rev);
  const f = (36 + rev * 56 + (car.boosting ? 10 : 0)) * car.spec.pitch;
  set(A.o1.frequency, f); set(A.o2.frequency, f * 0.5); set(A.sub.frequency, f * 0.5); set(A.lfo.frequency, f / 4);
  set(A.lp.frequency, 260 + load * 480 + rev * 300, 0.1);
  set(A.engine.gain, running ? 0.075 + load * 0.05 : 0, 0.08);
  set(A.clatterG.gain, 0.25 + load * 0.35);
  set(A.turbo.frequency, 1500 + rev * 1900 + (car.boosting ? 900 : 0), car.boosting ? 0.25 : 0.12);
  set(A.turboG.gain, running ? (car.boosting ? 0.035 : load * rev * 0.008) : 0, 0.15);
  const speed = Math.min(1, Math.abs(car.vf) / 20);
  set(A.roadF.frequency, car.surf.name === 'Concrete' ? 900 : 380);
  set(A.roadG.gain, running && car.air <= 0 ? speed * (car.surf.puff > 0.5 ? 0.16 : 0.07) : 0, 0.1);
  set(A.rainG.gain, running ? rain * 0.06 : 0, 0.4);
}
function tone(type, f0, f1, dur, vol, when = 0, vibrato = 0) {
  if (!A || !enabled) return;
  const t = A.ctx.currentTime + when, o = A.ctx.createOscillator(), g = A.ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  if (vibrato) { const v = A.ctx.createOscillator(), vg = A.ctx.createGain(); v.frequency.value = vibrato; vg.gain.value = f0 * 0.07; v.connect(vg); vg.connect(o.frequency); v.start(t); v.stop(t + dur); }
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(A.master); o.start(t); o.stop(t + dur + 0.05);
}
function burst(type, f, dur, vol, when = 0) {
  if (!A || !enabled) return;
  const t = A.ctx.currentTime + when, s = A.ctx.createBufferSource(), n = A.ctx.createBiquadFilter(), g = A.ctx.createGain();
  s.buffer = A.noise; n.type = type; n.frequency.value = f;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(n); n.connect(g); g.connect(A.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
export const sfx = {
  thud(k = 1) { tone('sine', 110, 38, 0.28, 0.35 * k); burst('lowpass', 380, 0.22, 0.4 * k); },
  splash() { burst('bandpass', 1300, 0.55, 0.4); burst('lowpass', 500, 0.35, 0.3); },
  shift() { burst('bandpass', 500, 0.09, 0.25); },
  perfect() { tone('triangle', 880, 890, 0.12, 0.12); tone('triangle', 1320, 1330, 0.2, 0.12, 0.08); },
  bog() { tone('sawtooth', 90, 55, 0.4, 0.14); },
  horn(kind = 0) {
    if (kind === 1) { [392, 392, 523, 659].forEach((f, i) => tone('square', f, f, 0.16, 0.09, i * 0.17)); return; }
    tone('square', 311, 309, 0.55, 0.11); tone('square', 392, 390, 0.55, 0.09);
  },
  baa() { const f = 330 + Math.random() * 120; tone('sawtooth', f, f * 0.86, 0.6, 0.06, 0, 13); },
  cluck() { for (let i = 0; i < 4; i++) tone('square', 700 + Math.random() * 500, 400, 0.06, 0.035, i * 0.09); },
  smash() { burst('bandpass', 700, 0.3, 0.55); burst('highpass', 2500, 0.18, 0.3); tone('triangle', 180, 70, 0.2, 0.25); },
  wipe() { tone('sine', 520, 700, 0.3, 0.03); tone('sine', 700, 480, 0.3, 0.03, 0.34); },
  medal() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.3, 0.12, i * 0.13)); },
  cargo() { tone('sine', 140, 70, 0.25, 0.25); burst('lowpass', 800, 0.2, 0.2); }
};
