// Every weapon in one place. Weapons never read their own upgrade stats: they all scale with the same shared ones, so any
// stat perk helps any build. Each weapon decides what a stat means for it (see specs/design.md, "Shared stats").
//   power  damage      haste  cooldowns and swing speed      area  size, radius, arc      range  length, distance      count  one more
import { actorPos, advance, reverse } from './actors.js';
import { DIRS, OPPOSITE, canGo, cardinal, faceVec, sees } from './maze.js';
import { drawGoblin } from './sprites.js';

const TAU = Math.PI * 2;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const turn = a => Math.atan2(Math.sin(a), Math.cos(a)); // angle folded into -PI..PI

// `api` is what the game lends: { game, stat, tunables, damageEnemy, ring, burst, sfx, takePip, addHazard, toast }
export function createWeapons({ game, stat, tunables: T, damageEnemy, ring, burst, sfx, takePip, addHazard, toast }) {
  const has = id => stat(id) > 0;
  // Stats that change from moment to moment sit on top of the perk stats.
  const speedShare = () => (game.curSpeed || 0) / T.playerSpeed, last = () => has('lastStand') && game.hp === 1;
  const crowd = () => { const p = actorPos(game.player); return game.enemies.filter(e => dist(actorPos(e), p) < T.brawlRange).length; };
  const mood = () => (has('lastStand') ? (last() ? 2 : 0.75) : 1) * (has('tilt') ? 0.25 + 1.1 * speedShare() : 1) * (game.payT > 0 ? 2 : 1) * (has('brawler') ? (n => (n < 2 ? 0.5 : Math.min(2.5, 1 + 0.25 * n)))(crowd()) : 1);
  const now = { power: () => stat('power') * mood(), haste: () => stat('haste') * (last() ? 2 : 1) * (1 + stat('frenzy') * game.frenzy), area: () => stat('area'), range: () => stat('range'), count: () => stat('count') + (has('snowball') ? game.snow : 0), crit: () => stat('crit') };
  // How fast weapon timers run: some perks trade time for kills, pips or standing still.
  const rate = () => stat('tick') * (has('planted') ? (game.stillFor > T.plantedAfter ? T.plantedRate : T.movingRate) : 1);
  const cd = base => base / now.haste(), size = base => base * stat('area'), reach = base => base * stat('range');
  const extra = () => Math.round(now.count());
  const girth = e => (e.boss ? 0.5 : 0); // bosses are easier to hit
  const facing = () => { const [x, y] = faceVec(game.player.dir); return Math.atan2(y, x); };
  const wallBetween = (a, b) => !sees(game.world, a, b);
  const shake = v => { game.shake = Math.max(game.shake, v); };

  // Every weapon hit goes through here. `quiet` hits (bursts) set nothing else off, so perks cannot feed themselves forever.
  // `touch` hits are your own body or shield, so Long Arm does not stop them.
  const tooClose = at => has('blind') && dist(at, actorPos(game.player)) < stat('blind');
  function angleMul(e, at) { // where you stand and how you face, for perks that care
    let k = 1; const p = actorPos(game.player);
    if (has('backstab')) { const [fx, fy] = faceVec(e.dir), n = dist(at, p) || 1, f = (fx * (p.x - at.x) + fy * (p.y - at.y)) / n; k *= f < -0.3 ? 3 : f > 0.5 ? 0.75 : 1; if (f < -0.3) e.slowT = Math.max(e.slowT || 0, 1.5); }
    if (has('sniper') && dist(at, p) >= stat('sniper')) k *= 2;
    if (has('bishop')) k *= DIRS[game.player.dir] ? 0.5 : 2;
    return k;
  }
  function hit(e, base, quiet, touch) {
    const at = actorPos(e); if (!touch && tooClose(at)) return false;
    const crit = Math.random() < now.crit(), me = actorPos(game.player); let k = angleMul(e, at);
    if (!quiet) { // the branches of the boosts
      if (has('beat') && ++game.beat >= stat('beat')) { game.beat = 0; k *= T.beatMul; }
      if (has('gang')) { e.gang = e.gangT > game.time ? Math.min(T.gangMax, e.gang + stat('gang')) : 0; e.gangT = game.time + 2; k *= 1 + e.gang; }
      if (has('frenzy')) { game.frenzy = Math.min(T.frenzyMax, game.frenzy + 1); game.frenzyT = T.frenzyTime; }
      if (has('pin') && dist(at, me) >= T.pinFrom) { if (e.boss) e.slowT = 1; else e.pinT = stat('pin'); }
      if (crit && has('critHeal') && ++game.critHeal >= stat('critHeal')) { game.critHeal = 0; if (game.hp < stat('maxHp')) { game.hp++; sfx('pickup'); burst(me.x, me.y, '#4ade80', 20); } }
      if (crit && has('ricochet')) { const next = game.enemies.filter(q => q !== e && dist(actorPos(q), at) < stat('ricochet')).sort((a, b) => dist(actorPos(a), at) - dist(actorPos(b), at))[0]; if (next) later(0.08, () => { if (!game.enemies.includes(next)) return; const q = actorPos(next); for (let i = 1; i < 6; i++) burst(at.x + (q.x - at.x) * i / 6, at.y + (q.y - at.y) * i / 6, '#fde047', 2); hit(next, base * T.critMul, true, true); }); }
    }
    if (crit || k > 1) { ring(at.x, at.y, 0.7); burst(at.x, at.y, '#fde047', 8); }
    if (has('slowHit')) e.slowT = stat('slowHit');
    game.camoT = T.camoBreak;
    e.full = Math.max(e.full || 0, e.hp);
    damageEnemy(e, base * k * now.power() * (crit ? T.critMul : 1));
    if (has('execute') && !e.boss && e.hp > 0 && e.hp <= e.full * stat('execute')) { ring(at.x, at.y, 0.6); slay(e); }
    if (has('knock') && !quiet && e.hp > 0 && !e.push) shove(e, me, stat('knock'));
    if (!quiet && has('hitShock') && Math.random() < T.hitShockChance) later(0.05, () => blastAt(at, size(T.hitShockRadius), T.hitShockDamage, true));
    return e.hp <= 0;
  }
  const slay = e => { if (e.hp > 0) damageEnemy(e, 1e6); };
  // Throw an enemy `tiles` away from a point. Running into a wall hurts it. Bosses are too heavy.
  function shove(e, from, tiles) {
    if (e.boss) return;
    const q = actorPos(e), dx = q.x - from.x, dy = q.y - from.y;
    e.push = { n: Math.max(1, Math.round(reach(tiles))), dir: Math.hypot(dx, dy) < 0.25 ? cardinal(game.player.dir) : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up') };
  }
  function movePushed(e, dt) { // the game calls this in place of the enemy's own move
    const p = e.push;
    if (!p.on) { p.on = true; if (e.t > 0) { if (e.dir === OPPOSITE[p.dir]) reverse(e); else if (e.dir !== p.dir) { if (e.t >= 0.5) { e.x += DIRS[e.dir][0]; e.y += DIRS[e.dir][1]; } e.t = 0; } } }
    advance(e, T.shoveSpeed * dt, a => { if (p.n <= 0) return null; if (!canGo(game.world, a.x, a.y, p.dir)) { p.wall = true; return null; } p.n--; return p.dir; });
    if (e.moving) return;
    e.push = null; if (p.wall && !p.soft) { const q = actorPos(e); burst(q.x, q.y, '#e2e8f0', 10); sfx('clang'); shake(0.08); hit(e, T.slamDamage, true, true); }
  }
  // Extra charges for things you set off yourself (Dash, Barrier): returns the wait before the next one.
  function spend(kind, wait) {
    const c = (game.charges[kind] ||= { used: 0, t: 0 }); c.t = T.chargeReset;
    if (++c.used > extra()) { c.used = 0; return wait; }
    return T.chargeGap;
  }
  function blastAt(p, r, base, quiet) { ring(p.x, p.y, r); for (const e of [...game.enemies]) if (dist(actorPos(e), p) <= r + girth(e)) hit(e, base, quiet); }
  // Perks that answer a kill, a lost heart or a level-up
  function onKill(at) {
    if (has('snowball')) { game.snow = Math.min(stat('snowball'), game.snow + 1); game.snowT = T.snowTime; }
    if (has('killSpeed')) game.rushT = T.rushTime;
    for (let i = 0, n = stat('shrapnel'); i < n; i++) fireShot(at.x, at.y, Math.PI / 4 + i * TAU / n, { life: reach(0.25), pierce: 0, dmg: T.shardDamage });
    refund(stat('killRefund'));
    if (has('killBoom')) addHazard(at.x, at.y, size(T.killBoomRadius), T.killBoomFuse, '#f97316', 'your own Chain Reaction');
    if (has('dashReset') && game.dashing) game.dashCd = 0;
    game.hungerT = T.hungerTime;
    if (has('lifeKills') && ++game.lifeKills >= stat('lifeKills')) { game.lifeKills = 0; if (game.hp < stat('maxHp')) { game.hp++; sfx('pickup'); burst(at.x, at.y, '#f43f5e', 20); } }
  }
  function pulse() { if (has('blastOn') && has('blastPulse')) blastAt(actorPos(game.player), size(T.shockRadius), stat('blastDamage') * stat('blastPulse')); }
  function onHurt() { game.skinT = T.skinTime;
    if (has('juggernaut')) { const p = actorPos(game.player), e = game.enemies.filter(q => !q.boss && dist(actorPos(q), p) < 1.3).sort((a, b) => dist(actorPos(a), p) - dist(actorPos(b), p))[0]; if (e) later(0.01, () => slay(e)); }
    pulse(); if (has('revenge')) { game.payT = T.paybackTime; sfx('boom'); blastAt(actorPos(game.player), size(T.shockRadius), stat('revenge')); } }
  const retaliate = e => { if (has('retaliate') && !(e.backCd > 0)) { e.backCd = T.hitCooldown; hit(e, stat('retaliate'), false, true); } };
  // Send an enemy shot back where it came from
  function deflect(b) { if (!has('deflect')) return false; const a = Math.atan2(-b.vy, -b.vx); game.shots.push({ x: b.x, y: b.y, vx: Math.cos(a) * T.shotSpeed, vy: Math.sin(a) * T.shotSpeed, life: 1, pierce: 0, hit: new Set(), dmg: 2 }); b.life = 0; sfx('hit'); return true; }
  function refund(s) {
    if (!s) return;
    for (const k of ['dashCd', 'hopCd', 'leapCd', 'jumpCd', 'shootCd', 'swordCd', 'blastCd', 'mineT', 'lanceCd', 'domeCd', 'guardCd', 'grappleT']) game[k] -= s;
    if (!has('spikePips')) game.spikeCd = Math.max(0.01, game.spikeCd - s) * (game.spikeCd > 0);
    for (const m of game.minions) m.cd -= s;
    game.ballRush = Math.min(3, game.ballRush + s * 0.6); // the ball has no cooldown, so it spins up instead
  }
  const later = (t, run) => game.queue.push({ t, run });

  // --- Shoot
  function fireShot(x, y, ang, more) { game.shots.push({ x, y, vx: Math.cos(ang) * T.shotSpeed, vy: Math.sin(ang) * T.shotSpeed, life: reach(stat('shotLife')), pierce: Math.round(stat('pierce')), hit: new Set(), ...more }); }
  function nearest(from, range) { let best = null, bd = range; for (const e of game.enemies) { const q = actorPos(e), d = dist(q, from); if (d < bd && !wallBetween(from, q)) { bd = d; best = e; } } return best; }
  function shoot(pp, ang) {
    const boom = stat('shotBoom');
    fireShot(pp.x, pp.y, ang, { boom });
    for (let i = 1, n = Math.round(stat('splitShots')) + extra(); i <= n; i++) fireShot(pp.x, pp.y, ang + (i % 2 ? 1 : -1) * 0.3 * Math.ceil(i / 2), { boom });
    if (has('squad')) for (const m of game.minions) { const e = nearest(m, reach(6)), q = e && actorPos(e); fireShot(m.x, m.y, q ? Math.atan2(q.y - m.y, q.x - m.x) : ang, { boom, dmg: stat('shootDamage') * 1.5 }); } // each aims for itself
    game.shootCd = cd(stat('shootCd')); game.shootFlash = 0.15; sfx('pick');
  }
  function updateShots(dt) {
    for (const s of game.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      if (game.world.isWall(Math.round(s.x), Math.round(s.y))) s.life = 0;
      if (s.life > 0) for (const e of [...game.enemies]) {
        const at = actorPos(e); if (s.hit.has(e) || dist(at, s) >= size(0.45) + 0.1 + girth(e) || tooClose(at)) continue;
        s.hit.add(e); if (s.boom) { s.life = 0; break; } // Boom Shot: the explosion below does the hurting
        hit(e, s.dmg || stat('shootDamage'));
        if (s.pierce-- <= 0) { s.life = 0; break; }
      }
      if (s.boom && s.life <= 0) { blastAt(s, size(s.boom), stat('shootDamage')); burst(s.x, s.y, '#fb923c', 10); sfx('boom'); }
    }
    game.shots = game.shots.filter(s => s.life > 0);
  }

  // --- Sword: a swipe. The blade sweeps an arc in front of you and cuts whatever it passes; walls stop it.
  function swing(pp) {
    game.swingDir = -(game.swingDir || 1); // left to right, then right to left
    const half = Math.min(Math.PI, size(stat('swordArc') / 2 * Math.PI / 180));
    for (let i = 0; i <= extra(); i++) game.swings.push({ from: -half * game.swingDir, to: half * game.swingDir, at: -half * game.swingDir, turn: i * TAU / (extra() + 1), face: facing(), t: 0, len: reach(stat('swordLen')), hit: new Set() }); // extra blades spread evenly round you
    if (has('beam')) for (const a of [-0.3, 0, 0.3]) fireShot(pp.x, pp.y, facing() + a, { pierce: 99, dmg: stat('shootDamage') * 1.5 }); // Moonblade
    game.flailT = 0.8; // Flail: the ball flies out with the swing
    game.swordCd = cd(stat('swordCd')); sfx('swipe'); shake(0.05);
  }
  function updateSwings(dt, pp) {
    for (const w of game.swings) {
      const before = w.at; w.t += dt / T.swingTime;
      w.at = w.from + (w.to - w.from) * Math.min(1, 1 - (1 - w.t) ** 2); // fast start, soft end
      const lo = Math.min(before, w.at) - 0.15, hi = Math.max(before, w.at) + 0.15;
      for (const e of [...game.enemies]) {
        if (w.hit.has(e)) continue;
        const ep = actorPos(e), d = dist(ep, pp), a = turn(Math.atan2(ep.y - pp.y, ep.x - pp.x) - w.face - w.turn), slack = Math.asin(Math.min(1, (0.4 + girth(e)) / Math.max(0.4, d)));
        if (d > w.len + 0.35 + girth(e) || (d > 0.5 && (a < lo - slack || a > hi + slack)) || wallBetween(pp, ep)) continue;
        w.hit.add(e); hit(e, stat('swordDamage')); shake(0.08);
      }
      for (const b of game.bolts) { const d = dist(b, pp), a = turn(Math.atan2(b.y - pp.y, b.x - pp.x) - w.face - w.turn); if (b.life > 0 && w.t < 1 && d < w.len + 0.3 && a > lo - 0.3 && a < hi + 0.3) deflect(b); }
    }
    game.swings = game.swings.filter(w => w.t < 1.35); // a moment after the swing for the trail to fade
  }

  // --- Lance: a spear ahead of you; hits scale with how fast you are going. A kill pulls it back in until it is ready again.
  const spears = () => Array.from({ length: 1 + extra() }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.6); // angles, straight ahead first
  function updateLance(dt, pp) {
    game.lanceOut = Math.max(0, Math.min(1, (game.lanceOut ?? 1) + (game.lanceCd > 0 || has('joust') && !game.dashing ? -dt * 10 : dt * 6))); // snaps back, slides out
    for (const e of game.enemies) e.lanceCd = Math.max(0, (e.lanceCd || 0) - dt);
    const joust = has('joust'); if (!has('lanceOn') || (joust ? !game.dashing : game.lanceCd > 0)) return;
    const len = reach(stat('lanceLen'));
    for (const a of spears()) {
      const fx = Math.cos(facing() + a), fy = Math.sin(facing() + a);
      for (const e of [...game.enemies]) {
        if (e.lanceCd > 0) continue;
        const ep = actorPos(e), dx = ep.x - pp.x, dy = ep.y - pp.y, along = dx * fx + dy * fy, side = Math.abs(dx * fy - dy * fx);
        if (along < 0 || along > len + 0.3 + girth(e) || side > size(0.5) + girth(e)) continue;
        e.lanceCd = T.hitCooldown; hit(e, stat('lanceDamage') * Math.max(0.5, speedShare()) * (joust ? 3 : 1)); shake(0.05);
        if (e.hp <= 0 && !joust && ++game.lanceKills > stat('pierce') + extra()) { game.lanceKills = 0; game.lanceCd = cd(stat('lanceCd')); sfx('retract'); return; }
      }
    }
  }

  // --- Blast: a ring around you. Range and size widen it; count repeats it.
  function blast(from) {
    game.blastCd = cd(stat('blastCd'));
    const go = k => { const p = from || actorPos(game.player); blastAt(p, reach(size(T.shockRadius)), stat('blastDamage') * k); sfx('boom'); shake(0.15); };
    go(1); for (let i = 1; i <= extra(); i++) later(0.25 * i, () => go(0.6));
    if (has('fireworks')) [...game.mines].forEach((m, i) => later(0.06 * i, () => blowMine(m, 2)));
  }
  const landed = q => { if (has('meteor')) blast(q); }; // Meteor: called when a movement ability ends

  // --- Mines: one drops every few seconds, twice as fast while you move
  function dropMine(p) { game.mines.push({ x: p.x, y: p.y, age: 0 }); if (game.mines.length > T.mineMax) game.mines.shift(); }
  function layMines(dt, pp) {
    if (!has('mineOn') || has('keg') || (game.mineT -= dt * rate() * (game.curSpeed > 0 ? T.mineMoveMul : 1)) > 0) return;
    game.mineT = cd(stat('mineCd')); sfx('drop'); dropMine(pp);
    const [fx, fy] = faceVec(game.player.dir); // extra mines land behind you
    for (let i = 1; i <= extra(); i++) { const x = pp.x - fx * i, y = pp.y - fy * i; if (!game.world.isWall(Math.round(x), Math.round(y))) dropMine({ x, y }); }
  }
  function blowMine(m, k = 1) {
    const i = game.mines.indexOf(m); if (i < 0) return;
    game.mines.splice(i, 1); sfx('boom'); burst(m.x, m.y, '#ef4444', 14); blastAt(m, size(stat('mineRadius')) * k, stat('mineDamage') * k);
    for (let j = 0; j < stat('mineShots'); j++) fireShot(m.x, m.y, Math.PI / 4 + j * TAU / stat('mineShots'));
  }
  function updateMines(dt) {
    for (const m of [...game.mines]) { m.age += dt; if (!has('fireworks') && game.enemies.some(e => dist(actorPos(e), m) < reach(0.8) + girth(e))) blowMine(m); }
  }

  // --- Barrier: a dome you raise where you stand. Inside it nothing hurts you; it burns and throws out whatever touches it.
  const inDome = pp => game.domes.some(d => dist(d, pp) < d.r);
  function raiseDome(pp) {
    const a = facing(), d = Math.max(0, stat('range') - 1) * T.projectTiles;
    game.domes.push({ x: pp.x + Math.cos(a) * d, y: pp.y + Math.sin(a) * d, r: size(T.barrierRadius), t: T.domeTime });
    game.domeCd = spend('dome', cd(stat('shieldCd'))); sfx('phase'); if (has('keg')) ringOfMines(game.domes.at(-1)); ring(pp.x, pp.y, size(T.barrierRadius));
  }
  function ringOfMines(d) { for (let i = 0; i < 8; i++) { const x = d.x + Math.cos(i * TAU / 8) * (d.r + 0.6), y = d.y + Math.sin(i * TAU / 8) * (d.r + 0.6); if (!game.world.isWall(Math.round(x), Math.round(y))) dropMine({ x, y }); } }
  function updateDomes(dt) {
    for (const d of game.domes) {
      d.t -= dt;
      for (const e of [...game.enemies]) {
        if (e.domeCd > 0 || dist(actorPos(e), d) > d.r + 0.3 + girth(e)) continue;
        e.domeCd = T.domeHit; if (hit(e, stat('barrierDamage'), false, true)) d.t += stat('domeFeed'); else shove(e, d, 1);
      }
      for (const b of game.bolts) if (b.life > 0 && dist(b, d) < d.r) { deflect(b); b.life = 0; }
      if (d.t <= 0 && has('keg')) ringOfMines(d);
    }
    game.domes = game.domes.filter(d => d.t > 0);
  }

  // --- Shield: blocks and shoves, then drops for a moment. Extra shields spread evenly round you.
  const guardArc = () => Math.min(180, size(stat('guardArc')));
  const guardUp = () => has('guardOn') && game.guardCd <= 0 && !(has('bulldoze') && game.dashCd > 0 && !game.dashing);
  function guards(q) { // is this point behind a raised shield?
    if (!guardUp()) return false;
    const p = actorPos(game.player); if (dist(p, q) < 0.25) return true; // it is right on top of you: it came past the shield
    const a = Math.atan2(q.y - p.y, q.x - p.x) - facing(), n = extra() + 1;
    for (let i = 0; i < n; i++) if (Math.abs(turn(a - i * TAU / n)) <= guardArc() * Math.PI / 180) return true;
    return false;
  }
  function guardBlock(e) {
    if (!guards(actorPos(e))) return false;
    retaliate(e); shove(e, actorPos(game.player), T.shoveTiles); game.guardCd = cd(T.guardDown); game.invuln = Math.max(game.invuln, e.boss ? T.guardDown : 0.15); sfx('clang'); shake(0.06); return true;
  }

  // Steamroller: flattens the enemy that would have hurt you
  function steamroll(e) {
    if (!has('steamroll') || game.rollCd > 0) return false;
    const q = actorPos(e); game.rollCd = stat('steamroll'); game.invuln = Math.max(game.invuln, e.boss ? 0.7 : 0.2); shake(0.15); sfx('boom'); ring(q.x, q.y, 1); if (!e.boss) slay(e); return true;
  }

  // Called when something would cost a heart. Returns true if a dome, your shell or your second skin took it.
  function absorb() {
    if (game.tucked || inDome(actorPos(game.player))) return true;
    if (!has('skin') || !game.skinUp) return false;
    const p = actorPos(game.player); game.skinUp = false; game.skinT = T.skinTime; game.invuln = stat('invuln'); sfx('snap'); ring(p.x, p.y, 1); burst(p.x, p.y, '#a5f3fc', 24); return true;
  }

  // --- Fire left behind by movement abilities (Afterburner)
  function updateFires(dt) {
    for (const f of game.fires) {
      f.age += dt; f.left ||= dist(f, actorPos(game.player)) > 0.9;
      for (const e of [...game.enemies]) if (!(e.fireCd > 0) && dist(actorPos(e), f) < 0.6 + girth(e)) { e.fireCd = T.hitCooldown; hit(e, T.fireDamage, true, true); }
    }
    game.fires = game.fires.filter(f => f.age < T.fireTime);
  }
  // It only burns you once you have left it and come back: you can never be caught by the tile you stand on.
  const burning = pp => !game.dashing && game.jumpT <= 0 && game.fires.some(f => f.left && dist(f, pp) < 0.45);

  // --- Octopus' Grapple: drags in the nearest enemy you can see
  function updateGrapple(dt, pp) {
    game.grab = game.grab && (game.grab.t -= dt) > 0 && game.enemies.includes(game.grab.e) ? game.grab : null;
    if (!has('grapple') || (game.grappleT -= dt) > 0) return;
    let best = null, bd = T.grappleRange;
    for (const e of game.enemies) { const q = actorPos(e), d = dist(q, pp); if (!e.boss && d > 1.4 && d < bd && !wallBetween(pp, q)) { bd = d; best = e; } }
    if (!best) return;
    const q = actorPos(best), dx = pp.x - q.x, dy = pp.y - q.y;
    best.push = { n: Math.max(1, Math.round(Math.max(Math.abs(dx), Math.abs(dy))) - (Math.min(Math.abs(dx), Math.abs(dy)) < 0.6 ? 1 : 0)), soft: true, dir: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up') };
    best.slowT = Math.max(best.slowT || 0, 1.5); game.grab = { e: best, t: 0.4 }; game.grappleT = cd(T.grappleCd); sfx('retract');
  }

  // --- Minions: follow and bite
  function updateMinions(dt, pp) {
    const cool = dt * rate();
    const want = has('minionCount') ? Math.round(stat('minionCount')) + extra() : 0, pack = game.minions;
    while (pack.length < want) pack.push({ x: pp.x, y: pp.y, cd: 0, dir: 'right' });
    pack.length = want;
    pack.forEach((m, i) => {
      m.cd = Math.max(0, m.cd - cool);
      // bite the nearest enemy you can see from the player, otherwise fall in behind them
      let goal = null, best = reach(T.minionSight);
      if (m.cd <= 0 && !has('squad')) for (const e of game.enemies) { const ep = actorPos(e), d = dist(ep, pp); if (d < best) { best = d; goal = { ...ep, e }; } }
      const a = game.time * 1.5 + i * TAU / want, away = has('minionFetch') ? 2.2 : 0.95;
      goal ||= { x: pp.x + Math.cos(a) * away, y: pp.y + Math.sin(a) * away };
      const d = dist(goal, m), step = Math.min(d, T.minionSpeed * dt * Math.max(1, d / 3));
      if (d > 1e-3) {
        const dx = goal.x - m.x, dy = goal.y - m.y;
        m.x += dx / d * step; m.y += dy / d * step;
        if (d > 0.2) m.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      }
      if (goal.e && dist(goal, m) < 0.45 + girth(goal.e)) { m.cd = cd(T.minionCd); hit(goal.e, stat('minionDamage')); }
      if (has('minionFetch')) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) takePip(Math.round(m.x) + x, Math.round(m.y) + y);
    });
  }

  // --- Chain Ball: orbits, faster while you move
  function updateChain(dt, pp) {
    const flail = has('flail'), out = flail && game.flailT > 0; game.flailT -= dt;
    game.ballOut += ((out ? 2 : 1) - game.ballOut) * Math.min(1, dt * 18); game.ballRush = Math.max(0, game.ballRush - dt);
    const n = has('chainOn') ? 1 + extra() : 0, len = reach(stat('chainLen')) * game.ballOut;
    game.ballAng = (game.ballAng || 0) + now.haste() * dt * rate() * (out || game.ballRush > 0 ? 3 : 1) * (T.chainSpin + (game.curSpeed > 0 ? T.chainSpinMove * game.curSpeed / T.playerSpeed : 0));
    game.balls = Array.from({ length: n }, (_, i) => { const a = game.ballAng + i * TAU / n; return { x: pp.x + Math.cos(a) * len, y: pp.y + Math.sin(a) * len }; });
    if (n) for (const e of [...game.enemies]) {
      if (flail && !out) break;
      e.ballCd = Math.max(0, (e.ballCd || 0) - dt);
      const ep = actorPos(e);
      if (e.ballCd > 0 || !game.balls.some(b => dist(ep, b) < size(0.4) + 0.35 + girth(e))) continue;
      e.ballCd = T.hitCooldown; hit(e, stat('chainDamage') * (flail ? 4 : 1)); shake(0.05);
    }
  }

  function blade(ctx, cell, len) { // the sword itself, pointing along +x from the hand
    ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(cell * 0.38, -cell * 0.08); ctx.lineTo(cell * (len - 0.15), -cell * 0.06); ctx.lineTo(cell * len, 0); ctx.lineTo(cell * (len - 0.15), cell * 0.06); ctx.lineTo(cell * 0.38, cell * 0.08); ctx.fill();
    ctx.fillStyle = '#facc15'; ctx.fillRect(cell * 0.32, -cell * 0.17, cell * 0.08, cell * 0.34);
  }

  return {
    now, hit, blastAt, absorb, refund, onKill, onHurt, pulse, retaliate, deflect, later, fireShot, girth, cd, size, reach, extra, dropMine, shove, movePushed, spend, guards, guardUp, guardArc, guardBlock, steamroll, landed, burning,
    dropFire(x, y) { game.fires.push({ x, y, age: 0 }); },
    reset() { Object.assign(game, { shootCd: 0, swordCd: 0, dashCd: 0, blastCd: 0, lanceCd: 0, lanceOut: 1, lanceKills: 0, lifeKills: 0, mineT: 1, domeCd: 0, guardCd: 0, grappleT: 1, skinT: 0, skinUp: true, payT: 0, hungerT: T.hungerTime, camoT: 0, stillFor: 0, tucked: false, ballRush: 0, ballOut: 1, flailT: 0, frenzy: 0, frenzyT: 0, snow: 0, snowT: 0, beat: 0, critHeal: 0, rollCd: 0, rushT: 0, windUp: true, charges: {}, domes: [], fires: [], grab: null, shots: [], mines: [], swings: [], minions: [], balls: [], queue: [] }); },
    update(dt, pp) {
      const tick = dt * rate();
      for (const k of ['shootCd', 'swordCd', 'dashCd', 'blastCd', 'lanceCd', 'domeCd', 'guardCd']) game[k] = Math.max(0, game[k] - tick);
      for (const c of Object.values(game.charges)) if (c.used && (c.t -= dt) <= 0) c.used = 0;
      for (const q of game.queue) if ((q.t -= dt) <= 0) q.run();
      game.queue = game.queue.filter(q => q.t > 0);
      for (const e of game.enemies) for (const k of ['backCd', 'domeCd', 'fireCd', 'tailCd', 'pinT']) if (e[k] > 0) e[k] -= dt;
      for (const k of ['rollCd', 'rushT', 'frenzyT', 'snowT']) game[k] = Math.max(0, game[k] - dt);
      if (!game.frenzyT) game.frenzy = 0; if (!game.snowT) game.snow = 0;
      game.stillFor = game.curSpeed > 0 ? 0 : game.stillFor + dt; game.camoT -= dt; game.payT = Math.max(0, game.payT - dt);
      if (has('skin') && !game.skinUp && (game.skinT -= dt) <= 0) { game.skinUp = true; sfx('regrow'); }
      if (has('lifeKills')) { // Bloodthirst: go hungry and it costs you
        const before = game.hungerT; game.hungerT -= dt;
        if (before > 6 && game.hungerT <= 6 && game.hp > 1) toast('Hungry! Kill something soon.');
        if (game.hungerT <= 0) { game.hungerT = T.hungerTime; if (game.hp > 1) { game.hp--; game.lastHit = 'hunger'; sfx('hit'); burst(pp.x, pp.y, '#f43f5e', 14); } }
      }
      const tucked = has('hermit') && game.stillFor > 0.35; if (tucked !== game.tucked) { game.tucked = tucked; sfx(tucked ? 'snap' : 'regrow'); }
      updateGrapple(tucked ? 0 : dt, pp); updateDomes(dt); updateFires(dt);
      if (tucked) { game.fireTap = game.blastTap = false; updateShots(dt); return; } // in the shell: safe, and silent
      const auto = has('autofire'), close = r => auto && game.enemies.some(e => dist(actorPos(e), pp) < r + girth(e));
      if (has('blastOn') && !has('meteor') && game.blastCd <= 0 && (game.blastHeld || game.blastTap || close(reach(size(T.shockRadius)) * 0.8))) blast();
      if (has('shieldOn') && game.domeCd <= 0 && (game.blastHeld || game.blastTap) && !inDome(pp)) raiseDome(pp);
      updateLance(dt, pp); updateMinions(dt, pp); updateChain(dt, pp);
      const fire = game.fireHeld || game.fireTap;
      if (has('swordOn') && game.swordCd <= 0 && (fire || close(reach(stat('swordLen'))))) swing(pp);
      if (has('shootOn') && !has('beam') && game.shootCd <= 0) {
        let best = null, bd = reach(T.autoRange);
        if (auto) for (const e of game.enemies) { const d = dist(e, pp); if (d < bd) { bd = d; best = e; } }
        if (best) shoot(pp, Math.atan2(best.y - pp.y, best.x - pp.x)); else if (fire) shoot(pp, facing());
      }
      game.fireTap = game.blastTap = false;
      updateSwings(dt, pp); updateShots(dt); layMines(dt, pp); updateMines(dt);
    },
    // Drawn in the player's own space (origin at the body): weapons at rest in the hand
    drawHeld(ctx, cell, ang) {
      if (has('lanceOn')) for (const a of spears()) {
        const L = cell * (0.15 + (reach(stat('lanceLen')) + 0.15) * (game.lanceOut ?? 1)), w = Math.max(1.5, cell / 12) * 1.3;
        ctx.save(); ctx.rotate(ang + a); ctx.globalAlpha *= game.lanceCd > 0 ? 0.5 : 1; ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(cell * 0.25, 0); ctx.lineTo(L + cell * 0.05, 0); ctx.stroke();
        ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.moveTo(L + cell * 0.3, 0); ctx.lineTo(L, -cell * 0.13 * size(1)); ctx.lineTo(L, cell * 0.13 * size(1)); ctx.fill(); ctx.restore();
      }
      if (has('swordOn') && !game.swings.length) { ctx.save(); ctx.globalAlpha *= game.swordCd > 0 ? 0.5 : 1; ctx.rotate(ang + 0.9 * (game.swingDir || 1)); blade(ctx, cell, 1); ctx.restore(); }
    },
    // World layer: everything that is not attached to the player's body
    draw(ctx, ox, oy, cell, pp, halo, t) {
      const sx = x => ox + (x + 0.5) * cell, sy = y => oy + (y + 0.5) * cell, disc = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };
      ctx.globalAlpha = 1;
      for (const m of game.mines) { const x = sx(m.x), y = sy(m.y), r = cell * 0.22 * (1 + Math.max(0, 0.25 - m.age) * 4); ctx.fillStyle = Math.sin(t * 8) > 0 ? '#ef4444' : '#7f1d1d'; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.fill(); }
      for (const s of game.shots) { halo('#fff7ae', sx(s.x), sy(s.y), cell * size(0.6)); ctx.fillStyle = '#fff7ae'; disc(sx(s.x), sy(s.y), cell * size(0.12)); }
      for (const w of game.swings) { // a bright crescent behind the blade
        const base = w.face + w.turn, a0 = base + w.from, a1 = base + w.at, back = w.to > w.from, fade = Math.max(0, Math.min(1, (1.35 - w.t) / 0.6)), R = w.len * cell, x = sx(pp.x), y = sy(pp.y);
        ctx.save(); ctx.translate(x, y); ctx.globalAlpha = 0.45 * fade; ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(0, 0, R, a0, a1, !back); ctx.arc(0, 0, R * 0.45, a1, a0, back); ctx.fill();
        ctx.globalAlpha = fade; ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = Math.max(2, cell * 0.09); ctx.beginPath(); ctx.arc(0, 0, R, a0 + (a1 - a0) * 0.35, a1, !back); ctx.stroke();
        ctx.rotate(a1); blade(ctx, cell, w.len); ctx.restore();
      }
      for (const b of game.balls) {
        ctx.fillStyle = '#94a3b8'; for (let i = 1; i < 5; i++) disc(sx(pp.x + (b.x - pp.x) * i / 5), sy(pp.y + (b.y - pp.y) * i / 5), cell * 0.07);
        const r = cell * size(0.28);
        ctx.save(); ctx.translate(sx(b.x), sy(b.y)); ctx.rotate(game.ballAng * 2); ctx.fillStyle = '#cbd5e1';
        for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(r * 0.7, -r * 0.28); ctx.lineTo(r * 1.5, 0); ctx.lineTo(r * 0.7, r * 0.28); ctx.fill(); }
        ctx.fillStyle = '#64748b'; disc(0, 0, r); ctx.restore();
      }
      for (const m of game.minions) drawGoblin(ctx, sx(m.x), sy(m.y) + Math.sin(t * 9 + m.x) * cell * 0.04, cell * size(0.21), m.dir, '#fb7185', m.cd > 0 ? 0.1 : 0.4 + 0.3 * Math.sin(t * 12), t, { ears: 'long', eyes: 1 });
      for (const d of game.domes) { // Barrier: a dome, with a rim that runs out
        const x = sx(d.x), y = sy(d.y), r = cell * d.r;
        ctx.globalAlpha = 0.16; ctx.fillStyle = '#38bdf8'; disc(x, y, r); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = Math.max(2, cell / 9);
        ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.globalAlpha = 0.95; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, d.t / T.domeTime)); ctx.stroke(); ctx.globalAlpha = 1;
      }
      for (const f of game.fires) { const x = sx(f.x), y = sy(f.y), k = 1 - f.age / T.fireTime, w = Math.sin(t * 14 + f.x * 3 + f.y) * 0.06; halo('#f97316', x, y, cell * 0.8 * k); ctx.globalAlpha = 0.85; ctx.fillStyle = f.left ? '#ef4444' : '#fb923c'; disc(x, y, cell * (0.3 * k + w * k)); ctx.fillStyle = '#fde047'; disc(x, y, cell * 0.15 * k); ctx.globalAlpha = 1; }
      if (game.grab) { const q = actorPos(game.grab.e); ctx.strokeStyle = game.char?.color || '#2dd4bf'; ctx.lineCap = 'round'; ctx.lineWidth = cell * 0.16; ctx.beginPath(); ctx.moveTo(sx(pp.x), sy(pp.y)); ctx.lineTo(sx(q.x), sy(q.y)); ctx.stroke(); ctx.lineCap = 'butt'; }
      if (has('skin') && game.skinUp) { const x = sx(pp.x), y = sy(pp.y); ctx.globalAlpha = 0.55 + 0.15 * Math.sin(t * 3); ctx.strokeStyle = '#a5f3fc'; ctx.lineWidth = Math.max(1.5, cell / 14); ctx.beginPath(); ctx.arc(x, y, cell * 0.6, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
    },
  };
}
