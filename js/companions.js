// Things that fight beside the player: Minions (follow and bite) and the Chain Ball (orbits).
import { actorPos } from './actors.js';
import { drawGoblin } from './sprites.js';

// `api` is what the game lends: { game, stat, tunables, damageEnemy }
export function createCompanions({ game, stat, tunables, damageEnemy }) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function updateMinions(dt, pp) {
    const want = Math.round(stat('minionCount')), pack = game.minions;
    while (pack.length < want) pack.push({ x: pp.x, y: pp.y, cd: 0, dir: 'right' });
    pack.length = want;
    pack.forEach((m, i) => {
      m.cd = Math.max(0, m.cd - dt);
      // bite the nearest enemy you can see from the player, otherwise fall in behind them
      let goal = null, best = tunables.minionSight;
      if (m.cd <= 0) for (const e of game.enemies) { const ep = actorPos(e), d = dist(ep, pp); if (d < best) { best = d; goal = { ...ep, e }; } }
      const a = game.time * 1.5 + i * Math.PI * 2 / want;
      goal ||= { x: pp.x + Math.cos(a) * 0.95, y: pp.y + Math.sin(a) * 0.95 };
      const d = dist(goal, m), step = Math.min(d, tunables.minionSpeed * dt * Math.max(1, d / 3));
      if (d > 1e-3) {
        const dx = goal.x - m.x, dy = goal.y - m.y;
        m.x += dx / d * step; m.y += dy / d * step;
        if (d > 0.2) m.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      }
      if (goal.e && dist(goal, m) < 0.45) { m.cd = tunables.minionCd; damageEnemy(goal.e, stat('minionDamage')); }
    });
  }

  function updateChain(dt, pp) {
    if (stat('chainOn') <= 0) { game.ball = null; return; }
    const spin = tunables.chainSpin + (game.curSpeed > 0 ? tunables.chainSpinMove * game.curSpeed / tunables.playerSpeed : 0);
    game.ballAng = (game.ballAng || 0) + spin * dt;
    const len = stat('chainLen'), b = game.ball = { x: pp.x + Math.cos(game.ballAng) * len, y: pp.y + Math.sin(game.ballAng) * len };
    for (const e of [...game.enemies]) {
      e.ballCd = Math.max(0, (e.ballCd || 0) - dt);
      if (e.ballCd > 0 || dist(actorPos(e), b) > 0.75) continue;
      e.ballCd = tunables.hitCooldown; damageEnemy(e, stat('chainDamage')); game.shake = Math.max(game.shake, 0.05);
    }
  }

  return {
    update(dt, pp) { updateMinions(dt, pp); updateChain(dt, pp); },
    draw(ctx, ox, oy, cell, pp) {
      ctx.globalAlpha = 1;
      const sx = x => ox + (x + 0.5) * cell, sy = y => oy + (y + 0.5) * cell;
      if (game.ball) {
        const { x, y } = game.ball, n = 5;
        ctx.fillStyle = '#94a3b8';
        for (let i = 1; i < n; i++) { ctx.beginPath(); ctx.arc(sx(pp.x + (x - pp.x) * i / n), sy(pp.y + (y - pp.y) * i / n), cell * 0.07, 0, 7); ctx.fill(); }
        ctx.save(); ctx.translate(sx(x), sy(y)); ctx.rotate(game.ballAng * 2); ctx.fillStyle = '#cbd5e1';
        for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(cell * 0.2, -cell * 0.08); ctx.lineTo(cell * 0.42, 0); ctx.lineTo(cell * 0.2, cell * 0.08); ctx.fill(); }
        ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.arc(0, 0, cell * 0.28, 0, 7); ctx.fill(); ctx.restore();
      }
      for (const m of game.minions) drawGoblin(ctx, sx(m.x), sy(m.y) + Math.sin(game.time * 9 + m.x) * cell * 0.04, cell * 0.21, m.dir, '#fb7185', m.cd > 0 ? 0.1 : 0.4 + 0.3 * Math.sin(game.time * 12), game.time, { ears: 'long', eyes: 1 });
    },
  };
}
