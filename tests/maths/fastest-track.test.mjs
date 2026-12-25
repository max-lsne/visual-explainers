import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('fastest-track'), { S, G } = page;
const places = []; for (let reach = 120; reach <= 420; reach += 10) for (let drop = 40; drop <= 220; drop += 10) places.push({ reach, drop });
const race = (p) => { Object.assign(S, p); page.rebuild(); return page.race(); };

test('the simulated times agree with the exact formulas to 0.003 seconds', () => {
  for (const { reach, drop } of places) {
    const { tracks, sims } = race({ reach, drop }), { a, thB } = tracks.cyc;
    assert.ok(Math.abs(a * (thB - Math.sin(thB)) - reach) < 1e-6 && Math.abs(a * (1 - Math.cos(thB)) - drop) < 1e-6, 'the cycloid must pass through B');
    const cycloid = thB * Math.sqrt(a / G), line = Math.sqrt(2 * (reach * reach + drop * drop) / (G * drop));
    assert.ok(Math.abs(sims.cyc.T - cycloid) < 0.003, `cycloid to ${reach}, ${drop}: ${sims.cyc.T} against ${cycloid}`);
    assert.ok(Math.abs(sims.line.T - line) < 0.003, `line to ${reach}, ${drop}: ${sims.line.T} against ${line}`);
  }
});

test('the time on the circle arc agrees with numerical integration', () => {
  for (const { reach, drop } of places) {
    // depth = R sin(u), ds = R du, so T = integral of sqrt(R / (2 g sin u)); u = v^2 removes the infinite start
    const R = (reach * reach + drop * drop) / (2 * reach), end = Math.sqrt(Math.atan2(drop, R - reach)), n = 4000;
    let T = 0; for (let i = 0; i < n; i++) { const v = end * (i + 0.5) / n; T += Math.sqrt(R / (2 * G * Math.sin(v * v))) * 2 * v * end / n; }
    const { sims } = race({ reach, drop });
    assert.ok(Math.abs(sims.arc.T - T) < 0.003, `arc to ${reach}, ${drop}: ${sims.arc.T} against ${T}`);
  }
});

test('the cycloid is first and the straight line is last, for every place of B', () => {
  for (const p of places) { const { order } = race(p); assert.equal(order.map((o) => o[0]).join(' '), 'cyc arc line', JSON.stringify(p)); }
});
