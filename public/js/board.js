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
      if (!add({ t: 'stroke', b: clean.b, c: clean.c, w: clean.w, p: [clean.x, clean.y] })) return null;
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
