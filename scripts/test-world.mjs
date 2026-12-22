// Generator test: every floor tile in a big area must be reachable from the start tile, for several seeds.
// Run: node scripts/test-world.mjs
import { readFileSync } from 'node:fs';
import { createWorld, CHUNK } from '../js/world.js';
const j = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
const [rooms, biomes, tunables] = [j('rooms.json'), j('biomes.json'), j('tunables.json')];
tunables.biomeSpan = 3; // the rules do not depend on how big a biome is, and small ones fit all four in reach
let bad = 0;
const wide = {}, secrets = {};
for (const seed of [1, 2, 3, 12345, 987654321]) {
  const w = createWorld({ rooms, biomes, tunables, seed });
  const R = 13; // far enough to reach every biome
  for (let cy = -R; cy <= R; cy++) for (let cx = -R; cx <= R; cx++) w.chunk(cx, cy);
  const lim = (R + 1) * CHUNK, seen = new Set(['3,3']), q = [[3, 3]];
  let floor = 0;
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
      if (Math.abs(nx) > lim || Math.abs(ny) > lim || seen.has(k) || w.isWall(nx, ny)) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  for (let y = -R * CHUNK; y < (R + 1) * CHUNK; y++) for (let x = -R * CHUNK; x < (R + 1) * CHUNK; x++) if (!w.isWall(x, y)) { floor++; if (!seen.has(x + ',' + y)) bad++; }
  for (let cy = -R; cy <= R; cy++) for (let cx = -R; cx <= R; cx++) {
    const c = w.chunk(cx, cy), id = c.biome.id;
    secrets[id] = (secrets[id] || 0) + c.secret.size;
    wide[id] = (wide[id] || 0) + (!c.grid[3][6] && !c.grid[4][6]) + (!c.grid[6][3] && !c.grid[6][4]);
    // both sides of every edge must agree, or a door would open onto a wall
    for (let k = 0; k < CHUNK; k++) if (cx < R && c.grid[k][6] !== w.chunk(cx + 1, cy).grid[k][0]) { bad++; console.error(`edge mismatch at chunk ${cx},${cy}`); }
    for (let k = 0; k < CHUNK; k++) if (cy < R && c.grid[6][k] !== w.chunk(cx, cy + 1).grid[0][k]) { bad++; console.error(`edge mismatch at chunk ${cx},${cy}`); }
  }
  console.log(`seed ${seed}: floor ${floor}, reachable ${seen.size}`);
}
// Layout rules must match the data: wide doors and secrets only where a biome asks for them
for (const b of biomes) {
  console.log(`${b.id}: ${wide[b.id]} wide doors, ${secrets[b.id]} secret door tiles`);
  if (!!b.layout.wide !== !!wide[b.id] || !!b.layout.secret !== !!secrets[b.id]) { bad++; console.error(`${b.id}: layout rule not applied`); }
  for (const g of Object.keys(b.layout.rooms)) if (!rooms.some(r => r.group === g)) { bad++; console.error(`${b.id}: no room in group ${g}`); }
}
if (bad) { console.error(`${bad} problems (unreachable tiles, edges or layout rules)`); process.exit(1); }
console.log('world OK');
