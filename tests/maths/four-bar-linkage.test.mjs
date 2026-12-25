import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('four-bar-linkage'), { S, K, O1, O2 } = page;
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const measure = (t, length) => { Object.assign(S, { t, runBU: length }); page.rebuild(); return page.result(); };

// The path of a pen in the middle, worked out by hand. The fixed points are at (-2, 0) and (2, 0), the short bar has the
// direction u = (cos a, sin a), and w = (2, 0) - u. The two long bars give |P + w| = |P - w| = 5.
// So P is at a right angle to w, and |P|^2 = 25 - |w|^2 = 20 + 4 cos a.
function byHand(a) {
  const k = Math.sqrt((20 + 4 * Math.cos(a)) / (5 - 4 * Math.cos(a)));
  return { x: k * Math.sin(a), y: k * (2 - Math.cos(a)) };
}

test('the pen is where the formula puts it, and no bar changes its length', () => {
  S.t = 0.5;
  for (let i = 0; i < 720; i++) {
    const a = 2 * Math.PI * i / 720, { C, D, P } = page.solve(a), known = byHand(a);
    assert.ok(Math.abs(P.x / K - known.x) < 1e-9 && Math.abs(P.y / K - known.y) < 1e-9, `${i / 2} degrees`);
    for (const [bar, length] of [[far(O1, C), 5], [far(O2, D), 5], [far(C, D), 2]]) assert.ok(Math.abs(bar / K - length) < 1e-9);
  }
});

test('the part that the page calls straight is at height 4, and its error agrees with the formula', () => {
  // by hand: a = 180 degrees gives (0, 4) and a = 90 degrees gives (2, 4)
  for (const length of [1, 2.6, 3.4, 3.6]) {
    const { flat, spread } = measure(0.5, length), ys = [];
    for (let i = 0; i <= 200000; i++) { const p = byHand(Math.PI * (0.5 + i / 400000)); if (p.x <= length / 2) ys.push(p.y); }
    const error = ys.reduce((a, y) => Math.max(a, y)) - ys.reduce((a, y) => Math.min(a, y));
    assert.ok(flat.every((p) => Math.abs(p.y / K - 4) < 0.02), 'every point must be near height 4');
    assert.ok(Math.abs(spread / K - error) < 0.0001, `length ${length}: page ${(spread / K).toFixed(4)}, formula ${error.toFixed(4)}`);
  }
});

test('the text is right: under 0.01 over 3.6 units, and a pen 2% off the middle is six times worse', () => {
  assert.ok(measure(0.5, 3.6).spread / K < 0.01);
  for (const t of [0.48, 0.52]) assert.ok(measure(t, 3.6).spread > 6 * measure(0.5, 3.6).spread);
  assert.ok(measure(0.5, 4).spread / K > 0.2, 'over 4 units the ends turn up');
});
