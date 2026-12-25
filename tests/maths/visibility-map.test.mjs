import test from 'node:test';
import assert from 'node:assert/strict';
import { load, random } from '../load.mjs';

const page = load('visibility-map');

// true if the open line p-q meets the wall a-b
function blocks(p, q, { a, b }) {
  const side = (o, u, v) => (u.x - o.x) * (v.y - o.y) - (u.y - o.y) * (v.x - o.x);
  return side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0;
}

for (const scene of ['pillars', 'shards', 'warren']) {
  test(`${scene}: the visible area agrees with a line-of-sight test on 62,500 points`, () => {
    const rand = random(7), N = 250;
    for (let seed = 1; seed <= 24; seed++) {
      Object.assign(page.S, { scene, seed }); page.buildScene();
      let eye; do eye = { x: rand(), y: rand() }; while (!page.freeSpace(eye));
      let seen = 0;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const p = { x: (i + 0.5) / N, y: (j + 0.5) / N };
        if (!page.walls().some((w) => blocks(eye, p, w))) seen++;
      }
      const sampled = seen / (N * N), computed = page.area(page.visibility(eye));
      assert.ok(Math.abs(sampled - computed) < 0.002, `seed ${seed}: sampled ${sampled.toFixed(4)}, computed ${computed.toFixed(4)}`);
    }
  });
}
