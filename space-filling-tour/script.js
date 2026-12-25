/* A tour from a space-filling curve (Platzman and Bartholdi's heuristic).
   Each point gets the index of its cell along a Hilbert curve on a 1024 x 1024 grid. Sort by that index
   and join the points in order into a closed tour. One sort, O(n log n). The tour is short but not optimal.
   Two other orders are measured for comparison: by height, and the random order in which the points were made. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const R = 1 << 10;              // index resolution: a 1024 x 1024 grid, fine enough to separate points

  const S = {
    pts: [],                       // {u,v} in [0,1]^2, in scatter order
    n: 48,
    show: 'hilbert',               // which tour is drawn: 'hilbert' | 'row' (by height) | 'scatter'
    thread: false,                 // draw a coarse Hilbert curve behind the points
    drag: -1,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');


  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {bg: g('--bg'), rule: g('--rule'), slate: g('--slate'), accent: g('--accent'), accentText: g('--accent-text'), teal: g('--teal'), tealText: g('--teal-text'), good: g('--good'), bad: g('--bad')};
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); needDraw = true; });

  const cv = $('fig');
  const BASE = 520;
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = cv.clientWidth || BASE;
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w };
  }
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }

  // ---- the index maps ----
  function xy2d_hilbert(n, x, y) {          // cell -> index along the curve
    let rx, ry, d = 0;
    for (let s = n >> 1; s > 0; s >>= 1) {
      rx = (x & s) > 0 ? 1 : 0;
      ry = (y & s) > 0 ? 1 : 0;
      d += s * s * ((3 * rx) ^ ry);
      if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const t = x; x = y; y = t; }
    }
    return d;
  }
  const cell = (c) => Math.max(0, Math.min(R - 1, Math.floor(c * R)));
  function hilbertKey(p) { return xy2d_hilbert(R, cell(p.u), cell(p.v)); }
  function rowKey(p) { const y = cell(p.v), x = cell(p.u); return y * R + (y % 2 === 0 ? x : R - 1 - x); }   // 1024 rows: in practice, by height

  // order the point indices by a key
  function orderBy(keyFn) {
    const idx = S.pts.map((_, i) => i);
    idx.sort((a, b) => keyFn(S.pts[a]) - keyFn(S.pts[b]));
    return idx;
  }
  function tourLen(order) {
    let L = 0;
    for (let k = 0; k < order.length; k++) {
      const a = S.pts[order[k]], b = S.pts[order[(k + 1) % order.length]];
      L += Math.hypot(a.u - b.u, a.v - b.v);
    }
    return L;
  }

  let orders = {}, lens = {};
  function recompute() {
    orders.hilbert = orderBy(hilbertKey);
    orders.row = orderBy(rowKey);
    orders.scatter = S.pts.map((_, i) => i);
    lens.hilbert = tourLen(orders.hilbert);
    lens.row = tourLen(orders.row);
    lens.scatter = tourLen(orders.scatter);
  }

  // ---- the curve behind the points (32 x 32, for the picture only) ----
  function d2xy_hilbert(n, d) {             // index along the curve -> cell
    let rx, ry, t = d, x = 0, y = 0;
    for (let s = 1; s < n; s <<= 1) { rx = 1 & (t >> 1); ry = 1 & (t ^ rx); if (ry === 0) { if (rx === 1) { x = s - 1 - x; y = s - 1 - y; } const tmp = x; x = y; y = tmp; } x += s * rx; y += s * ry; t >>= 2; }
    return [x, y];
  }

  // ---- drawing ----
  function draw() {
    const { ctx, w } = fit();
    ctx.clearRect(0, 0, w, w);
    const pad = Math.max(18, w * 0.055);
    const s = w - 2 * pad;
    const X = (u) => pad + u * s, Y = (v) => pad + (1 - v) * s;

    // field
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.strokeRect(X(0), Y(1), s, s);

    // the curve
    if (S.thread) {
      const bo = 5, bn = 1 << bo, bnn = bn * bn;
      ctx.strokeStyle = withA(C.teal, 0.45); ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let d = 0; d < bnn; d++) { const [x, y] = d2xy_hilbert(bn, d); const px = X((x + 0.5) / bn), py = Y((y + 0.5) / bn); d ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke();
    }

    // the shown tour (closed)
    const ord = orders[S.show];
    const col = S.show === 'hilbert' ? C.tealText : S.show === 'row' ? C.slate : C.bad;
    ctx.strokeStyle = withA(col, 0.9); ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k <= ord.length; k++) { const p = S.pts[ord[k % ord.length]]; const px = X(p.u), py = Y(p.v); k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();

    // points; the first point of the tour has a green ring
    for (let i = 0; i < S.pts.length; i++) {
      const p = S.pts[i], on = (i === S.drag);
      ctx.fillStyle = on ? C.accentText : C.accent;
      ctx.beginPath(); ctx.arc(X(p.u), Y(p.v), on ? 5.4 : 4, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.bg; ctx.lineWidth = 1.5; ctx.stroke();
    }
    if (ord.length) {
      const p0 = S.pts[ord[0]];
      ctx.strokeStyle = C.good; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(p0.u), Y(p0.v), 7, 0, TAU); ctx.stroke();
    }

    updateReading();
    setVerdict();
  }

  // ---- readings ----
  function fmt(L) { return L.toFixed(2); }
  function updateReading() {
    $('r-hil').textContent = fmt(lens.hilbert);
    $('r-row').textContent = fmt(lens.row);
    $('r-sca').textContent = fmt(lens.scatter);
  }
  function setVerdict() {
    const vEl = $('verdict');
    vEl.classList.remove('v-good', 'v-info', 'v-warn');
    const more = Math.round((lens[S.show] / lens.hilbert - 1) * 100), versus = more >= 0 ? more + '% longer' : -more + '% shorter';
    if (S.show === 'hilbert') { vEl.classList.add('v-good'); $('verdict-text').textContent = 'Along the curve: length ' + fmt(lens.hilbert); }
    else { vEl.classList.add(more >= 0 ? 'v-warn' : 'v-info'); $('verdict-text').textContent = (S.show === 'row' ? 'By height: ' : 'Random order: ') + versus + ' than along the curve'; }
    $('verdict-sub').textContent = S.pts.length + ' points';
  }

  // ---- controls ----
  const nEl = $('n');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('n-v').textContent = S.pts.length; nEl.value = S.pts.length; fillSlider(nEl, S.pts.length, 4, 200);
    document.querySelectorAll('#show button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S.show ? 'true' : 'false'));
    $('thread-btn').textContent = S.thread ? 'Hide the curve' : 'Show the curve';
  }

  function scatter(n) { const d = []; for (let i = 0; i < n; i++) d.push({ u: 0.04 + 0.92 * Math.random(), v: 0.04 + 0.92 * Math.random() }); return d; }
  function setCount(n) {
    n = Math.max(4, Math.min(200, n));
    if (n > S.pts.length) while (S.pts.length < n) S.pts.push({ u: 0.04 + 0.92 * Math.random(), v: 0.04 + 0.92 * Math.random() });
    else S.pts.length = n;
  }

  nEl.addEventListener('input', () => { setCount(+nEl.value); recompute(); syncLabels(); needDraw = true; announce(); });
  document.querySelectorAll('#show button').forEach((b) => b.addEventListener('click', () => { S.show = b.dataset.v; syncLabels(); needDraw = true; }));
  $('thread-btn').addEventListener('click', () => { S.thread = !S.thread; syncLabels(); needDraw = true; });
  $('scatter-btn').addEventListener('click', () => { S.pts = scatter(S.pts.length); recompute(); needDraw = true; announce(); });

  // ---- drag points ----
  function pos(e) {
    const rect = cv.getBoundingClientRect(), t = e.touches ? e.touches[0] : e;
    const pad = Math.max(18, rect.width * 0.055), s = rect.width - 2 * pad;
    return { u: (t.clientX - rect.left - pad) / s, v: 1 - (t.clientY - rect.top - pad) / s, s };
  }
  function nearest(p) {
    const s = p.s; let best = -1, bd = 1e9;
    for (let i = 0; i < S.pts.length; i++) { const dx = (S.pts[i].u - p.u) * s, dy = (S.pts[i].v - p.v) * s; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return bd < 18 * 18 ? best : -1;
  }
  function startDrag(e) { const p = pos(e), i = nearest(p); if (i >= 0) { S.drag = i; cv.style.cursor = 'grabbing'; needDraw = true; e.preventDefault(); } }
  function moveDrag(e) { if (S.drag < 0) return; const p = pos(e); S.pts[S.drag].u = Math.max(0.01, Math.min(0.99, p.u)); S.pts[S.drag].v = Math.max(0.01, Math.min(0.99, p.v)); recompute(); needDraw = true; e.preventDefault(); }
  function endDrag() { if (S.drag < 0) return; S.drag = -1; cv.style.cursor = 'grab'; }
  cv.style.cursor = 'grab';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setCount(S.pts.length + (e.shiftKey ? 10 : 1)); recompute(); syncLabels(); needDraw = true; announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setCount(S.pts.length - (e.shiftKey ? 10 : 1)); recompute(); syncLabels(); needDraw = true; announce(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('scatter-btn').click(); }
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); $('thread-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); S.show = 'hilbert'; syncLabels(); needDraw = true; }
    else if (e.key === '2') { e.preventDefault(); S.show = 'row'; syncLabels(); needDraw = true; }
    else if (e.key === '3') { e.preventDefault(); S.show = 'scatter'; syncLabels(); needDraw = true; }
  });

  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    live.textContent = S.pts.length + ' points. Tour length along the curve ' + fmt(lens.hilbert) + ', by height ' + fmt(lens.row) + ', in random order ' + fmt(lens.scatter) + '.';
  }

  // ---- loop ----
  let needDraw = true;
  function tick() { if (needDraw) { draw(); needDraw = false; } requestAnimationFrame(tick); }

  // ---- opening state ----
  S.pts = scatter(S.n);
  recompute(); syncLabels(); announce(); draw();
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, xy2d: xy2d_hilbert, d2xy: d2xy_hilbert, recompute, tourLen, orders, lens });
})();
