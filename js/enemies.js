// What special enemies do besides walking. Each ability is a field on the enemy's row in data/enemies.json, so new enemies are data:
//   shoot { every, range, speed }   bomb { near, radius, fuse }   rush { mult, wait }   aura { radius, speed }   guard (0..1 of frontal damage let through)   pack (how many arrive together)   disguise
import { actorPos } from './actors.js';
import { DIRS, faceVec, sees } from './maze.js';

export function createEnemies({ game, tunables: T, addHazard, sfx }) {
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  return {
    // Runs an enemy's abilities; returns its speed multiplier.
    think(e, dt, pp) {
      const r = e.row, q = actorPos(e), d = gap(q, pp); let k = 1;
      if (r.shoot) {
        e.shotT = (e.shotT ?? 1 + Math.random()) - dt;
        if (e.aim > 0) { if ((e.aim -= dt) <= 0) { const a = Math.atan2(e.at.y - q.y, e.at.x - q.x); game.bolts.push({ x: q.x, y: q.y, vx: Math.cos(a) * r.shoot.speed, vy: Math.sin(a) * r.shoot.speed, life: T.boltLife, color: r.color, by: r.name }); sfx('spit'); } k = 0; } else if (e.shotT <= 0 && d < r.shoot.range && !e.mini && sees(game.world, q, pp)) { e.shotT = r.shoot.every; e.aim = T.aimTime; e.at = { ...pp }; k = 0; } // stops, swells, then spits at where you were
      }
      if (r.bomb && d < r.bomb.near && !e.mini) { // lights its own fuse
        addHazard(q.x, q.y, r.bomb.radius, r.bomb.fuse, r.color, r.name); sfx('warn'); game.enemies.splice(game.enemies.indexOf(e), 1); return 0;
      }
      if (r.rush) {
        if (e.rushing > 0) { e.rushing -= dt; k = r.rush.mult; if (!e.moving && e.rushing < 1.3) e.rushing = 0; } else if (e.aim > 0) { k = 0; if ((e.aim -= dt) <= 0 && e.t === 0) { e.dir = e.rushDir; e.rushing = 1.4; sfx('dash'); } else if (e.aim <= 0) e.aim = 0.01; } else {
          e.rushT = Math.max(0, (e.rushT || 0) - dt);
          const dx = pp.x - q.x, dy = pp.y - q.y;
          if (e.rushT <= 0 && e.t < 0.2 && d < r.sight && Math.min(Math.abs(dx), Math.abs(dy)) < 0.6 && sees(game.world, q, pp)) { e.aim = r.rush.wait; e.rushT = 3; e.t = 0; e.rushDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); }
        }
      }
      for (const o of game.enemies) if (o.row.aura && o !== e && !e.row.aura && gap(actorPos(o), q) < o.row.aura.radius) { k *= o.row.aura.speed; e.buffed = 0.2; break; }
      e.buffed = Math.max(0, (e.buffed || 0) - dt);
      return k;
    },
    // Share of a hit that gets through (a Knight's shield faces the way it walks)
    armour(e) {
      if (e.row.guard === undefined || e.slowT > 0) return 1;
      const [fx, fy] = faceVec(e.dir), q = actorPos(e), p = actorPos(game.player), dx = p.x - q.x, dy = p.y - q.y, n = Math.hypot(dx, dy) || 1;
      return (fx * dx + fy * dy) / n > 0.5 ? e.row.guard : 1;
    },
    rushing: e => e.rushing > 0 && DIRS[e.dir],
  };
}
