// Weapon and passive definitions, stat calculation, level-up card rolls.
import { G } from './state.js';
import { shipById } from './data/ships.js';

export const WEAPONS = {
  laser: {
    name: 'Pulse Laser', short: 'PL', color: '#2ef2ff', passive: 'overclock',
    evo: 'Photon Lance', evoDesc: 'Massive piercing beams that cut through everything.',
    desc: [
      'Fires bolts at the nearest enemy.',
      '+1 bolt.',
      'More damage. Bolts pierce 1 enemy.',
      '+1 bolt. Faster fire.',
      '+1 bolt. Bolts pierce 2 enemies.',
    ],
  },
  missiles: {
    name: 'Homing Missiles', short: 'HM', color: '#ff8a3c', passive: 'payload',
    evo: 'Cluster Swarm', evoDesc: 'Missile volleys that burst into a swarm of mini missiles.',
    desc: [
      'Launches a missile that hunts enemies and explodes.',
      '+1 missile.',
      'Bigger blasts, more damage.',
      '+1 missile.',
      '+1 missile. Faster launches.',
    ],
  },
  blades: {
    name: 'Orbit Blades', short: 'OB', color: '#4dff8a', passive: 'thrusters',
    evo: 'Halo Saws', evoDesc: 'A wide, pulsing ring of eight saws.',
    desc: [
      'Two blades circle your ship and slice anything they touch.',
      '+1 blade.',
      'Wider orbit, more damage.',
      '+1 blade. Faster spin.',
      '+1 blade. More damage.',
    ],
  },
  lightning: {
    name: 'Chain Lightning', short: 'CL', color: '#8fb2ff', passive: 'capacitor',
    evo: 'Storm Core', evoDesc: 'Near-constant lightning that forks into crowds.',
    desc: [
      'Zaps an enemy and jumps to 2 more.',
      '+1 jump.',
      'More damage. Faster strikes.',
      '+1 jump.',
      '+2 jumps. More damage.',
    ],
  },
  nova: {
    name: 'Plasma Nova', short: 'PN', color: '#d18bff', passive: 'magnet',
    evo: 'Singularity', evoDesc: 'A huge field that slows and crushes everything inside.',
    desc: [
      'A plasma field burns enemies near your ship.',
      'Larger field.',
      'More damage. Faster pulses.',
      'Larger field.',
      'More damage. Faster pulses.',
    ],
  },
};

export const PASSIVES = {
  overclock: { name: 'Overclock', short: 'OC', color: '#7ff9ff', max: 5, desc: '+8% fire rate for lasers and missiles.' },
  payload: { name: 'Payload', short: 'PY', color: '#ffb36b', max: 5, desc: '+12% blast, orbit and field size.' },
  thrusters: { name: 'Thrusters', short: 'TH', color: '#9dffbd', max: 5, desc: '+7% move speed.' },
  capacitor: { name: 'Capacitor', short: 'CP', color: '#b5c9ff', max: 5, desc: '-7% cooldowns for lightning, nova and dash.' },
  magnet: { name: 'Magnet', short: 'MG', color: '#e8b8ff', max: 5, desc: '+35% gem pickup range.' },
  armor: { name: 'Armor', short: 'AR', color: '#ff6b85', max: 3, desc: '+1 max life and repair 1 life.' },
  lucky: { name: 'Lucky Core', short: 'LC', color: '#ffd34d', max: 5, desc: '+10% XP and +15% bomb charge.' },
};

export function computeStats() {
  const ship = shipById(G.shipId);
  const p = (id) => G.passives[id] || 0;
  const s = G.stats;
  s.speed = 9 * ship.speed * (1 + 0.07 * p('thrusters'));
  s.dmg = ship.dmg * (1 + 0.06 * (G.power || 0));
  s.rate = 1 - 0.08 * p('overclock');
  s.area = 1 + 0.12 * p('payload');
  s.cd = ship.cd * (1 - 0.07 * p('capacitor'));
  s.magnet = 3.4 * (1 + 0.35 * p('magnet'));
  s.xp = 1 + 0.1 * p('lucky');
  s.bombRate = 1 + 0.15 * p('lucky');
  s.dashCd = 2.6 * ship.dashCd * (1 - 0.07 * p('capacitor'));
  s.maxLives = ship.lives + p('armor');
  return s;
}

export function addWeapon(id) {
  if (G.weapons.find((w) => w.id === id)) return;
  G.weapons.push({ id, level: 1, evolved: false, timer: 0.5 });
}

function weightedPick(list) {
  let total = 0;
  for (const o of list) total += o.weight;
  let r = Math.random() * total;
  for (let i = 0; i < list.length; i++) {
    r -= list[i].weight;
    if (r <= 0) return i;
  }
  return list.length - 1;
}

export function rollCards(n = 3) {
  const opts = [];
  const ownedPassives = Object.keys(G.passives);
  for (const w of G.weapons) {
    const def = WEAPONS[w.id];
    if (w.evolved) continue;
    if (w.level >= 5) {
      if (G.passives[def.passive]) opts.push({ kind: 'evo', id: w.id, weight: 1000 });
    } else {
      opts.push({ kind: 'wup', id: w.id, weight: 10 });
    }
  }
  if (G.weapons.length < 4) {
    for (const id of Object.keys(WEAPONS)) {
      if (!G.weapons.find((w) => w.id === id)) opts.push({ kind: 'wnew', id, weight: 6 });
    }
  }
  for (const id of ownedPassives) {
    if (G.passives[id] < PASSIVES[id].max) opts.push({ kind: 'pup', id, weight: 6 });
  }
  if (ownedPassives.length < 4) {
    for (const id of Object.keys(PASSIVES)) {
      if (!G.passives[id]) {
        // passives that pair with an owned weapon show up more often
        const pairs = G.weapons.some((w) => WEAPONS[w.id].passive === id);
        opts.push({ kind: 'pnew', id, weight: pairs ? 8 : 4 });
      }
    }
  }
  const out = [];
  while (out.length < n && opts.length) {
    const i = weightedPick(opts);
    out.push(opts[i]);
    opts.splice(i, 1);
  }
  // build complete: offer stackable power and support cards
  if (out.length < n && (G.power || 0) < 15) out.push({ kind: 'power', id: 'power' });
  if (out.length < n) out.push({ kind: 'heal', id: 'heal' });
  if (out.length < n) out.push({ kind: 'score', id: 'score' });
  return out.map(describeCard);
}

function describeCard(o) {
  if (o.kind === 'evo') {
    const d = WEAPONS[o.id];
    return { ...o, title: d.evo, tag: 'EVOLUTION', desc: d.evoDesc, color: '#ffd34d', short: '★' };
  }
  if (o.kind === 'wup' || o.kind === 'wnew') {
    const d = WEAPONS[o.id];
    const w = G.weapons.find((x) => x.id === o.id);
    const lv = w ? w.level + 1 : 1;
    return { ...o, title: d.name, tag: o.kind === 'wnew' ? 'NEW WEAPON' : `WEAPON LV ${lv}`, desc: d.desc[lv - 1], color: d.color, short: d.short, lv, max: 5 };
  }
  if (o.kind === 'pup' || o.kind === 'pnew') {
    const d = PASSIVES[o.id];
    const lv = (G.passives[o.id] || 0) + 1;
    const pairs = Object.entries(WEAPONS).find(([, w]) => w.passive === o.id);
    const hint = pairs ? ` Evolves ${pairs[1].name}.` : '';
    return { ...o, title: d.name, tag: o.kind === 'pnew' ? 'NEW PASSIVE' : `PASSIVE LV ${lv}`, desc: d.desc + (o.kind === 'pnew' ? hint : ''), color: d.color, short: d.short, lv, max: d.max };
  }
  if (o.kind === 'power') return { ...o, title: 'Power Core', tag: `STACKS ${G.power || 0}/15`, desc: '+6% damage for every weapon.', color: '#ff5ad1', short: 'PW' };
  if (o.kind === 'heal') return { ...o, title: 'Repair', tag: 'SUPPORT', desc: 'Restore 1 life.', color: '#ff6b85', short: '+' };
  return { ...o, title: 'Bounty', tag: 'SUPPORT', desc: '+2,500 score.', color: '#ffd34d', short: '$' };
}

export function applyCard(card) {
  switch (card.kind) {
    case 'evo': {
      const w = G.weapons.find((x) => x.id === card.id);
      if (w) w.evolved = true;
      break;
    }
    case 'wnew':
      addWeapon(card.id);
      break;
    case 'wup': {
      const w = G.weapons.find((x) => x.id === card.id);
      if (w) w.level = Math.min(5, w.level + 1);
      break;
    }
    case 'pnew':
    case 'pup':
      G.passives[card.id] = (G.passives[card.id] || 0) + 1;
      if (card.id === 'armor') {
        computeStats();
        G.player.lives = Math.min(G.stats.maxLives, G.player.lives + 1);
      }
      break;
    case 'power':
      G.power = (G.power || 0) + 1;
      break;
    case 'heal':
      G.player.lives = Math.min(G.stats.maxLives, G.player.lives + 1);
      break;
    case 'score':
      G.score += 2500;
      break;
  }
  computeStats();
}
