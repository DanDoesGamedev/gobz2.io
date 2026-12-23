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
  assert.equal(game.hazards.length, 1); assert.equal(game.hp, T.maxHp);
  run(0.8); assert.equal(game.hp, T.maxHp - 1); assert.equal(game.hazards.length, 0);
});
test('touching a Snake tail hurts', () => {
  fresh(); const e = foe(3, 0, 9); game.setBody(e, 'tail'); e.trail = [{ x: 6, y: 3 }, { x: 3, y: 3 }];
  run(0.05); assert.equal(game.hp, T.maxHp - 1);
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
  assert.equal(game.hp, T.maxHp);
});
test('Minions follow and kill', () => {
  fresh(['minions', 'swarm']); foe(3, 0, 2); run(5, () => { game.invuln = 1; });
  assert.equal(game.minions.length, 4); assert.equal(game.kills, 1);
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
    assert.equal(game.boss, null); assert.equal(game.hp, T.maxHp); assert.equal(game.rerolls, xp + 1);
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
  fresh(['spiky']); const e = foe(0, 0, 99); run(0.05); assert.ok(e.hp < 99); assert.equal(game.hp, T.maxHp); assert.ok(game.spikeCd > 1.8);
  run(0.6); assert.equal(game.hp, T.maxHp - 1); game.enemies = []; run(2); assert.ok(game.spikeCd <= 0);
});
// Puts one enemy of a given kind near the player, hunting as normal
function meet(id, dx, dy, extra = {}) { const row = game.enemyById[id], e = foe(dx, dy, row.hp); Object.assign(e, { row, speed: row.speed, ...extra }); return e; }
test('Spitter warns, then spits a bolt you can dodge', () => {
  fresh(); const e = meet('spitter', 2, 0, { shotT: 0 }); run(0.1); assert.ok(e.aim > 0); assert.equal(game.bolts.length, 0); run(0.6); assert.ok(game.bolts.length === 1 || game.hp < T.maxHp);
});
test('Bone Knight blocks the front, not the back', () => {
  fresh(); const e = meet('knight', 2, 0, { dir: 'left' }); game.damage(e, 1); assert.ok(e.hp > 2.8); e.dir = 'right'; game.damage(e, 1); assert.ok(e.hp < 1.9);
});
test('Cinder lights a circle instead of touching you; Slider rushes down its line; Shaman speeds others up', () => {
  fresh(); const c = meet('cinder', 1, 0); run(0.05); assert.equal(game.hazards.length, 1); assert.ok(!game.enemies.includes(c)); assert.equal(game.hp, T.maxHp);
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
test('Barrier is a dome you raise: safe inside, hurts and throws out what touches it, then recharges', () => {
  fresh(['barrier']); run(0.1); assert.equal(game.domes.length, 0, 'it does nothing until you use it');
  game.blastTap = true; const e = foe(1, 0, 9); run(1, () => { game.spawnT = 99; }); assert.equal(game.domes.length, 1); assert.ok(e.hp < 9); assert.equal(game.hp, T.maxHp);
  run(3.2, () => { game.enemies = []; }); assert.equal(game.domes.length, 0); assert.ok(game.domeCd > 0);
  run(5.5, () => { game.enemies = []; }); assert.equal(game.domeCd, 0);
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
test('every weapon does damage, and the big trade-offs reach every weapon', () => {
  const off = [], same = ['shoot+longarm', 'barrier+longarm', 'minions+swarm']; // same damage in this test: they change where it lands, or how many bodies deal it
  for (const w of ['shoot', 'sword', 'blast', 'mine', 'barrier', 'chain', 'minions']) {
    const base = damageOf([w]); assert.ok(base > 0, w + ' does nothing');
    for (const p of ['swarm', 'bigone', 'longarm', 'closeup', 'glass']) if (Math.abs(damageOf([w, p]) / base - 1) < 0.02 && !same.includes(`${w}+${p}`)) off.push(`${w}+${p}`);
  }
  assert.equal(off.join(), '');
});
test('opposites shut each other out, in the offer and in a pick', () => {
  for (const p of Object.values(game.perkById)) for (const id of p.excludes || []) {
    assert.ok(game.perkById[id], `${p.id} excludes unknown ${id}`); assert.ok(game.perkById[id].excludes?.includes(p.id), `${id} should name ${p.id} too`);
  }
  fresh(['shoot', 'swarm']); for (let i = 0; i < 60; i++) { game.pending = 1; run(0.02); assert.ok(!game.offer.some(p => p.id === 'bigone')); game.pending = 0; game.screen = 'play'; }
});
test('no passive is a plain bonus: each one names its price', () => {
  for (const p of Object.values(game.perkById).filter(q => q.slot === 'passive' && q.offer !== false)) assert.ok(/but|,|slower|quarter|hurts you too|the harder/i.test(p.text), p.id);
});
test('boosts: one big plus and one clear minus, they stack twice, and never crowd an offer', () => {
  const rows = Object.values(game.perkById).filter(p => p.slot === 'boost'); assert.ok(rows.length >= 8);
  for (const p of rows) assert.match(p.text, /^\+[^,]+, −[^,]+$/, p.id);
  fresh(['shoot', 'heavy', 'heavy']); assert.ok(Math.abs(game.stat('power') - 1.75 ** 2) < 1e-9); assert.ok(Math.abs(game.stat('haste') - 0.75 ** 2) < 1e-9);
  fresh(['shoot', 'heavy', 'heavy', 'crusher']);
  let seen = 0; for (let i = 0; i < 80; i++) { game.pending = 1; run(0.02); const n = game.offer.filter(p => p.slot === 'boost').length; assert.ok(n <= 1); seen += n; assert.ok(!game.offer.some(p => p.id === 'heavy')); game.pending = 0; game.screen = 'play'; }
  assert.ok(seen > 30 && seen < 75, `${seen} of 80`);
  fresh(['lightfeet', 'lightfeet']); assert.equal(game.stat('maxHp'), T.maxHp - 2); assert.ok(game.hp <= T.maxHp - 2);
});
test('boosts lock their opposite, and each opens two branches that lock each other', () => {
  const all = Object.values(game.perkById), offers = perks => { fresh(perks); const out = []; for (let i = 0; i < 60; i++) { game.pending = 1; run(0.02); out.push(game.offer.map(p => p.id)); game.pending = 0; game.screen = 'play'; } return out; };
  for (const p of all.filter(q => q.slot === 'boost')) {
    assert.equal(p.excludes?.length, 1, p.id); const two = all.filter(q => q.slot === 'branch' && q.requires === p.id); assert.equal(two.length, 2, p.id); assert.deepEqual(two[0].excludes, [two[1].id]);
    const open = offers(['shoot', p.id]); assert.ok(!open.flat().includes(p.excludes[0]), p.excludes[0] + ' is locked');
    assert.ok(open.some(o => o.includes(two[0].id))); for (const o of open) assert.equal(o.includes(two[0].id), o.includes(two[1].id), 'branches come as a pair');
    assert.ok(!offers(['shoot', p.id, two[0].id]).flat().includes(two[1].id), two[1].id + ' is locked');
  }
  assert.ok(!offers(['shoot']).flat().some(id => game.perkById[id].slot === 'branch'));
});
test('the pick screen says what a perk locks and opens', () => {
  const card = (perks, id) => { fresh(perks); return game.cardHtml(game.perkById[id]); };
  assert.match(card([], 'heavy'), /Locks out Quick Hands/); assert.match(card([], 'heavy'), /Then pick one: .*Crusher or .*Executioner/);
  assert.match(card(['heavy'], 'crusher'), /Locks out Executioner/); assert.match(card(['heavy'], 'quickhands'), /Locked out: you took Heavy Hands/); assert.match(card(['heavy'], 'frenzy'), /Locked out: you took Heavy Hands/);
});
test('Heavy Hands: Crusher throws enemies back, Executioner finishes the weak', () => {
  fresh(['heavy', 'crusher']); const e = foe(1, 0, 99), x = e.x; game.weapons.hit(e, 1); run(0.4, () => { game.spawnT = 99; }); assert.ok(e.x > x || e.hp < 97);
  fresh(['heavy', 'executioner']); const f = foe(2, 0, 4), g = foe(3, 0, 20); game.weapons.hit(f, 1.2); assert.ok(!game.enemies.includes(f)); game.weapons.hit(g, 1); assert.ok(game.enemies.includes(g));
});
test('Quick Hands: Frenzy speeds up and fades, Drumbeat hits hard every fifth time', () => {
  fresh(['shoot', 'quickhands', 'frenzy']); const e = foe(4, 0, 1e4), base = game.weapons.now.haste(); for (let i = 0; i < 9; i++) game.weapons.hit(e, 1); assert.ok(Math.abs(game.weapons.now.haste() / base - 1.6) < 1e-6);
  run(2.2, () => { game.enemies = []; }); assert.equal(game.weapons.now.haste(), base);
  fresh(['quickhands', 'drumbeat']); const f = foe(4, 0, 1e4), d = []; for (let i = 0; i < 5; i++) { const h = f.hp; game.weapons.hit(f, 1); d.push(h - f.hp); } assert.ok(Math.abs(d[4] / d[0] - T.beatMul) < 1e-6);
});
test('Big Stuff: Steamroller flattens what touches you, Shrapnel bursts from kills', () => {
  fresh(['bigstuff', 'steamroller']); const e = foe(0, 0, 50); run(0.05); assert.ok(!game.enemies.includes(e)); assert.equal(game.hp, T.maxHp); run(0.5, () => { game.enemies = []; }); foe(0, 0, 50); run(0.05); assert.equal(game.hp, T.maxHp - 1, 'only every 5s');
  fresh(['bigstuff', 'shrapnel']); game.damage(foe(3, 0, 1), 9); assert.equal(game.shots.length, 4);
});
test('Far Reach: Sniper likes distance, Pin Down stops far enemies', () => {
  fresh(['farreach', 'sniper']); const dmg = d => { const e = foe(d, 0, 99); game.weapons.hit(e, 1); return 99 - e.hp; }; assert.ok(Math.abs(dmg(4) - 2) < 1e-9); assert.ok(Math.abs(dmg(1) - 1) < 1e-9);
  fresh(['farreach', 'pin']); const e = meet('skull', 3, 0, { hp: 99 }); game.weapons.hit(e, 1); run(0.05); assert.equal(e.curSp, 0); run(1.1, () => { game.invuln = 1; }); assert.ok(e.curSp > 0);
});
test('Sharp Eye: Ricochet jumps on, Lucky Blood heals', () => {
  const crits = f => { const c = T.crit; T.crit = 9; try { f(); } finally { T.crit = c; } };
  crits(() => { fresh(['sharp', 'ricochet']); const a = foe(3, 0, 99), b = foe(4, 0, 99); game.weapons.hit(a, 1); run(0.15); assert.ok(b.hp < 99); });
  crits(() => { fresh(['sharp', 'luckyblood']); game.hp = 1; const a = foe(4, 0, 1e5); for (let i = 0; i < 12; i++) game.weapons.hit(a, 1); assert.equal(game.hp, 2); });
});
test('One More: Snowball grows with kills and melts, Gang Up builds on one enemy', () => {
  fresh(['shoot', 'onemore', 'snowball']); const n = game.weapons.extra(); for (let i = 0; i < 5; i++) game.damage(foe(4, 0, 1), 9); assert.equal(game.weapons.extra(), n + 3); run(T.snowTime + 0.2, () => { game.enemies = []; }); assert.equal(game.weapons.extra(), n);
  fresh(['onemore', 'gangup']); const e = foe(3, 0, 1e4), d = []; for (let i = 0; i < 9; i++) { const h = e.hp; game.weapons.hit(e, 1); d.push(h - e.hp); } assert.ok(Math.abs(d[1] / d[0] - 1.3) < 1e-6); assert.ok(Math.abs(d[8] / d[0] - 2.5) < 1e-6);
});
test('Light Feet: Hit and Run speeds you up after a kill, Sidestep makes some hits miss', () => {
  const pace = kill => { fresh(['lightfeet', 'hitrun']); if (kill) game.damage(foe(4, 0, 1), 9); game.input.want = 'right'; run(0.1); game.input.want = null; return game.curSpeed; }; assert.ok(Math.abs(pace(true) / pace(false) - 1.4) < 0.01);
  const hurt = perks => { let n = 0; for (let i = 0; i < 90; i++) { fresh(perks, i + 1); game.input.want = 'right'; run(0.01); foe(0, 0, 99); const h = game.hp; run(0.03); n += game.hp < h; } game.input.want = null; return n; }; const a = hurt(['lightfeet']), b = hurt(['lightfeet', 'sidestep']); assert.ok(a === 90 && b > 40 && b < 78, `${a} vs ${b}`);
});
test('Tough: Juggernaut kills what hurt you, Second Wind saves you once a level', () => {
  fresh(['tough', 'juggernaut']); const e = foe(0, 0, 50); run(0.1); assert.equal(game.hp, T.maxHp + 1); assert.ok(!game.enemies.includes(e));
  fresh(['tough', 'secondwind']); game.hp = 1; foe(0, 0, 50); run(0.05); assert.equal(game.hp, 1); assert.equal(game.screen, 'play'); game.enemies = []; game.invuln = 0; foe(0, 0, 50); run(0.05); assert.equal(game.screen, 'over');
});
test('a pick can be skipped for a heart', () => {
  fresh(); game.hp = 1; game.pending = 1; run(0.05); game.skipPerk(); assert.equal(game.hp, 2); assert.equal(game.screen, 'play');
  game.hp = T.maxHp; const n = game.rerolls; game.pending = 1; run(0.05); game.skipPerk(); assert.equal(game.rerolls, n + 1);
});
test('Picky Eater offers five cards', () => { fresh(['picky']); game.pending = 1; run(0.05); assert.equal(game.offer.length, 5); });
test('Shield: walking into you head on does not hurt, it gets thrown back; a wall hurts it', () => {
  fresh(['guard']); game.player.dir = 'right'; const e = meet('skull', 3, 0, { hp: 99, choose: undefined }); e.choose = () => 'left'; e.dir = 'left';
  let far = 0; run(3, () => { game.spawnT = 99; game.enemies = [e]; far = Math.max(far, e.x - game.player.x); }); assert.equal(game.hp, T.maxHp); assert.ok(far >= 3, `pushed to ${far}`);
});
test('Thick Hide ignores ground hearts; Second Skin takes one hit and grows back', () => {
  fresh(['hide']); assert.equal(game.stat('maxHp'), T.maxHp + 3); game.hp = 2; game.pickups.push({ type: 'heart', x: game.player.x, y: game.player.y }); run(0.1); assert.equal(game.hp, 2);
  fresh(['skin']); assert.equal(game.stat('maxHp'), T.maxHp / 2); foe(0, 0, 9); run(0.05); assert.equal(game.hp, T.maxHp / 2); assert.equal(game.skinUp, false);
  run(8.5, () => { game.enemies = []; }); assert.equal(game.skinUp, true);
});
test('Long Arm cannot hurt what is next to you; In Your Face cannot reach far', () => {
  fresh(['chain', 'longarm']); const e = foe(1, 0, 50); run(2, () => { game.invuln = 1; }); assert.equal(e.hp, 50);
  const flies = perks => { fresh(perks); game.player.dir = 'right'; game.fireTap = true; run(0.02); return game.shots[0].life; }; assert.ok(flies(['shoot', 'closeup']) < flies(['shoot']) * 0.55);
});
test('Dig In recharges fast at a stand and slowly on the move', () => {
  const left = want => { fresh(['shoot', 'planted']); run(1.2, () => { game.enemies = []; }); game.input.want = want; run(0.1); game.dashCd = 5; run(1, () => { game.enemies = []; game.invuln = 1; }); game.input.want = null; return game.dashCd; };
  assert.ok(left(null) < 2.2); assert.ok(left('right') > 4.2);
});
test('Backstab: triple from behind, a quarter less from the front', () => {
  fresh(['backstab']); const e = foe(2, 0, 99); e.dir = 'right'; game.weapons.hit(e, 1); assert.equal(e.hp, 96); assert.ok(e.slowT > 0); e.dir = 'left'; game.weapons.hit(e, 1); assert.equal(e.hp, 95.25);
});
test('Glass Cannon costs two hearts a hit; Never Stop runs on', () => {
  fresh(['glass']); foe(0, 0, 9); run(0.05); assert.equal(game.hp, T.maxHp - 2);
  fresh(['autorun']); game.input.want = 'right'; run(0.1); game.input.want = null; const x = game.player.x; run(0.8, () => { game.enemies = []; }); assert.ok(game.player.x > x + 1);
});
test('Octopus: Grapple drags an enemy in, Camouflage hides you beside a wall', () => {
  fresh(['octopus', 'grapple']); const e = foe(3, 0, 9); run(1.6, () => { game.invuln = 1; game.enemies = [e]; }); assert.ok(e.x - game.player.x <= 2, `at ${e.x}`);
  fresh(['octopus', 'camo']); run(1, () => { game.enemies = []; }); assert.equal(game.info().sightMul, 0);
});
test('Strategist: Bishop likes diagonals, Your Move slows enemies while you wait', () => {
  fresh(['strategist', 'checkmate']); const e = foe(2, 0, 99); game.player.dir = 'ur'; game.weapons.hit(e, 1); assert.equal(e.hp, 97); game.player.dir = 'right'; game.weapons.hit(e, 1); assert.equal(e.hp, 96.5);
  fresh(['strategist', 'zugzwang']); const s = meet('skull', 3, 0); run(0.05); const slow = s.curSp; fresh(['strategist']); const q = meet('skull', 3, 0); run(0.05); assert.ok(slow < q.curSp * 0.4);
});
test('Snake: Barbed Tail hurts them instead of you, Constrictor crushes a closed loop', () => {
  fresh(['snake', 'barbtail']); const hp = game.hp, e = foe(-2, 0, 9); game.trail = [{ x: 2, y: 3 }, { x: 1.5, y: 3 }, { x: 1, y: 3 }]; Object.assign(e, { x: 1, y: 3 }); game.snakeGone = 9; run(0.05); assert.equal(game.hp, hp); assert.ok(e.hp < 9);
  fresh(['snake', 'constrict']); const p = game.player, c = foe(0, 0, 5); Object.assign(c, { x: p.x + 2, y: p.y + 2 }); const loop = []; for (let i = 1; i <= 4; i++) loop.push([i, 0]); for (let i = 1; i <= 4; i++) loop.push([4, i]); for (let i = 3; i >= 0; i--) loop.push([i, 4]); for (let i = 3; i >= 0; i--) loop.push([0, i]);
  game.trail = loop.map(([x, y]) => ({ x: p.x + x, y: p.y + y })); run(0.02); assert.ok(!game.enemies.includes(c)); assert.equal(game.hp, game.stat('maxHp'));
});
test('Spiky: Quills fly off when the spikes snap, Thorn Diet regrows them on a pip only', () => {
  fresh(['spiky', 'quills']); foe(0, 0, 99); run(0.03); assert.equal(game.shots.length, 8);
  fresh(['spiky', 'thorndiet']); foe(0, 0, 99); run(0.03); game.enemies = []; run(3, () => { game.enemies = []; }); assert.ok(game.spikeCd > 0);
  game.input.want = 'right'; run(1, () => { game.enemies = []; }); game.input.want = null; assert.equal(game.spikeCd, 0);
});
test('Hermit: standing still is safe, but your weapons stop', () => {
  fresh(['shell', 'chain', 'hermit']); run(0.5, () => { game.enemies = []; }); const e = foe(0, 0, 50); run(2); assert.equal(e.hp, 50); assert.equal(game.hp, game.stat('maxHp'));
});
test('fusions need both parts, and go offline without them', () => {
  const pool = perks => { fresh(perks); const met = new Set(); for (let i = 0; i < 40; i++) { game.pending = 1; run(0.02); game.offer.forEach(p => met.add(p.id)); game.pending = 0; game.screen = 'play'; } return met; };
  assert.ok(!pool(['sword']).has('beam')); assert.ok(pool(['sword', 'shoot']).has('beam'));
  fresh(['sword', 'shoot', 'beam']); assert.ok(game.stat('beam') > 0); game.pending++; game.pickPerk(game.perkById.mine, game.perkById.shoot); assert.equal(game.stat('beam'), 0);
});
test('every fusion changes what happens', () => {
  const quiet = () => { game.enemies = []; game.invuln = 1; };
  fresh(['sword', 'shoot', 'beam']); game.fireTap = true; run(0.05); assert.equal(game.shots.length, 3);
  fresh(['shoot', 'minions', 'squad']); run(0.3); game.fireTap = true; run(0.03); assert.equal(game.shots.length, 3);
  fresh(['barrier', 'mine', 'keg']); game.blastTap = true; run(4.2, quiet); assert.ok(game.mines.length >= 3, `${game.mines.length} mines`);
  fresh(['blast', 'mine', 'fireworks']); game.mines.push({ x: 8, y: 3, age: 0 }); const m = foe(5, 0, 9); m.x = 8; run(0.1); assert.equal(m.hp, 9); game.blastTap = true; run(0.3); assert.ok(m.hp < 9);
  fresh(['leap', 'blast', 'meteor']); game.leapTap = true; let r = 0; run(1, () => { game.enemies = []; r = Math.max(r, game.blastCd); }); assert.ok(r > 0);
  fresh(['dash', 'lance', 'joust']); const j = foe(1, 0, 99); run(0.5, () => { game.invuln = 1; }); assert.equal(j.hp, 99);
  fresh(['sword', 'chain', 'flail']); const f = foe(-1, 0, 99); f.x = game.player.x; f.y = game.player.y - 1; run(1, () => { game.invuln = 1; }); assert.equal(f.hp, 99); game.fireHeld = true; run(4, () => { game.invuln = 1; }); game.fireHeld = false; assert.ok(f.hp < 99);
  fresh(['guard', 'dash', 'ram2']); game.player.dir = 'right'; const b = foe(1, 0, 99); game.dashHeld = true; run(0.4); game.dashHeld = false; assert.ok(b.hp < 99);
});
test('Afterburner leaves fire that can burn you too', () => {
  fresh(['dash', 'afterburn']); game.player.dir = 'right'; game.input.want = 'right'; game.dashHeld = true; run(0.3, () => { game.enemies = []; }); game.dashHeld = false; game.input.want = null; assert.ok(game.fires.length > 0);
  const f = game.fires[0]; run(0.9, () => { game.enemies = []; }); Object.assign(game.player, { x: f.x, y: f.y, t: 0 }); game.invuln = 0; const hp = game.hp; run(0.05); assert.equal(game.hp, hp - 1);
});
test('Afterburner fire never burns you where you stand', () => {
  for (const b of ['dash', 'leap']) { fresh([b, 'afterburn']); game.input.want = 'right'; game.dashTap = game.leapTap = true; run(0.5, () => { game.enemies = []; }); game.input.want = null; run(3, () => { game.enemies = []; game.spawnT = 99; }); assert.equal(game.hp, game.stat('maxHp'), b); }
});
test('your own perks never take your last heart', () => {
  fresh(['chainreaction']); game.hp = 2; const boom = () => { const e = foe(1, 0, 1); game.damage(e, 9); game.invuln = 0; run(0.9, () => { game.enemies = []; }); };
  boom(); assert.equal(game.hp, 1); game.invuln = 0; boom(); assert.equal(game.hp, 1); assert.equal(game.screen, 'play');
});
test('bosses get tougher with depth and time, like everything else', () => {
  const hp = mins => { fresh(); game.time = mins * 60; game.wakeBoss(T.biomeSpan); return game.boss.hp; }; assert.ok(hp(10) > hp(2) * 1.3, `${hp(10)} vs ${hp(2)}`);
});
test('shared upgrades work with any one of their weapons', () => {
  fresh(['mine', 'concuss']); assert.ok(game.stat('slowHit') > 0);
  game.pending = 2; game.pickPerk(game.perkById.sword); game.pickPerk(game.perkById.shoot, game.perkById.mine); assert.ok(game.stat('slowHit') > 0, 'Sword keeps it going');
});
test('Chain Reaction, Bloodthirst and Payback do what they say', () => {
  fresh(['chainreaction']); foe(3, 0, 1); foe(4, 0, 1); game.damage(game.enemies[0], 9); assert.equal(game.hazards.length, 1); run(0.9, () => { game.invuln = 1; }); assert.equal(game.kills, 2);
  fresh(['vampire']); game.hp = 1; for (let i = 0; i < 10; i++) game.damage(foe(5, 0, 1), 9); assert.equal(game.hp, 2); run(T.hungerTime + 0.2, () => { game.enemies = []; }); assert.equal(game.hp, 1); run(T.hungerTime + 0.2, () => { game.enemies = []; }); assert.equal(game.hp, 1, 'never the last');
  fresh(['revenge']); foe(0, 0, 3); run(0.1); assert.equal(game.kills, 1); assert.equal(game.hp, T.maxHp - 1);
});

let bad = 0;
for (const [name, f] of tests) {
  try { f(); console.log('ok   ' + name); } catch (e) { bad++; console.error(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 4).join('\n     ')}`); }
}
process.exit(bad ? 1 : 0);
