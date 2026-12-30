import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES, shapePoints } from '../public/js/shapes.js';
import { applyDraw, newBoard } from '../public/js/board.js';

test('lines go where they are dragged, and nearly level ones are made level', () => {
  assert.deepEqual(shapePoints('line', 100, 100, 400, 300), [100, 100, 400, 300]);
  const [, y0, , y1] = shapePoints('line', 100, 100, 600, 112);
  assert.equal(y0, y1);
  const [x0, , x1] = shapePoints('line', 100, 100, 108, 600);
  assert.equal(x0, x1);
  assert.deepEqual(shapePoints('line', 0, 0, 100, 80, true), [0, 0, 91, 91]);
});

test('shapes close up, stay in the dragged box, and Shift makes them even', () => {
  for (const kind of ['rect', 'oval', 'triangle']) {
    for (const [x1, y1] of [[500, 300], [20, 30]]) {
      const p = shapePoints(kind, 200, 150, x1, y1), xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2);
      assert.deepEqual(p.slice(0, 2), p.slice(-2), kind + ' is closed');
      assert.deepEqual([Math.min(...xs), Math.max(...xs)], [Math.min(200, x1), Math.max(200, x1)]);
      assert.deepEqual([Math.min(...ys), Math.max(...ys)], [Math.min(150, y1), Math.max(150, y1)]);
    }
    const e = shapePoints(kind, 0, 0, 300, 100, true);
    assert.equal(Math.max(...e.filter((_, i) => i % 2 === 0)), 100);
  }
});

test('every shape is an ordinary stroke that one undo removes', () => {
  for (const kind of SHAPES) {
    const b = newBoard(), [x, y, ...p] = shapePoints(kind, 10, 10, 1190, 890);
    for (const m of [{ k: 'start', b: 'pen', c: '#000000', w: 9, x, y }, { k: 'pts', p }, { k: 'end' }]) assert.ok(applyDraw(b, m));
    assert.ok(applyDraw(b, { k: 'undo' })); assert.equal(b.ops.length, 0);
  }
});
