// Shows perks: the hex flower (your build), the full tree, and one shared tooltip.
const SQ3 = Math.sqrt(3);
const RING = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]; // the six neighbours of a hex
const hexDist = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;

// Places perks on hexes: body in the middle, the weapons either side, then everything else next to what it works with.
// `items` is [{ perk, parents: [perk id] }]; returns the same items with { q, r }.
export function layoutFlower(items) {
  const placed = [], taken = new Set(), key = (q, r) => q + ',' + r;
  const put = (it, q, r) => { taken.add(key(q, r)); placed.push(Object.assign(it, { q, r })); };
  const slots = [[0, 0], [-1, 0], [1, 0], [0, -1]];
  items.forEach((it, i) => {
    if (it.root) return put(it, ...slots[i]);
    const near = placed.filter(p => it.parents.includes(p.perk?.id)), centre = { q: 0, r: 0 };
    let best = null;
    for (const p of placed) for (const [dq, dr] of RING) {
      const c = { q: p.q + dq, r: p.r + dr }; if (taken.has(key(c.q, c.r))) continue;
      const cost = near.reduce((n, s) => n + hexDist(c, s) * 1.5, 0) / (near.length || 1) + hexDist(c, centre) + Math.abs(c.r) * 0.05;
      if (!best || cost < best.cost - 1e-9) best = { ...c, cost };
    }
    put(it, best.q, best.r);
  });
  return placed;
}

// `api` is what the game lends: { game, perkRows, perkById, rankOf, perkState, needs, statLines, statChips, slotLabel }
export function createPerkView({ game, perkRows, perkById, rankOf, perkState, needs, perkText, statLines, opens, shutsOut, statChips, slotLabel, weaponSlots }) {
  const tip = document.getElementById('tip');
  const iconRow = ids => ids.map(id => `<span class="need${rankOf(id) ? ' have' : ''}">${perkById[id].icon} ${perkById[id].name}</span>`).join('');
  const needList = p => (p.fuse ? p.fuse.map(iconRow).join('<b class="plus">+</b>') : iconRow(needs(p)));
  function describe(p) {
    const rank = rankOf(p.id), st = perkState(p);
    return `<b>${p.icon} ${p.name}</b> <small class="slot ${p.slot}">${slotLabel[p.slot]}</small>${p.ranks ? `<small class="rank"> ${rank} of ${p.ranks}</small>` : ''}<p>${perkText(p)}</p>${statLines(p)}${p.requires ? `<div class="needs">${p.fuse ? 'Fuses' : 'Works with'} ${needList(p)}</div>` : ''}${opens(p)}${shutsOut(p)}${st === 'offline' ? '<p class="off">Offline: you swapped out what it works with.</p>' : ''}`;
  }
  function showTip(el, html) { // beside the element, always inside the window
    tip.innerHTML = html; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, pad = 8;
    let x = r.left + r.width / 2 - w / 2, y = r.top - h - 6;
    if (y < pad) y = r.bottom + 6;
    tip.style.left = Math.max(pad, Math.min(innerWidth - w - pad, x)) + 'px'; tip.style.top = Math.max(pad, Math.min(innerHeight - h - pad, y)) + 'px';
  }
  const hideTip = () => { tip.hidden = true; };
  function tips(el, html) {
    for (const ev of ['pointerenter', 'focus', 'click']) el.addEventListener(ev, () => showTip(el, html));
    for (const ev of ['pointerleave', 'blur']) el.addEventListener(ev, e => { if (e.pointerType !== 'touch') hideTip(); });
  }

  function flower(box) { // draws your build into `box`, as big as fits
    const roots = s => game.perks.filter(p => p.slot === s && !p.requires), items = [];
    items.push({ root: true, perk: roots('body')[0], empty: 'Body slot: empty' });
    for (let i = 0; i < weaponSlots; i++) items.push({ root: true, perk: roots('weapon')[i], empty: 'Weapon slot: empty' });
    const order = { weapon: 0, move: 1, body: 2, fusion: 3, boost: 4, branch: 5, passive: 6 };
    for (const p of [...new Set(game.perks)].filter(p => p.requires || p.slot === 'passive' || p.slot === 'boost').sort((a, b) => order[a.slot] - order[b.slot])) items.push({ perk: p, parents: needs(p) });
    const cells = layoutFlower(items).map(c => ({ ...c, x: SQ3 * (c.q + c.r / 2), y: 1.5 * c.r }));
    const x0 = Math.min(...cells.map(c => c.x)) - SQ3 / 2, x1 = Math.max(...cells.map(c => c.x)) + SQ3 / 2, y0 = Math.min(...cells.map(c => c.y)) - 1, y1 = Math.max(...cells.map(c => c.y)) + 1;
    const W = box.clientWidth, H = box.clientHeight, size = Math.max(14, Math.min(46, W / (x1 - x0), H / (y1 - y0)));
    const ox = (W - (x1 - x0) * size) / 2 - x0 * size, oy = (H - (y1 - y0) * size) / 2 - y0 * size;
    box.replaceChildren(...cells.map(c => {
      const b = document.createElement('button'), p = c.perk, rank = p ? rankOf(p.id) : 0;
      b.type = 'button'; b.className = `hex ${p ? p.slot + (perkState(p) === 'offline' ? ' offline' : '') : 'empty'}${c.root ? ' root' : ''}`;
      Object.assign(b.style, { left: ox + c.x * size + 'px', top: oy + c.y * size + 'px', width: SQ3 * size * 0.96 + 'px', height: 2 * size * 0.96 + 'px', fontSize: size * 0.8 + 'px' });
      b.innerHTML = `<span>${p ? p.icon : '+'}</span>${rank > 1 ? `<i>${rank}</i>` : ''}`; b.setAttribute('aria-label', p ? `${p.name}. ${p.text}` : c.empty);
      tips(b, p ? describe(p) : `<b>${c.empty}</b><p>You will be offered one when you level up.</p>`);
      return b;
    }));
  }

  function tree(box) { // every perk; what you have is bright, what cannot be taken yet is dim
    const node = p => {
      const st = perkState(p), rank = rankOf(p.id), d = document.createElement('div');
      d.className = `node ${st}`; d.tabIndex = 0;
      d.innerHTML = `<b>${p.icon} ${p.name}</b>${p.ranks ? `<small class="rank">${'●'.repeat(rank)}${'○'.repeat(p.ranks - rank)}</small>` : ''}<p>${perkText(p)}</p>${p.requires ? `<div class="needs">${needList(p)}</div>` : ''}${opens(p)}${shutsOut(p)}`;
      return d;
    };
    const part = (title, note, rows) => { const s = document.createElement('section'), h = document.createElement('h3'); h.innerHTML = `${title} <small>${note}</small>`; const g = document.createElement('div'); g.className = 'nodes'; g.append(...rows.map(node)); s.append(h, g); return s; };
    const of = (slot, up) => perkRows.filter(p => p.slot === slot && !!p.requires === up && p.offer !== false);
    const forks = () => { // each pair of boosts face to face, with the two branches of each under it
      const s = part('Boosts', 'pick a side: the other one locks. Then pick one of its two branches', []), rows = perkRows.filter(p => p.slot === 'boost');
      const box = (cls, ...kids) => { const d = document.createElement('div'); d.className = cls; d.append(...kids); return d; }, or = () => box('or', 'OR');
      const side = p => { const [a, b] = perkRows.filter(q => q.slot === 'branch' && q.requires === p.id).map(node); return box('side', node(p), box('split', a, or(), b)); };
      s.lastChild.className = 'forks'; s.lastChild.append(...rows.filter((_, i) => i % 2 === 0).map(p => box('fork', side(p), or(), side(perkById[p.excludes[0]])))); return s;
    };
    box.replaceChildren(
      part('Weapons', `hold ${weaponSlots}`, of('weapon', false)), part('Bodies', 'hold 1', of('body', false)),
      part('Fusions', 'own one from each side and it can turn up', perkRows.filter(p => p.fuse)),
      part('Weapon upgrades', 'each works with any weapon it names', of('weapon', true)), part('Body upgrades', 'each belongs to one body', of('body', true)), part('Movement upgrades', 'each works with any ability it names', of('move', true)),
      forks(),
      part('Passives', 'hold as many as you like, but opposites shut each other out', perkRows.filter(p => p.slot === 'passive' && p.offer !== false)));
  }
  return { flower, tree, hideTip, stats: box => { box.innerHTML = statChips(); } };
}
