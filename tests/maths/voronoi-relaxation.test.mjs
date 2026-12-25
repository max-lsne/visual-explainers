import test from 'node:test';
import assert from 'node:assert/strict';
import { load, random } from '../load.mjs';

const page = load('voronoi-relaxation'), { S } = page;
const starts = []; for (const shape of ['uniform', 'clustered', 'corner']) for (const n of [10, 80, 180]) starts.push({ shape, n, seed: n });
const cellsOf = (P) => P.map((_, i) => page.cellOf(i, P));

test('the cells fill the square once', () => {
  for (const { n, shape, seed } of starts) {
    const area = cellsOf(page.makeSites(n, shape, seed)).reduce((sum, c) => sum + page.centroidArea(c).area, 0);
    assert.ok(Math.abs(area - 1) < 1e-9, `${shape} ${n}: ${area}`);
  }
});

test('empty circle rule: a corner of a cell is as near to its own point as to any other point', () => {
  let inner = 0;
  for (const { n, shape, seed } of starts) {
    const P = page.makeSites(n, shape, seed);
    cellsOf(P).forEach((cell, i) => {
      for (const [x, y] of cell) {
        const all = P.map((p) => Math.hypot(p.x - x, p.y - y)).sort((a, b) => a - b), own = Math.hypot(P[i].x - x, P[i].y - y);
        assert.ok(own <= all[0] + 1e-9, `${shape} ${n}: another point lies inside the circle`);
        if (x > 1e-9 && x < 1 - 1e-9 && y > 1e-9 && y < 1 - 1e-9) { inner++; assert.ok(all[2] - all[0] < 1e-9, 'an inner corner has three nearest points'); }
      }
    });
  }
  assert.ok(inner > 1000);
});

test('each step lowers the energy: the mean squared distance to the nearest point', () => {
  // exact integral of |p - s|^2 over a polygon, as a fan of triangles from s
  const energy = (P) => cellsOf(P).reduce((sum, cell, i) => sum + cell.reduce((e, [x0, y0], k) => {
    const [x1, y1] = cell[(k + 1) % cell.length], ax = x0 - P[i].x, ay = y0 - P[i].y, bx = x1 - P[i].x, by = y1 - P[i].y;
    return e + (ax * by - ay * bx) / 12 * (ax * ax + ay * ay + ax * bx + ay * by + bx * bx + by * by);
  }, 0), 0);
  for (const start of starts.filter((s) => s.n < 180)) {
    Object.assign(S, start); page.reset();
    let last = energy(page.points()); const first = last;
    for (let k = 0; k < 40; k++) { page.step(); const now = energy(page.points()); assert.ok(now <= last + 1e-13, `${start.shape} ${start.n} step ${k + 1}`); last = now; }
    assert.ok(last < first * 0.9);
  }
});

test('the centre of a cell agrees with the mean of random places in it', () => {
  const rand = random(3), P = page.makeSites(12, 'uniform', 4), sum = P.map(() => [0, 0, 0]);
  for (let k = 0; k < 400000; k++) {
    const x = rand(), y = rand(); let near = 0;
    P.forEach((p, i) => { if (Math.hypot(p.x - x, p.y - y) < Math.hypot(P[near].x - x, P[near].y - y)) near = i; });
    sum[near][0] += x; sum[near][1] += y; sum[near][2]++;
  }
  P.forEach((_, i) => {
    const c = page.centroidArea(page.cellOf(i, P));
    assert.ok(Math.hypot(sum[i][0] / sum[i][2] - c.cx, sum[i][1] / sum[i][2] - c.cy) < 0.004);
    assert.ok(Math.abs(sum[i][2] / 400000 - c.area) < 0.003);
  });
});
