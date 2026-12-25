/* Lloyd's algorithm: move every point to the centroid of its Voronoi cell, rebuild the cells, repeat.
   A cell is the unit square clipped by the bisector half-plane of every other point, O(n^2) per step.
   Each step lowers the energy (sum over cells of the integral of squared distance to the point).
   The mean move per step falls overall but not at every step. */
(() => {
  'use strict';

  const SHAPE = { uniform: 'random start', clustered: 'clusters', corner: 'one corner' };

  const S = {
    n: 80,
    shape: 'uniform',
    seed: 1,
    iter: 0,
    limit: 80,         // pause here; Run then allows MAXIT more steps
    playing: false,
    lastT: 0, acc: 0,
    hist: [],          // mean move of each step
    cv0: null, cvNow: null,  // spread of cell areas (standard deviation / mean), at the start and now
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');
  const MAXIT = 80, TOL = 6e-5;


  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (k) => s.getPropertyValue(k).trim();
    C = {bg: g('--bg'), rule: g('--rule'), ink: g('--ink'), ink3: g('--ink-3'), slate: g('--slate'), teal: g('--teal'), good: g('--good'), gold: g('--gold')};
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); needDraw = true; });

  function mulberry32(a) {
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function makeSites(n, shape, seed) {
    const rand = mulberry32(seed), P = [], m = 0.05, span = 1 - 2 * m;
    const gauss = () => { let u = 0, v = 0; while (u === 0) u = rand(); while (v === 0) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    if (shape === 'clustered') {
      const k = Math.max(2, Math.round(Math.sqrt(n) / 1.6)), C0 = [];
      for (let i = 0; i < k; i++) C0.push({ x: m + span * rand(), y: m + span * rand() });
      for (let i = 0; i < n; i++) { const c = C0[i % k]; let x, y, g = 0; do { x = c.x + 0.06 * gauss(); y = c.y + 0.06 * gauss(); } while ((x < m || x > 1 - m || y < m || y > 1 - m) && ++g < 40); P.push({ x: Math.min(1 - m, Math.max(m, x)), y: Math.min(1 - m, Math.max(m, y)) }); }
    } else if (shape === 'corner') {
      for (let i = 0; i < n; i++) { const x = m + span * rand() * rand(), y = m + span * rand() * rand(); P.push({ x, y }); }  // piled into one corner
    } else {
      for (let i = 0; i < n; i++) P.push({ x: m + span * rand(), y: m + span * rand() });
    }
    return P;
  }

  // ---- the cell of point i: the square clipped by every bisector half-plane ----
  function clipHalf(poly, nx, ny, c) {
    const out = [], m = poly.length;
    for (let k = 0; k < m; k++) {
      const A = poly[k], B = poly[(k + 1) % m];
      const da = nx * A[0] + ny * A[1] - c, db = nx * B[0] + ny * B[1] - c;
      const ina = da <= 1e-12, inb = db <= 1e-12;
      if (ina) out.push(A);
      if (ina !== inb) { const t = da / (da - db); out.push([A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]); }
    }
    return out;
  }
  function cellOf(i, P) {
    let poly = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const pi = P[i];
    for (let j = 0; j < P.length; j++) { if (j === i) continue; const pj = P[j], nx = pj.x - pi.x, ny = pj.y - pi.y; poly = clipHalf(poly, nx, ny, nx * (pi.x + pj.x) / 2 + ny * (pi.y + pj.y) / 2); if (poly.length === 0) break; }
    return poly;
  }
  function centroidArea(poly) {
    let A = 0, cx = 0, cy = 0;
    for (let k = 0; k < poly.length; k++) { const [x0, y0] = poly[k], [x1, y1] = poly[(k + 1) % poly.length]; const cr = x0 * y1 - x1 * y0; A += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr; }
    A *= 0.5; if (Math.abs(A) < 1e-15) return { area: 0, cx: poly[0] ? poly[0][0] : 0, cy: poly[0] ? poly[0][1] : 0 };
    return { area: Math.abs(A), cx: cx / (6 * A), cy: cy / (6 * A) };
  }
  function areaCV(cells) {
    const a = cells.map((p) => centroidArea(p).area);
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    const varr = a.reduce((s, v) => s + (v - mean) * (v - mean), 0) / a.length;
    return Math.sqrt(varr) / mean;
  }

  // ---- the model ----
  let P = [], cells = [], cent = [];
  function reset() {
    P = makeSites(S.n, S.shape, S.seed);
    S.iter = 0; S.limit = MAXIT; S.hist = [];
    recells();
    S.cv0 = areaCV(cells); S.cvNow = S.cv0;
  }
  function recells() { cells = P.map((_, i) => cellOf(i, P)); cent = cells.map((c) => centroidArea(c)); }
  function step() {
    recells();
    let mv = 0; const next = [];
    for (let i = 0; i < P.length; i++) { const c = cent[i]; const dx = c.cx - P[i].x, dy = c.cy - P[i].y; mv += Math.hypot(dx, dy); next.push({ x: c.cx, y: c.cy }); }
    mv /= P.length;
    P = next; S.iter++;
    S.hist.push(mv);
    recells(); S.cvNow = areaCV(cells);
    return mv;
  }
  reset();

  // ---- canvas ----
  const cv = $('fig'), pl = $('plot');
  function fitC(el, ar) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = el.clientWidth || 520, h = ar ? Math.round(w / ar) : w;
    el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
    const ctx = el.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0, 2), 16)},${parseInt(c.slice(2, 4), 16)},${parseInt(c.slice(4, 6), 16)},${a})`; }
  let FR = null;
  function frame(w) { const pad = Math.max(12, w * 0.03), s = w - 2 * pad; FR = { X: (u) => pad + u * s, Y: (v) => pad + (1 - v) * s, s, pad }; return FR; }
  function poly(ctx, F, pts, close) { if (!pts || pts.length < 2) return; ctx.beginPath(); for (let i = 0; i < pts.length; i++) { const X = F.X(pts[i][0]), Y = F.Y(pts[i][1]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } if (close) ctx.closePath(); }

  function draw() {
    const { ctx, w } = fitC(cv, 1);
    ctx.clearRect(0, 0, w, w);
    const F = frame(w);
    const dot = Math.max(1.8, Math.min(3.8, 52 / Math.sqrt(S.n)));
    const moving = S.playing || lastMove() > TOL;

    // cells, darker when their area is near the mean
    const meanA = 1 / S.n;
    for (let i = 0; i < P.length; i++) {
      const a = cent[i].area, r = Math.min(1, Math.abs(a - meanA) / meanA);
      poly(ctx, F, cells[i], true); ctx.fillStyle = withA(C.teal, 0.05 + 0.13 * (1 - r)); ctx.fill();
      poly(ctx, F, cells[i], true); ctx.strokeStyle = withA(C.slate, 0.85); ctx.lineWidth = 1; ctx.stroke();
    }

    // where the next step sends each point
    if (moving) {
      ctx.strokeStyle = withA(C.gold, 0.9); ctx.lineWidth = 1.3;
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = cent[i]; const dl = Math.hypot(b.cx - a.x, b.cy - a.y); if (dl < 1e-4) continue;
        ctx.beginPath(); ctx.moveTo(F.X(a.x), F.Y(a.y)); ctx.lineTo(F.X(b.cx), F.Y(b.cy)); ctx.stroke();
      }
      ctx.fillStyle = withA(C.gold, 0.9);
      for (let i = 0; i < P.length; i++) { ctx.beginPath(); ctx.arc(F.X(cent[i].cx), F.Y(cent[i].cy), dot * 0.7, 0, Math.PI * 2); ctx.fill(); }
    }

    // points
    ctx.fillStyle = C.ink;
    for (let i = 0; i < P.length; i++) { ctx.beginPath(); ctx.arc(F.X(P[i].x), F.Y(P[i].y), dot, 0, Math.PI * 2); ctx.fill(); }

    drawPlot();
    updateReading(); setVerdict();
  }

  function drawPlot() {
    const { ctx, w, h } = fitC(pl, 16 / 5);
    ctx.clearRect(0, 0, w, h);
    const padL = 6, padR = 6, padT = 8, padB = 14;
    const H = S.hist;
    ctx.strokeStyle = C.rule; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, h - padB); ctx.lineTo(w - padR, h - padB); ctx.stroke();
    if (H.length === 0) { ctx.fillStyle = C.ink3; ctx.font = '12px ui-monospace, monospace'; ctx.fillText('mean move in each step', padL + 2, h - padB - 6); return; }
    const n = Math.max(8, H.length), lo = Math.log10(TOL / 2), hi = Math.log10(Math.max(...H, TOL));
    const X = (i) => padL + (w - padL - padR) * (i / Math.max(1, n - 1));
    const Y = (v) => { const t = (Math.log10(Math.max(v, TOL / 2)) - lo) / (hi - lo); return (h - padB) - t * (h - padB - padT); };
    ctx.strokeStyle = C.teal; ctx.lineWidth = 1.6; ctx.beginPath();
    for (let i = 0; i < H.length; i++) { const x = X(i), y = Y(H[i]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    for (let i = 0; i < H.length; i++) { ctx.fillStyle = (i === H.length - 1) ? C.gold : withA(C.teal, 0.8); ctx.beginPath(); ctx.arc(X(i), Y(H[i]), i === H.length - 1 ? 3 : 2, 0, Math.PI * 2); ctx.fill(); }
    // the stop level
    ctx.strokeStyle = withA(C.good, 0.7); ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(padL, Y(TOL)); ctx.lineTo(w - padR, Y(TOL)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = C.ink3; ctx.font = '12px ui-monospace, monospace'; ctx.textAlign = 'right';
    ctx.fillText('mean move in each step (log scale)', w - padR - 2, padT + 9);
    ctx.textAlign = 'left';
  }

  function lastMove() { return S.hist.length ? S.hist[S.hist.length - 1] : Infinity; }

  function updateReading() {
    $('r-iter').textContent = S.iter.toLocaleString();
    $('r-drift').textContent = S.hist.length ? S.hist[S.hist.length - 1].toFixed(5) : 'none yet';
    $('r-cv0').textContent = (100 * S.cv0).toFixed(0) + '%';
    $('r-cv').textContent = (100 * S.cvNow).toFixed(0) + '%';
    $('play-btn').textContent = S.playing ? 'Pause' : S.iter === 0 ? 'Run' : lastMove() <= TOL ? 'Run again' : 'Continue';
  }

  function setVerdict() {
    const v = $('verdict'), spread = (100 * S.cvNow).toFixed(0) + '%'; v.classList.remove('v-good', 'v-info');
    if (S.iter === 0) $('verdict-text').textContent = 'Start: cell areas spread by ' + spread;
    else if (lastMove() <= TOL) { v.classList.add('v-good'); $('verdict-text').textContent = 'Settled after ' + S.iter + ' steps, spread ' + spread; }
    else { v.classList.add('v-info'); $('verdict-text').textContent = (S.playing ? 'Step ' : 'Paused at step ') + S.iter + ': spread ' + spread; }
    $('verdict-sub').textContent = S.n + ' points';
  }

  // ---- controls ----
  const cEl = $('count');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('count-v').textContent = S.n; cEl.value = S.n; fillSlider(cEl, S.n);
    document.querySelectorAll('#shape-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === S.shape ? 'true' : 'false'));
  }

  // with reduced motion a run shows only its last step
  function run() {
    if (S.playing) { S.playing = false; needDraw = true; return; }
    if (S.iter > 0 && lastMove() <= TOL) reset();
    if (S.iter >= S.limit) S.limit = S.iter + MAXIT;
    if (RM.matches) { while (S.iter < S.limit && lastMove() > TOL) step(); announce(); }
    else { S.playing = true; S.lastT = 0; S.acc = 0; }
    needDraw = true;
  }
  function restart(play) {
    reset();
    if (play && !RM.matches) { S.playing = true; S.lastT = 0; S.acc = 0; }
    else S.playing = false;
    needDraw = true;
  }

  document.querySelectorAll('#shape-seg button').forEach((b) => {
    b.addEventListener('click', () => { if (S.shape === b.dataset.s) return; S.shape = b.dataset.s; syncLabels(); restart(true); announce(); });
  });
  cEl.addEventListener('input', () => { S.n = +cEl.value; syncLabels(); restart(false); });
  cEl.addEventListener('change', () => { restart(false); announce(); });
  $('play-btn').addEventListener('click', () => { run(); });
  $('step-btn').addEventListener('click', () => { S.playing = false; step(); needDraw = true; });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; restart(true); announce(); });

  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.n = Math.min(+cEl.max, S.n + 10); syncLabels(); restart(false); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.n = Math.max(+cEl.min, S.n - 10); syncLabels(); restart(false); announce(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); $('step-btn').click(); }
    else if (e.key === ' ' || e.key === 'p' || e.key === 'P') { e.preventDefault(); $('play-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); document.querySelector('#shape-seg button[data-s=uniform]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#shape-seg button[data-s=clustered]').click(); }
    else if (e.key === '3') { e.preventDefault(); document.querySelector('#shape-seg button[data-s=corner]').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) S.playing = false; needDraw = true; });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    live.textContent = S.n + ' points, ' + SHAPE[S.shape] + ': ' + (S.iter === 0 ? 'the cell areas spread by ' + (100 * S.cv0).toFixed(0) + '%.'
      : 'after ' + S.iter + ' steps the spread of the cell areas went from ' + (100 * S.cv0).toFixed(0) + '% to ' + (100 * S.cvNow).toFixed(0) + '%.');
  }

  let needDraw = true;
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.lastT) S.lastT = t;
      const dt = (t - S.lastT); S.lastT = t;
      S.acc += dt;
      const per = 130;
      while (S.acc >= per) { S.acc -= per; if (S.iter < S.limit && lastMove() > TOL) step(); else { S.playing = false; announce(); break; } needDraw = true; }
      needDraw = true;
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  syncLabels(); restart(true); announce(); draw();
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, makeSites, cellOf, centroidArea, reset, step, points: () => P });
})();
