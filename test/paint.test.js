import test from 'node:test';
import assert from 'node:assert/strict';
import { drawStroke } from '../public/js/paint.js';
import { BRUSHES } from '../public/js/board.js';

// Writes down every drawing command, so two ways of drawing the same stroke can be compared.
function recorder() {
  const log = [];
  const ctx = new Proxy({}, {
    get: (_, k) => (...a) => { if (k !== 'save' && k !== 'restore') log.push([k, ...a]); },
    set: () => true,
  });
  return { ctx, log };
}

test('a stroke looks the same however its points arrive', () => {
  const p = Array.from({ length: 24 }, (_, i) => [100 + i * 17, 200 + Math.round(Math.sin(i) * 40)]).flat();
  const draw = (b, stops) => {
    const { ctx, log } = recorder(), st = {};
    let from = 0;
    for (const n of stops) { drawStroke(ctx, { b, c: '#123456', w: 14, p: p.slice(0, n * 2) }, from, false, st); from = n; }
    drawStroke(ctx, { b, c: '#123456', w: 14, p }, from, true, st);
    return log;
  };
  // The highlighter is see-through, so it is always drawn in one go and never in pieces.
  for (const b of BRUSHES.filter(b => b !== 'highlighter')) {
    const each = draw(b, Array.from({ length: 24 }, (_, i) => i + 1));
    assert.deepEqual(draw(b, [1, 5, 6, 17, 24]), each, b + ' in batches');
    assert.deepEqual(draw(b, [24]), each, b + ' after a refresh');
  }
});
