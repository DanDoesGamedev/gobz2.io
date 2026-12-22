# Gobz 2

Endless Pac-Man roguelike in the browser. Eat pips, dash through enemies, pick perks, go deeper.

**Play:** https://dandoesgamedev.github.io/gobz2.io/

The 2024 itch.io jam game is [Gobz 1](https://dandoesathing.itch.io/gobz-ogam).

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Move | Arrows / WASD | On-screen pad |
| Shoot | Space / J | Shoot button |
| Dash | Shift / K | Dash button |

## Features

- **Dash**: 3 straight tiles builds a dash that smashes enemies
- **Endless maze**: generated from 7×7 chunks, repeatable with `?seed=`
- **Biomes**: Mossy Caves, Crypt, Magma Halls, Frost Warrens
- **Perks**: pick 1 of 3 each level, with synergies and rerolls
- **Library**: enemy, body, mutator and perk cards, unlocked as you meet them
- **Goblins**: Standard Sammy, Dasher (depth 3), Eyesac (depth 5), Boomer (60 kills)

## Project

| Path | What |
|---|---|
| `index.html`, `game.js`, `js/` | Page and game logic (vanilla JS, canvas, WebAudio) |
| `data/*.json` | Content (rooms, biomes, enemies, perks, characters) and `tunables.json` feel constants |
| `specs/design.md` | Design plan |
| `specs/decisions.md` | Append-only decisions log |
| `ddgd.json` | Hub card for [dandoesgamedev.github.io](https://dandoesgamedev.github.io/) |
| `scripts/` | Checks (see below). `sim/headless.mjs` runs the real `game.js` in Node |

No build step. Run locally with any static server, e.g. `npx serve`. The pause menu and version badge load from the hub, so they only show on the live site.

## Checks

```
npm test                           # everything below, side by side (CI runs this)
node scripts/validate-manifest.mjs # hub card
node scripts/test-world.mjs        # every floor tile is reachable
node scripts/test-game.mjs         # game rules, played headless in Node
```

Hub screenshots come from the `shots` block in `ddgd.json`.
