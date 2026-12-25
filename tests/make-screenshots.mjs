// Makes the pictures of the gallery: node tests/make-screenshots.mjs [page ...]
// Each picture is the first drawing of a page, on 800 x 600, in the light style.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, ROOT, explainers, openChrome, serve, sleep } from './browser.mjs';

const click = (id) => `document.getElementById('${id}').click();`;
const BEFORE = { // what to do on a page before the picture, and how long to wait after it
  'fastest-track': { run: click('drop-btn'), wait: 420 },
  'four-bar-linkage': { run: '', wait: 2600 },
  'pick-a-lock': { run: click('step').repeat(3), wait: 1200 },
  'shortest-path': { run: click('graph-btn'), wait: 500 },
  'voronoi-relaxation': { run: '', wait: 2500 },
};

const pages = process.argv.length > 2 ? process.argv.slice(2) : explainers();
const server = await serve(), chrome = await openChrome();
try {
  for (const name of pages) {
    const page = await chrome.newPage({ width: 1280, height: 800 });
    await page.goto(`${server.origin}${BASE}${name}/`);
    await sleep(3000);
    if (BEFORE[name]) { await page.eval(`{ ${BEFORE[name].run} }`); await sleep(BEFORE[name].wait); }
    const data = await page.eval(`{
      const from = document.querySelector('.stage canvas'), to = Object.assign(document.createElement('canvas'), { width: 800, height: 600 }), ctx = to.getContext('2d');
      ctx.fillStyle = getComputedStyle(document.querySelector('.stage')).backgroundColor; ctx.fillRect(0, 0, 800, 600);
      const k = Math.min(760 / from.width, 560 / from.height), w = from.width * k, h = from.height * k;
      ctx.imageSmoothingQuality = 'high'; ctx.drawImage(from, (800 - w) / 2, (600 - h) / 2, w, h);
      to.toDataURL('image/jpeg', 0.82).split(',')[1];
    }`);
    const file = Buffer.from(data, 'base64');
    writeFileSync(join(ROOT, name, 'screenshot.jpg'), file);
    console.log(`${name}/screenshot.jpg ${Math.round(file.length / 1024)} KB`);
    await page.close();
  }
  // the picture in the README: the top of the gallery
  const index = await chrome.newPage({ width: 1100, height: 760 });
  await index.goto(server.origin + BASE); await sleep(500);
  const top = await index.shot({ format: 'jpeg', quality: 80 });
  writeFileSync(join(ROOT, 'shared', 'gallery.jpg'), top);
  console.log(`shared/gallery.jpg ${Math.round(top.length / 1024)} KB`);
} finally { await chrome.close(); server.close(); }
