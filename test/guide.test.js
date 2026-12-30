import test from 'node:test';
import assert from 'node:assert/strict';
import { guideline } from '../public/js/guide.js';

const W = 200, H = 150;
/** A page with ink wherever test(x, y) says. */
const page = f => Uint8Array.from({ length: W * H }, (_, i) => +f(i % W, Math.floor(i / W)));
const ring = (cx, cy, r) => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) < 1.5;

test('only the outer edge is kept, not the detail inside or stray specks', () => {
  const head = ring(100, 75, 50), eye = ring(85, 65, 9);
  const paths = guideline(page((x, y) => head(x, y) || eye(x, y) || (x > 5 && x < 9 && y > 5 && y < 9)), W, H);
  assert.equal(paths.length, 1);
  for (let i = 0; i < paths[0].length; i += 2) assert.ok(Math.abs(Math.hypot(paths[0][i] - 100, paths[0][i + 1] - 75) - 51) < 3);
});

test('a small break in the line does not lose the shape', () => {
  const head = ring(100, 75, 50);
  assert.equal(guideline(page((x, y) => head(x, y) && !(y < 40 && Math.abs(x - 100) < 3)), W, H).length, 1);
});

test('a shape running off the bottom has no line along the edge of the page', () => {
  const [p] = guideline(page((x, y) => ring(100, 140, 50)(x, y)), W, H);
  assert.ok(p.filter((_, i) => i % 2).every(y => y < H - 1));
});

test('an empty page gives nothing', () => assert.deepEqual(guideline(new Uint8Array(W * H), W, H), []));
