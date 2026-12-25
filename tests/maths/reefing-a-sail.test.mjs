import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('reefing-a-sail'), { BOATS, REEFS, RHO, G_ACC, KT } = page;
const cases = []; for (const boat of Object.keys(BOATS)) for (let reef = 0; reef < REEFS.length; reef++) for (let windKt = 4; windKt <= 45; windKt++) cases.push({ boat, reef, windKt });

test('the angle balances the two moments (found again by bisection)', () => {
  for (const c of cases) {
    const b = BOATS[c.boat], A = b.A * REEFS[c.reef].a, h = b.h * REEFS[c.reef].h, V = c.windKt * KT;
    const surplus = (th) => 0.5 * RHO * A * b.C * V * V * h * Math.cos(th) ** 2 - b.disp * G_ACC * b.GM * Math.sin(th);
    let lo = 0, hi = Math.PI / 2; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (surplus(mid) > 0) lo = mid; else hi = mid; }
    assert.ok(Math.abs(page.compute(c).theta - lo) < 1e-9, JSON.stringify(c));
  }
});

test('at the rail wind the boat has exactly the angle at which the rail goes under', () => {
  for (const b of Object.values(BOATS)) for (const r of REEFS) {
    const A = b.A * r.a, h = b.h * r.h;
    assert.ok(Math.abs(page.heelFor(b, A, h, page.railWind(b, A, h) * KT).theta * 180 / Math.PI - b.max) < 1e-9);
  }
});

test('the best sail size keeps the rail out of the water when any size can', () => {
  for (const c of cases.filter((k) => k.reef === 0)) {
    const all = REEFS.map((_, reef) => page.compute({ ...c, reef })), best = all[page.findReef(c)];
    const dry = all.filter((r) => r.thetaDeg <= r.thetaMax);
    assert.ok(dry.length, `no dry size for ${JSON.stringify(c)}`);
    assert.ok(best.thetaDeg <= best.thetaMax);
    for (const r of dry) assert.ok(Math.abs(best.thetaDeg - best.comf) <= Math.abs(r.thetaDeg - r.comf) + 1e-9);
  }
});
