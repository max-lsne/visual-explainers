// Loads all pages in headless Chrome and fails on: a console error, a failed request, a request to another site,
// a page wider than a 390 px screen, a first drawing that starts too low, text with too little contrast, or a dead link.
// Run: node tests/check-pages.mjs     (CHROME=/path/to/chrome if it is not found)
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, ROOT, explainers, openChrome, serve, sleep } from './browser.mjs';

const REPO = 'https://github.com/max-lsne/visual-explainers';
const SCREENS = [{ width: 1280, height: 800 }, { width: 390, height: 844 }];

// runs in the page: the text that has less than 4.5 : 1 contrast with the first solid background behind it
function lowContrast() {
  const parse = (c) => (c.match(/[\d.]+/g) ?? []).map(Number);
  const light = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.matches(':disabled, script, .sr-only') || !el.getClientRects().length) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
    let back = el, bg;
    do { bg = parse(getComputedStyle(back).backgroundColor); back = back.parentElement; } while (back && bg.length === 4 && bg[3] < 1);
    const a = light(parse(getComputedStyle(el).color)), b = light(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) bad.push(`${ratio.toFixed(2)} "${el.textContent.trim().slice(0, 30)}"`);
  }
  return bad;
}

// runs in the page: both ends of each slider, then each button
async function useEverything() {
  const rest = () => new Promise((done) => setTimeout(done, 60));
  for (const slider of document.querySelectorAll('input[type=range]')) {
    const start = slider.value;
    for (const v of [slider.min, slider.max, start]) { slider.value = v; for (const type of ['input', 'change']) slider.dispatchEvent(new Event(type, { bubbles: true })); await rest(); }
  }
  for (const button of document.querySelectorAll('button')) for (let i = 0; i < 2; i++) { button.click(); await rest(); }
}

const failures = [], fail = (where, what) => { failures.push(`${where}: ${what}`); };
const server = await serve(), chrome = await openChrome();
let checked = 0;
try {
  for (const name of ['', ...explainers()]) {
    const found = [];
    for (const { width, height } of SCREENS) for (const dark of [false, true]) {
      const where = `${name || 'index'} at ${width} px${dark ? ', dark' : ''}`, page = await chrome.newPage({ width, height, dark });
      await page.goto(server.origin + BASE + (name ? name + '/' : ''));
      await sleep(400);
      const at = await page.eval(`(() => {
        const box = document.querySelector('.stage canvas, .cards img')?.getBoundingClientRect();
        return { top: box?.top ?? Infinity, bottom: box?.bottom ?? Infinity, wide: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) };
      })()`);
      if (at.wide > width) fail(where, `the page is ${at.wide} px wide`);
      if (width > 1000 && at.bottom > height) fail(where, `the first drawing ends at ${Math.round(at.bottom)} px, below the first screen (${height} px)`);
      if (width < 1000 && at.top > height * 1.5) fail(where, `the first drawing starts at ${Math.round(at.top)} px, more than one and a half screens down`);
      found.push(Math.round(at.top));
      for (const text of await page.eval(`(${lowContrast})()`)) fail(where, `low contrast ${text}`);
      await page.eval(`(${useEverything})()`);
      for (const text of await page.eval(`(${lowContrast})()`)) fail(where, `low contrast after use ${text}`);
      if ((await page.eval('document.documentElement.scrollWidth')) > width) fail(where, 'the page gets too wide after use');
      for (const problem of new Set(page.problems)) fail(where, problem);
      if (width > 1000 && !dark) for (const url of await page.eval("[...document.querySelectorAll('a[href], link[href], script[src], img[src]')].map((e) => e.href || e.src)")) {
        if (url.startsWith(REPO)) { // the source on GitHub: check that the folder is here
          if (!existsSync(join(ROOT, url.slice(REPO.length).replace(/^\/tree\/main/, '')))) fail(where, `no folder for ${url}`);
        } else if (!url.startsWith(server.origin + BASE)) fail(where, `link out of the site: ${url}`);
        else if (!(await fetch(url)).ok) fail(where, `dead link: ${url}`);
      }
      checked++; await page.close();
    }
    console.log(`${(name || 'index').padEnd(24)} first drawing starts at ${found[0]} px (1280 x 800) and ${found[2]} px (390 x 844)`);
  }
} finally { await chrome.close(); server.close(); }

for (const [, link] of readFileSync(join(ROOT, 'README.md'), 'utf8').matchAll(/\]\((?!https?:)([^)]+)\)/g)) if (!existsSync(join(ROOT, link))) fail('README.md', `dead link: ${link}`);

if (failures.length) { console.error('\n' + failures.join('\n') + `\n\n${failures.length} problems`); process.exit(1); }
console.log(`\nOK: ${checked / 4} pages, each at 2 widths, light and dark. No problems.`);
