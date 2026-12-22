// Canvas-drawn sprites. Everything is a rough circle of radius r centred on (x, y).
// `d` is the facing direction vector, `t` is time in seconds.
const TAU = Math.PI * 2;
const dark = '#070b18';

function eyes(ctx, x, y, r, d, spread = 0.3, size = 0.13, fill = '#fff', pupil = dark) {
  for (const s of [-1, 1]) {
    const ex = x + d[0] * r * 0.25 - d[1] * s * r * spread, ey = y + d[1] * r * 0.25 + d[0] * s * r * spread - r * 0.08;
    ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(ex, ey, r * size, 0, TAU); ctx.fill();
    ctx.fillStyle = pupil; ctx.beginPath(); ctx.arc(ex + d[0] * r * size * 0.45, ey + d[1] * r * size * 0.45, r * size * 0.5, 0, TAU); ctx.fill();
  }
}

const SPRITES = {
  slime(ctx, x, y, r, d, t, c) { // wobbling blob
    const w = Math.sin(t * 5) * r * 0.06;
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y + r * 0.08, r * (1.02 + w / r), r * (0.9 - w / r), 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff55'; ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.4, r * 0.25, r * 0.14, -0.5, 0, TAU); ctx.fill();
    eyes(ctx, x, y, r, d);
  },
  bat(ctx, x, y, r, d, t, c) { // round body, flapping wings
    const f = Math.sin(t * 18) * 0.5;
    ctx.fillStyle = c;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * r * 0.4, y); ctx.quadraticCurveTo(x + s * r * 1.35, y - r * (0.9 + f), x + s * r * 1.15, y + r * (0.35 - f * 0.4)); ctx.quadraticCurveTo(x + s * r * 0.8, y + r * 0.1, x + s * r * 0.4, y + r * 0.4); ctx.fill(); }
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - r * 0.45, y - r * 0.45); ctx.lineTo(x - r * 0.3, y - r * 0.95); ctx.lineTo(x - r * 0.05, y - r * 0.55); ctx.moveTo(x + r * 0.45, y - r * 0.45); ctx.lineTo(x + r * 0.3, y - r * 0.95); ctx.lineTo(x + r * 0.05, y - r * 0.55); ctx.fill();
    eyes(ctx, x, y, r * 0.8, d, 0.3, 0.14, '#fef08a');
  },
  skull(ctx, x, y, r, d, t, c) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y - r * 0.1, r * 0.92, 0, TAU); ctx.fill();
    ctx.fillRect(x - r * 0.45, y + r * 0.45, r * 0.9, r * 0.5);
    ctx.fillStyle = dark;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * r * 0.36 + d[0] * r * 0.06, y - r * 0.15 + d[1] * r * 0.06, r * 0.24, 0, TAU); ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(x, y + r * 0.1); ctx.lineTo(x - r * 0.1, y + r * 0.3); ctx.lineTo(x + r * 0.1, y + r * 0.3); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, r * 0.07);
    for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(x + k * r * 0.22, y + r * 0.55); ctx.lineTo(x + k * r * 0.22, y + r * 0.92); ctx.stroke(); }
  },
  wraith(ctx, x, y, r, d, t, c) { // hooded ghost with a wavy tail
    ctx.globalAlpha *= 0.85; ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(x, y - r * 0.1, r * 0.9, Math.PI, 0);
    for (let k = 4; k >= 0; k--) ctx.lineTo(x - r * 0.9 + k * r * 0.45, y + r * 0.85 + Math.sin(t * 6 + k) * r * 0.12 * (k % 2 ? 1 : -1));
    ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.ellipse(x + d[0] * r * 0.1, y - r * 0.2 + d[1] * r * 0.1, r * 0.55, r * 0.4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f0abfc'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * r * 0.22 + d[0] * r * 0.12, y - r * 0.2 + d[1] * r * 0.1, r * 0.1, 0, TAU); ctx.fill(); }
  },
  imp(ctx, x, y, r, d, t, c) { // horned, angry
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y + r * 0.05, r * 0.88, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fde68a';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * r * 0.35, y - r * 0.6); ctx.lineTo(x + s * r * 0.75, y - r * 1.2); ctx.lineTo(x + s * r * 0.7, y - r * 0.5); ctx.fill(); }
    eyes(ctx, x, y, r, d, 0.3, 0.14, '#fef9c3', '#7f1d1d');
    ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1.5, r * 0.1);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * r * 0.55, y - r * 0.35); ctx.lineTo(x + s * r * 0.12, y - r * 0.15); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(x, y + r * 0.45, r * 0.25, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  },
  lurker(ctx, x, y, r, d, t, c, o) { // one big eye; closed while asleep
    ctx.fillStyle = c;
    for (let k = 0; k < 10; k++) { const a = k * TAU / 10 + 0.15; ctx.beginPath(); ctx.moveTo(x + Math.cos(a - 0.17) * r * 0.8, y + Math.sin(a - 0.17) * r * 0.8); ctx.lineTo(x + Math.cos(a) * r * 1.12, y + Math.sin(a) * r * 1.12); ctx.lineTo(x + Math.cos(a + 0.17) * r * 0.8, y + Math.sin(a + 0.17) * r * 0.8); ctx.fill(); }
    ctx.beginPath(); ctx.arc(x, y, r * 0.85, 0, TAU); ctx.fill();
    if (o.idle) { ctx.strokeStyle = dark; ctx.lineWidth = Math.max(2, r * 0.12); ctx.beginPath(); ctx.moveTo(x - r * 0.4, y); ctx.lineTo(x + r * 0.4, y); ctx.stroke(); return; }
    ctx.fillStyle = '#fef2f2'; ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, TAU); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(x + d[0] * r * 0.18, y + d[1] * r * 0.18, r * 0.22, 0, TAU); ctx.fill();
  },
  golem(ctx, x, y, r, d, t, c) { // rounded block, cracks
    const s = r * 0.88, k = r * 0.35;
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - s + k, y - s); ctx.arcTo(x + s, y - s, x + s, y + s, k); ctx.arcTo(x + s, y + s, x - s, y + s, k); ctx.arcTo(x - s, y + s, x - s, y - s, k); ctx.arcTo(x - s, y - s, x + s, y - s, k); ctx.fill();
    ctx.strokeStyle = '#0e7490'; ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.beginPath(); ctx.moveTo(x - s * 0.6, y - s); ctx.lineTo(x - s * 0.35, y - s * 0.5); ctx.lineTo(x - s * 0.55, y - s * 0.2); ctx.moveTo(x + s * 0.5, y + s); ctx.lineTo(x + s * 0.3, y + s * 0.55); ctx.stroke();
    ctx.fillStyle = '#0c4a6e'; for (const sg of [-1, 1]) ctx.fillRect(x + sg * r * 0.3 + d[0] * r * 0.1 - r * 0.12, y - r * 0.2 + d[1] * r * 0.1, r * 0.24, r * 0.16);
  },
  mite(ctx, x, y, r, d, t, c) { // beetle: legs and pincers
    ctx.strokeStyle = c; ctx.lineWidth = Math.max(1.5, r * 0.18);
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const o = (k - 1) * r * 0.6, w = Math.sin(t * 22 + k * 2 + s) * r * 0.2; ctx.beginPath(); ctx.moveTo(x - d[0] * o, y - d[1] * o); ctx.lineTo(x - d[0] * (o + w) - d[1] * s * r * 1.35, y - d[1] * (o + w) + d[0] * s * r * 1.35); ctx.stroke(); }
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, r * 1.05, r * 0.8, Math.atan2(d[1], d[0]), 0, TAU); ctx.fill();
    ctx.fillStyle = '#7f1d1d'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + d[0] * r * 0.55 - d[1] * s * r * 0.3, y + d[1] * r * 0.55 + d[0] * s * r * 0.3, r * 0.17, 0, TAU); ctx.fill(); }
  },
  spitter(ctx, x, y, r, d, t, c, o) { // fat toad with a round open mouth
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y + r * 0.1, r * 1.0, r * 0.88, 0, 0, TAU); ctx.fill();
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * r * 0.55, y - r * 0.68, r * 0.32, 0, TAU); ctx.fill(); }
    for (const s of [-1, 1]) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + s * r * 0.55, y - r * 0.7, r * 0.2, 0, TAU); ctx.fill(); ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(x + s * r * 0.55 + d[0] * r * 0.08, y - r * 0.7 + d[1] * r * 0.08, r * 0.1, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#713f12'; ctx.beginPath(); ctx.arc(x + d[0] * r * 0.35, y + r * 0.25 + d[1] * r * 0.2, r * (o.aim ? 0.42 : 0.2), 0, TAU); ctx.fill();
    if (o.aim) { ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(x + d[0] * r * 0.35, y + r * 0.25 + d[1] * r * 0.2, r * 0.24, 0, TAU); ctx.fill(); }
  },
  knight(ctx, x, y, r, d, t, c) { // helmet, slit, and a shield held out in front
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r * 0.88, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7f1d1d'; ctx.beginPath(); ctx.moveTo(x - d[0] * r * 0.2 - r * 0.12, y - r * 0.75); ctx.quadraticCurveTo(x - d[0] * r * 0.9, y - r * 1.5, x - d[0] * r * 1.1 - r * 0.1, y - r * 0.6); ctx.lineTo(x + r * 0.12, y - r * 0.8); ctx.fill(); // plume
    ctx.fillStyle = dark; ctx.fillRect(x - r * 0.5 + d[0] * r * 0.15, y - r * 0.28 + d[1] * r * 0.1, r, r * 0.2); ctx.fillRect(x - r * 0.07 + d[0] * r * 0.15, y - r * 0.28, r * 0.14, r * 0.75);
    ctx.fillStyle = '#ef4444'; for (const s of [-1, 1]) ctx.fillRect(x + s * r * 0.26 + d[0] * r * 0.15 - r * 0.08, y - r * 0.25 + d[1] * r * 0.1, r * 0.16, r * 0.13);
    const a = Math.atan2(d[1], d[0]); ctx.strokeStyle = '#60a5fa'; ctx.lineCap = 'round'; ctx.lineWidth = r * 0.32; ctx.beginPath(); ctx.arc(x, y, r * 1.2, a - 0.9, a + 0.9); ctx.stroke(); ctx.strokeStyle = '#eff6ff'; ctx.lineWidth = r * 0.08; ctx.stroke(); ctx.lineCap = 'butt';
  },
  mimic(ctx, x, y, r, d, t, c, o) { // a heart with teeth; the jaw opens once it wakes
    const gape = o.idle ? 0 : 0.35 + 0.2 * Math.sin(t * 18), heart = (dy, top) => {
      ctx.save(); ctx.beginPath(); ctx.rect(x - r * 2, top ? y - r * 2 : y, r * 4, r * 2); ctx.clip(); ctx.translate(0, dy); ctx.beginPath(); ctx.moveTo(x, y + r * 0.95);
      ctx.bezierCurveTo(x - r * 1.6, y - r * 0.1, x - r * 0.9, y - r * 1.25, x, y - r * 0.45); ctx.bezierCurveTo(x + r * 0.9, y - r * 1.25, x + r * 1.6, y - r * 0.1, x, y + r * 0.95); ctx.fill(); ctx.restore();
    };
    ctx.fillStyle = c; heart(0, false); heart(-gape * r, true);
    ctx.fillStyle = '#fff'; const n = 6; for (let k = 0; k < n; k++) { const tx = x + (k - (n - 1) / 2) * r * 0.28, h = r * (o.idle ? 0.12 : 0.26); ctx.beginPath(); ctx.moveTo(tx - r * 0.12, y - gape * r); ctx.lineTo(tx, y - gape * r + h); ctx.lineTo(tx + r * 0.12, y - gape * r); ctx.fill(); }
    if (!o.idle) eyes(ctx, x, y - r * 0.75, r, d, 0.35, 0.15, '#fef08a');
  },
  cinder(ctx, x, y, r, d, t, c) { // walking bomb with a burning fuse
    ctx.fillStyle = '#431407'; ctx.beginPath(); ctx.arc(x, y + r * 0.1, r * 0.85, 0, TAU); ctx.fill();
    ctx.fillStyle = c; ctx.globalAlpha *= 0.55 + 0.35 * Math.sin(t * 12); ctx.beginPath(); ctx.arc(x, y + r * 0.1, r * 0.6, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#fde68a'; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.beginPath(); ctx.moveTo(x, y - r * 0.7); ctx.quadraticCurveTo(x + r * 0.2, y - r * 1.2, x + r * 0.55, y - r * 1.1); ctx.stroke();
    ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(x + r * 0.6, y - r * 1.1, r * (0.2 + 0.08 * Math.sin(t * 25)), 0, TAU); ctx.fill();
    eyes(ctx, x, y, r, d, 0.3, 0.16, '#fff', '#7c2d12');
  },
  shaman(ctx, x, y, r, d, t, c) { // mask with a feather crown
    for (let k = -2; k <= 2; k++) { ctx.fillStyle = k % 2 ? '#fde047' : '#4ade80'; const a = -Math.PI / 2 + k * 0.38 + Math.sin(t * 3 + k) * 0.05; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 1.0, y + Math.sin(a) * r * 1.0, r * 0.4, r * 0.14, a, 0, TAU); ctx.fill(); }
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - r * 0.75, y - r * 0.6); ctx.lineTo(x + r * 0.75, y - r * 0.6); ctx.quadraticCurveTo(x + r * 0.8, y + r * 0.6, x, y + r); ctx.quadraticCurveTo(x - r * 0.8, y + r * 0.6, x - r * 0.75, y - r * 0.6); ctx.fill();
    ctx.fillStyle = '#fef9c3'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + s * r * 0.33 + d[0] * r * 0.06, y - r * 0.12 + d[1] * r * 0.06, r * 0.2, r * 0.12, s * 0.35, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1.5, r * 0.1); ctx.beginPath(); ctx.moveTo(x - r * 0.3, y + r * 0.45); for (let k = 1; k <= 4; k++) ctx.lineTo(x - r * 0.3 + k * r * 0.15, y + r * (k % 2 ? 0.58 : 0.45)); ctx.stroke();
  },
  slider(ctx, x, y, r, d, t, c, o) { // ice shard that points where it is going
    const j = o.aim ? Math.sin(t * 60) * r * 0.08 : 0, a = Math.atan2(d[1], d[0]);
    ctx.save(); ctx.translate(x + j, y); ctx.rotate(a);
    if (o.rushing) { ctx.fillStyle = '#e0f2fe66'; ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.7); ctx.lineTo(-r * 2.6, 0); ctx.lineTo(-r * 0.4, r * 0.7); ctx.fill(); }
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(r * 1.2, 0); ctx.lineTo(r * 0.1, -r * 0.8); ctx.lineTo(-r * 0.9, -r * 0.45); ctx.lineTo(-r * 0.65, 0); ctx.lineTo(-r * 0.9, r * 0.45); ctx.lineTo(r * 0.1, r * 0.8); ctx.fill();
    ctx.fillStyle = '#0e749066'; ctx.beginPath(); ctx.moveTo(r * 1.2, 0); ctx.lineTo(r * 0.1, r * 0.8); ctx.lineTo(-r * 0.9, r * 0.45); ctx.lineTo(-r * 0.65, 0); ctx.fill();
    ctx.fillStyle = o.aim || o.rushing ? '#ef4444' : dark; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.35, s * r * 0.24, r * 0.13, 0, TAU); ctx.fill(); }
    ctx.restore();
  },
};

export function drawEnemy(ctx, id, x, y, r, d, t, color, o = {}) {
  (SPRITES[id] || SPRITES.slime)(ctx, x, y, r, d, t, color, o);
}

export function drawCrown(ctx, x, y, w) { // marks a boss
  ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(x - w, y + w * 0.35);
  for (const [px, py] of [[-1.1, -0.6], [-0.5, -0.1], [0, -0.85], [0.5, -0.1], [1.1, -0.6], [1, 0.35]]) ctx.lineTo(x + px * w, y + py * w);
  ctx.fill(); ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(x, y + w * 0.05, w * 0.16, 0, TAU); ctx.fill();
}

// Extra graphics shown on enemies with a body ability, so specials are easy to spot.
export function drawBodyFx(ctx, body, x, y, r, d, t, e) {
  if (body === 'spiky') {
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = Math.max(1.5, r / 5);
    for (let k = 0; k < 10; k++) { const a = k * TAU / 10 + t * 0.5; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 1.0, y + Math.sin(a) * r * 1.0); ctx.lineTo(x + Math.cos(a) * r * 1.4, y + Math.sin(a) * r * 1.4); ctx.stroke(); }
  } else if (body === 'charger') {
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = Math.max(1.5, r / 6); ctx.globalAlpha *= e.straight >= 3 ? 1 : 0.5;
    for (let k = 1; k <= 3; k++) { const bx = x - d[0] * r * (0.9 + k * 0.45), by = y - d[1] * r * (0.9 + k * 0.45); ctx.beginPath(); ctx.moveTo(bx + d[1] * r * 0.5 + d[0] * r * 0.3, by - d[0] * r * 0.5 + d[1] * r * 0.3); ctx.lineTo(bx, by); ctx.lineTo(bx - d[1] * r * 0.5 + d[0] * r * 0.3, by + d[0] * r * 0.5 + d[1] * r * 0.3); ctx.stroke(); }
    ctx.globalAlpha = 1;
  } else if (body === 'blinker') {
    ctx.fillStyle = '#e9d5ff';
    for (let k = 0; k < 4; k++) { const a = t * 3 + k * 1.571, rr = r * (1.25 + 0.15 * Math.sin(t * 7 + k)); ctx.beginPath(); ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, r * 0.12, 0, TAU); ctx.fill(); }
  } else if (body === 'splitter') {
    ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1.5, r / 6);
    ctx.beginPath(); ctx.moveTo(x, y - r * 0.9); ctx.lineTo(x, y + r * 0.9); ctx.stroke();
    ctx.fillStyle = '#86efac'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(x + s * r * 1.15, y + Math.sin(t * 4 + s) * r * 0.2, r * 0.2, 0, TAU); ctx.fill(); }
  } else if (body === 'spectre') { // broken ring and two trailing wisps
    ctx.strokeStyle = '#a5f3fc'; ctx.lineWidth = Math.max(1.5, r / 7);
    for (let k = 0; k < 3; k++) { const a = t * 1.2 + k * TAU / 3; ctx.beginPath(); ctx.arc(x, y, r * 1.25, a, a + 1.1); ctx.stroke(); }
    ctx.fillStyle = '#a5f3fc'; for (const s of [1, 2]) { ctx.beginPath(); ctx.arc(x - d[0] * r * (1 + s * 0.45) + Math.sin(t * 5 + s) * r * 0.15, y - d[1] * r * (1 + s * 0.45), r * (0.26 - s * 0.07), 0, TAU); ctx.fill(); }
  } else if (body === 'balloon') { // stretched skin that breathes, with a knot and string
    const s = 1.3 + 0.08 * Math.sin(t * 4);
    ctx.fillStyle = '#f472b633'; ctx.strokeStyle = '#f472b6'; ctx.lineWidth = Math.max(1.5, r / 8);
    ctx.beginPath(); ctx.arc(x, y, r * s, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + r * s); ctx.quadraticCurveTo(x + r * 0.3 * Math.sin(t * 3), y + r * (s + 0.3), x, y + r * (s + 0.6)); ctx.stroke();
    ctx.fillStyle = '#ffffffaa'; ctx.beginPath(); ctx.ellipse(x - r * 0.55, y - r * 0.7, r * 0.24, r * 0.12, -0.7, 0, TAU); ctx.fill();
  } else if (body === 'tail') { // forked tongue; the tail itself is drawn in the world (or here on a card)
    ctx.strokeStyle = '#fb7185'; ctx.lineWidth = Math.max(1.5, r / 8);
    const tx = x + d[0] * r * 1.5, ty = y + d[1] * r * 1.5;
    ctx.beginPath(); ctx.moveTo(x + d[0] * r * 0.9, y + d[1] * r * 0.9); ctx.lineTo(tx, ty);
    for (const s of [-1, 1]) { ctx.moveTo(tx, ty); ctx.lineTo(tx + d[0] * r * 0.3 - d[1] * s * r * 0.25, ty + d[1] * r * 0.3 + d[0] * s * r * 0.25); } ctx.stroke();
    if (!e.trail) for (let k = 1; k <= 3; k++) { ctx.fillStyle = k % 2 ? '#4ade80' : '#f8fafc'; ctx.beginPath(); ctx.arc(x - d[0] * r * (0.6 + k * 0.5), y - d[1] * r * (0.6 + k * 0.5) + r * 0.3, r * (0.55 - k * 0.09), 0, TAU); ctx.fill(); }
  }
}
export const bodyParticle = { spiky: '#f8fafc', charger: '#fbbf24', blinker: '#e9d5ff', splitter: '#86efac', spectre: '#a5f3fc', balloon: '#f472b6', tail: '#fb7185' };

// A goblin head seen from above-front, facing a cardinal direction. `mouth` 0..1 is how open the jaw is.
export function drawGoblin(ctx, x, y, r, dir, skin, mouth, t, look = {}) {
  const ang = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[dir];
  const { ears = 'long', eyes = 1, hat = 'none', accent = '#facc15' } = look;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const flip = dir === 'left' ? -1 : 1; ctx.scale(1, flip); // keep the eye on top when facing left
  ctx.fillStyle = skin;
  if (ears === 'long') for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-r * 0.2, s * r * 0.55); ctx.lineTo(-r * 1.15, s * r * 1.1); ctx.lineTo(-r * 0.7, s * r * 0.2); ctx.fill(); } // swept back, pointed
  if (ears === 'round') for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(-r * 0.25, s * r * 0.95, r * 0.34, 0, TAU); ctx.fill(); }
  if (hat === 'horns') { ctx.fillStyle = accent; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(r * 0.05, s * r * 0.75); ctx.lineTo(r * 0.75, s * r * 1.3); ctx.lineTo(r * 0.45, s * r * 0.7); ctx.fill(); } ctx.fillStyle = skin; }
  const open = 0.12 + mouth * 0.85;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, open, TAU - open); ctx.closePath(); ctx.fill();
  if (hat === 'headband') { // a curved band round the back of the head, with a knot and two short tails
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, open, TAU - open); ctx.lineTo(0, 0); ctx.clip(); ctx.strokeStyle = accent; ctx.lineWidth = r * 0.26; ctx.beginPath(); ctx.ellipse(-r * 0.12, 0, r * 0.3, r * 1.05, 0, Math.PI / 2, Math.PI * 1.5); ctx.stroke(); ctx.restore();
    ctx.fillStyle = accent; const w = Math.sin(t * 8) * r * 0.12;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-r * 0.92, 0); ctx.quadraticCurveTo(-r * 1.2, s * r * 0.1 + w, -r * 1.5, s * r * 0.34 + w); ctx.lineTo(-r * 1.32, s * r * 0.04 + w); ctx.fill(); }
    ctx.beginPath(); ctx.arc(-r * 0.95, 0, r * 0.15, 0, TAU); ctx.fill();
  }
  if (hat === 'crown') { ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(-r * 0.15, 0, r * 0.6, Math.PI * 0.5, Math.PI * 1.5); ctx.fill(); }
  ctx.fillStyle = '#fff'; // fangs along the jaw edges
  for (const s of [-1, 1]) { const a = s * open; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98); ctx.lineTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62 - s * r * 0.12); ctx.lineTo(Math.cos(a - s * 0.3) * r * 0.9, Math.sin(a - s * 0.3) * r * 0.9); ctx.fill(); }
  const eye = (ex, ey, er) => { ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(r * ex, r * ey, r * er, 0, TAU); ctx.fill(); ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(r * (ex + 0.06), r * ey, r * er * 0.5, 0, TAU); ctx.fill(); };
  if (eyes === 1) eye(0.22, -0.5, 0.19);
  else if (eyes === 2) { eye(0.22, -0.5, 0.17); eye(0.22, 0.5, 0.17); }
  else { eye(0.2, -0.55, 0.14); eye(0.2, 0.55, 0.14); eye(0.5, 0, 0.14); }
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1.5, r / 7); ctx.beginPath(); ctx.moveTo(0, -r * 0.78); ctx.lineTo(r * 0.45, -r * 0.62); ctx.stroke(); // brow
  ctx.restore();
}

// Octopus: arms round the body that reach for the wall it leans on, or one long arm (`hold`, in pixels) gripping a wall further off.
export function drawTentacles(ctx, x, y, cell, color, t, lean, hold) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineCap = 'round';
  const arm = (tx, ty, w, wave) => {
    const dx = tx - x, dy = ty - y, n = Math.hypot(dx, dy) || 1, px = -dy / n, py = dx / n;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let i = 1; i <= 8; i++) { const k = i / 8, s = Math.sin(k * 6 - t * 7) * wave * Math.sin(k * Math.PI); ctx.lineTo(x + dx * k + px * s, y + dy * k + py * s); }
    ctx.lineWidth = w; ctx.stroke();
    ctx.fillStyle = '#fbcfe8'; for (let i = 2; i <= 7; i++) { const k = i / 8, s = Math.sin(k * 6 - t * 7) * wave * Math.sin(k * Math.PI); ctx.beginPath(); ctx.arc(x + dx * k + px * s, y + dy * k + py * s, w * 0.2, 0, TAU); ctx.fill(); }
  };
  const toWall = Math.atan2(lean[1], lean[0]), on = Math.hypot(...lean) > 0.08;
  for (let k = 0; k < 6; k++) {
    const a = on ? toWall + (k - 2.5) * 0.42 : k * TAU / 6 + Math.sin(t * 2 + k) * 0.2, len = cell * (on ? 0.62 - Math.abs(k - 2.5) * 0.03 : 0.55);
    arm(x + Math.cos(a) * len, y + Math.sin(a) * len, cell * 0.1, cell * 0.05);
  }
  if (hold) { arm(hold[0], hold[1], cell * 0.15, cell * 0.12); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(hold[0], hold[1], cell * 0.16, 0, TAU); ctx.fill(); }
  ctx.restore();
}
