// Ship definitions. Stats are multipliers on the base values in upgrades.js.
export const SHIPS = [
  {
    id: 'vanguard', name: 'Vanguard', color: '#2ef2ff', weapon: 'laser',
    trait: 'Balanced all-rounder.',
    lives: 3, speed: 1, dmg: 1, cd: 1, dashCd: 1,
    unlock: null,
  },
  {
    id: 'striker', name: 'Striker', color: '#ff6a3c', weapon: 'missiles',
    trait: '+15% damage, 1 less life.',
    lives: 2, speed: 1.05, dmg: 1.15, cd: 1, dashCd: 1,
    unlock: { type: 'survive', value: 300, text: 'Survive 5 minutes' },
  },
  {
    id: 'warden', name: 'Warden', color: '#4dff8a', weapon: 'blades',
    trait: '+1 life, 10% slower.',
    lives: 4, speed: 0.9, dmg: 1, cd: 1, dashCd: 1,
    unlock: { type: 'kills', value: 2000, text: 'Reach 2,000 lifetime kills' },
  },
  {
    id: 'tempest', name: 'Tempest', color: '#6c8cff', weapon: 'lightning',
    trait: '15% faster cooldowns.',
    lives: 3, speed: 1, dmg: 1, cd: 0.85, dashCd: 1,
    unlock: { type: 'boss', value: 3, text: 'Defeat the Coil Serpent' },
  },
  {
    id: 'phantom', name: 'Phantom', color: '#d18bff', weapon: 'nova',
    trait: 'Dash recharges twice as fast.',
    lives: 3, speed: 1.08, dmg: 1, cd: 1, dashCd: 0.5,
    unlock: { type: 'boss', value: 5, text: 'Defeat The Queen' },
  },
];

export const shipById = (id) => SHIPS.find((s) => s.id === id) || SHIPS[0];
