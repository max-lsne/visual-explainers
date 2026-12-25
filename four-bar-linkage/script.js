/* The Chebyshev linkage: base 4, two legs of 5, a coupler of 2, and a pen on the coupler.
   The drive is the angle of the coupler. For each angle, the joint C is where two circles meet.
   The straight part is the low side of the pen's curve, where the legs cross. The high side is a round arc.
   World units: 1 length unit = 46. All drawing is on a sheet 560 wide that is scaled to the canvas. */
(() => {
  'use strict';

  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  const K = 46;                                       // world scale (one base-unit)
  const O1 = { x: -2 * K, y: 0 }, O2 = { x: 2 * K, y: 0 }, LEG = 5 * K, CPL = 2 * K;

  const S = {
    t: 0.5, runBU: 4,           // place of the pen on the coupler, length to check in units
    phi: Math.PI, omega: 0.9,   // coupler angle; at pi the pen is in the middle of the straight part
    playing: false, dragging: false,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');


  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {bg: g('--bg'), ink3: g('--ink-3'), gold: g('--gold'), goldText: g('--gold-text'), slate: g('--slate'), slateText: g('--slate-text'), accent: g('--accent'), accentText: g('--accent-text'), good: g('--good'), goodText: g('--good-text'), bad: g('--bad')};
  }
  readColors();
  const mq = matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener && mq.addEventListener('change', () => { readColors(); draw(); });

  const mech = $('mech'), errc = $('err');
  function fit(canvas, baseW, baseH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = canvas.clientWidth || baseW;
    const h = w * baseH / baseW;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d'), k = dpr * w / baseW;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, baseW, baseH);
    ctx.font = Math.max(12, 12 * baseW / w) + 'px ui-monospace, monospace';   // never under 12 px on the screen
    return ctx;
  }

  // ---------- geometry ----------
  function circInt(c0, r0, c1, r1) {
    const dx = c1.x - c0.x, dy = c1.y - c0.y, dd = Math.hypot(dx, dy);
    if (dd > r0 + r1 || dd < Math.abs(r0 - r1) || dd === 0) return null;
    const a = (r0 * r0 - r1 * r1 + dd * dd) / (2 * dd), h2 = r0 * r0 - a * a;
    if (h2 < 0) return null;
    const h = Math.sqrt(h2), xm = c0.x + a * dx / dd, ym = c0.y + a * dy / dd;
    return [{ x: xm + h * dy / dd, y: ym - h * dx / dd }, { x: xm - h * dy / dd, y: ym + h * dx / dd }];
  }
  function solve(phi) {
    const O2p = { x: O2.x - CPL * Math.cos(phi), y: O2.y - CPL * Math.sin(phi) };
    // O2p is always to the right of O1, so the upper crossing changes smoothly with phi
    const [p, q] = circInt(O1, LEG, O2p, LEG), Cpt = p.y > q.y ? p : q;
    const at = (d) => ({ x: Cpt.x + d * Math.cos(phi), y: Cpt.y + d * Math.sin(phi) });
    return { C: Cpt, D: at(CPL), P: at(S.t * CPL) };
  }

  // ---------- the closed curve of the pen, and how straight its low side is ----------
  let curve = [], flat = [], spread = 0, yMid = 0, view = null;
  // the low side goes from the point furthest to the right to the point furthest to the left, through phi = pi
  let right = 0, left = TAU;
  const low = (phi, x) => phi >= right && phi <= left && Math.abs(x) <= S.runBU * K / 2;
  function rebuild() {
    curve = [];
    for (let i = 0, N = 3600; i < N; i++) { const phi = TAU * i / N, c = solve(phi); curve.push({ phi, x: c.P.x, y: c.P.y, C: c.C, D: c.D }); }
    right = curve.reduce((a, p) => p.x > a.x ? p : a).phi; left = curve.reduce((a, p) => p.x < a.x ? p : a).phi;
    flat = curve.filter((p) => low(p.phi, p.x));
    const ys = flat.map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys);
    spread = hi - lo; yMid = (hi + lo) / 2;
    computeView(); updateReading();
  }

  function computeView() {
    const pts = curve.concat(curve.map((p) => p.C), curve.map((p) => p.D), [O1, O2]);
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const padX = 30, top = 14, bottom = 26, W = 560, H = 360;
    const k = Math.min((W - 2 * padX) / (x1 - x0), (H - top - bottom) / (y1 - y0));
    view = { k, ox: W / 2 - k * (x0 + x1) / 2, oy: H - bottom + k * y0 };
  }
  const SX = (x) => view.ox + view.k * x;
  const SY = (y) => view.oy - view.k * y;

  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }
  function label(ctx, t, x, y, col, align) {
    ctx.fillStyle = col; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y);
  }
  function ground(ctx, x, y) {
    ctx.strokeStyle = C.slateText; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 7, y + 5); ctx.lineTo(x + 7, y + 5); ctx.stroke();
    for (let i = -7; i <= 5; i += 4) { ctx.beginPath(); ctx.moveTo(x + i, y + 5); ctx.lineTo(x + i - 3.5, y + 9.5); ctx.stroke(); }
  }

  // ---------- draw mechanism ----------
  function drawMech() {
    const ctx = fit(mech, 560, 360), half = S.runBU * K / 2;
    // the straight line, over the length to check
    ctx.strokeStyle = C.good; ctx.lineWidth = 1.6; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(SX(-half) - 18, SY(yMid)); ctx.lineTo(SX(half) + 18, SY(yMid)); ctx.stroke(); ctx.setLineDash([]);

    // the path of the pen, with the checked part bright
    const line = (pts) => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(SX(p.x), SY(p.y)) : ctx.moveTo(SX(p.x), SY(p.y))); };
    ctx.lineWidth = 2; ctx.strokeStyle = withA(C.accent, 0.5); line(curve); ctx.closePath(); ctx.stroke();
    ctx.lineWidth = 3.4; ctx.strokeStyle = C.accent; line(flat); ctx.stroke();

    const c = solve(S.phi);
    ctx.lineCap = 'round';
    ctx.strokeStyle = C.gold; ctx.lineWidth = 3.2; line([O1, c.C]); ctx.stroke(); line([O2, c.D]); ctx.stroke();
    ctx.strokeStyle = C.slate; ctx.lineWidth = 3.2; line([c.C, c.D]); ctx.stroke();
    [c.C, c.D].forEach((p) => { ctx.fillStyle = C.goldText; ctx.beginPath(); ctx.arc(SX(p.x), SY(p.y), 3.8, 0, TAU); ctx.fill(); });
    ctx.fillStyle = C.accentText; ctx.beginPath(); ctx.arc(SX(c.P.x), SY(c.P.y), 6.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.bg; ctx.lineWidth = 1.6; ctx.stroke();
    ground(ctx, SX(O1.x), SY(O1.y)); ground(ctx, SX(O2.x), SY(O2.y));
    label(ctx, 'fixed', SX(O1.x) - 14, SY(0), C.ink3, 'right');
    label(ctx, 'fixed', SX(O2.x) + 14, SY(0), C.ink3, 'left');
  }

  // ---------- straightness strip ----------
  function drawStrip() {
    const w = 560, h = 120, ctx = fit(errc, w, h), padX = 16, yc = h / 2;
    const UX = (x) => padX + (w - 2 * padX) * (x / (S.runBU * K) + 0.5);
    const mag = (h / 2 - 14) / Math.max(spread / 2, 0.02), Y = (y) => yc - (y - yMid) * mag;
    ctx.strokeStyle = C.good; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(padX, yc); ctx.lineTo(w - padX, yc); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = C.accent; ctx.lineWidth = 2.4; ctx.beginPath();
    flat.forEach((p, i) => { i ? ctx.lineTo(UX(p.x), Y(p.y)) : ctx.moveTo(UX(p.x), Y(p.y)); });
    ctx.stroke();
    const pen = solve(S.phi).P;
    if (low((S.phi % TAU + TAU) % TAU, pen.x)) { ctx.fillStyle = C.accentText; ctx.beginPath(); ctx.arc(UX(pen.x), Y(pen.y), 5, 0, TAU); ctx.fill(); }
    $('mag-label').textContent = Math.round(mag * view.k) + '×';   // height on this chart against height in the figure above
  }

  function draw() { drawMech(); drawStrip(); }

  // ---------- readouts ----------
  function updateReading() {
    const off = Math.round((S.t - 0.5) * 100), ratio = Math.round(S.runBU * K / spread), straight = ratio >= 100;
    $('point-v').textContent = off === 0 ? 'middle' : Math.abs(off) + '% off the middle';
    $('run-v').textContent = S.runBU.toFixed(2);
    $('r-run').textContent = S.runBU.toFixed(2) + ' units';
    $('r-bow').textContent = (spread / K).toFixed(4) + ' units';
    $('r-ratio').textContent = '1 : ' + ratio;
    const v = $('verdict'); v.classList.remove('v-good', 'v-warn'); v.classList.add(straight ? 'v-good' : 'v-warn');
    $('verdict-text').textContent = straight ? 'Almost straight' : off !== 0 ? 'Not straight: the pen is off the middle' : 'Not straight: the length is too long';
    $('verdict-sub').textContent = '1 : ' + ratio + ' over ' + S.runBU.toFixed(2) + ' units';
  }

  // ---------- animation ----------
  let last = 0;
  function tick(t) {
    if (S.playing && !RM.matches) { S.phi += S.omega * Math.min(0.05, (t - last) / 1000); draw(); }
    last = t; requestAnimationFrame(tick);
  }
  function setPlaying(p) {
    if (p && RM.matches) { p = false; S.phi += 15 * DEG; draw(); }   // with reduced motion each press is one step
    S.playing = p; $('run-btn').textContent = p ? 'Stop' : 'Run';
  }

  // ---------- controls ----------
  const ptEl = $('point'), rnEl = $('run');
  ptEl.value = Math.round(S.t * 100); rnEl.value = Math.round(S.runBU * 100);
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() { fillSlider(ptEl, S.t * 100, 30, 70); fillSlider(rnEl, S.runBU * 100, 100, 460); }
  ptEl.addEventListener('input', () => { S.t = +ptEl.value / 100; syncLabels(); rebuild(); draw(); });
  rnEl.addEventListener('input', () => { S.runBU = +rnEl.value / 100; syncLabels(); rebuild(); draw(); });
  $('run-btn').addEventListener('click', () => setPlaying(!S.playing));
  $('recentre').addEventListener('click', centre);
  function centre() { S.t = 0.5; ptEl.value = 50; syncLabels(); rebuild(); draw(); announce(); }
  function announce() { live.textContent = $('verdict-text').textContent + ', ' + $('verdict-sub').textContent + '.'; }
  [ptEl, rnEl].forEach((el) => el.addEventListener('change', announce));

  // ---------- drag the pen ----------
  function ptFromEvent(e) {
    const rect = mech.getBoundingClientRect(); const sc = rect.width / 560;
    const px = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    const py = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
    return { x: (px / sc - view.ox) / view.k, y: -(py / sc - view.oy) / view.k };
  }
  function scrubTo(pt) {
    const far = (p) => Math.hypot(p.x - pt.x, p.y - pt.y);
    S.phi = curve.reduce((a, p) => far(p) < far(a) ? p : a).phi;
  }
  function nearPen(e) { const pt = ptFromEvent(e), pen = solve(S.phi).P; return Math.hypot(pen.x - pt.x, pen.y - pt.y) * view.k * mech.getBoundingClientRect().width / 560 < 26; }
  function startDrag(e) { if (!nearPen(e)) return; S.dragging = true; setPlaying(false); mech.style.cursor = 'grabbing'; e.preventDefault(); }
  function moveDrag(e) { if (!S.dragging) return; scrubTo(ptFromEvent(e)); draw(); e.preventDefault(); }
  function endDrag() { if (S.dragging) { S.dragging = false; mech.style.cursor = 'grab'; } }
  mech.style.cursor = 'grab';
  mech.addEventListener('mousedown', startDrag); window.addEventListener('mousemove', moveDrag); window.addEventListener('mouseup', endDrag);
  mech.addEventListener('touchstart', startDrag, { passive: false }); window.addEventListener('touchmove', moveDrag, { passive: false }); window.addEventListener('touchend', endDrag);

  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === ' ') { e.preventDefault(); setPlaying(!S.playing); }
    else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); centre(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) setPlaying(false); draw(); });
  window.addEventListener('resize', draw);

  // ---------- opening state ----------
  rebuild(); syncLabels();
  draw(); announce();
  if (!RM.matches) setPlaying(true);
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, K, O1, O2, LEG, CPL, solve, rebuild, result: () => ({ curve, flat, spread }) });
})();
