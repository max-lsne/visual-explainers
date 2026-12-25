import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('harmonograph'), { S } = page;

test('with speeds 2 and 3 the figure repeats after one period, smaller by the friction', () => {
  Object.assign(S, { fx: 2, fy: 3, phase: 40 });
  for (const decay of [4, 28, 100]) {
    S.decay = decay; const T = 2 * Math.PI, shrink = Math.exp(-page.dVal() * T);
    for (let t = 0; t < 20; t += 0.37) {
      const a = page.pos(t), b = page.pos(t + T);
      assert.ok(Math.hypot(b.x - shrink * a.x, b.y - shrink * a.y) < 1e-12);
    }
  }
});

test('the whole drawing fits on the sheet and on the canvas', () => {
  const { PAPER: p, SC, size: [w, h] } = page;
  assert.ok(p.L >= 0 && p.T >= 0 && p.L + p.SIDE <= w && p.T + p.SIDE <= h);
  assert.ok(2 * SC <= p.SIDE);
});

test('the nearest simple ratio is the best one with numbers up to 5', () => {
  for (let r = 0.25; r <= 4; r += 0.013) {
    let best = Infinity; for (let p = 1; p <= 5; p++) for (let q = 1; q <= 5; q++) best = Math.min(best, Math.abs(r - p / q));
    const found = page.bestRatio(r);
    assert.ok(Math.abs(Math.abs(r - found.p / found.q) - best) < 1e-9);
  }
});
