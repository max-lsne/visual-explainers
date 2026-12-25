import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('stone-arch'), arch = (t, fill = 0, rise = 100, line = 'min') => page.compute({ rise, t, fill, line });

// A separate calculation of the thinnest arch, with none of the page's code: 200 pieces in half of the arch, radius 1.
// The line crosses the joint at angle a at the distance  moment / (H cos a + V sin a)  from the centre line.
function thinnest({ rise, t, fill }) {
  const end = 2 * Math.atan(rise / 100), thick = t / 1000, n = 200, d = end / n, joints = [];
  const height = (a, r) => 1 - r * Math.cos(a), low = height(end, 1 + thick / 2), top = -thick / 2, earthTop = low + fill / 100 * (top - low);
  let V = 0, turn = 0;                                                            // weight, and weight times its distance from the top
  for (let j = 0; j <= n; j++) {
    if (j > 0) {
      const a = (j - 0.5) * d, w = thick * d + 0.9 * Math.max(0, height(a, 1 + thick / 2) - earthTop) * (1 + thick / 2) * Math.cos(a) * d;
      V += w; turn += w * Math.sin(a);
    }
    joints.push({ x: Math.sin(j * d), y: 1 - Math.cos(j * d), cos: Math.cos(j * d), V, turn });
  }
  const worst = (H, y0) => Math.max(...joints.map((q) => Math.abs(q.turn - q.x * q.V - H * (y0 - q.y)) / (H * q.cos + q.V * q.x)));
  // for one push H, close in on the best height y0; then try 400 pushes and look closer around the best one, three times
  const bestHeight = (H) => {
    let lo = -0.2, hi = 0.2;
    for (let i = 0; i < 40; i++) { const a = (2 * lo + hi) / 3, b = (lo + 2 * hi) / 3; if (worst(H, a) < worst(H, b)) hi = b; else lo = a; }
    return worst(H, (lo + hi) / 2);
  };
  let best = { v: Infinity }, from = 0, to = 4 * V;
  for (let round = 0; round < 3; round++) {
    const step = (to - from) / 400;
    for (let i = 1; i < 400; i++) { const v = bestHeight(from + i * step); if (v < best.v) best = { v, H: from + i * step }; }
    from = Math.max(0, best.H - 2 * step); to = best.H + 2 * step;
  }
  return 2 * best.v;
}

test('the thinnest bare half circle that stands is 0.1075 of the radius (Milankovitch, 1907)', () => {
  for (const t of [60, 107, 200]) assert.ok(Math.abs(arch(t).tmin / arch(t).arch.R - 0.1075) < 0.0002, String(arch(t).tmin / arch(t).arch.R));
  assert.equal(arch(107).stands, false); assert.equal(arch(108).stands, true);
});

test('the thinnest arch and the verdict agree with a separate calculation', () => {
  for (const s of [[100, 90, 0], [100, 100, 50], [100, 80, 75], [100, 60, 100], [80, 40, 100], [80, 60, 25], [70, 40, 25], [60, 120, 40], [50, 50, 0], [30, 60, 60]]) {
    const [rise, t, fill] = s, mine = thinnest({ rise, t, fill }), r = arch(t, fill, rise), theirs = r.tmin / r.arch.R;
    assert.ok(Math.abs(theirs - mine) < 0.0004, `height ${rise}, thickness ${t}, earth ${fill}: page ${theirs.toFixed(4)}, separate ${mine.toFixed(4)}`);
    assert.equal(r.stands, mine <= t / 1000);
  }
});

test('all three lines that the page draws stay inside the stone when the arch stands', () => {
  for (const [t, fill, rise] of [[120, 0, 100], [90, 80, 100], [100, 30, 70], [80, 0, 50]]) {
    const [min, seat, max] = ['min', 'seat', 'max'].map((line) => arch(t, fill, rise, line));
    for (const r of [min, seat, max]) assert.ok(r.stands && Math.max(...r.e.map(Math.abs)) <= r.arch.t / 2 + 1e-9);
    assert.ok(min.H < seat.H && seat.H < max.H);
  }
});

test('the page names the place where the line is nearest to the edge', () => {
  for (const [t, fill, rise] of [[90, 0, 100], [220, 0, 100], [90, 100, 100], [90, 0, 30], [60, 50, 60]]) {
    const r = arch(t, fill, rise), worst = Math.max(...r.e.map(Math.abs)), share = r.biteJ / (r.e.length - 1);
    assert.ok(Math.abs(r.e[r.biteJ]) >= 0.97 * worst);
    assert.equal(r.biteWhere, share < 0.2 ? 'top' : share > 0.8 ? 'base' : 'side', `height ${rise}`);
  }
  assert.equal(arch(90, 0, 30).biteWhere, 'base'); // a flat arch ends at 33 degrees, so "side" would be wrong there
});

test('the button adds enough earth to make the first arch stand', () => {
  assert.equal(arch(90).stands, false);
  const fill = page.packTarget({ rise: 100, t: 90, fill: 0, line: 'min' });
  assert.ok(fill > 0 && fill < 100 && arch(90, fill).gsf >= 1.3);
});
