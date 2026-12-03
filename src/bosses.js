// Five bosses. Each boss exposes `parts` (hittable circles), update(), damage().
import * as THREE from 'three';
import { G } from './state.js';
import { world } from './world.js';
import { spawnEnemy, enemyShot, dropGem, vacuumGems } from './enemies.js';
import { hurtPlayer } from './player.js';
import { burst, ring, drawBeam, shake, slowmo, vibrate, flash } from './effects.js';
import { sfx } from './audio.js';
import { hexToRGB } from './pool.js';
import { toast } from './ui.js';
import { saveData, checkUnlocks, persist } from './save.js';

export const BOSS_DEFS = [
  { name: 'Hive Mother', hp: 1300, score: 2000, color: '#ff2bd6' },
  { name: 'Prism Warden', hp: 2800, score: 4000, color: '#7ff9ff' },
  { name: 'Coil Serpent', hp: 4600, score: 6000, color: '#39ff6a' },
  { name: 'Void Eye', hp: 7000, score: 8000, color: '#9d5cff' },
  { name: 'The Queen', hp: 14000, score: 15000, color: '#ffd34d' },
];

function glow(hex, e = 0.8) {
  const c = new THREE.Color(hex);
  return new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, metalness: 0.4, roughness: 0.3, flatShading: true });
}
const DARK = new THREE.MeshStandardMaterial({ color: 0x14102a, metalness: 0.7, roughness: 0.35, flatShading: true });

function part(boss, r, extra = {}) {
  return { x: 0, z: 0, r, isPart: true, boss, dead: false, bladeT: 0, slowT: 0, ...extra };
}

function ringBurst(x, z, n, speed, offset = 0, gap = 0, color = [1, 0.3, 0.5], r = 0.36) {
  for (let i = 0; i < n; i++) {
    if (i < gap) continue;
    const a = offset + (i / n) * Math.PI * 2;
    enemyShot(x + Math.cos(a) * 1.5, z + Math.sin(a) * 1.5, Math.cos(a) * speed, Math.sin(a) * speed, r, 7, color);
  }
}

function distToSeg(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const l2 = dx * dx + dz * dz || 1;
  let t = ((px - x1) * dx + (pz - z1) * dz) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
}

// Rotating laser beams: charge (telegraph) -> fire -> rest, flips direction each cycle.
class Lasers {
  constructor(n, len, rgb, { charge = 1.3, fire = 4.5, rest = 2.0, speed = 0.6, always = false } = {}) {
    Object.assign(this, { n, len, rgb, charge, fire, rest, speed, always });
    this.state = 0;
    this.t = charge;
    this.angle = Math.random() * Math.PI;
    this.dir = 1;
    this.onRest = null;
  }
  update(dt, x, z) {
    this.t -= dt;
    if (this.t <= 0) {
      if (this.state === 0) {
        this.state = 1;
        this.t = this.fire;
        shake(0.4);
      } else if (this.state === 1 && !this.always) {
        this.state = 2;
        this.t = this.rest;
        if (this.onRest) this.onRest();
      } else if (this.state === 2) {
        this.state = 0;
        this.t = this.charge;
        this.dir *= -1;
      } else {
        this.t = 999;
      }
    }
    if (this.state === 1) this.angle += this.speed * this.dir * dt;
    else if (this.state === 0) this.angle += this.speed * this.dir * dt * 0.25;
    this.segs = this.state === 1 ? [] : null;
    if (this.state === 2) return;
    const p = G.player;
    for (let i = 0; i < this.n; i++) {
      const a = this.angle + (i / this.n) * Math.PI * 2;
      const x2 = x + Math.cos(a) * this.len;
      const z2 = z + Math.sin(a) * this.len;
      if (this.segs) this.segs.push([x, z, x2, z2]);
      if (this.state === 0) {
        const k = 1 - this.t / this.charge;
        drawBeam(x, z, x2, z2, 0.12 + k * 0.1, this.rgb, 0.3 + k * 0.5, 0.25);
      } else {
        const fl = 0.9 + Math.random() * 0.25;
        drawBeam(x, z, x2, z2, 0.6 * fl, this.rgb, 0.9, 0.6);
        drawBeam(x, z, x2, z2, 0.18, [1, 1, 1], 1.1, 0.62);
        if (!p.dead && distToSeg(p.x, p.z, x, z, x2, z2) < 0.35 + p.r * 0.6 && hurtPlayer()) {
          // knock the ship clear of the beam so one hit does not chain into the next
          const bx = Math.cos(a);
          const bz = Math.sin(a);
          const side = (p.x - x) * -bz + (p.z - z) * bx > 0 ? 1 : -1;
          p.x += -bz * side * 3;
          p.z += bx * side * 3;
        }
      }
    }
  }
}

function summon(x, z, n, type = 'drone', rad = 3) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    spawnEnemy(type, x + Math.cos(a) * rad, z + Math.sin(a) * rad, { force: true, noXp: false });
  }
}

// ---------------- boss factory ----------------
const meshes = {};

export function initBosses() {
  const s = world.scene;
  // Hive Mother
  {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2, 0), glow('#ff2bd6', 0.7));
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.7, 1), new THREE.MeshBasicMaterial({ color: 0xff2bd6, wireframe: true, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending }));
    g.add(core, shell);
    const pods = [];
    for (let i = 0; i < 4; i++) {
      const pod = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), glow('#ff7ae8', 1.1));
      s.add(pod);
      pods.push(pod);
    }
    meshes.hive = { g, core, shell, pods };
  }
  // Prism Warden
  {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 0), glow('#7ff9ff', 0.9));
    core.scale.set(1, 1.5, 1);
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.15, 6, 40), glow('#ffffff', 1.5));
    ringM.rotation.x = Math.PI / 2;
    g.add(core, ringM);
    meshes.prism = { g, core, ring: ringM };
  }
  // Coil Serpent
  {
    const head = new THREE.Group();
    const hm = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.6, 6), glow('#39ff6a', 0.9));
    hm.rotation.x = -Math.PI / 2;
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), glow('#ff3b5c', 3));
    const eyeR = eyeL.clone();
    eyeL.position.set(-0.5, 0.5, -0.3);
    eyeR.position.set(0.5, 0.5, -0.3);
    head.add(hm, eyeL, eyeR);
    const segGeo = new THREE.IcosahedronGeometry(0.85, 0);
    const segs = [];
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(segGeo, i % 2 ? glow('#1fcf55', 0.7) : DARK);
      s.add(m);
      segs.push(m);
    }
    meshes.serpent = { g: head, core: hm, segs };
  }
  // Void Eye
  {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 16), glow('#2a0d55', 0.6));
    const iris = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), glow('#ff3b5c', 2.2));
    iris.scale.set(1, 1, 0.4);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    pupil.scale.set(1, 1, 0.5);
    const eye = new THREE.Group();
    iris.position.z = -2.2;
    pupil.position.z = -2.55;
    eye.add(iris, pupil);
    const disk = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.35, 6, 48), glow('#9d5cff', 1.3));
    disk.rotation.x = Math.PI / 2;
    const disk2 = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.1, 4, 48), glow('#ff2bd6', 2));
    disk2.rotation.x = Math.PI / 2;
    g.add(core, eye, disk, disk2);
    meshes.eye = { g, core, eye, disk, disk2 };
  }
  // The Queen
  {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(3.0, 0), glow('#ffd34d', 0.8));
    const inner = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), glow('#ff2bd6', 2.5));
    const crown = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.4, 4), glow('#ffb84d', 1.4));
      const a = (i / 6) * Math.PI * 2;
      sp.position.set(Math.cos(a) * 3.6, 0.6, Math.sin(a) * 3.6);
      sp.rotation.set(0, 0, 0);
      sp.lookAt(Math.cos(a) * 10, 0.6, Math.sin(a) * 10);
      sp.rotateX(Math.PI / 2);
      crown.add(sp);
    }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.12, 4, 60), glow('#fff2b0', 2));
    halo.rotation.x = Math.PI / 2;
    g.add(core, inner, crown, halo);
    meshes.queen = { g, core, inner, crown, halo };
  }
  for (const k of ['hive', 'prism', 'serpent', 'eye', 'queen']) {
    meshes[k].g.visible = false;
    s.add(meshes[k].g);
    if (meshes[k].pods) meshes[k].pods.forEach((m) => (m.visible = false));
    if (meshes[k].segs) meshes[k].segs.forEach((m) => (m.visible = false));
  }
}

export function hideBossMeshes() {
  for (const k in meshes) {
    meshes[k].g.visible = false;
    if (meshes[k].pods) meshes[k].pods.forEach((m) => (m.visible = false));
    if (meshes[k].segs) meshes[k].segs.forEach((m) => (m.visible = false));
  }
}

export function spawnBoss(index) {
  const kind = index % 5;
  const cycle = Math.floor(index / 5);
  const def = BOSS_DEFS[kind];
  const p = G.player;
  const hp = def.hp * (G.mode === 'hard' ? 1.5 : 1) * Math.pow(2.2, cycle);
  const boss = {
    index, kind, cycle, def,
    name: def.name + (cycle > 0 ? ` +${cycle}` : ''),
    hp, maxHp: hp,
    x: p.x, z: p.z + world.view.top - 2,
    t: 0, hitFlash: 0, dead: false,
    parts: [],
    rgb: hexToRGB(def.color),
  };
  boss.damage = (pt, dmg) => damageBoss(boss, pt, dmg);
  BUILDERS[kind](boss);
  G.boss = boss;
  sfx('warn');
  shake(0.6);
  vibrate([40, 40, 40]);
  return boss;
}

function damageBoss(boss, pt, dmg) {
  if (boss.dead) return;
  if (pt.ownHp !== undefined) {
    pt.ownHp -= dmg;
    pt.flash = 0.08;
    if (pt.ownHp <= 0 && !pt.dead) {
      pt.dead = true;
      burst(pt.x, pt.z, boss.rgb, 30, 10, 1.4);
      ring(pt.x, pt.z, 4, 0.4, boss.rgb);
      sfx('explode');
      shake(0.5);
      for (let i = 0; i < 6; i++) dropGem(pt.x, pt.z, 3);
    }
    return;
  }
  const mult = boss.armor ? boss.armor() : 1;
  boss.hp -= dmg * mult;
  boss.hitFlash = 0.06;
  if (boss.hp <= 0) killBoss(boss);
}

function killBoss(boss) {
  boss.dead = true;
  const p = G.player;
  const k = BOSS_DEFS[boss.kind];
  G.score += Math.round(k.score * (G.mode === 'hard' ? 1.5 : 1) * (boss.cycle + 1));
  for (let i = 0; i < 5; i++) {
    setTimeout(() => {
      burst(boss.x + (Math.random() - 0.5) * 4, boss.z + (Math.random() - 0.5) * 4, i % 2 ? [1, 1, 1] : boss.rgb, 50, 16, 2);
    }, i * 120);
  }
  ring(boss.x, boss.z, 26, 1.2, boss.rgb);
  ring(boss.x, boss.z, 16, 0.8, [1, 1, 1]);
  flash('rgba(255,255,255,0.6)', 90);
  shake(1.6);
  slowmo(1.4, 0.18);
  vibrate([80, 40, 80, 40, 250]);
  sfx('bossdie');
  G.eShots.length = 0;
  for (let i = 0; i < 30; i++) dropGem(boss.x + (Math.random() - 0.5) * 6, boss.z + (Math.random() - 0.5) * 6, 6 + boss.cycle * 4);
  vacuumGems();
  G.pickups.push({ kind: 'heal', x: boss.x, z: boss.z, t: 0 });
  hideBossMeshes();
  G.boss = null;
  G.bossIndex++;
  G.bossesDefeated++;
  toast(`${boss.name.toUpperCase()} DESTROYED`, 'gold', 2600);
  // reward: a free upgrade pick and an extra reroll
  G.pendingLevels++;
  G.rerolls = (G.rerolls || 0) + 1;
  toast('BOSS REWARD: +1 UPGRADE, +1 REROLL', 'info', 2600);
  const fresh = checkUnlocks({ bosses: G.bossesDefeated, survived: G.t });
  for (const s of fresh) {
    toast(`NEW SHIP: ${s.name.toUpperCase()}`, 'gold', 3200);
    G.runUnlocks.push(s.name);
    sfx('unlock');
  }
  if (boss.kind === 4 && boss.cycle === 0 && !G.endless) {
    if (!saveData.hard) {
      saveData.hard = true;
      G.runUnlocks.push('Hard mode');
      persist();
    }
    G.victoryT = 2.4;
  }
}

// ---------------- per-boss logic ----------------
const BUILDERS = [
  // 0: Hive Mother
  (b) => {
    const M = meshes.hive;
    M.g.visible = true;
    const core = part(b, 2.3);
    b.parts.push(core);
    b.pods = [];
    for (let i = 0; i < 4; i++) {
      const pod = part(b, 1.0, { ownHp: b.maxHp * 0.12, flash: 0 });
      b.pods.push(pod);
      b.parts.push(pod);
      M.pods[i].visible = true;
    }
    b.spawnT = 3;
    b.ringT = 4;
    b.armor = () => (b.pods.some((p) => !p.dead) ? 0.4 : 1);
    b.update = (dt) => {
      const p = G.player;
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      const d = Math.hypot(dx, dz) || 1;
      const sp = d > 6 ? 2.4 : -1;
      b.x += (dx / d) * sp * dt;
      b.z += (dz / d) * sp * dt;
      core.x = b.x;
      core.z = b.z;
      b.pods.forEach((pod, i) => {
        const a = b.t * 0.9 + (i / 4) * Math.PI * 2;
        pod.x = b.x + Math.cos(a) * 4.6;
        pod.z = b.z + Math.sin(a) * 4.6;
        M.pods[i].visible = !pod.dead;
        M.pods[i].position.set(pod.x, 0.9, pod.z);
        const f = pod.flash > 0 ? 3 : 1.1;
        pod.flash -= dt;
        M.pods[i].material.emissiveIntensity = f;
        M.pods[i].scale.setScalar(1 + Math.sin(b.t * 6 + i) * 0.1);
      });
      b.spawnT -= dt;
      if (b.spawnT <= 0) {
        b.spawnT = 4.5;
        for (const pod of b.pods) if (!pod.dead) summon(pod.x, pod.z, 3, 'drone', 1.2);
      }
      b.ringT -= dt;
      if (b.ringT <= 0) {
        b.ringT = 4.2;
        ringBurst(b.x, b.z, 14, 6.5, b.t, 0, [1, 0.3, 0.85]);
      }
      M.g.position.set(b.x, 1.4, b.z);
      M.core.rotation.y += dt * 0.6;
      M.core.rotation.x += dt * 0.3;
      M.shell.rotation.y -= dt * 0.4;
      M.core.material.emissiveIntensity = b.hitFlash > 0 ? 2.5 : 0.7 + Math.sin(b.t * 4) * 0.2;
    };
  },
  // 1: Prism Warden
  (b) => {
    const M = meshes.prism;
    M.g.visible = true;
    const core = part(b, 2.2);
    b.parts.push(core);
    b.orbit = Math.random() * Math.PI * 2;
    b.lasers = new Lasers(3, 15, [0.5, 1, 1], { charge: 1.5, fire: 4.0, rest: 2.6, speed: 0.5 });
    b.lasers.onRest = () => ringBurst(b.x, b.z, 10, 6, b.t, 0, [0.5, 1, 1]);
    b.update = (dt) => {
      const p = G.player;
      b.orbit += dt * 0.25;
      const tx = p.x + Math.cos(b.orbit) * 10;
      const tz = p.z + Math.sin(b.orbit) * 10;
      b.x += (tx - b.x) * Math.min(1, dt * 0.7);
      b.z += (tz - b.z) * Math.min(1, dt * 0.7);
      core.x = b.x;
      core.z = b.z;
      b.lasers.update(dt, b.x, b.z);
      M.g.position.set(b.x, 1.5 + Math.sin(b.t * 2) * 0.3, b.z);
      M.core.rotation.y = b.lasers.angle;
      M.ring.rotation.z += dt * 2;
      M.core.material.emissiveIntensity = b.hitFlash > 0 ? 2.5 : b.lasers.state === 1 ? 1.6 : 0.8;
    };
  },
  // 2: Coil Serpent
  (b) => {
    const M = meshes.serpent;
    M.g.visible = true;
    const head = part(b, 1.4);
    b.parts.push(head);
    b.segs = [];
    for (let i = 0; i < 16; i++) {
      const sp = part(b, 0.95);
      b.segs.push(sp);
      b.parts.push(sp);
      M.segs[i].visible = true;
    }
    b.heading = Math.PI / 2;
    b.trail = [];
    for (let i = 0; i < 16 * 4 + 4; i++) b.trail.push([b.x, b.z - i * 0.35]);
    b.fireT = 3;
    b.update = (dt) => {
      const p = G.player;
      const want = Math.atan2(p.z - b.z, p.x - b.x) + Math.sin(b.t * 2.2) * 0.7;
      let dh = want - b.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      b.heading += Math.max(-1.9 * dt, Math.min(1.9 * dt, dh));
      const sp = 7.5 * (G.mode === 'hard' ? 1.12 : 1);
      b.x += Math.cos(b.heading) * sp * dt;
      b.z += Math.sin(b.heading) * sp * dt;
      head.x = b.x;
      head.z = b.z;
      const last = b.trail[0];
      if (Math.hypot(b.x - last[0], b.z - last[1]) > 0.35) {
        b.trail.unshift([b.x, b.z]);
        if (b.trail.length > 70) b.trail.pop();
      }
      const alive = Math.ceil((16 * b.hp) / b.maxHp);
      for (let i = 0; i < 16; i++) {
        const sp2 = b.segs[i];
        const tp = b.trail[Math.min(b.trail.length - 1, (i + 1) * 4)];
        sp2.x = tp[0];
        sp2.z = tp[1];
        if (i >= alive && !sp2.dead) {
          sp2.dead = true;
          burst(sp2.x, sp2.z, b.rgb, 20, 8, 1.2);
          sfx('explode');
        }
        M.segs[i].visible = !sp2.dead;
        const s = 1 - i * 0.025;
        M.segs[i].position.set(sp2.x, 0.9 + Math.sin(b.t * 6 - i * 0.6) * 0.25, sp2.z);
        M.segs[i].scale.setScalar(s);
        M.segs[i].rotation.y = b.t * 2 + i;
      }
      b.fireT -= dt;
      if (b.fireT <= 0) {
        b.fireT = 3.2;
        for (let i = 1; i < 16; i += 3) {
          const s2 = b.segs[i];
          if (s2.dead) continue;
          const tp = b.trail[Math.min(b.trail.length - 1, i * 4)];
          const ang = Math.atan2(s2.z - tp[1], s2.x - tp[0]);
          for (const side of [-1, 1]) {
            const a = ang + (side * Math.PI) / 2;
            enemyShot(s2.x, s2.z, Math.cos(a) * 6, Math.sin(a) * 6, 0.34, 5, [0.4, 1, 0.5]);
          }
        }
      }
      M.g.position.set(b.x, 1.0, b.z);
      M.g.rotation.y = Math.atan2(-Math.cos(b.heading), -Math.sin(b.heading));
      M.core.material.emissiveIntensity = b.hitFlash > 0 ? 2.5 : 0.9;
    };
  },
  // 3: Void Eye
  (b) => {
    const M = meshes.eye;
    M.g.visible = true;
    const core = part(b, 2.6);
    b.parts.push(core);
    b.ringT = 2.5;
    b.spiralT = 7;
    b.spiralOn = 0;
    b.spiralA = 0;
    b.shotT = 0;
    b.update = (dt) => {
      const p = G.player;
      const tx = p.x;
      const tz = p.z - 10;
      b.x += (tx - b.x) * Math.min(1, dt * 0.6);
      b.z += (tz - b.z) * Math.min(1, dt * 0.6);
      core.x = b.x;
      core.z = b.z;
      const dx = b.x - p.x;
      const dz = b.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 3.5) {
        p.pullX = (p.pullX || 0) + (dx / d) * 2.8;
        p.pullZ = (p.pullZ || 0) + (dz / d) * 2.8;
      }
      // swirl particles show the pull
      if (Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        burst(b.x + Math.cos(a) * 7, b.z + Math.sin(a) * 7, [0.5, 0.2, 1], 1, 2, 0.8);
      }
      b.ringT -= dt;
      if (b.ringT <= 0) {
        b.ringT = 2.2;
        ringBurst(b.x, b.z, 22, 6, Math.random() * Math.PI * 2, 4, [1, 0.3, 0.4]);
      }
      b.spiralT -= dt;
      if (b.spiralT <= 0) {
        b.spiralT = 8;
        b.spiralOn = 1.8;
      }
      if (b.spiralOn > 0) {
        b.spiralOn -= dt;
        b.shotT -= dt;
        while (b.shotT <= 0) {
          b.shotT += 0.05;
          b.spiralA += 0.38;
          for (const off of [0, Math.PI]) {
            const a = b.spiralA + off;
            enemyShot(b.x, b.z, Math.cos(a) * 7, Math.sin(a) * 7, 0.3, 5, [0.8, 0.3, 1]);
          }
        }
      }
      M.g.position.set(b.x, 1.5, b.z);
      M.eye.rotation.y = Math.atan2(-(p.x - b.x), -(p.z - b.z));
      M.disk.rotation.z += dt * 1.2;
      M.disk2.rotation.z -= dt * 0.7;
      M.core.material.emissiveIntensity = b.hitFlash > 0 ? 2.5 : 0.6;
    };
  },
  // 4: The Queen
  (b) => {
    const M = meshes.queen;
    M.g.visible = true;
    const core = part(b, 3.1);
    b.parts.push(core);
    b.summonT = 3;
    b.ringT = 2;
    b.chargeT = 5;
    b.charge = 0;
    b.cx = 0;
    b.cz = 0;
    b.lasers = new Lasers(2, 16, [1, 0.8, 0.3], { charge: 1.6, fire: 999, speed: 0.45, always: true });
    b.phase = 1;
    b.update = (dt) => {
      const p = G.player;
      const ratio = b.hp / b.maxHp;
      const phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
      if (phase !== b.phase) {
        b.phase = phase;
        toast(phase === 2 ? 'THE QUEEN IS ENRAGED' : 'FINAL PHASE', 'warn', 2000);
        shake(1);
        ring(b.x, b.z, 18, 0.8, b.rgb);
        G.eShots.length = 0;
      }
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      const d = Math.hypot(dx, dz) || 1;
      if (b.charge > 0) {
        // 1 s telegraph, then 0.7 s charge
        b.charge -= dt;
        if (b.charge > 0.7) {
          drawBeam(b.x, b.z, b.x + b.cx * 20, b.z + b.cz * 20, 1.6, [1, 0.5, 0.2], 0.5 + Math.sin(b.t * 30) * 0.3, 0.2);
        } else {
          b.x += b.cx * 19 * dt;
          b.z += b.cz * 19 * dt;
          if (Math.random() < 0.8) burst(b.x, b.z, b.rgb, 2, 4, 1.4);
        }
      } else {
        const sp = d > 7 ? 2.6 : 0;
        b.x += (dx / d) * sp * dt;
        b.z += (dz / d) * sp * dt;
      }
      core.x = b.x;
      core.z = b.z;
      b.summonT -= dt;
      if (b.summonT <= 0) {
        b.summonT = phase === 1 ? 6 : 8;
        summon(b.x, b.z, phase === 3 ? 6 : 10, phase === 1 ? 'drone' : 'dasher', 4.5);
      }
      b.ringT -= dt;
      if (b.ringT <= 0) {
        b.ringT = phase === 3 ? 1.5 : 2.8;
        ringBurst(b.x, b.z, phase === 3 ? 20 : 16, 6.5, b.t * 0.7, phase === 3 ? 3 : 0, [1, 0.8, 0.3]);
      }
      if (phase >= 2) b.lasers.update(dt, b.x, b.z);
      if (phase === 3) {
        if (d > 4) {
          p.pullX = (p.pullX || 0) - (dx / d) * 2.0;
          p.pullZ = (p.pullZ || 0) - (dz / d) * 2.0;
        }
        b.chargeT -= dt;
        if (b.chargeT <= 0 && b.charge <= 0) {
          b.chargeT = 5;
          b.charge = 1.7;
          b.cx = dx / d;
          b.cz = dz / d;
        }
      }
      M.g.position.set(b.x, 1.8 + Math.sin(b.t * 1.5) * 0.3, b.z);
      M.core.rotation.y += dt * 0.4;
      M.inner.rotation.y -= dt * 2;
      M.inner.rotation.x += dt * 1.3;
      M.crown.rotation.y += dt * (0.6 + phase * 0.4);
      M.halo.rotation.z += dt;
      M.core.material.emissiveIntensity = b.hitFlash > 0 ? 2.5 : 0.7 + phase * 0.2;
    };
  },
];

const ENRAGE_AT = 80;
export function updateBoss(dt) {
  const b = G.boss;
  if (!b || b.dead) return;
  b.t += dt;
  if (b.hitFlash > 0) b.hitFlash -= dt;
  // a boss left alive too long speeds up all its attacks
  if (!b.enraged && b.t > ENRAGE_AT) {
    b.enraged = true;
    toast(`${b.def.name.toUpperCase()} IS ENRAGED`, 'warn', 2200);
    sfx('warn');
    shake(0.6);
  }
  b.update(b.enraged ? dt * 1.4 : dt);
  // contact damage
  const p = G.player;
  if (!p.dead) {
    for (const pt of b.parts) {
      if (pt.dead) continue;
      const dx = p.x - pt.x;
      const dz = p.z - pt.z;
      const m = pt.r + p.r * 0.7;
      if (dx * dx + dz * dz < m * m) {
        hurtPlayer();
        break;
      }
    }
  }
}
