// A static server for this folder and a small driver for headless Chrome. No packages: Node 22 or newer.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const BASE = '/visual-explainers/'; // GitHub Pages serves the site under this path
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export const explainers = () => readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, 'index.html'))).sort();

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };

export async function serve(port = +(process.env.PORT ?? 8793)) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = join(ROOT, normalize(path.slice(BASE.length)));
    if (path.startsWith(BASE) && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!path.startsWith(BASE) || !existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  });
  await new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', ok));
  return { origin: `http://127.0.0.1:${port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

const CHROME = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);

export async function openChrome(port = +(process.env.CHROME_PORT ?? 9393)) {
  if (!CHROME) throw new Error('Chrome not found. Set CHROME to the path of the program.');
  const profile = mkdtempSync(join(tmpdir(), 'explainers-'));
  const child = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--disable-extensions', '--disable-background-networking', '--disable-sync', 'about:blank'], { stdio: 'ignore' });
  let info;
  for (let i = 0; i < 100 && !info; i++) { await sleep(100); info = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null); }
  if (!info) { child.kill(); throw new Error('Chrome did not start'); }
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });

  let n = 0; const waiting = new Map(); const listeners = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!m.id) return listeners.get(m.sessionId)?.(m);
    const w = waiting.get(m.id); waiting.delete(m.id);
    m.error ? w.no(new Error(m.error.message)) : w.ok(m.result);
  };
  const call = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });

  async function newPage({ width, height, dark = false, reducedMotion = false, script }) {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => call(method, params, sessionId);
    const problems = []; let loaded;
    listeners.set(sessionId, ({ method, params: p }) => {
      if (method === 'Page.loadEventFired') loaded?.();
      if (method === 'Runtime.exceptionThrown') problems.push('exception: ' + (p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).split('\n')[0]);
      if (method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(p.type)) problems.push('console: ' + p.args.map((a) => a.value ?? a.description).join(' '));
      if (method === 'Log.entryAdded' && p.entry.level === 'error') problems.push(`log: ${p.entry.text} ${p.entry.url ?? ''}`);
      if (method === 'Network.responseReceived' && p.response.status >= 400) problems.push(`HTTP ${p.response.status}: ${p.response.url}`);
      if (method === 'Network.loadingFailed' && !p.canceled) problems.push('request failed: ' + p.errorText);
      if (method === 'Network.requestWillBeSent' && !/^(http:\/\/127\.0\.0\.1|data:|about:)/.test(p.request.url)) problems.push('request to another site: ' + p.request.url);
    });
    for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await send(domain + '.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }] });
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    if (script) await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    return {
      send, problems,
      async goto(url) { const done = new Promise((ok) => { loaded = ok; }); await send('Page.navigate', { url }); await done; },
      async eval(expression) {
        const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result.value;
      },
      async shot(options) { return Buffer.from((await send('Page.captureScreenshot', options)).data, 'base64'); },
      async close() { listeners.delete(sessionId); await call('Target.closeTarget', { targetId }); },
    };
  }
  return {
    newPage,
    async close() {
      const gone = new Promise((ok) => child.once('exit', ok));
      await call('Browser.close').catch(() => {});
      ws.close(); await Promise.race([gone, sleep(3000)]); child.kill('SIGKILL');
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
