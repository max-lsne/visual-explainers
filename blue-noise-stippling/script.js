/* Shading with dots of one size: the density of the dots is the tone.
   Blue noise: Bridson's dart throwing with a radius that follows the target tone, r = rmin / sqrt(T).
   A dot is kept only if it clears every neighbour by the larger of the two radii.
   Plain random: keep a uniform dart with probability T, until the count is the same.
   The figure is always dark ink on light paper: with light dots on a dark page the tone would be reversed. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const METHOD = { blue: 'Blue noise', white: 'Plain random' };
  const TARGET = { ramp: 'Ramp', bulb: 'Ball', band: 'Band' };

  const S = {
    method: 'blue',
    target: 'bulb',
    rmin: 0.019,       // smallest exclusion radius (the darkest regions)
    showTarget: true,
    prog: 1,
    playing: false,
    seed: 1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');


  const SHEET = { paper: '#f6f3ec', edge: '#d5cdbd', ink: '#22201a', mark: '#a55731' };

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- the target tone field: darkness in [0,1] ----
  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function T(x, y) {
    if (S.target === 'ramp') return smooth(0.08 + 0.9 * x);
    if (S.target === 'band') { const d = (y - 0.5) / 0.17; return 0.06 + 0.94 * Math.exp(-d * d); }
    // ball: dark centre, soft edge
    const dx = x - 0.5, dy = y - 0.5, d = Math.sqrt(dx * dx + dy * dy);
    return 0.05 + 0.95 * smooth(1 - d / 0.60);
  }
  const TMIN = 0.10;
  const rAt = (x, y) => S.rmin / Math.sqrt(Math.max(TMIN, T(x, y)));

  const cv = $('fig');
  const BASE = 520;
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth || BASE;
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h: w };
  }
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }

  // ---- blue noise: Bridson with a radius that follows the tone ----
  function adaptive(rand) {
    const rmax = S.rmin / Math.sqrt(TMIN);
    const cell = S.rmin / Math.SQRT2;          // sized to the SMALLEST radius: at most one point per cell
    const gw = Math.ceil(1 / cell) + 1, gh = gw;
    const grid = new Int32Array(gw * gh).fill(-1);
    const span = Math.ceil(rmax / cell) + 1;   // how far neighbours that could conflict may sit
    const pts = [], active = [];
    const gi = (x, y) => Math.floor(y / cell) * gw + Math.floor(x / cell);
    const push = (x, y) => { pts.push({ x, y, r: rAt(x, y) }); const id = pts.length - 1; active.push(id); grid[gi(x, y)] = id; return id; };

    push(rand(), rand());
    const ok = (x, y, rc) => {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      for (let j = Math.max(0, cy - span); j <= Math.min(gh - 1, cy + span); j++)
        for (let i = Math.max(0, cx - span); i <= Math.min(gw - 1, cx + span); i++) {
          const id = grid[j * gw + i]; if (id < 0) continue;
          const p = pts[id], dx = p.x - x, dy = p.y - y, need = Math.max(rc, p.r);
          if (dx * dx + dy * dy < need * need) return false;
        }
      return true;
    };
    let guard = 0, cap = 20000;
    while (active.length && guard++ < cap) {
      const ai = Math.floor(rand() * active.length), p = pts[active[ai]];
      let placed = false;
      for (let t = 0; t < 30; t++) {
        const ang = rand() * TAU, rad = p.r * (1 + rand());
        const x = p.x + Math.cos(ang) * rad, y = p.y + Math.sin(ang) * rad;
        if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;
        const rc = rAt(x, y);
        if (ok(x, y, rc)) { push(x, y); placed = true; break; }
      }
      if (!placed) active.splice(ai, 1);
    }
    return pts;
  }

  // plain random: keep a dart with probability T, up to the same count
  function rejection(n, rand) {
    const pts = [];
    let guard = 0, cap = n * 400;
    while (pts.length < n && guard++ < cap) {
      const x = rand(), y = rand();
      if (rand() < T(x, y)) pts.push({ x, y });
    }
    return pts;
  }

  // ---- tone error: dots counted in each bin against the dots the target wants there ----
  // about 12 dots per bin, so the error shows patches and not single dots
  function toneError(pts) {
    const G = Math.max(8, Math.min(24, Math.round(Math.sqrt(pts.length / 12))));
    const bin = new Float64Array(G * G), want = new Float64Array(G * G);
    for (const p of pts) { const i = Math.min(G - 1, Math.floor(p.x * G)), j = Math.min(G - 1, Math.floor(p.y * G)); bin[j * G + i]++; }
    let sw = 0;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const w = T((i + 0.5) / G, (j + 0.5) / G); want[j * G + i] = w; sw += w; }
    const N = pts.length;
    let se = 0; const mean = N / (G * G);
    for (let k = 0; k < G * G; k++) { const exp = N * want[k] / sw; const d = bin[k] - exp; se += d * d; }
    const rms = Math.sqrt(se / (G * G));
    return mean > 0 ? rms / mean : 0;
  }

  // ---- build ----
  let pts = [], err = 0;
  function build() {
    if (S.method === 'blue') {
      pts = adaptive(mulberry32(S.seed));
    } else {
      const ref = adaptive(mulberry32(S.seed));   // the same number of dots as blue noise
      pts = rejection(ref.length, mulberry32(S.seed * 3 + 11));
    }
    err = pts.length ? toneError(pts) : 0;
  }
  build();

  function frame(w) { const pad = Math.max(10, w * 0.026), s = w - 2 * pad; return { X: (u) => pad + u * s, Y: (v) => pad + v * s, s, pad }; }

  // ---- drawing ----
  function draw() {
    const { ctx, w } = fit();
    ctx.fillStyle = SHEET.paper; ctx.fillRect(0, 0, w, w);
    const F = frame(w);

    if (S.showTarget) {
      const G = 64;
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const t = T((i + 0.5) / G, (j + 0.5) / G);
        const a = t * 0.16;
        ctx.fillStyle = withA(SHEET.ink, a);
        const x = Math.round(F.X(i / G)), y = Math.round(F.Y(j / G));
        ctx.fillRect(x, y, Math.round(F.X((i + 1) / G)) - x, Math.round(F.Y((j + 1) / G)) - y);
      }
    }
    ctx.strokeStyle = SHEET.edge; ctx.lineWidth = 1;
    ctx.strokeRect(F.X(0), F.Y(0), F.s, F.s);

    const shown = Math.max(0, Math.round(S.prog * pts.length));
    const dot = Math.max(1.3, Math.min(3, F.s * S.rmin * 0.34));
    ctx.fillStyle = SHEET.ink;
    for (let i = 0; i < shown; i++) { const p = pts[i]; ctx.beginPath(); ctx.arc(F.X(p.x), F.Y(p.y), dot, 0, TAU); ctx.fill(); }

    if (S.prog < 0.999 && shown > 0) {
      const h = pts[shown - 1];
      ctx.fillStyle = SHEET.mark; ctx.beginPath(); ctx.arc(F.X(h.x), F.Y(h.y), dot * 1.9, 0, TAU); ctx.fill();
      ctx.strokeStyle = SHEET.paper; ctx.lineWidth = 1.3; ctx.stroke();
    }

    updateReading(shown);
    setVerdict();
  }

  function updateReading(shown) {
    $('r-count').textContent = (shown < pts.length ? shown.toLocaleString() + ' of ' : '') + pts.length.toLocaleString();
    const eEl = $('r-err');
    eEl.textContent = (err * 100).toFixed(0) + '%';
  }

  function setVerdict() {
    const vEl = $('verdict'), e = (err * 100).toFixed(0) + '%';
    vEl.classList.remove('v-good', 'v-warn', 'v-info');
    if (S.prog < 0.999) { vEl.classList.add('v-info'); $('verdict-text').textContent = 'Placing the dots'; }
    else if (S.method === 'blue') { vEl.classList.add('v-good'); $('verdict-text').textContent = 'Even: tone error ' + e; }
    else { vEl.classList.add('v-warn'); $('verdict-text').textContent = 'Patchy: tone error ' + e + ' with the same number of dots'; }
    $('verdict-sub').textContent = METHOD[S.method];
  }

  // ---- controls ----
  const rEl = $('rmin');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('rmin-v').textContent = S.rmin.toFixed(3);
    rEl.value = S.rmin; fillSlider(rEl, S.rmin, +rEl.min, +rEl.max);
    document.querySelectorAll('#method-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.method ? 'true' : 'false'));
    document.querySelectorAll('#target-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === S.target ? 'true' : 'false'));
    $('target-btn').textContent = S.showTarget ? 'Hide picture' : 'Show picture';
  }

  function regen(animate) {
    build();
    if (animate && !RM.matches) { S.prog = 0; S.playing = true; S.lastT = 0; } else { S.prog = 1; S.playing = false; }
    needDraw = true;
  }

  document.querySelectorAll('#method-seg button').forEach((b) => b.addEventListener('click', () => { if (S.method === b.dataset.m) return; S.method = b.dataset.m; syncLabels(); regen(true); announce(); }));
  document.querySelectorAll('#target-seg button').forEach((b) => b.addEventListener('click', () => { if (S.target === b.dataset.t) return; S.target = b.dataset.t; syncLabels(); regen(true); announce(); }));
  rEl.addEventListener('input', () => { S.rmin = +rEl.value; syncLabels(); regen(false); announce(); });
  $('target-btn').addEventListener('click', () => { S.showTarget = !S.showTarget; syncLabels(); needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; regen(true); announce(); });
  $('play-btn').addEventListener('click', () => regen(true));

  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === '1') { e.preventDefault(); document.querySelector('#method-seg button[data-m=blue]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#method-seg button[data-m=white]').click(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); S.rmin = Math.min(+rEl.max, +(S.rmin + 0.001).toFixed(3)); syncLabels(); regen(false); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.rmin = Math.max(+rEl.min, +(S.rmin - 0.001).toFixed(3)); syncLabels(); regen(false); announce(); }
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); $('target-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); regen(true); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    live.textContent = METHOD[S.method] + ', ' + TARGET[S.target].toLowerCase() + ': ' + pts.length + ' dots, tone error ' + (err * 100).toFixed(0) + '%.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT) / 1000; S.lastT = t;
      S.prog += dt / 2.0;
      if (S.prog >= 1) { S.prog = 1; S.playing = false; S.lastT = 0; }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  // ---- opening state ----
  build();
  syncLabels(); announce(); draw();
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, T, rAt, adaptive, rejection, toneError, mulberry32 });
})();
