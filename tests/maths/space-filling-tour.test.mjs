import test from 'node:test';
import assert from 'node:assert/strict';
import { load, random } from '../load.mjs';

const page = load('space-filling-tour');

test('the Hilbert index is a round trip, and neighbours on the curve are neighbours in the grid', () => {
  const n = 64; let last = null;
  for (let d = 0; d < n * n; d++) {
    const [x, y] = page.d2xy(n, d);
    assert.equal(page.xy2d(n, x, y), d);
    if (last) assert.equal(Math.abs(x - last[0]) + Math.abs(y - last[1]), 1, `step ${d}`);
    last = [x, y];
  }
});

test('each tour visits every point once, and its length is the sum of its steps', () => {
  const rand = random(11);
  page.S.pts = Array.from({ length: 150 }, () => ({ u: rand(), v: rand() })); page.recompute();
  for (const kind of ['hilbert', 'row', 'scatter']) {
    const order = page.orders[kind];
    assert.deepEqual([...order].sort((a, b) => a - b), page.S.pts.map((_, i) => i));
    const sum = order.reduce((s, k, i) => { const a = page.S.pts[k], b = page.S.pts[order[(i + 1) % order.length]]; return s + Math.hypot(a.u - b.u, a.v - b.v); }, 0);
    assert.ok(Math.abs(sum - page.lens[kind]) < 1e-9);
  }
});

test('for 100 random points the tour along the curve is the shortest of the three', () => {
  const rand = random(12);
  for (let run = 0; run < 50; run++) {
    page.S.pts = Array.from({ length: 100 }, () => ({ u: rand(), v: rand() })); page.recompute();
    assert.ok(page.lens.hilbert < page.lens.row && page.lens.row < page.lens.scatter);
  }
});
