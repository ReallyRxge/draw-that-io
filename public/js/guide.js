// Turns a line drawing into a guideline: just the outer edge of each main shape, with none of the detail inside.

/** Spread the marked cells outwards by r, or with on = 0, eat into them by r. */
function grow(m, w, h, r, on = 1) {
  for (let k = 0; k < r; k++) {
    const was = m.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (was[i] === on) continue;
      if ((x && was[i - 1] === on) || (x < w - 1 && was[i + 1] === on) || (y && was[i - w] === on) || (y < h - 1 && was[i + w] === on)) m[i] = on;
    }
  }
}

/** dark: w*h cells, 1 where the picture has ink. Returns closed or open paths, each a flat list of x, y. */
export function guideline(dark, w, h, gap = 3) {
  const ink = Uint8Array.from(dark);
  grow(ink, w, h, gap); // bridge small breaks in the lines
  // Whatever cannot be reached from the top or upper sides of the page is part of the subject.
  const solid = new Uint8Array(w * h).fill(1), todo = [];
  const visit = i => { if (solid[i] && !ink[i]) { solid[i] = 0; todo.push(i); } };
  for (let x = 0; x < w; x++) visit(x);
  for (let y = 0; y < h * 0.6; y++) { visit(y * w); visit(y * w + w - 1); }
  while (todo.length) {
    const i = todo.pop(), x = i % w;
    if (x) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }
  grow(solid, w, h, gap, 0);

  // Walk the edges between subject and page, keeping the subject on the right.
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? solid[y * w + x] : 0);
  const next = new Map(), id = (x, y) => y * (w + 1) + x;
  const link = (a, b) => { if (next.has(a)) next.get(a).push(b); else next.set(a, [b]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!at(x, y)) continue;
    if (!at(x, y - 1)) link(id(x, y), id(x + 1, y));
    if (!at(x + 1, y)) link(id(x + 1, y), id(x + 1, y + 1));
    if (!at(x, y + 1)) link(id(x + 1, y + 1), id(x, y + 1));
    if (!at(x - 1, y)) link(id(x, y + 1), id(x, y));
  }
  const paths = [];
  while (next.size) {
    const start = next.keys().next().value, loop = [];
    let p = start, area = 0;
    do {
      const outs = next.get(p), q = outs.pop();
      if (!outs.length) next.delete(p);
      const x = p % (w + 1), y = (p - x) / (w + 1), qx = q % (w + 1), qy = (q - qx) / (w + 1);
      area += x * qy - qx * y;
      loop.push([x, y]);
      p = q;
    } while (p !== start && next.has(p));
    if (area / 2 < w * h * 0.004) continue; // specks, and holes, which run the other way
    paths.push(...smooth(loop, w, h));
  }
  return paths;
}

/** Take the stair-steps out of a loop, and leave gaps where the subject runs off the page. */
function smooth(loop, w, h, reach = 5) {
  const n = loop.length, off = ([x, y]) => x < 2 || y < 2 || x > w - 2 || y > h - 2;
  const round = i => {
    let x = 0, y = 0;
    for (let k = -reach; k <= reach; k++) { const p = loop[(i + k + n) % n]; x += p[0]; y += p[1]; }
    return [x / (2 * reach + 1), y / (2 * reach + 1)];
  };
  const first = loop.findIndex(off), out = [];
  if (first < 0) { const p = []; for (let i = 0; i < n; i += 3) p.push(...round(i)); p.push(p[0], p[1]); return [p]; }
  let run = [];
  for (let k = 1; k <= n; k++) {
    const i = (first + k) % n;
    if (!off(loop[i])) { if (k % 3 === 0) run.push(...round(i)); continue; }
    if (run.length > 20) out.push(run);
    run = [];
  }
  return out;
}
