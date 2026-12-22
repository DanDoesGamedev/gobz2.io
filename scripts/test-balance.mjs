// Difficulty check: bots play the real game and the run lengths must stay in shape. Runs in `npm test`.
//   node scripts/test-balance.mjs          check
//   node scripts/test-balance.mjs --full   longer table for every character (use it when tuning); TUNE='{"spawnEvery":20}' tries numbers out
// Aim: a decent run lasts 10 to 15 minutes, beginners get a few minutes, and no run goes on for ever.
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const full = process.argv.includes('--full'), worker = fileURLToPath(new URL('sim/worker.mjs', import.meta.url));
const chars = JSON.parse(readFileSync(new URL('../data/characters.json', import.meta.url))).map(c => c.id);
const jobs = [];
const add = (group, list, seeds, extra) => { for (const character of list) for (let seed = 1; seed <= seeds; seed++) jobs.push({ group, character, seed, ...extra }); };
add('skilled', chars, full ? 4 : 2, { skill: 'skilled', cap: full ? 1500 : 240 });
add('novice', chars, full ? 4 : 2, { skill: 'novice', cap: full ? 1500 : 240 });
add('escape', ['dasher', 'jumpy', 'hoppy', 'summa'], full ? 3 : 1, { skill: 'skilled', cap: 1500, mode: 'escape' });

// Longest jobs first, one worker process each, as many at a time as there are cores
jobs.sort((a, b) => b.cap - a.cap);
const results = []; let next = 0;
const run = job => new Promise((ok, no) => execFile(process.execPath, [worker, JSON.stringify([job])], { maxBuffer: 1e8 }, (err, out) => (err ? no(err) : ok({ ...job, ...JSON.parse(out)[0] }))));
await Promise.all(Array.from({ length: Math.max(2, availableParallelism()) }, async () => { while (next < jobs.length) results.push(await run(jobs[next++])); }));

const of = g => results.filter(r => r.group === g), sorted = a => [...a].sort((x, y) => x - y), median = a => sorted(a)[Math.floor(a.length / 2)];
const alive = rs => rs.filter(r => !r.died).length / rs.length, clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const perMin = (rs, b) => rs.reduce((n, r) => n + (r.hurtAt[b] || 0), 0) / (rs.reduce((n, r) => n + (r.depthAt[b] || 0), 0) / 60 || 1);
for (const g of ['skilled', 'novice', 'escape']) {
  const rs = of(g), t = sorted(rs.map(r => r.time));
  console.log(`${g.padEnd(8)} ${rs.length} runs  shortest ${clock(t[0])}  median ${clock(median(t))}  longest ${clock(t.at(-1))}  alive at the end ${Math.round(alive(rs) * 100)}%  escaped ${rs.filter(r => r.won).length}  hits a minute by biome ${[0, 1, 2, 3].map(b => perMin(rs, b).toFixed(1)).join(' ')}`);
}
if (full) for (const c of chars) { const t = g => of(g).filter(r => r.character === c).map(r => r.time); console.log(`  ${c.padEnd(9)} skilled ${clock(median(t('skilled')))}  novice ${clock(median(t('novice')))}`); }

let bad = 0; const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) bad++; };
if (!full) {
  check(alive(of('skilled')) >= 0.6, 'most skilled runs are still going after 4 minutes');
  check(alive(of('novice')) < alive(of('skilled')), 'playing well pays off');
  check(median(of('novice').map(r => r.time)) >= 75, 'a beginner gets more than a minute');
  check(perMin(of('skilled'), 0) < 1.5, 'the first biome is gentle for a careful player');
  const weak = chars.filter(c => of('skilled').filter(r => r.character === c).every(r => r.time < 90)); check(!weak.length, `every character can get going ${weak.join(' ')}`);
}
check(of('escape').some(r => r.won), 'Escape can be won');
check(of('escape').filter(r => r.died || r.won).length >= of('escape').length / 2, 'long runs come to an end within 25 minutes');
process.exit(bad ? 1 : 0);
