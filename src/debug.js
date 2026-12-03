// Autopilot and fast simulation for balance testing. Only active with ?debug=bot or ?debug=sim.
import { G } from './state.js';
import { input } from './input.js';
import { rollCards, applyCard } from './upgrades.js';

export const botLog = [];

// Steer away from danger, toward gems when it is safe.
export function botSteer() {
  const p = G.player;
  if (!p || p.dead) return;
  let ax = 0;
  let az = 0;
  let threat = 0;
  for (const e of G.enemies) {
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 100) continue;
    const d = Math.sqrt(d2) || 0.01;
    const w = (e.heavy ? 2 : 1) / (d2 + 0.5);
    ax += (dx / d) * w;
    az += (dz / d) * w;
    if (d < e.r + 1.6) threat++;
  }
  for (const s of G.eShots) {
    const dx = p.x - s.x;
    const dz = p.z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 16) continue;
    // move sideways to the shot's path
    const sx = -s.vz;
    const sz = s.vx;
    const side = sx * dx + sz * dz > 0 ? 1 : -1;
    const l = Math.hypot(sx, sz) || 1;
    ax += (sx / l) * side * 2 / (d2 + 0.5);
    az += (sz / l) * side * 2 / (d2 + 0.5);
  }
  if (G.boss) {
    for (const pt of G.boss.parts) {
      if (pt.dead) continue;
      const dx = p.x - pt.x;
      const dz = p.z - pt.z;
      const d = Math.sqrt(dx * dx + dz * dz) || 0.01;
      const gap = d - pt.r;
      if (gap > 6) continue; // engage the boss like a player would, keep a little distance
      ax += (dx / d) * 3 / Math.max(0.3, gap * gap);
      az += (dz / d) * 3 / Math.max(0.3, gap * gap);
    }
  }
  // sidestep active boss lasers, like a player watching the beam
  const segs = G.boss?.lasers?.segs;
  if (segs) {
    const b = G.boss;
    const bd = Math.hypot(p.x - b.x, p.z - b.z) || 1;
    if (bd < 17) {
      ax += ((p.x - b.x) / bd) * 0.4;
      az += ((p.z - b.z) / bd) * 0.4;
    }
    for (const [x1, z1, x2, z2] of segs) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.z - z1) * dz) / l2));
      const qx = p.x - (x1 + dx * t);
      const qz = p.z - (z1 + dz * t);
      const d = Math.hypot(qx, qz) || 0.01;
      if (d < 1.4 && G.dashCd <= 0) input.dashQueued = true;
      if (d < 4) {
        ax += (qx / d) * 3 / (d * d + 0.3);
        az += (qz / d) * 3 / (d * d + 0.3);
      }
    }
  }
  const danger = Math.hypot(ax, az);
  if (danger < 0.15) {
    // safe: go collect the nearest gem
    let best = null;
    let bd = 400;
    for (const g of G.gems) {
      const d = (g.x - p.x) ** 2 + (g.z - p.z) ** 2;
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    if (best) {
      ax += (best.x - p.x) * 0.02;
      az += (best.z - p.z) * 0.02;
    }
  }
  // gentle circling so the bot does not run in one straight line forever
  ax += Math.cos(G.t * 0.3) * 0.01;
  az += Math.sin(G.t * 0.3) * 0.01;
  const l = Math.hypot(ax, az);
  input.keyX = l > 0.001 ? ax / l : 0;
  input.keyZ = l > 0.001 ? az / l : 0;
  if (threat >= 2 && G.dashCd <= 0) input.dashQueued = true;
  if (G.bomb >= 100 && (G.enemies.length > 120 || threat >= 3)) input.bombQueued = true;
}

const PRIO = { evo: 100, wnew: 60, wup: 50, pnew: 40, pup: 30, heal: 10, score: 5 };
export function botPick() {
  const cards = rollCards(3);
  cards.sort((a, b) => PRIO[b.kind] - PRIO[a.kind]);
  applyCard(cards[0]);
}

export function botSample() {
  botLog.push({
    t: Math.round(G.t),
    lv: G.level,
    e: G.enemies.length,
    k: G.kills,
    hp: G.player.lives,
    boss: G.boss ? Math.round((G.boss.hp / G.boss.maxHp) * 100) : null,
    w: G.weapons.map((w) => w.id[0] + w.level + (w.evolved ? '*' : '')).join(''),
  });
}
