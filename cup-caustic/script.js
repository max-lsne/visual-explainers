/* The caustic of a circular mirror, found from the rays only.
   At each point P of the unit circle the ray reflects about the normal: r = u - 2 (u.n) n.
   The caustic is the envelope of the reflected rays. It is computed by crossing each ray with its
   neighbour, 1200 times around the circle, with no closed formula.
   Known answers: parallel light gives a nephroid, a source on the circle gives a cardioid. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const S = {
    mode: 'point',          // 'point' | 'parallel'
    aim: 210,               // degrees: the direction the light comes from
    dist: 100,              // hundredths of a radius: source distance (point mode)
    rays: 120,              // reflected chords drawn
    showRays: true,
    sweep: false, active: 0,
    dragging: false,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');


  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {bg: g('--bg'), ink: g('--ink'), mirror: g('--gold'), mirror2: g('--gold-text'), ray: g('--slate'), ray2: g('--slate-text'), caustic: g('--accent'), caustic2: g('--accent-text')};
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); draw(); });

  const cv = $('fig');
  const BASE_W = 520, BASE_H = 460;
  function fit(canvas, baseW, baseH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = canvas.clientWidth || baseW;
    const h = w * baseH / baseW;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // ---------- vector helpers ----------
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  function reflect(u, n) { const d = 2 * dot(u, n); return { x: u.x - d * n.x, y: u.y - d * n.y }; }
  function norm(v) { const m = Math.hypot(v.x, v.y) || 1; return { x: v.x / m, y: v.y / m }; }
  function meet(A, u, B, v) {
    const den = u.x * v.y - u.y * v.x;
    if (Math.abs(den) < 1e-7) return null;
    const t = ((B.x - A.x) * v.y - (B.y - A.y) * v.x) / den;
    return { x: A.x + t * u.x, y: A.y + t * u.y };
  }

  // ---------- optics ----------
  const aimRad = () => S.aim * Math.PI / 180;
  const sourcePt = () => { const a = aimRad(), d = S.dist / 100; return { x: d * Math.cos(a), y: d * Math.sin(a) }; };
  function incident(P) {                          // unit direction of the incoming ray at mirror point P
    if (S.mode === 'parallel') { const a = aimRad(); return { x: -Math.cos(a), y: -Math.sin(a) }; }
    return norm({ x: P.x - sourcePt().x, y: P.y - sourcePt().y });
  }
  function reflectedRay(phi) {                     // the point on the mirror and the reflected direction
    const P = { x: Math.cos(phi), y: Math.sin(phi) };
    const r = reflect(incident(P), P);            // outward normal n = P (unit circle)
    return { P, r };
  }
  function farHit(P, r) {                          // second intersection of the reflected ray with the circle
    const t = -2 * dot(P, r);
    return { x: P.x + t * r.x, y: P.y + t * r.y };
  }

  // ---------- caustic (envelope of the reflected rays) ----------
  function caustic() {
    const N = 1200, pts = [];
    let prev = reflectedRay(0);
    for (let i = 1; i <= N; i++) {
      const phi = TAU * i / N, cur = reflectedRay(phi);
      const m = meet(prev.P, prev.r, cur.P, cur.r);
      pts.push(m && Math.hypot(m.x, m.y) < 4 ? m : null);
      prev = cur;
    }
    return pts;
  }
  function causticAt(phi) {                         // the point where the ray at phi touches the curve
    const d = 1e-3, a = reflectedRay(phi), b = reflectedRay(phi + d);
    return meet(a.P, a.r, b.P, b.r);
  }

  // ---------- geometry / fit ----------
  const WORLD = 1.2;
  function frame(w, h) {
    const cx = w / 2, cy = h / 2;
    const scale = (Math.min(w, h) / 2 - 6) / WORLD;
    return { cx, cy, scale, X: (x) => cx + x * scale, Y: (y) => cy - y * scale };
  }

  // ---------- naming ----------
  function kind() {
    if (S.mode === 'parallel') return { name: 'nephroid', note: 'the curve you see in a cup', cusps: '2', known: true };
    const d = S.dist / 100;
    if (d < 0.08) return { name: 'almost a point', note: 'the light comes back to the centre', cusps: 'too small to see', known: false };
    if (Math.abs(d - 1) < 0.04) return { name: 'cardioid', note: 'the light is on the wall', cusps: '1', known: true };
    // a source inside has four cusps; one is outside the mirror when it is more than R/3 from the centre
    if (d < 1) return { name: 'no special name', note: 'the light is inside', cusps: d <= 1 / 3 ? '4' : '4, one outside the mirror', known: false };
    return { name: d >= 5.4 ? 'nearly a nephroid' : 'no special name', note: d >= 5.4 ? 'the light is far away' : 'the light is outside', cusps: '2', known: false };
  }

  // ---------- drawing ----------
  function drawMirror(ctx, F) {
    ctx.strokeStyle = withA(C.mirror, 0.9); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(F.cx, F.cy, F.scale, 0, TAU); ctx.stroke();
    ctx.fillStyle = withA(C.ink, 0.42); ctx.beginPath(); ctx.arc(F.cx, F.cy, 2, 0, TAU); ctx.fill();
  }

  function drawRays(ctx, F) {
    if (!S.showRays) return;
    ctx.strokeStyle = withA(C.ray, 0.26); ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i < S.rays; i++) {
      const phi = TAU * i / S.rays, { P, r } = reflectedRay(phi), Q = farHit(P, r);
      ctx.moveTo(F.X(P.x), F.Y(P.y)); ctx.lineTo(F.X(Q.x), F.Y(Q.y));
    }
    ctx.stroke();
  }

  function drawCaustic(ctx, F) {
    const pts = caustic();
    ctx.strokeStyle = C.caustic; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); let pen = false;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p) { pen = false; continue; }
      const x = F.X(p.x), y = F.Y(p.y);
      if (pen) ctx.lineTo(x, y); else { ctx.moveTo(x, y); pen = true; }
    }
    ctx.stroke();
  }

  function drawTouch(ctx, F) {
    // 46 rays, each with a dot where it touches the curve
    if (!S.showRays) return;
    const M = 46;
    ctx.fillStyle = withA(C.caustic2, 0.5);
    for (let i = 0; i < M; i++) {
      const t = causticAt(TAU * i / M);
      if (t && Math.hypot(t.x, t.y) < 4) { ctx.beginPath(); ctx.arc(F.X(t.x), F.Y(t.y), 1.6, 0, TAU); ctx.fill(); }
    }
  }

  function drawSource(ctx, F) {
    if (S.mode === 'parallel') {
      // incoming arrows on the lit side
      const a = aimRad(), d = { x: -Math.cos(a), y: -Math.sin(a) };
      ctx.strokeStyle = withA(C.mirror2, 0.8); ctx.lineWidth = 1.6;
      for (let k = -2; k <= 2; k++) {
        const off = k * 0.34, b = { x: -d.y, y: d.x };
        const s = { x: Math.cos(a) * WORLD + b.x * off, y: Math.sin(a) * WORLD + b.y * off };
        const e = { x: s.x + d.x * 0.3, y: s.y + d.y * 0.3 };
        ctx.beginPath(); ctx.moveTo(F.X(s.x), F.Y(s.y)); ctx.lineTo(F.X(e.x), F.Y(e.y)); ctx.stroke();
      }
      return;
    }
    const Sp = sourcePt();
    if (Math.hypot(Sp.x, Sp.y) <= WORLD) {
      ctx.fillStyle = C.mirror; ctx.beginPath(); ctx.arc(F.X(Sp.x), F.Y(Sp.y), 4.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.bg; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(F.X(Sp.x), F.Y(Sp.y), 4.5, 0, TAU); ctx.stroke();
    } else {
      const a = aimRad();
      const s = { x: Math.cos(a) * WORLD, y: Math.sin(a) * WORLD };
      const e = { x: s.x - Math.cos(a) * 0.26, y: s.y - Math.sin(a) * 0.26 };
      ctx.strokeStyle = withA(C.mirror2, 0.85); ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(F.X(s.x), F.Y(s.y)); ctx.lineTo(F.X(e.x), F.Y(e.y)); ctx.stroke();
    }
  }

  function drawActive(ctx, F) {
    const phi = TAU * S.active, { P, r } = reflectedRay(phi), Q = farHit(P, r);
    // incident leg
    let A0;
    if (S.mode === 'parallel') { const u = incident(P); A0 = { x: P.x - u.x * 0.42, y: P.y - u.y * 0.42 }; }
    else { const Sp = sourcePt(); A0 = Math.hypot(Sp.x, Sp.y) <= WORLD + 0.5 ? Sp : { x: P.x - incident(P).x * 0.42, y: P.y - incident(P).y * 0.42 }; }
    ctx.strokeStyle = withA(C.ray2, 0.9); ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.moveTo(F.X(A0.x), F.Y(A0.y)); ctx.lineTo(F.X(P.x), F.Y(P.y)); ctx.stroke();
    // reflected chord, bright
    ctx.strokeStyle = C.caustic2; ctx.lineWidth = 2.3;
    ctx.beginPath(); ctx.moveTo(F.X(P.x), F.Y(P.y)); ctx.lineTo(F.X(Q.x), F.Y(Q.y)); ctx.stroke();
    // landing point
    ctx.fillStyle = C.mirror2; ctx.beginPath(); ctx.arc(F.X(P.x), F.Y(P.y), 2.8, 0, TAU); ctx.fill();
    // the point where it touches the curve
    const t = causticAt(phi);
    if (t && Math.hypot(t.x, t.y) < 4) {
      ctx.fillStyle = C.caustic; ctx.beginPath(); ctx.arc(F.X(t.x), F.Y(t.y), 4, 0, TAU); ctx.fill();
      ctx.strokeStyle = C.bg; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(F.X(t.x), F.Y(t.y), 4, 0, TAU); ctx.stroke();
    }
  }

  function draw() {
    const { ctx, w, h } = fit(cv, BASE_W, BASE_H);
    ctx.clearRect(0, 0, w, h);
    const F = frame(w, h);
    drawRays(ctx, F);
    drawMirror(ctx, F);
    drawCaustic(ctx, F);
    drawTouch(ctx, F);
    drawSource(ctx, F);
    drawActive(ctx, F);
    setVerdict();
  }

  // ---------- readings / verdict ----------
  function updateReading() {
    const k = kind();
    $('r-kind').textContent = k.name;
    $('r-cusps').textContent = k.cusps;
  }
  function setVerdict() {
    const k = kind();
    $('verdict').classList.toggle('v-good', k.known);
    $('verdict-text').textContent = k.known ? 'The curve is a ' + k.name : k.name === 'almost a point' ? 'The curve is almost a point' : 'The bright curve';
    $('verdict-sub').textContent = k.note;
  }

  // ---------- animation ----------
  function tick() {
    if (S.sweep && !RM.matches) { S.active = (S.active + 1 / 420) % 1; draw(); }
    requestAnimationFrame(tick);
  }
  function setSweep(p) {
    // with reduced motion each press moves the ray by one step
    if (p && RM.matches) { p = false; S.active = (S.active + 1 / 24) % 1; draw(); }
    S.sweep = p; $('run-btn').textContent = p ? 'Stop' : 'Follow one ray';
  }

  // ---------- controls ----------
  const aimEl = $('aim'), distEl = $('dist'), raysEl = $('rays');
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('aim-v').textContent = S.aim + '°';
    $('dist-v').textContent = (S.dist / 100).toFixed(2) + ' R';
    $('rays-v').textContent = S.rays;
    aimEl.value = S.aim; distEl.value = S.dist; raysEl.value = S.rays;
    fillSlider(aimEl, S.aim, 0, 359); fillSlider(distEl, S.dist, 0, 600); fillSlider(raysEl, S.rays, 16, 220);
    $('dist-ctl').hidden = S.mode === 'parallel';
    document.querySelectorAll('#mode-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === S.mode ? 'true' : 'false'));
    $('rays-btn').textContent = S.showRays ? 'Hide rays' : 'Show rays';
  }
  function changed() { syncLabels(); updateReading(); draw(); }
  function setMode(m) { S.mode = m; changed(); announce(); }
  function announce() { const k = kind(); live.textContent = 'Curve: ' + k.name + ', ' + k.note + '. Cusps: ' + k.cusps + '.'; }

  aimEl.addEventListener('input', () => { S.aim = +aimEl.value; changed(); });
  distEl.addEventListener('input', () => { S.dist = +distEl.value; changed(); });
  raysEl.addEventListener('input', () => { S.rays = +raysEl.value; syncLabels(); draw(); });
  document.querySelectorAll('#mode-seg button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m)));
  [aimEl, distEl].forEach((el) => el.addEventListener('change', announce));
  $('rays-btn').addEventListener('click', () => { S.showRays = !S.showRays; syncLabels(); draw(); });
  $('run-btn').addEventListener('click', () => setSweep(!S.sweep));

  // ---------- drag: move the source / aim the sheet ----------
  function worldFromEvent(e) {
    const rect = cv.getBoundingClientRect(), F = frame(rect.width, rect.width * BASE_H / BASE_W), t = e.touches ? e.touches[0] : e;
    return { x: (t.clientX - rect.left - F.cx) / F.scale, y: -(t.clientY - rect.top - F.cy) / F.scale };
  }
  function placeFrom(q) {
    const a = Math.atan2(q.y, q.x);
    S.aim = ((Math.round(a * 180 / Math.PI) % 360) + 360) % 360;
    if (S.mode === 'point') S.dist = Math.max(0, Math.min(600, Math.round(Math.hypot(q.x, q.y) * 20) * 5));
  }
  // on touch only a grab near the light starts a drag, so a swipe elsewhere still scrolls the page
  function nearLight(q) {
    const far = S.mode === 'parallel' || S.dist / 100 > WORLD, a = aimRad(), at = far ? { x: Math.cos(a) * WORLD, y: Math.sin(a) * WORLD } : sourcePt();
    return Math.hypot(q.x - at.x, q.y - at.y) < 0.28;
  }
  function startDrag(e) { if (e.touches && !nearLight(worldFromEvent(e))) return; S.dragging = true; placeFrom(worldFromEvent(e)); changed(); cv.style.cursor = 'grabbing'; e.preventDefault(); }
  function moveDrag(e) { if (!S.dragging) return; placeFrom(worldFromEvent(e)); changed(); e.preventDefault(); }
  function endDrag() { if (S.dragging) { S.dragging = false; cv.style.cursor = 'crosshair'; draw(); announce(); } }
  cv.style.cursor = 'crosshair';
  cv.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  cv.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === ' ') { e.preventDefault(); setSweep(!S.sweep); }
    else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); setMode(S.mode === 'parallel' ? 'point' : 'parallel'); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('rays-btn').click(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); S.aim = (S.aim + 354) % 360; changed(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); S.aim = (S.aim + 6) % 360; changed(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (S.mode === 'point') { S.dist = Math.min(600, S.dist + 10); changed(); } }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (S.mode === 'point') { S.dist = Math.max(0, S.dist - 10); changed(); } }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) setSweep(false); draw(); });
  window.addEventListener('resize', draw);

  // ---------- opening state ----------
  S.active = RM.matches ? 0.14 : 0;
  syncLabels(); updateReading(); draw();
  announce();
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, caustic, reflectedRay, kind });
})();
