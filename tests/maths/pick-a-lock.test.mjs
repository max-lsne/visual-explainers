import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../load.mjs';

const page = load('pick-a-lock'), { state, sim } = page;
const locks = []; for (let pins = 3; pins <= 6; pins++) for (let seed = 1; seed <= 50; seed++) locks.push({ pins, seed });
function cut(lock) { Object.assign(state, { tol: 55, security: 0 }, lock); page.cutLock(); page.relock(); return page.lock(); }

test('plain pins set one at a time, from the hole that is furthest off line, and the last one opens the lock', () => {
  for (const lock of locks) {
    const { dir } = cut(lock), left = new Set(dir.keys());
    while (left.size) {
      assert.notEqual(sim.mode, 'open', 'a lock with a free pin must not open');
      const furthest = [...left].reduce((a, i) => (dir[i] > dir[a] ? i : a));
      page.setNext(); left.delete(furthest);
      assert.deepEqual([...sim.set.keys()].filter((i) => !sim.set[i]), [...left]);
    }
    assert.equal(sim.mode, 'open');
  }
});

test('each spool needs one more touch', () => {
  for (const lock of locks) {
    cut({ ...lock, security: 1 });
    let touches = 0, falseSets = 0;
    while (sim.mode !== 'open') { const before = sim.falseSet.filter(Boolean).length; page.setNext(); touches++; if (sim.falseSet.filter(Boolean).length > before) falseSets++; assert.ok(touches < 20); }
    assert.ok(falseSets >= 1);
    assert.equal(touches, lock.pins + falseSets);
  }
});

test('a lock with no play cannot be picked', () => {
  for (const lock of locks) {
    cut({ ...lock, tol: 0 });
    for (let i = 0; i < 10; i++) page.setNext();
    assert.notEqual(sim.mode, 'open'); assert.ok(!sim.set.some(Boolean));
  }
});
