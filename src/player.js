// Player ship: meshes, movement, dash, lives, damage.
import * as THREE from 'three';
import { G } from './state.js';
import { world } from './world.js';
import { input } from './input.js';
import { shipById, SHIPS } from './data/ships.js';
import { trail, burst, ring, shake, flash, vibrate, slowmo } from './effects.js';
import { sfx } from './audio.js';
import { hexToRGB } from './pool.js';

const shipMeshes = {};

function glowMat(hex, emissive = 0.9) {
  const c = new THREE.Color(hex);
  return new THREE.MeshStandardMaterial({
    color: c,
    emissive: c,
    emissiveIntensity: emissive,
    metalness: 0.3,
    roughness: 0.35,
    flatShading: true,
  });
}

// Each ship is built from a few primitive shapes. Nose points toward -Z.
function buildShip(def) {
  const g = new THREE.Group();
  const main = glowMat(def.color, 0.35);
  const dark = new THREE.MeshStandardMaterial({ color: 0x151a33, metalness: 0.6, roughness: 0.4, flatShading: true });
  const white = glowMat('#ffffff', 1.0);
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, s = [1, 1, 1]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.scale.set(...s);
    g.add(m);
    return m;
  };
  switch (def.id) {
    case 'vanguard':
      add(new THREE.ConeGeometry(0.42, 1.6, 4), main, 0, 0, -0.1, -Math.PI / 2, 0, 0);
      add(new THREE.BoxGeometry(1.7, 0.08, 0.5), dark, 0, 0, 0.35);
      add(new THREE.BoxGeometry(0.12, 0.3, 0.55), main, -0.85, 0.1, 0.35);
      add(new THREE.BoxGeometry(0.12, 0.3, 0.55), main, 0.85, 0.1, 0.35);
      add(new THREE.SphereGeometry(0.16, 8, 6), white, 0, 0.18, -0.15);
      break;
    case 'striker':
      add(new THREE.ConeGeometry(0.22, 1.5, 5), main, -0.32, 0, -0.1, -Math.PI / 2);
      add(new THREE.ConeGeometry(0.22, 1.5, 5), main, 0.32, 0, -0.1, -Math.PI / 2);
      add(new THREE.BoxGeometry(0.9, 0.12, 0.6), dark, 0, 0, 0.35);
      add(new THREE.OctahedronGeometry(0.22), white, 0, 0.15, 0.2);
      break;
    case 'warden':
      add(new THREE.CylinderGeometry(0.85, 0.95, 0.25, 6), dark, 0, 0, 0.1);
      add(new THREE.CylinderGeometry(0.6, 0.7, 0.35, 6), main, 0, 0.15, 0.1);
      add(new THREE.ConeGeometry(0.3, 0.7, 6), main, 0, 0.1, -0.75, -Math.PI / 2);
      add(new THREE.SphereGeometry(0.2, 8, 6), white, 0, 0.38, 0.1);
      break;
    case 'tempest':
      add(new THREE.ConeGeometry(0.3, 1.4, 4), main, 0, 0, -0.1, -Math.PI / 2);
      for (const sx of [-1, 1]) {
        add(new THREE.BoxGeometry(1.0, 0.06, 0.22), main, sx * 0.55, 0, 0.0, 0, sx * 0.5, 0);
        add(new THREE.BoxGeometry(1.0, 0.06, 0.22), dark, sx * 0.55, 0, 0.5, 0, -sx * 0.5, 0);
      }
      add(new THREE.IcosahedronGeometry(0.2), white, 0, 0.15, 0.1);
      break;
    case 'phantom':
      add(new THREE.OctahedronGeometry(0.6), main, 0, 0, 0, 0, 0, 0, [0.8, 0.35, 1.6]);
      add(new THREE.BoxGeometry(1.8, 0.05, 0.25), dark, 0, 0, 0.45, 0, 0, 0);
      add(new THREE.SphereGeometry(0.14, 8, 6), white, 0, 0.18, -0.2);
      break;
  }
  // engine glow
  const eng = add(new THREE.SphereGeometry(0.2, 8, 6), glowMat(def.color, 3), 0, 0, 0.75);
  g.userData.engine = eng;
  g.scale.setScalar(1.35);
  g.visible = false;
  return g;
}

export function initPlayer() {
  for (const def of SHIPS) {
    const m = buildShip(def);
    world.scene.add(m);
    shipMeshes[def.id] = m;
  }
  // shield bubble shown while invulnerable
  const bubble = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.15, 1),
    new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.25, wireframe: true, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  bubble.visible = false;
  world.scene.add(bubble);
  G.playerBubble = bubble;
}

export function getShipMesh(id) {
  return shipMeshes[id];
}

export function createPlayer() {
  const def = shipById(G.shipId);
  for (const id in shipMeshes) shipMeshes[id].visible = false;
  G.player = {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    r: 0.5,
    yaw: 0,
    bank: 0,
    lives: def.lives,
    invuln: 1.5,
    dashT: 0,
    dashDX: 0,
    dashDZ: -1,
    faceX: 0,
    faceZ: -1,
    mesh: shipMeshes[def.id],
    rgb: hexToRGB(def.color),
    dead: false,
  };
  G.player.mesh.visible = true;
  return G.player;
}

export function updatePlayer(dt, dtReal) {
  const p = G.player;
  if (p.dead) return;
  const s = G.stats;
  const maxStep = s.speed * dt;

  let mx = 0;
  let mz = 0;
  if (p.dashT > 0) {
    p.dashT -= dt;
    const ds = 34;
    mx = p.dashDX * ds * dt;
    mz = p.dashDZ * ds * dt;
    trail(p.x, p.z, [p.rgb[0] * 2, p.rgb[1] * 2, p.rgb[2] * 2], 1.6, 0.4);
    input.pendX = 0;
    input.pendZ = 0;
  } else {
    // finger displacement first, then keys
    const want = Math.hypot(input.pendX, input.pendZ);
    if (want > 0.0001) {
      // use real-time step so slow-mo does not leave the finger behind too much
      const lim = Math.max(maxStep, s.speed * dtReal * 0.6);
      const f = Math.min(1, lim / want);
      mx = input.pendX * f;
      mz = input.pendZ * f;
      input.pendX -= mx;
      input.pendZ -= mz;
      // drop leftover beyond a short buffer so the ship never drifts after the finger stops
      const left = Math.hypot(input.pendX, input.pendZ);
      if (left > 1.2) {
        input.pendX *= 1.2 / left;
        input.pendZ *= 1.2 / left;
      }
    }
    if (input.joyActive && (input.joyX || input.joyZ)) {
      mx += input.joyX * maxStep;
      mz += input.joyZ * maxStep;
    }
    if (input.keyX || input.keyZ) {
      const l = Math.max(1, Math.hypot(input.keyX, input.keyZ));
      mx += (input.keyX / l) * maxStep;
      mz += (input.keyZ / l) * maxStep;
    }
  }

  // external pull (Void Eye, The Queen)
  if (p.pullX || p.pullZ) {
    mx += p.pullX * dt;
    mz += p.pullZ * dt;
    p.pullX = 0;
    p.pullZ = 0;
  }

  p.x += mx;
  p.z += mz;
  const sp = dt > 0 ? Math.hypot(mx, mz) / dt : 0;
  if (dt > 0) {
    p.vx += (mx / dt - p.vx) * Math.min(1, dt * 10);
    p.vz += (mz / dt - p.vz) * Math.min(1, dt * 10);
  }
  if (sp > 0.5) {
    p.faceX = mx / (sp * dt);
    p.faceZ = mz / (sp * dt);
  }

  // dash
  G.dashCd = Math.max(0, G.dashCd - dt);
  if (input.dashQueued) {
    input.dashQueued = false;
    if (G.dashCd <= 0 && p.dashT <= 0) dash();
  }

  if (p.invuln > 0) p.invuln -= dt;

  // visuals
  const targetYaw = Math.atan2(-p.faceX, -p.faceZ);
  let dy = targetYaw - p.yaw;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  p.yaw += dy * Math.min(1, dt * 12);
  p.bank += (Math.max(-0.7, Math.min(0.7, -dy * 2)) - p.bank) * Math.min(1, dt * 8);
  const m = p.mesh;
  m.position.set(p.x, 0.6 + Math.sin(G.realT * 3) * 0.08, p.z);
  m.rotation.set(0, p.yaw, p.bank, 'YXZ');
  m.visible = !(p.invuln > 0 && p.dashT <= 0 && Math.floor(G.realT * 20) % 2 === 0);
  const eng = m.userData.engine;
  eng.scale.setScalar(0.8 + Math.min(1, sp / 10) * 0.8 + Math.random() * 0.2);

  // engine trail
  const bx = p.x + Math.sin(p.yaw) * 0.8;
  const bz = p.z + Math.cos(p.yaw) * 0.8;
  if (sp > 1) trail(bx, bz, p.rgb, 0.9, 0.3, 0.6);

  const bub = G.playerBubble;
  bub.visible = p.invuln > 0 && p.dashT <= 0;
  if (bub.visible) {
    bub.position.set(p.x, 0.6, p.z);
    bub.rotation.y += dt * 2;
    bub.material.opacity = 0.15 + 0.1 * Math.sin(G.realT * 20);
  }
}

function dash() {
  const p = G.player;
  let dx = p.faceX;
  let dz = p.faceZ;
  const l = Math.hypot(dx, dz) || 1;
  p.dashDX = dx / l;
  p.dashDZ = dz / l;
  p.dashT = 0.2;
  p.invuln = Math.max(p.invuln, 0.35);
  G.dashCd = G.stats.dashCd;
  sfx('dash');
  vibrate(15);
  ring(p.x, p.z, 2.5, 0.3, p.rgb);
}

export function hurtPlayer() {
  const p = G.player;
  if (p.dead || p.invuln > 0 || G.debug.god) return false;
  p.lives -= 1;
  p.invuln = 1.4;
  sfx('hurt');
  shake(0.9);
  flash('rgba(255,40,80,0.45)');
  vibrate(120);
  burst(p.x, p.z, [1, 0.3, 0.4], 26, 9, 1.2);
  ring(p.x, p.z, 6, 0.45, [1, 0.3, 0.4]);
  // knock nearby enemies away for breathing room
  for (const e of G.enemies) {
    const dx = e.x - p.x;
    const dz = e.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 5 && d > 0.01) {
      const k = (5 - d) * (e.heavy ? 1.5 : 5);
      e.kx += (dx / d) * k;
      e.kz += (dz / d) * k;
    }
  }
  G.eShots.length = 0;
  if (p.lives <= 0) {
    p.dead = true;
    p.mesh.visible = false;
    G.playerBubble.visible = false;
    burst(p.x, p.z, p.rgb, 80, 16, 1.8);
    burst(p.x, p.z, [1, 1, 1], 40, 10, 1.2);
    ring(p.x, p.z, 14, 0.9, p.rgb);
    slowmo(1.2, 0.2);
    sfx('bigexplode');
    vibrate([100, 50, 300]);
  }
  return true;
}
