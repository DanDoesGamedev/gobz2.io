// A bot that plays the real game headless. `skill` sets how human it is:
//   react  seconds late it notices threats   fear   how close an enemy must be before the bot steers round it (tiles)
//   ready  levels it wants per depth before it goes deeper (0 = always pushes on; bolder in Escape, where depth is the goal)
//   slip   chance a turn is random           push   how much it prefers pips that lead deeper
import { DIRS, OPPOSITE } from '../../js/maze.js';
import { seedRandom } from './headless.mjs';

export const SKILLS = {
  novice: { react: 0.45, fear: 2.5, slip: 0.06, push: 0.4 },
  steady: { react: 0.2, fear: 3.5, slip: 0.01, push: 0.5 },
  skilled: { react: 0.1, fear: 4, slip: 0, push: 0.5, ready: 1.3, picks: true },
};
const NAMES = Object.keys(DIRS);
const at = a => ({ x: a.x + (DIRS[a.dir]?.[0] || 0) * a.t, y: a.y + (DIRS[a.dir]?.[1] || 0) * a.t });

// Cheapest first step toward a pip (or the portal), paying extra for tiles near danger.
function look(game, fear) { // everything dangerous on screen right now, as [x, y, radius]
  const out = [], me = at(game.player);
  for (const e of game.enemies) {
    const q = at(e), [dx, dy] = DIRS[e.dir] || [0, 0];
    if (Math.hypot(q.x - me.x, q.y - me.y) > 9) continue;
    out.push([q.x, q.y, fear + (e.boss ? 1.5 : 0)], [q.x + dx, q.y + dy, fear * 0.7]);
    if (e.trail) for (const s of e.trail) out.push([s.x, s.y, 1.2]);
  }
  game.trail.forEach((q, i) => { if (i > 3) out.push([q.x, q.y, 0.9]); }); // your own Snake tail
  for (const h of game.hazards) out.push([h.x, h.y, h.r + 0.6]);
  for (const b of game.bolts) out.push([b.x + b.vx * 0.3, b.y + b.vy * 0.3, 1.4]);
  return out;
}
function plan(game, skill, threats) {
  const w = game.world, p = game.player, ahead = p.t > 0 && DIRS[p.dir] ? 1 : 0, sx = p.x + ahead * (DIRS[p.dir]?.[0] || 0), sy = p.y + ahead * (DIRS[p.dir]?.[1] || 0);
  const T = game.tunables, tail = game.stat('snakeOn') > 0;
  const price = (x, y) => {
    let c = 1;
    if (game.power <= 0) for (const [tx, ty, r] of threats) { const d = Math.hypot(tx - x, ty - y); if (d < r) c += 14 * (1 - d / r) + 3; }
    if (game.fires.some(f => f.x === x && f.y === y)) c += 40; // nobody walks back into their own fire on purpose
    const trap = w.trapAt(x, y); if (trap?.type === 'goo') c += 1;
    if (trap?.type === 'spikes') { const ph = (game.time + 0.15 * Math.hypot(x - sx, y - sy) + trap.phase) % T.spikeCycle; c += ph > T.spikeWarn - 0.2 ? 12 : 1; }
    return c;
  };
  const blocked = (x, y, nx, ny) => w.isWall(nx, ny);
  const best = new Map([[sx + ',' + sy, 0]]), open = [[0, sx, sy, null, 0]];
  const heart = game.hp < game.stat('maxHp') && game.pickups.filter(q => q.type === 'heart').sort((a, b) => Math.hypot(a.x - sx, a.y - sy) - Math.hypot(b.x - sx, b.y - sy))[0], aim = game.portal || heart; // follows the arrows on screen
  const push = skill.ready && game.level < game.depth * (game.mode === 'escape' ? 0.7 : skill.ready) ? -0.3 : skill.push;
  let goal = null, goalCost = Infinity;
  for (let n = 0; n < 260 && open.length; n++) {
    let k = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i;
    const [c, x, y, first, steps] = open.splice(k, 1)[0];
    if (c > goalCost + 8) break;
    if (first) {
      let v = Infinity;
      if (w.hasPip(x, y)) v = c - push * 7 * (w.ringAtTile(x, y) - w.ringAtTile(sx, sy));
      if (aim) v = c + 1.1 * Math.hypot(aim.x - x, aim.y - y) + (w.hasPip(x, y) ? -0.5 : 0);
      for (const q of game.pickups) if (q.x === x && q.y === y) v = c - 14;
      if (v < goalCost) { goalCost = v; goal = first; }
    }
    for (const d of NAMES) {
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1], key = nx + ',' + ny;
      if (blocked(x, y, nx, ny)) continue;
      const nc = c + price(nx, ny) + (!first && d === OPPOSITE[p.dir] ? (tail ? 25 : 7) : 0); // people do not dither back and forth, least of all with a tail
      if (nc < (best.get(key) ?? Infinity)) { best.set(key, nc); open.push([nc, nx, ny, first || d, steps + 1]); }
    }
  }
  if (goal) return goal;
  // nothing in reach: walk to the nearest pip further off (or towards the portal), whatever is in the way
  const from = new Map([[sx + ',' + sy, null]]), queue = [[sx, sy, null]]; let near = null, nearest = Infinity;
  for (let i = 0; i < queue.length && i < 4000; i++) {
    const [x, y, first] = queue[i];
    if (game.portal) { const d = Math.hypot(game.portal.x - x, game.portal.y - y); if (first && d < nearest) { nearest = d; near = first; } } else if (first && w.hasPip(x, y)) return first;
    for (const d of NAMES) { const nx = x + DIRS[d][0], ny = y + DIRS[d][1], key = nx + ',' + ny; if (from.has(key) || blocked(x, y, nx, ny)) continue; from.set(key, 1); queue.push([nx, ny, first || d]); }
  }
  return near || NAMES.find(d => !blocked(sx, sy, sx + DIRS[d][0], sy + DIRS[d][1]));
}

function useWeapons(game) {
  const p = at(game.player), [fx, fy] = DIRS[game.player.dir] || [0, 0];
  let ahead = Infinity, near = Infinity;
  for (const e of game.enemies) {
    const q = at(e), dx = q.x - p.x, dy = q.y - p.y, along = dx * fx + dy * fy, side = Math.abs(dx * fy - dy * fx);
    near = Math.min(near, Math.hypot(dx, dy)); if (along > 0 && side < 0.7) ahead = Math.min(ahead, along);
  }
  const reach = game.stat('swordOn') > 0 ? 2.2 : 7;
  game.fireHeld = ahead < reach; game.dashHeld = ahead < 2.6; game.blastHeld = near < 2.3; game.leapHeld = near < 1.5;
}

function choosePerk(game, picks) { // fills its slots first and avoids throwing away what it has; `picks` players also favour upgrades that fit, others take anything
  const root = slot => game.perks.filter(p => p.slot === slot && !p.requires).length, full = p => !p.requires && (p.slot === 'weapon' && root('weapon') >= game.tunables.weaponSlots || p.slot === 'body' && root('body') >= 1);
  const score = p => (full(p) ? -6 : 0) + (p.slot === 'weapon' && !p.requires ? (root('weapon') ? 2 : 6) : 0) + (picks ? (p.id === 'hide' ? 1 : 0) + (p.id === 'glass' ? -3 : 0) + (p.fuse ? 3 : 0) + (p.requires ? 1 : 0) + (p.stat ? 1 : 0) : 0) + Math.random() * 2;
  game.pickPerk([...game.offer].sort((a, b) => score(b) - score(a))[0]);
}

// Plays one run and reports how it went.
export function playRun(game, { character = 'sammy', skill = 'steady', seed = 1, cap = 420, mode = 'endless', dt = 1 / 30 }) {
  const s = SKILLS[skill];
  globalThis.location.search = '?seed=' + seed; seedRandom(seed * 7919);
  game.setMode(mode); game.setCharacter(character); game.play();
  const bosses0 = game.meta.bosses, depthAt = {}, hurtAt = {}, by = {}, who = {};
  let t = 0, hp = game.hp, hits = 0, tile = ''; const memory = [];
  while (game.screen !== 'over' && t < cap) {
    if (game.screen === 'perk') { choosePerk(game, s.picks); hp = game.hp; continue; }
    memory.push(look(game, s.fear)); if (memory.length > s.react / dt) memory.shift();
    const now = `${game.player.x},${game.player.y},${Math.floor(t * 5)}`; // think on every new tile, and five times a second when stuck
    if (now !== tile) {
      tile = now;
      const d = Math.random() < s.slip ? NAMES[Math.floor(Math.random() * 4)] : plan(game, s, memory[0]);
      if (d) game.steer(d);
      useWeapons(game);
    }
    game.update(dt); t += dt;
    if (game.hp < hp) { hits++; by[game.lastHit] = (by[game.lastHit] || 0) + 1; const b = Math.floor(game.depth / game.tunables.biomeSpan); (who[b] ||= {})[game.lastHit] = (who[b][game.lastHit] || 0) + 1; hurtAt[b] = (hurtAt[b] || 0) + 1; }
    hp = game.hp; const b = Math.floor(game.depth / game.tunables.biomeSpan); depthAt[b] = (depthAt[b] || 0) + dt;
  }
  Object.assign(game, { fireHeld: false, dashHeld: false, blastHeld: false, leapHeld: false });
  return { character, skill, seed, time: t, died: game.screen === 'over' && !game.won, won: !!game.won, depth: game.depth, level: game.level, kills: game.kills, hits, bosses: game.meta.bosses - bosses0, depthAt, hurtAt, by, who };
}
