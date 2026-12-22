// Boss attacks. A boss is an ordinary enemy actor with `e.boss` set to its row in data/bosses.json.
import { actorPos } from './actors.js';

// `api` is what the game lends: { game, tunables, addHazard, spawnMinion, hitBolt, sfx }
export function createBosses({ game, tunables: T, addHazard, spawnMinion, hitBolt, sfx }) {
  const ATTACKS = {
    slam(e, pp) { // one circle on you, two near you
      addHazard(pp.x, pp.y, T.slamRadius, T.slamFuse, e.row.color, e.row.name);
      for (let i = 0; i < 2; i++) addHazard(pp.x + (Math.random() * 2 - 1) * T.slamSpread, pp.y + (Math.random() * 2 - 1) * T.slamSpread, T.slamRadius, T.slamFuse + 0.25 * (i + 1), e.row.color, e.row.name);
    },
    spray(e) { // bolts in eight directions
      const q = actorPos(e), turn = Math.random() * Math.PI / 4; sfx('spray');
      for (let k = 0; k < 8; k++) { const a = turn + k * Math.PI / 4; game.bolts.push({ x: q.x, y: q.y, vx: Math.cos(a) * T.boltSpeed, vy: Math.sin(a) * T.boltSpeed, life: T.boltLife, color: e.row.color, by: e.row.name }); }
    },
    summon(e) { for (const dir of ['left', 'right']) spawnMinion(e, dir); },
    charge(e) { e.windup = T.chargeWindup; sfx('warn'); },
  };
  return {
    // Runs a boss's timers and returns its speed multiplier.
    think(e, dt, pp) {
      if (e.windup > 0) { e.windup -= dt; if (e.windup <= 0) { e.charge = T.chargeTime; sfx('dash'); } return 0; }
      if (e.charge > 0) { e.charge -= dt; return T.chargeMul; }
      const q = actorPos(e);
      if (Math.hypot(q.x - pp.x, q.y - pp.y) < 13 && (e.atk -= dt) <= 0) { e.atk = e.boss.every; ATTACKS[e.boss.attacks[e.turn++ % e.boss.attacks.length]](e, pp); }
      return 1;
    },
    updateBolts(dt, pp) { // returns true if a bolt killed the player
      for (const b of game.bolts) {
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (game.world.isWall(Math.round(b.x), Math.round(b.y))) b.life = 0;
        else if (Math.hypot(b.x - pp.x, b.y - pp.y) < 0.45) { b.life = 0; if (hitBolt(b)) return true; }
      }
      game.bolts = game.bolts.filter(b => b.life > 0);
      return false;
    },
  };
}
