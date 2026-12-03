// Persistent data in localStorage. Every access is wrapped so the game still runs
// when storage is blocked (private mode, disabled site data).
import { SHIPS } from './data/ships.js';

const KEY = 'hivebreaker_v1';
const RUN_KEY = 'hivebreaker_v1_run';

function readJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function writeJSON(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage unavailable */ }
}

const defaults = {
  best: { normal: 0, hard: 0 },
  bestTime: { normal: 0, hard: 0 },
  kills: 0,
  bossesBest: 0,
  maxSurvive: 0,
  unlocked: ['vanguard'],
  hard: false,
  ship: 'vanguard',
  mode: 'normal',
  sound: true,
  music: true,
  vibe: true,
  fx: true,
  control: 'joystick',
  sens: 1,
  lefty: false,
  tutorial: false,
};

const loaded = readJSON(KEY) || {};
export const saveData = {
  ...defaults,
  ...loaded,
  best: { ...defaults.best, ...(loaded.best || {}) },
  bestTime: { ...defaults.bestTime, ...(loaded.bestTime || {}) },
};
if (!saveData.unlocked.includes('vanguard')) saveData.unlocked.push('vanguard');

export function persist() {
  writeJSON(KEY, saveData);
}

export function getRunSnapshot() {
  const s = readJSON(RUN_KEY);
  return s && s.v === 1 ? s : null;
}
export function setRunSnapshot(snap) {
  writeJSON(RUN_KEY, snap ? { v: 1, ...snap } : null);
}

// Check unlock conditions. Returns the ships unlocked by this call.
export function checkUnlocks({ survived = 0, bosses = 0 } = {}) {
  saveData.maxSurvive = Math.max(saveData.maxSurvive, survived);
  saveData.bossesBest = Math.max(saveData.bossesBest, bosses);
  const fresh = [];
  for (const ship of SHIPS) {
    if (!ship.unlock || saveData.unlocked.includes(ship.id)) continue;
    const u = ship.unlock;
    const ok =
      (u.type === 'survive' && saveData.maxSurvive >= u.value) ||
      (u.type === 'kills' && saveData.kills >= u.value) ||
      (u.type === 'boss' && saveData.bossesBest >= u.value);
    if (ok) {
      saveData.unlocked.push(ship.id);
      fresh.push(ship);
    }
  }
  if (fresh.length) persist();
  return fresh;
}
