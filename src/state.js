// Shared mutable game state. Every module reads and writes this one object.
export const G = {
  state: 'loading', // loading | menu | playing | levelup | paused | victory | dying | gameover
  mode: 'normal',
  shipId: 'vanguard',
  t: 0,               // run time in seconds (game time)
  realT: 0,
  timeScale: 1,
  player: null,
  enemies: [],
  pBullets: [],
  eShots: [],
  gems: [],
  pickups: [],
  boss: null,
  bossIndex: 0,       // index of the next boss to spawn (0-based, keeps counting in endless)
  bossesDefeated: 0,
  endless: false,
  score: 0,
  kills: 0,
  combo: 0,
  comboT: 0,
  bestCombo: 0,
  level: 1,
  xp: 0,
  xpNext: 8,
  pendingLevels: 0,
  weapons: [],        // [{id, level, evolved, timer, ...}]
  passives: {},       // {id: level}
  stats: {},
  bomb: 0,
  dashCd: 0,
  debug: {},
  quality: 0,
  nextId: 1,
  diff: null,
  runUnlocks: [],
};

export function resetRun() {
  G.t = 0;
  G.timeScale = 1;
  G.enemies.length = 0;
  G.pBullets.length = 0;
  G.eShots.length = 0;
  G.gems.length = 0;
  G.pickups.length = 0;
  G.boss = null;
  G.bossIndex = 0;
  G.bossesDefeated = 0;
  G.endless = false;
  G.score = 0;
  G.kills = 0;
  G.combo = 0;
  G.comboT = 0;
  G.bestCombo = 0;
  G.level = 1;
  G.xp = 0;
  G.xpNext = xpForLevel(1);
  G.pendingLevels = 0;
  G.weapons = [];
  G.passives = {};
  G.bomb = 0;
  G.dashCd = 0;
  G.runUnlocks = [];
  G.rerolls = 2;
  G.power = 0;
  G.victoryT = 0;
  G.bombPulse = 0;
}

export function xpForLevel(lv) {
  return Math.round(10 + lv * 6 + Math.pow(lv, 1.85));
}
