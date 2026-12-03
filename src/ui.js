// HUD, menus, level-up cards, toasts. Plain DOM.
import { G } from './state.js';
import { SHIPS } from './data/ships.js';
import { WEAPONS, PASSIVES } from './upgrades.js';
import { saveData } from './save.js';
import { comboMult } from './enemies.js';

const $ = (id) => document.getElementById(id);
const el = {};

export function initUI() {
  for (const id of [
    'hud', 'hud-time', 'hud-level', 'hud-score', 'hud-kills', 'xpfill', 'hud-lives', 'hud-combo',
    'bossbar', 'boss-name', 'boss-fill', 'loadout', 'dash-ring', 'bomb-ring', 'btn-bomb', 'btn-dash',
    'toasts', 'menu', 'ship-card', 'menu-best', 'btn-continue', 'levelup', 'cards', 'pause',
    'gameover', 'go-title', 'go-score', 'go-stats', 'go-newbest', 'go-unlocks', 'victory',
    'victory-unlocks', 'loading', 'loading-text', 'help', 'settings', 'pause-loadout', 'evo-table',
    'vignette', 'boss-arrow', 'hint', 'btn-reroll', 'pause-stats',
  ]) el[id] = $(id);
  // evolution table on the help screen
  let html = '<div class="h">Weapon</div><div class="h">+ Passive</div><div class="h">= Evolution</div>';
  for (const w of Object.values(WEAPONS)) {
    html += `<div>${w.name}</div><div>${PASSIVES[w.passive].name}</div><div class="e">${w.evo}</div>`;
  }
  el['evo-table'].innerHTML = html;
}

export function show(id) {
  el[id]?.classList.remove('hidden');
}
export function hide(id) {
  el[id]?.classList.add('hidden');
}
export function hideScreens() {
  for (const id of ['menu', 'levelup', 'pause', 'gameover', 'victory', 'help', 'settings']) hide(id);
}

export function setLoading(text) {
  if (el['loading-text']) el['loading-text'].textContent = text;
}

export function toast(text, cls = 'info', ms = 2400) {
  const box = el.toasts || $('toasts');
  if (!box) return;
  const t = document.createElement('div');
  t.className = `toast ${cls}`;
  t.textContent = text;
  t.style.animationDuration = `${ms}ms`;
  box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => t.remove(), ms + 50);
}

const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const fmt = (n) => Math.floor(n).toLocaleString('en-US');

// ---------- HUD ----------
const last = {};
function setText(id, v) {
  if (last[id] === v) return;
  last[id] = v;
  el[id].textContent = v;
}

export function updateHUD() {
  const p = G.player;
  setText('hud-time', fmtTime(G.t));
  setText('hud-level', `LV ${G.level}`);
  setText('hud-score', fmt(G.score));
  setText('hud-kills', `${fmt(G.kills)} kills`);
  const xpw = `${Math.min(100, (G.xp / G.xpNext) * 100).toFixed(1)}%`;
  if (last.xp !== xpw) {
    last.xp = xpw;
    el.xpfill.style.width = xpw;
  }
  const livesKey = `${p.lives}/${G.stats.maxLives}`;
  if (last.lives !== livesKey) {
    last.lives = livesKey;
    let h = '';
    for (let i = 0; i < G.stats.maxLives; i++) h += `<div class="life${i < p.lives ? '' : ' empty'}"></div>`;
    el['hud-lives'].innerHTML = h;
  }
  const combo = G.combo >= 10 ? `x${comboMult().toFixed(1)}  ${G.combo} COMBO` : '';
  if (last.combo !== combo) {
    if (G.combo >= 10 && G.combo % 25 === 0) {
      el['hud-combo'].classList.add('pop');
      setTimeout(() => el['hud-combo'].classList.remove('pop'), 90);
    }
    last.combo = combo;
    el['hud-combo'].textContent = combo;
  }
  // boss bar
  const b = G.boss;
  if (b) {
    el.bossbar.classList.remove('hidden');
    setText('boss-name', b.name.toUpperCase());
    el['boss-fill'].style.width = `${Math.max(0, (b.hp / b.maxHp) * 100)}%`;
  } else if (!el.bossbar.classList.contains('hidden')) {
    el.bossbar.classList.add('hidden');
  }
  // dash and bomb rings
  const C = 276.5;
  const dashF = G.stats.dashCd ? 1 - G.dashCd / G.stats.dashCd : 1;
  el['dash-ring'].style.strokeDashoffset = String(C * (1 - dashF));
  el['bomb-ring'].style.strokeDashoffset = String(C * (1 - G.bomb / 100));
  const ready = G.bomb >= 100;
  if (last.bombReady !== ready) {
    last.bombReady = ready;
    el['btn-bomb'].classList.toggle('ready', ready);
  }
  // loadout
  const lk = G.weapons.map((w) => w.id + w.level + w.evolved).join() + JSON.stringify(G.passives);
  if (last.loadout !== lk) {
    last.loadout = lk;
    el.loadout.innerHTML = chipsHTML();
  }
  // low-life warning
  const low = p.lives === 1 && !p.dead;
  if (last.low !== low) {
    last.low = low;
    el.vignette.classList.toggle('on', low);
  }
}

function pips(lv, max = 5) {
  let h = '<span class="pips">';
  for (let i = 0; i < max; i++) h += `<i class="pip${i < lv ? ' on' : ''}"></i>`;
  return h + '</span>';
}

function chipsHTML() {
  let h = '';
  for (const w of G.weapons) {
    const d = WEAPONS[w.id];
    h += w.evolved
      ? `<div class="chip evo" style="--c:#ffd34d">★ ${d.short}</div>`
      : `<div class="chip" style="--c:${d.color}">${d.short}${pips(w.level)}</div>`;
  }
  for (const [id, lv] of Object.entries(G.passives)) {
    const d = PASSIVES[id];
    h += `<div class="chip" style="--c:${d.color}">${d.short}${pips(lv, d.max)}</div>`;
  }
  return h;
}

// Arrow at the screen edge pointing to an off-screen boss.
export function updateBossArrow(screen) {
  const a = el['boss-arrow'];
  if (!screen) {
    if (!a.classList.contains('hidden')) a.classList.add('hidden');
    return;
  }
  a.classList.remove('hidden');
  a.style.transform = `translate(${screen.x}px, ${screen.y}px) rotate(${screen.angle}rad)`;
}

export function showHint(text) {
  $('hint-text').textContent = text;
  el.hint.classList.remove('hidden');
}
export function hideHint() {
  el.hint.classList.add('hidden');
}

function loadoutHTML() {
  let h = '';
  for (const w of G.weapons) {
    const d = WEAPONS[w.id];
    h += w.evolved
      ? `<div class="lo-item evo" style="--c:#ffd34d">★ ${d.evo}</div>`
      : `<div class="lo-item" style="--c:${d.color}">${d.name} ${w.level}</div>`;
  }
  for (const [id, lv] of Object.entries(G.passives)) {
    h += `<div class="lo-item" style="--c:${PASSIVES[id].color}">${PASSIVES[id].name} ${lv}</div>`;
  }
  return h;
}

export function resetHUDCache() {
  for (const k in last) delete last[k];
}

// ---------- level up ----------
export function showLevelUp(cards, onPick, reroll = null) {
  const rb = el['btn-reroll'];
  rb.textContent = `REROLL (${G.rerolls})`;
  rb.disabled = G.rerolls <= 0;
  rb.onclick = () => {
    if (G.rerolls <= 0 || !reroll) return;
    G.rerolls--;
    showLevelUp(reroll(), onPick, reroll);
  };
  const box = el.cards;
  box.innerHTML = '';
  let picked = false;
  for (const c of cards) {
    const b = document.createElement('button');
    b.className = `card${c.kind === 'evo' ? ' evo' : ''}`;
    b.style.setProperty('--c', c.color);
    const lvl = c.lv ? pips(c.lv, c.max || 5) : '';
    b.innerHTML = `<div class="card-icon">${c.short}</div><div class="card-body"><div class="card-tag">${c.tag} ${lvl}</div><div class="card-title">${c.title}</div><div class="card-desc">${c.desc}</div></div>`;
    b.addEventListener('click', () => {
      if (picked) return;
      picked = true;
      onPick(c);
    });
    box.appendChild(b);
  }
  // short delay so a finger still on the screen does not pick by accident
  box.style.pointerEvents = 'none';
  setTimeout(() => (box.style.pointerEvents = ''), 350);
  show('levelup');
}

// ---------- menu ----------
let shipIdx = 0;
export function renderMenu() {
  shipIdx = Math.max(0, SHIPS.findIndex((s) => s.id === saveData.ship));
  renderShipCard();
  const b = saveData.best;
  el['menu-best'].innerHTML =
    `Best: <b>${fmt(b.normal)}</b>` + (saveData.hard ? ` · Hard: <b>${fmt(b.hard)}</b>` : '') +
    `<br>Lifetime kills: ${fmt(saveData.kills)}`;
  document.querySelectorAll('.mode-btn').forEach((m) => {
    const locked = m.dataset.mode === 'hard' && !saveData.hard;
    m.classList.toggle('locked', locked);
    m.textContent = locked ? 'HARD 🔒' : m.dataset.mode.toUpperCase();
    m.classList.toggle('active', m.dataset.mode === (saveData.hard ? saveData.mode : 'normal'));
  });
}

export function cycleShip(dir) {
  shipIdx = (shipIdx + dir + SHIPS.length) % SHIPS.length;
  renderShipCard();
}

export function selectedShip() {
  return SHIPS[shipIdx];
}

function renderShipCard() {
  const s = SHIPS[shipIdx];
  const unlocked = saveData.unlocked.includes(s.id);
  const card = el['ship-card'];
  card.style.setProperty('--c', s.color);
  card.classList.toggle('locked', !unlocked);
  const dots = SHIPS.map((x, i) => `<div class="dot${i === shipIdx ? ' on' : ''}"></div>`).join('');
  card.innerHTML =
    `<div class="ship-name">${s.name.toUpperCase()}</div>` +
    `<div class="ship-weapon">${WEAPONS[s.weapon].name}</div>` +
    `<div class="ship-trait">${s.trait}</div>` +
    (unlocked ? '' : `<div class="lock">🔒 ${s.unlock.text}</div>`) +
    `<div class="ship-dots">${dots}</div>`;
  if (unlocked) saveData.ship = s.id;
}

// ---------- game over ----------
export function showGameOver({ victory, newBest }) {
  el['go-title'].textContent = victory ? 'HIVE BROKEN' : 'SHIP DESTROYED';
  el['go-newbest'].classList.toggle('hidden', !newBest);
  el['go-score'].textContent = fmt(G.score);
  const best = saveData.best[G.mode];
  el['go-stats'].innerHTML =
    `<span>Time</span><b>${fmtTime(G.t)}</b>` +
    `<span>Kills</span><b>${fmt(G.kills)}</b>` +
    `<span>Level</span><b>${G.level}</b>` +
    `<span>Bosses</span><b>${G.bossesDefeated}</b>` +
    `<span>Best combo</span><b>${fmt(G.bestCombo)}</b>` +
    `<span>Best (${G.mode})</span><b>${fmt(best)}</b>`;
  el['go-unlocks'].textContent = G.runUnlocks.length ? `Unlocked: ${G.runUnlocks.join(', ')}` : '';
  show('gameover');
}

export function showPause() {
  el['pause-stats'].innerHTML =
    `<span>Time</span><b>${fmtTime(G.t)}</b><span>Score</span><b>${fmt(G.score)}</b>` +
    `<span>Kills</span><b>${fmt(G.kills)}</b><span>Level</span><b>${G.level}</b>`;
  el['pause-loadout'].innerHTML = loadoutHTML();
  show('pause');
}

export function showVictory() {
  el['victory-unlocks'].textContent = G.runUnlocks.length ? `Unlocked: ${G.runUnlocks.join(', ')}` : '';
  show('victory');
}
