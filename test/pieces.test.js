import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDraw, newBoard } from '../public/js/board.js';
import { pieces, pieceAt, family } from '../public/js/pieces.js';
import { shapePoints } from '../public/js/shapes.js';

const B = '#000000';
function draw(b, kind, box, brush = 'pen', w = 10) {
  const [x, y, ...p] = shapePoints(kind, ...box);
  for (const m of [{ k: 'start', b: brush, c: B, w, x, y }, { k: 'pts', p }, { k: 'end' }]) assert.ok(applyDraw(b, m));
}
/** A made-up filled box, since working out a real one needs a canvas. */
const area = (x0, y0, x1, y1) => ({ box: [x0, y0, x1, y1], runs: Array.from({ length: y1 - y0 }, (_, i) => [y0 + i, x0, x1 - x0]).flat() });

test('pieces can be moved, recoloured and deleted, and undo takes each step back', () => {
  const b = newBoard();
  draw(b, 'rect', [100, 100, 300, 200]); draw(b, 'line', [500, 500, 700, 600]);
  assert.deepEqual(applyDraw(b, { k: 'edit', ids: [0], dx: 40.4, dy: -20, junk: 1 }), { k: 'edit', ids: [0], dx: 40, dy: -20 });
  applyDraw(b, { k: 'edit', ids: [0], dx: 10, dy: 0 });
  applyDraw(b, { k: 'edit', ids: [0], c: '#ff0000' });
  applyDraw(b, { k: 'edit', ids: [1], gone: true });
  const [only, ...rest] = pieces(b.ops);
  assert.equal(rest.length, 0);
  assert.deepEqual([only.dx, only.dy, only.c], [50, -20, '#ff0000']);
  for (let i = 0; i < 4; i++) applyDraw(b, { k: 'undo' });
  assert.deepEqual(pieces(b.ops).map(p => [p.dx, p.dy, p.c]), [[0, 0, B], [0, 0, B]]);
});

test('edits that make no sense are refused', () => {
  const b = newBoard();
  draw(b, 'line', [0, 0, 100, 100]); draw(b, 'line', [0, 50, 100, 50], 'eraser');
  for (const m of [{ ids: [] }, { ids: 'x', gone: true }, { ids: [5], gone: true }, { ids: [-1], gone: true }, { ids: [1], gone: true }, { ids: [0.5], gone: true },
    { ids: [0], dx: 0, dy: 0 }, { ids: [0], dx: NaN, dy: 1 }, { ids: [0], c: 'red' }, { ids: [0], c: null },
    { ids: [0], s: 0, x: 0, y: 0 }, { ids: [0], s: -2, x: 0, y: 0 }, { ids: [0], s: 2, x: 0 }, { ids: [0], s: 1, x: 0, y: 0 }, { ids: [0], s: 99, x: 0, y: 0 }]) assert.equal(applyDraw(b, { k: 'edit', ...m }), null, JSON.stringify(m));
  applyDraw(b, { k: 'clear' });
  assert.equal(applyDraw(b, { k: 'edit', ids: [0], gone: true }), null);
  assert.equal(b.ops.length, 3);
});

test('rubbed-out parts travel with the piece and cannot be picked', () => {
  const b = newBoard();
  draw(b, 'line', [100, 100, 500, 100]); draw(b, 'line', [300, 50, 300, 150], 'eraser', 40);
  applyDraw(b, { k: 'edit', ids: [0], dx: 0, dy: 200 });
  const list = pieces(b.ops), at = (x, y) => pieceAt(list, null, x, y, 12)?.i;
  assert.equal(at(150, 300), 0); assert.equal(at(300, 300), undefined); assert.equal(at(150, 100), undefined);
});

test('a tap finds the right piece: the line, near the line, the paint, or an empty shape', () => {
  const b = newBoard();
  draw(b, 'rect', [100, 100, 500, 400]); applyDraw(b, { k: 'fill', c: B, x: 200, y: 200 }); draw(b, 'oval', [700, 100, 900, 300]);
  const list = pieces(b.ops), at = (x, y) => pieceAt(list, () => area(105, 105, 495, 395), x, y, 12)?.i;
  assert.equal(at(100, 250), 0); assert.equal(at(90, 250), 0); assert.equal(at(300, 250), 1); assert.equal(at(800, 200), 2); assert.equal(at(600, 600), undefined);
});

test('paint belongs to the shape around it, not to a bigger one', () => {
  const b = newBoard();
  draw(b, 'rect', [100, 100, 700, 600]); draw(b, 'rect', [300, 300, 400, 500]);
  applyDraw(b, { k: 'fill', c: B, x: 350, y: 400 }); applyDraw(b, { k: 'fill', c: B, x: 150, y: 150 }); applyDraw(b, { k: 'fill', c: B, x: 5, y: 5 });
  const boxes = new Map([[2, area(305, 305, 395, 495)], [3, area(105, 105, 695, 595)], [4, area(0, 0, 1200, 900)]]);
  const list = pieces(b.ops), of = op => boxes.get(b.ops.indexOf(op)), set = i => family(list, of, list[i]).map(p => p.i);
  assert.deepEqual(set(0), [0, 3]); assert.deepEqual(set(3), [0, 3]); assert.deepEqual(set(1), [1, 2]); assert.deepEqual(set(2), [1, 2]); assert.deepEqual(set(4), [4]);
});

test('a shape can be solid, but nothing else can, and then a tap anywhere inside finds it', () => {
  const b = newBoard(), start = { k: 'start', b: 'pen', c: B, w: 10, x: 1, y: 1 };
  assert.equal(applyDraw(b, { ...start, f: true }).f, true); assert.equal(b.ops[0].f, true);
  for (const m of [start, { ...start, f: 'yes' }, { ...start, b: 'crayon', f: true }]) assert.ok(!('f' in applyDraw(b, m)));
  const one = newBoard();
  draw(one, 'rect', [100, 100, 500, 400]); draw(one, 'rect', [200, 200, 300, 300]);
  one.ops[0].f = true;
  assert.equal(pieceAt(pieces(one.ops), null, 450, 350, 12).i, 0);
});

test('resizing keeps the chosen corner still, and moves, taps, paint and rubbed-out parts follow', () => {
  const b = newBoard(), of = () => area(105, 105, 295, 195);
  draw(b, 'rect', [100, 100, 300, 200]); applyDraw(b, { k: 'fill', c: B, x: 150, y: 150 }); draw(b, 'line', [200, 50, 200, 250], 'eraser', 20);
  assert.deepEqual(applyDraw(b, { k: 'edit', ids: [0, 1], s: 2.00004, x: 100, y: 100 }), { k: 'edit', ids: [0, 1], s: 2, x: 100, y: 100 });
  applyDraw(b, { k: 'edit', ids: [0, 1], dx: 10, dy: 0 });
  let list = pieces(b.ops);
  const at = (x, y) => pieceAt(list, of, x, y, 12)?.i;
  assert.deepEqual([list[0].s, list[0].dx, list[0].dy], [2, -90, -100]);
  assert.equal(at(110, 200), 0); assert.equal(at(510, 200), 0); assert.equal(at(200, 200), 1);
  assert.equal(at(325, 200), undefined, 'rubbed out, twice as wide'); assert.equal(at(335, 200), 1);
  assert.deepEqual(family(list, of, list[1]).map(p => p.i), [0, 1]);
  draw(b, 'line', [450, 50, 450, 350], 'eraser', 20); applyDraw(b, { k: 'edit', ids: [0, 1], s: 0.5, x: 110, y: 100 });
  list = pieces(b.ops);
  assert.equal(at(280, 150), undefined, 'rubbed out after resizing'); assert.equal(at(290, 150), 1); assert.equal(at(210, 150), undefined);
});
