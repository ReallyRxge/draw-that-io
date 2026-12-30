// The drawer's side: brushes, colours, size, and turning finger or mouse movement into drawing messages.
import { W, H, MIN_SIZE, MAX_SIZE, applyDraw } from './board.js';
import { drawStroke } from './paint.js';
import { SHAPES, shapePoints } from './shapes.js';
import { setupMenu } from './menu.js';
import { showNote, hideNote, hideTip } from './tips.js';

const $ = id => document.getElementById(id);
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
// id, name, shortcut, what it does, icon
const TOOLS = [
  ['pen', 'Pen', 'P', 'Smooth, even line', '<path d="M4 20l1-5L16 4l4 4L9 19z"/>'],
  ['paint', 'Paintbrush', 'B', 'Thinner the faster you go', '<path d="M20 3l-9 10 2 2 8-11zM10 14c-4-1-3 4-7 5 3 3 9 2 9-3z"/>'],
  ['marker', 'Marker', 'M', 'Slanted tip, thick and thin', '<path d="M8 21v-8l2-3h4l2 3v8zM10 10V5l4-2v7"/>'],
  ['highlighter', 'Highlighter', 'H', 'See-through colour', '<path d="M9 13l7-9 4 4-9 7zM9 13l2 2-3 3H4zM3 22h18"/>'],
  ['crayon', 'Crayon', 'C', 'Rough and grainy', '<path d="M5 15L15 5l4 4L9 19zM5 15l-2 6 6-2M12 8l4 4"/>'],
  ['spray', 'Spray', 'S', 'Scattered dots', '<path d="M8 21V11q0-3 4-3t4 3v10zM10 8V5h4v3M6 3h.1M3 5h.1M6 7h.1M3 2h.1"/>'],
  ['eraser', 'Eraser', 'E', 'Rubs out your drawing', '<path d="M8 20l-5-5L14 4l7 7-9 9zM9 9l7 7M8 20h13"/>'],
  ['fill', 'Fill', 'F', 'Fills a closed shape', '<path d="M4 12l8-8 8 8-8 8zM12 4L9 1M4 12h16M21 16q3 5 0 5t0-5"/>'],
  ['line', 'Line', 'L', 'Drag to draw a straight line', '<path d="M5 19L19 5M5 19h.1M19 5h.1"/>'],
  ['rect', 'Rectangle', 'R', 'Drag out a box', '<path d="M4 6h16v12H4z"/>'],
  ['oval', 'Circle', 'O', 'Drag out a circle or oval', '<circle cx="12" cy="12" r="8"/>'],
  ['triangle', 'Triangle', 'T', 'Drag out a triangle', '<path d="M12 5l9 14H3z"/>'],
  ['picker', 'Colour picker', 'I', 'Copies a colour from the drawing', '<path d="M4 20l1-4 8-8 3 3-8 8zM12 7l5 5M15 9l3-5 2 2-4 4"/>'],
  ['undo', 'Undo', 'Ctrl+Z', 'Takes back the last thing', '<path d="M8 5L3 10l5 5M3 10h11q6 0 6 5t-6 5h-3"/>'],
  ['redo', 'Redo', 'Ctrl+Y', 'Puts it back', '<path d="M16 5l5 5-5 5M21 10H10q-6 0-6 5t6 5h3"/>'],
  ['clear', 'Clear', '', 'Wipes the whole drawing', '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>'],
];
// Tools that share a button. The button shows whichever was used last.
const GROUPS = { brush: { name: 'Brush', more: 'Hold for more brushes', tools: ['pen', 'paint', 'marker', 'highlighter', 'crayon', 'spray'] }, shape: { name: 'Shape', more: 'Hold for more shapes', tools: SHAPES } };
const BAR = ['brush', 'shape', 'eraser', 'fill', 'undo', 'redo', 'clear'];
const toolFor = id => TOOLS.find(t => t[0] === id);
const groupOf = id => Object.keys(GROUPS).find(g => GROUPS[g].tools.includes(id));
const COLOUR_NAMES = new Map([
  ['#000000', 'Black'], ['#5b5b66', 'Dark grey'], ['#a9a9b3', 'Light grey'], ['#ffffff', 'White'],
  ['#5a3218', 'Dark brown'], ['#96592c', 'Brown'], ['#c98d5a', 'Tan'], ['#f4c9a0', 'Peach'],
  ['#8c1220', 'Dark red'], ['#e5322d', 'Red'], ['#f5762b', 'Orange'], ['#ffb52e', 'Amber'],
  ['#ffe23d', 'Yellow'], ['#b9dc3a', 'Lime'], ['#3fae49', 'Green'], ['#1b6b3a', 'Dark green'],
  ['#0d7f86', 'Teal'], ['#38c0d0', 'Turquoise'], ['#9ad7f5', 'Light blue'], ['#3b8bea', 'Blue'],
  ['#1f3fae', 'Dark blue'], ['#6b3fc4', 'Purple'], ['#c05ad8', 'Violet'], ['#f583b0', 'Pink'],
]);
const COLOURS = [...COLOUR_NAMES.keys()];

const DONE = { undo: 'Undone', redo: 'Redone', clear: 'Drawing cleared' };

export function setupTools({ board, painter, canDraw, send }) {
  const canvas = $('canvas'), stage = $('stage'), cursor = $('cursor');
  const inGroup = { brush: 'pen', shape: 'line' };
  let tool = 'pen', before = 'pen', colour = '#000000', recent = [];
  // Each tool remembers its own size, so the eraser can stay big while the pen stays thin.
  const sizes = { pen: 26, paint: 45, marker: 45, highlighter: 60, crayon: 45, spray: 60, eraser: 62, shape: 26 };
  let stroke = null, batch = [], timer;

  const isShape = () => SHAPES.includes(tool), sized = () => (isShape() ? 'shape' : tool);
  const paints = () => sized() in sizes;
  const width = () => Math.round(MIN_SIZE + (MAX_SIZE - MIN_SIZE) * (sizes[sized()] / 100) ** 2);
  const preview = $('preview').getContext('2d');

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
  // A shape is only a preview until it is let go. Then it goes to everyone as one pen stroke.
  function showShape(e) {
    const [x, y] = where(e).map((v, i) => Math.min(i ? H : W, Math.max(0, v)));
    stroke.p = Math.hypot(x - stroke.x, y - stroke.y) < 6 ? null : shapePoints(tool, stroke.x, stroke.y, x, y, e.shiftKey);
    preview.clearRect(0, 0, W, H);
    if (stroke.p) drawStroke(preview, { b: 'pen', c: colour, w: width(), p: stroke.p }, 0, true, {});
  }
  function dropShape() {
    if (stroke?.shape) stroke = null;
    preview.clearRect(0, 0, W, H);
  }
  function finishShape() {
    const p = stroke.p;
    dropShape();
    if (!p || !canDraw()) return;
    for (const m of [{ k: 'start', b: 'pen', c: colour, w: width(), x: p[0], y: p[1] }, { k: 'pts', p: p.slice(2) }, { k: 'end' }]) {
      const clean = act(m);
      if (!clean) return;
      send({ t: 'd', ...clean });
    }
  }
  function finish() {
    if (!stroke) return;
    if (stroke.shape) return finishShape();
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
    return !!m;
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
    if (isShape()) {
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
      used();
      stroke = { id: e.pointerId, x, y, shape: true };
      return;
    }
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
    if (stroke.shape) return showShape(e);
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
  canvas.addEventListener('pointercancel', e => { if (stroke?.id === e.pointerId) dropShape(); });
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

  function setTool(id, about = toolFor(id)[3]) {
    const name = toolFor(id)[1];
    menu.close();
    if (id === 'undo' || id === 'redo' || id === 'clear') return showNote(once(id) ? DONE[id] : `Nothing to ${id}`);
    if (id === 'picker' && tool !== 'picker') before = tool === 'eraser' ? 'pen' : tool;
    finish();
    tool = id;
    if (groupOf(id)) inGroup[groupOf(id)] = id;
    showNote(name, about);
    draw();
  }
  function setColour(c) {
    finish();
    colour = c;
    if (tool === 'eraser') return setTool('pen'); // choosing a colour means they want to draw again
    draw();
  }
  // Colours that are not in the palette are kept handy once they have been used.
  function used() {
    if (COLOURS.includes(colour) || recent[0] === colour) return;
    recent = [colour, ...recent.filter(c => c !== colour)].slice(0, 4);
    draw();
  }

  const face = id => svg(toolFor(id)[4]);
  const button = id => { const [, name, key, about] = toolFor(id); return `type="button" data-tool="${id}" data-tip="${name}" data-about="${about}" data-key="${key}"`; };
  $('brushes').innerHTML = BAR.map(id => (GROUPS[id]
    ? `<button type="button" data-group="${id}" data-name="${GROUPS[id].name}" data-about="${GROUPS[id].more}" aria-haspopup="menu" aria-expanded="false"><i></i><span>${GROUPS[id].name}</span></button>`
    : `<button ${button(id)}><i>${face(id)}</i><span>${toolFor(id)[1]}</span></button>`)).join('');
  const menu = setupMenu({
    bar: $('brushes'),
    items: g => { hideNote(); return GROUPS[g].tools.map(id => `<button type="button" role="menuitemradio" data-tool="${id}">${face(id)}<span>${toolFor(id)[1]}</span></button>`).join(''); },
    current: g => inGroup[g],
    tap: g => { if (groupOf(tool) === g) return true; setTool(inGroup[g], GROUPS[g].more); },
    choose: id => setTool(id),
  });
  const swatch = c => `<button type="button" class="sw" data-c="${c}" style="--c:${c}" data-tip="${COLOUR_NAMES.get(c) || 'Your own colour'}" aria-label="${COLOUR_NAMES.get(c) || `Colour ${c}`}"></button>`;
  $('colours').insertAdjacentHTML('afterbegin', COLOURS.map(swatch).join(''));
  $('recents').insertAdjacentHTML('beforebegin', `<button ${button('picker')} aria-label="Colour picker">${face('picker')}</button>`);
  $('tools').addEventListener('click', e => {
    const b = e.target.closest('.sw, [data-tool]');
    if (b) b.dataset.tool ? setTool(b.dataset.tool) : setColour(b.dataset.c);
  });
  $('custom').addEventListener('input', e => setColour(e.target.value));
  $('size').addEventListener('input', e => { if (paints()) sizes[sized()] = +e.target.value; draw(); });

  function draw() {
    for (const b of $('tools').querySelectorAll('[data-tool]')) if (!DONE[b.dataset.tool]) b.setAttribute('aria-pressed', b.dataset.tool === tool);
    for (const b of $('brushes').querySelectorAll('[data-group]')) {
      const g = b.dataset.group, now = inGroup[g], name = toolFor(now)[1];
      b.setAttribute('aria-pressed', groupOf(tool) === g);
      b.setAttribute('aria-label', `${GROUPS[g].name}: ${name}`);
      b.dataset.tip = name;
      if (b.dataset.now !== now) { b.firstElementChild.innerHTML = face(now); b.dataset.now = now; }
    }
    const box = $('recents');
    if (box.dataset.r !== recent.join()) { box.innerHTML = recent.map(swatch).join(''); box.dataset.r = recent.join(); }
    for (const b of $('tools').querySelectorAll('.sw')) b.setAttribute('aria-pressed', b.dataset.c === colour && tool !== 'eraser');
    $('custom').value = colour;
    $('size').disabled = !paints();
    if (paints()) $('size').value = sizes[sized()];
    const dot = document.querySelector('.size i').style;
    dot.setProperty('--d', (paints() ? Math.max(3, width() * 34 / MAX_SIZE) : 20) + 'px');
    dot.setProperty('--c', tool === 'eraser' ? '#fff' : colour);
    document.body.classList.toggle('picking', tool === 'picker');
  }
  addEventListener('keydown', e => {
    if (!canDraw() || e.target.matches('input:not([type=range]), textarea')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); return setTool(k === 'y' || e.shiftKey ? 'redo' : 'undo'); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((k === '[' || k === ']') && paints()) { sizes[sized()] = Math.min(100, Math.max(0, sizes[sized()] + (k === ']' ? 6 : -6))); return draw(); }
    const t = TOOLS.find(t => t[2].toLowerCase() === k);
    if (t) setTool(t[0]);
  });
  draw();
  return { stop: () => { clearInterval(timer); dropShape(); menu.close(); stroke = null; batch = []; cursor.style.display = 'none'; hideNote(); if (!$('tools').offsetParent) hideTip(); } };
}
