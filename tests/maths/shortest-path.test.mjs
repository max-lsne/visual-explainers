import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('shortest-path');
const scenes = [];
for (const scene of ['blocks', 'slabs', 'scatter']) for (let density = 2; density <= 9; density++) for (let seed = 1; seed <= 8; seed++) scenes.push({ scene, density, seed });

function build(s) { Object.assign(page.S, s, { start: { x: 0.08, y: 0.9 }, goal: { x: 0.92, y: 0.1 } }); page.rebuild(); }

test('the route has the length that Bellman-Ford finds', () => {
  let bends = 0;
  for (const s of scenes) {
    build(s);
    const { nodes, adj } = page.graph(), d = nodes.map((_, i) => (i === 0 ? 0 : Infinity));
    for (let round = 1; round < nodes.length; round++) adj.forEach((links, i) => links.forEach(({ to, w }) => { d[to] = Math.min(d[to], d[i] + w); }));
    const { path, length } = page.route();
    assert.ok(Math.abs(length - d[1]) < 1e-12, `${JSON.stringify(s)}: ${length} against ${d[1]}`);
    const walked = path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i].x, p.y - path[i].y), 0);
    assert.ok(Math.abs(walked - length) < 1e-12);
    bends += path.length - 2;
  }
  assert.ok(bends > scenes.length / 2, 'the scenes must contain routes that bend');
});

test('two points are linked exactly when the line between them crosses no block', () => {
  // an independent check: clip the line against each block (Liang-Barsky) and look at the length inside
  const inside = (p, q, block) => {
    const xs = block.map((v) => v.x), ys = block.map((v) => v.y);
    let from = 0, to = 1;
    for (const [d, lo, hi] of [[q.x - p.x, Math.min(...xs) - p.x, Math.max(...xs) - p.x], [q.y - p.y, Math.min(...ys) - p.y, Math.max(...ys) - p.y]]) {
      if (Math.abs(d) < 1e-15) { if (lo >= 0 || hi <= 0) return 0; continue; }
      from = Math.max(from, Math.min(lo / d, hi / d)); to = Math.min(to, Math.max(lo / d, hi / d));
    }
    return Math.max(0, to - from) * Math.hypot(q.x - p.x, q.y - p.y);
  };
  for (const s of scenes.filter((_, i) => i % 5 === 0)) {
    build(s);
    const { nodes, adj } = page.graph(), blocks = [];
    for (let i = 2; i < nodes.length; i += 4) blocks.push(nodes.slice(i, i + 4));
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const crossed = Math.max(...blocks.map((b) => inside(nodes[i], nodes[j], b)));
      if (crossed > 1e-12 && crossed < 1e-6) continue; // too close to call with rounding
      assert.equal(adj[i].some((l) => l.to === j), crossed < 1e-6, `${JSON.stringify(s)} points ${i} and ${j}`);
    }
  }
});
