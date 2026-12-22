// Opens every screen at several window sizes and lists anything that hangs off the edge or is covered. Usage: node scripts/check-edges.mjs [url]
// Needs Playwright and a server at the url (default http://localhost:8123/); not part of `npm test`.
import { createRequire } from 'node:module';
const { chromium } = createRequire('/')('playwright');
const url = process.argv[2] || 'http://localhost:8123/';
const sizes = [[1280, 720], [1920, 1080], [1024, 600], [390, 844, 1], [360, 640, 1], [844, 390, 1], [667, 375, 1], [768, 1024, 1]];
const click = id => `document.getElementById('${id}').click()`;
const screens = {
  title: '0', library: click('btnLib'), mutators: click('btnMut'), settings: click('btnSet'), play: click('btnPlay'),
  tree: `${click('btnPlay')};${click('btnTree')}`, pause: `${click('btnPlay')};DDGDMenu.open()`, over: `${click('btnPlay')};gobz.hp=1;gobz.invuln=0;gobz.enemies.push(Object.assign(gobz.spawnAt({x:gobz.player.x,y:gobz.player.y}),{x:gobz.player.x,y:gobz.player.y}))`,
};
const check = `(() => { const W = innerWidth, H = innerHeight, bad = [];
  if (document.documentElement.scrollWidth > W) bad.push('page scrolls sideways');
  for (const e of document.querySelectorAll('button, a, .chip, .card, .node, #hud > *, h1, #dpad')) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (!r.width || s.visibility === 'hidden' || s.display === 'none') continue;
    let p = e.parentElement, scrolls = false; while (p) { if (/auto|scroll/.test(getComputedStyle(p).overflowY)) { scrolls = true; if (p.scrollWidth > p.clientWidth + 1) bad.push('#' + p.id + ' scrolls sideways'); break; } p = p.parentElement; }
    if (r.left < -0.5 || r.right > W + 0.5 || !scrolls && (r.top < -0.5 || r.bottom > H + 0.5)) bad.push((e.id || e.className || e.tagName) + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
  }
  const play = document.getElementById('btnPlay').getBoundingClientRect(); if (gobz.screen === 'title' && document.getElementById('library').hidden && play.bottom > H) bad.push('Play is below the fold');
  return [...new Set(bad)]; })()`;
const browser = await chromium.launch(); let found = 0;
await Promise.all(sizes.map(async ([width, height, touch]) => {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: !!touch, isMobile: !!touch });
  for (const [name, js] of Object.entries(screens)) {
    const page = await ctx.newPage(); await page.goto(url); await page.waitForFunction('window.gobz && window.gobz.player', null, { timeout: 8000 }); await page.evaluate(js); await page.waitForTimeout(150);
    for (const b of await page.evaluate(check)) { found++; console.log(`${width}x${height} ${name}: ${b}`); }
    await page.close();
  }
}));
await browser.close(); console.log(found ? `${found} problem(s)` : 'Everything fits.'); process.exitCode = found ? 1 : 0;
