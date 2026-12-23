# Gobz 2

Endless Pac-Man roguelike in the browser. Eat pips, level up, stack perks, go deeper. A decent run lasts 10 to 15 minutes.

**Play:** https://dandoesgamedev.github.io/gobz2.io/

The 2024 itch.io jam game is [Gobz 1](https://dandoesathing.itch.io/gobz-ogam).

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Move | Arrows / WASD | Round pad |
| Shoot, Sword | Space / J | Round button |
| Dash | Shift / K | » |
| Blast, Barrier | E / L | 🌀 🔰 |
| Leap | Q / U | ⤴ |
| Pick a perk | 1 / 2 / 3 (0 skips) | Tap it |
| Pause and see your build | Esc | ☰ |
| All perks | T | 🌳 |

Other weapons work by themselves.

## Features

- **Builds**: one body and two weapons, then upgrades that change how they work. Every passive has a price, and opposites shut each other out
- **Boosts**: big plain numbers with a price. Each locks out its opposite and opens two branches, and you keep one
- **Fusions**: own the right two perks and a gold card can turn them into something new
- **Two modes**: Endless, or Escape (find the portal at depth 16)
- **Endless maze**: 7×7 chunks, repeatable with `?seed=`
- **Four biomes**, each with its own enemies, traps, music and boss. Beating a boss heals you fully
- **Library** of enemies, bosses, bodies, mutators and perks, filled in as you meet them
- **First-run tips**, and settings for volume, screen shake and cave light

| Goblin | Start | Unlock |
|---|---|---|
| Standard Sammy | Plain Pac-Man, learns 50% faster | open |
| Dasher | Spiky body + Dash | reach depth 3 |
| Eyesac | Strategist body + Shoot | play runs: 3 |
| Boomer | Bouncy body + Lance | kill enemies: 60 |
| Hoppy | Hopper body + Sword | reach depth 8 |
| Snek | Snake body + Shield | library entries: 25 |
| Shelly | Shell body + Shoot | play runs: 8 |
| Zip | Sprinter body + Sword | reach depth 16 |
| Otto | Octopus body + Lance | library entries: 45 |
| Jumpy | Leap body + Dash | beat bosses: 1 |
| Summa | Hopper body + Minions | library entries: 65 |
| Chainbob | Spiky body + Chain Ball | beat bosses: 8 |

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
node scripts/test-balance.mjs      # bots play the game; run lengths must stay in shape (--full for a table)

node scripts/check-edges.mjs URL   # by hand: opens every screen at 8 sizes, lists anything off the edge (needs Playwright)
```

Hub screenshots come from the `shots` block in `ddgd.json`.
