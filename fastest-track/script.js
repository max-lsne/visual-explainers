/* Brachistochrone: three frictionless beads race from A to B.
   Tracks: a straight line, a circle arc that starts vertical at A, and the cycloid through A and B,
   x = a (t - sin t), y = a (1 - cos t), with a and the end angle found by bisection.
   Each bead is simulated from rest with the acceleration g * dy/ds along its track. The race you see
   and the times on the page come from the same simulation. World units: 560 x 330, scaled to the canvas. */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const WORLD_W = 560, WORLD_H = 330;
  const A = { x: 64, y: 46 };               // start, world units
  const G = 1400;                            // gravity, world px / s^2
  const REC = 1 / 120;                       // playback sample step

  const S = {
    reach: 320, drop: 150,
    playing: false, t0: 0, elapsed: 0, done: false,
    dragging: false,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');


  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {bg: g('--bg'), rule: g('--rule'), ink: g('--ink'), ink3: g('--ink-3'), slate: g('--slate'), slateText: g('--slate-text'), gold: g('--gold'), goldText: g('--gold-text'), accent: g('--accent'), accentText: g('--accent-text'), good: g('--good'), goodText: g('--good-text')};
  }
  readColors();
  const mq = matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener && mq.addEventListener('change', () => { readColors(); draw(); });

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

  const mech = $('mech'), trace = $('trace');

  // ---------- track construction (world units) ----------
  function makeTrack(points) {
    const s = [0];
    for (let i = 1; i < points.length; i++) s.push(s[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
    const L = s[s.length - 1] || 1;
    const posAt = (d) => {
      d = Math.max(0, Math.min(L, d));
      let lo = 0, hi = points.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < d) lo = m + 1; else hi = m; }
      const i = Math.max(1, lo), t = (d - s[i - 1]) / ((s[i] - s[i - 1]) || 1);
      return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * t, y: points[i - 1].y + (points[i].y - points[i - 1].y) * t };
    };
    return { points, L, posAt, depthAt: (d) => posAt(d).y - A.y };
  }

  function lineTrack(B) {
    const pts = []; const N = 160;
    for (let i = 0; i <= N; i++) { const t = i / N; pts.push({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t }); }
    return makeTrack(pts);
  }

  function circleTrack(B) {
    // circle through A and B, tangent to the vertical at A: centre level with A
    const bx = B.x - A.x, by = B.y - A.y;
    const R = (bx * bx + by * by) / (2 * bx);
    const cx = A.x + R, cy = A.y;
    const angA = Math.PI;                         // A sits left of centre
    const angB = Math.atan2(B.y - cy, B.x - cx);  // in (0, pi)
    const pts = []; const N = 180;
    for (let i = 0; i <= N; i++) { const ang = angA + (angB - angA) * i / N; pts.push({ x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) }); }
    return makeTrack(pts);
  }

  function cycloidTrack(B) {
    const bx = B.x - A.x, by = B.y - A.y;
    const ratio = bx / by;                         // (theta - sin)/(1 - cos)
    let lo = 1e-4, hi = TAU - 1e-4;
    const f = (th) => (th - Math.sin(th)) / (1 - Math.cos(th));
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) < ratio) lo = m; else hi = m; }
    const thB = (lo + hi) / 2;
    const a = by / (1 - Math.cos(thB));
    const pts = []; const N = 200;
    for (let i = 0; i <= N; i++) { const th = thB * i / N; pts.push({ x: A.x + a * (th - Math.sin(th)), y: A.y + a * (1 - Math.cos(th)) }); }
    return Object.assign(makeTrack(pts), { a, thB });
  }

  // ---------- simulate one descent: real constrained dynamics from rest ----------
  function simulate(track) {
    const dt = 1 / 480, maxT = 15, ds = 0.6;
    let s = 0, v = 0, t = 0;
    const rec = [0];
    let nextRec = REC;
    while (s < track.L && t < maxT) {
      const p0 = track.posAt(s), p1 = track.posAt(Math.min(track.L, s + ds));
      const dl = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
      const sinb = (p1.y - p0.y) / dl;             // downward component per unit length
      v += G * sinb * dt;
      if (v < 0) v = 0;
      s += v * dt; t += dt;
      while (nextRec <= t) { rec.push(Math.min(s, track.L)); nextRec += REC; }
    }
    rec.push(track.L);
    return { T: t, rec, L: track.L };
  }

  // ---------- build & solve the current geometry ----------
  let tracks = null, sims = null, Tmax = 1, order = null;
  function rebuild() {
    const B = { x: A.x + S.reach, y: A.y + S.drop };
    tracks = {
      line: lineTrack(B),
      arc: circleTrack(B),
      cyc: cycloidTrack(B),
      B,
    };
    sims = { line: simulate(tracks.line), arc: simulate(tracks.arc), cyc: simulate(tracks.cyc) };
    Tmax = Math.max(sims.line.T, sims.arc.T, sims.cyc.T);
    order = [['line', sims.line.T], ['arc', sims.arc.T], ['cyc', sims.cyc.T]].sort((p, q) => p[1] - q[1]);
    // does the cycloid dip below B?
    let maxY = -1e9; tracks.cyc.points.forEach(p => { if (p.y > maxY) maxY = p.y; });
    tracks.cycDips = maxY > B.y + 1.5;
    updateTimes();
  }

  function sampleRec(sim, elapsed) {
    const q = elapsed / REC, i = Math.floor(q), a = sim.rec[i], b = sim.rec[i + 1];
    return elapsed >= sim.T || b === undefined ? sim.L : a + (b - a) * (q - i);
  }

  // ---------- drawing ----------
  function drawMech() {
    const { ctx, w, h } = fit(mech, WORLD_W, WORLD_H);
    ctx.clearRect(0, 0, w, h);
    const k = w / WORLD_W;
    const SX = (x) => x * k, SY = (y) => y * k;

    // the level of B
    ctx.strokeStyle = withA(C.slate, 0.4); ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(SX(A.x) - 6, SY(tracks.B.y)); ctx.lineTo(w - 6, SY(tracks.B.y)); ctx.stroke(); ctx.setLineDash([]);

    const drawPath = (track, style, lw, dash) => {
      ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.setLineDash(dash || []);
      ctx.beginPath();
      track.points.forEach((p, i) => i ? ctx.lineTo(SX(p.x), SY(p.y)) : ctx.moveTo(SX(p.x), SY(p.y)));
      ctx.stroke(); ctx.setLineDash([]);
    };
    drawPath(tracks.line, withA(C.slate, 0.85), 1.6);
    drawPath(tracks.arc, withA(C.gold, 0.9), 1.8);
    drawPath(tracks.cyc, C.accent, 2.6);

    // start & target
    const a = { x: SX(A.x), y: SY(A.y) }, b = { x: SX(tracks.B.x), y: SY(tracks.B.y) };
    ctx.fillStyle = C.goldText; ctx.beginPath(); ctx.arc(a.x, a.y, 5, 0, TAU); ctx.fill();
    label(ctx, 'A', a.x - 12, a.y - 2, C.goldText, 'center');
    ctx.fillStyle = C.good; ctx.beginPath(); ctx.arc(b.x, b.y, 5.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.bg; ctx.lineWidth = 1.5; ctx.stroke();
    label(ctx, 'B', b.x + 14, b.y + 2, C.goodText, 'center');

    // beads
    const beadOrder = [['line', C.slateText], ['arc', C.gold], ['cyc', C.accentText]];
    let elapsed = S.elapsed;
    if (RM.matches && !S.playing && !S.done) elapsed = Tmax * 0.52; // with reduced motion: a still from the middle of the race
    beadOrder.forEach(([key, col]) => {
      const sim = sims[key], track = tracks[key];
      const s = sampleRec(sim, elapsed);
      const p = track.posAt(s);
      const finished = elapsed >= sim.T - 1e-3;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(SX(p.x), SY(p.y), key === 'cyc' ? 6 : 5, 0, TAU); ctx.fill();
      if (finished) { ctx.strokeStyle = C.good; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(SX(p.x), SY(p.y), 9, 0, TAU); ctx.stroke(); }
    });

    if (tracks.cycDips) label(ctx, 'the cycloid goes below B', SX(A.x) + 2, h - 14, C.accentText, 'left');
  }

  function withA(hex, a) {
    const c = hex.replace('#', '');
    if (c.length < 6) return hex;
    const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  }
  function label(ctx, t, x, y, col, align) {
    ctx.fillStyle = col; ctx.font = '12px ui-monospace, monospace';
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }

  // ---------- the chart: part of the track done against time ----------
  function drawTrace() {
    const { ctx, w, h } = fit(trace, 560, 150);
    ctx.clearRect(0, 0, w, h);
    const padL = 36, padR = 20, padT = 16, padB = 24;
    const x0 = padL, x1 = w - padR, y0 = padT, y1 = h - padB;
    const X = (t) => x0 + (x1 - x0) * Math.min(1, t / Tmax);
    const Y = (f) => y1 - (y1 - y0) * f;

    // frame + finish line
    ctx.strokeStyle = C.rule; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = withA(C.good, 0.6); ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.stroke(); ctx.setLineDash([]);
    label(ctx, 'finish', x0 + 4, y0 - 7, C.goodText, 'left');

    const curves = [['line', C.slate], ['arc', C.gold], ['cyc', C.accent]];
    curves.forEach(([key, col]) => {
      const sim = sims[key];
      ctx.strokeStyle = col; ctx.lineWidth = key === 'cyc' ? 2.4 : 1.8;
      ctx.beginPath();
      const steps = 120;
      for (let i = 0; i <= steps; i++) {
        const t = Tmax * i / steps;
        const s = sampleRec(sim, t), f = s / sim.L;
        const px = X(t), py = Y(f);
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.stroke();
      const fx = X(sim.T);
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(fx, Y(1), 3.4, 0, TAU); ctx.fill();
    });

    // time cursor
    if (S.playing || S.done) {
      const cx = X(Math.min(Tmax, S.elapsed));
      ctx.strokeStyle = withA(C.ink, 0.5); ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(cx, y0); ctx.lineTo(cx, y1); ctx.stroke(); ctx.setLineDash([]);
    }
    // time axis ticks
    for (let tt = 0; tt <= Tmax + 1e-6; tt += Math.max(0.5, Math.round(Tmax / 3 * 2) / 2)) {
      label(ctx, tt.toFixed(1) + ' s', X(tt), y1 + 12, C.ink3, 'center');
    }
  }

  // ---------- readouts ----------
  // the difference of two times as they are shown, so that the numbers on the page add up
  const gap = (slow, fast) => Math.round(slow * 100) / 100 - Math.round(fast * 100) / 100;
  function updateTimes() {
    $('r-line').textContent = sims.line.T.toFixed(2) + ' s';
    $('r-arc').textContent = sims.arc.T.toFixed(2) + ' s';
    $('r-cyc').textContent = sims.cyc.T.toFixed(2) + ' s';
    const gain = gap(sims.line.T, sims.cyc.T);
    $('r-margin').textContent = gain.toFixed(2) + ' s (' + (gain / sims.line.T * 100).toFixed(0) + '%)';
  }

  const NAME = { line: 'straight line', arc: 'circle arc', cyc: 'cycloid' };
  function result() {
    const [first, second] = order, d = gap(second[1], first[1]);
    return 'The ' + NAME[first[0]] + ' is first, the ' + NAME[second[0]] + ' is ' + (d < 0.005 ? 'less than 0.01' : d.toFixed(2)) + ' s behind';
  }
  function setVerdict() {
    const v = $('verdict'); v.classList.remove('v-good', 'v-info');
    if (S.done) { v.classList.add('v-good'); $('verdict-text').textContent = result(); }
    else if (S.playing) { v.classList.add('v-info'); $('verdict-text').textContent = 'Racing'; }
    else $('verdict-text').textContent = 'Ready';
    $('verdict-sub').textContent = S.playing ? S.elapsed.toFixed(2) + ' s' : '';
  }

  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }

  function draw() { drawMech(); drawTrace(); setVerdict(); }

  // ---------- animation ----------
  function tick(t) {
    if (S.playing && !RM.matches) {
      if (!S.t0) S.t0 = t;
      S.elapsed = (t - S.t0) / 1000;
      if (S.elapsed >= Tmax) { S.elapsed = Tmax; S.playing = false; S.done = true; announceResult(); }
      draw();
    }
    requestAnimationFrame(tick);
  }

  function drop() {
    if (RM.matches) { S.done = true; S.playing = false; S.elapsed = Tmax; draw(); announceResult(); return; }
    S.playing = true; S.done = false; S.t0 = 0; S.elapsed = 0; draw();
  }
  function reset() { S.playing = false; S.done = false; S.t0 = 0; S.elapsed = 0; draw(); }

  function announceResult() {
    live.textContent = result() + '.';
  }

  // ---------- controls ----------
  const reachEl = $('reach'), dropEl = $('drop');
  reachEl.value = S.reach; dropEl.value = S.drop;
  function syncLabels() {
    $('reach-v').textContent = S.reach; $('drop-v').textContent = S.drop;
    fillSlider(reachEl, S.reach, 120, 420); fillSlider(dropEl, S.drop, 40, 220);
  }
  reachEl.addEventListener('input', () => { S.reach = +reachEl.value; syncLabels(); rebuild(); reset(); });
  dropEl.addEventListener('input', () => { S.drop = +dropEl.value; syncLabels(); rebuild(); reset(); });

  [reachEl, dropEl].forEach((el) => el.addEventListener('change', drop));
  $('drop-btn').addEventListener('click', drop);
  // the first race starts when the tracks come into view
  if (!RM.matches && window.IntersectionObserver) {
    const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { seen.disconnect(); drop(); } }, { threshold: 0.6 });
    seen.observe(mech);
  }

  // ---------- drag B ----------
  function worldFromEvent(e) {
    const rect = mech.getBoundingClientRect();
    const k = rect.width / WORLD_W;
    const px = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    const py = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
    return { x: px / k, y: py / k };
  }
  function nearB(e) {
    const wpt = worldFromEvent(e);
    const reach = Math.max(26, 24 * WORLD_W / mech.getBoundingClientRect().width);   // at least 24 px
    return Math.hypot(wpt.x - tracks.B.x, wpt.y - tracks.B.y) < reach;
  }
  function startDrag(e) { if (!nearB(e)) return; S.dragging = true; mech.style.cursor = 'grabbing'; e.preventDefault(); }
  function moveDrag(e) {
    if (!S.dragging) { return; }
    const wpt = worldFromEvent(e);
    S.reach = Math.max(120, Math.min(420, Math.round(wpt.x - A.x)));
    S.drop = Math.max(40, Math.min(220, Math.round(wpt.y - A.y)));
    reachEl.value = S.reach; dropEl.value = S.drop; syncLabels(); rebuild(); reset(); e.preventDefault();
  }
  function endDrag() { if (S.dragging) { S.dragging = false; mech.style.cursor = 'grab'; drop(); } }
  mech.style.cursor = 'grab';
  mech.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  mech.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  // ---------- keyboard ----------
  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === ' ') { e.preventDefault(); drop(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => draw());

  window.addEventListener('resize', draw);
  syncLabels(); rebuild(); reset();
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, G, rebuild, race: () => ({ tracks, sims, order }) });
})();
