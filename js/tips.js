// First-run tips: one short line at a time, shown when it is useful and gone once you have done it. Rows live in data/tips.json:
//   when / done: names of conditions below; seconds: longest it stays; touch: wording for touch screens.
export function createTips({ rows, box, touch, conditions }) {
  const KEY = 'gobz:tut', read = () => (localStorage.getItem(KEY) === 'done' ? rows.map(r => r.id) : (localStorage.getItem(KEY) || '').split(',').filter(Boolean));
  let shown = new Set(read()), now = null, left = 0, rest = 0.6;
  const is = name => !!name && conditions[name]();
  const finish = row => { shown.add(row.id); localStorage.setItem(KEY, [...shown].join(',')); };
  return {
    get on() { return rows.some(r => !shown.has(r.id)); },
    set(on) { shown = new Set(on ? [] : rows.map(r => r.id)); localStorage.setItem(KEY, [...shown].join(',')); now = null; box.hidden = true; },
    get current() { return now?.id || null; },
    update(dt, playing) {
      box.hidden = !playing || !now; if (!playing) return;
      if (now) { left -= dt; if (left <= 0 || (left < now.full - 1.5 && is(now.done))) { finish(now); now = null; rest = 1; box.hidden = true; } return; }
      if ((rest -= dt) > 0) return;
      const row = rows.find(r => !shown.has(r.id) && is(r.when)); if (!row) return;
      if (is(row.done)) return finish(row); // already worked it out
      now = { ...row, full: row.seconds || 12 }; left = now.full; box.textContent = touch && row.touch || row.text; box.hidden = false;
    },
  };
}
