// Runs the real game.js in Node with a stand-in for the browser: no drawing, no sound, no clock.
// Tests drive it by calling game.update(dt) directly, so a five-minute run takes a fraction of a second.
import { readFile } from 'node:fs/promises';

const noop = () => {};
// Swallows any canvas call; a gradient or measurement is just another of itself.
const pen = new Proxy(noop, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true, apply: () => pen });

class El {
  constructor() {
    Object.assign(this, { dataset: {}, hidden: false, textContent: '', innerHTML: '', children: [], width: 0, height: 0, on: {} });
    this.style = { setProperty: noop, removeProperty: noop };
    const cls = new Set();
    this.classList = { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, f = !cls.has(c)) => (f ? cls.add(c) : cls.delete(c), f) };
  }
  get firstChild() { return this.children[0] || new El(); }
  getContext() { return pen; }
  addEventListener(ev, f) { (this.on[ev] ||= []).push(f); }
  click() { for (const f of this.on.click || []) f({ preventDefault: noop }); }
  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this.children = c; }
  querySelector() { return new El(); }
  querySelectorAll() { return []; }
  setAttribute() {} removeAttribute() {} setPointerCapture() {} focus() {} remove() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
}

// mulberry32: the game uses Math.random for combat and offers, so tests swap in a seeded one.
export function seedRandom(a) {
  Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export async function loadGame({ save = {}, size = [1280, 720] } = {}) {
  const root = new URL('../../', import.meta.url), els = {}, store = { ...save };
  const el = id => (els[id] ||= new El());
  const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true });
  set('window', globalThis);
  set('innerWidth', size[0]); set('innerHeight', size[1]); set('devicePixelRatio', 1);
  set('location', { search: '', pathname: '/' });
  set('localStorage', { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } });
  set('document', { getElementById: el, createElement: () => new El(), body: new El(), documentElement: new El(), addEventListener: noop, querySelector: () => new El(), querySelectorAll: () => [] });
  set('addEventListener', noop);
  set('matchMedia', () => ({ matches: false, addEventListener: noop }));
  set('requestAnimationFrame', noop);
  set('setTimeout', () => 0); set('clearTimeout', noop); // only toasts use these
  set('fetch', async f => ({ json: async () => JSON.parse(await readFile(new URL(f, root), 'utf8')) }));
  await import(new URL('game.js', root));
  return { game: globalThis.gobz, el, store };
}
