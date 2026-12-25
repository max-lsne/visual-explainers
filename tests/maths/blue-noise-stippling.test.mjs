import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('blue-noise-stippling'), { S } = page;

test('every blue noise dot keeps the free zone of both dots of a pair', () => {
  for (const target of ['ramp', 'bulb', 'band']) for (const rmin of [0.013, 0.019, 0.028]) {
    Object.assign(S, { target, rmin });
    const dots = page.adaptive(page.mulberry32(5));
    assert.ok(dots.length > 150);
    for (let i = 0; i < dots.length; i++) for (let j = 0; j < i; j++) {
      const need = Math.max(page.rAt(dots[i].x, dots[i].y), page.rAt(dots[j].x, dots[j].y));
      assert.ok(Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y) >= need - 1e-12, `${target} ${rmin}: dots ${i} and ${j}`);
    }
  }
});

test('blue noise has a smaller tone error than plain random, for every picture and gap', () => {
  for (const target of ['ramp', 'bulb', 'band']) for (let rmin = 0.013; rmin < 0.0285; rmin += 0.001) for (let seed = 1; seed <= 4; seed++) {
    Object.assign(S, { target, rmin });
    const blue = page.adaptive(page.mulberry32(seed)), white = page.rejection(blue.length, page.mulberry32(seed * 3 + 11));
    assert.equal(white.length, blue.length);
    assert.ok(page.toneError(blue) < page.toneError(white), `${target} ${rmin.toFixed(3)} seed ${seed}: ${page.toneError(blue)} against ${page.toneError(white)}`);
  }
});

test('plain random puts the right part of its dots in the dark half of the ramp', () => {
  Object.assign(S, { target: 'ramp', rmin: 0.019 });
  let dark = 0, all = 0;
  for (let i = 0; i < 2000; i++) { const t = page.T((i + 0.5) / 2000, 0.5); all += t; if (i >= 1000) dark += t; }
  const dots = page.rejection(20000, page.mulberry32(3));
  assert.ok(Math.abs(dots.filter((p) => p.x >= 0.5).length / dots.length - dark / all) < 0.01);
});
