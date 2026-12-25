// Runs one page's script.js in Node, without a browser, and returns what the script hands to exposeForTests().
// The page elements are stand-ins that accept every read, write and call and do nothing.
import { readFileSync } from 'node:fs';

function standIn() {
  return new Proxy(function () {}, {
    get(target, key) {
      if (key === Symbol.toPrimitive) return () => 0;
      if (!Object.hasOwn(target, key) || key === 'length' || key === 'name') target[key] = standIn();
      return target[key];
    },
    set(target, key, value) { target[key] = value; return true; },
    has: () => true,
    apply: () => standIn(),
  });
}

export function load(page) {
  let internals = null;
  const nothing = () => {};
  const browser = {
    document: { documentElement: {}, getElementById: standIn, querySelector: standIn, querySelectorAll: () => [], addEventListener: nothing },
    matchMedia: () => ({ matches: true, addEventListener: nothing }), // reduced motion: nothing starts on its own
    getComputedStyle: () => ({ getPropertyValue: () => '#000000' }),
    requestAnimationFrame: nothing, setTimeout: nothing, clearTimeout: nothing, addEventListener: nothing,
    exposeForTests: (parts) => { internals = parts; },
  };
  browser.window = browser;
  const code = readFileSync(new URL(`../${page}/script.js`, import.meta.url), 'utf8');
  new Function(...Object.keys(browser), `${code}\n//# sourceURL=${page}/script.js`)(...Object.values(browser));
  if (!internals) throw new Error(`${page}/script.js did not call exposeForTests`);
  return internals;
}

// a small seeded random number generator, so a failing test fails again
export function random(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// distance from p to the nearest point of a closed line of points
export function distanceToCurve(p, curve) {
  let best = Infinity;
  for (let i = 0; i < curve.length; i++) {
    const a = curve[i], b = curve[(i + 1) % curve.length], dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}
