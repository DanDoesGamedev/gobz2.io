# Gobz 2 — Design

> **One line:** an endless, procedurally generated Pac-Man roguelike: eat pips to level up, combine a body, two weapons and stacking perks into a build, go deeper through biomes.

| Status | Size | Players | Stack | Based on |
|---|---|---|---|---|
| live 2.0 | weekend + rebuild | solo | Vanilla JS + canvas + WebAudio | Pac-Man; old `gobz`, `gobz_2024`, Gobz 1 (itch, OGAM 2024); Drive "Gobz (Puckmazer) Design Document" |

**Kill if:** two builds feel the same to play.

## 1. Core loop
Move through the endless maze → eat pips (XP) → level up → pick 1 of 3 perks (or reroll, or skip for a heart) → go deeper (new biome, harder enemies) → die → score, best, seed.

- **Hook:** builds. **The body decides how you play, weapons decide how you kill, passives bend both.** Upgrades work with several weapons or bodies, so perks multiply each other (Nova Drift, action RPG roguelites). Some runs are meant to be far stronger than others.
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
| `data/perks.json` | a perk | `slot`, `mods` (stat add/mul), `requires` (any one of), `fuse` (one from every group), `excludes` (opposites), `stat` |
| `data/characters.json` | a character | `start` perks, `unlock` goal (`depth`, `runs`, `kills`, `bosses`, `library`) |
| `data/mutators.json` | a mutator | multipliers, `behaviour`, `dark`, `icon` |
| `data/tunables.json` | feel constants | speeds, cooldowns, XP, light, enemy speed mul |

## 4. Rules
- **Move**: hold a direction (or drag on touch). Release to stop. Facing is always one of four directions.
- **Slots**: one body, two weapons. A third weapon asks which to drop; upgrades of what you drop go offline until something they work with is back. Passives are unlimited, but opposites shut each other out.
- **Weapons**: Shoot, Sword, Dash, Blast and Barrier have a button; Mines, Lance, Shield, Minions and Chain Ball work by themselves. All in `js/weapons.js`.
- **Movement abilities** (Dash, Leap, Hopper's hop, Wall Phase, Bounce) share one set of upgrades.

### Perk rules
- **Boosts** (`slot: boost`): one line each, one big plus and one clear minus to a parallel stat (+75% damage, −25% recharge speed). Each can be taken twice. **Boosts come in pairs and the other one locks** (Heavy / Quick Hands, Big Stuff / Far Reach, Sharp Eye / One More, Light Feet / Tough). An offer has at most one unless nothing else is left (`boostChance`), so there is often a simple card to weigh against the twists.
- **Branches** (`slot: branch`): each boost opens two that change how you play, and taking one locks the other. They are always offered together (`forkChance`).
- **Telegraphing**: a card says what it locks (🔒) and what it opens ("Then pick one"); the tree shows each pair face to face and says which pick locked a perk.
- **No small bumps.** If a boost cannot be felt on the next enemy it is too small.
- **Every passive has an upside and a price**, and the price changes what you do (where you stand, when you move, what you fight), not just a number. Quick Learner is Sammy's own and the one exception.
- **Opposites** (`excludes`, named on both rows): Thick Hide / Second Skin, Swarm / One Big Thing, Long Arm / In Your Face, Full Tilt / Dig In, Dig In / Never Stop, Kill Rush / Pip Charge, Magnet / Backstab, Quick Feet / Long Haul, Spread / Boom Shot.
- **Your own perks can hurt you but never take your last heart** (Afterburner, Chain Reaction, Bloodthirst).
- **Every body has at least two ways to change how it plays**: its own upgrades, or the movement upgrades.
- **Fusions** (`slot: fusion`): offered only when you own a perk from each group; `fusionChance` keeps a card free for one. Each turns two parts into something new and takes something away.
- **Skip**: heals a heart, or gives a reroll at full health.

| Weapon | What it is for |
|---|---|
| Shoot | aimed, one target at range; forks into Spread (wide, short) or Boom Shot (area, slow) |
| Sword | aimed, close arc |
| Blast | panic button: everything round you |
| Barrier | a dome you place: hold ground, safe inside |
| Shield | no damage by itself: shoves what you face, walls do the hurting |
| Lance | charge: damage follows speed |
| Mines | trail behind you |
| Minions | hunt for you |
| Chain Ball | steady ring at arm's length |
| Dash | move through enemies |

### Shared stats
| Stat | Effect |
|---|---|
| Damage | every hit |
| Haste | cooldowns, timers, swing and spin speed |
| Size | blast, mine, blade and ball size |
| Range | reach, shot life, chain length; widens Blast, throws the Barrier ahead of you, shoves further |
| Extra | one more shot, mine, blade, minion, ball, shield or charge |
| Crit | chance of triple damage |

What each does per weapon is in `data/stats.json` and shown on the perk card.

- Pip = 10 score and 1 XP; level n needs `10 + 6(n-1)` XP. Rerolls: 3, +1 per 100 pips. A heart appears every 30 pips. You start with 4 hearts.
- **Threat** = depth + `threatGrowth` × minutes². Enemy and boss health both grow by `enemyHpPerRing` for each point.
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
