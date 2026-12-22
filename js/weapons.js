// Every weapon in one place. Weapons never read their own upgrade stats: they all scale with the same shared ones, so any
// stat perk helps any build. Each weapon decides what a stat means for it (see specs/design.md, "Shared stats").
//   power  damage      haste  cooldowns and swing speed      area  size, radius, arc      range  length, distance      count  one more
import { actorPos } from './actors.js';
import { faceVec } from './maze.js';
import { drawGoblin } from './sprites.js';

const TAU = Math.PI * 2;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const turn = a => Math.atan2(Math.sin(a), Math.cos(a)); // angle folded into -PI..PI

// `api` is what the game lends: { game, stat, tunables, damageEnemy, ring, burst, sfx, takePip }
export function createWeapons({ game, stat, tunables: T, damageEnemy, ring, burst, sfx, takePip }) {
  const has = id => stat(id) > 0;
  // Stats that change from moment to moment sit on top of the perk stats.
  const last = () => (has('lastStand') && game.hp === 1 ? 1 : 0), tilt = () => 1 + stat('tilt') * (game.curSpeed || 0) / T.playerSpeed;
  const now = { power: () => stat('power') * tilt() * (1 + 0.75 * last()), haste: () => stat('haste') * (1 + 0.5 * last()), area: () => stat('area'), range: () => stat('range'), count: () => stat('count'), crit: () => stat('crit') };
  const cd = base => base / now.haste(), size = base => base * stat('area'), reach = base => base * stat('range');
  const extra = () => Math.round(stat('count'));
  const girth = e => (e.boss ? 0.5 : 0); // bosses are easier to hit
  const facing = () => { const [x, y] = faceVec(game.player.dir); return Math.atan2(y, x); };
  const wallBetween = (a, b) => { const n = Math.ceil(dist(a, b) * 2); for (let i = 1; i < n; i++) if (game.world.isWall(Math.round(a.x + (b.x - a.x) * i / n), Math.round(a.y + (b.y - a.y) * i / n))) return true; return false; };
  const shake = v => { game.shake = Math.max(game.shake, v); };

  // Every weapon hit goes through here. `quiet` hits (bursts) set nothing else off, so perks cannot feed themselves forever.
  function hit(e, base, quiet) {
    const crit = Math.random() < now.crit(), at = actorPos(e);
    if (crit) { ring(at.x, at.y, 0.7); burst(at.x, at.y, '#fde047', 8); }
    if (has('slowHit')) e.slowT = stat('slowHit');
    damageEnemy(e, base * now.power() * (crit ? T.critMul : 1));
    if (!quiet && has('hitShock') && Math.random() < T.hitShockChance) later(0.05, () => blastAt(at, size(T.hitShockRadius), T.hitShockDamage, true));
    return e.hp <= 0;
  }
  function blastAt(p, r, base, quiet) { ring(p.x, p.y, r); for (const e of [...game.enemies]) if (dist(actorPos(e), p) <= r + girth(e)) hit(e, base, quiet); }
  // Perks that answer a kill, a lost heart or a level-up
  function onKill(at) {
    refund(stat('killRefund'));
    if (has('killBoom')) later(0.12, () => blastAt(at, size(T.killBoomRadius), T.killBoomDamage, true));
    if (has('dashReset') && game.dashing) game.dashCd = 0;
    if (has('lifeKills') && ++game.lifeKills >= stat('lifeKills')) { game.lifeKills = 0; if (game.hp < stat('maxHp')) { game.hp++; sfx('pickup'); burst(at.x, at.y, '#f43f5e', 20); } }
  }
  function pulse() { if (has('blastOn') && has('blastPulse')) blastAt(actorPos(game.player), size(T.shockRadius), stat('blastDamage') * stat('blastPulse')); }
  function onHurt() { pulse(); if (has('revenge')) { sfx('boom'); blastAt(actorPos(game.player), size(T.shockRadius), stat('revenge')); } }
  const retaliate = e => { if (has('retaliate') && !(e.backCd > 0)) { e.backCd = T.hitCooldown; hit(e, stat('retaliate')); } };
  // Send an enemy shot back where it came from
  function deflect(b) { if (!has('deflect')) return false; const a = Math.atan2(-b.vy, -b.vx); game.shots.push({ x: b.x, y: b.y, vx: Math.cos(a) * T.shotSpeed, vy: Math.sin(a) * T.shotSpeed, life: 1, pierce: 0, hit: new Set(), dmg: 2 }); b.life = 0; sfx('hit'); return true; }
  function refund(s) { for (const k of ['dashCd', 'hopCd', 'leapCd', 'jumpCd', 'shootCd', 'swordCd', 'blastCd', 'mineT', 'lanceCd', 'shieldT']) game[k] -= s; }
  const later = (t, run) => game.queue.push({ t, run });

  // --- Shoot
  function fireShot(x, y, ang) { game.shots.push({ x, y, vx: Math.cos(ang) * T.shotSpeed, vy: Math.sin(ang) * T.shotSpeed, life: reach(T.shotLife), pierce: Math.round(stat('pierce')), hit: new Set() }); }
  function shoot(pp, ang) {
    fireShot(pp.x, pp.y, ang);
    for (let i = 1, n = Math.round(stat('splitShots')) + extra(); i <= n; i++) fireShot(pp.x, pp.y, ang + (i % 2 ? 1 : -1) * 0.3 * Math.ceil(i / 2));
    game.shootCd = cd(stat('shootCd')); game.shootFlash = 0.15; sfx('pick');
  }
  function updateShots(dt) {
    for (const s of game.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      if (game.world.isWall(Math.round(s.x), Math.round(s.y))) s.life = 0;
      if (s.life <= 0) continue;
      for (const e of [...game.enemies]) {
        if (s.hit.has(e) || dist(actorPos(e), s) >= size(0.45) + 0.1 + girth(e)) continue;
        s.hit.add(e); hit(e, s.dmg || stat('shootDamage'));
        if (s.pierce-- <= 0) { s.life = 0; break; }
      }
    }
    game.shots = game.shots.filter(s => s.life > 0);
  }

  // --- Sword: a swipe. The blade sweeps an arc in front of you and cuts whatever it passes; walls stop it.
  function swing(pp) {
    game.swingDir = -(game.swingDir || 1); // left to right, then right to left
    const half = Math.min(Math.PI, size(stat('swordArc') / 2 * Math.PI / 180));
    for (let i = 0; i <= extra(); i++) game.swings.push({ from: -half * game.swingDir, to: half * game.swingDir, at: -half * game.swingDir, turn: i * Math.PI, face: facing(), t: 0, len: reach(stat('swordLen')), hit: new Set() }); // one more blade: behind you too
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
    game.lanceOut = Math.max(0, Math.min(1, (game.lanceOut ?? 1) + (game.lanceCd > 0 ? -dt * 10 : dt * 6))); // snaps back, slides out
    for (const e of game.enemies) e.lanceCd = Math.max(0, (e.lanceCd || 0) - dt);
    if (!has('lanceOn') || game.lanceCd > 0 || game.curSpeed <= 0) return;
    const len = reach(stat('lanceLen'));
    for (const a of spears()) {
      const fx = Math.cos(facing() + a), fy = Math.sin(facing() + a);
      for (const e of [...game.enemies]) {
        if (e.lanceCd > 0) continue;
        const ep = actorPos(e), dx = ep.x - pp.x, dy = ep.y - pp.y, along = dx * fx + dy * fy, side = Math.abs(dx * fy - dy * fx);
        if (along < 0 || along > len + 0.3 + girth(e) || side > size(0.5) + girth(e)) continue;
        e.lanceCd = T.hitCooldown; hit(e, stat('lanceDamage') * game.curSpeed / T.playerSpeed); shake(0.05);
        if (e.hp <= 0 && ++game.lanceKills > stat('pierce')) { game.lanceKills = 0; game.lanceCd = cd(stat('lanceCd')); sfx('retract'); return; }
      }
    }
  }

  // --- Blast: a ring around you. Range throws it ahead; count repeats it.
  function blast(pp) {
    game.blastCd = cd(stat('blastCd'));
    const go = k => { const p = actorPos(game.player), a = facing(), d = (stat('range') - 1) * T.projectTiles; blastAt({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d }, size(T.shockRadius), stat('blastDamage') * k); sfx('boom'); shake(0.15); };
    go(1); for (let i = 1; i <= extra(); i++) later(0.25 * i, () => go(0.6));
  }

  // --- Mines: one drops every few seconds, twice as fast while you move
  function dropMine(p) { game.mines.push({ x: p.x, y: p.y, age: 0 }); if (game.mines.length > T.mineMax) game.mines.shift(); }
  function layMines(dt, pp) {
    if (!has('mineOn') || (game.mineT -= dt * (game.curSpeed > 0 ? T.mineMoveMul : 1)) > 0) return;
    game.mineT = cd(stat('mineCd')); sfx('drop'); dropMine(pp);
    const [fx, fy] = faceVec(game.player.dir); // extra mines land behind you
    for (let i = 1; i <= extra(); i++) { const x = pp.x - fx * i, y = pp.y - fy * i; if (!game.world.isWall(Math.round(x), Math.round(y))) dropMine({ x, y }); }
  }
  function updateMines(dt) {
    for (const m of [...game.mines]) {
      m.age += dt;
      if (!game.enemies.some(e => dist(actorPos(e), m) < reach(0.8) + girth(e))) continue;
      game.mines.splice(game.mines.indexOf(m), 1); sfx('boom'); burst(m.x, m.y, '#ef4444', 14); blastAt(m, size(stat('mineRadius')), stat('mineDamage'));
      for (let i = 0; i < stat('mineShots'); i++) fireShot(m.x, m.y, Math.PI / 4 + i * TAU / stat('mineShots'));
    }
  }

  // --- Barrier: a bubble with charges. It hits whatever touches it, blocks one hit of anything else, then recharges.
  const barrierMax = () => (has('shieldOn') ? 1 + extra() : 0);
  const barrierAt = pp => { const a = facing(), d = (stat('range') - 1) * T.projectTiles; return { x: pp.x + Math.cos(a) * d, y: pp.y + Math.sin(a) * d, r: size(T.barrierRadius) }; };
  function spendBarrier() {
    if (game.shields <= 0) return false;
    if (game.shields === barrierMax()) game.shieldT = cd(stat('shieldCd'));
    game.shields--; return true;
  }
  function updateBarrier(dt, pp) {
    const max = barrierMax();
    if (game.shields > max) game.shields = max;
    if (game.shields < max && (game.shieldT -= dt) <= 0) { game.shields++; game.shieldT = cd(stat('shieldCd')); sfx('pick'); }
    if (game.shields <= 0) return;
    const b = barrierAt(pp), e = game.enemies.find(q => dist(actorPos(q), b) < b.r + 0.35 + girth(q) && !(q.hitCd > 0));
    if (!e) return;
    e.hitCd = T.hitCooldown; spendBarrier(); ring(b.x, b.y, b.r + 0.6); sfx('hit'); shake(0.08); game.invuln = Math.max(game.invuln, 0.3);
    retaliate(e); if (hit(e, stat('barrierDamage')) && has('shieldRefund')) game.shieldT *= stat('shieldRefund');
  }
  // Called when something would cost a heart. Returns true if the barrier took it.
  function absorb() {
    if (!spendBarrier()) return false;
    game.invuln = 0.6; sfx('hit'); blastAt(actorPos(game.player), size(T.barrierRadius) + 0.4, stat('barrierDamage')); return true;
  }

  // --- Minions: follow and bite
  function updateMinions(dt, pp) {
    const want = has('minionCount') ? Math.round(stat('minionCount')) + extra() : 0, pack = game.minions;
    while (pack.length < want) pack.push({ x: pp.x, y: pp.y, cd: 0, dir: 'right' });
    pack.length = want;
    pack.forEach((m, i) => {
      m.cd = Math.max(0, m.cd - dt);
      // bite the nearest enemy you can see from the player, otherwise fall in behind them
      let goal = null, best = reach(T.minionSight);
      if (m.cd <= 0) for (const e of game.enemies) { const ep = actorPos(e), d = dist(ep, pp); if (d < best) { best = d; goal = { ...ep, e }; } }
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
    const n = has('chainOn') ? 1 + extra() : 0, len = reach(stat('chainLen'));
    game.ballAng = (game.ballAng || 0) + now.haste() * dt * (T.chainSpin + (game.curSpeed > 0 ? T.chainSpinMove * game.curSpeed / T.playerSpeed : 0));
    game.balls = Array.from({ length: n }, (_, i) => { const a = game.ballAng + i * TAU / n; return { x: pp.x + Math.cos(a) * len, y: pp.y + Math.sin(a) * len }; });
    if (n) for (const e of [...game.enemies]) {
      e.ballCd = Math.max(0, (e.ballCd || 0) - dt);
      const ep = actorPos(e);
      if (e.ballCd > 0 || !game.balls.some(b => dist(ep, b) < size(0.4) + 0.35 + girth(e))) continue;
      e.ballCd = T.hitCooldown; hit(e, stat('chainDamage')); shake(0.05);
    }
  }

  function blade(ctx, cell, len) { // the sword itself, pointing along +x from the hand
    ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(cell * 0.38, -cell * 0.08); ctx.lineTo(cell * (len - 0.15), -cell * 0.06); ctx.lineTo(cell * len, 0); ctx.lineTo(cell * (len - 0.15), cell * 0.06); ctx.lineTo(cell * 0.38, cell * 0.08); ctx.fill();
    ctx.fillStyle = '#facc15'; ctx.fillRect(cell * 0.32, -cell * 0.17, cell * 0.08, cell * 0.34);
  }

  return {
    now, hit, blastAt, absorb, refund, onKill, onHurt, pulse, retaliate, deflect, later, fireShot, girth, cd, size, reach, extra, barrierMax, dropMine,
    reset() { Object.assign(game, { shootCd: 0, swordCd: 0, dashCd: 0, blastCd: 0, lanceCd: 0, lanceOut: 1, lanceKills: 0, lifeKills: 0, mineT: 1, shieldT: 0, shields: barrierMax(), shots: [], mines: [], swings: [], minions: [], balls: [], queue: [] }); },
    update(dt, pp) {
      for (const k of ['shootCd', 'swordCd', 'dashCd', 'blastCd', 'lanceCd']) game[k] = Math.max(0, game[k] - dt);
      for (const q of game.queue) if ((q.t -= dt) <= 0) q.run();
      game.queue = game.queue.filter(q => q.t > 0);
      for (const e of game.enemies) e.backCd = Math.max(0, (e.backCd || 0) - dt);
      const auto = has('autofire'), close = r => auto && game.enemies.some(e => dist(actorPos(e), pp) < r + girth(e));
      if (has('blastOn') && game.blastCd <= 0 && (game.blastHeld || game.blastTap || close(size(T.shockRadius) * 0.8))) blast(pp);
      updateBarrier(dt, pp); updateLance(dt, pp); updateMinions(dt, pp); updateChain(dt, pp);
      const fire = game.fireHeld || game.fireTap;
      if (has('swordOn') && game.swordCd <= 0 && (fire || close(reach(stat('swordLen'))))) swing(pp);
      if (has('shootOn') && game.shootCd <= 0) {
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
      if (has('shieldOn')) { // Barrier: solid while charged, a filling ring while it recharges
        const b = barrierAt(pp), x = sx(b.x), y = sy(b.y), r = cell * b.r;
        ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = Math.max(2, cell / 9);
        for (let i = 0; i < game.shields; i++) { ctx.globalAlpha = 0.75 - i * 0.15; ctx.beginPath(); ctx.arc(x, y, r + i * cell * 0.1, 0, TAU); ctx.stroke(); }
        if (game.shields > 0) { ctx.globalAlpha = 0.12; ctx.fillStyle = '#38bdf8'; disc(x, y, r); }
        else { ctx.globalAlpha = 0.4; ctx.setLineDash([cell / 8, cell / 8]); ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.02, 1 - game.shieldT / cd(stat('shieldCd')))); ctx.stroke(); ctx.setLineDash([]); }
        ctx.globalAlpha = 1;
      }
    },
  };
}
