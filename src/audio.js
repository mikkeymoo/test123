// Web Audio synth: sound effects and a generated synthwave track. No audio files.
import { saveData } from './save.js';

let ctx = null;
let master, sfxBus, musicBus, noiseBuf, comp;
const lastPlay = {};
let gemChain = 0;
let gemChainT = 0;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 6;
  master = ctx.createGain();
  master.gain.value = 0.8;
  sfxBus = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus.connect(comp);
  musicBus.connect(comp);
  comp.connect(master);
  master.connect(ctx.destination);
  applySettings();
  const len = ctx.sampleRate;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
}

export function applySettings() {
  if (!ctx) return;
  sfxBus.gain.value = saveData.sound ? 0.9 : 0;
  musicBus.gain.value = saveData.music ? 0.42 : 0;
}

export function suspendAudio() {
  if (ctx && ctx.state === 'running') ctx.suspend();
}
export function resumeAudio() {
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

function tone(type, f0, f1, dur, vol, bus = sfxBus, when = 0, attack = 0.005) {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, attack, vol, dur);
  o.connect(g);
  g.connect(bus);
  o.start(t);
  o.stop(t + dur + attack + 0.05);
}

function noise(dur, vol, filterType, f0, f1, q = 1, bus = sfxBus, when = 0) {
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = ctx.createGain();
  env(g, t, 0.004, vol, dur);
  src.connect(f);
  f.connect(g);
  g.connect(bus);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

const THROTTLE = { shoot: 0.07, explode: 0.045, hit: 0.05, gem: 0.035, missile: 0.09, zap: 0.08, blade: 0.08 };

export function sfx(name) {
  if (!ctx || !saveData.sound || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const th = THROTTLE[name];
  if (th && lastPlay[name] && now - lastPlay[name] < th) return;
  lastPlay[name] = now;
  switch (name) {
    case 'shoot':
      tone('square', 1300 + Math.random() * 200, 500, 0.06, 0.035);
      break;
    case 'hit':
      noise(0.04, 0.05, 'highpass', 3000, 2000);
      break;
    case 'explode':
      noise(0.22, 0.16, 'lowpass', 2400 + Math.random() * 800, 180);
      break;
    case 'bigexplode':
      noise(1.1, 0.5, 'lowpass', 1400, 50);
      tone('sine', 110, 28, 0.9, 0.5);
      break;
    case 'gem': {
      if (now - gemChainT > 0.5) gemChain = 0;
      gemChainT = now;
      gemChain = Math.min(gemChain + 1, 24);
      const f = 900 * Math.pow(2, (gemChain % 12) / 24);
      tone('sine', f, f * 1.5, 0.06, 0.045);
      break;
    }
    case 'levelup':
      [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.12, 0.13, sfxBus, i * 0.07));
      break;
    case 'evolve':
      [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone('sawtooth', f, f, 0.16, 0.08, sfxBus, i * 0.06));
      break;
    case 'dash':
      noise(0.22, 0.18, 'bandpass', 500, 3500, 2);
      break;
    case 'bomb':
      noise(1.4, 0.6, 'lowpass', 3000, 40);
      tone('sawtooth', 220, 30, 1.0, 0.25);
      tone('sine', 60, 25, 1.2, 0.5);
      break;
    case 'hurt':
      tone('sawtooth', 320, 50, 0.35, 0.3);
      noise(0.25, 0.25, 'lowpass', 1500, 200);
      break;
    case 'warn':
      for (let i = 0; i < 4; i++) tone('square', i % 2 ? 660 : 440, i % 2 ? 660 : 440, 0.22, 0.09, sfxBus, i * 0.26);
      break;
    case 'missile':
      noise(0.12, 0.06, 'highpass', 1200, 4000);
      break;
    case 'zap':
      tone('sawtooth', 1800 + Math.random() * 1200, 200, 0.09, 0.05);
      noise(0.06, 0.05, 'highpass', 4000, 6000);
      break;
    case 'blade':
      tone('triangle', 2400, 1800, 0.04, 0.025);
      break;
    case 'heal':
      [660, 880, 1100].forEach((f, i) => tone('sine', f, f, 0.12, 0.1, sfxBus, i * 0.06));
      break;
    case 'click':
      tone('square', 900, 900, 0.03, 0.04);
      break;
    case 'unlock':
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.18, 0.12, sfxBus, i * 0.09));
      break;
    case 'bossdie':
      noise(2.0, 0.6, 'lowpass', 3000, 30);
      [196, 262, 330, 392, 523].forEach((f, i) => tone('sawtooth', f, f, 0.3, 0.08, sfxBus, 0.3 + i * 0.1));
      break;
  }
}

// ---------------- Music ----------------
// Step sequencer with look-ahead scheduling. Layers fade in with intensity.
const CHORDS = [
  { root: 45, notes: [57, 60, 64] }, // Am
  { root: 41, notes: [53, 57, 60] }, // F
  { root: 48, notes: [55, 60, 64] }, // C
  { root: 43, notes: [55, 59, 62] }, // G
];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const music = {
  playing: false,
  step: 0,
  nextT: 0,
  timer: null,
  intensity: 0,
  boss: false,
};

export function setMusicIntensity(x, boss = false) {
  music.intensity = Math.max(0, Math.min(1, x));
  music.boss = boss;
}

export function startMusic() {
  if (!ctx || music.playing) return;
  music.playing = true;
  music.step = 0;
  music.nextT = ctx.currentTime + 0.1;
  music.timer = setInterval(schedule, 25);
}

export function stopMusic() {
  music.playing = false;
  if (music.timer) clearInterval(music.timer);
  music.timer = null;
}

function schedule() {
  if (!ctx || ctx.state !== 'running') return;
  const bpm = 100 + music.intensity * 24 + (music.boss ? 8 : 0);
  const stepDur = 60 / bpm / 4;
  while (music.nextT < ctx.currentTime + 0.12) {
    playStep(music.step, music.nextT, stepDur);
    music.nextT += stepDur;
    music.step = (music.step + 1) % 64;
  }
}

function mTone(type, freq, t, dur, vol, cutoff = 0) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  let out = o;
  if (cutoff) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.Q.value = 4;
    o.connect(f);
    out = f;
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  out.connect(g);
  g.connect(musicBus);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function mNoise(t, dur, vol, type, freq) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(musicBus);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

function playStep(step, t, sd) {
  const I = music.intensity;
  const bar = Math.floor(step / 16) % 4;
  const s = step % 16;
  const chord = CHORDS[bar];

  // kick
  if (s % 4 === 0) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g);
    g.connect(musicBus);
    o.start(t);
    o.stop(t + 0.3);
  }
  // snare
  if (I > 0.2 && (s === 4 || s === 12)) mNoise(t, 0.16, 0.35, 'bandpass', 1800);
  // hats
  if (I > 0.1 ? true : s % 2 === 0) mNoise(t, 0.04, s % 2 ? 0.08 : 0.14, 'highpass', 7000);
  // bass: driving 8ths with octave hops
  if (s % 2 === 0) {
    const n = chord.root + (s % 4 === 2 ? 12 : 0);
    mTone('sawtooth', mtof(n), t, sd * 1.8, 0.22, 500 + I * 1400);
  }
  // pad on bar start
  if (s === 0) {
    for (const n of chord.notes) {
      mTone('sawtooth', mtof(n) * 0.997, t, sd * 15, 0.035, 1200 + I * 800);
      mTone('sawtooth', mtof(n) * 1.003, t, sd * 15, 0.035, 1200 + I * 800);
    }
  }
  // arp lead
  if (I > 0.45) {
    const arp = [0, 1, 2, 1, 0, 2, 1, 2];
    const n = chord.notes[arp[s % 8]] + 12 + (s >= 8 && I > 0.75 ? 12 : 0);
    mTone('square', mtof(n), t, sd * 0.9, 0.05 + I * 0.03, 2500 + I * 2000);
  }
  // boss stab
  if (music.boss && (s === 0 || s === 3 || s === 6 || s === 10)) {
    mTone('sawtooth', mtof(chord.root + 24), t, sd * 1.5, 0.08, 3000);
  }
}
