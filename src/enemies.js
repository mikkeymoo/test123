// Swarm enemies, enemy shots, XP gems, pickups, damage and kills.
import * as THREE from 'three';
import { G, xpForLevel } from './state.js';
import { world, spawnPoint } from './world.js';
import { InstPool, hexToRGB } from './pool.js';
import { grid } from './collide.js';
import { burst, sparks, drawBeam, ring, shake, vibrate, slowmo, particle } from './effects.js';
import { sfx } from './audio.js';
import { hurtPlayer } from './player.js';
import { saveData } from './save.js';

export const ENEMY_CAP = 450;

export const TYPES = {
  drone:    { hp: 7,  speed: 4.3, r: 0.45, xp: 1, score: 10, color: '#ff2bd6', spin: 3 },
  brute:    { hp: 70, speed: 2.3, r: 1.05, xp: 5, score: 60, color: '#ff7a1a', spin: 0.8, heavy: true },
  splitter: { hp: 20, speed: 3.3, r: 0.7, xp: 2, score: 25, color: '#39ff6a', spin: 1.6 },
  dasher:   { hp: 16, speed: 3.5, r: 0.6, xp: 2, score: 30, color: '#ffe14d', spin: 0 },
  spitter:  { hp: 18, speed: 3.0, r: 0.65, xp: 2, score: 30, color: '#9d5cff', spin: 1.2 },
};
for (const k in TYPES) TYPES[k].rgb = hexToRGB(TYPES[k].color);

const pools = {};
let shotPool, gemPool, pickupPool, glowPool;
const GOLD = [1, 0.75, 0.2];

function mat(hex, emissive) {
  const c = new THREE.Color(hex);
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: c,
    emissiveIntensity: emissive * 0.8,
    metalness: 0.35,
    roughness: 0.35,
    flatShading: true,
  });
}

export function initEnemies() {
  const s = world.scene;
  pools.drone = new InstPool(s, new THREE.OctahedronGeometry(0.5, 0), mat('#ff2bd6', 0.55), 520, { color: true });
  pools.brute = new InstPool(s, new THREE.IcosahedronGeometry(1.0, 0), mat('#ff7a1a', 0.45), 160, { color: true });
  pools.splitter = new InstPool(s, new THREE.BoxGeometry(1, 1, 1), mat('#39ff6a', 0.5), 200, { color: true });
  const cone = new THREE.ConeGeometry(0.5, 1.4, 4);
  cone.rotateX(-Math.PI / 2);
  pools.dasher = new InstPool(s, cone, mat('#ffe14d', 0.5), 160, { color: true });
  pools.spitter = new InstPool(s, new THREE.TorusGeometry(0.5, 0.2, 6, 10), mat('#9d5cff', 0.55), 160, { color: true });

  const add = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  shotPool = new InstPool(s, new THREE.IcosahedronGeometry(0.32, 0), add, 400, { color: true });
  gemPool = new InstPool(s, new THREE.OctahedronGeometry(0.26, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 500, { color: true });
  // soft neon pool of light under each object, grounds it on the grid
  const gc = document.createElement('canvas');
  gc.width = gc.height = 64;
  const g2 = gc.getContext('2d');
  const grd = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = grd;
  g2.fillRect(0, 0, 64, 64);
  const glowTex = new THREE.CanvasTexture(gc);
  const glowGeo = new THREE.PlaneGeometry(1, 1);
  glowGeo.rotateX(-Math.PI / 2);
  glowPool = new InstPool(s, glowGeo, new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 700, { color: true });
  glowPool.mesh.renderOrder = -0.5;
  pickupPool = new InstPool(s, new THREE.TorusKnotGeometry(0.35, 0.12, 32, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 20, { color: true });
}

export function spawnEnemy(type, x, z, opts = {}) {
  if (G.enemies.length >= ENEMY_CAP && !opts.force) return null;
  const T = TYPES[type];
  const d = G.diff;
  const elite = !!opts.elite;
  const hp = T.hp * (d ? d.hp : 1) * (elite ? 4 : 1) * (opts.hpMul || 1);
  const e = {
    id: G.nextId++,
    type,
    x, z,
    vx: 0, vz: 0,
    kx: 0, kz: 0,
    hp, maxHp: hp,
    r: T.r * (elite ? 1.5 : 1),
    speed: T.speed * (d ? d.speed : 1) * (0.9 + Math.random() * 0.2) * (opts.speedMul || 1),
    flash: 0,
    rot: Math.random() * 6,
    elite,
    heavy: !!T.heavy || elite,
    state: 0,
    timer: Math.random() * 2,
    ax: 0, az: 0,
    bladeT: 0,
    slowT: 0,
    dead: false,
    noXp: !!opts.noXp,
    spawnT: 0.35,
  };
  G.enemies.push(e);
  return e;
}

export function enemyShot(x, z, vx, vz, r = 0.32, life = 5, color = [1, 0.25, 0.45]) {
  if (G.eShots.length > 380) return;
  G.eShots.push({ x, z, vx, vz, r, life, c: color });
}

// ---- damage and death ----
export function damage(t, dmg, kx = 0, kz = 0, kb = 0) {
  if (t.dead) return;
  if (t.isPart) {
    t.boss.damage(t, dmg);
    sparks(t.x, t.z, [1, 0.8, 0.5], 2, 6);
    return;
  }
  t.hp -= dmg;
  t.flash = 0.08;
  if (kb && !t.heavy) {
    t.kx += kx * kb;
    t.kz += kz * kb;
  } else if (kb) {
    t.kx += kx * kb * 0.2;
    t.kz += kz * kb * 0.2;
  }
  if (t.hp <= 0) killEnemy(t);
  else sfx('hit');
}

export function killEnemy(e, silent = false) {
  if (e.dead) return;
  e.dead = true;
  const T = TYPES[e.type];
  const rgb = e.elite ? GOLD : T.rgb;
  burst(e.x, e.z, rgb, e.type === 'brute' || e.elite ? 22 : 10, e.type === 'brute' ? 9 : 7, e.type === 'brute' ? 1.4 : 1);
  // bright core flash
  particle(e.x, 0.6, e.z, 0, 0, 0, 0.12, e.r * 7, rgb[0] * 2.5 + 0.8, rgb[1] * 2.5 + 0.8, rgb[2] * 2.5 + 0.8, 0);
  if (e.elite || e.type === 'brute') ring(e.x, e.z, 3.5, 0.35, rgb);
  if (!silent) sfx('explode');
  G.kills++;
  saveData.kills++;
  G.combo++;
  G.comboT = 2;
  if (G.combo > G.bestCombo) G.bestCombo = G.combo;
  const mult = comboMult();
  G.score += Math.round(T.score * (e.elite ? 5 : 1) * mult * (G.mode === 'hard' ? 1.5 : 1));
  G.bomb = Math.min(100, G.bomb + 0.55 * G.stats.bombRate * (e.elite ? 4 : 1));
  if (!e.noXp) dropGem(e.x, e.z, T.xp * (e.elite ? 5 : 1));
  if (e.elite && Math.random() < 0.3) G.pickups.push({ kind: 'heal', x: e.x, z: e.z, t: 0 });
  else if (G.t > 120 && Math.random() < 0.0009) G.pickups.push({ kind: 'heal', x: e.x, z: e.z, t: 0 });
  else if (Math.random() < 0.0015) G.pickups.push({ kind: 'vacuum', x: e.x, z: e.z, t: 0 });
  if (e.type === 'splitter') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.random();
      const c = spawnEnemy('drone', e.x + Math.cos(a) * 0.6, e.z + Math.sin(a) * 0.6, { force: true, hpMul: 0.6 });
      if (c) {
        c.kx = Math.cos(a) * 6;
        c.kz = Math.sin(a) * 6;
      }
    }
  }
}

export function comboMult() {
  return 1 + Math.min(G.combo, 200) / 50;
}

export function dropGem(x, z, value) {
  if (G.gems.length > 420) {
    // merge into a random existing gem instead of growing forever
    const g = G.gems[(Math.random() * G.gems.length) | 0];
    g.v += value;
    return;
  }
  G.gems.push({ x: x + (Math.random() - 0.5) * 0.4, z: z + (Math.random() - 0.5) * 0.4, v: value, pull: false, vx: 0, vz: 0 });
}

export function vacuumGems() {
  for (const g of G.gems) g.pull = true;
}

// ---- per-frame update ----
export function updateEnemies(dt) {
  const p = G.player;
  const list = G.enemies;
  const time = G.t;

  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead) continue;
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist;
    const nz = dz / dist;
    let spd = e.speed * (e.slowT > time ? 0.5 : 1);
    let tvx = nx * spd;
    let tvz = nz * spd;

    if (e.type === 'dasher') {
      // 0 chase, 1 wind-up, 2 dash, 3 recover
      e.timer -= dt;
      if (e.state === 0 && dist < 10 && e.timer <= 0) {
        e.state = 1;
        e.timer = 0.75;
        e.ax = nx;
        e.az = nz;
      } else if (e.state === 1) {
        tvx = 0;
        tvz = 0;
        const k = 1 - e.timer / 0.75;
        drawBeam(e.x, e.z, e.x + e.ax * 14, e.z + e.az * 14, 0.18 + k * 0.25, TYPES.dasher.rgb, 0.25 + k * 0.6, 0.15);
        if (e.timer <= 0) {
          e.state = 2;
          e.timer = 0.5;
        }
      } else if (e.state === 2) {
        tvx = e.ax * 20;
        tvz = e.az * 20;
        e.vx = tvx;
        e.vz = tvz;
        if (e.timer <= 0) {
          e.state = 3;
          e.timer = 0.7;
        }
      } else if (e.state === 3) {
        tvx *= 0.2;
        tvz *= 0.2;
        if (e.timer <= 0) {
          e.state = 0;
          e.timer = 1.2 + Math.random();
        }
      }
    } else if (e.type === 'spitter') {
      if (dist < 7) {
        tvx = -nx * spd;
        tvz = -nz * spd;
      } else if (dist < 11) {
        // strafe
        tvx = -nz * spd * 0.7;
        tvz = nx * spd * 0.7;
      }
      e.timer -= dt;
      if (e.timer <= 0 && dist < 16) {
        e.timer = 2.4 + Math.random() * 0.8;
        const s = 7.5;
        enemyShot(e.x, e.z, nx * s, nz * s, 0.32, 4, [0.7, 0.35, 1]);
      }
    }

    // steer (dash state sets velocity directly)
    if (!(e.type === 'dasher' && e.state === 2)) {
      const k = Math.min(1, dt * 5);
      e.vx += (tvx - e.vx) * k;
      e.vz += (tvz - e.vz) * k;
    }
    // knockback decays fast
    const kd = Math.max(0, 1 - dt * 7);
    e.kx *= kd;
    e.kz *= kd;
    e.x += (e.vx + e.kx) * dt;
    e.z += (e.vz + e.kz) * dt;
    e.rot += dt * TYPES[e.type].spin;
    if (e.flash > 0) e.flash -= dt;
    if (e.spawnT > 0) e.spawnT -= dt;

    // relocate stragglers far behind the player
    if (dist > 55) {
      const sp = spawnPoint(p.x, p.z, 3);
      e.x = sp.x;
      e.z = sp.z;
      e.kx = e.kz = 0;
    }
  }

  // separation using the grid, then player contact
  grid.build(list, p.x, p.z);
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead) continue;
    const near = grid.query(e.x, e.z, e.r + 1.1);
    let pushX = 0;
    let pushZ = 0;
    let cnt = 0;
    for (let j = 0; j < near.length && cnt < 8; j++) {
      const o = near[j];
      if (o === e || o.dead) continue;
      const dx = e.x - o.x;
      const dz = e.z - o.z;
      const min = e.r + o.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (min - d) / d;
        const wt = o.heavy && !e.heavy ? 0.9 : 0.5;
        pushX += dx * push * wt;
        pushZ += dz * push * wt;
        cnt++;
      }
    }
    e.x += pushX * Math.min(1, dt * 12);
    e.z += pushZ * Math.min(1, dt * 12);

    if (!p.dead) {
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const min = e.r + p.r * 0.8;
      if (dx * dx + dz * dz < min * min) hurtPlayer();
    }
  }

  // enemy shots
  const shots = G.eShots;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.life -= dt;
    let gone = s.life <= 0;
    if (!gone && !p.dead) {
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      const min = s.r + p.r * 0.7;
      if (dx * dx + dz * dz < min * min) {
        // a hit clears every enemy shot, so stop walking the emptied list
        if (hurtPlayer()) break;
        if (p.invuln > 0) gone = true;
      }
    }
    if (gone) {
      shots[i] = shots[shots.length - 1];
      shots.pop();
    }
  }

  updateGems(dt);
  updatePickups(dt);
}

function updateGems(dt) {
  const p = G.player;
  const mag = G.stats.magnet;
  const gems = G.gems;
  for (let i = gems.length - 1; i >= 0; i--) {
    const g = gems[i];
    const dx = p.x - g.x;
    const dz = p.z - g.z;
    const d = Math.hypot(dx, dz) || 0.001;
    // gems left far behind fly back so a long kite does not cost a level
    if (!g.pull && (d < mag || d > 38)) g.pull = true;
    if (g.pull && !p.dead) {
      const acc = d > 20 ? 140 : 60;
      g.vx += (dx / d) * acc * dt;
      g.vz += (dz / d) * acc * dt;
      const sp = Math.hypot(g.vx, g.vz);
      const max = d > 20 ? 60 : 30;
      if (sp > max) {
        g.vx *= max / sp;
        g.vz *= max / sp;
      }
      g.x += g.vx * dt;
      g.z += g.vz * dt;
      if (d < 0.8) {
        G.xp += g.v * G.stats.xp;
        sfx('gem');
        gems[i] = gems[gems.length - 1];
        gems.pop();
      }
    }
  }
  while (G.xp >= G.xpNext) {
    G.xp -= G.xpNext;
    G.level++;
    G.pendingLevels++;
    G.xpNext = xpForLevel(G.level);
  }
}

function updatePickups(dt) {
  const p = G.player;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const k = G.pickups[i];
    k.t += dt;
    const d = Math.hypot(p.x - k.x, p.z - k.z);
    if (d < 1.6 && !p.dead) {
      if (k.kind === 'heal') {
        p.lives = Math.min(G.stats.maxLives, p.lives + 1);
        sfx('heal');
        ring(p.x, p.z, 4, 0.4, [1, 0.4, 0.5]);
      } else {
        vacuumGems();
        sfx('levelup');
        ring(p.x, p.z, 20, 0.7, [0.3, 1, 0.9]);
      }
      vibrate(30);
      G.pickups.splice(i, 1);
    } else if (k.t > 30) {
      G.pickups.splice(i, 1);
    }
  }
}

// remove dead enemies in place
export function compactEnemies() {
  const list = G.enemies;
  let w = 0;
  for (let i = 0; i < list.length; i++) if (!list[i].dead) list[w++] = list[i];
  list.length = w;
}

export function renderEnemies() {
  for (const k in pools) pools[k].begin();
  glowPool.begin();
  const t = G.realT;
  const pl = G.player;
  if (pl && !pl.dead && pl.mesh.visible) glowPool.push(pl.x, 0.03, pl.z, 0, 0, 0, 4.5, 1, 4.5, pl.rgb[0] * 0.5, pl.rgb[1] * 0.5, pl.rgb[2] * 0.5);
  if (G.boss) {
    for (const pt of G.boss.parts) {
      if (pt.dead) continue;
      const c = G.boss.rgb;
      glowPool.push(pt.x, 0.03, pt.z, 0, 0, 0, pt.r * 4.5, 1, pt.r * 4.5, c[0] * 0.45, c[1] * 0.45, c[2] * 0.45);
    }
  }
  for (const e of G.enemies) {
    if (e.dead) continue;
    const T = TYPES[e.type];
    const pool = pools[e.type];
    const sc = e.r / T.r * (e.elite ? 1 : 1);
    // tint the white material with the type color; brighten on hit
    let r = T.rgb[0];
    let g = T.rgb[1];
    let b = T.rgb[2];
    if (e.flash > 0) {
      r = g = b = 4;
    } else if (e.elite) {
      r = 2.2; g = 1.6; b = 0.4;
    } else if (e.type === 'dasher' && e.state === 1) {
      const k = 1.4 + Math.sin(t * 40) * 0.8;
      r *= k; g *= k; b *= k;
    }
    let ry = e.rot;
    let rx = e.rot * 0.7;
    let sy = sc;
    if (e.type === 'dasher') {
      ry = Math.atan2(-(e.state >= 1 ? e.ax : e.vx), -(e.state >= 1 ? e.az : e.vz));
      rx = 0;
    } else if (e.type === 'spitter') {
      rx = Math.PI / 2;
    } else if (e.type === 'drone') {
      sy = sc * (1 + Math.sin(t * 8 + e.id) * 0.15);
    }
    const pop = e.spawnT > 0 ? 1 - Math.pow(e.spawnT / 0.35, 2) : 1;
    pool.push(e.x, 0.6 + (e.type === 'brute' ? 0.4 : 0), e.z, rx, ry, 0, sc * pop, sy * pop, sc * pop, r, g, b);
    const gr = e.r * 3.6;
    const gk = e.elite ? 0.4 : 0.22;
    const tc = e.elite ? GOLD : T.rgb;
    glowPool.push(e.x, 0.03, e.z, 0, 0, 0, gr, 1, gr, tc[0] * gk, tc[1] * gk, tc[2] * gk);
  }
  for (const k in pools) pools[k].end();

  shotPool.begin();
  for (const s of G.eShots) {
    const pulse = 1.6 + Math.sin(t * 20 + s.x) * 0.5;
    const sc = s.r / 0.32;
    shotPool.push(s.x, 0.6, s.z, t * 3, t * 4, 0, sc, sc, sc, s.c[0] * pulse, s.c[1] * pulse, s.c[2] * pulse);
    glowPool.push(s.x, 0.03, s.z, 0, 0, 0, 2.2 * sc, 1, 2.2 * sc, s.c[0] * 0.3, s.c[1] * 0.3, s.c[2] * 0.3);
  }
  shotPool.end();
  glowPool.end();

  gemPool.begin();
  for (const g of G.gems) {
    const big = g.v >= 10;
    const mid = g.v >= 3;
    const s = big ? 1.8 : mid ? 1.3 : 1;
    const c = big ? [2.4, 1.8, 0.3] : mid ? [0.4, 2.2, 0.8] : [0.3, 1.6, 2.4];
    gemPool.push(g.x, 0.45 + Math.sin(t * 4 + g.x) * 0.1, g.z, 0, t * 3 + g.z, 0, s, s * 1.3, s, c[0], c[1], c[2]);
  }
  gemPool.end();

  pickupPool.begin();
  for (const k of G.pickups) {
    const c = k.kind === 'heal' ? [2.5, 0.5, 0.7] : [0.4, 2.5, 2];
    const s = 1 + Math.sin(t * 6) * 0.15;
    pickupPool.push(k.x, 0.8, k.z, t * 2, t * 3, 0, s, s, s, c[0], c[1], c[2]);
  }
  pickupPool.end();
}

export function clearSwarm(byBomb = false) {
  let n = 0;
  for (const e of G.enemies) {
    if (e.dead) continue;
    killEnemy(e, true);
    n++;
  }
  if (n > 0 && byBomb) {
    shake(1.2);
    vibrate([60, 30, 120]);
    if (n > 25) slowmo(0.6, 0.3);
  }
  return n;
}
