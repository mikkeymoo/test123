// Spawn director: difficulty curve, enemy mix, swarm surges, elites, boss schedule.
import { G } from './state.js';
import { spawnPoint } from './world.js';
import { spawnEnemy, ENEMY_CAP } from './enemies.js';
import { spawnBoss, BOSS_DEFS } from './bosses.js';
import { toast } from './ui.js';
import { sfx } from './audio.js';

export const BOSS_TIMES = [180, 360, 540, 720, 900];
const SURGE_EVERY = 50;

// One place to tune difficulty. t is run time in seconds.
export function difficultyAt(t, mode) {
  const m = t / 60;
  const hard = mode === 'hard';
  return {
    rate: Math.min(42, (2.4 + m * 1.6 + m * m * 0.11) * (hard ? 1.3 : 1)),
    hp: (1 + m * 0.35 + m * m * 0.035) * (hard ? 1.4 : 1),
    speed: (1 + Math.min(m * 0.03, 0.4)) * (hard ? 1.12 : 1),
    weights: {
      drone: 10,
      splitter: m > 1 ? 2.5 + m * 0.3 : 0,
      brute: m > 1.6 ? 1 + m * 0.22 : 0,
      dasher: m > 2.5 ? 2 + m * 0.35 : 0,
      spitter: m > 4 ? 2 + m * 0.35 : 0,
    },
  };
}

const dir = { acc: 0, surgeT: 40, warned: false, bossDue: 0 };

export function resetDirector() {
  dir.acc = 0;
  dir.surgeT = Math.max(40, Math.ceil((G.t - 40) / SURGE_EVERY) * SURGE_EVERY + 40);
  dir.warned = false;
}

function pickType(w) {
  let total = 0;
  for (const k in w) total += w[k];
  let r = Math.random() * total;
  for (const k in w) {
    r -= w[k];
    if (r <= 0) return k;
  }
  return 'drone';
}

export function nextBossTime() {
  const i = G.bossIndex;
  if (i < BOSS_TIMES.length) return BOSS_TIMES[i];
  return BOSS_TIMES[BOSS_TIMES.length - 1] + (i - BOSS_TIMES.length + 1) * 180;
}

export function updateDirector(dt) {
  const p = G.player;
  if (p.dead) return;
  const d = difficultyAt(G.t, G.mode);
  G.diff = d;

  // boss schedule
  if (!G.boss) {
    const bt = nextBossTime();
    if (!dir.warned && G.t >= bt - 3) {
      dir.warned = true;
      const def = BOSS_DEFS[G.bossIndex % BOSS_DEFS.length];
      toast(`⚠ ${def.name.toUpperCase()} APPROACHES ⚠`, 'warn', 3200);
      sfx('warn');
    }
    if (G.t >= bt) {
      dir.warned = false;
      spawnBoss(G.bossIndex);
    }
  }

  // swarm surge: a ring of drones closing in
  if (G.t >= dir.surgeT) {
    dir.surgeT += SURGE_EVERY;
    if (!G.boss) {
      const m = G.t / 60;
      const n = Math.min(110, Math.round(30 + m * 6));
      toast('SWARM SURGE', 'warn', 1800);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        spawnEnemy(m > 6 && i % 4 === 0 ? 'splitter' : m > 9 && i % 7 === 0 ? 'dasher' : 'drone', p.x + Math.cos(a) * 17, p.z + Math.sin(a) * 17, { force: true, speedMul: 1.1 });
      }
    }
  }

  const rate = d.rate * (G.boss ? 0.35 : 1);
  dir.acc += rate * dt;
  const crowded = G.enemies.length > ENEMY_CAP * 0.8;
  while (dir.acc >= 1) {
    if (G.enemies.length >= ENEMY_CAP) {
      dir.acc = 0;
      break;
    }
    const type = pickType(d.weights);
    const sp = spawnPoint(p.x, p.z, 2.5);
    if (crowded) {
      // past 80% of the cap, spawn fewer but tougher elites
      dir.acc -= 4;
      spawnEnemy(Math.random() < 0.5 ? 'brute' : type, sp.x, sp.z, { elite: true });
      continue;
    }
    if (type === 'drone') {
      const pack = 2 + Math.floor(Math.random() * 4);
      dir.acc -= pack;
      for (let i = 0; i < pack; i++) {
        spawnEnemy('drone', sp.x + (Math.random() - 0.5) * 2.5, sp.z + (Math.random() - 0.5) * 2.5);
      }
    } else {
      dir.acc -= type === 'brute' ? 3 : 1.5;
      spawnEnemy(type, sp.x, sp.z);
    }
  }
}
