// Rules test: plays the real game code headless and checks one rule at a time.
// Run: node scripts/test-game.mjs
import assert from 'node:assert/strict';
import { loadGame, seedRandom } from './sim/headless.mjs';

const { game } = await loadGame();
const T = game.tunables;
const tests = [];
const test = (name, f) => tests.push([name, f]);
const run = (secs, each) => { for (let t = 0; t < secs; t += 1 / 60) { each?.(); game.update(1 / 60); } };
// A clean run with the given perks and nothing alive nearby.
function fresh(perks = [], seed = 1) {
  seedRandom(seed); game.play();
  for (const id of perks) { game.pending++; game.pickPerk(game.perkById[id]); }
  game.enemies = []; game.hp = game.stat('maxHp');
}
// Puts a sleeping enemy on a tile next to the player.
function foe(dx, dy, hp = 1) {
  const e = game.spawnAt({ x: game.player.x + dx, y: game.player.y + dy });
  Object.assign(e, { hp, body: null, choose: () => null });
  return e;
}

test('walking moves the player and eats pips', () => {
  fresh(); game.input.want = 'right'; run(2); game.input.want = null;
  assert.ok(game.player.x > 3); assert.ok(game.pips > 0);
});
test('touching an enemy costs one heart, then you are briefly safe', () => {
  fresh(); foe(0, 0, 9); run(0.5);
  assert.equal(game.hp, T.maxHp - 1);
});
test('losing the last heart ends the run', () => {
  fresh(); game.hp = 1; foe(0, 0, 9); run(0.1);
  assert.equal(game.screen, 'over');
});
test('a level-up pauses for a perk', () => {
  fresh(); game.pending = 1; run(0.1);
  assert.equal(game.screen, 'perk'); assert.equal(game.offer.length, 3);
});
test('every perk can be picked without breaking the game', () => {
  for (const p of Object.values(game.perkById)) { fresh([p.id]); game.input.want = 'right'; run(1); }
  game.input.want = null;
});
test('enemies arrive over time, and faster when you camp', () => {
  const arrivals = move => {
    fresh(); let n = 0;
    run(30, () => { game.hp = 3; game.invuln = 1; n += game.enemies.filter(e => e.late && !e.counted && (e.counted = true)).length; if (move) { game.camp = { x: 999, y: 999 }; } });
    return n;
  };
  const still = arrivals(false), moving = arrivals(true);
  assert.ok(moving >= 1, `moving ${moving}`); assert.ok(still > moving, `still ${still} vs moving ${moving}`);
});

let bad = 0;
for (const [name, f] of tests) {
  try { f(); console.log('ok   ' + name); } catch (e) { bad++; console.error(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 4).join('\n     ')}`); }
}
process.exit(bad ? 1 : 0);
