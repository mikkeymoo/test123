# Hivebreaker

A neon 3D swarm-survivor game for your phone. You fly a ship over a glowing grid, your weapons fire on their own, and hundreds of alien drones close in. Collect XP gems, stack upgrades, evolve your weapons, and survive five bosses to break the hive.

**Play:** https://mikkeymoo.github.io/test123/ (live once GitHub Pages is on, see below)

## How to play

- **Drag** anywhere to fly. The ship follows your thumb's motion, so your finger never covers it.
- Weapons **fire on their own**.
- **Double-tap** (or the DASH button) to burst forward with a moment of invulnerability.
- Kills charge the **BOMB**. Tap it to wipe the screen.
- Grab **XP gems** to level up, then pick 1 of 3 upgrades.
- Max a weapon to level 5 and own its paired passive to **evolve** it.
- Bosses arrive at minutes 3, 6, 9, 12 and 15. Beat The Queen to win, then keep going in endless mode.

| Weapon | Paired passive | Evolution |
|---|---|---|
| Pulse Laser | Overclock | Photon Lance |
| Homing Missiles | Payload | Cluster Swarm |
| Orbit Blades | Thrusters | Halo Saws |
| Chain Lightning | Capacitor | Storm Core |
| Plasma Nova | Magnet | Singularity |

Ships unlock as you play: Striker (survive 5 minutes), Warden (2,000 lifetime kills), Tempest (beat the Coil Serpent), Phantom (beat The Queen). Beating The Queen also unlocks Hard mode.

Your best score, unlocks and settings stay on your phone. If you leave mid-run, the game saves every 20 seconds and offers **Continue** on the menu.

## Turn on GitHub Pages (one time)

1. Repo **Settings > General > Danger Zone > Change visibility > Public** (free Pages needs a public repo).
2. **Settings > Pages > Source: GitHub Actions**.
3. Merge to `main`. The `Deploy to GitHub Pages` workflow publishes the site, and every later push to `main` redeploys it.

## Run it locally

The game is plain HTML and JavaScript modules with no build step. Serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 (use your computer's LAN address to try it on your phone). Three.js loads from the jsDelivr CDN, so you need an internet connection.

## Tuning

- Difficulty curve: `difficultyAt()` in `src/director.js` (spawn rate, enemy health, speed, enemy mix).
- Weapon numbers: the tables at the top of the weapon section in `src/weapons.js`.
- Boss health and score: `BOSS_DEFS` in `src/bosses.js`.
- Ships: `src/data/ships.js`.

### Debug flags

Add `?debug=` with comma-separated flags to the URL:

| Flag | Effect |
|---|---|
| `boss1` to `boss5` | Start a few seconds before that boss with a matching loadout |
| `god` | No damage |
| `evo` | Start with four evolved weapons |
| `stress` | Spawn 440 enemies at once |
| `levelup` | Open the level-up screen right away |
| `bomb` | Start with a full bomb |
| `fast` | Run game time 3x faster |
| `hifx` | Turn off the automatic graphics downgrade |

## Project layout

```
index.html          page shell, HUD and menus
style.css           all styles
src/main.js         boot, game loop, run lifecycle, saving
src/world.js        scene, camera, floor shader, stars, bloom, quality guard
src/player.js       ship models, movement, dash, damage
src/enemies.js      swarm enemies, shots, gems, pickups, kills
src/weapons.js      weapons, projectiles, evolutions
src/bosses.js       the five bosses
src/director.js     difficulty curve, spawning, surges, boss timing
src/upgrades.js     weapon and passive data, level-up cards, stats
src/effects.js      particles, beams, rings, shake, slow-mo, vibration
src/audio.js        synth sound effects and generated music
src/ui.js           HUD, menus, cards, toasts
src/save.js         localStorage save data and unlocks
src/collide.js      spatial grid for collisions
src/pool.js         instanced mesh pools
src/data/ships.js   ship definitions
```
