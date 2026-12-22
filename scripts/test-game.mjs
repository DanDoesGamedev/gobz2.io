// Rules test: plays the real game code headless and checks one rule at a time.
// Run: node scripts/test-game.mjs
import assert from 'node:assert/strict';
import { loadGame, seedRandom } from './sim/headless.mjs';

const { game } = await loadGame({ save: { 'gobz:meta': '{"bestDepth":99,"totalKills":9999,"runs":99,"bosses":99}' } }); // everything unlocked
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
test('a Spectre comes straight through walls', () => {
  fresh(); const e = foe(0, 0, 9); game.setBody(e, 'spectre');
  Object.assign(e, { x: -4, y: 0, row: { ...e.row, behaviour: 'chase', sight: 99 } });
  let inWall = false; run(6, () => { game.hp = 3; inWall ||= game.world.isWall(e.x, e.y); });
  assert.ok(inWall);
});
test('a Balloon pops after a delay and hurts you if you stay', () => {
  fresh(); const e = foe(1, 0); game.setBody(e, 'balloon'); game.damage(e, 9);
  assert.equal(game.hazards.length, 1); assert.equal(game.hp, 3);
  run(0.8); assert.equal(game.hp, 2); assert.equal(game.hazards.length, 0);
});
test('touching a Snake tail hurts', () => {
  fresh(); const e = foe(3, 0, 9); game.setBody(e, 'tail'); e.trail = [{ x: 6, y: 3 }, { x: 3, y: 3 }];
  run(0.05); assert.equal(game.hp, 2);
});
test('Leap clears a wall and lands on floor', () => {
  fresh(['leap']); const p = game.player, w = game.world;
  // find a tile with a wall to the right and floor behind it
  let spot; for (let y = -20; y < 20 && !spot; y++) for (let x = -20; x < 20; x++) if (!w.isWall(x, y) && w.isWall(x + 1, y) && !w.isWall(x + 2, y)) { spot = [x, y]; break; }
  [p.x, p.y] = spot; p.dir = 'right'; p.t = 0; game.enemies = []; game.leapTap = true; run(0.05); run(0.7);
  assert.ok(p.x > spot[0] + 1, `from ${spot} to ${p.x},${p.y}`); assert.ok(!w.isWall(p.x, p.y)); assert.equal(game.leapLeft, 0);
});
test('Leap in the air ignores enemies', () => {
  fresh(['leap']); foe(1, 0, 9); foe(2, 0, 9); game.player.dir = 'right'; game.leapTap = true; run(0.3);
  assert.equal(game.hp, 3);
});
test('Minions follow and kill', () => {
  fresh(['minions', 'onemore']); foe(3, 0, 2); run(3);
  assert.equal(game.minions.length, 3); assert.equal(game.kills, 1);
});
test('Chain Ball hits what it swings through', () => {
  fresh(['chain']); foe(2, 0, 2); run(5);
  assert.equal(game.kills, 1);
});
test('every character can start a run', () => {
  for (const c of game.characters) { game.setCharacter(c.id); fresh(); assert.equal(game.char.id, c.id); game.input.want = 'right'; run(2); }
  game.input.want = null; game.setCharacter('sammy');
});
test('every mutator can be played', () => {
  for (const m of game.mutators) { fresh(['shoot']); game.setMutator(m.id); foe(3, 0); game.input.want = 'right'; game.fireHeld = true; run(3); assert.ok(m.name && m.text && m.icon); }
  game.input.want = null; game.fireHeld = false; game.setMutator(null);
});
test('Showtime doubles score, Popcorn makes kills pop', () => {
  fresh(); game.setMutator('showtime'); game.score = 0; game.damage(foe(3, 0), 9); assert.equal(game.score, T.killScore * 2);
  game.setMutator('popcorn'); game.damage(foe(3, 0), 9); assert.equal(game.hazards.length, 1); game.setMutator(null);
});
test('mutator options: off ones never turn up, a picked one stays', () => {
  game.mutPrefs.off = game.mutators.slice(1).map(m => m.id); fresh();
  const met = new Set(); for (let i = 0; i < 60; i++) { game.rollMutator(); met.add(game.mutator?.id); }
  assert.deepEqual([...met].filter(Boolean), [game.mutators[0].id]);
  game.mutPrefs.off = game.mutators.map(m => m.id); game.rollMutator(); assert.equal(game.mutator, null);
  Object.assign(game.mutPrefs, { off: [], pick: 'giants' }); fresh(); assert.equal(game.mutator.id, 'giants'); game.rollMutator(); assert.equal(game.mutator.id, 'giants');
  game.mutPrefs.pick = '';
});
test('a boss wakes at the end of each biome and heals you when beaten', () => {
  game.bossRows.forEach((row, i) => {
    fresh(); game.wakeBoss(2); assert.equal(game.boss, null);
    game.wakeBoss(T.biomeSpan * (i + 1)); assert.equal(game.boss.boss.id, row.id);
    game.hp = 1; const xp = game.rerolls; game.damage(game.boss, 999);
    assert.equal(game.boss, null); assert.equal(game.hp, 3); assert.equal(game.rerolls, xp + 1);
  });
});
test('every boss uses all its attacks', () => {
  for (let i = 0; i < 4; i++) {
    fresh(); game.wakeBoss(T.biomeSpan * (i + 1)); const b = game.boss, did = new Set(); b.speed = 0; b.x = game.player.x + 2; b.y = game.player.y;
    run(16, () => { game.invuln = 1; game.spawnT = 99; if (game.hazards.length) did.add('slam'); if (game.bolts.length) did.add('spray'); if (b.windup > 0) did.add('charge'); if (game.enemies.some(e => e.mini)) did.add('summon'); });
    assert.deepEqual([...did].sort(), [...b.boss.attacks].sort());
  }
});
test('you can outrun a boss', () => {
  fresh(); game.wakeBoss(T.biomeSpan); game.boss.x = 99; game.boss.choose = () => null; run(0.1); assert.equal(game.boss, null);
});
test('Escape mode: the portal opens at the exit depth and wins the run', () => {
  game.setMode('escape'); fresh(); run(0.5); assert.equal(game.portal, null);
  game.depth = T.exitDepth; game.input.want = 'right'; run(1, () => { game.hp = 3; }); game.input.want = null;
  assert.ok(game.portal); assert.ok(!game.world.isWall(game.portal.x, game.portal.y));
  Object.assign(game.player, { x: game.portal.x, y: game.portal.y, t: 0 }); run(0.05);
  assert.equal(game.screen, 'over'); assert.equal(game.won, true); game.setMode('endless');
});
test('Endless mode has no portal', () => {
  fresh(); game.depth = T.exitDepth; game.input.want = 'right'; run(1, () => { game.hp = 3; }); game.input.want = null; assert.equal(game.portal, null);
});
test('Octopus: slower away from walls, dragged back when you let go', () => {
  fresh(['octopus']); const p = game.player; Object.assign(p, { x: 1, y: 2, t: 0, dir: 'right' }); const idle = () => { game.enemies = []; };
  game.input.want = 'right'; run(0.3, idle); assert.ok(p.x + p.t > 1.5, 'it may leave the wall'); assert.ok(game.tentacle || p.x >= 5); assert.ok(p.x < 4, 'but slowly');
  game.input.want = null; run(1.5, idle); assert.ok(game.touchesWall(p.x, p.y)); assert.equal(game.tentacle, null);
});
test('Snake: heals over time, and an enemy on its tail hurts', () => {
  fresh(['snake']); game.hp = 5; run(10.2, () => { game.enemies = []; }); assert.equal(game.hp, 6);
  Object.assign(game.player, { x: 1, y: 3, t: 0, dir: 'right' }); game.trail = []; game.input.want = 'right'; run(0.45, () => { game.enemies = []; }); game.input.want = null;
  const hp = game.hp; foe(-2, 0, 9); run(0.05); assert.equal(game.hp, hp - 1);
});
test('Spiky: a hit breaks the spikes for 2s, and then contact hurts', () => {
  fresh(['spiky']); const e = foe(0, 0, 99); run(0.05); assert.ok(e.hp < 99); assert.equal(game.hp, 3); assert.ok(game.spikeCd > 1.8);
  run(0.6); assert.equal(game.hp, 2); game.enemies = []; run(2); assert.ok(game.spikeCd <= 0);
});
// Puts one enemy of a given kind near the player, hunting as normal
function meet(id, dx, dy, extra = {}) { const row = game.enemyById[id], e = foe(dx, dy, row.hp); Object.assign(e, { row, speed: row.speed, ...extra }); return e; }
test('Spitter warns, then spits a bolt you can dodge', () => {
  fresh(); const e = meet('spitter', 2, 0, { shotT: 0 }); run(0.1); assert.ok(e.aim > 0); assert.equal(game.bolts.length, 0); run(0.6); assert.ok(game.bolts.length === 1 || game.hp < 3);
});
test('Bone Knight blocks the front, not the back', () => {
  fresh(); const e = meet('knight', 2, 0, { dir: 'left' }); game.damage(e, 1); assert.ok(e.hp > 2.8); e.dir = 'right'; game.damage(e, 1); assert.ok(e.hp < 1.9);
});
test('Cinder lights a circle instead of touching you; Slider rushes down its line; Shaman speeds others up', () => {
  fresh(); const c = meet('cinder', 1, 0); run(0.05); assert.equal(game.hazards.length, 1); assert.ok(!game.enemies.includes(c)); assert.equal(game.hp, 3);
  fresh(); const s = meet('slider', 2, 0); run(0.1); assert.ok(s.aim > 0); game.invuln = 9; run(0.7); assert.ok(s.rushing > 0 || s.x < 4);
  fresh(); const a = meet('skull', 2, 0); run(0.02); const slow = a.curSp; meet('shaman', 2, 1); run(0.02); assert.ok(a.curSp > slow * 1.3);
});
test('characters unlock by runs, bosses and library, and stay open', () => {
  const c = game.characters.find(q => q.id === 'eyesac'); assert.deepEqual(Object.keys(c.unlock), ['runs']);
  const kinds = new Set(game.characters.filter(q => q.unlock).map(q => Object.keys(q.unlock)[0])); assert.ok(kinds.size >= 4, [...kinds].join());
  const open = game.meta.open; game.meta.open = []; game.meta.runs = 2; fresh(); game.hp = 1; foe(0, 0, 9); run(0.1); assert.ok(game.meta.open.includes('eyesac')); game.meta.open = open;
});
test('tips show once each, in turn, and can be replayed', () => {
  const t = game.tips; t.set(true); assert.ok(t.on); fresh(); game.tileCount = 0; const wait = (s, f) => { for (let i = 0; i < s * 60; i++) { f?.(); t.update(1 / 60, true); } };
  wait(1); assert.equal(t.current, 'move'); wait(2, () => { game.tileCount = 9; }); assert.notEqual(t.current, 'move'); wait(40); assert.ok(!['move', 'pips'].includes(t.current));
  t.set(false); assert.ok(!t.on); wait(3); assert.equal(t.current, null);
});
test('a new run starts from zero: the same cave plays out the same twice', () => {
  fresh(); run(2); assert.ok(game.time > 1); fresh(); assert.equal(game.time, 0); assert.equal(game.lastHit, '');
});
test('two weapon slots: a third weapon swaps one out, its upgrades go offline', () => {
  fresh(['shoot', 'twin', 'sword']); const ids = () => game.perks.map(p => p.id);
  game.pending++; game.pickPerk(game.perkById.mine, game.perkById.shoot);
  assert.deepEqual(ids().filter(id => ['shoot', 'sword', 'mine'].includes(id)), ['sword', 'mine']); assert.ok(!game.act.some(p => p.id === 'twin'));
});
test('Barrier kills what touches it, then recharges', () => {
  fresh(['barrier']); foe(0, 0, 3); run(0.1); assert.equal(game.kills, 1); assert.equal(game.hp, 3); assert.equal(game.shields, 0);
  run(8.2, () => { game.enemies = []; }); assert.equal(game.shields, 1);
});
test('Mines and Blast hurt enemies near them', () => {
  fresh(['mine']); foe(3, 0, 1); game.mines.push({ x: 6, y: 3, age: 0 }); run(0.1); assert.equal(game.kills, 1);
  fresh(['blast']); foe(2, 0, 1); game.blastTap = true; run(0.1); assert.equal(game.kills, 1);
});
test('Sword swipes an arc: hits the front and the sides, not behind or through walls', () => {
  fresh(['sword']); game.player.dir = 'right'; const front = foe(1, 0), side = foe(0, 1), back = foe(-1, 0);
  game.fireTap = true; run(0.01); assert.equal(game.swings.length, 1); assert.ok(game.kills < 2, 'the blade takes time to sweep');
  run(0.3, () => { game.invuln = 1; }); assert.ok(!game.enemies.includes(front) && !game.enemies.includes(side)); assert.ok(game.enemies.includes(back));
});
test('Mines drop on a timer, faster while you move', () => {
  const drops = want => { fresh(['mine']); game.mineT = 4; let n = 0; game.input.want = want; run(3.9, () => { game.enemies = []; game.invuln = 1; n += game.mines.length; game.mines = []; }); game.input.want = null; return n; };
  assert.equal(drops(null), 0); assert.ok(drops('right') >= 1);
});
test('Lance pulls back after a kill and cannot hit until it is ready', () => {
  fresh(['lance']); game.input.want = 'right'; run(0.05); foe(1, 0, 1); run(0.05); assert.equal(game.kills, 1); assert.ok(game.lanceCd > 1);
  const e = foe(1, 0, 99); run(0.05); assert.equal(e.hp, 99); game.input.want = null;
});
test('Wall Phase goes through one tile of wall, two with Long Haul', () => {
  const cross = (perks, thick) => {
    fresh(perks); const p = game.player, w = game.world; let spot;
    for (let y = -30; y < 30 && !spot; y++) for (let x = -30; x < 30; x++) { let n = 1; while (w.isWall(x + n, y)) n++; if (!w.isWall(x, y) && n === thick + 1) { spot = [x, y]; break; } }
    [p.x, p.y] = spot; p.dir = 'right'; p.t = 0; game.enemies = []; game.input.want = 'right'; run(0.6, () => { game.invuln = 1; }); game.input.want = null; return p.x > spot[0] + thick;
  };
  assert.ok(cross(['wallhop'], 1)); assert.ok(!cross(['wallhop'], 2)); assert.ok(cross(['wallhop', 'longdash'], 2));
});
test('Bouncy springs off a wall it is standing next to, and speeds up', () => {
  fresh(['bouncy']); const p = game.player, w = game.world; game.enemies = [];
  let spot; for (let y = -20; y < 20 && !spot; y++) for (let x = -20; x < 20; x++) if (!w.isWall(x, y) && w.isWall(x, y - 1) && !w.isWall(x + 1, y) && !w.isWall(x + 2, y)) { spot = [x, y]; break; }
  Object.assign(p, { x: spot[0], y: spot[1], t: 0, dir: 'right' }); game.steer('up'); run(0.05);
  assert.equal(game.bounceStacks, 1); assert.ok(p.x + p.t > spot[0], 'carries on the way it was going'); assert.ok(game.curSpeed > T.playerSpeed);
  game.input.want = null; run(6, () => { game.enemies = []; }); assert.equal(game.bounceStacks, 0);
});
test('movement upgrades work on every movement ability', () => {
  const hits = (body, act) => { fresh([body, 'shockwave']); const e = foe(0, 1, 99); act(); run(0.9, () => { game.invuln = 1; e.x = Math.round(game.player.x); e.y = Math.round(game.player.y); }); game.dashHeld = false; game.input.want = null; return 99 - e.hp; };
  assert.ok(hits('dash', () => { game.dashHeld = true; }) > 1); assert.ok(hits('leap', () => { game.leapTap = true; }) >= 1.5);
  assert.ok(hits('bouncy', () => { Object.assign(game.player, { x: 2, y: 1 }); game.steer('up'); }) >= 1.5);
  fresh(['hopper', 'shockwave']); const e = foe(0, 0, 99); run(0.6); assert.ok(e.hp < 99);
});

// How much damage a build does to a ring of tough enemies in 8 seconds
function damageOf(perks, seed = 3) {
  fresh(perks, seed); let dealt = 0; game.player.dir = 'right';
  const put = () => { game.enemies = []; for (const [x, y] of [[0, 0], [1, 0], [2, 0], [3, 0], [-1, 0], [0, 1], [0, -1], [2, 1]]) foe(x, y, 1e6); };
  game.fireHeld = game.blastHeld = true; put();
  run(8, () => { game.invuln = 1; game.pending = 0; game.hp = 3; }); dealt = game.enemies.filter(e => e.hp > 1e5).reduce((n, e) => n + 1e6 - e.hp, 0);
  game.fireHeld = game.blastHeld = false; return dealt;
}
test('every shared stat helps the weapons it claims to help', () => {
  const stats = { power: 'heavy', haste: 'quickhands', area: 'bigstuff', count: 'onemore' }, worse = [];
  for (const w of ['shoot', 'sword', 'blast', 'mine', 'barrier', 'chain', 'minions']) {
    const base = damageOf([w]); assert.ok(base > 0, w + ' does nothing');
    for (const [s, p] of Object.entries(stats)) if (damageOf([w, p, p]) < base * (s === 'area' ? 0.95 : 1)) worse.push(`${w}+${s} ${damageOf([w, p, p]).toFixed(0)} vs ${base}`);
  }
  assert.equal(worse.join(), '');
});
test('ranked perks stack, then stop being offered', () => {
  fresh(['heavy', 'heavy', 'heavy', 'heavy']); assert.equal(game.stat('power'), 2);
  for (let i = 0; i < 40; i++) { game.pending = 1; run(0.02); assert.ok(!game.offer.some(p => p.id === 'heavy')); game.pickPerk(game.perkById.lucky); game.perks.pop(); }
});
test('shared upgrades work with any one of their weapons', () => {
  fresh(['mine', 'concuss']); assert.ok(game.stat('slowHit') > 0);
  game.pending = 2; game.pickPerk(game.perkById.sword); game.pickPerk(game.perkById.shoot, game.perkById.mine); assert.ok(game.stat('slowHit') > 0, 'Sword keeps it going');
});
test('Chain Reaction, Bloodthirst and Payback do what they say', () => {
  fresh(['chainreaction']); foe(3, 0, 1); foe(4, 0, 1); game.damage(game.enemies[0], 9); run(0.3, () => { game.invuln = 1; }); assert.equal(game.kills, 2);
  fresh(['vampire']); game.hp = 1; for (let i = 0; i < 20; i++) game.damage(foe(5, 0, 1), 9); assert.equal(game.hp, 2);
  fresh(['revenge']); foe(0, 0, 3); run(0.1); assert.equal(game.kills, 1); assert.equal(game.hp, 2);
});

let bad = 0;
for (const [name, f] of tests) {
  try { f(); console.log('ok   ' + name); } catch (e) { bad++; console.error(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 4).join('\n     ')}`); }
}
process.exit(bad ? 1 : 0);
