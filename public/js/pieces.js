// The drawing as separate pieces that can be picked up: every stroke, shape and fill, with later edits applied.

/** The space a stroke takes up, as [left, top, right, bottom]. */
export function strokeBox({ b, w, p }) {
  const r = w * (b === 'spray' ? 0.85 : 0.5) + 2, box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) {
    box[0] = Math.min(box[0], p[i] - r); box[1] = Math.min(box[1], p[i + 1] - r);
    box[2] = Math.max(box[2], p[i] + r); box[3] = Math.max(box[3], p[i + 1] + r);
  }
  return box;
}
const touch = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/**
 * Work through the history and list what is on the page, bottom first. i is the piece's place in the history. A spot
 * x, y of the piece as first drawn is now at x * s + dx, y * s + dy. cuts are the eraser strokes that went over it, placed
 * the same way within the piece, so they travel and grow with it.
 */
export function pieces(ops) {
  let list = [];
  ops.forEach((op, i) => {
    if (op.t === 'clear') list = [];
    else if (op.t === 'edit') {
      const hit = p => op.ids.includes(p.i);
      if (op.gone) list = list.filter(p => !hit(p));
      else for (const p of list) if (hit(p)) change(p, op);
    } else if (op.b === 'eraser') {
      const box = strokeBox(op);
      for (const p of list) if (!p.box || touch(box, shift(p.box, p))) p.cuts.push({ op, s: 1 / p.s, dx: -p.dx / p.s, dy: -p.dy / p.s });
    } else list.push({ i, op, c: op.c, s: 1, dx: 0, dy: 0, cuts: [], box: op.t === 'stroke' ? strokeBox(op) : null });
  });
  return list;
}
function change(p, op) {
  if (op.c) p.c = op.c;
  else if (op.s) {
    if (p.s * op.s < 0.02 || p.s * op.s > 50) return;
    p.s *= op.s;
    p.dx = op.x + (p.dx - op.x) * op.s;
    p.dy = op.y + (p.dy - op.y) * op.s;
  } else { p.dx += op.dx; p.dy += op.dy; }
}
export const shift = (b, { s, dx, dy }) => [b[0] * s + dx, b[1] * s + dy, b[2] * s + dx, b[3] * s + dy];

/** How far a spot is from the middle of a stroke. */
function distance({ p }, x, y) {
  let best = Math.hypot(x - p[0], y - p[1]);
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], bx = p[i] - ax, by = p[i + 1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1)));
    best = Math.min(best, Math.hypot(x - ax - bx * t, y - ay - by * t));
  }
  return best;
}
/** Is the spot inside a stroke that joins up with itself? */
function inside({ p }, box, x, y) {
  const n = p.length, size = Math.hypot(box[2] - box[0], box[3] - box[1]);
  if (n < 6 || Math.hypot(p[0] - p[n - 2], p[1] - p[n - 1]) > size * 0.15) return false;
  let is = false;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) is = !is;
  }
  return is;
}

/** Which piece is at x, y? areaOf gives a fill's { runs, box }, and near is how far off a line a finger may be. */
export function pieceAt(list, areaOf, x, y, near) {
  let exact = null, close = null, gap = near, around = null, size = Infinity;
  for (const p of [...list].reverse()) {
    const px = (x - p.dx) / p.s, py = (y - p.dy) / p.s;
    if (p.cuts.some(c => distance(c.op, (px - c.dx) / c.s, (py - c.dy) / c.s) < c.op.w / 2)) continue;
    if (p.op.t === 'fill') {
      const { runs } = areaOf(p.op), row = Math.floor(py);
      for (let i = 0; !exact && i < runs.length; i += 3) if (runs[i] === row && px >= runs[i + 1] && px < runs[i + 1] + runs[i + 2]) exact = p;
      continue;
    }
    const within = inside(p.op, p.box, px, py);
    const d = within && p.op.f ? 0 : (distance(p.op, px, py) - p.op.w / 2) * p.s, area = (p.box[2] - p.box[0]) * (p.box[3] - p.box[1]) * p.s ** 2;
    if (d <= 0) exact ??= p;
    else if (d < gap) { close = p; gap = d; }
    if (area < size && within) { around = p; size = area; }
  }
  if (exact?.op.t === 'stroke') return exact;
  return close ?? exact ?? around;
}

/** A shape and the paint inside it belong together: find the rest of the set that piece p is in. */
export function family(list, areaOf, p) {
  const outlineOf = f => {
    const a = shift(areaOf(f.op).box, f);
    let best = null, size = Infinity;
    for (const s of list) {
      if (s.op.t !== 'stroke') continue;
      const b = shift(s.box, s), wide = b[2] - b[0], tall = b[3] - b[1], slack = s.op.w * s.s + 6;
      const fits = [a[0] - b[0], a[1] - b[1], b[2] - a[2], b[3] - a[3]].every((d, i) => d >= -2 && d <= slack + 0.12 * (i % 2 ? tall : wide));
      if (fits && wide * tall < size) { best = s; size = wide * tall; }
    }
    return best;
  };
  const outline = p.op.t === 'fill' ? outlineOf(p) : p;
  if (!outline) return [p];
  return list.filter(q => q === outline || (q.op.t === 'fill' && outlineOf(q) === outline));
}
