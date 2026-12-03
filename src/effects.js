// Particles, beams, shockwave rings, screen shake, slow-motion, flashes, vibration.
import * as THREE from 'three';
import { InstPool } from './pool.js';
import { world } from './world.js';
import { G } from './state.js';
import { saveData } from './save.js';

const MAXP = 1800;
const P = {
  x: new Float32Array(MAXP), y: new Float32Array(MAXP), z: new Float32Array(MAXP),
  vx: new Float32Array(MAXP), vy: new Float32Array(MAXP), vz: new Float32Array(MAXP),
  life: new Float32Array(MAXP), max: new Float32Array(MAXP), size: new Float32Array(MAXP),
  r: new Float32Array(MAXP), g: new Float32Array(MAXP), b: new Float32Array(MAXP),
  drag: new Float32Array(MAXP),
};
let pHead = 0;

let partPool, beamPool, ringPool;
const beams = [];   // transient beams {x1,z1,x2,z2,w,r,g,b,life,max,y}
const rings = [];   // {x,z,r0,r1,life,max,r,g,b}
let flashEl;
let slowmoT = 0;
let slowmoScale = 1;

export function initEffects() {
  const scene = world.scene;
  const add = (opts = {}) =>
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      ...opts,
    });
  partPool = new InstPool(scene, new THREE.OctahedronGeometry(0.14, 0), add(), MAXP, { color: true });
  beamPool = new InstPool(scene, new THREE.BoxGeometry(1, 1, 1), add(), 600, { color: true });
  const ringGeo = new THREE.RingGeometry(0.92, 1, 64);
  ringGeo.rotateX(-Math.PI / 2);
  ringPool = new InstPool(scene, ringGeo, add({ side: THREE.DoubleSide }), 64, { color: true });
  flashEl = document.getElementById('flash');
}

// ---------- particles ----------
export function particle(x, y, z, vx, vy, vz, life, size, r, g, b, drag = 2.5) {
  const i = pHead;
  pHead = (pHead + 1) % MAXP;
  P.x[i] = x; P.y[i] = y; P.z[i] = z;
  P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
  P.life[i] = life; P.max[i] = life; P.size[i] = size;
  P.r[i] = r; P.g[i] = g; P.b[i] = b;
  P.drag[i] = drag;
}

function qScale() {
  return G.quality >= 2 ? 0.5 : 1;
}

export function burst(x, z, rgb, count = 12, speed = 7, size = 1, y = 0.6) {
  const n = Math.max(2, Math.round(count * qScale()));
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.9);
    const bright = 1.4 + Math.random() * 1.6;
    particle(
      x, y, z,
      Math.cos(a) * s, (Math.random() - 0.2) * speed * 0.6, Math.sin(a) * s,
      0.35 + Math.random() * 0.45,
      size * (0.6 + Math.random() * 0.9),
      rgb[0] * bright, rgb[1] * bright, rgb[2] * bright
    );
  }
}

export function sparks(x, z, rgb, count = 4, speed = 5) {
  const n = Math.max(1, Math.round(count * qScale()));
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random());
    particle(x, 0.6, z, Math.cos(a) * s, Math.random() * 2, Math.sin(a) * s, 0.18 + Math.random() * 0.15, 0.6, rgb[0] * 2, rgb[1] * 2, rgb[2] * 2, 4);
  }
}

export function trail(x, z, rgb, size = 0.8, life = 0.35, y = 0.5) {
  if (G.quality >= 3 && Math.random() < 0.5) return;
  particle(x + (Math.random() - 0.5) * 0.2, y, z + (Math.random() - 0.5) * 0.2, 0, 0, 0, life, size, rgb[0], rgb[1], rgb[2], 0);
}

// ---------- beams and rings ----------
export function beam(x1, z1, x2, z2, w, rgb, life = 0.12, y = 0.7) {
  beams.push({ x1, z1, x2, z2, w, r: rgb[0], g: rgb[1], b: rgb[2], life, max: life, y });
}

// Draw a beam for this frame only (boss lasers, telegraphs).
const frameBeams = [];
export function drawBeam(x1, z1, x2, z2, w, rgb, intensity = 1, y = 0.7) {
  frameBeams.push({ x1, z1, x2, z2, w, r: rgb[0] * intensity, g: rgb[1] * intensity, b: rgb[2] * intensity, y });
}

export function bolt(x1, z1, x2, z2, rgb, w = 0.14) {
  // jagged lightning made of short beams
  const segs = 4;
  let px = x1;
  let pz = z1;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  for (let i = 1; i <= segs; i++) {
    const f = i / segs;
    const j = i === segs ? 0 : (Math.random() - 0.5) * Math.min(1.6, len * 0.35);
    const qx = x1 + dx * f + nx * j;
    const qz = z1 + dz * f + nz * j;
    beam(px, pz, qx, qz, w, rgb, 0.14);
    beam(px, pz, qx, qz, w * 2.6, [rgb[0] * 0.25, rgb[1] * 0.25, rgb[2] * 0.25], 0.14);
    px = qx;
    pz = qz;
  }
}

export function ring(x, z, r1, dur, rgb, r0 = 0.2) {
  rings.push({ x, z, r0, r1, life: dur, max: dur, r: rgb[0], g: rgb[1], b: rgb[2] });
}

// ---------- screen feel ----------
export function shake(amount) {
  world.camShake = Math.min(1.6, Math.max(world.camShake, amount));
}

export function slowmo(duration, scale = 0.25) {
  slowmoT = Math.max(slowmoT, duration);
  slowmoScale = Math.min(slowmoScale, scale);
}

export function flash(color = 'rgba(255,40,80,0.45)', ms = 60) {
  if (!flashEl) return;
  flashEl.style.transition = 'none';
  flashEl.style.background = color;
  flashEl.style.opacity = '1';
  setTimeout(() => {
    flashEl.style.transition = 'opacity 0.35s ease-out';
    flashEl.style.opacity = '0';
  }, ms);
}

export function vibrate(pattern) {
  if (!saveData.vibe) return;
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch { /* unsupported */ }
}

// Returns the time scale to use this frame (real dt in).
export function updateTimeScale(dtReal) {
  if (slowmoT > 0) {
    slowmoT -= dtReal;
    G.timeScale += (slowmoScale - G.timeScale) * Math.min(1, dtReal * 14);
    if (slowmoT <= 0) slowmoScale = 1;
  } else {
    G.timeScale += (1 - G.timeScale) * Math.min(1, dtReal * 4);
  }
  return G.timeScale;
}

export function resetEffects() {
  P.life.fill(0);
  beams.length = 0;
  rings.length = 0;
  frameBeams.length = 0;
  slowmoT = 0;
  slowmoScale = 1;
  G.timeScale = 1;
}

// ---------- per-frame ----------
export function updateEffects(dt) {
  partPool.begin();
  for (let i = 0; i < MAXP; i++) {
    if (P.life[i] <= 0) continue;
    P.life[i] -= dt;
    if (P.life[i] <= 0) continue;
    const d = Math.max(0, 1 - P.drag[i] * dt);
    P.vx[i] *= d; P.vy[i] *= d; P.vz[i] *= d;
    P.vy[i] -= 4 * dt * (P.drag[i] > 0 ? 1 : 0);
    P.x[i] += P.vx[i] * dt;
    P.y[i] = Math.max(0.05, P.y[i] + P.vy[i] * dt);
    P.z[i] += P.vz[i] * dt;
    const f = P.life[i] / P.max[i];
    const s = P.size[i] * (0.3 + f * 0.9);
    partPool.push(P.x[i], P.y[i], P.z[i], f * 6, f * 4, 0, s, s, s, P.r[i] * f, P.g[i] * f, P.b[i] * f);
  }
  partPool.end();

  beamPool.begin();
  for (let i = beams.length - 1; i >= 0; i--) {
    const b = beams[i];
    b.life -= dt;
    if (b.life <= 0) {
      beams[i] = beams[beams.length - 1];
      beams.pop();
      continue;
    }
    const f = b.life / b.max;
    pushBeam(b, f);
  }
  for (const b of frameBeams) pushBeam(b, 1);
  frameBeams.length = 0;
  beamPool.end();

  ringPool.begin();
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.life -= dt;
    if (r.life <= 0) {
      rings[i] = rings[rings.length - 1];
      rings.pop();
      continue;
    }
    const f = 1 - r.life / r.max;
    const rad = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - f, 2));
    const k = (1 - f) * 2;
    ringPool.push(r.x, 0.3, r.z, 0, 0, 0, rad, 1, rad, r.r * k, r.g * k, r.b * k);
  }
  ringPool.end();
}

function pushBeam(b, f) {
  const dx = b.x2 - b.x1;
  const dz = b.z2 - b.z1;
  const len = Math.hypot(dx, dz);
  const ang = Math.atan2(-dz, dx);
  beamPool.push((b.x1 + b.x2) / 2, b.y, (b.z1 + b.z2) / 2, 0, ang, 0, len, b.w * 0.6, b.w, b.r * f, b.g * f, b.b * f);
}
