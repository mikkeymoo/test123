// Player weapons, projectiles and their evolutions.
import * as THREE from 'three';
import { G } from './state.js';
import { world } from './world.js';
import { InstPool, hexToRGB } from './pool.js';
import { grid } from './collide.js';
import { damage } from './enemies.js';
import { burst, sparks, bolt, ring, trail } from './effects.js';
import { sfx } from './audio.js';

let boltPool, lancePool, missilePool, bladePool, novaMesh, novaRing;
const C = {
  laser: hexToRGB('#2ef2ff'),
  lance: [0.6, 1, 1],
  missile: hexToRGB('#ff8a3c'),
  blade: hexToRGB('#4dff8a'),
  halo: [1, 0.9, 0.3],
  zap: hexToRGB('#8fb2ff'),
  nova: hexToRGB('#d18bff'),
};

export function initWeapons() {
  const s = world.scene;
  const add = () => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const capsule = new THREE.CapsuleGeometry(0.11, 0.7, 2, 6);
  capsule.rotateX(Math.PI / 2);
  boltPool = new InstPool(s, capsule, add(), 400, { color: true });
  const lance = new THREE.CapsuleGeometry(0.22, 2.2, 2, 6);
  lance.rotateX(Math.PI / 2);
  lancePool = new InstPool(s, lance, add(), 120, { color: true });
  const mgeo = new THREE.ConeGeometry(0.16, 0.6, 5);
  mgeo.rotateX(-Math.PI / 2);
  missilePool = new InstPool(s, mgeo, add(), 160, { color: true });
  const blade = new THREE.ConeGeometry(0.28, 1.0, 3);
  blade.rotateZ(Math.PI / 2);
  bladePool = new InstPool(s, blade, add(), 16, { color: true });

  const ng = new THREE.CircleGeometry(1, 48);
  ng.rotateX(-Math.PI / 2);
  novaMesh = new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ color: 0x9a4dff, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  novaMesh.visible = false;
  s.add(novaMesh);
  const rg = new THREE.RingGeometry(0.94, 1, 64);
  rg.rotateX(-Math.PI / 2);
  novaRing = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xd18bff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  novaRing.visible = false;
  s.add(novaRing);
}

export function hideWeaponFx() {
  if (novaMesh) novaMesh.visible = false;
  if (novaRing) novaRing.visible = false;
}

// ---------- targeting helpers ----------
function allTargets() {
  return G.boss ? G.boss.parts : null;
}

export function nearestTarget(x, z, maxR = 30, exclude = null) {
  let best = null;
  let bd = maxR * maxR;
  for (const e of G.enemies) {
    if (e.dead || (exclude && exclude.has(e))) continue;
    const dx = e.x - x;
    const dz = e.z - z;
    const d = dx * dx + dz * dz;
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  const parts = allTargets();
  if (parts) {
    for (const t of parts) {
      if (t.dead || (exclude && exclude.has(t))) continue;
      const dx = t.x - x;
      const dz = t.z - z;
      const d = Math.max(0, Math.hypot(dx, dz) - t.r) ** 2;
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
  }
  return best;
}

function randomNearTarget(x, z, maxR = 18) {
  const near = grid.query(x, z, maxR);
  const cands = [];
  for (const e of near) if (!e.dead && Math.hypot(e.x - x, e.z - z) < maxR) cands.push(e);
  const parts = allTargets();
  if (parts) for (const t of parts) if (!t.dead) cands.push(t, t);
  if (!cands.length) return null;
  return cands[(Math.random() * cands.length) | 0];
}

// Calls fn(target) for every enemy or boss part overlapping circle (x, z, r).
function forEachInCircle(x, z, r, fn) {
  const near = grid.query(x, z, r + 1.6);
  for (let i = 0; i < near.length; i++) {
    const e = near[i];
    if (e.dead) continue;
    const dx = e.x - x;
    const dz = e.z - z;
    const m = r + e.r;
    if (dx * dx + dz * dz < m * m) fn(e, dx, dz);
  }
  const parts = allTargets();
  if (parts) {
    for (const t of parts) {
      if (t.dead) continue;
      const dx = t.x - x;
      const dz = t.z - z;
      const m = r + t.r;
      if (dx * dx + dz * dz < m * m) fn(t, dx, dz);
    }
  }
}

// ---------- weapon behaviors ----------
const LASER = {
  cd: [0.5, 0.46, 0.42, 0.36, 0.32],
  shots: [1, 2, 2, 3, 4],
  dmg: [9, 10, 13, 14, 16],
  pierce: [0, 0, 1, 1, 2],
};
const MISSILE = {
  cd: [1.7, 1.55, 1.45, 1.3, 1.1],
  count: [1, 2, 2, 3, 4],
  dmg: [20, 22, 28, 30, 34],
  blast: [1.9, 2.0, 2.4, 2.5, 2.6],
};
const BLADE = {
  count: [2, 3, 3, 4, 5],
  radius: [2.3, 2.4, 2.8, 2.9, 3.0],
  dmg: [10, 12, 15, 17, 21],
  spin: [3.0, 3.1, 3.2, 3.8, 4.0],
};
const ZAP = {
  cd: [1.5, 1.4, 1.15, 1.05, 0.95],
  chains: [2, 3, 3, 4, 6],
  dmg: [16, 18, 23, 25, 30],
};
const NOVA = {
  radius: [2.5, 2.9, 3.0, 3.4, 3.5],
  tick: [0.55, 0.55, 0.45, 0.45, 0.38],
  dmg: [6, 7, 10, 11, 14],
};

export function updateWeapons(dt) {
  const p = G.player;
  if (p.dead) return;
  const st = G.stats;
  novaMesh.visible = false;
  novaRing.visible = false;
  for (const w of G.weapons) {
    const L = w.level - 1;
    w.timer -= dt;
    switch (w.id) {
      case 'laser': {
        if (w.timer > 0) break;
        const tgt = nearestTarget(p.x, p.z, 22);
        if (!tgt) {
          w.timer = 0.1;
          break;
        }
        let ax = tgt.x - p.x;
        let az = tgt.z - p.z;
        const base = Math.atan2(az, ax);
        if (w.evolved) {
          w.timer = 0.26 * st.rate;
          for (let i = 0; i < 3; i++) {
            const a = base + (i - 1) * 0.14;
            G.pBullets.push({ kind: 'lance', x: p.x, z: p.z, vx: Math.cos(a) * 36, vz: Math.sin(a) * 36, life: 1.0, dmg: 34 * st.dmg, r: 0.45, pierce: 999, hits: [] });
          }
        } else {
          w.timer = LASER.cd[L] * st.rate;
          const n = LASER.shots[L];
          for (let i = 0; i < n; i++) {
            const a = base + (i - (n - 1) / 2) * 0.13;
            G.pBullets.push({ kind: 'bolt', x: p.x, z: p.z, vx: Math.cos(a) * 26, vz: Math.sin(a) * 26, life: 0.9, dmg: LASER.dmg[L] * st.dmg, r: 0.28, pierce: LASER.pierce[L], hits: [] });
          }
        }
        // muzzle flash
        sparks(p.x + Math.cos(base) * 0.9, p.z + Math.sin(base) * 0.9, w.evolved ? C.lance : C.laser, 2, 4);
        sfx('shoot');
        break;
      }
      case 'missiles': {
        if (w.timer > 0) break;
        w.timer = (w.evolved ? 1.0 : MISSILE.cd[L]) * st.rate;
        const n = w.evolved ? 5 : MISSILE.count[L];
        for (let i = 0; i < n; i++) {
          const a = Math.atan2(p.faceZ, p.faceX) + Math.PI + (i - (n - 1) / 2) * 0.5 + (Math.random() - 0.5) * 0.3;
          G.pBullets.push({
            kind: 'missile', x: p.x, z: p.z,
            vx: Math.cos(a) * 9, vz: Math.sin(a) * 9,
            life: 3, dmg: (w.evolved ? 40 : MISSILE.dmg[L]) * st.dmg,
            r: 0.35, blast: (w.evolved ? 2.8 : MISSILE.blast[L]) * st.area,
            target: randomNearTarget(p.x, p.z), cluster: w.evolved, speed: 15, hits: [],
          });
        }
        sfx('missile');
        break;
      }
      case 'blades': {
        const evo = w.evolved;
        const n = evo ? 8 : BLADE.count[L];
        const baseR = (evo ? 3.8 : BLADE.radius[L]) * st.area;
        const rad = evo ? baseR + Math.sin(G.t * 2.5) * 1.2 : baseR;
        const spin = evo ? 5 : BLADE.spin[L];
        const dmg = (evo ? 30 : BLADE.dmg[L]) * st.dmg;
        w.angle = (w.angle || 0) + spin * dt;
        w.pos = w.pos || [];
        w.pos.length = 0;
        for (let i = 0; i < n; i++) {
          const a = w.angle + (i / n) * Math.PI * 2;
          const bx = p.x + Math.cos(a) * rad;
          const bz = p.z + Math.sin(a) * rad;
          w.pos.push(bx, bz, a);
          forEachInCircle(bx, bz, evo ? 0.75 : 0.55, (e, dx, dz) => {
            if (e.bladeT > G.t) return;
            e.bladeT = G.t + 0.33;
            const d = Math.hypot(dx, dz) || 1;
            damage(e, dmg, dx / d, dz / d, 6);
            sparks(bx, bz, evo ? C.halo : C.blade, 3, 6);
            sfx('blade');
          });
        }
        break;
      }
      case 'lightning': {
        if (w.timer > 0) break;
        const evo = w.evolved;
        const first = nearestTarget(p.x, p.z, 13);
        if (!first) {
          w.timer = 0.15;
          break;
        }
        w.timer = (evo ? 0.4 : ZAP.cd[L]) * st.cd;
        const chains = evo ? 7 : ZAP.chains[L];
        const dmg = (evo ? 30 : ZAP.dmg[L]) * st.dmg;
        const starts = evo ? [first, randomNearTarget(p.x, p.z, 13)].filter(Boolean) : [first];
        for (const s of starts) {
          const hit = new Set();
          let cur = s;
          let fx = p.x;
          let fz = p.z;
          for (let j = 0; j <= chains && cur; j++) {
            bolt(fx, fz, cur.x, cur.z, evo ? [0.9, 0.95, 1.6] : C.zap, evo ? 0.18 : 0.13);
            hit.add(cur);
            sparks(cur.x, cur.z, C.zap, 3, 5);
            damage(cur, dmg, 0, 0, 0);
            fx = cur.x;
            fz = cur.z;
            cur = nearestTarget(fx, fz, 5, hit);
          }
        }
        sfx('zap');
        break;
      }
      case 'nova': {
        const evo = w.evolved;
        const rad = (evo ? 5.2 : NOVA.radius[L]) * st.area;
        const tick = (evo ? 0.3 : NOVA.tick[L]) * st.cd;
        const dmg = (evo ? 22 : NOVA.dmg[L]) * st.dmg;
        novaMesh.visible = true;
        novaRing.visible = true;
        const pulse = 1 + Math.sin(G.realT * 6) * 0.03;
        novaMesh.position.set(p.x, 0.15, p.z);
        novaMesh.scale.setScalar(rad * pulse);
        novaRing.position.set(p.x, 0.18, p.z);
        novaRing.scale.setScalar(rad * pulse);
        novaMesh.material.color.set(evo ? 0x5a1dff : 0x9a4dff);
        novaMesh.material.opacity = evo ? 0.22 : 0.12;
        if (evo) {
          forEachInCircle(p.x, p.z, rad, (e) => {
            if (!e.isPart) e.slowT = G.t + 0.1;
          });
          if (Math.random() < 0.5) {
            const a = Math.random() * Math.PI * 2;
            trail(p.x + Math.cos(a) * rad, p.z + Math.sin(a) * rad, [0.6, 0.3, 1.4], 0.9, 0.5, 0.3);
          }
        }
        if (w.timer > 0) break;
        w.timer = tick;
        let any = false;
        forEachInCircle(p.x, p.z, rad, (e, dx, dz) => {
          const d = Math.hypot(dx, dz) || 1;
          damage(e, dmg, dx / d, dz / d, evo ? 0 : 2);
          any = true;
        });
        if (any) ring(p.x, p.z, rad, 0.25, C.nova, rad * 0.6);
        break;
      }
    }
  }
}

export function updateProjectiles(dt) {
  const list = G.pBullets;
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i];
    b.life -= dt;
    let dead = b.life <= 0;
    if (b.kind === 'missile' || b.kind === 'mini') {
      if (!b.target || b.target.dead) b.target = nearestTarget(b.x, b.z, 16);
      const sp = b.speed;
      if (b.target) {
        const dx = b.target.x - b.x;
        const dz = b.target.z - b.z;
        const d = Math.hypot(dx, dz) || 1;
        const k = Math.min(1, dt * 5);
        b.vx += ((dx / d) * sp - b.vx) * k;
        b.vz += ((dz / d) * sp - b.vz) * k;
      }
      const v = Math.hypot(b.vx, b.vz) || 1;
      b.vx = (b.vx / v) * Math.min(sp, v + 30 * dt);
      b.vz = (b.vz / v) * Math.min(sp, v + 30 * dt);
      if (Math.random() < 0.7) trail(b.x, b.z, [1.2, 0.5, 0.15], 0.6, 0.25, 0.6);
    }
    b.x += b.vx * dt;
    b.z += b.vz * dt;

    if (!dead) {
      if (b.kind === 'missile' || b.kind === 'mini') {
        let boom = dead;
        forEachInCircle(b.x, b.z, b.r, () => {
          boom = true;
        });
        if (boom || b.life <= 0) {
          explode(b);
          dead = true;
        }
      } else {
        forEachInCircle(b.x, b.z, b.r, (e) => {
          if (dead || b.hits.includes(e.id ?? e)) return;
          const v = Math.hypot(b.vx, b.vz) || 1;
          damage(e, b.dmg, b.vx / v, b.vz / v, 5);
          sparks(b.x, b.z, b.kind === 'lance' ? C.lance : C.laser, 2, 5);
          b.hits.push(e.id ?? e);
          if (b.hits.length > b.pierce) dead = true;
        });
      }
    } else if (b.kind === 'missile' || b.kind === 'mini') {
      explode(b);
    }
    if (dead) {
      list[i] = list[list.length - 1];
      list.pop();
    }
  }
}

function explode(b) {
  const r = b.blast;
  burst(b.x, b.z, C.missile, b.kind === 'mini' ? 6 : 12, 7, 1);
  ring(b.x, b.z, r, 0.25, C.missile);
  forEachInCircle(b.x, b.z, r, (e, dx, dz) => {
    const d = Math.hypot(dx, dz) || 1;
    damage(e, b.dmg, dx / d, dz / d, 7);
  });
  sfx('explode');
  if (b.cluster) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.random();
      G.pBullets.push({
        kind: 'mini', x: b.x, z: b.z, vx: Math.cos(a) * 10, vz: Math.sin(a) * 10,
        life: 1.4, dmg: b.dmg * 0.4, r: 0.25, blast: r * 0.6, target: null, cluster: false, speed: 18, hits: [],
      });
    }
  }
}

export function renderWeapons() {
  boltPool.begin();
  lancePool.begin();
  missilePool.begin();
  for (const b of G.pBullets) {
    const yaw = Math.atan2(-b.vx, -b.vz);
    if (b.kind === 'bolt') boltPool.push(b.x, 0.6, b.z, 0, yaw, 0, 1, 1, 1, C.laser[0] * 2.5, C.laser[1] * 2.5, C.laser[2] * 2.5);
    else if (b.kind === 'lance') lancePool.push(b.x, 0.6, b.z, 0, yaw, 0, 1, 1, 1, 1.6, 2.6, 2.8);
    else missilePool.push(b.x, 0.6, b.z, 0, yaw, 0, b.kind === 'mini' ? 0.7 : 1, 1, b.kind === 'mini' ? 0.7 : 1, 2.6, 1.1, 0.4);
  }
  boltPool.end();
  lancePool.end();
  missilePool.end();

  bladePool.begin();
  if (G.player && !G.player.dead) {
    for (const w of G.weapons) {
      if (w.id !== 'blades' || !w.pos) continue;
      const c = w.evolved ? [2.6, 2.2, 0.6] : [0.6, 2.6, 1.2];
      const s = w.evolved ? 1.4 : 1;
      for (let i = 0; i < w.pos.length; i += 3) {
        bladePool.push(w.pos[i], 0.6, w.pos[i + 1], 0, -w.pos[i + 2] + G.realT * 14, 0, s, s, s, c[0], c[1], c[2]);
      }
    }
  }
  bladePool.end();
}
