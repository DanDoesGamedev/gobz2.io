// Entry point. Content lives in data/*.json, logic in js/.
import { createWorld } from './js/world.js';
import { DIRS, DIRS8, OPPOSITE, PARTS, canGo, faceVec, cardinal } from './js/maze.js';
import { createAudio } from './js/audio.js';
import { drawCrown, drawEnemy, drawBodyFx, drawGoblin, drawTentacles, bodyParticle } from './js/sprites.js';
import { createBosses } from './js/bosses.js';
import { createWeapons } from './js/weapons.js';
import { createEnemies } from './js/enemies.js';
import { createPerkView } from './js/perkview.js';
import { createTips } from './js/tips.js';
import { makeActor, actorPos, advance, reverse, playerChooser, enemyChooser } from './js/actors.js';

const load = f => fetch('data/' + f).then(r => r.json());
const [tunables, rooms, biomes, perkRows, enemyRows, charRows, mutRows] = await Promise.all([load('tunables.json'), load('rooms.json'), load('biomes.json'), load('perks.json'), load('enemies.json'), load('characters.json'), load('mutators.json')]);
for (const p of perkRows) if (p.fuse) p.requires = p.fuse.flat(); // a fusion needs one perk from every group in `fuse`
const perkById = Object.fromEntries(perkRows.map(p => [p.id, p]));
const bodyRows = await load('bodies.json');
const bossRows = await load('bosses.json'), statRows = await load('stats.json'), tipRows = await load('tips.json');
const bossById = Object.fromEntries(bossRows.map(b => [b.id, b]));
const bodyById = Object.fromEntries(bodyRows.map(b => [b.id, b]));
const enemyById = Object.fromEntries(enemyRows.map(e => [e.id, e]));

const seen = new Set(JSON.parse((localStorage.getItem('gobz:seen') || '[]').replace('perk:gecko', 'perk:octopus')));
function discover(key, name) {
  if (seen.has(key)) return;
  seen.add(key);
  localStorage.setItem('gobz:seen', JSON.stringify([...seen]));
  toast('Library updated: ' + name);
}
let toastTimer = 0;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
// Meta progression, saved between runs
const meta = Object.assign({ bestDepth: 0, totalKills: 0, runs: 0, bosses: 0, wins: 0 }, JSON.parse(localStorage.getItem('gobz:meta') || '{}'));
// Player settings. Shake starts off for people whose device asks for less motion.
const prefs = Object.assign({ shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, bright: 0 }, JSON.parse(localStorage.getItem('gobz:prefs') || '{}'));
const savePrefs = () => localStorage.setItem('gobz:prefs', JSON.stringify(prefs));
const saveMeta = () => localStorage.setItem('gobz:meta', JSON.stringify(meta));
// Characters open by depth, runs, kills, bosses or library entries (`unlock` in data/characters.json) and then stay open.
const GOALS = {
  depth: ['Reach depth', () => meta.bestDepth], runs: ['Play runs:', () => meta.runs], kills: ['Kill enemies:', () => meta.totalKills],
  bosses: ['Beat bosses:', () => meta.bosses], library: ['Fill the library:', () => [...seen].filter(known).length], wins: ['Escape:', () => meta.wins],
};
if (!meta.open) { // first time on this version: keep everything the old rules had opened
  const old = { dasher: [3, 0], eyesac: [5, 0], boomer: [0, 60], hoppy: [8, 0], snek: [0, 150], shelly: [12, 0], zip: [16, 0], gex: [0, 300], jumpy: [10, 0], summa: [0, 100], chainbob: [0, 220] };
  meta.open = Object.keys(old).filter(id => (old[id][0] ? meta.bestDepth >= old[id][0] : meta.totalKills >= old[id][1])); saveMeta();
}
const unlocked = c => !c.unlock || meta.open.includes(c.id);
const goalOf = c => { const [kind, need] = Object.entries(c.unlock)[0], [text, have] = GOALS[kind]; return { need, have: Math.min(need, have()), text: `${text} ${need}` }; };
function checkUnlocks() { // returns the characters that just opened
  const fresh = charRows.filter(c => !unlocked(c) && goalOf(c).have >= goalOf(c).need);
  if (fresh.length) { meta.open.push(...fresh.map(c => c.id)); saveMeta(); }
  return fresh;
}
let charId = localStorage.getItem('gobz:char') || 'sammy';
const character = () => charRows.find(c => c.id === charId && unlocked(c)) || charRows[0];
const glowCache = new Map();
function glow(color, r) { // pre-rendered soft halo sprite
  const key = color + r;
  let s = glowCache.get(key);
  if (!s) {
    s = document.createElement('canvas'); s.width = s.height = r * 2;
    const c = s.getContext('2d'), gr = c.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, color + 'cc'); gr.addColorStop(0.4, color + '44'); gr.addColorStop(1, color + '00');
    c.fillStyle = gr; c.fillRect(0, 0, r * 2, r * 2);
    glowCache.set(key, s);
  }
  return s;
}
function halo(color, x, y, rad) {
  const r = Math.max(4, Math.round(rad));
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(glow(color, r), x - r, y - r);
  ctx.globalCompositeOperation = 'source-over';
}
const audio = createAudio();
window.gobzAudio = audio;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);

const game = { screen: 'title', world: null, player: null, input: { want: null, held: [] }, dashing: false, dashT: 0, dashCd: 0, shootCd: 0, blastCd: 0, hopCd: 0, jumpT: 0, jumpCd: 0, bounceLeft: 0, bounceStacks: 0, bounceAnim: 0, pauseT: 0, tileCount: 0, trail: [], swings: [], shields: 0, shieldT: 0, fireHeld: false, dashHeld: false, blastHeld: false, score: 0, depth: 0, seed: 0, level: 1, xp: 0, pips: 0, rerolls: 0, perks: [], pending: 0, offer: [], hp: 0, invuln: 0, time: 0, mutator: null, pickups: [], power: 0, rings: [], enemies: [], parts: [], shake: 0, lit: {}, amb: [], kills: 0, best: Number(localStorage.getItem('gobz:best')) || 0, cam: { x: 0, y: 0 } };
window.gobz = game; // for tests

const playerInfo = () => ({ x: game.player.x, y: game.player.y, dir: game.player.dir, power: game.power, sightMul: hidden() ? 0 : Math.max(0.1, 1 - stat('stealth')) * mut('sightMul') }); // stealth shrinks how far enemies see you
const hidden = () => stat('camo') > 0 && game.stillFor > 0.6 && !(game.camoT > 0) && touchesWall(game.player.x, game.player.y); // Camouflage
function newRun() {
  const param = Number(new URLSearchParams(location.search).get('seed'));
  game.seed = param || (Math.random() * 2 ** 31) | 0;
  game.world = createWorld({ rooms, biomes, tunables, seed: game.seed });
  game.player = makeActor({ x: 3, y: 3 }, 'right');
  game.player.moving = false;
  game.input.want = null; game.input.held = []; Object.assign(game, { hopCd: 0, jumpT: 0, jumpCd: 0, bounceLeft: 0, bounceStacks: 0, bounceAnim: 0, pauseT: 0, tileCount: 0, trail: [], tentacle: null, lean: [0, 0], spikeCd: 0, spikeMax: 1 });
  const ch = character();
  Object.assign(game, { char: ch, score: 0, depth: 0, dashing: false, dashT: 0, level: 1, xp: 0, pips: 0, rerolls: tunables.rerolls, perks: ch.start.map(id => perkById[id]), pending: 0, offer: [] });
  refreshActive(); weapons.reset(); hudKey = ''; $('treeView').hidden = true;
  refreshActive(); Object.assign(game, { hp: stat('maxHp'), mutator: null, invuln: 0, pickups: [], power: 0, rings: [], enemies: [], parts: [], shake: 0, kills: 0, time: 0, lastHit: '', shootFlash: 0, sprintRest: false, bounceReady: undefined, hopping: false, phasing: false });
  Object.assign(game, { leapCd: 0, leapLeft: 0, jumpMax: tunables.jumpTime, boss: null, bolts: [], portal: null, won: false, mode, hazards: [], spawnT: tunables.spawnGrace, stillT: 0, camp: { x: 3, y: 3 } });
  game.lit = {}; game.amb = []; game.secretsFound = new Set();
  game.world.onLoad = spawnEnemies;
  game.world.onUnload = c => { game.enemies = game.enemies.filter(e => e.chunk !== c.cx + ',' + c.cy); };
  game.player.pause = false;
  game.world.around(game.player.x, game.player.y, tunables.loadRadius, tunables.keepRadius);
  game.cam = { x: game.player.x, y: game.player.y };
}

// --- biome look: muting, animated colour grade and ambient particles ------------------
const shadeCache = new Map();
function shade(hex, lit) { // lit 0 = grey and dim, 1 = full colour
  const k = hex + Math.round(lit * 24);
  let v = shadeCache.get(k);
  if (!v) {
    const n = parseInt(hex.slice(1, 7), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, grey = (r + g + b) / 3, br = 0.4 + 0.6 * lit;
    const f = c => Math.round((grey + (c - grey) * lit) * br);
    v = `rgb(${f(r)},${f(g)},${f(b)})`; shadeCache.set(k, v);
  }
  return v;
}
function biomeLit(b) { return game.lit[b.id] ?? tunables.mutedLit; }
function updateAmbient(dt) {
  const w = game.world, cur = w.biomeAtTile(Math.round(game.player.x), Math.round(game.player.y));
  for (const b of biomes) { const goal = b.id === cur.id ? 1 : tunables.mutedLit, v = game.lit[b.id] ?? goal; game.lit[b.id] = v + (goal - v) * Math.min(1, dt * tunables.litSpeed); }
  const halfW = canvas.width / cell / 2 + 1, halfH = canvas.height / cell / 2 + 1;
  if (game.amb.length < tunables.ambientMax && Math.random() < dt * 40) {
    const x = game.cam.x + (Math.random() * 2 - 1) * halfW, y = game.cam.y + (Math.random() * 2 - 1) * halfH, b = w.biomeAtTile(Math.round(x), Math.round(y));
    if (b.fx && !w.isWall(Math.round(x), Math.round(y))) {
      const sp = b.fx.speed, p = b.fx.particle, life = 2.5 + Math.random() * 2;
      const o = { x, y, life, max: life, biome: b, kind: p, ph: Math.random() * 6, vx: 0, vy: 0 };
      if (p === 'spores') { o.vx = (Math.random() - 0.5) * 0.3; o.vy = -0.2 * sp; }
      else if (p === 'wisps') { o.vx = 0.3 * (Math.random() - 0.5); o.vy = -0.15; }
      else if (p === 'embers') { o.vx = (Math.random() - 0.5) * 0.6; o.vy = -(0.8 + Math.random()) * sp; }
      else { o.vx = -0.4; o.vy = (0.6 + Math.random() * 0.5) * sp; } // snow
      game.amb.push(o);
    }
  }
  for (const q of game.amb) { q.life -= dt; q.x += (q.vx + Math.sin(game.time * 1.5 + q.ph) * 0.25) * dt; q.y += q.vy * dt; }
  game.amb = game.amb.filter(q => q.life > 0);
}
function drawAmbient(ox, oy) {
  const cols = { spores: '#bef264', wisps: '#c4b5fd', embers: '#fb923c', snow: '#f0f9ff' };
  for (const q of game.amb) {
    const a = Math.min(1, q.life / 0.8, (q.max - q.life) / 0.6) * (0.25 + 0.75 * biomeLit(q.biome));
    const x = ox + (q.x + 0.5) * cell, y = oy + (q.y + 0.5) * cell;
    ctx.globalAlpha = a * (q.kind === 'embers' ? 0.6 + 0.4 * Math.sin(q.ph + game.time * 12) : 0.85);
    ctx.fillStyle = cols[q.kind];
    if (q.kind === 'wisps') { halo('#c4b5fd', x, y, cell * 0.5); } else { ctx.beginPath(); ctx.arc(x, y, cell * (q.kind === 'snow' ? 0.06 : q.kind === 'embers' ? 0.05 : 0.07), 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
}

function spikeState(trap) {
  const ph = (game.time + trap.phase) % tunables.spikeCycle;
  return ph >= tunables.spikeUp ? 'up' : ph >= tunables.spikeWarn ? 'warn' : 'down';
}

// --- run mode: Endless (default) or Escape (find the exit portal at exitDepth) --------------
let mode = localStorage.getItem('gobz:mode') === 'escape' ? 'escape' : 'endless';
function setMode(m) { mode = m; localStorage.setItem('gobz:mode', m); showMode(); }
function showMode() {
  for (const m of ['endless', 'escape']) $('mode-' + m).setAttribute('aria-pressed', m === mode);
  $('modeText').textContent = mode === 'escape' ? `Reach depth ${tunables.exitDepth}, then find the exit portal.` : 'No end. Go as deep as you can.';
}
function openPortal() {
  if (game.mode !== 'escape' || game.portal || game.depth < tunables.exitDepth) return;
  const spot = tileNear(actorPos(game.player), tunables.exitMinDist, tunables.exitMaxDist);
  if (!spot) return; // tried again on the next tile
  game.portal = { ...spot.t }; toast('The exit is open! Follow the white arrow.'); audio.sfx('win');
}
// Which mutators may turn up (`off` lists the ones switched off) and one to play for the whole run (`pick`).
const mutPrefs = Object.assign({ off: [], pick: '' }, JSON.parse(localStorage.getItem('gobz:mut') || '{}'));
const saveMutPrefs = () => localStorage.setItem('gobz:mut', JSON.stringify(mutPrefs));
function rollMutator() {
  if (mutPrefs.pick) return; // the picked one stays on
  const pool = mutRows.filter(m => !mutPrefs.off.includes(m.id));
  setMutator(pool.length && Math.random() < tunables.mutatorChance ? pool[Math.floor(Math.random() * pool.length)] : null);
}
function setMutator(m) {
  game.mutator = m; showMutatorLook();
  if (m) { discover('mut:' + m.id, m.name + ' mutator'); toast(`Mutator: ${m.name}. ${m.text}`); audio.sfx('levelup'); }
  hudKey = '';
  hud();
}
const mut = (key, base = 1) => game.mutator?.[key] ?? base; // a mutator's multiplier, or 1
// Visual filters: `filter` is a CSS filter on the maze, `overlay` names a layer styled in index.html. The HUD stays readable.
function showMutatorLook() { canvas.style.filter = game.mutator?.filter || ''; $('fx').dataset.fx = game.mutator?.overlay || ''; canvas.dataset.fx = game.mutator?.overlay || ''; }
function biomeMusic(b) { audio.setMusic(game.mutator?.wave ? { ...b.music, wave: game.mutator.wave } : b.music); }

function spawnEnemies(c) {
  if (!c.ring) return;
  const rnd = game.world.rng(c.cx, c.cy, 55);
  let n = 0;
  for (let i = 0; i < tunables.enemyMaxPerChunk; i++) if (rnd() < tunables.enemyBase + tunables.enemyPerRing * (c.ring - 1) - i * 0.25) n++;
  for (let i = 0; i < n; i++) spawnOne(c.floor[Math.floor(rnd() * c.floor.length)], c, rnd);
}
function giveBody(e, body) {
  e.body = body; e.hp += body.hpAdd || 0; e.blinkT = body.blinkEvery || 0; e.speed *= body.speedMul || 1;
  if (body.phase) e.choose = enemyChooser(NO_WALLS, () => mindOf(e), playerInfo);
}
const NO_WALLS = { isWall: () => false }; // what a Spectre sees
// What an enemy acts like right now: its own row, unless a mutator or a camping player overrides it.
function mindOf(e) {
  if (e.boss) return e.row;
  if (e.late && game.stillT > tunables.spawnStillAfter) return { ...e.row, behaviour: 'chase', sight: tunables.huntSight };
  return game.mutator?.behaviour ? { ...e.row, behaviour: game.mutator.behaviour, sight: game.mutator.sight ?? e.row.sight } : e.row;
}
// Enemies also arrive over time. Staying in one spot makes them come faster, and the late ones hunt you.
function updateSpawns(dt, pp) {
  if (Math.hypot(pp.x - game.camp.x, pp.y - game.camp.y) > tunables.spawnCampRadius) { game.camp = { ...pp }; game.stillT = 0; }
  game.stillT += dt;
  game.spawnT -= dt * (game.stillT > tunables.spawnStillAfter ? tunables.spawnStillMul : 1);
  if (game.spawnT > 0) return;
  const mins = game.time / 60; // the longer a run lasts the faster they come, so it always builds to a finish
  game.spawnT = Math.max(tunables.spawnEveryMin, tunables.spawnEvery - tunables.spawnDepthCut * game.depth - tunables.spawnMinuteCut * mins);
  if (game.enemies.filter(e => Math.hypot(e.x - pp.x, e.y - pp.y) < tunables.activeTiles).length >= tunables.spawnMax + tunables.spawnMaxPerMinute * mins) return;
  const spot = tileNear(pp, tunables.spawnMinDist, tunables.spawnMaxDist);
  if (!spot) return;
  const { t, c } = spot, e = spawnOne(t, c); e.late = true; burst(t.x, t.y, e.row.color, 14); ring(t.x, t.y, 0.9);
}
function tileNear(pp, min, max) { // a random floor tile between min and max tiles away
  const cx = Math.floor(pp.x / 7), cy = Math.floor(pp.y / 7), reach = Math.ceil(max / 7), rnd = n => Math.floor(Math.random() * n);
  for (let tries = 0; tries < 60; tries++) {
    const c = game.world.chunk(cx + rnd(reach * 2 + 1) - reach, cy + rnd(reach * 2 + 1) - reach), t = c.floor[rnd(c.floor.length)], d = Math.hypot(t.x - pp.x, t.y - pp.y);
    if (d >= min && d <= max) return { t, c };
  }
  return null;
}
// --- bosses: the boss of the biome you just finished wakes as you enter the next one --------
function wakeBoss(depth) {
  if (game.boss || !depth || depth % tunables.biomeSpan) return;
  const span = depth / tunables.biomeSpan - 1, b = bossById[biomes[span % biomes.length].boss], spot = tileNear(actorPos(game.player), 8, 13);
  if (!b || !spot) return;
  const e = makeActor(spot.t, 'down'), hp = Math.round(b.hp * (1 + tunables.enemyHpPerRing * threatAt(depth)));
  Object.assign(e, { boss: b, row: { id: b.sprite, name: b.name, color: b.color, behaviour: 'chase', sight: 999, hp }, hp, home: spot.c.floor, hitCd: 0, chunk: 'boss', speed: b.speed, atk: 2, turn: 0 });
  e.choose = enemyChooser(game.world, () => e.row, playerInfo);
  game.enemies.push(e); game.boss = e;
  discover('boss:' + b.id, b.name); toast(`${b.name} is awake! Beat it to heal fully, or run.`); audio.sfx('boss'); audio.setIntensity(3); audio.boss = true; burst(e.x, e.y, b.color, 40, true);
}
function dropBoss(text) { // it died or lost you
  game.boss = null; audio.boss = false; audio.setIntensity(game.depth); toast(text); hudKey = '';
}
const bosses = createBosses({
  game, tunables, addHazard, sfx: n => audio.sfx(n),
  spawnMinion: (e, dir) => miniOf(enemyById[e.boss.summon], e, dir),
  hitBolt: b => {
    const at = { x: b.x, y: b.y, dir: 'up', t: 0 };
    if (weapons.guards(b) || stat('shellOn') > 0 && !inFront(at, tunables.shellArc)) { if (!weapons.deflect(b)) audio.sfx('hit'); return false; }
    return hitPlayer(b.by);
  },
});
const foes = createEnemies({ game, tunables, addHazard, sfx: n => audio.sfx(n) });
function miniOf(row, e, dir) { // a small one-hit copy, from Splitters and bosses
  const m = makeActor({ x: e.x, y: e.y }, dir);
  Object.assign(m, { row: { ...row, name: 'Mini ' + row.name, hp: 1 }, hp: 1, hitCd: 0.6, chunk: e.chunk, home: e.home, speed: row === enemyById.slime ? 5.2 : row.speed * 0.8, mini: true });
  m.choose = enemyChooser(game.world, () => mindOf(m), playerInfo);
  game.enemies.push(m);
}
const nameOf = e => (e.body ? e.body.name + ' ' : '') + e.row.name;
function spawnOne(t, c, rnd = Math.random) { // one enemy from the chunk's biome, maybe with a body ability
  const pool = c.biome.enemies.map(id => enemyById[id]).filter(r => c.ring >= (r.from || 0)), row = pool[Math.floor(rnd() * pool.length)];
  let e; for (let i = row.pack || 1; i > 0; i--) e = placeEnemy(row, i > 1 ? c.floor[Math.floor(rnd() * c.floor.length)] : t, c, rnd);
  return e;
}
const threatAt = depth => depth + tunables.threatGrowth * (game.time / 60) ** 2;
function placeEnemy(row, t, c, rnd) {
  const threat = threatAt(c.ring); // deeper or later (slow at first, then steep): tougher, faster, more body abilities
  const e = makeActor(t, ['up', 'down', 'left', 'right'][Math.floor(rnd() * 4)]);
  Object.assign(e, { row, hp: row.hp * (1 + tunables.enemyHpPerRing * threat), home: c.floor, hitCd: 0, chunk: c.cx + ',' + c.cy, speed: row.speed * Math.min(tunables.enemyRingSpeedMax, 1 + tunables.enemyRingSpeed * threat) });
  e.choose = enemyChooser(game.world, () => mindOf(e), playerInfo);
  if (!row.small && rnd() < Math.min(tunables.bodyMax, tunables.bodyPerRing * (threat - tunables.bodyFrom))) giveBody(e, bodyRows[Math.floor(rnd() * bodyRows.length)]);
  game.enemies.push(e);
  return e;
}

const PICK = { heart: { color: '#f43f5e', glyph: '♥' }, power: { color: '#facc15', glyph: '⚡' } };
function spawnPickup(type) {
  const { world, player, cam } = game, cx = Math.floor(player.x / 7), cy = Math.floor(player.y / 7);
  const halfW = canvas.width / cell / 2 + 1, halfH = canvas.height / cell / 2 + 1;
  for (let tries = 0; tries < 30; tries++) {
    const c = world.chunk(cx + Math.floor(Math.random() * 5) - 2, cy + Math.floor(Math.random() * 5) - 2);
    const t = c.floor[Math.floor(Math.random() * c.floor.length)];
    const d = Math.hypot(t.x - player.x, t.y - player.y);
    const offscreen = Math.abs(t.x - cam.x) > halfW || Math.abs(t.y - cam.y) > halfH;
    if (d >= tunables.pickupMinDist && d <= tunables.pickupMaxDist && offscreen) { game.pickups.push({ x: t.x, y: t.y, type }); return; }
  }
}

function damageEnemy(e, dmg) {
  const through = e.boss ? 1 : foes.armour(e); if (through < 1) { dmg *= through; const q = actorPos(e), [x, y] = faceVec(e.dir); burst(q.x + x * 0.4, q.y + y * 0.4, '#e2e8f0', 4); audio.sfx('clang'); }
  e.hp -= dmg; burst(e.x, e.y, e.row.color, 5); audio.sfx('kill');
  if (e.hp <= 0) { const i = game.enemies.indexOf(e); if (i >= 0) killEnemy(i, actorPos(e)); }
}
// A circle that fills up, then blasts everything inside it (Balloon pops, boss slams).
function addHazard(x, y, r, fuse, color, by) { game.hazards.push({ x, y, r, fuse, t: fuse, color, by }); }
function updateHazards(dt, pp) {
  for (const h of game.hazards) {
    if ((h.t -= dt) > 0) continue;
    ring(h.x, h.y, h.r); burst(h.x, h.y, h.color, 24, true); audio.sfx('boom'); game.shake = Math.max(game.shake, 0.18);
    for (const e of [...game.enemies]) if (!e.boss && Math.hypot(e.x - h.x, e.y - h.y) <= h.r) damageEnemy(e, tunables.hazardDamage);
    if (Math.hypot(pp.x - h.x, pp.y - h.y) <= h.r && hitPlayer(h.by)) { gameOver(); return; }
  }
  game.hazards = game.hazards.filter(h => h.t > 0);
}
// A hit that is not simple contact (blasts, tails, boss shots). Returns true if it was fatal.
// Sidestep: some hits miss you while you run
function dodged() { if (!stat('sidestep') || !(game.curSpeed > 0) || Math.random() >= stat('sidestep')) return false; game.invuln = Math.max(game.invuln, 0.5); burst(game.player.x, game.player.y, '#e2e8f0', 10); audio.sfx('dash'); return true; }
function hitPlayer(by) {
  if (game.invuln > 0 || game.jumpT > 0 || game.power > 0 || absorbHit()) return false;
  if (dodged()) return false;
  if (by.startsWith('your own') && game.hp <= 1 + stat('fragile')) return false; // your perks can hurt you, but never finish you off
  return hurtPlayer(by);
}
function ring(x, y, r) { game.rings.push({ x, y, r, life: 0.35 }); }

function startDash() {
  if (stat('dashOn') <= 0 || game.dashCd > 0 || game.dashT > 0 || game.screen !== 'play') return;
  game.dashT = weapons.reach(stat('dashTime') + 0.15 * stat('moveLen')); game.dashCd = weapons.spend('dash', moveCd(stat('dashCd'))); moveStart(); audio.sfx('dash');
}
// Dash, Leap, Hopper's hop, Wall Phase and Bounce are all "movement abilities": the same upgrades work on each of them.
const moveCd = base => weapons.cd(base) / stat('moveHaste');
function moveStart() { if (stat('moveMine') > 0) weapons.dropMine(actorPos(game.player)); }
function moveEnd(q) {
  weapons.landed(q);
  if (stat('moveShock') > 0) { weapons.blastAt(q, weapons.size(tunables.shockRadius), stat('moveShock')); audio.sfx('boom'); game.shake = Math.max(game.shake, 0.1); }
  for (let n = stat('moveVolley'), k = 0; k < n; k++) weapons.fireShot(q.x, q.y, k * 2 * Math.PI / n);
}
// Facing-based protection: is the enemy inside a cone (half-angle `deg`) in front of the player?
function inFront(e, deg) {
  const [fx, fy] = faceVec(game.player.dir), ep = actorPos(e), pp = actorPos(game.player), dx = ep.x - pp.x, dy = ep.y - pp.y, d = Math.hypot(dx, dy) || 1;
  return (fx * dx + fy * dy) / d >= Math.cos(deg * Math.PI / 180);
}
// Anything that stops a hit from an enemy before it costs a heart. Returns true if the hit is prevented.
function blockHit(e) {
  if (game.jumpT > 0) return true;
  if (stat('shellOn') > 0 && !inFront(e, tunables.shellArc)) { weapons.retaliate(e); return true; } // Shell: only the way you face hurts
  if (weapons.guardBlock(e) || weapons.steamroll(e)) return true; // Shield weapon, Steamroller
  if (stat('hopperOn') > 0 && game.jumpCd <= 0) { // Hopper: leap over it
    game.jumpT = game.jumpMax = tunables.jumpTime; game.jumpCd = moveCd(tunables.hopperCd); game.hopping = true; moveStart(); game.invuln = Math.max(game.invuln, tunables.jumpTime); audio.sfx('dash'); burst(game.player.x, game.player.y, '#e5e7eb', 8); return true;
  }
  return absorbHit();
}
function startLeap() { // Leap body: fly over the next 1-2 tiles, whatever they are, and land on floor
  const p = game.player;
  if (stat('leapOn') <= 0 || game.leapCd > 0 || game.leapLeft > 0 || game.screen !== 'play') return;
  const [dx, dy] = DIRS8[p.dir], at = p.t > 0 ? 1 : 0; // mid-tile: the leap starts from the tile ahead
  let n = tunables.leapRange + stat('moveLen');
  while (n > 0 && game.world.isWall(p.x + dx * (n + at), p.y + dy * (n + at))) n--;
  game.leapCd = moveCd(stat('leapCd')); moveStart(); p.pause = false; game.leapLeft = n + at;
  game.jumpT = game.jumpMax = Math.max(tunables.jumpTime, (n + at) / (stat('playerSpeed') * stat('leapSpeed')));
  audio.sfx('jump'); burst(p.x, p.y, '#e5e7eb', 8);
}
function hurtPlayer(by, n = 1) { // returns true if that was fatal
  game.hp -= n + stat('fragile'); game.lastHit = by; game.invuln = stat('invuln'); game.shake = 0.25; audio.sfx('hit'); weapons.onHurt();
  if (game.hp <= 0 && stat('secondWind') > 0 && game.windUp) { game.hp = 1; game.windUp = false; game.invuln = Math.max(game.invuln, 2); toast('Second Wind!'); audio.sfx('levelup'); ring(game.player.x, game.player.y, 1.5); }
  hud();
  return game.hp <= 0;
}
const absorbHit = () => weapons.absorb();
function updateAbilities(dt, pp) { // buttons that are not attacks, then every weapon
  if (game.leapHeld || game.leapTap) startLeap();
  game.leapTap = false; game.leapCd -= dt;
  if (game.dashHeld) startDash();
  weapons.update(dt, pp);
  for (const r of game.rings) r.life -= dt;
  game.rings = game.rings.filter(r => r.life > 0);
}

function killEnemy(i, ep) {
  const e = game.enemies[i];
  game.enemies.splice(i, 1);
  if (e.body?.id === 'splitter') for (const dir of ['left', 'right']) miniOf(enemyById.slime, e, dir);
  const pop = [e.body, game.mutator].find(q => q?.popRadius);
  if (pop) addHazard(ep.x, ep.y, pop.popRadius, pop.popFuse, e.row.color, 'a popped ' + e.row.name);
  burst(ep.x, ep.y, e.row.color, 34, true); ring(ep.x, ep.y, 1.1); game.shake = Math.max(game.shake, 0.08);
  weapons.onKill(ep);
  if (e.boss) { // the main way to heal
    game.hp = Math.min(stat('maxHp'), game.hp + Math.ceil(stat('maxHp') * tunables.bossHeal)); game.score += tunables.bossScore * mut('scoreMul'); game.xp += tunables.bossXp; game.rerolls++; meta.bosses++;
    dropBoss(`${e.row.name} beaten! Healed, +1 reroll.`); audio.sfx('win'); burst(ep.x, ep.y, '#f43f5e', 60, true); game.shake = 0.3;
  }
  game.kills++; game.score += tunables.killScore * mut('scoreMul'); game.xp += tunables.killXp;
  hud();
}

function burst(x, y, color, n, big = false) { // shards that fly out, spin down and shrink; `big` adds a bright core
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, v = (big ? 3 : 2) + Math.random() * (big ? 7 : 4), life = 0.4 + Math.random() * (big ? 0.6 : 0.3);
    game.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: 2 + Math.random() * (big ? 6 : 3), color: big && i % 4 === 0 ? '#ffffff' : color });
  }
}

function gameOver(won = false) {
  game.screen = 'over';
  document.body.classList.remove('playing');
  meta.bestDepth = Math.max(meta.bestDepth, game.depth); meta.totalKills += game.kills; meta.runs++; if (won) meta.wins++; saveMeta();
  const opened = checkUnlocks(); if (opened.length) setTimeout(() => toast(`Unlocked: ${opened.map(c => c.name).join(', ')}!`), 600);
  renderChars(); renderMeta();
  audio.stopMusic(); audio.sfx(won ? 'win' : 'over');
  game.won = won; $('overTitle').textContent = won ? 'You escaped!' : 'Game over'; $('over').classList.toggle('won', won);
  if (game.score > game.best) { game.best = game.score; localStorage.setItem('gobz:best', game.best); }
  $('overBy').textContent = won ? '' : game.lastHit ? `Caught by: ${game.lastHit}` : '';
  $('newBest').hidden = game.score < game.best || !game.score;
  $('runInfo').innerHTML = [['Score', game.score], ['Best', game.best], ['Depth', game.depth], ['Level', game.level], ['Kills', game.kills], ['Time', `${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}`]].map(([k, v]) => `<div><dd>${v}</dd><dt>${k}</dt></div>`).join('');
  $('overPerks').textContent = [...new Set(game.perks)].map(p => p.icon).join(' '); $('overSeed').textContent = `Cave ${game.seed}`;
  $('over').hidden = false; setTimeout(() => game.screen === 'over' && $('btnAgain').focus(), 500); // Enter or Space starts again, but not by accident
}

function play() {
  audio.init();
  newRun();
  audio.setIntensity(0); audio.boss = false;
  biomeMusic(game.world.biomeAtTile(3, 3)); showMutatorLook();
  game.screen = 'play';
  document.body.classList.add('playing');
  $('title').hidden = true;
  $('over').hidden = true;
  if (mutPrefs.pick) setMutator(mutRows.find(m => m.id === mutPrefs.pick) || null);
  hud();
}
$('btnPlay').addEventListener('click', play);
for (const m of ['endless', 'escape']) $('mode-' + m).addEventListener('click', () => setMode(m));
showMode();
$('btnAgain').addEventListener('click', play);
$('btnHome').addEventListener('click', () => { $('over').hidden = true; $('title').hidden = false; game.screen = 'title'; });

// A stat is its tunable with every active perk's add/mul applied (add first, then mul).
function stat(name) {
  let v = tunables[name] ?? 0;
  const list = game.act || game.perks;
  for (const p of list) v += p.mods[name]?.add || 0;
  for (const p of list) v *= p.mods[name]?.mul ?? 1;
  return name === 'maxHp' ? Math.max(1, Math.floor(v)) : v;
}
game.stat = stat; game.info = playerInfo; game.perkById = perkById; game.pickPerk = (p, out) => pickPerk(p, out); game.play = () => play(); game.update = dt => update(dt); game.tunables = tunables; // for tests
game.steer = d => steer(d); game.touchesWall = touchesWall; game.meta = meta; game.characters = charRows; game.setCharacter = id => { charId = id; };
game.setMutator = id => setMutator(mutRows.find(m => m.id === id) || null); game.mutators = mutRows; game.mutPrefs = mutPrefs; game.rollMutator = rollMutator;
game.setMode = setMode; game.wakeBoss = d => wakeBoss(d); game.bossRows = bossRows; game.enemyById = enemyById;
game.setBody = (e, id) => giveBody(e, bodyById[id]); game.damage = damageEnemy;
game.spawnAt = t => spawnOne(t, game.world.chunkAt(t.x, t.y)); // for tests
const xpNeeded = level => (tunables.xpBase + tunables.xpGrowth * (level - 1)) * (1 + stat('pickyXp')) * (game.mutator?.xpNeedMul || 1);

function touchesWall(x, y) { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (game.world.isWall(x + dx, y + dy)) return true; return false; }
// Octopus: while next to a wall it leans into it (looks only). In the open a tentacle holds the nearest wall.
function updateTentacle(dt, pp) {
  if (stat('wallHug') <= 0) { game.tentacle = null; game.lean = [0, 0]; return; }
  const w = game.world, tx = Math.round(pp.x), ty = Math.round(pp.y); let best = null;
  for (let y = ty - 4; y <= ty + 4; y++) for (let x = tx - 4; x <= tx + 4; x++) if (w.isWall(x, y)) {
    const q = { x: Math.max(x - 0.5, Math.min(x + 0.5, pp.x)), y: Math.max(y - 0.5, Math.min(y + 0.5, pp.y)) }; // closest point of that wall tile
    q.d = Math.hypot(q.x - pp.x, q.y - pp.y) - (game.tentacle && Math.hypot(q.x - game.tentacle.x, q.y - game.tentacle.y) < 0.6 ? 0.3 : 0); // hold on to the wall it has
    if (!best || q.d < best.d) best = q;
  }
  const near = best && Math.hypot(best.x - pp.x, best.y - pp.y) < 0.85, k = Math.min(1, dt * 14), aim = near ? [best.x - pp.x, best.y - pp.y] : [0, 0], n = Math.hypot(...aim) || 1;
  game.lean = game.lean.map((v, i) => v + (aim[i] / n * 0.2 - v) * k);
  if (!near && best && !game.tentacle) { audio.sfx('retract'); }
  game.tentacle = near ? null : best;
}
const pull = dir => { const t = game.tentacle, p = actorPos(game.player); return t ? DIRS8[dir][0] * (t.x - p.x) + DIRS8[dir][1] * (t.y - p.y) : 0; }; // above 0: toward the wall
// Constrictor: everything inside the loop your tail just closed, or right beside it, is crushed.
function crush(loop) {
  const inside = q => { let c = false; for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) { const a = loop[i], b = loop[j]; if ((a.y > q.y) !== (b.y > q.y) && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  audio.sfx('boom'); game.shake = Math.max(game.shake, 0.2);
  for (const s of loop.filter((_, i) => i % 3 === 0)) burst(s.x, s.y, game.char?.color || tunables.player, 4);
  for (const e of [...game.enemies]) { const q = actorPos(e); if (inside(q) || loop.some(s => Math.hypot(s.x - q.x, s.y - q.y) < 1)) weapons.hit(e, tunables.constrictDamage, false, true); }
}
function gainPip() {
  game.score += tunables.pipScore * mut('scoreMul');
  game.pips++;
  if (game.pips % tunables.rerollEvery === 0) game.rerolls++;
  audio.sfx('pip');
  weapons.refund(stat('pipRefund'));
  if (stat('spikePips') > 0 && game.spikeCd > 0) { game.spikeCd = 0; audio.sfx('regrow'); }
  if (game.pips % tunables.heartEvery === 0 && !stat('noHeal')) spawnPickup('heart');
  if (game.pips % tunables.powerEvery === 0) spawnPickup('power');
  game.xp += tunables.pipXp * stat('xpMul') * mut('xpMul');
  while (game.xp >= xpNeeded(game.level)) { game.xp -= xpNeeded(game.level); game.level++; game.pending++; }
}

const SLOT_LABEL = { body: 'BODY', weapon: 'WEAPON', move: 'MOVEMENT', passive: 'PASSIVE', boost: 'BOOST', branch: 'BRANCH', fusion: 'FUSION' };
const slotSize = slot => (slot === 'weapon' ? tunables.weaponSlots : 1);
const rankOf = id => game.perks.filter(p => p.id === id).length;
const owned = id => rankOf(id) > 0;
const rootsOf = slot => game.perks.filter(p => p.slot === slot && !p.requires);
// `requires` is one perk or a list where any one will do. An upgrade works while a perk it needs is owned and working;
// otherwise it is offline (kept, not lost). `ranks` lets a perk be taken several times.
const needs = p => [p.requires || []].flat();
const isActive = (p, list = game.perks) => { const on = id => list.some(q => q.id === id && isActive(q, list)); return !p.requires || (p.fuse ? p.fuse.every(g => g.some(on)) : needs(p).some(on)); };
// Opposites (`excludes`) shut each other out, whichever of the two names the other.
const clash = p => game.perks.find(q => p.excludes?.includes(q.id) || q.excludes?.includes(p.id)) || (p.slot === 'branch' ? clash(perkById[p.requires]) : undefined); // a branch locks along with its boost
function refreshActive() { game.act = game.perks.filter(p => isActive(p)); }
// You hold one body and `weaponSlots` weapons (perks with no `requires`); perks with `requires` are their upgrades. Taking one
// too many swaps one out, and its upgrades go offline until you own it again. Passives are unlimited.
function perkState(p) {
  if (rankOf(p.id) >= (p.ranks || 1)) return isActive(p) ? 'owned' : 'offline';
  if (clash(p)) return 'blocked';
  if (p.requires) return isActive(p) ? 'open' : owned(p.id) ? 'offline' : 'locked';
  if (p.slot === 'passive' || p.slot === 'boost') return 'open';
  return rootsOf(p.slot).length >= slotSize(p.slot) ? 'replace' : 'open';
}
const namesOf = ids => ids.map(id => perkById[id].name).join(', ');
const usable = p => needs(p).filter(id => game.act.some(q => q.id === id)); // the perks you own that make this one work
function eligible() {
  const rows = perkRows.filter(p => p.offer !== false && ['open', 'replace'].includes(perkState(p)));
  return rows;
}
const WARN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 1.5 21h21z" fill="#3b0a0a" stroke="#ff3b30" stroke-width="2" stroke-linejoin="round"/><path d="M12 9v6" stroke="#ff3b30" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="18" r="1.4" fill="#ff3b30"/></svg>';
const lostWith = root => { const left = game.perks.filter(q => q !== root), n = game.act.filter(q => q !== root && !isActive(q, left)).length; return n ? ` · ${n} upgrade${n > 1 ? 's' : ''} go offline` : ''; };
function replaceWarning(p) { // markup saying what picking this root perk throws away
  if (perkState(p) !== 'replace') return '';
  const roots = rootsOf(p.slot);
  return `<span class="warn">${WARN_SVG}<span>${roots.length > 1 ? 'Swaps out one of your weapons' : `Replaces ${roots[0].name}${lostWith(roots[0])}`}</span></span>`;
}
function chooseSwap(p) { // both weapon slots are full: which one goes?
  const back = document.createElement('button'); back.className = 'perk'; back.innerHTML = '<b>Back</b>'; back.addEventListener('click', () => renderOffer());
  $('perkHint').textContent = `Swap which weapon for ${p.name}?`;
  $('perkChoices').replaceChildren(...rootsOf(p.slot).map(root => {
    const b = document.createElement('button'); b.className = 'perk replace';
    b.innerHTML = `<b>${root.icon} ${root.name}</b><small>${root.text}</small><span class="warn">${WARN_SVG}<span>Goes away${lostWith(root)}</span></span>`;
    b.addEventListener('click', () => pickPerk(p, root)); return b;
  }), back);
}
function rollOffer() {
  const cards = 3 + stat('cards'), pool = eligible().sort(() => Math.random() - 0.5), take = test => { const i = pool.findIndex(test); if (i >= 0 && game.offer.length < cards) game.offer.push(...pool.splice(i, 1)); };
  game.offer = [];
  if (Math.random() < tunables.fusionChance) take(p => p.fuse); // the payoff for owning both parts should not take all run to turn up
  if (!rootsOf('weapon').length) take(p => p.slot === 'weapon' && !p.requires); // always a way to arm yourself
  if (cards - game.offer.length >= 2 && Math.random() < tunables.forkChance) { // the two branches of a boost always come together, so you see what you give up
    const one = pool.find(p => p.slot === 'branch' && p.excludes.every(id => pool.some(q => q.id === id))); if (one) for (const id of [one.id, ...one.excludes]) take(p => p.id === id);
  }
  if (rootsOf('weapon').length) take(p => p.requires && p.slot !== 'branch'); // always something that builds on what you have
  if (Math.random() < tunables.boostChance) take(p => p.slot === 'boost'); // one plain, big stat card to weigh against the twists
  const last = p => (p.slot === 'boost') + 2 * (p.slot === 'branch'); pool.sort((a, b) => last(a) - last(b)); // a second boost, or half a fork, only when nothing else is left
  while (game.offer.length < cards && pool.length) take(p => perkState(p) !== 'replace' || !game.offer.some(q => perkState(q) === 'replace')) ?? (pool.every(p => perkState(p) === 'replace') && game.offer.push(pool.pop()));
  game.offer.sort(() => Math.random() - 0.5);
  renderOffer();
}
const rankTag = (p, next = 0) => (p.ranks ? ` <small class="rank">${'●'.repeat(Math.min(p.ranks, rankOf(p.id) + next))}${'○'.repeat(Math.max(0, p.ranks - rankOf(p.id) - next))}</small>` : '');
const perkText = p => (p.slot === 'boost' ? p.text.replace(/\+[^,]+/, '<b class="plusnum">$&</b>').replace(/−.+/, '<b class="minusnum">$&</b>') : p.text);
const shutsOut = p => { const ids = perkRows.filter(q => p.excludes?.includes(q.id) || q.excludes?.includes(p.id)).map(q => q.id); return ids.length ? `<small class="shuts">🔒 ${clash(p) ? `Locked out: you took ${clash(p).name}` : `Locks out ${namesOf(ids)}`}</small>` : ''; };
const opens = p => { const ids = perkRows.filter(q => q.slot === 'branch' && q.requires === p.id).map(q => perkById[q.id]); return ids.length ? `<small class="opens">Then pick one: ${ids.map(q => `${q.icon} ${q.name}`).join(' or ')}</small>` : ''; };
// What a stat perk does for the weapons you hold right now
function statLines(p) {
  const row = statRows.find(s => s.id === p.stat); if (!row || row.does['*']) return '';
  const mine = rootsOf('weapon').filter(w => row.does[w.id]).map(w => `${w.name}: ${row.does[w.id]}`);
  return mine.length ? `<small class="does">${mine.join(' · ')}</small>` : '';
}
function statChips() { // your numbers, for the tree
  const pct = v => Math.round(v * 100) + '%', val = { count: v => '+' + Math.round(v), crit: pct };
  return statRows.map(s => { const v = weapons.now[s.id](); return `<span class="chip${v !== (s.id === 'count' || s.id === 'crit' ? 0 : 1) ? ' on' : ''}">${s.icon} ${s.name} <b>${(val[s.id] || pct)(v)}</b></span>`; }).join('');
}
const cardHtml = p => `<b>${p.icon} ${p.name}</b> <small class="slot ${p.slot}">${SLOT_LABEL[p.slot]}</small>${rankTag(p, 1)}${p.requires ? ` <small class="up">${p.fuse ? '' : 'for '}${namesOf(usable(p)).replace(', ', p.fuse ? ' + ' : ', ')}</small>` : ''}<br><small>${perkText(p)}</small>${statLines(p)}${opens(p)}${shutsOut(p)}${replaceWarning(p)}`;
game.cardHtml = cardHtml;
function renderOffer() {
  $('perkHint').textContent = 'Pick a perk';
  const box = $('perkChoices');
  box.replaceChildren(...game.offer.map(p => {
    const b = document.createElement('button');
    b.className = 'perk';
    b.dataset.perk = p.id;
    const warn = replaceWarning(p);
    if (warn) b.classList.add('replace');
    b.innerHTML = cardHtml(p);
    b.addEventListener('click', () => (rootsOf(p.slot).length > 1 && warn ? chooseSwap(p) : pickPerk(p)));
    return b;
  }));
  $('btnReroll').textContent = `Reroll (${game.rerolls})`;
  $('btnReroll').disabled = game.rerolls <= 0;
  $('btnSkip').textContent = game.hp < stat('maxHp') ? 'Skip, heal a heart' : 'Skip, +1 reroll';
}
function openPerks() {
  game.screen = 'perk';
  audio.sfx('levelup');
  rollOffer();
  $('perkLevel').textContent = game.level - game.pending + 1;
  $('perkPick').hidden = false;
  if (!game.offer.length) skipPerk();
}
function pickPerk(p, out = null) { // `out`: the root to swap away when the slot is full (the oldest if not said)
  audio.sfx('pick');
  const oldMax = stat('maxHp');
  if (perkState(p) === 'replace') { const root = out || rootsOf(p.slot)[0]; game.perks = game.perks.filter(q => q !== root); } // its upgrades stay, offline
  game.perks.push(p); discover('perk:' + p.id, p.name); refreshActive();
  const newMax = stat('maxHp');
  if (newMax !== oldMax) game.hp = Math.max(1, Math.min(newMax, Math.round(game.hp * newMax / oldMax)));
  if (p.mods.skin) game.skinUp = true;
  Object.assign(game, { bounceLeft: 0, bounceStacks: 0, hopping: false, phasing: false }); game.player.pause = false;
  donePicking();
}
function skipPerk() { // no card worth having: take a heart (or a reroll) instead
  audio.sfx('pickup'); if (game.hp < stat('maxHp')) game.hp++; else game.rerolls++;
  donePicking();
}
function donePicking() {
  game.pending--;
  $('perkPick').hidden = true;
  if (game.pending > 0) return openPerks();
  game.screen = 'play'; game.windUp = true; weapons.pulse();
  hudKey = ''; hud();
}
game.skipPerk = skipPerk; $('btnSkip').addEventListener('click', skipPerk);
const perkView = createPerkView({ game, perkRows, perkById, rankOf, perkState, needs, perkText, statLines, opens, shutsOut, statChips, slotLabel: SLOT_LABEL, weaponSlots: tunables.weaponSlots });
// Tree screen: every perk. Browse only; level-ups offer three.
let treeFrom = null;
function toggleTree() {
  if ($('treeView').hidden) {
    if (game.screen !== 'play' && game.screen !== 'perk') return;
    treeFrom = game.screen; game.screen = 'tree'; perkView.tree($('treeBody')); perkView.stats($('treeStats')); $('treeView').hidden = false; $('treeView').scrollTop = 0; $('btnTree').textContent = '✕';
  } else if (game.screen === 'tree') { $('treeView').hidden = true; game.screen = treeFrom; $('btnTree').textContent = '🌳'; }
}
// Paused: your build as a hex flower beside the menu, which keeps its own space (see #build in index.html)
function showBuild(on) {
  document.body.classList.toggle('paused', on); perkView.hideTip();
  if (on) { perkView.stats($('buildStats')); perkView.flower($('flower')); }
}
addEventListener('resize', () => { if (document.body.classList.contains('paused')) perkView.flower($('flower')); });
$('btnTree').addEventListener('click', toggleTree);
$('btnTreeClose').addEventListener('click', toggleTree);
$('btnReroll').addEventListener('click', () => { if (game.rerolls > 0) { game.rerolls--; rollOffer(); } });

const weapons = createWeapons({ game, stat, tunables, ring, burst, damageEnemy: (e, n) => damageEnemy(e, n), addHazard, toast, sfx: n => audio.sfx(n), takePip: (x, y) => { if (game.world.hasPip(x, y) && game.world.takePip(x, y)) gainPip(); } });
game.weapons = weapons;

let hudKey = '';
function hud() {
  const b0 = game.world && game.world.biomeAtTile(game.player.x, game.player.y);
  const key = [game.level, Math.round(game.xp * 10), game.score, game.depth, game.perks.map(p => p.id).join(), b0 && b0.id, game.hp, game.skinUp, game.windUp, game.mutator && game.mutator.id, game.boss && game.boss.hp].join('|');
  if (key === hudKey) return;
  hudKey = key;
  for (const [id, st] of [['btnDash', 'dashOn'], ['btnLeap', 'leapOn']]) $(id).hidden = stat(st) <= 0;
  const blaster = stat('blastOn') > 0 && !stat('meteor'), domer = stat('shieldOn') > 0; $('btnBlast').hidden = !blaster && !domer; $('btnBlast').textContent = (blaster ? '🌀' : '') + (domer ? '🔰' : ''); $('btnBlast').classList.toggle('two', blaster && domer);
  $('btnShoot').hidden = stat('shootOn') <= 0 && stat('swordOn') <= 0; $('btnShoot').textContent = (stat('swordOn') > 0 ? '🗡️' : '') + (stat('shootOn') > 0 ? '●' : '');
  $('hopInd').hidden = stat('hopOn') <= 0;
  $('level').textContent = game.level;
  $('xpFill').style.width = Math.min(100, (game.xp / xpNeeded(game.level)) * 100) + '%';
  $('perkIcons').textContent = [...new Set(game.act)].map(p => p.icon + (rankOf(p.id) > 1 ? rankOf(p.id) : '')).join('');
  $('score').textContent = game.score;
  const maxHp = stat('maxHp');
  $('hp').textContent = maxHp > 6 ? `♥ ${Math.max(0, game.hp)}/${maxHp}` : '♥'.repeat(Math.max(0, game.hp)) + '♡'.repeat(Math.max(0, maxHp - game.hp));
  if (stat('skin') > 0) $('hp').textContent += game.skinUp ? ' ◉' : ' ○';
  if (stat('secondWind') > 0 && game.windUp) $('hp').textContent += ' 🪽';
  $('depth').textContent = game.mode === 'escape' ? `${game.depth}/${tunables.exitDepth}` : game.depth;
  const b = game.world && game.world.biomeAtTile(game.player.x, game.player.y);
  $('bossBar').hidden = !game.boss;
  if (game.boss) { $('bossName').textContent = game.boss.row.name; $('bossFill').style.width = Math.max(0, game.boss.hp / game.boss.row.hp * 100) + '%'; }
  $('biome').textContent = b ? b.name + (game.mutator ? ' · ' + game.mutator.name : '') : '';
}

// --- input: keyboard + touch swipe -------------------------------------------------
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const SHOOT_KEYS = ['Space', 'KeyJ'], DASH_KEYS = ['ShiftLeft', 'ShiftRight', 'KeyK'], BLAST_KEYS = ['KeyE', 'KeyL'], LEAP_KEYS = ['KeyQ', 'KeyU'];
function heldWant() { // Strategist: two held perpendicular keys make a diagonal
  const h = game.input.held;
  if (stat('diag') > 0 && h.length >= 2) {
    const a = h[h.length - 1], b = h[h.length - 2], v = [a, b].find(d => d === 'up' || d === 'down'), z = [a, b].find(d => d === 'left' || d === 'right');
    if (v && z) return (v === 'up' ? 'u' : 'd') + (z === 'left' ? 'l' : 'r');
  }
  return h[h.length - 1] || null;
}
function steer(dir) {
  if (dir !== game.input.want) game.bounceReady = true; // Bouncy: each new press into a wall bounces
  game.input.want = dir;
  const p = game.player;
  if (!p || game.screen !== 'play' || p.t <= 0 || stat('sticky') > 0 || game.leapLeft > 0) return; // Sprinter commits: no mid-tile turns, nor mid-leap
  if (dir === OPPOSITE[p.dir]) reverse(p);
  // Corner forgiveness: pressed a turn just after passing the junction? Snap back to it and turn.
  else if (dir !== p.dir && p.t <= tunables.cornerSlack && canGo(game.world, p.x, p.y, dir)) { p.t = 0; p.dir = dir; }
}
addEventListener('keydown', e => {
  if (KEYS[e.code]) {
    const h = game.input.held; if (!h.includes(KEYS[e.code])) h.push(KEYS[e.code]);
    steer(heldWant()); e.preventDefault();
  }
  if (SHOOT_KEYS.includes(e.code)) { game.fireHeld = game.fireTap = true; e.preventDefault(); }
  if (DASH_KEYS.includes(e.code)) { game.dashHeld = true; startDash(); e.preventDefault(); }
  if (BLAST_KEYS.includes(e.code)) { game.blastHeld = game.blastTap = true; e.preventDefault(); }
  if (LEAP_KEYS.includes(e.code)) { game.leapHeld = game.leapTap = true; e.preventDefault(); }
  if (e.code === 'KeyT' || (e.code === 'Tab' && game.screen === 'play')) { toggleTree(); e.preventDefault(); }
  if (game.screen === 'perk' && /^(Digit|Numpad)[1-5]$/.test(e.code)) { $('perkChoices').children[e.code.at(-1) - 1]?.click(); e.preventDefault(); }
  if (game.screen === 'perk' && /^(Digit|Numpad)0$/.test(e.code)) { skipPerk(); e.preventDefault(); }
  if (e.code === 'Escape' && game.screen === 'tree') { toggleTree(); e.preventDefault(); }
  if ((e.code === 'Enter' || e.code === 'Space') && game.screen === 'title') play();
});
addEventListener('keyup', e => {
  if (KEYS[e.code]) { const h = game.input.held; game.input.held = h.filter(d => d !== KEYS[e.code]); game.input.want = heldWant(); }
  if (SHOOT_KEYS.includes(e.code)) game.fireHeld = false;
  if (DASH_KEYS.includes(e.code)) game.dashHeld = false;
  if (BLAST_KEYS.includes(e.code)) game.blastHeld = false;
  if (LEAP_KEYS.includes(e.code)) game.leapHeld = false;
});
addEventListener('blur', () => { game.input.held = []; game.input.want = null; game.fireHeld = game.dashHeld = game.blastHeld = game.leapHeld = false; });
// Touch: hold and drag to move (release to stop); on-screen buttons for the weapons
// On-screen D-pad (fixed, bottom-left). Pointer capture keeps the thumb tracked even when it slides off the pad.
// One cardinal direction at a time; the other axis must beat the current one by dpadSwitch to change axis.
const dpad = $('dpad');
let dpadId = null, dpadDir = null;
function dpadMove(e) {
  const r = dpad.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  if (Math.hypot(dx, dy) < r.width * tunables.dpadDead) return;
  if (stat('diag') > 0) { // 8-way pad: 45-degree sectors, keep the current one until the thumb is 30 degrees past its centre
    const SECT = ['right', 'dr', 'down', 'dl', 'left', 'ul', 'up', 'ur'], ang = Math.atan2(dy, dx) * 180 / Math.PI;
    const cur = SECT.indexOf(dpadDir), off = cur < 0 ? 999 : Math.abs(((ang - cur * 45 + 540) % 360) - 180);
    if (off <= 30) return;
    const dir8 = SECT[((Math.round(ang / 45) % 8) + 8) % 8];
    if (dir8 !== dpadDir) { dpadDir = dir8; dpad.dataset.dir = dir8; steer(dir8); }
    return;
  }
  let horiz = dpadDir ? dpadDir === 'left' || dpadDir === 'right' : Math.abs(dx) >= Math.abs(dy);
  const main = horiz ? Math.abs(dx) : Math.abs(dy), side = horiz ? Math.abs(dy) : Math.abs(dx);
  if (dpadDir && side > main * tunables.dpadSwitch) horiz = !horiz;
  const dir = horiz ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  if (dir !== dpadDir) { dpadDir = dir; dpad.dataset.dir = dir; steer(dir); }
}
const dpadStop = e => { if (e.pointerId !== dpadId) return; dpadId = null; dpadDir = null; delete dpad.dataset.dir; game.input.want = null; };
dpad.addEventListener('pointerdown', e => { if (dpadId !== null) return; dpadId = e.pointerId; dpadDir = null; dpad.setPointerCapture(e.pointerId); dpadMove(e); e.preventDefault(); });
dpad.addEventListener('pointermove', e => { if (e.pointerId === dpadId) dpadMove(e); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) dpad.addEventListener(ev, dpadStop);
// Stop the browser's own gestures (scroll, long-press menu, double-tap zoom) from stealing touches
for (const ev of ['touchstart', 'touchmove']) canvas.addEventListener(ev, e => e.preventDefault(), { passive: false });
addEventListener('contextmenu', e => { if (document.body.classList.contains('playing')) e.preventDefault(); });
for (const [id, key] of [['btnShoot', 'fireHeld'], ['btnDash', 'dashHeld'], ['btnBlast', 'blastHeld'], ['btnLeap', 'leapHeld']]) {
  const b = $(id);
  b.addEventListener('pointerdown', e => {
    b.setPointerCapture(e.pointerId); game[key] = true; b.classList.add('down');
    if (key === 'dashHeld') startDash(); else game[key.replace('Held', 'Tap')] = true;
    e.preventDefault();
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { game[key] = false; b.classList.remove('down'); });
}

// --- simulation --------------------------------------------------------------------
function update(dt) {
  if (game.screen !== 'play') return;
  game.time += dt;
  const { world, player } = game;
  const wasDashing = game.dashing;
  if (game.dashT > 0) game.dashT = Math.max(0, game.dashT - dt);
  game.dashing = game.dashT > 0;
  if (wasDashing && !game.dashing) moveEnd(actorPos(player));
  const here = world.trapAt(Math.round(actorPos(player).x), Math.round(actorPos(player).y));
  const speed = stat('playerSpeed') * (game.rushT > 0 ? 1 + stat('killSpeed') : 1) * (1 + Math.min(game.player.straight, 10) * stat('momentum')) * (1 + stat('bounceBoost') * game.bounceStacks) * (DIRS[player.dir] ? 1 : Math.SQRT1_2) * (game.dashing ? stat('dashMult') : 1) * (!game.tentacle || game.dashing ? 1 : pull(player.dir) > 0 ? tunables.tentaclePull : Math.max(0.25, 1 - tunables.tentacleDrag * game.tentacle.d)) * (game.leapLeft > 0 ? stat('leapSpeed') : 1) * (game.mutator?.speedMul || 1) * (here?.type === 'goo' ? tunables.gooSlow : 1);
  const chooser = playerChooser(world, game.input, {
    leaping: () => game.leapLeft > 0,
    dashing: () => game.dashing, autorun: () => stat('autorun') > 0,
    drag: a => (game.tentacle ? Object.keys(DIRS).filter(d => canGo(world, a.x, a.y, d) && pull(d) > 0.2).sort((p, q) => pull(q) - pull(p))[0] : null),
    bouncing: () => game.bounceLeft > 0,
    bounce: (a, want, open) => { // Bouncy: push into any wall and spring off it: on the way you were going if that is free, else anywhere
      if (stat('bounceOn') <= 0 || game.bounceLeft > 0 || (open && a.dir !== want && !game.bounceReady)) return null;
      const outs = Object.keys(DIRS).filter(d => d !== want && canGo(world, a.x, a.y, d)), go = open && a.dir !== want ? a.dir : outs[Math.floor(Math.random() * outs.length)];
      if (!go) return null;
      Object.assign(game, { bounceReady: false, bounceStacks: Math.min(tunables.bounceMax, game.bounceStacks + 1), bounceLeft: tunables.bounceTiles + stat('moveLen'), bounceAnim: 0.4, bounceT: tunables.bounceHold, bounceWall: DIRS[want] });
      moveStart(); audio.sfx('bounce'); burst(a.x + DIRS[want][0] * 0.4, a.y + DIRS[want][1] * 0.4, '#fb923c', 10); return go;
    },
    hopDepth: () => Math.max(1, 1 + stat('moveLen')),
    hop: () => { if (stat('hopOn') <= 0 || game.hopCd > 0) return false; game.hopCd = moveCd(stat('hopCd')); game.phasing = true; moveStart(); audio.sfx('phase'); burst(player.x, player.y, '#c4b5fd', 12); return true; },
  });
  if (game.spikeCd > 0 && !stat('spikePips') && (game.spikeCd -= dt) <= 0) audio.sfx('regrow');
  game.hopCd -= dt; game.jumpT = Math.max(0, game.jumpT - dt); game.jumpCd -= dt; game.bounceAnim = Math.max(0, game.bounceAnim - dt);
  if (game.hopping && game.jumpT <= 0) { game.hopping = false; moveEnd(actorPos(player)); }
  if (game.bounceStacks > 0 && (game.bounceT -= dt) <= 0) { game.bounceStacks--; game.bounceT = 0.6; } // the boost fades
  if (player.pause) { game.pauseT -= dt; if (game.pauseT <= 0) { player.pause = false; if (game.sprintRest) { game.sprintRest = false; moveStart(); } } }
  // Sprinter: a turn means stopping first, then waiting stickyTurnDelay before the new direction
  const turnChooser = stat('sticky') > 0 ? a => {
    const d = chooser(a);
    if (d && d !== a.dir && a.moving && !game.turnReady) { player.pause = true; game.pauseT = tunables.stickyTurnDelay / stat('moveHaste'); game.turnReady = true; return null; }
    if (d && d !== a.dir) game.turnReady = false;
    return d;
  } : chooser;
  if (!player.pause) advance(player, speed * dt, turnChooser, p => {
    game.tileCount++;
    if (game.bounceLeft > 0 && --game.bounceLeft === 0) moveEnd(p);
    if (game.phasing && !world.isWall(p.x, p.y)) { game.phasing = false; moveEnd(p); burst(p.x, p.y, '#c4b5fd', 12); }
    if (game.leapLeft > 0 && --game.leapLeft === 0) moveEnd(p);
    if (stat('sprintPause') > 0 && game.tileCount % tunables.sprintEvery === 0) { p.pause = true; p.moving = false; game.pauseT = tunables.sprintStopTime / stat('moveHaste'); game.sprintRest = true; moveEnd(p); } // Sprinter stops every 4th tile
    if (stat('fireTrail') > 0 && (game.dashing || game.leapLeft > 0) && !world.isWall(p.x, p.y)) weapons.dropFire(p.x, p.y);
    if (world.isSecret(p.x, p.y) && !game.secretsFound.has(p.x + ',' + p.y)) { game.secretsFound.add(p.x + ',' + p.y); toast('Secret passage!'); audio.sfx('pickup'); }
    if (world.takePip(p.x, p.y)) gainPip();
    const ring = world.ringAtTile(p.x, p.y);
    if (ring > game.depth) { game.depth = ring; audio.setIntensity(game.boss ? 3 : ring); game.score += tunables.depthBonus; if (ring % tunables.biomeSpan === 0) { rollMutator(); wakeBoss(ring); } }
    openPortal();
    world.around(p.x, p.y, tunables.loadRadius, tunables.keepRadius);
    biomeMusic(world.biomeAtTile(p.x, p.y));
    hud();
  });
  const pp = actorPos(player), d = faceVec(player.dir);
  updateTentacle(dt, pp);
  game.curSpeed = player.moving && !player.pause ? speed : 0;
  if (stat('snakeOn') > 0) { // Snake: a tail of recent positions; touching it hurts
    const last = game.trail[0];
    if (!last || Math.hypot(last.x - pp.x, last.y - pp.y) >= tunables.snakeSegGap) game.trail.unshift({ x: pp.x, y: pp.y });
    game.trail.length = Math.min(game.trail.length, Math.min(stat('constrict') > 0 ? tunables.constrictLen : tunables.snakeMax, (stat('constrict') > 0 ? tunables.constrictLen / 2 : tunables.snakeBase) + Math.floor(game.pips / tunables.snakePerPips)));
    if ((game.invuln <= 0 || stat('constrict') > 0) && game.jumpT <= 0) for (let i = 0, away = false; i < game.trail.length; i++) { // only a part of the tail that has been well away from your head can be bitten, so dodging back and forth is safe
      const d = Math.hypot(game.trail[i].x - pp.x, game.trail[i].y - pp.y); away ||= d > tunables.snakeSafe;
      if (away && d < 0.4) { if (stat('constrict') > 0) { crush(game.trail.slice(0, i + 1)); game.trail.length = 1; break; } game.trail.length = i; if (!absorbHit() && hurtPlayer('your own tail')) return gameOver(); break; }
    }
    // Enemies that touch the tail hurt you
    if (stat('barbs') > 0 || game.invuln <= 0) for (const e of [...game.enemies]) {
      const q = actorPos(e); if (!game.trail.some((s, i) => i > 1 && Math.hypot(s.x - q.x, s.y - q.y) < 0.55)) continue;
      if (stat('barbs') > 0) { if (!(e.tailCd > 0)) { e.tailCd = tunables.hitCooldown; weapons.hit(e, tunables.tailDamage, false, true); } continue; } // Barbed Tail
      weapons.retaliate(e); if (hitPlayer(nameOf(e))) return gameOver(); break;
    }
  } else game.trail.length = 0;
  if (stat('regen') > 0 && game.hp < stat('maxHp') && (game.regenT = (game.regenT || 0) + dt * stat('regen')) >= 1) { game.regenT = 0; game.hp++; burst(pp.x, pp.y, '#f43f5e', 8); }
  const mag = stat('magnet');
  if (mag > 0) {
    const r = Math.ceil(mag), tx = Math.round(pp.x), ty = Math.round(pp.y);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.hypot(tx + dx - pp.x, ty + dy - pp.y) <= mag && world.hasPip(tx + dx, ty + dy) && world.takePip(tx + dx, ty + dy)) gainPip();
    }
  }
  hud();
  if (game.pending > 0) { openPerks(); return; }
  // enemies near the player act; far ones wait
  game.invuln = Math.max(0, game.invuln - dt);
  for (const e of [...game.enemies]) {
    if (Math.hypot(e.x - player.x, e.y - player.y) > tunables.activeTiles) continue;
    if (e.push) { weapons.movePushed(e, dt); continue; } // flying backwards from a shove
    let sp = e.speed * (e.boss ? bosses.think(e, dt, pp) : foes.think(e, dt, pp));
    if (e.body?.id === 'charger') sp *= e.straight >= 3 ? tunables.chargerFast : tunables.chargerSlow;
    if (e.body?.id === 'blinker') {
      e.blinkT -= dt;
      if (e.blinkT <= 0) {
        const t = e.home[Math.floor(Math.random() * e.home.length)];
        if (Math.hypot(t.x - player.x, t.y - player.y) >= 6) { e.x = t.x; e.y = t.y; e.t = 0; e.straight = 0; e.blinkT = e.body.blinkEvery; burst(t.x, t.y, '#ffffff', 6); }
        else e.blinkT = 0.3;
      }
    }
    e.slowT = Math.max(0, (e.slowT || 0) - dt); if (e.slowT > 0) sp *= tunables.slowMul;
    if (stat('zugzwang') > 0 && Math.hypot(e.x - pp.x, e.y - pp.y) < tunables.zugRange) sp *= game.curSpeed > 0 ? tunables.zugMove : tunables.zugStill; // Your Move
    if (e.pinT > 0) sp = 0; // Pin Down
    e.curSp = sp * tunables.enemySpeedMul * mut('speedMul') * mut('enemySpeedMul');
    advance(e, e.curSp * dt, foes.rushing(e) ? a => (canGo(world, a.x, a.y, a.dir) ? a.dir : null) : e.choose);
    if (e.body?.tail) { // Snake body: remember where the head has been
      const q = actorPos(e), last = (e.trail ||= [])[0];
      if (!last || Math.hypot(last.x - q.x, last.y - q.y) >= tunables.snakeSegGap) e.trail.unshift(q);
      e.trail.length = Math.min(e.trail.length, e.body.tail + 1);
    }
    if (e.body && e.onScreen > 0 && Math.random() < dt * 6) { const q = actorPos(e); game.parts.push({ x: q.x + (Math.random() - 0.5) * 0.6, y: q.y + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5), vy: (Math.random() - 0.5) - 0.5, life: 0.5, color: bodyParticle[e.body.id] }); }
  }
  if (game.portal && Math.hypot(game.portal.x - pp.x, game.portal.y - pp.y) < 0.6) { game.score += tunables.exitScore; return gameOver(true); }
  updateSpawns(dt, pp);
  game.power = Math.max(0, game.power - dt);
  if (here?.type === 'spikes' && spikeState(here) === 'up' && game.jumpT <= 0 && game.invuln <= 0 && game.power <= 0) {
    if (!absorbHit() && hurtPlayer('spikes')) return gameOver();
  }
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const k = game.pickups[i];
    if (Math.hypot(k.x - pp.x, k.y - pp.y) < 0.7) {
      game.pickups.splice(i, 1); audio.sfx('pickup');
      if (k.type === 'heart' && stat('noHeal') > 0) toast('Thick Hide: hearts do nothing for you'); else if (k.type === 'heart') game.hp = Math.min(stat('maxHp'), game.hp + 1); else game.power = tunables.powerTime;
      hud();
    } else if (Math.hypot(k.x - pp.x, k.y - pp.y) > 60) game.pickups.splice(i, 1);
  }
  const halfW = canvas.width / cell / 2 + 0.5, halfH = canvas.height / cell / 2 + 0.5;
  for (const e of game.enemies) {
    if (Math.abs(e.x - game.cam.x) < halfW && Math.abs(e.y - game.cam.y) < halfH) {
      e.onScreen = (e.onScreen || 0) + dt;
      if (e.onScreen >= 1) { discover(e.row.id, e.row.name); if (e.body) discover('body:' + e.body.id, e.body.name + ' body'); }
    } else e.onScreen = 0;
  }
  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i]; if (!e) continue; // a blast took several at once
    const ep = actorPos(e);
    e.hitCd = Math.max(0, e.hitCd - dt);
    if (Math.hypot(ep.x - pp.x, ep.y - pp.y) > tunables.hitRadius * (e.mini || e.row.small ? 0.8 : Math.sqrt(mut('enemyScale'))) + weapons.girth(e) + (game.dashing ? weapons.size(0.6) - 0.6 : 0)) continue;
    if (stat('spikyOn') > 0 && game.spikeCd <= 0 && e.hitCd <= 0 && game.power <= 0) { // Spiky: touching hurts them, not you, and breaks the spikes for a while
      e.hitCd = tunables.hitCooldown; game.spikeCd = game.spikeMax = weapons.cd(stat('spikeRegrow')); game.invuln = Math.max(game.invuln, 0.35); audio.sfx('snap'); burst(ep.x, ep.y, '#d6d3d1', 12); weapons.retaliate(e);
      for (let n = stat('quills'), k = 0; k < n; k++) weapons.fireShot(pp.x, pp.y, k * 2 * Math.PI / n, { hit: new Set([e]) }); // the one that broke them is not hit again
      if (e.hp <= 0 || weapons.hit(e, tunables.spikeDamage, false, true)) continue;
    }
    if (game.power > 0 && e.boss) { if (e.hitCd <= 0) { e.hitCd = tunables.hitCooldown; damageEnemy(e, tunables.bossPowerDamage); } } // too big to eat whole
    else if (game.power > 0) { killEnemy(i, ep); audio.sfx('kill'); } // powered up: eat them
    else if (game.dashing) { // dashing is the attack: it damages, you take nothing
      if (e.hitCd > 0) continue;
      e.hitCd = tunables.hitCooldown;
      if (e.body?.thorns && game.invuln <= 0 && !absorbHit() && hurtPlayer(nameOf(e), e.body.thorns)) return gameOver();
      weapons.hit(e, stat('dashDamage'), false, true);
      if (stat('bulldoze') > 0 && e.hp > 0) { weapons.shove(e, { x: ep.x - d[0], y: ep.y - d[1] }, 4); e.hitCd = 0.15; }
    } else if (game.invuln <= 0) { // otherwise contact hurts and the enemy survives
      if (blockHit(e) || dodged()) continue;
      if (hurtPlayer(nameOf(e))) return gameOver();
    }
  }
  for (const q of game.parts) { const dr = Math.exp(-3 * dt); q.vx *= q.max ? dr : 1; q.vy *= q.max ? dr : 1; q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; }
  game.parts = game.parts.filter(q => q.life > 0);
  if (!game.dashing) for (const e of game.enemies) if (e.trail?.slice(1).some(q => Math.hypot(q.x - pp.x, q.y - pp.y) < 0.45)) { if (hitPlayer(nameOf(e))) return gameOver(); break; }
  if (weapons.burning(pp) && hitPlayer('your own fire')) return gameOver();
  updateHazards(dt, pp);
  if (game.screen !== 'play') return;
  if (bosses.updateBolts(dt, pp)) return gameOver();
  if (game.boss && Math.hypot(game.boss.x - pp.x, game.boss.y - pp.y) > tunables.bossLeash) { const b = game.boss; game.enemies = game.enemies.filter(e => e !== b); dropBoss(`${b.row.name} lost your trail.`); }
  updateAbilities(dt, pp);
  updateAmbient(dt);
  game.shake = Math.max(0, game.shake - dt); game.shootFlash = Math.max(0, (game.shootFlash || 0) - dt);
  const lead = player.moving ? tunables.camLead * (game.dashing ? 1.5 : 1) : 0;
  const cdv = (v, m) => Math.max(0, Math.min(1, v / m)) * 360;
  $('btnShoot').style.setProperty('--cd', Math.min(stat('swordOn') > 0 ? cdv(game.swordCd, weapons.cd(stat('swordCd'))) : 360, stat('shootOn') > 0 ? cdv(game.shootCd, weapons.cd(stat('shootCd'))) : 360) + 'deg'); $('btnDash').style.setProperty('--cd', cdv(game.dashCd, moveCd(stat('dashCd'))) + 'deg'); $('btnBlast').style.setProperty('--cd', Math.min(stat('blastOn') > 0 && !stat('meteor') ? cdv(game.blastCd, weapons.cd(stat('blastCd'))) : 360, stat('shieldOn') > 0 ? cdv(game.domeCd, weapons.cd(stat('shieldCd'))) : 360) + 'deg'); $('btnLeap').style.setProperty('--cd', cdv(game.leapCd, moveCd(stat('leapCd'))) + 'deg');
  const hop = $('hopInd'); hop.style.setProperty('--cd', cdv(game.hopCd, moveCd(stat('hopCd'))) + 'deg'); hop.classList.toggle('ready', game.hopCd <= 0);
  const k = 1 - Math.exp(-tunables.camSmooth * dt);
  game.cam.x += (pp.x + d[0] * lead - game.cam.x) * k;
  game.cam.y += (pp.y + d[1] * lead - game.cam.y) * k;
}

// --- render ------------------------------------------------------------------------
let cell = 24;
function resize() {
  const dpr = devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  cell = Math.max(8, Math.round(Math.min(canvas.width, canvas.height) / tunables.viewTiles));
}
addEventListener('resize', resize);

let lightCv = null;
const lightSprites = new Map();
function lightSprite(r) { // soft white disc used to cut holes in the darkness
  const k = Math.round(r / 4) * 4;
  let s = lightSprites.get(k);
  if (!s) { s = document.createElement('canvas'); s.width = s.height = k * 2; const c = s.getContext('2d'), gr = c.createRadialGradient(k, k, 0, k, k, k); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, k * 2, k * 2); lightSprites.set(k, s); }
  return s;
}
// The maze is dim; light surrounds you, a little around every enemy and more around modified ones.
function drawLight(ox, oy, cx, cy, tt) {
  if (!lightCv) lightCv = document.createElement('canvas');
  if (lightCv.width !== canvas.width || lightCv.height !== canvas.height) { lightCv.width = canvas.width; lightCv.height = canvas.height; }
  const lc = lightCv.getContext('2d'), m = game.mutator;
  lc.globalCompositeOperation = 'source-over'; lc.clearRect(0, 0, lightCv.width, lightCv.height);
  lc.fillStyle = `rgba(2,4,12,${m?.dark ? 0.97 : tunables.lightDark * (1 - prefs.bright * 0.25)})`; lc.fillRect(0, 0, lightCv.width, lightCv.height);
  lc.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, a = 1) => { lc.globalAlpha = a; const k = Math.max(4, Math.round(r)); lc.drawImage(lightSprite(k), x - k, y - k, k * 2, k * 2); };
  hole(cx, cy, cell * (m?.dark ?? tunables.lightRadius) * (game.dashing ? 1.15 : 1));
  for (const e of game.enemies) {
    const ep = actorPos(e), ex = ox + (ep.x + 0.5) * cell, ey = oy + (ep.y + 0.5) * cell;
    if (ex < -cell * 4 || ey < -cell * 4 || ex > canvas.width + cell * 4 || ey > canvas.height + cell * 4) continue;
    hole(ex, ey, cell * (e.boss ? 5 : e.body ? tunables.modLight : tunables.enemyLight), e.body ? 0.9 : 0.65);
  }
  for (const s of game.shots) hole(ox + (s.x + 0.5) * cell, oy + (s.y + 0.5) * cell, cell * 1.4, 0.7);
  for (const k of game.pickups) hole(ox + (k.x + 0.5) * cell, oy + (k.y + 0.5) * cell, cell * 2, 0.8);
  if (game.portal) hole(ox + (game.portal.x + 0.5) * cell, oy + (game.portal.y + 0.5) * cell, cell * 4);
  for (const q of game.domes) hole(ox + (q.x + 0.5) * cell, oy + (q.y + 0.5) * cell, cell * (q.r + 1), 0.9);
  for (const q of game.fires) hole(ox + (q.x + 0.5) * cell, oy + (q.y + 0.5) * cell, cell * 1.2, 0.6);
  for (const q of game.mines) hole(ox + (q.x + 0.5) * cell, oy + (q.y + 0.5) * cell, cell * 1.2, 0.6);
  lc.globalAlpha = 1; lc.globalCompositeOperation = 'source-over';
  ctx.drawImage(lightCv, 0, 0);
}

function edgeArrow(kx, ky, color, t, size = 1) { // points from the screen edge at something out of view
  const m = cell * 1.1 * size, ax = Math.min(canvas.width - m, Math.max(m, kx)), ay = Math.min(canvas.height - m, Math.max(m, ky));
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(Math.atan2(ky - ay, kx - ax)); ctx.scale(size, size); ctx.fillStyle = color; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 6);
  ctx.beginPath(); ctx.moveTo(cell * 0.5, 0); ctx.lineTo(-cell * 0.3, cell * 0.35); ctx.lineTo(-cell * 0.3, -cell * 0.35); ctx.fill(); ctx.restore(); ctx.globalAlpha = 1;
}
function draw() {
  ctx.fillStyle = tunables.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const { world, cam } = game;
  if (!world) return;
  if (game.screen !== 'play') game.shake = 0; // the world stands still behind menus
  const sh = game.shake > 0 && prefs.shake ? game.shake * cell * 0.5 : 0;
  const ox = Math.round(canvas.width / 2 - (cam.x + 0.5) * cell + (Math.random() - 0.5) * sh), oy = Math.round(canvas.height / 2 - (cam.y + 0.5) * cell + (Math.random() - 0.5) * sh);
  const x0 = Math.floor(-ox / cell), x1 = Math.ceil((canvas.width - ox) / cell);
  const y0 = Math.floor(-oy / cell), y1 = Math.ceil((canvas.height - oy) / cell);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const c = world.chunkAt(x, y), b = c.biome, px = ox + x * cell, py = oy + y * cell, lit = biomeLit(b);
    const hidden = c.secret.has(x + ',' + y) && Math.hypot(x - game.player.x, y - game.player.y) > tunables.secretReveal;
    if (hidden || world.isWall(x, y)) {
      ctx.fillStyle = shade(b.wall, lit); ctx.fillRect(px, py, cell, cell);
      // only outline where the wall meets floor, so wall blocks read as one solid shape
      ctx.fillStyle = shade(b.edge, lit); ctx.globalAlpha = 0.7; const lw = Math.max(1, Math.round(cell / 14));
      if (!world.isWall(x, y - 1)) ctx.fillRect(px, py, cell, lw);
      if (!world.isWall(x, y + 1)) ctx.fillRect(px, py + cell - lw, cell, lw);
      if (!world.isWall(x - 1, y)) ctx.fillRect(px, py, lw, cell);
      if (!world.isWall(x + 1, y)) ctx.fillRect(px + cell - lw, py, lw, cell);
      if (hidden) { // a crack gives the secret door away
        ctx.strokeStyle = shade(b.edge, lit); ctx.beginPath(); ctx.moveTo(px + cell * 0.3, py + cell * 0.15); ctx.lineTo(px + cell * 0.55, py + cell * 0.4); ctx.lineTo(px + cell * 0.4, py + cell * 0.6); ctx.lineTo(px + cell * 0.7, py + cell * 0.88); ctx.lineWidth = Math.max(1, cell / 16); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = shade(b.floor, lit); ctx.fillRect(px, py, cell, cell);
      if (b.fx) { ctx.globalAlpha = b.fx.shimmer * lit * (0.5 + 0.5 * Math.sin(game.time * 1.6 * b.fx.speed + x * 0.9 + y * 0.6)); ctx.fillStyle = b.fx.tint; ctx.fillRect(px, py, cell, cell); ctx.globalAlpha = 1; }
      const trap = c.traps.get(x + ',' + y);
      if (trap) {
        if (trap.type === 'goo') { ctx.fillStyle = b.edge; ctx.globalAlpha = 0.28; ctx.beginPath(); ctx.arc(px + cell / 2, py + cell / 2, cell * 0.42, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
        else {
          const st = spikeState(trap);
          ctx.strokeStyle = st === 'up' ? '#ef4444' : st === 'warn' ? '#fbbf24' : '#64748b'; ctx.lineWidth = Math.max(1, cell / 14);
          const len = st === 'up' ? 0.34 : st === 'warn' ? 0.2 : 0.08;
          for (let k = 0; k < 4; k++) for (let j = 0; j < 4; j++) { const sx = px + cell * (0.2 + k * 0.2), sy = py + cell * (0.2 + j * 0.2); ctx.beginPath(); ctx.moveTo(sx, sy + cell * 0.05); ctx.lineTo(sx, sy - cell * len * 0.5); ctx.stroke(); }
        }
      }
      if (c.pips.has(x + ',' + y)) {
        ctx.fillStyle = shade(b.pip, Math.max(lit, 0.6));
        ctx.globalAlpha = 0.35 + 0.65 * lit; halo(b.pip, px + cell / 2, py + cell / 2, cell * 0.45); ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(px + cell / 2, py + cell / 2, cell * 0.11, 0, 7); ctx.fill();
      }
    }
  }
  const tt = performance.now() / 1000;
  drawAmbient(ox, oy);
  for (const r of game.rings) { ctx.strokeStyle = '#fde68a'; ctx.globalAlpha = r.life / 0.35; ctx.lineWidth = Math.max(2, cell / 8); ctx.beginPath(); ctx.arc(ox + (r.x + 0.5) * cell, oy + (r.y + 0.5) * cell, cell * r.r * (1.3 - r.life / 0.35), 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
  for (const e of game.enemies) {
    const ep = actorPos(e), ex = ox + (ep.x + 0.5) * cell, ey = oy + (ep.y + 0.5) * cell;
    if (ex < -cell || ey < -cell || ex > canvas.width + cell || ey > canvas.height + cell) continue;
    if (e.row.aura) { ctx.strokeStyle = e.row.color; ctx.globalAlpha = 0.35 + 0.15 * Math.sin(tt * 3); ctx.setLineDash([cell / 5, cell / 6]); ctx.lineWidth = Math.max(1.5, cell / 18); ctx.beginPath(); ctx.arc(ex, ey, cell * e.row.aura.radius, tt * 0.4, tt * 0.4 + 6.28); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
    const ed = DIRS[e.dir], idle = e.row.behaviour === 'lurk' && !e.moving, r = cell * (e.mini ? 0.27 : e.row.small ? 0.2 : 0.4) * (e.boss ? e.boss.scale : mut('enemyScale'));
    if (e.boss) { halo(e.windup > 0 ? '#ef4444' : e.row.color, ex, ey, cell * (2.4 + 0.2 * Math.sin(tt * 4))); if (e.windup > 0) ctx.translate((Math.random() - 0.5) * cell * 0.12, 0); }
    if (e.body) halo(e.row.color, ex, ey, cell * 1.3); // only modified enemies carry their own light
    if (e.trail) for (let i = e.trail.length - 1; i > 0; i--) { ctx.fillStyle = i % 2 ? e.row.color : '#f8fafc'; ctx.beginPath(); ctx.arc(ox + (e.trail[i].x + 0.5) * cell, oy + (e.trail[i].y + 0.5) * cell, cell * (0.28 - 0.025 * i), 0, 7); ctx.fill(); }
    ctx.globalAlpha = idle && !e.row.disguise ? 0.6 : e.body?.phase ? 0.55 : (e.body?.id === 'blinker' && e.blinkT < 1 && Math.floor(e.blinkT * 10) % 2 ? 0.3 : 1);
    drawEnemy(ctx, e.row.id, ex, ey, r * (e.aim > 0 && e.row.shoot ? 1.25 : 1), ed, tt, e.row.color, { idle, aim: e.aim > 0, rushing: e.rushing > 0 });
    if (e.buffed > 0) { ctx.strokeStyle = '#c084fc'; ctx.lineWidth = Math.max(1.5, cell / 16); for (const s of [0.5, 0.95]) { ctx.beginPath(); ctx.moveTo(ex - r * 0.5, ey - r * s); ctx.lineTo(ex, ey - r * (s + 0.4)); ctx.lineTo(ex + r * 0.5, ey - r * s); ctx.stroke(); } }
    if (e.slowT > 0) { ctx.strokeStyle = '#fde047'; ctx.lineWidth = Math.max(1.5, cell / 14); for (let k = 0; k < 3; k++) { const a = tt * 5 + k * 2.09; ctx.beginPath(); ctx.arc(ex + Math.cos(a) * r * 0.9, ey - r * 0.9 + Math.sin(a) * r * 0.3, r * 0.12, 0, 7); ctx.stroke(); } } // dazed
    e.top = Math.max(e.top || 0, e.hp); if (!e.boss && e.hp < e.top && e.hp > 0) { const w = cell * 0.7, h = Math.max(3, cell * 0.09), y = ey + r + cell * 0.08; ctx.fillStyle = '#000a'; ctx.fillRect(ex - w / 2, y, w, h); ctx.fillStyle = '#f87171'; ctx.fillRect(ex - w / 2, y, w * e.hp / e.top, h); } // hurt: show what is left
    if (e.body) drawBodyFx(ctx, e.body.id, ex, ey, r, ed, tt, e);
    if (e.boss) { ctx.setTransform(1, 0, 0, 1, 0, 0); drawCrown(ctx, ex, ey - r * 0.95, r * 0.6); }
    ctx.globalAlpha = 1;
  }
  for (const q of game.parts) { const f = q.max ? Math.max(0, q.life / q.max) : Math.max(0, q.life * 2), sz = q.max ? q.size * (0.35 + 0.65 * f) : 4; ctx.globalAlpha = Math.min(1, f * 1.4); ctx.fillStyle = q.color; ctx.fillRect(ox + (q.x + 0.5) * cell - sz / 2, oy + (q.y + 0.5) * cell - sz / 2, sz, sz); }
  const t = performance.now() / 1000;
  const arrows = [];
  for (const k of game.pickups) {
    const kx = ox + (k.x + 0.5) * cell, ky = oy + (k.y + 0.5) * cell, def = PICK[k.type];
    if (kx > -cell && ky > -cell && kx < canvas.width + cell && ky < canvas.height + cell) {
      halo(def.color, kx, ky, cell * (1.0 + 0.15 * Math.sin(t * 5)));
      ctx.font = `${cell * 0.8}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(def.glyph, kx, ky + cell * 0.04);
    } else arrows.push(() => edgeArrow(kx, ky, def.color, t));
  }
  if (game.portal) {
    const x = ox + (game.portal.x + 0.5) * cell, y = oy + (game.portal.y + 0.5) * cell;
    if (x > 0 && y > 0 && x < canvas.width && y < canvas.height) {
      halo('#e0f2fe', x, y, cell * (1.8 + 0.2 * Math.sin(t * 3)));
      ctx.lineWidth = Math.max(2, cell / 12);
      for (let k = 0; k < 4; k++) { ctx.strokeStyle = k % 2 ? '#22d3ee' : '#f8fafc'; const a = t * (k % 2 ? 2.4 : -1.8) + k; ctx.beginPath(); ctx.arc(x, y, cell * (0.6 - k * 0.13), a, a + 4.2); ctx.stroke(); }
    } else arrows.push(() => edgeArrow(x, y, '#f8fafc', t, 1.4));
  }
  if (game.boss) { const q = actorPos(game.boss), bx = ox + (q.x + 0.5) * cell, by = oy + (q.y + 0.5) * cell; if (bx < 0 || by < 0 || bx > canvas.width || by > canvas.height) arrows.push(() => edgeArrow(bx, by, '#ef4444', t, 1.5)); }
  const pp = actorPos(game.player); let cx = ox + (pp.x + 0.5) * cell, cy = oy + (pp.y + 0.5) * cell; const d = faceVec(game.player.dir);
  if (game.dashing) for (let i = 1; i <= 4; i++) {
    ctx.globalAlpha = 0.35 / i; ctx.fillStyle = tunables.dashColor;
    ctx.beginPath(); ctx.arc(cx - d[0] * i * cell * 0.5, cy - d[1] * i * cell * 0.5, cell * 0.4, 0, 7); ctx.fill();
  }
  if (stat('diag') > 0) for (const [name, [x, y]] of Object.entries(DIRS8)) { // Strategist: a faint 8-way compass, brighter the way you hold
    const a = Math.atan2(y, x), open = canGo(world, game.player.x, game.player.y, name);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a); ctx.fillStyle = '#e6ecff'; ctx.globalAlpha = game.input.want === name ? 0.85 : open ? 0.32 : 0.1;
    ctx.beginPath(); ctx.moveTo(cell * 1.08, 0); ctx.lineTo(cell * 0.84, -cell * 0.12); ctx.lineTo(cell * 0.84, cell * 0.12); ctx.fill(); ctx.restore();
  }
  ctx.globalAlpha = 1;
  if (game.trail.length) { // Snake tail: scaly body, thinner toward the end
    const n = game.trail.length, skin = game.char?.color || tunables.player, at = i => [ox + (game.trail[i].x + 0.5) * cell, oy + (game.trail[i].y + 0.5) * cell], fat = i => cell * (0.36 - 0.24 * (i / n) ** 1.5);
    const discs = (color, scale) => { ctx.fillStyle = color; for (let i = n - 1; i >= 0; i--) { ctx.beginPath(); ctx.arc(...at(i), fat(i) * scale, 0, 7); ctx.fill(); } };
    ctx.globalAlpha = game.invuln > 0 && Math.floor(game.invuln * 12) % 2 ? 0.35 : 1;
    discs('#0b1f0f', 1.18); discs(skin, 1);
    ctx.fillStyle = '#0b1f0f66'; for (let i = 1; i < n; i += 2) { const [x, y] = at(i), q = at(i - 1), a = Math.atan2(q[1] - y, q[0] - x), r = fat(i); ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6); ctx.lineTo(x - Math.sin(a) * r * 0.6, y + Math.cos(a) * r * 0.6); ctx.lineTo(x - Math.cos(a) * r * 0.6, y - Math.sin(a) * r * 0.6); ctx.lineTo(x + Math.sin(a) * r * 0.6, y - Math.cos(a) * r * 0.6); ctx.fill(); } // diamonds down the back
    ctx.globalAlpha = 1;
  }
  weapons.draw(ctx, ox, oy, cell, pp, halo, t);
  if (game.jumpT > 0) { ctx.globalAlpha = 0.35; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(cx, cy + cell * 0.25, cell * 0.38, cell * 0.14, 0, 0, 7); ctx.fill(); }
  ctx.globalAlpha = game.invuln > 0 && Math.floor(game.invuln * 12) % 2 ? 0.35 : 1;
  const lift = game.jumpT > 0 ? Math.sin(Math.PI * (1 - game.jumpT / game.jumpMax)) * cell * 0.7 : 0;
  const cx0 = cx, cy0 = cy; cy -= lift; cx += game.lean[0] * cell; cy += game.lean[1] * cell;
  if (stat('wallHug') > 0) drawTentacles(ctx, cx, cy, cell, game.char?.color || tunables.player, performance.now() / 1000, game.lean, game.tentacle && [ox + (game.tentacle.x + 0.5) * cell, oy + (game.tentacle.y + 0.5) * cell]);
  const body = game.dashing ? tunables.dashColor : (game.char?.color || tunables.player), tt2 = performance.now() / 1000, ang = Math.atan2(d[1], d[0]);
  halo(body, cx, cy, cell * (game.dashing ? 1.7 : 1.1));
  if (game.power > 0) { ctx.strokeStyle = '#facc15'; ctx.lineWidth = Math.max(2, cell / 10); ctx.beginPath(); ctx.arc(cx, cy, cell * 0.62, -1.57, -1.57 + 6.28 * (game.power / tunables.powerTime)); ctx.stroke(); }
  ctx.save(); ctx.translate(cx, cy);
  const lw = Math.max(1.5, cell / 12), has = n => stat(n) > 0;
  ctx.strokeStyle = '#e6ecff'; ctx.fillStyle = '#e6ecff'; ctx.lineWidth = lw;
  const barrel = (a, len, w) => { ctx.save(); ctx.rotate(a); ctx.fillStyle = '#cbd5e1'; ctx.fillRect(cell * 0.2, -w / 2, cell * len, w); ctx.restore(); };
  if (stat('splitShots') > 0) { barrel(ang + 0.5, 0.3, cell * 0.09); barrel(ang - 0.5, 0.3, cell * 0.09); }
  if (has('pierce')) { ctx.save(); ctx.rotate(ang); ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.moveTo(cell * 0.6, 0); ctx.lineTo(cell * 0.48, -cell * 0.07); ctx.lineTo(cell * 0.48, cell * 0.07); ctx.fill(); ctx.restore(); }
  if (has('autofire')) { const a = tt2 * 3; ctx.fillStyle = '#22d3ee'; ctx.beginPath(); ctx.arc(Math.cos(a) * cell * 0.62, Math.sin(a) * cell * 0.62, cell * 0.1, 0, 7); ctx.fill(); }
  if (has('mineOn') || has('moveMine')) { ctx.fillStyle = '#ef4444'; for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.785; ctx.beginPath(); ctx.moveTo(Math.cos(a) * cell * 0.58, Math.sin(a) * cell * 0.58); ctx.lineTo(Math.cos(a + 0.2) * cell * 0.4, Math.sin(a + 0.2) * cell * 0.4); ctx.lineTo(Math.cos(a - 0.2) * cell * 0.4, Math.sin(a - 0.2) * cell * 0.4); ctx.fill(); } }
  if (has('moveShock') || has('hitShock')) { ctx.globalAlpha *= 0.5 + 0.3 * Math.sin(tt2 * 5); ctx.strokeStyle = '#fde68a'; ctx.beginPath(); ctx.arc(0, 0, cell * (0.55 + 0.05 * Math.sin(tt2 * 5)), 0, 7); ctx.stroke(); ctx.globalAlpha = game.invuln > 0 && Math.floor(game.invuln * 12) % 2 ? 0.35 : 1; }
  if (has('moveVolley')) { ctx.fillStyle = '#f472b6'; for (let k = 0; k < 4; k++) { const a = k * 1.571; ctx.fillRect(Math.cos(a) * cell * 0.45 - cell * 0.05, Math.sin(a) * cell * 0.45 - cell * 0.05, cell * 0.1, cell * 0.1); } }
  if (stat('dashMult') > tunables.dashMult || stat('dashCd') < tunables.dashCd) { ctx.fillStyle = tunables.dashColor; ctx.beginPath(); ctx.moveTo(-d[0] * cell * 0.62, -d[1] * cell * 0.62); ctx.lineTo(-d[0] * cell * 0.38 - d[1] * cell * 0.12, -d[1] * cell * 0.38 + d[0] * cell * 0.12); ctx.lineTo(-d[0] * cell * 0.38 + d[1] * cell * 0.12, -d[1] * cell * 0.38 - d[0] * cell * 0.12); ctx.fill(); }
  if (has('guardOn')) { const half = weapons.guardArc() * Math.PI / 180, n = weapons.extra() + 1, up = weapons.guardUp(), k = ctx.globalAlpha; ctx.strokeStyle = '#60a5fa'; ctx.globalAlpha = up ? k : k * 0.25; ctx.lineWidth = lw * (up ? 2.4 : 1.2); ctx.lineCap = 'round'; for (let i = 0; i < n; i++) { const a = ang + i * 2 * Math.PI / n; ctx.beginPath(); ctx.arc(0, 0, cell * 0.66, a - half, a + half); ctx.stroke(); } ctx.globalAlpha = k; ctx.lineCap = 'butt'; ctx.lineWidth = lw; }
  weapons.drawHeld(ctx, cell, ang);
  if (hidden()) ctx.globalAlpha *= 0.35;
  if (has('shellOn')) { ctx.strokeStyle = '#b45309'; ctx.lineWidth = lw * 2.6; ctx.beginPath(); ctx.arc(0, 0, cell * 0.5, ang + (game.tucked ? 0 : 2.2), ang + (game.tucked ? 6.29 : 4.08)); ctx.stroke(); ctx.lineWidth = lw; }
  if (has('spikyOn')) { // spikes shoot back out over the last fifth of a second; the ring underneath fills up until then
    const left = Math.max(0, game.spikeCd), out = left > 0 ? Math.max(0, 1 - left / 0.2) : 1, tip = 0.42 + 0.24 * (out < 1 ? out * 1.25 : 1);
    if (left > 0) { ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = lw * 1.3; ctx.beginPath(); ctx.arc(0, 0, cell * 0.72, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left / game.spikeMax)); ctx.stroke(); ctx.lineWidth = lw; }
    ctx.fillStyle = '#d6d3d1'; for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + tt2 * 0.5; ctx.beginPath(); ctx.moveTo(Math.cos(a) * cell * tip, Math.sin(a) * cell * tip); ctx.lineTo(Math.cos(a + 0.16) * cell * 0.4, Math.sin(a + 0.16) * cell * 0.4); ctx.lineTo(Math.cos(a - 0.16) * cell * 0.4, Math.sin(a - 0.16) * cell * 0.4); ctx.fill(); }
  }
  ctx.restore();
  const chew = game.player.moving || game.dashing ? 0.5 + 0.5 * Math.sin(tt2 * 16) : 0, flash = Math.max(0, game.shootFlash || 0) * 6;
  const sq = game.bounceAnim > 0 ? 0.55 * Math.sin(Math.PI * game.bounceAnim / 0.4) * (game.bounceAnim > 0.2 ? 1 : -0.5) : 0, wall = game.bounceWall || [1, 0], wa = Math.atan2(wall[1], wall[0]); // Bouncy: flatten against the wall, then stretch
  if (game.phasing || hidden()) ctx.globalAlpha *= 0.45;
  ctx.save(); ctx.translate(cx + wall[0] * Math.max(0, sq) * cell * 0.45, cy + wall[1] * Math.max(0, sq) * cell * 0.45); ctx.rotate(wa); ctx.scale(1 - sq, 1 + sq * 0.8); ctx.rotate(-wa); ctx.translate(-cx, -cy);
  drawGoblin(ctx, cx, cy, cell * 0.42, cardinal(game.player.dir), body, Math.min(1, chew * 0.7 + flash), tt2, game.char?.look);
  ctx.restore();
  cx = cx0; cy = cy0;
  ctx.globalAlpha = 1;
  drawLight(ox, oy, cx, cy, tt);
  for (const h of game.hazards) { // drawn over the darkness: a warning must always be readable
    const hx = ox + (h.x + 0.5) * cell, hy = oy + (h.y + 0.5) * cell, k = 1 - h.t / h.fuse;
    ctx.fillStyle = '#ef4444'; ctx.globalAlpha = 0.16; ctx.beginPath(); ctx.arc(hx, hy, cell * h.r, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(hx, hy, cell * h.r * k, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fca5a5'; ctx.lineWidth = Math.max(2, cell / 14); ctx.beginPath(); ctx.arc(hx, hy, cell * h.r, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const b of game.bolts) { const bx = ox + (b.x + 0.5) * cell, by = oy + (b.y + 0.5) * cell; halo(b.color, bx, by, cell * 0.5); ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(bx, by, cell * 0.17, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, by, cell * 0.08, 0, 7); ctx.fill(); }
  for (const f of arrows) f();
}

const mute = $('btnMute');
const showMute = () => { mute.textContent = audio.muted ? '🔇' : '🔊'; mute.setAttribute('aria-pressed', audio.muted); };
mute.addEventListener('click', () => { audio.setMuted(!audio.muted); audio.init(); showMute(); });
showMute();

const VOLS = [0, 0.3, 0.5, 0.7, 0.8, 1]; // each press goes one louder, then back to silent
function stepVolume(kind) { const i = VOLS.findIndex(v => v >= audio.vol[kind] - 0.001); audio.setVolume(kind, VOLS[(i + 1) % VOLS.length]); audio.sfx('pick'); }

const tips = createTips({ rows: tipRows, box: $('tipBar'), touch: matchMedia('(pointer: coarse)').matches, conditions: {
  start: () => true, moved: () => game.tileCount > 2, unarmed: () => !rootsOf('weapon').length, armed: () => rootsOf('weapon').length > 0, level: () => game.level > 1, level5: () => game.level > 4,
  button: () => stat('shootOn') > 0 || stat('swordOn') > 0, area: () => stat('blastOn') > 0 || stat('shieldOn') > 0, areaUsed: () => game.blastCd > 0 || game.domeCd > 0, attacked: () => game.shootCd > 0 || game.swordCd > 0, dash: () => stat('dashOn') > 0, dashed: () => game.dashing,
  auto: () => rootsOf('weapon').some(id => ['mine', 'lance', 'guard', 'minions', 'chain'].includes(id)), hurt: () => game.hp < stat('maxHp'), healed: () => game.hp >= stat('maxHp'), perks: () => game.perks.length > 2,
} });
game.tips = tips;

// One list for both places: the title's Settings screen and the pause menu (which adds Fullscreen itself)
const SETTINGS = [
  { label: () => `Sound: ${audio.muted ? 'off' : 'on'}`, click: () => mute.click() },
  ...[['music', 'Music'], ['sfx', 'Effects']].map(([kind, name]) => ({ label: () => `${name} volume: ${Math.round(audio.vol[kind] * 100)}%`, click: () => stepVolume(kind) })),
  { label: () => `Screen shake: ${prefs.shake ? 'on' : 'off'}`, click: () => { prefs.shake = !prefs.shake; savePrefs(); } },
  { label: () => `Cave light: ${['normal', 'bright', 'brightest'][prefs.bright]}`, click: () => { prefs.bright = (prefs.bright + 1) % 3; savePrefs(); } },
  { label: () => `Tips: ${tips.on ? 'on' : 'off'}`, click: () => tips.set(!tips.on) },
];
function openSettings() {
  const full = { label: () => `Fullscreen: ${document.fullscreenElement ? 'on' : 'off'}`, click: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()) };
  $('setRows').replaceChildren(...[...SETTINGS, ...(document.fullscreenEnabled ? [full] : [])].map(s => {
    const b = document.createElement('button'); b.textContent = s.label(); b.addEventListener('click', async () => { await s.click(); b.textContent = s.label(); }); return b;
  }));
  $('settings').hidden = false; $('setRows').firstChild.focus();
}
$('btnSet').addEventListener('click', openSettings);
$('btnSetClose').addEventListener('click', () => { $('settings').hidden = true; });

newRun(); // show the world behind the title
resize();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); update(dt); tips.update(dt, game.screen === 'play');
  last = now;
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// --- library ---------------------------------------------------------------------
function card(isKnown, portrait, title, sub, text) {
  const c = document.createElement('div'); c.className = 'card' + (isKnown ? '' : ' locked');
  const cv = document.createElement('canvas'); cv.width = cv.height = 96;
  const x = cv.getContext('2d');
  if (isKnown) portrait(x); else { x.fillStyle = '#1f2937'; x.beginPath(); x.arc(48, 48, 32, 0, 7); x.fill(); x.fillStyle = '#6b7280'; x.font = '32px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 48, 50); }
  c.append(cv);
  const t = document.createElement('div');
  t.innerHTML = isKnown ? `<b>${title}</b><small>${sub}</small><p>${text}</p>` : '<b>???</b><small>Not seen yet</small>';
  c.append(t);
  return c;
}
const glyph = (ch, col = '#e6ecff') => x => { x.fillStyle = col + '22'; x.beginPath(); x.arc(48, 48, 36, 0, 7); x.fill(); x.font = '44px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = col; x.fillText(ch, 48, 52); };
function known(k) { return  enemyById[k] || k.startsWith('body:') || k.startsWith('boss:') || k.startsWith('mut:') || k.startsWith('perk:') && perkById[k.slice(5)]; }
const libPerks = perkRows.filter(p => p.offer !== false);
const libTotal = () => enemyRows.length + bossRows.length + bodyRows.length + mutRows.length + libPerks.length;
function openLibrary() {
  const list = $('libList'), head = t => { const h = document.createElement('h2'); h.textContent = t; return h; };
  const grid = (...items) => { const g = document.createElement('div'); g.className = 'cards'; g.append(...items); return g; };
  const R = [1, 0];
  list.replaceChildren(
    head('Enemies'),
    grid(...enemyRows.map(e => card(seen.has(e.id), x => { drawEnemy(x, e.id, 48, 50, 30, R, 1, e.color, {}); },
      e.name, `HP ${e.hp} · speed ${e.speed} · ${e.behaviour}`, `${e.desc} <i>Lives in: ${biomes.filter(b => b.enemies.includes(e.id)).map(b => b.name).join(', ')}</i>`))),
    head('Bosses'),
    grid(...bossRows.map(b => card(seen.has('boss:' + b.id), x => { drawEnemy(x, b.sprite, 48, 56, 32, R, 1, b.color, {}); drawCrown(x, 48, 26, 18); }, b.name, `HP ${b.hp} · heals you fully when beaten`, `${b.desc} <i>Guards the end of ${biomes.find(q => q.boss === b.id).name}</i>`))),
    head('Bodies'),
    grid(...bodyRows.map(b => card(seen.has('body:' + b.id), x => { drawEnemy(x, 'slime', 48, 50, 24, R, 1, '#4ade80', {}); drawBodyFx(x, b.id, 48, 50, 24, R, 1, { straight: 5 }); }, b.name, 'Ability on any enemy', b.desc))),
    head('Mutators'),
    grid(...mutRows.map(m => card(seen.has('mut:' + m.id), glyph(m.icon || '✦', '#c084fc'), m.name, 'Random biome change', m.text))),
    head('Perks'),
    grid(...libPerks.map(p => card(seen.has('perk:' + p.id), glyph(p.icon), p.name, p.requires ? 'Works with ' + namesOf(needs(p)) : p.slot[0].toUpperCase() + p.slot.slice(1) + (p.ranks ? ` · up to ${p.ranks} times` : ''), perkText(p)))));
  $('libCount').textContent = `${[...seen].filter(known).length}/${libTotal()}`;
  $('library').hidden = false;
}
$('btnLib').addEventListener('click', openLibrary);
$('btnLibClose').addEventListener('click', () => { $('library').hidden = true; });
addEventListener('keydown', e => { if (e.code === 'Escape') $('library').hidden = $('mutPanel').hidden = $('settings').hidden = true; });

// --- mutator options ---------------------------------------------------------------
function renderMutators() {
  const button = (cls, on, html, click) => {
    const b = document.createElement('button');
    b.className = cls; b.innerHTML = html; b.setAttribute('aria-pressed', on);
    b.addEventListener('click', () => { click(); saveMutPrefs(); renderMutators(); });
    return b;
  };
  $('mutRows').replaceChildren(...mutRows.map(m => {
    const row = document.createElement('div'), on = !mutPrefs.off.includes(m.id), picked = mutPrefs.pick === m.id;
    row.className = 'mutRow' + (on || picked ? '' : ' off') + (picked ? ' picked' : '');
    const text = document.createElement('div');
    text.innerHTML = `<b>${m.icon} ${m.name}</b><small>${m.text}</small>`;
    row.append(text,
      button('mini', on, on ? 'On' : 'Off', () => { mutPrefs.off = on ? [...mutPrefs.off, m.id] : mutPrefs.off.filter(id => id !== m.id); }),
      button('mini pick', picked, picked ? 'Picked' : 'Pick', () => { mutPrefs.pick = picked ? '' : m.id; }));
    return row;
  }));
  const n = mutRows.length - mutPrefs.off.length, pick = mutRows.find(m => m.id === mutPrefs.pick);
  $('btnMut').textContent = 'Mutators: ' + (pick ? pick.name : n === mutRows.length ? 'random' : n ? `${n} of ${mutRows.length}` : 'off');
  $('btnMutAll').textContent = n ? 'Switch all off' : 'Switch all on';
}
$('btnMutAll').addEventListener('click', () => { mutPrefs.off = mutPrefs.off.length < mutRows.length ? mutRows.map(m => m.id) : []; if (mutPrefs.off.length) mutPrefs.pick = ''; saveMutPrefs(); renderMutators(); });
$('btnMut').addEventListener('click', () => { renderMutators(); $('mutPanel').hidden = false; });
$('btnMutClose').addEventListener('click', () => { $('mutPanel').hidden = true; });
renderMutators();

// --- character picker -------------------------------------------------------------
function renderChars() {
  $('chars').replaceChildren(...charRows.map(c => {
    const b = document.createElement('button');
    const open = unlocked(c);
    b.className = 'char' + (c.id === character().id ? ' on' : ''); b.setAttribute('aria-pressed', c.id === character().id);
    b.disabled = !open;
    b.innerHTML = `<canvas width="88" height="88"></canvas><span><b>${open ? c.name : '???'}</b><small>${open ? c.text : goalOf(c).text}</small>${open ? '' : `<i class="goal"><i style="width:${goalOf(c).have / goalOf(c).need * 100}%"></i></i><small>${goalOf(c).have} / ${goalOf(c).need}</small>`}</span>`;
    { const g = b.firstChild.getContext('2d'); g.scale(2, 2); drawGoblin(g, 22, 22, 15, 'right', open ? c.color : '#374151', 0.35, 0, open ? c.look : { ears: 'long', eyes: 1 }); }
    b.addEventListener('click', () => { charId = c.id; localStorage.setItem('gobz:char', c.id); renderChars(); });
    return b;
  }));
}
checkUnlocks(); renderChars();

function renderMeta() {
  const lib = [...seen].filter(known).length, total = libTotal();
  const facts = [['Best depth', meta.bestDepth], ['Best score', game.best], ['Kills', meta.totalKills], ['Runs', meta.runs], ...(meta.wins ? [['Escapes', meta.wins]] : []), ['Library', `${Math.min(lib, total)}/${total}`]];
  $('metaLine').innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}
renderMeta();
const touch = matchMedia('(pointer: coarse)').matches, kbd = s => s.split(' ').map(k => `<kbd>${k}</kbd>`).join(' ');
$('keys').innerHTML = (touch
  ? [['Move', 'Pad, or swipe'], ['Use a weapon', 'Its round button'], ['Pause', '☰'], ['All perks', '🌳']]
  : [['Move', kbd('← ↑ ↓ →') + ' or ' + kbd('W A S D')], ['Shoot, Sword', kbd('Space') + ' or ' + kbd('J')], ['Dash', kbd('Shift') + ' or ' + kbd('K')], ['Blast, Barrier', kbd('E') + ' or ' + kbd('L')], ['Leap', kbd('Q') + ' or ' + kbd('U')], ['Pick a perk', kbd('1 2 3') + ', skip ' + kbd('0')], ['Pause, your build', kbd('Esc')], ['All perks', kbd('T')]]).map(([a, b]) => `<tr><th>${a}</th><td>${b}</td></tr>`).join('');

window.DDGDMenu?.setup({
  playing: () => !['title', 'tree', 'over'].includes(game.screen) && $('library').hidden, // Esc closes the tree itself
  onPause: () => showBuild(true), onResume: () => showBuild(false),
  settings: SETTINGS,
});
