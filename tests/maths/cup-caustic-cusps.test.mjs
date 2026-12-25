import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('cup-caustic'), { S } = page;

// A separate calculation, with none of the page's code. The light is at (d, 0) in a mirror of radius 1.
// It uses the mirror equation 1/s + 1/f = 2 / cos(i): s = distance from the light to the wall, i = angle to the normal,
// f = distance from the wall, along the reflected ray, to the point where the ray touches the bright curve.
function touch(d, a) {
  const P = [Math.cos(a), Math.sin(a)], s = Math.hypot(P[0] - d, P[1]), u = [(P[0] - d) / s, P[1] / s];
  const dot = u[0] * P[0] + u[1] * P[1], r = [u[0] - 2 * dot * P[0], u[1] - 2 * dot * P[1]], f = 1 / (2 / dot - 1 / s);
  return { x: P[0] + f * r[0], y: P[1] + f * r[1], r };
}

// The touching point moves along its ray. At a cusp it turns back.
function countCusps(d) {
  let cusps = 0, last = 0;
  for (let k = 0; k < 9001; k++) {
    const a = 2 * Math.PI * (k + 0.37) / 9000, p = touch(d, a - 1e-5), q = touch(d, a + 1e-5), here = touch(d, a);
    if (Math.hypot(here.x, here.y) > 30) { last = 0; continue; }        // the curve goes to infinity here and comes back
    const way = Math.sign((q.x - p.x) * here.r[0] + (q.y - p.y) * here.r[1]);
    if (last && way !== last) cusps++;
    last = way;
  }
  return cusps;
}

test('a light inside the cup gives four cusps, a light outside gives two', () => {
  for (const d of [0.15, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9]) assert.equal(countCusps(d), 4, `${d} R`);
  for (const d of [1.1, 1.5, 3, 6]) assert.equal(countCusps(d), 2, `${d} R`);
});

test('the page shows the number of cusps that this calculation counts', () => {
  S.mode = 'point';
  for (const dist of [15, 20, 30, 40, 60, 70, 80, 90, 110, 150, 300, 600]) { S.dist = dist; assert.equal(parseInt(page.kind().cusps, 10), countCusps(dist / 100), `distance ${dist / 100} R`); }
});

test('the page says "outside the mirror" when the mirror equation puts a cusp there', () => {
  // On the line through the light and the centre: s = 1 - d, so f = (1 - d) / (1 - 2d). The cusp is at x = 1 - f.
  // It is inside the circle when f is between 0 and 2, that is when d is at most 1/3.
  S.mode = 'point';
  for (const dist of [10, 20, 33, 34, 45, 60, 90]) {
    const d = dist / 100, f = (1 - d) / (1 - 2 * d), inside = f > 0 && f <= 2;
    S.dist = dist; assert.equal(/outside the mirror/.test(page.kind().cusps), !inside, `distance ${d} R`);
  }
});
