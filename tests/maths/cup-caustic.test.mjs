import test from 'node:test';
import assert from 'node:assert/strict';
import { load, distanceToCurve } from '../load.mjs';

const page = load('cup-caustic'), { S } = page, TAU = 2 * Math.PI;
const curve = (f) => Array.from({ length: 7200 }, (_, i) => f(TAU * i / 7200));
const nephroid = curve((t) => ({ x: (3 * Math.cos(t) - Math.cos(3 * t)) / 4, y: (3 * Math.sin(t) - Math.sin(3 * t)) / 4 }));
const cardioid = curve((t) => ({ x: -(2 * Math.cos(t) - Math.cos(2 * t)) / 3, y: -(2 * Math.sin(t) - Math.sin(2 * t)) / 3 }));

function compare(points, known) {
  const real = points.filter(Boolean);
  assert.ok(real.length > 1100, 'most rays must give a point');
  for (const p of real) assert.ok(distanceToCurve(p, known) < 0.003, `(${p.x}, ${p.y})`);
  for (const k of known.filter((_, i) => i % 60 === 0)) assert.ok(Math.min(...real.map((p) => Math.hypot(p.x - k.x, p.y - k.y))) < 0.02, 'the whole curve must be there');
}

test('parallel light gives the nephroid', () => { Object.assign(S, { mode: 'parallel', aim: 0 }); compare(page.caustic(), nephroid); });
test('a light on the wall gives the cardioid', () => { Object.assign(S, { mode: 'point', aim: 0, dist: 100 }); compare(page.caustic(), cardioid); });
