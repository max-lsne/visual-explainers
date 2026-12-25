/* Shortest path around obstacles: visibility graph + Dijkstra.
   Points: the start, the goal and every block corner. Two points are linked when the straight line
   between them crosses no block. Link weight = length. Dijkstra with a plain array scan, O(V^2):
   V is small here. */
(() => {
  'use strict';

  const SCENES = { blocks: 'Blocks', slabs: 'Slabs', scatter: 'Small blocks' };

  const S = {
    scene: 'blocks',
    density: 5,
    seed: 11,
    showGraph: false,
    start: { x: 0.08, y: 0.9 },
    goal: { x: 0.92, y: 0.1 },
    replay: false,
    k: 0,        // how many settled points the replay shows
    end: 'goal', // which dot the arrow keys move
    t0: 0,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');


  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (k) => s.getPropertyValue(k).trim();
    C = {bg: g('--bg'), panel: g('--panel'), ink: g('--ink'), slate: g('--slate'), accent: g('--accent'), teal: g('--teal'), gold: g('--gold')};
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); needDraw = true; });

  // ---- geometry ----
  const EPS = 1e-9;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function rectPoly(x, y, w, h) { return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]; }
  function orient(poly) { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p.x * q.y - q.x * p.y; } return a > 0 ? 1 : -1; }
  function insideConvex(p, poly) { const s = poly._o; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if (s * cross(a, b, p) <= EPS) return false; } return true; }
  function segProper(a, b, c, d) { const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d); return (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))); }

  let obstacles = [], edges = [];
  function buildScene() {
    const r = mulberry32((S.seed * 2654435761) >>> 0);
    let spec;
    if (S.scene === 'blocks') spec = { n: S.density + 1, wlo: 0.08, whi: 0.18, hlo: 0.08, hhi: 0.18, pad: 0.045 };
    else if (S.scene === 'slabs') spec = { n: Math.max(3, S.density - 1), wlo: 0.06, whi: 0.30, hlo: 0.06, hhi: 0.30, pad: 0.06 };
    else spec = { n: S.density + 4, wlo: 0.05, whi: 0.11, hlo: 0.05, hhi: 0.11, pad: 0.035 };
    const blocks = []; let tries = 0;
    while (blocks.length < spec.n && tries < 600) {
      tries++;
      const w = spec.wlo + r() * (spec.whi - spec.wlo), h = spec.hlo + r() * (spec.hhi - spec.hlo);
      const x = 0.1 + r() * (0.8 - w), y = 0.1 + r() * (0.8 - h);
      let ok = true;
      for (const b of blocks) { if (x < b.x + b.w + spec.pad && x + w + spec.pad > b.x && y < b.y + b.h + spec.pad && y + h + spec.pad > b.y) { ok = false; break; } }
      if (ok) blocks.push({ x, y, w, h });
    }
    obstacles = blocks.map((b) => { const p = rectPoly(b.x, b.y, b.w, b.h); p._o = orient(p); return p; });
    edges = []; for (const poly of obstacles) for (let i = 0; i < poly.length; i++) edges.push({ a: poly[i], b: poly[(i + 1) % poly.length] });
    if (!freeSpace(S.start)) S.start = findFree(r);
    if (!freeSpace(S.goal)) S.goal = findFree(r);
  }
  function freeSpace(p) { if (p.x < 0.008 || p.x > 0.992 || p.y < 0.008 || p.y > 0.992) return false; for (const poly of obstacles) if (insideConvex(p, poly)) return false; return true; }
  function findFree(r) { for (let i = 0; i < 500; i++) { const p = { x: 0.05 + r() * 0.9, y: 0.05 + r() * 0.9 }; if (freeSpace(p)) return p; } return { x: 0.5, y: 0.5 }; }
  function visible(p, q) { for (const e of edges) if (segProper(p, q, e.a, e.b)) return false; const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; for (const poly of obstacles) if (insideConvex(m, poly)) return false; return true; }

  // ---- graph + Dijkstra ----
  let nodes = [], adj = [];
  function buildGraph() {
    nodes = [{ x: S.start.x, y: S.start.y }, { x: S.goal.x, y: S.goal.y }];
    for (const poly of obstacles) for (const v of poly) nodes.push({ x: v.x, y: v.y });
    const N = nodes.length; adj = Array.from({ length: N }, () => []);
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      if (visible(nodes[i], nodes[j])) { const w = dist(nodes[i], nodes[j]); adj[i].push({ to: j, w }); adj[j].push({ to: i, w }); }
    }
  }
  let order = [], prev = [], D = [], path = [], length = Infinity, settledCount = 0, goalRank = Infinity;
  function dijkstra() {
    const N = nodes.length; D = new Array(N).fill(Infinity); prev = new Array(N).fill(-1); order = [];
    const done = new Array(N).fill(false); D[0] = 0;
    for (let it = 0; it < N; it++) {
      let u = -1, best = Infinity; for (let i = 0; i < N; i++) if (!done[i] && D[i] < best) { best = D[i]; u = i; }
      if (u < 0) break; done[u] = true; order.push(u);
      if (u === 1) break;
      for (const e of adj[u]) if (D[u] + e.w < D[e.to]) { D[e.to] = D[u] + e.w; prev[e.to] = u; }
    }
    settledCount = order.length;
    goalRank = order.indexOf(1);
    if (!isFinite(D[1])) { path = []; length = Infinity; return; }
    path = []; for (let u = 1; u >= 0; u = prev[u]) path.push(nodes[u]); path.reverse();
    length = D[1];
  }
  function recompute() { buildGraph(); dijkstra(); }
  function rebuild() { buildScene(); recompute(); needDraw = true; if (S.replay) startReplay(); }

  // ---- canvas ----
  const cv = $('fig');
  function fit() { const dpr = Math.min(window.devicePixelRatio || 1, 2.5); const w = cv.clientWidth || 520; cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return { ctx, w }; }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0, 2), 16)},${parseInt(c.slice(2, 4), 16)},${parseInt(c.slice(4, 6), 16)},${a})`; }
  let FR = null;
  function frame(w) { const pad = Math.max(10, w * 0.03), s = w - 2 * pad; FR = { X: (u) => pad + u * s, Y: (v) => pad + v * s, s, pad }; return FR; }

  function draw() {
    const { ctx, w } = fit();
    const F = frame(w);
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = C.panel; ctx.fillRect(F.X(0), F.Y(0), F.s, F.s);

    const revealing = S.replay && S.k < settledCount;
    const kShow = S.replay ? S.k : settledCount;

    // faint full graph
    if (S.showGraph && !S.replay) {
      ctx.strokeStyle = withA(C.slate, 0.22); ctx.lineWidth = 0.6; ctx.beginPath();
      for (let i = 0; i < nodes.length; i++) for (const e of adj[i]) if (e.to > i) { ctx.moveTo(F.X(nodes[i].x), F.Y(nodes[i].y)); ctx.lineTo(F.X(nodes[e.to].x), F.Y(nodes[e.to].y)); }
      ctx.stroke();
    }

    // obstacles
    ctx.fillStyle = withA(C.ink, 0.9);
    for (const poly of obstacles) { ctx.beginPath(); for (let i = 0; i < poly.length; i++) { const p = poly[i]; i ? ctx.lineTo(F.X(p.x), F.Y(p.y)) : ctx.moveTo(F.X(p.x), F.Y(p.y)); } ctx.closePath(); ctx.fill(); }

    // the straight line, for comparison
    ctx.save(); ctx.setLineDash([4, 5]); ctx.strokeStyle = withA(C.teal, 0.6); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(F.X(S.start.x), F.Y(S.start.y)); ctx.lineTo(F.X(S.goal.x), F.Y(S.goal.y)); ctx.stroke(); ctx.restore();

    // during replay: the shortest-route tree behind the frontier, and settled nodes
    if (S.replay) {
      ctx.strokeStyle = withA(C.teal, 0.4); ctx.lineWidth = 1; ctx.beginPath();
      for (let r = 0; r < kShow && r < order.length; r++) { const u = order[r]; if (prev[u] >= 0) { ctx.moveTo(F.X(nodes[u].x), F.Y(nodes[u].y)); ctx.lineTo(F.X(nodes[prev[u]].x), F.Y(nodes[prev[u]].y)); } }
      ctx.stroke();
      for (let r = 0; r < kShow && r < order.length; r++) { const n = nodes[order[r]]; ctx.fillStyle = withA(C.teal, 0.5); ctx.beginPath(); ctx.arc(F.X(n.x), F.Y(n.y), 3, 0, Math.PI * 2); ctx.fill(); }
      // the frontier node just settled
      if (revealing && kShow > 0) { const n = nodes[order[kShow - 1]]; ctx.fillStyle = C.teal; ctx.beginPath(); ctx.arc(F.X(n.x), F.Y(n.y), 4.5, 0, Math.PI * 2); ctx.fill(); }
    }

    // the shortest path, drawn when there is no replay or once the replay has reached the goal
    const showPath = path.length > 1 && (!S.replay || S.k >= goalRank + 1 || S.k >= settledCount);
    if (showPath) {
      ctx.strokeStyle = C.gold; ctx.lineWidth = 2.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); for (let i = 0; i < path.length; i++) { const p = path[i]; i ? ctx.lineTo(F.X(p.x), F.Y(p.y)) : ctx.moveTo(F.X(p.x), F.Y(p.y)); } ctx.stroke();
      ctx.fillStyle = C.gold;
      for (let i = 1; i < path.length - 1; i++) { ctx.beginPath(); ctx.arc(F.X(path[i].x), F.Y(path[i].y), 3.2, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = C.bg; ctx.lineWidth = 1.1; ctx.stroke(); }
    }

    // endpoints
    drawEnd(ctx, F, S.start, C.accent);
    drawEnd(ctx, F, S.goal, C.teal);

    updateReading();
  }
  function drawEnd(ctx, F, n, col) {
    const x = F.X(n.x), y = F.Y(n.y);
    ctx.fillStyle = withA(col, 0.22); ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.bg; ctx.lineWidth = 1.8; ctx.stroke();
  }

  function updateReading() {
    const straight = dist(S.start, S.goal);
    const reach = isFinite(length);
    $('r-len').textContent = reach ? length.toFixed(3) : 'none';
    $('r-straight').textContent = straight.toFixed(3);
    const det = reach && straight > 0 ? length / straight : Infinity;
    $('r-detour').textContent = reach ? '×' + det.toFixed(2) : 'none';
    $('r-bends').textContent = reach ? Math.max(0, path.length - 2).toLocaleString() : 'none';
    $('r-settled').textContent = settledCount.toLocaleString() + ' / ' + nodes.length;
    const v = $('verdict'); v.classList.remove('v-good', 'v-info', 'v-warn', 'v-bad');
    if (!reach) { v.classList.add('v-bad'); $('verdict-text').textContent = 'No clear route to the goal'; $('verdict-sub').textContent = ''; return; }
    if (det < 1.001) { v.classList.add('v-good'); $('verdict-text').textContent = 'The goal is in sight: a straight line'; }
    else if (det < 1.12) { v.classList.add('v-good'); $('verdict-text').textContent = 'Small detour'; }
    else if (det < 1.5) { v.classList.add('v-info'); $('verdict-text').textContent = 'Medium detour'; }
    else { v.classList.add('v-warn'); $('verdict-text').textContent = 'Long detour'; }
    $('verdict-sub').textContent = '×' + det.toFixed(2) + ' the straight line';
  }

  // ---- replay ----
  // with reduced motion the finished search is shown at once
  function restartReplay() { S.k = RM.matches ? settledCount : 0; S.t0 = 0; S.holdT = 0; }
  function startReplay() { S.replay = true; restartReplay(); $('replay-btn').textContent = 'Stop the search'; needDraw = true; }
  function stopReplay() { S.replay = false; $('replay-btn').textContent = 'Show the search'; needDraw = true; }

  // ---- controls ----
  const dEl = $('density');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('density-v').textContent = S.density; dEl.value = S.density; fillSlider(dEl, S.density);
    document.querySelectorAll('#scene-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === S.scene ? 'true' : 'false'));
    $('graph-btn').setAttribute('aria-pressed', S.showGraph ? 'true' : 'false');
  }

  document.querySelectorAll('#scene-seg button').forEach((b) => { b.addEventListener('click', () => { if (S.scene === b.dataset.s) return; S.scene = b.dataset.s; syncLabels(); rebuild(); announce(); }); });
  dEl.addEventListener('input', () => { S.density = +dEl.value; syncLabels(); rebuild(); });
  dEl.addEventListener('change', announce);
  $('graph-btn').addEventListener('click', () => { S.showGraph = !S.showGraph; syncLabels(); needDraw = true; });
  $('replay-btn').addEventListener('click', () => { if (S.replay) stopReplay(); else startReplay(); });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; rebuild(); announce(); });

  // ---- pointer ----
  function pointToUnit(ev) { const r = cv.getBoundingClientRect(); const F = FR || frame(cv.clientWidth || 520); return { x: (ev.clientX - r.left - F.pad) / F.s, y: (ev.clientY - r.top - F.pad) / F.s }; }
  let dragging = -1;
  function moveEnd(p) { if (!freeSpace(p)) return; if (dragging === 0) S.start = p; else S.goal = p; recompute(); if (S.replay) restartReplay(); needDraw = true; }
  const grab = (ev) => { const p = pointToUnit(ev), ds = dist(p, S.start), dg = dist(p, S.goal); return { p, end: ds <= dg ? 0 : 1, near: Math.min(ds, dg) < 0.09 }; };
  // on touch only a grab near a dot starts a drag, so a swipe elsewhere still scrolls the page
  cv.addEventListener('touchstart', (e) => { if (grab(e.touches[0]).near) e.preventDefault(); }, { passive: false });
  cv.addEventListener('pointerdown', (e) => { const g = grab(e); if (e.pointerType === 'touch' && !g.near) return; dragging = g.end; cv.setPointerCapture(e.pointerId); moveEnd(g.p); });
  cv.addEventListener('pointermove', (e) => { if (dragging >= 0) moveEnd(pointToUnit(e)); });
  cv.addEventListener('pointercancel', () => { dragging = -1; });
  cv.addEventListener('pointerup', () => { if (dragging >= 0) { dragging = -1; announce(); } });

  cv.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter') { S.end = S.end === 'goal' ? 'start' : 'goal'; live.textContent = 'Arrow keys now move the ' + S.end + '.'; return; }
    const step = e.shiftKey ? 0.04 : 0.012, p = { x: S[S.end].x, y: S[S.end].y };
    if (e.key === 'ArrowLeft') p.x -= step; else if (e.key === 'ArrowRight') p.x += step;
    else if (e.key === 'ArrowUp') p.y -= step; else if (e.key === 'ArrowDown') p.y += step; else return;
    e.preventDefault(); p.x = Math.max(0.008, Math.min(0.992, p.x)); p.y = Math.max(0.008, Math.min(0.992, p.y));
    if (freeSpace(p)) { S[S.end] = p; recompute(); if (S.replay) restartReplay(); needDraw = true; announce(); }
  });

  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.density = Math.min(+dEl.max, S.density + 1); syncLabels(); rebuild(); announce(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.density = Math.max(+dEl.min, S.density - 1); syncLabels(); rebuild(); announce(); }
    else if (e.key === 'g' || e.key === 'G') { e.preventDefault(); $('graph-btn').click(); }
    else if (e.key === ' ') { e.preventDefault(); $('replay-btn').click(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches && S.replay) stopReplay(); });
  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    const straight = dist(S.start, S.goal);
    if (!isFinite(length)) { live.textContent = SCENES[S.scene] + ', ' + obstacles.length + ' blocks: no clear route to the goal.'; return; }
    const det = length / straight;
    live.textContent = SCENES[S.scene] + ', ' + obstacles.length + ' blocks: the shortest route is ' + length.toFixed(2) + ' long, ' + det.toFixed(2) + ' times the straight line, with ' + Math.max(0, path.length - 2) + ' bends. Dijkstra settled ' + settledCount + ' of ' + nodes.length + ' points.';
  }

  let needDraw = true;
  function tick(t) {
    if (S.replay && !RM.matches) {
      if (!S.t0) S.t0 = t;
      const perStep = 90; // ms per settled node
      const target = Math.min(settledCount, Math.floor((t - S.t0) / perStep));
      if (target !== S.k) { S.k = target; needDraw = true; }
      if (S.k >= settledCount) { // hold the finished path a moment, then loop
        if (!S.holdT) S.holdT = t;
        if (t - S.holdT > 1600) { S.k = 0; S.t0 = t; S.holdT = 0; }
        needDraw = true;
      } else { S.holdT = 0; }
    }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  rebuild(); syncLabels(); announce(); draw();
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, rebuild, visible, dist, graph: () => ({ nodes, adj }), route: () => ({ path, length }) });
})();
