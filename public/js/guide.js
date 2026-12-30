// Turns a line drawing into lines to trace: the outer edge of each main shape, or a fuller version with the lines inside.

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
  return edges(solid, w, h, w * h * 0.004);
}

/** Walk round every marked area of at least `least` cells, keeping it on the right. */
function edges(solid, w, h, least) {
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
    if (area / 2 < least) continue; // specks, and holes, which run the other way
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

/** The fuller version: the middle of every line, and the edge of anything coloured in solid. */
export function details(dark, w, h, thick = 4) {
  const solid = Uint8Array.from(dark);
  grow(solid, w, h, thick, 0);
  grow(solid, w, h, thick);
  const near = solid.slice(), lines = Uint8Array.from(dark);
  grow(near, w, h, 3);
  for (let i = 0; i < lines.length; i++) if (near[i]) lines[i] = 0;
  thin(lines, w, h);
  grow(near, w, h, 4);
  return [...edges(solid, w, h, 40), ...strokes(lines, near, w, h)];
}

/** Wear lines down until they are one cell wide (Zhang and Suen's method). */
function thin(m, w, h) {
  for (let x = 0; x < w; x++) m[x] = m[(h - 1) * w + x] = 0;
  for (let y = 0; y < h; y++) m[y * w] = m[y * w + w - 1] = 0;
  let cells = [];
  m.forEach((v, i) => { if (v) cells.push(i); });
  for (let changed = true; changed;) {
    changed = false;
    for (const pass of [0, 1]) {
      const gone = cells.filter(i => {
        const n = [m[i - w], m[i - w + 1], m[i + 1], m[i + w + 1], m[i + w], m[i + w - 1], m[i - 1], m[i - w - 1]];
        let sum = 0, turns = 0;
        for (let k = 0; k < 8; k++) { sum += n[k]; if (!n[k] && n[(k + 1) % 8]) turns++; }
        if (sum < 2 || sum > 6 || turns !== 1) return false;
        return pass ? !(n[0] && n[2] && n[6]) && !(n[0] && n[4] && n[6]) : !(n[0] && n[2] && n[4]) && !(n[2] && n[4] && n[6]);
      });
      for (const i of gone) m[i] = 0;
      if (gone.length) { changed = true; cells = cells.filter(i => m[i]); }
    }
  }
}

/** Follow thinned lines from end to end. Short whiskers are dropped, and lone dots such as eyes become small rings.
 * Dots right beside something solid (marked in near) are only the tips of its corners, so they go too. */
function strokes(m, near, w, h, least = 9) {
  const out = [], left = Uint8Array.from(m), around = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1];
  const count = i => around.reduce((n, d) => n + m[i + d], 0);
  const follow = start => {
    const path = [start];
    left[start] = 0;
    for (let i = start; ;) {
      const d = around.find(d => left[i + d]);
      if (d === undefined) break;
      i += d;
      left[i] = 0;
      path.push(i);
    }
    return path;
  };
  const cells = [];
  m.forEach((v, i) => { if (v) cells.push(i); });
  // Start at loose ends, so a line is followed in one go, then take whatever loops are left.
  for (const start of [...cells.filter(i => count(i) < 2), ...cells]) {
    if (!left[start]) continue;
    const alone = count(start) < 2, path = follow(start), last = path.at(-1);
    if (path.length < least) {
      if (!alone || count(last) > 1 || near[start]) continue;
      const x = start % w, y = (start - x) / w;
      out.push(Array.from({ length: 9 }, (_, k) => [x + Math.cos(k * Math.PI / 4) * 3, y + Math.sin(k * Math.PI / 4) * 3]).flat());
      continue;
    }
    const pts = path.map(i => [i % w, Math.floor(i / w)]), line = [];
    for (let k = 0; k < pts.length; k += 2) {
      const part = pts.slice(Math.max(0, k - 2), k + 3);
      line.push(part.reduce((n, p) => n + p[0], 0) / part.length + 0.5, part.reduce((n, p) => n + p[1], 0) / part.length + 0.5);
    }
    if (path.length > 20 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 4) line.push(line[0], line[1]);
    out.push(line);
  }
  return out;
}
