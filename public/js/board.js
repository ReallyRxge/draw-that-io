// The drawing itself: an ordered list of operations, shared by server and browsers.
// Everyone applies the same messages in the same order, so everyone sees the same picture.
export const W = 1200, H = 900;
export const BRUSHES = ['pen', 'paint', 'marker', 'highlighter', 'crayon', 'spray', 'eraser'];
export const MIN_SIZE = 3, MAX_SIZE = 120;
const MAX_OPS = 3000, MAX_NUMBERS = 400000, MAX_BATCH = 2000;

export const newBoard = () => ({ ops: [], redo: [], live: false, numbers: 0 });

const isColour = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const coord = (v, max) => Math.round(Math.min(max, Math.max(0, v)));
const finite = v => typeof v === 'number' && Number.isFinite(v);

/** Apply one drawing message. Returns the cleaned message to pass on, or null if it was invalid or did nothing. */
export function applyDraw(board, m) {
  if (!m || typeof m !== 'object') return null;
  const add = op => {
    if (board.ops.length >= MAX_OPS) return false;
    board.ops.push(op);
    board.redo = [];
    return true;
  };
  switch (m.k) {
    case 'start': {
      if (!BRUSHES.includes(m.b) || !isColour(m.c) || !finite(m.w) || !finite(m.x) || !finite(m.y)) return null;
      if (board.numbers >= MAX_NUMBERS) return null;
      const clean = { k: 'start', b: m.b, c: m.c, w: Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(m.w))), x: coord(m.x, W), y: coord(m.y, H) };
      if (m.f === true && m.b === 'pen') clean.f = true; // a solid shape
      if (!add({ t: 'stroke', b: clean.b, c: clean.c, w: clean.w, ...(clean.f && { f: true }), p: [clean.x, clean.y] })) return null;
      board.live = true;
      board.numbers += 2;
      return clean;
    }
    case 'pts': {
      if (!board.live || !Array.isArray(m.p) || m.p.length < 2 || m.p.length % 2 || m.p.length > MAX_BATCH) return null;
      if (!m.p.every(finite) || board.numbers + m.p.length > MAX_NUMBERS) return null;
      const p = m.p.map((v, i) => coord(v, i % 2 ? H : W));
      board.ops.at(-1).p.push(...p);
      board.numbers += p.length;
      return { k: 'pts', p };
    }
    case 'end':
      if (!board.live) return null;
      board.live = false;
      return { k: 'end' };
    case 'fill': {
      if (!isColour(m.c) || !finite(m.x) || !finite(m.y)) return null;
      const clean = { k: 'fill', c: m.c, x: coord(m.x, W - 1), y: coord(m.y, H - 1) };
      board.live = false;
      return add({ t: 'fill', c: clean.c, x: clean.x, y: clean.y }) ? clean : null;
    }
    case 'edit': {
      // Move, resize, recolour or delete pieces already on the page. The pieces stay in the history, so undo can bring them back.
      const from = board.ops.findLastIndex(o => o.t === 'clear');
      const ok = i => Number.isInteger(i) && i > from && ['stroke', 'fill'].includes(board.ops[i]?.t) && board.ops[i].b !== 'eraser';
      if (!Array.isArray(m.ids) || !m.ids.length || m.ids.length > 100 || !m.ids.every(ok)) return null;
      const change = {};
      if (m.gone === true) change.gone = true;
      else if (m.c !== undefined) { if (!isColour(m.c)) return null; change.c = m.c; } else if (m.s !== undefined) {
        // Grow or shrink by s, with the spot x, y staying put.
        if (![m.s, m.x, m.y].every(finite) || m.s < 0.02 || m.s > 50 || m.s === 1) return null;
        change.s = Math.round(m.s * 1000) / 1000;
        change.x = Math.round(Math.max(-9 * W, Math.min(9 * W, m.x)));
        change.y = Math.round(Math.max(-9 * H, Math.min(9 * H, m.y)));
      } else {
        if (!finite(m.dx) || !finite(m.dy)) return null;
        change.dx = Math.round(Math.max(-W, Math.min(W, m.dx)));
        change.dy = Math.round(Math.max(-H, Math.min(H, m.dy)));
        if (!change.dx && !change.dy) return null;
      }
      const ids = [...new Set(m.ids)];
      board.live = false;
      return add({ t: 'edit', ids, ...change }) ? { k: 'edit', ids, ...change } : null;
    }
    case 'clear':
      if (!board.ops.length || board.ops.at(-1).t === 'clear') return null;
      board.live = false;
      return add({ t: 'clear' }) ? { k: 'clear' } : null;
    case 'undo':
      if (!board.ops.length) return null;
      board.live = false;
      board.redo.push(board.ops.pop());
      return { k: 'undo' };
    case 'redo':
      if (!board.redo.length) return null;
      board.live = false;
      board.ops.push(board.redo.pop());
      return { k: 'redo' };
  }
  return null;
}
