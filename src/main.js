// Boot, game loop and state machine.
import * as THREE from 'three';
import { G, resetRun, xpForLevel } from './state.js';
import { initWorld, render, updateCamera, snapCamera, setQuality, world } from './world.js';
import { initInput, input, clearInput, releaseAll } from './input.js';
import { initEffects, updateEffects, updateTimeScale, resetEffects, ring, flash, shake, vibrate, trail } from './effects.js';
import { initPlayer, createPlayer, updatePlayer, getShipMesh } from './player.js';
import { initEnemies, updateEnemies, renderEnemies, compactEnemies, clearSwarm, spawnEnemy, damage } from './enemies.js';
import { initWeapons, updateWeapons, updateProjectiles, renderWeapons, hideWeaponFx } from './weapons.js';
import { initBosses, updateBoss, hideBossMeshes } from './bosses.js';
import { updateDirector, resetDirector, BOSS_TIMES } from './director.js';
import { computeStats, addWeapon, rollCards, applyCard, WEAPONS } from './upgrades.js';
import { initAudio, sfx, startMusic, setMusicIntensity, applySettings, suspendAudio, resumeAudio } from './audio.js';
import { saveData, persist, getRunSnapshot, setRunSnapshot, checkUnlocks } from './save.js';
import { shipById, SHIPS } from './data/ships.js';
import * as ui from './ui.js';
import { botSteer, botPick, botSample, botLog } from './debug.js';

const canvas = document.getElementById('game');
let lastNow = performance.now();
let snapTimer = 0;
let unlockTimer = 0;
let deathT = 0;
let countdown = 0;
let countdownShown = 0;

// ---------- debug flags: ?debug=boss3,god ----------
const params = new URLSearchParams(location.search);
for (const f of (params.get('debug') || '').split(',').filter(Boolean)) G.debug[f] = true;

function boot() {
  try {
    initWorld(canvas);
  } catch (err) {
    ui.setLoading('Your browser could not start WebGL. Try Chrome or Safari.');
    console.error(err);
    return;
  }
  initEffects();
  initPlayer();
  initEnemies();
  initWeapons();
  initBosses();
  initInput(canvas, () => G.state === 'playing');
  ui.initUI();
  bindUI();
  if (!saveData.fx) setQuality(2);
  if (G.debug.lowfx) setQuality(3);
  syncToggles();
  G.state = 'menu';
  showMenu();
  ui.hide('loading');
  window.__hb = { G, saveData, startRun, spawnEnemy, endRun, botLog };
  window.__hbReady = true;
  requestAnimationFrame(frame);
}

// ---------- menu ----------
function showMenu() {
  G.state = 'menu';
  ui.hideScreens();
  ui.hide('hud');
  ui.renderMenu();
  ui.show('menu');
  const snap = getRunSnapshot();
  document.getElementById('btn-continue').classList.toggle('hidden', !snap);
  if (snap) {
    const s = shipById(snap.ship);
    document.getElementById('btn-continue').textContent = `CONTINUE · ${s.name.toUpperCase()} ${fmtTime(snap.t)}`;
  }
  hideBossMeshes();
  hideWeaponFx();
  G.enemies.length = 0;
  G.pBullets.length = 0;
  G.eShots.length = 0;
  G.gems.length = 0;
  G.pickups.length = 0;
  G.playerBubble.visible = false;
}

function fmtTime(s) {
  s = Math.floor(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function bindUI() {
  const on = (id, fn) => document.getElementById(id).addEventListener('click', (e) => {
    e.stopPropagation();
    initAudio();
    fn(e);
  });
  on('ship-prev', () => { ui.cycleShip(-1); sfx('click'); });
  on('ship-next', () => { ui.cycleShip(1); sfx('click'); });
  document.querySelectorAll('.mode-btn').forEach((b) =>
    b.addEventListener('click', () => {
      initAudio();
      if (b.dataset.mode === 'hard' && !saveData.hard) {
        ui.toast('Beat The Queen to unlock Hard', 'info', 2000);
        return;
      }
      saveData.mode = b.dataset.mode;
      persist();
      ui.renderMenu();
      sfx('click');
    })
  );
  on('btn-play', () => {
    const s = ui.selectedShip();
    if (!saveData.unlocked.includes(s.id)) {
      ui.toast(`Locked: ${s.unlock.text}`, 'info', 2200);
      return;
    }
    saveData.ship = s.id;
    persist();
    startRun();
  });
  on('btn-continue', () => {
    const snap = getRunSnapshot();
    if (snap) startRun(snap);
  });
  on('btn-help', () => ui.show('help'));
  on('btn-settings', () => {
    syncToggles();
    ui.show('settings');
  });
  document.querySelectorAll('[data-close]').forEach((b) =>
    b.addEventListener('click', () => {
      ui.hide('help');
      ui.hide('settings');
    })
  );
  const toggles = [
    ['set-sound', 'sound'], ['set-music', 'music'], ['set-vibe', 'vibe'], ['set-fx', 'fx'],
    ['pause-sound', 'sound'], ['pause-music', 'music'],
  ];
  for (const [id, key] of toggles) {
    document.getElementById(id).addEventListener('change', (e) => {
      saveData[key] = e.target.checked;
      persist();
      applySettings();
      if (key === 'fx') setQuality(e.target.checked ? 0 : 2);
      syncToggles();
    });
  }
  document.querySelectorAll('#set-control button').forEach((b) =>
    b.addEventListener('click', () => {
      saveData.control = b.dataset.val;
      persist();
      syncToggles();
      sfx('click');
    })
  );
  document.getElementById('set-sens').addEventListener('input', (e) => {
    saveData.sens = +e.target.value;
    persist();
    syncToggles();
  });
  document.getElementById('set-lefty').addEventListener('change', (e) => {
    saveData.lefty = e.target.checked;
    persist();
    syncToggles();
  });
  on('btn-pause', () => pauseGame());
  on('btn-resume', () => resumeGame());
  on('btn-quit', () => {
    ui.hide('pause');
    endRun(false);
  });
  on('btn-again', () => startRun());
  on('btn-menu', () => showMenu());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ['playing', 'paused', 'levelup'].includes(G.state)) requestWakeLock();
  });
  on('btn-endless', () => {
    G.endless = true;
    ui.hide('victory');
    G.state = 'playing';
    ui.toast('ENDLESS MODE', 'gold', 2200);
  });
  on('btn-endrun', () => {
    ui.hide('victory');
    endRun(true);
  });
  const bombBtn = document.getElementById('btn-bomb');
  const dashBtn = document.getElementById('btn-dash');
  for (const [btn, fn] of [[bombBtn, () => (input.bombQueued = true)], [dashBtn, () => (input.dashQueued = true)]]) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (G.state === 'playing') fn();
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (G.state === 'playing') pauseGame();
      saveSnapshot();
      suspendAudio();
    }
  });
  window.addEventListener('pagehide', saveSnapshot);
  const landscape = window.matchMedia('(orientation: landscape) and (max-height: 520px)');
  landscape.addEventListener?.('change', (e) => {
    if (e.matches && G.state === 'playing') pauseGame();
  });
}

function syncToggles() {
  for (const [id, key] of [['set-sound', 'sound'], ['set-music', 'music'], ['set-vibe', 'vibe'], ['set-fx', 'fx'], ['pause-sound', 'sound'], ['pause-music', 'music']]) {
    document.getElementById(id).checked = !!saveData[key];
  }
  document.querySelectorAll('#set-control button').forEach((b) => b.classList.toggle('active', b.dataset.val === saveData.control));
  document.getElementById('control-help').textContent = saveData.control === 'joystick'
    ? 'A joystick appears wherever you touch. Slide to steer, hold to keep flying.'
    : 'The ship copies your finger\'s motion. Precise, but you keep your finger moving.';
  document.getElementById('sens-row').classList.toggle('hidden', saveData.control !== 'drag');
  document.getElementById('set-sens').value = saveData.sens || 1;
  document.getElementById('sens-val').textContent = `${(saveData.sens || 1).toFixed(1)}x`;
  document.getElementById('set-lefty').checked = !!saveData.lefty;
  document.body.classList.toggle('lefty', !!saveData.lefty);
}

function pauseGame() {
  if (G.state !== 'playing') return;
  G.state = 'paused';
  releaseAll();
  syncToggles();
  ui.showPause();
  saveSnapshot();
}

function resumeGame() {
  ui.hide('pause');
  resumeAudio();
  clearInput();
  G.state = 'playing';
  lastNow = performance.now();
}

// ---------- run lifecycle ----------
export function startRun(snap = null) {
  initAudio();
  resumeAudio();
  startMusic();
  resetRun();
  resetEffects();
  hideBossMeshes();
  hideWeaponFx();
  clearInput();
  ui.resetHUDCache();
  G.shipId = snap ? snap.ship : saveData.ship;
  G.mode = snap ? snap.mode : saveData.hard ? saveData.mode : 'normal';
  createPlayer();
  G.player.mesh.scale.setScalar(1.35);
  computeStats();
  const ship = shipById(G.shipId);
  if (snap) {
    applySnapshot(snap);
  } else {
    addWeapon(ship.weapon);
    G.player.lives = G.stats.maxLives;
    applyDebugStart();
  }
  computeStats();
  resetDirector();
  snapCamera(G.player.x, G.player.z);
  snapTimer = 0;
  deathT = 0;
  G.victoryT = 0;
  ui.hideScreens();
  ui.show('hud');
  G.state = 'playing';
  countdown = snap ? 3 : 0;
  countdownShown = 0;
  requestWakeLock();
  hintStage = saveData.tutorial ? 0 : 1;
  hintT = 0;
  hintMoved = 0;
  if (hintStage) ui.showHint(saveData.control === 'joystick' ? 'Touch and hold anywhere, then slide to fly' : 'Drag anywhere to fly');
  else ui.hideHint();
  if (snap) ui.toast('RESUMING', 'info', 1200);
  else ui.toast(`${ship.name.toUpperCase()} LAUNCHED`, 'info', 1600);
  lastNow = performance.now();
}

let wakeLock = null;
async function requestWakeLock() {
  try {
    if (navigator.wakeLock && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch { /* not allowed here */ }
}
function releaseWakeLock() {
  try { wakeLock?.release(); } catch { /* ignore */ }
  wakeLock = null;
}

// First-run hints: move, then dash.
let hintStage = 0;
let hintT = 0;
let hintMoved = 0;
function updateHint(dt) {
  if (!hintStage) return;
  hintT += dt;
  const p = G.player;
  hintMoved += Math.hypot(p.vx, p.vz) * dt;
  if (hintStage === 1 && (hintMoved > 12 || hintT > 10)) {
    hintStage = 2;
    hintT = 0;
    ui.showHint('Double-tap anywhere to dash through danger');
  } else if (hintStage === 2 && (hintT > 5 || p.dashT > 0)) {
    hintStage = 0;
    ui.hideHint();
    saveData.tutorial = true;
    persist();
  }
}

function applySnapshot(s) {
  G.t = s.t;
  G.score = s.score;
  G.kills = s.kills;
  G.level = s.level;
  G.xp = s.xp;
  G.xpNext = s.xpNext || xpForLevel(s.level);
  G.weapons = s.weapons.map((w) => ({ id: w.id, level: w.level, evolved: !!w.evolved, timer: 0.5 }));
  G.passives = { ...s.passives };
  G.bossIndex = s.bossIndex;
  G.bossesDefeated = s.bossesDefeated;
  G.endless = !!s.endless;
  G.bomb = s.bomb || 0;
  G.bestCombo = s.bestCombo || 0;
  G.runUnlocks = s.runUnlocks || [];
  G.rerolls = s.rerolls ?? 2;
  G.power = s.power || 0;
  computeStats();
  G.player.lives = Math.min(G.stats.maxLives, s.lives);
  G.player.invuln = 4;
}

function saveSnapshot() {
  if (!G.player || G.player.dead) return;
  if (!['playing', 'paused', 'levelup'].includes(G.state)) return;
  setRunSnapshot({
    ship: G.shipId,
    mode: G.mode,
    t: G.t,
    score: G.score,
    kills: G.kills,
    level: G.level,
    xp: G.xp,
    xpNext: G.xpNext,
    lives: G.player.lives,
    weapons: G.weapons.map((w) => ({ id: w.id, level: w.level, evolved: w.evolved })),
    passives: G.passives,
    bossIndex: G.bossIndex,
    bossesDefeated: G.bossesDefeated,
    endless: G.endless,
    bomb: G.bomb,
    bestCombo: G.bestCombo,
    runUnlocks: G.runUnlocks,
    rerolls: G.rerolls,
    power: G.power,
  });
  persist();
}

function applyDebugStart() {
  const d = G.debug;
  for (let i = 1; i <= 5; i++) {
    if (!d[`boss${i}`]) continue;
    G.t = BOSS_TIMES[i - 1] - 4;
    G.bossIndex = i - 1;
    G.bossesDefeated = i - 1;
    const lv = Math.min(5, i + 1);
    const ids = Object.keys(WEAPONS);
    for (let k = 0; k < Math.min(4, i + 1); k++) addWeapon(ids[k]);
    for (const w of G.weapons) w.level = lv;
    G.level = i * 8;
    G.xpNext = xpForLevel(G.level);
    computeStats();
  }
  if (d.evo) {
    for (const id of Object.keys(WEAPONS).slice(0, 4)) addWeapon(id);
    for (const w of G.weapons) {
      w.level = 5;
      w.evolved = true;
    }
  }
  if (d.levelup) G.pendingLevels = 1;
  if (d.bomb) G.bomb = 100;
  if (d.stress) {
    for (let i = 0; i < 440; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 10 + Math.random() * 25;
      spawnEnemy(i % 5 === 0 ? 'brute' : 'drone', Math.cos(a) * r, Math.sin(a) * r, { force: true, hpMul: 50 });
    }
  }
}

function endRun(victory) {
  if (G.state === 'gameover') return;
  G.state = 'gameover';
  setRunSnapshot(null);
  const prev = saveData.best[G.mode] || 0;
  const newBest = G.score > prev;
  if (newBest) saveData.best[G.mode] = G.score;
  saveData.bestTime[G.mode] = Math.max(saveData.bestTime[G.mode] || 0, G.t);
  const fresh = checkUnlocks({ survived: G.t, bosses: G.bossesDefeated });
  for (const s of fresh) if (!G.runUnlocks.includes(s.name)) G.runUnlocks.push(s.name);
  persist();
  setMusicIntensity(0.05);
  releaseWakeLock();
  ui.hideHint();
  ui.updateBossArrow(null);
  ui.hide('hud');
  ui.showGameOver({ victory: victory || G.bossesDefeated >= 5, newBest });
  if (newBest) sfx('unlock');
}

// ---------- bomb ----------
function useBomb() {
  if (G.bomb < 100) return;
  G.bomb = 0;
  const p = G.player;
  sfx('bomb');
  flash('rgba(255,240,200,0.7)', 80);
  ring(p.x, p.z, 30, 0.9, [1, 0.85, 0.4]);
  ring(p.x, p.z, 18, 0.6, [1, 1, 1]);
  world.floor.material.uniforms.uPulse.value = 0.001;
  G.bombPulse = 0.001;
  clearSwarm(true);
  G.eShots.length = 0;
  if (G.boss) {
    const core = G.boss.parts.find((pt) => !pt.dead && pt.ownHp === undefined) || G.boss.parts[0];
    damage(core, G.boss.maxHp * 0.06);
  }
  shake(1.4);
  vibrate([60, 30, 160]);
}

// ---------- level ups ----------
function openLevelUp() {
  G.pendingLevels--;
  G.state = 'levelup';
  clearInput();
  sfx('levelup');
  vibrate(25);
  ring(G.player.x, G.player.z, 8, 0.5, [1, 0.85, 0.3]);
  ui.showLevelUp(rollCards(3), (card) => {
    applyCard(card);
    sfx(card.kind === 'evo' ? 'evolve' : 'click');
    if (card.kind === 'evo') {
      ui.toast(`${card.title.toUpperCase()}!`, 'gold', 2200);
      flash('rgba(255,211,77,0.4)', 80);
    }
    ui.hide('levelup');
    clearInput();
    if (G.pendingLevels > 0) setTimeout(openLevelUp, 120);
    else {
      G.state = 'playing';
      lastNow = performance.now();
    }
  }, () => rollCards(3));
}

// ---------- main loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dtReal = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  G.realT += dtReal;

  if (G.state === 'menu' || G.state === 'loading') {
    menuScene(dtReal);
    render(dtReal);
    return;
  }

  let dt = 0;
  if (G.state === 'playing' || G.state === 'dying') {
    if (countdown > 0) {
      countdown -= dtReal;
      const n = Math.ceil(countdown);
      if (n !== countdownShown && n > 0) {
        countdownShown = n;
        ui.toast(String(n), 'gold', 900);
        sfx('click');
      }
    } else {
      const ts = updateTimeScale(dtReal);
      dt = dtReal * ts * (G.debug.fast ? 3 : 1);
    }
  }

  if (G.state === 'playing' && G.debug.sim && countdown <= 0) {
    // fixed-step fast simulation for balance testing
    for (let i = 0; i < 24 && G.state === 'playing'; i++) {
      botSteer();
      step(1 / 60, 1 / 60);
      updateEffects(1 / 60);
    }
    dt = 0;
  } else if (G.state === 'playing' && dt > 0) {
    if (G.debug.bot) botSteer();
    const t0 = performance.now();
    step(dt, dtReal);
    G.stepMs = (G.stepMs || 0) * 0.95 + (performance.now() - t0) * 0.05;
  }
  else if (G.state === 'dying') {
    updateEnemies(dt);
    compactEnemies();
    deathT -= dtReal;
    if (deathT <= 0) endRun(false);
  }

  if (G.bombPulse > 0) {
    G.bombPulse += dtReal * 1.2;
    world.floor.material.uniforms.uPulse.value = G.bombPulse;
    if (G.bombPulse > 1) {
      G.bombPulse = 0;
      world.floor.material.uniforms.uPulse.value = 0;
    }
  }
  const danger = G.player && G.player.invuln > 0.8 && !G.player.dead ? 0.8 : G.boss ? 0.25 : 0;
  const fu = world.floor.material.uniforms.uDanger;
  fu.value += (danger - fu.value) * Math.min(1, dtReal * 4);

  updateEffects(dt);
  if (G.player) updateCamera(dtReal, G.player.x, G.player.z, G.player.vx, G.player.vz);
  renderEnemies();
  renderWeapons();
  if (hintStage) document.getElementById('hint').classList.toggle('hidden', G.state !== 'playing');
  if (G.state !== 'gameover') {
    ui.updateHUD();
    updateBossArrow();
  }
  render(dtReal);
}

const _v = new THREE.Vector3();
function updateBossArrow() {
  const b = G.boss;
  if (!b || G.state !== 'playing') return ui.updateBossArrow(null);
  _v.set(b.x, 1, b.z).project(world.camera);
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (Math.abs(_v.x) < 0.95 && Math.abs(_v.y) < 0.9 && _v.z < 1) return ui.updateBossArrow(null);
  // direction from the screen center, clamped to an inset rectangle
  let dx = _v.x;
  let dy = -_v.y;
  if (_v.z > 1) {
    dx = -dx;
    dy = -dy;
  }
  const k = 1 / Math.max(Math.abs(dx) / 0.86, Math.abs(dy) / 0.72, 0.0001);
  const sx = w / 2 + dx * k * (w / 2);
  const sy = h / 2 + dy * k * (h / 2);
  ui.updateBossArrow({ x: sx, y: sy, angle: Math.atan2(dy * h, dx * w) + Math.PI / 2 });
}

function step(dt, dtReal) {
  G.t += dt;
  updateHint(dtReal);
  updateDirector(dt);
  updateBoss(dt);
  updatePlayer(dt, dtReal);
  updateEnemies(dt);
  updateWeapons(dt);
  updateProjectiles(dt);
  compactEnemies();

  if (G.comboT > 0) {
    G.comboT -= dt;
    if (G.comboT <= 0) G.combo = 0;
  }
  if (input.bombQueued) {
    input.bombQueued = false;
    useBomb();
  }

  // periodic snapshot and mid-run unlocks
  snapTimer += dt;
  if (snapTimer > 20) {
    snapTimer = 0;
    saveSnapshot();
  }
  unlockTimer += dt;
  if (unlockTimer > 5) {
    unlockTimer = 0;
    const fresh = checkUnlocks({ survived: G.t, bosses: G.bossesDefeated });
    for (const s of fresh) {
      ui.toast(`NEW SHIP: ${s.name.toUpperCase()}`, 'gold', 3200);
      G.runUnlocks.push(s.name);
      sfx('unlock');
    }
  }

  const intensity = Math.min(1, G.t / 900 * 0.6 + G.enemies.length / 450 * 0.5);
  setMusicIntensity(G.boss ? 1 : intensity, !!G.boss);

  if (G.player.dead) {
    G.state = 'dying';
    deathT = 1.8;
    setRunSnapshot(null);
    return;
  }
  if (G.victoryT > 0) {
    G.victoryT -= dtReal;
    if (G.victoryT <= 0) {
      G.state = 'victory';
      ui.showVictory();
      sfx('unlock');
      return;
    }
  }
  if (G.debug.bot || G.debug.sim) {
    while (G.pendingLevels > 0) {
      G.pendingLevels--;
      botPick();
    }
    G.botSampleT = (G.botSampleT || 0) + dt;
    if (G.botSampleT >= 30) {
      G.botSampleT = 0;
      botSample();
    }
  } else if (G.pendingLevels > 0) openLevelUp();
}

// Menu backdrop: the selected ship spins over the grid.
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hit = new THREE.Vector3();
function menuScene(dt) {
  const sel = ui.selectedShip ? ui.selectedShip() : SHIPS[0];
  for (const s of SHIPS) {
    const m = getShipMesh(s.id);
    m.visible = s.id === sel.id;
    if (m.visible) {
      // place the ship where the menu's stage area sits on screen
      const r = document.getElementById('ship-stage').getBoundingClientRect();
      const nx = ((r.left + r.width / 2) / window.innerWidth) * 2 - 1;
      const ny = -(((r.top + r.height / 2) / window.innerHeight) * 2 - 1);
      _ray.setFromCamera(_ndc.set(nx, ny), world.camera);
      _plane.constant = -1.2;
      if (_ray.ray.intersectPlane(_plane, _hit)) m.position.set(_hit.x, 1.2 + Math.sin(G.realT * 2) * 0.15, _hit.z);
      m.scale.setScalar(Math.max(2.2, r.height / 42));
      m.rotation.set(0.35, G.realT * 0.8, 0);
    } else {
      m.scale.setScalar(1.35);
    }
  }
  updateEffects(dt);
  if (Math.random() < 0.3) {
    const a = Math.random() * Math.PI * 2;
    trail(Math.cos(a) * 3, Math.sin(a) * 3, [0.3, 0.8, 1.4], 0.7, 1.2, 0.2);
  }
  updateCamera(dt, 0, 3 + Math.sin(G.realT * 0.3) * 1, 0, 0);
  renderEnemies();
  renderWeapons();
}

boot();
