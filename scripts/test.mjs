// Runs every check side by side. Used by CI (npm test) and before a push.
import { spawn } from 'node:child_process';
const checks = [['scripts/validate-manifest.mjs'], ['scripts/test-world.mjs'], ['scripts/test-game.mjs'], ['scripts/test-balance.mjs']];
const results = await Promise.all(checks.map(args => new Promise(done => {
  let out = '';
  const p = spawn(process.execPath, args);
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.on('close', code => done({ args, code, out }));
})));
for (const r of results) console.log(`\n--- ${r.args.join(' ')}: ${r.code ? 'FAILED' : 'ok'}\n${r.out.trim()}`);
process.exit(results.some(r => r.code) ? 1 : 0);
