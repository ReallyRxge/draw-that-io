import test from 'node:test';
import assert from 'node:assert/strict';
import { guideline, details } from '../public/js/guide.js';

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

test('the full guide keeps the lines inside, small dots and solid parts, each as one line', () => {
  const head = ring(100, 75, 50), eye = (x, y) => Math.hypot(x - 85, y - 65) < 3, mouth = (x, y) => y > 94 && y < 98 && x > 80 && x < 120, hat = (x, y) => y > 4 && y < 20 && x > 70 && x < 130;
  const paths = details(page((x, y) => head(x, y) || eye(x, y) || mouth(x, y) || hat(x, y)), W, H);
  const near = (x, y) => paths.some(p => p.some((v, i) => i % 2 === 0 && Math.hypot(v - x, p[i + 1] - y) < 5));
  for (const [x, y] of [[50, 75], [150, 75], [100, 125], [85, 65], [100, 96], [70, 12], [130, 12]]) assert.ok(near(x, y), `${x},${y}`);
  assert.ok(!near(100, 12), 'solid parts are only edged'); assert.ok(paths.length <= 6, paths.length + ' lines');
  assert.deepEqual(details(new Uint8Array(W * H), W, H), []);
});
