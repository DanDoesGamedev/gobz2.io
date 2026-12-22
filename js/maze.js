// Direction helpers shared by actors and the world.
// DIRS is the four cardinal moves (enemies use only these). DIRS8 adds diagonals for the Strategist body.
export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
export const DIRS8 = { ...DIRS, ul: [-1, -1], ur: [1, -1], dl: [-1, 1], dr: [1, 1] };
export const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left', ul: 'dr', dr: 'ul', ur: 'dl', dl: 'ur' };
export const PARTS = { ul: ['up', 'left'], ur: ['up', 'right'], dl: ['down', 'left'], dr: ['down', 'right'] };
// A diagonal step needs a free target and at least one free neighbour (no squeezing through solid corners).
export const canGo = (world, x, y, dir) => {
  const [dx, dy] = DIRS8[dir];
  if (world.isWall(x + dx, y + dy)) return false;
  return !(dx && dy && world.isWall(x + dx, y) && world.isWall(x, y + dy));
};
// Unit vector the actor faces, and the nearest of the four sprite directions.
export const faceVec = dir => { const [x, y] = DIRS8[dir], n = Math.hypot(x, y) || 1; return [x / n, y / n]; };
export const cardinal = dir => (DIRS[dir] ? dir : PARTS[dir][1]);
// Is there a clear line between two points?
export const sees = (world, a, b) => { const n = Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) * 2); for (let i = 1; i < n; i++) if (world.isWall(Math.round(a.x + (b.x - a.x) * i / n), Math.round(a.y + (b.y - a.y) * i / n))) return false; return true; };
