/* Tüm sesler cihazda sentezlenir; dosya gerekmez. */
(function () {
'use strict';
let ctx = null, noise = null, master = null;
const A = { enabled: true, vibration: true };
function init() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return false;
    ctx = new C();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}
function tone(f, t, dur, type, vol, to) {
  const o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.currentTime + t;
  o.type = type || 'sine'; o.frequency.setValueAtTime(f, s);
  if (to) o.frequency.exponentialRampToValueAtTime(to, s + dur);
  g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  o.connect(g); g.connect(master); o.start(s); o.stop(s + dur + 0.02);
}
/* taşın tahtaya çarpma sesi */
function clack(t, f, vol, dur) {
  const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), s = ctx.currentTime + t;
  src.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 2.2;
  g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(0.0001, s + (dur || 0.06));
  src.connect(bp); bp.connect(g); g.connect(master); src.start(s); src.stop(s + 0.2);
  tone(f * 0.42, t, 0.05, 'triangle', vol * 0.25);
}
const SOUNDS = {
  tap: () => clack(0, 3200, 0.35, 0.03),
  move: () => clack(0, 2400, 0.55),
  draw: () => { clack(0, 1700, 0.5); clack(0.07, 2600, 0.7); },
  take: () => { clack(0, 2100, 0.6); clack(0.05, 2900, 0.7); tone(520, 0.02, 0.12, 'sine', 0.12, 780); },
  discard: () => { clack(0, 1300, 1, 0.09); tone(150, 0, 0.11, 'sine', 0.4, 80); },
  deal: () => { for (let i = 0; i < 16; i++) clack(i * 0.045 + Math.random() * 0.02, 1500 + Math.random() * 1800, 0.5); },
  turn: () => { tone(880, 0, 0.22, 'sine', 0.3); tone(1318, 0.13, 0.35, 'sine', 0.3); },
  warn: () => { tone(660, 0, 0.1, 'square', 0.1); tone(660, 0.18, 0.1, 'square', 0.1); },
  open: () => { [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.25, 'triangle', 0.25)); clack(0, 1500, 0.8); },
  okey: () => { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, i * 0.07, 0.4, 'sine', 0.22)); },
  win: () => { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.12, 0.35, 'triangle', 0.3)); },
  lose: () => { [440, 370, 311, 262].forEach((f, i) => tone(f, i * 0.16, 0.35, 'sine', 0.25)); },
  bad: () => { tone(180, 0, 0.22, 'sawtooth', 0.18, 110); },
  join: () => { tone(600, 0, 0.12, 'sine', 0.2); tone(900, 0.1, 0.16, 'sine', 0.2); }
};
A.play = name => { if (A.enabled && init() && SOUNDS[name]) SOUNDS[name](); };
A.unlock = init;
A.vibrate = pattern => {
  if (!A.vibration) return;
  const p = [].concat(pattern);
  try {
    if (window.Android) window.Android.vibrate(p.join(','));
    else if (navigator.vibrate) navigator.vibrate(p);
  } catch (e) {}
};
window.Sfx = A;
})();
