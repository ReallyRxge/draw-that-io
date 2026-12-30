// The drawer's side: brushes, colours, size, and turning finger or mouse movement into drawing messages.
import { W, H, MIN_SIZE, MAX_SIZE, applyDraw } from './board.js';

const $ = id => document.getElementById(id);
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const TOOLS = [
  ['pen', 'Pen', 'P', '<path d="M4 20l1-5L16 4l4 4L9 19z"/>'],
  ['paint', 'Paintbrush', 'B', '<path d="M20 3l-9 10 2 2 8-11zM10 14c-4-1-3 4-7 5 3 3 9 2 9-3z"/>'],
  ['marker', 'Marker', 'M', '<path d="M8 21v-8l2-3h4l2 3v8zM10 10V5l4-2v7"/>'],
  ['highlighter', 'Highlighter', 'H', '<path d="M9 13l7-9 4 4-9 7zM9 13l2 2-3 3H4zM3 22h18"/>'],
  ['crayon', 'Crayon', 'C', '<path d="M5 15L15 5l4 4L9 19zM5 15l-2 6 6-2M12 8l4 4"/>'],
  ['spray', 'Spray', 'S', '<path d="M8 21V11q0-3 4-3t4 3v10zM10 8V5h4v3M6 3h.1M3 5h.1M6 7h.1M3 2h.1"/>'],
  ['eraser', 'Eraser', 'E', '<path d="M8 20l-5-5L14 4l7 7-9 9zM9 9l7 7M8 20h13"/>'],
  ['fill', 'Fill with colour', 'F', '<path d="M4 12l8-8 8 8-8 8zM12 4L9 1M4 12h16M21 16q3 5 0 5t0-5"/>'],
  ['picker', 'Pick a colour from the drawing', 'I', '<path d="M4 20l1-4 8-8 3 3-8 8zM12 7l5 5M15 9l3-5 2 2-4 4"/>'],
  ['undo', 'Undo', 'Ctrl+Z', '<path d="M8 5L3 10l5 5M3 10h11q6 0 6 5t-6 5h-3"/>'],
  ['redo', 'Redo', 'Ctrl+Y', '<path d="M16 5l5 5-5 5M21 10H10q-6 0-6 5t6 5h3"/>'],
  ['clear', 'Clear the canvas', '', '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>'],
];
const COLOURS = ['#000000', '#5b5b66', '#a9a9b3', '#ffffff', '#5a3218', '#96592c', '#c98d5a', '#f4c9a0',
  '#8c1220', '#e5322d', '#f5762b', '#ffb52e', '#ffe23d', '#b9dc3a', '#3fae49', '#1b6b3a',
  '#0d7f86', '#38c0d0', '#9ad7f5', '#3b8bea', '#1f3fae', '#6b3fc4', '#c05ad8', '#f583b0'];

export function setupTools({ board, painter, canDraw, send }) {
  const canvas = $('canvas'), stage = $('stage'), cursor = $('cursor');
  let tool = 'pen', before = 'pen', colour = '#000000', recent = [];
  // Each tool remembers its own size, so the eraser can stay big while the pen stays thin.
  const sizes = { pen: 26, paint: 45, marker: 45, highlighter: 60, crayon: 45, spray: 60, eraser: 62 };
  let stroke = null, batch = [], timer;

  const paints = () => tool in sizes;
  const width = () => Math.round(MIN_SIZE + (MAX_SIZE - MIN_SIZE) * (sizes[tool] / 100) ** 2);

  function act(m) {
    const clean = applyDraw(board(), m);
    if (!clean) return false;
    painter.follow(clean, board());
    return clean;
  }
  function flush() {
    if (batch.length) send({ t: 'd', k: 'pts', p: batch });
    batch = [];
  }
  function finish() {
    if (!stroke) return;
    clearInterval(timer);
    flush();
    if (act({ k: 'end' })) send({ t: 'd', k: 'end' });
    stroke = null;
  }
  function once(k, extra) {
    if (!canDraw()) return;
    finish();
    const m = act({ k, ...extra });
    if (m) send({ t: 'd', ...m });
  }

  const where = e => {
    const r = canvas.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)];
  };
  canvas.addEventListener('pointerdown', e => {
    if (!canDraw() || stroke || e.button) return;
    e.preventDefault();
    const [x, y] = where(e);
    if (tool === 'picker') { setColour(painter.colourAt(x, y)); return setTool(before); }
    if (tool === 'fill') { used(); return once('fill', { c: colour, x, y }); }
    const m = act({ k: 'start', b: tool, c: colour, w: width(), x, y });
    if (!m) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
    if (tool !== 'eraser') used();
    stroke = { id: e.pointerId, x, y };
    send({ t: 'd', ...m });
    timer = setInterval(flush, 40);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') showCursor(e);
    if (!stroke || e.pointerId !== stroke.id) return;
    if (!canDraw()) return finish();
    const steps = e.getCoalescedEvents?.() || [], p = [];
    for (const s of steps.length ? steps : [e]) {
      const [x, y] = where(s);
      if (Math.hypot(x - stroke.x, y - stroke.y) < 3) continue;
      stroke.x = x; stroke.y = y;
      p.push(x, y);
    }
    const m = p.length && act({ k: 'pts', p });
    if (m) batch.push(...m.p);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, e => { if (stroke?.id === e.pointerId) finish(); });
  canvas.addEventListener('pointerleave', () => { cursor.style.display = 'none'; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  // Older iPhones scroll the page under a finger unless this is stopped too.
  canvas.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

  function showCursor(e) {
    const on = canDraw() && tool !== 'picker', r = stage.getBoundingClientRect();
    cursor.style.display = on ? 'block' : 'none';
    const d = Math.max(6, paints() ? width() * canvas.clientWidth / W * (tool === 'spray' ? 1.7 : 1) : 10);
    Object.assign(cursor.style, { left: e.clientX - r.left + 'px', top: e.clientY - r.top + 'px', width: d + 'px', height: d + 'px' });
  }

  function setTool(id) {
    if (id === 'undo' || id === 'redo' || id === 'clear') return once(id);
    if (id === 'picker' && tool !== 'picker') before = tool === 'eraser' ? 'pen' : tool;
    finish();
    tool = id;
    draw();
  }
  function setColour(c) {
    finish();
    colour = c;
    if (tool === 'eraser') tool = 'pen'; // choosing a colour means they want to draw again
    draw();
  }
  // Colours that are not in the palette are kept handy once they have been used.
  function used() {
    if (COLOURS.includes(colour) || recent[0] === colour) return;
    recent = [colour, ...recent.filter(c => c !== colour)].slice(0, 5);
    draw();
  }

  $('brushes').innerHTML = TOOLS.map(([id, name, key, d]) => `<button type="button" data-tool="${id}" title="${name}${key ? ` (${key})` : ''}" aria-label="${name}">${svg(d)}</button>`).join('');
  const swatch = c => `<button type="button" class="sw" data-c="${c}" style="--c:${c}" aria-label="Colour ${c}"></button>`;
  $('colours').innerHTML = COLOURS.map(swatch).join('');
  $('brushes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTool(b.dataset.tool); });
  $('tools').addEventListener('click', e => { const b = e.target.closest('.sw'); if (b) setColour(b.dataset.c); });
  $('custom').addEventListener('input', e => setColour(e.target.value));
  $('size').addEventListener('input', e => { if (paints()) sizes[tool] = +e.target.value; draw(); });

  function draw() {
    for (const b of $('brushes').children) if (!['undo', 'redo', 'clear'].includes(b.dataset.tool)) b.setAttribute('aria-pressed', b.dataset.tool === tool);
    const box = $('recent').lastElementChild;
    if (box.dataset.r !== recent.join()) { box.innerHTML = recent.map(swatch).join(''); box.dataset.r = recent.join(); }
    for (const b of document.querySelectorAll('.sw')) b.setAttribute('aria-pressed', b.dataset.c === colour && tool !== 'eraser');
    $('custom').value = colour;
    $('size').disabled = !paints();
    if (paints()) $('size').value = sizes[tool];
    const dot = document.querySelector('.size i').style;
    dot.setProperty('--d', (paints() ? Math.max(3, width() * 42 / MAX_SIZE) : 20) + 'px');
    dot.setProperty('--c', tool === 'eraser' ? '#fff' : colour);
    document.body.classList.toggle('picking', tool === 'picker');
  }
  addEventListener('keydown', e => {
    if (!canDraw() || e.target.matches('input:not([type=range]), textarea')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); return once(k === 'y' || e.shiftKey ? 'redo' : 'undo'); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((k === '[' || k === ']') && paints()) { sizes[tool] = Math.min(100, Math.max(0, sizes[tool] + (k === ']' ? 6 : -6))); return draw(); }
    const t = TOOLS.find(t => t[2].toLowerCase() === k);
    if (t) setTool(t[0]);
  });
  draw();
  return { stop: () => { clearInterval(timer); stroke = null; batch = []; cursor.style.display = 'none'; } };
}
