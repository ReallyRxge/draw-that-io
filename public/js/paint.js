// Turns drawing operations into pixels. Every brush depends only on the stroke's own points,
// so a stroke looks the same on every screen and after an undo.
import { W, H } from './board.js';

const mid = (a, b) => (a + b) / 2;
function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Walk the smoothed line from point number `from`, calling cb(x, y, speed) at even steps. */
function walk(p, from, done, step, cb, n = p.length / 2) {
  if (from === 0) { cb(p[0], p[1], 0); from = 1; }
  for (let i = from; i < n; i++) {
    const cx = p[2 * i - 2], cy = p[2 * i - 1], x = p[2 * i], y = p[2 * i + 1];
    const sx = i === 1 ? cx : mid(p[2 * i - 4], cx), sy = i === 1 ? cy : mid(p[2 * i - 3], cy);
    const ex = mid(cx, x), ey = mid(cy, y);
    const speed = Math.hypot(x - cx, y - cy);
    const steps = Math.max(1, Math.ceil((Math.hypot(cx - sx, cy - sy) + Math.hypot(ex - cx, ey - cy)) / step));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      cb(u * u * sx + 2 * u * t * cx + t * t * ex, u * u * sy + 2 * u * t * cy + t * t * ey, speed);
    }
  }
  if (done && n > 1) {
    const x = p[2 * n - 2], y = p[2 * n - 1], sx = mid(p[2 * n - 4], x), sy = mid(p[2 * n - 3], y);
    const steps = Math.max(1, Math.ceil(Math.hypot(x - sx, y - sy) / step));
    for (let s = 1; s <= steps; s++) cb(sx + (x - sx) * s / steps, sy + (y - sy) * s / steps, 0);
  }
}

const dot = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };

/** Draw part of a stroke. `st` carries brush state between parts. */
export function drawStroke(ctx, op, from, done, st) {
  const { b, w, p } = op;
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = b === 'eraser' ? '#ffffff' : op.c;
  ctx.lineCap = ctx.lineJoin = 'round';
  st.rng ??= seeded(p[0] * 7919 + p[1]);
  const { rng } = st;
  if (b === 'pen' || b === 'eraser' || b === 'highlighter') {
    if (b === 'highlighter') { ctx.globalAlpha = 0.4; ctx.globalCompositeOperation = 'multiply'; }
    ctx.lineWidth = w;
    const line = (first, last, end) => {
      ctx.beginPath();
      ctx.moveTo(st.x ?? p[0], st.y ?? p[1]);
      walk(p, first, end, 4, (x, y) => { ctx.lineTo(x, y); st.x = x; st.y = y; }, last);
      ctx.stroke();
    };
    const n = p.length / 2;
    if (n === 1 || (from === 0 && b !== 'highlighter')) { if (from === 0) dot(ctx, p[0], p[1], w / 2); }
    if (b === 'highlighter') { if (n > 1) line(0, n, true); } else {
      // One piece per point. Points arrive in different-sized batches on different screens, and
      // joining each batch into one line would shade the edges differently on each.
      for (let i = Math.max(1, from); i < n; i++) line(i, i + 1, false);
      if (done && n > 1) line(n, n, true);
    }
  } else if (b === 'paint') {
    // Slow strokes load up with paint, fast ones thin out.
    walk(p, from, done, Math.max(1, w / 16), (x, y, speed) => {
      const want = (w / 2) * Math.max(0.3, 1.1 - speed / 110);
      st.r = st.r === undefined ? w * 0.35 : st.r + (want - st.r) * 0.06;
      dot(ctx, x, y, st.r);
    });
  } else if (b === 'marker') {
    // A chisel tip held at 45 degrees: thick one way, thin the other.
    const nx = w * 0.36, ny = -w * 0.36;
    ctx.lineWidth = Math.max(2, w * 0.3);
    walk(p, from, done, 5, (x, y) => {
      const ox = st.x ?? x, oy = st.y ?? y;
      ctx.beginPath();
      ctx.moveTo(ox - nx, oy - ny); ctx.lineTo(ox + nx, oy + ny);
      ctx.lineTo(x + nx, y + ny); ctx.lineTo(x - nx, y - ny);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      st.x = x; st.y = y;
    });
  } else {
    const spray = b === 'spray';
    const radius = spray ? w * 0.85 : w / 2, count = spray ? 8 + w / 4 : 8 + w * 1.3;
    ctx.globalAlpha = spray ? 0.8 : 0.7;
    walk(p, from, done, Math.max(2, w / 5), (x, y) => {
      for (let i = 0; i < count; i++) {
        const a = rng() * 6.2832, r = radius * (spray ? rng() ** 0.7 : Math.sqrt(rng())), s = (spray ? 1.5 : 2) + rng() * 2;
        ctx.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, s, s);
      }
    });
  }
  ctx.restore();
}

function floodFill(ctx, x0, y0, colour) {
  const img = ctx.getImageData(0, 0, W, H), px = new Uint32Array(img.data.buffer), d = img.data;
  const at = (y0 * W + x0) * 4, r = d[at], g = d[at + 1], b = d[at + 2];
  const seen = new Uint8Array(W * H);
  const same = i => {
    if (seen[i]) return false;
    const v = px[i];
    return Math.abs((v & 255) - r) < 48 && Math.abs(((v >> 8) & 255) - g) < 48 && Math.abs(((v >> 16) & 255) - b) < 48;
  };
  const stack = [y0 * W + x0];
  while (stack.length) {
    const i = stack.pop();
    if (!same(i)) continue;
    const row = i - (i % W);
    let a = i, z = i;
    while (a > row && same(a - 1)) a--;
    while (z < row + W - 1 && same(z + 1)) z++;
    let up = false, down = false;
    for (let k = a; k <= z; k++) {
      seen[k] = 1;
      if (k >= W) { const s = same(k - W); if (s && !up) stack.push(k - W); up = s; }
      if (k < W * (H - 1)) { const s = same(k + W); if (s && !down) stack.push(k + W); down = s; }
    }
  }
  const n = parseInt(colour.slice(1), 16), c = (255 << 24 | (n & 255) << 16 | (n >> 8 & 255) << 8 | n >> 16) >>> 0;
  // Also paint a one pixel rim, so no pale halo is left where the fill meets a line's soft edge.
  for (let i = 0; i < seen.length; i++) {
    const x = i % W;
    if (seen[i] || (x && seen[i - 1]) || (x < W - 1 && seen[i + 1]) || seen[i - W] || seen[i + W]) px[i] = c;
  }
  ctx.putImageData(img, 0, 0);
}

const sheet = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
const EVERY = 10, KEEP = 4;

export class Painter {
  constructor(canvas) {
    canvas.width = W; canvas.height = H;
    this.view = canvas.getContext('2d');
    this.base = sheet();
    this.ctx = this.base.getContext('2d');
    this.saved = []; // pictures of earlier moments, so undo does not redraw everything
    this.reset({ ops: [], live: false });
  }

  blank() { this.ctx.fillStyle = '#ffffff'; this.ctx.fillRect(0, 0, W, H); }

  /** Draw a whole board from scratch, such as after joining. */
  reset(board) {
    this.saved = [];
    this.redraw(board);
  }

  redraw(board) {
    while (this.saved.length && this.saved.at(-1).n > board.ops.length) this.saved.pop();
    const snap = this.saved.at(-1);
    if (snap) this.ctx.drawImage(snap.pic, 0, 0); else this.blank();
    this.live = null;
    const first = snap?.n ?? 0;
    for (let i = first; i < board.ops.length; i++) this.op(board.ops[i], board.live && i === board.ops.length - 1);
    this.show();
  }

  op(op, live) {
    if (op.t === 'fill') floodFill(this.ctx, op.x, op.y, op.c);
    else if (op.t === 'clear') this.blank();
    else { this.live = { op, n: 0, st: {} }; this.extend(); if (!live) this.finish(); }
  }

  extend() {
    const l = this.live;
    // A see-through stroke must be drawn in one go, or its overlaps would show.
    if (l.op.b === 'highlighter') return;
    drawStroke(this.ctx, l.op, l.n, false, l.st);
    l.n = l.op.p.length / 2;
  }

  finish() {
    const l = this.live;
    if (!l) return;
    drawStroke(this.ctx, l.op, l.op.b === 'highlighter' ? 0 : l.n, true, l.st);
    this.live = null;
  }

  /** Follow one message that has just been applied to `board`. */
  follow(m, board) {
    if (m.k === 'pts') { if (this.live) this.extend(); return this.show(); }
    if (m.k === 'undo' || m.k === 'redo') return this.redraw(board);
    this.finish();
    if (m.k !== 'end') {
      const n = board.ops.length - 1;
      if (n && n % EVERY === 0 && this.saved.at(-1)?.n !== n) {
        const pic = this.saved.length >= KEEP ? this.saved.shift().pic : sheet();
        pic.getContext('2d').drawImage(this.base, 0, 0);
        this.saved.push({ n, pic });
      }
      this.op(board.ops.at(-1), board.live);
    }
    this.show();
  }

  show() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.view.drawImage(this.base, 0, 0);
      if (this.live?.op.b === 'highlighter') drawStroke(this.view, this.live.op, 0, true, {});
    });
  }

  colourAt(x, y) {
    const d = this.ctx.getImageData(Math.min(W - 1, Math.max(0, x)), Math.min(H - 1, Math.max(0, y)), 1, 1).data;
    return '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
  }
}
