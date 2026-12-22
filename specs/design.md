# Gobz 2 — Design

> **One line:** an endless, procedurally generated Pac-Man roguelike: eat pips to level up, combine a body, two weapons and stacking perks into a build, go deeper through biomes.

| Status | Size | Players | Stack | Based on |
|---|---|---|---|---|
| live 1.8 | weekend + rebuild | solo | Vanilla JS + canvas + WebAudio | Pac-Man; old `gobz`, `gobz_2024`, Gobz 1 (itch, OGAM 2024); Drive "Gobz (Puckmazer) Design Document" |

**Kill if:** two builds feel the same to play.

## 1. Core loop
Move through the endless maze → eat pips (XP) → level up → pick 1 of 3 perks (reroll available) → go deeper (new biome, harder enemies) → die → score, best, seed.

- **Hook:** builds. Upgrades work with several weapons or bodies, so perks multiply each other (Nova Drift, action RPG roguelites).
- **Length:** 10 to 15 minutes for a decent run. Danger grows with depth and, slowly at first then steeply, with time, so a run always builds to a finish.
- **Fail state:** lose all hearts. **Endless by design** (answer on #16); Escape mode adds a win: a portal at depth 16.

## 2. World
- Chunks of 7×7 tiles; each is a 5×5 room template (`data/rooms.json`, rotated/mirrored) inside a wall ring with a door in the middle of each edge.
- Every chunk is connected to the origin chunk by a spanning rule (each chunk always opens toward the origin); other edges open by `loopChance`.
- Biome = `ring / biomeSpan` (ring = Chebyshev chunk distance from the start, `biomeSpan` = 8): Mossy Caves → Crypt → Magma Halls → Frost Warrens, repeating. The boss of a biome wakes as you leave it.
- Deterministic from `?seed=`. Chunks load around the player and unload beyond `keepRadius`.
- `node scripts/test-world.mjs` checks every floor tile is reachable for several seeds.

## 3. Content as data
| File | One row is | Key fields |
|---|---|---|
| `data/rooms.json` | a room template | `rows` (5×5), `weight` |
| `data/biomes.json` | a biome | colours, `enemies`, `traps`, `music`, `fx` (particle, tint, shimmer) |
| `data/enemies.json` | an enemy | `behaviour`, `speed`, `sight`, `hp`, `desc`, optional `from` (depth) and abilities `shoot`, `bomb`, `rush`, `aura`, `guard`, `pack` (run by `js/enemies.js`; sprite per id in `js/sprites.js`) |
| `data/bodies.json` | an enemy body ability | `id`, `desc` |
| `data/bosses.json` | a boss | `hp`, `speed`, `attacks` |
| `data/stats.json` | a shared stat | what it means for each weapon |
| `data/tips.json` | a first-run tip | `when`, `done`, `text`, `touch` |
| `data/perks.json` | a perk | `slot`, `mods` (stat add/mul), `requires` (any one of), `ranks`, `stat` |
| `data/characters.json` | a character | `start` perks, `unlock` goal (`depth`, `runs`, `kills`, `bosses`, `library`) |
| `data/mutators.json` | a mutator | multipliers, `behaviour`, `dark`, `icon` |
| `data/tunables.json` | feel constants | speeds, cooldowns, XP, light, enemy speed mul |

## 4. Rules
- **Move**: hold a direction (or drag on touch). Release to stop. Facing is always one of four directions.
- **Slots**: one body, two weapons. A third weapon asks which to drop; upgrades of what you drop go offline until something they work with is back. Passives are unlimited.
- **Weapons**: Shoot, Sword, Dash and Blast have a button; Mines, Barrier, Lance, Shield, Minions and Chain Ball work by themselves. All in `js/weapons.js`.
- **Movement abilities** (Dash, Leap, Hopper's hop, Wall Phase, Bounce) share one set of upgrades.

### Shared stats
| Stat | Effect |
|---|---|
| Damage | every hit |
| Haste | cooldowns, timers, swing and spin speed |
| Size | blast, mine, blade and ball size |
| Range | reach, shot life, chain length; pushes Blast and Barrier out ahead of you |
| Extra | one more shot, mine, swing, minion, ball or charge |
| Crit | chance of triple damage |

What each does per weapon is in `data/stats.json` and shown on the perk card.

- Pip = 10 score and 1 XP; level n needs `10 + 6(n-1)` XP. Rerolls: 3, +1 per 100 pips. A heart appears every 40 pips.
- **Contact**: costs a heart (1.5s invulnerable) unless dashing. Every special attack warns first.
- **Light**: the maze is dim; you, enemies (a little) and modified enemies (more) light it. Biomes other than yours are muted and light up as you enter.
- **Library**: cards for enemies, bodies, mutators and perks; an enemy unlocks after 1s on screen.
- **Unlocks**: in `data/characters.json`; once open, a goblin stays open.

## 5. Screens
Title (Mutators, Library, Settings) → Play ⇄ Perk pick / Perk tree / Pause (build as a hex flower) → Game over → Play or Title.

## 6. Prior art and sources
- `gobz` (Godot 3): the dash rule, pips. `gobz_2024` (Godot 4): 7×7 room chunks with biomes, drifting collectables. Gobz OGAM (itch).
- Drive design doc (2022, notes 2024): pickups, enemy body types, mutators, characters, meta-progression: parked as questions, see #20.

## 7. Ideas parked
More bosses per biome; daily seed. Open an issue to pull any of these in.
