// Loudness check for the generated sound: renders every biome track and effect offline and prints RMS and peak in dB.
// Needs a browser, so it is not part of npm test. Run: node scripts/measure-audio.mjs   (needs Playwright installed)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url);
const { chromium } = require('playwright');
const root = new URL('../', import.meta.url);
const server = http.createServer(async (q, r) => {
  try { const b = await readFile(new URL('.' + q.url, root)); r.setHeader('content-type', q.url.endsWith('.js') ? 'text/javascript' : 'application/json'); r.end(b); } catch { r.setHeader('content-type', 'text/html'); r.end('<p>audio</p>'); }
}).listen(0);
const browser = await chromium.launch(), page = await browser.newPage();
await page.goto(`http://localhost:${server.address().port}/`);
const rows = await page.evaluate(async () => {
  const { createAudio } = await import('/js/audio.js');
  const biomes = await (await fetch('/data/biomes.json')).json();
  const db = v => +(20 * Math.log10(v || 1e-6)).toFixed(1);
  async function measure(name, secs, play) {
    const ctx = new OfflineAudioContext(1, 44100 * secs, 44100), a = createAudio(ctx);
    play(a); const d = (await ctx.startRendering()).getChannelData(0);
    let sum = 0, peak = 0, low = 0, mid = 0; // `heard` drops everything under ~200 Hz, which phone speakers and ears mostly ignore
    for (const v of d) { sum += v * v; peak = Math.max(peak, Math.abs(v)); low += (v - low) * 0.028; mid += (v - low) ** 2; }
    // loudness of the loudest 100 ms: fairer than an average for short effects
    let best = 0; for (let i = 0; i < d.length - 4410; i += 2205) { let s = 0; for (let k = 0; k < 4410; k++) s += d[i + k] ** 2; best = Math.max(best, s / 4410); }
    return { name, rms: db(Math.sqrt(sum / d.length)), heard: db(Math.sqrt(mid / d.length)), loudest: db(Math.sqrt(best)), peak: db(peak) };
  }
  const out = [];
  for (const b of biomes) for (const i of [0, 3]) out.push(measure(`${b.id} layer ${i}`, 8, a => { a.setIntensity(i); a.render(b.music, 8); }));
  out.push(measure('caves + boss', 8, a => { a.setIntensity(3); a.boss = true; a.render(biomes[0].music, 8); }));
  for (const n of createAudio(new OfflineAudioContext(1, 1, 44100)).sfxNames) out.push(measure('sfx ' + n, 1.5, a => a.renderSfx(n)));
  return Promise.all(out);
});
console.table(rows);
await browser.close(); server.close();
