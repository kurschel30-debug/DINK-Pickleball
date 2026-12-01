// All sound is synthesized with the Web Audio API, so the game ships with no audio files.
import { settings } from './storage.js';

let ctx = null;
let master, musicBus, sfxBus, crowdBus;
let noiseBuf = null;
let crowdNodes = null;
let music = null;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch { return null; }
  master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  crowdBus = ctx.createGain(); crowdBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
  return ctx;
}

export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

export function applyVolumes() {
  if (!ctx) return;
  master.gain.value = settings.master;
  musicBus.gain.value = settings.music * 0.55;
  sfxBus.gain.value = settings.sfx;
  crowdBus.gain.value = settings.crowd * 0.8;
}

function noise(dur, { type = 'bandpass', freq = 2000, q = 1, gain = 0.5, attack = 0.001, bus = sfxBus, when = 0 } = {}) {
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus);
  src.start(t, Math.random() * 1.5, dur + 0.05);
}

function tone(freq, dur, { type = 'sine', gain = 0.3, attack = 0.002, bus = sfxBus, when = 0, slide = 0 } = {}) {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t); o.stop(t + dur + 0.05);
}

// The hollow plastic "pock" of a paddle on a pickleball.
export function sfxPaddle(power = 0.5, distance = 0) {
  if (!ensure()) return;
  const v = Math.max(0.15, 1 - distance / 28);
  const p = Math.min(1, power);
  tone(1250 + p * 450 + Math.random() * 120, 0.045, { type: 'triangle', gain: 0.45 * v, slide: 0.7 });
  tone(420 + p * 120, 0.07, { type: 'sine', gain: 0.35 * v, slide: 0.6 });
  noise(0.03, { freq: 2600 + p * 1500, q: 1.4, gain: 0.5 * v * (0.6 + p * 0.6) });
}

export function sfxBounce(speed = 5, distance = 0) {
  if (!ensure()) return;
  const v = Math.max(0.1, 1 - distance / 30) * Math.min(1, 0.25 + speed / 14);
  tone(760 + Math.random() * 80, 0.04, { type: 'triangle', gain: 0.32 * v, slide: 0.55 });
  noise(0.05, { type: 'lowpass', freq: 1400, gain: 0.35 * v });
}

export function sfxNet() {
  if (!ensure()) return;
  noise(0.22, { type: 'lowpass', freq: 500, gain: 0.6 });
  noise(0.12, { freq: 1800, q: 4, gain: 0.15, when: 0.02 });
}

export function sfxUI(kind = 'click') {
  if (!ensure()) return;
  if (kind === 'hover') tone(880, 0.05, { gain: 0.06 });
  else if (kind === 'back') { tone(520, 0.08, { gain: 0.12, type: 'triangle' }); tone(390, 0.1, { gain: 0.1, type: 'triangle', when: 0.06 }); }
  else if (kind === 'confirm') { tone(660, 0.08, { gain: 0.14, type: 'triangle' }); tone(990, 0.14, { gain: 0.14, type: 'triangle', when: 0.07 }); }
  else if (kind === 'unlock') { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, { gain: 0.12, type: 'triangle', when: i * 0.08 })); }
  else if (kind === 'error') { tone(220, 0.18, { gain: 0.15, type: 'square', slide: 0.8 }); }
  else if (kind === 'tick') tone(1500, 0.03, { gain: 0.06 });
  else tone(720, 0.06, { gain: 0.12, type: 'triangle' });
}

export function sfxSignature() {
  if (!ensure()) return;
  noise(0.5, { freq: 700, q: 0.6, gain: 0.35, attack: 0.02 });
  tone(90, 0.5, { type: 'sine', gain: 0.5, slide: 0.5 });
  [660, 880, 1320].forEach((f, i) => tone(f, 0.18, { type: 'triangle', gain: 0.08, when: i * 0.05 }));
}

export function sfxWhoosh() {
  if (!ensure()) return;
  noise(0.18, { freq: 900, q: 0.7, gain: 0.12, attack: 0.08 });
}

// ---------- Crowd ----------

export function startCrowd(size = 1) {
  if (!ensure()) return;
  stopCrowd();
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.6;
  const g = ctx.createGain(); g.gain.value = 0.05 * size;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.21;
  const lfoG = ctx.createGain(); lfoG.gain.value = 0.02 * size;
  lfo.connect(lfoG).connect(g.gain);
  src.connect(f).connect(g).connect(crowdBus);
  src.start(); lfo.start();
  crowdNodes = { src, lfo, size };
}

export function stopCrowd() {
  if (!crowdNodes) return;
  try { crowdNodes.src.stop(); crowdNodes.lfo.stop(); } catch { /* already stopped */ }
  crowdNodes = null;
}

export function sfxCheer(intensity = 1) {
  if (!ensure() || !crowdNodes) return;
  const s = crowdNodes.size * intensity;
  noise(1.6, { freq: 1100, q: 0.5, gain: 0.22 * s, attack: 0.15, bus: crowdBus });
  noise(1.2, { freq: 2400, q: 0.8, gain: 0.08 * s, attack: 0.1, bus: crowdBus });
  // Applause: lots of tiny claps
  for (let i = 0; i < 40 * s; i++) noise(0.03, { freq: 1500 + Math.random() * 1500, q: 2, gain: 0.06 + Math.random() * 0.05, when: Math.random() * 1.8, bus: crowdBus });
}

export function sfxOoh() {
  if (!ensure() || !crowdNodes) return;
  tone(260, 0.9, { type: 'sawtooth', gain: 0.03 * crowdNodes.size, attack: 0.15, bus: crowdBus, slide: 0.8 });
  noise(0.9, { freq: 450, q: 2, gain: 0.08 * crowdNodes.size, attack: 0.2, bus: crowdBus });
}

// ---------- Referee voice ----------

export function announce(text) {
  if (!settings.announcer || !window.speechSynthesis) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05; u.pitch = 0.95; u.volume = Math.min(1, settings.master * settings.sfx);
    window.speechSynthesis.speak(u);
  } catch { /* speech not available */ }
}

// ---------- Procedural music ----------

const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

export function startMusic() {
  if (!ensure() || music) return;
  const tempo = 104;
  const beat = 60 / tempo;
  let next = ctx.currentTime + 0.1;
  let step = 0;
  const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 2400;
  filt.connect(musicBus);
  const timer = setInterval(() => {
    while (next < ctx.currentTime + 0.25) {
      const bar = Math.floor(step / 8) % CHORDS.length;
      const chord = CHORDS[bar];
      const s8 = step % 8;
      const t = next - ctx.currentTime;
      if (s8 === 0) chord.forEach(n => tone(midi(n), beat * 4, { type: 'sawtooth', gain: 0.018, attack: 0.3, bus: filt, when: t }));
      if (s8 === 0) tone(midi(chord[0] - 24), beat * 1.8, { type: 'triangle', gain: 0.09, bus: filt, when: t });
      if (s8 === 4) tone(midi(chord[0] - 24 + 7), beat * 1.6, { type: 'triangle', gain: 0.07, bus: filt, when: t });
      const arp = [0, 1, 2, 1, 2, 0, 1, 2][s8];
      tone(midi(chord[arp] + 12), beat * 0.45, { type: 'triangle', gain: 0.035, bus: filt, when: t });
      if (s8 % 2 === 0) noise(0.08, { type: 'lowpass', freq: 160, gain: s8 % 4 === 0 ? 0.25 : 0.0, bus: musicBus, when: t });
      noise(0.03, { type: 'highpass', freq: 7000, gain: 0.03, bus: musicBus, when: t });
      next += beat / 2;
      step++;
    }
  }, 60);
  music = { timer, filt };
}

export function stopMusic() {
  if (!music) return;
  clearInterval(music.timer);
  music = null;
}
