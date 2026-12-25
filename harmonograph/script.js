/* Harmonograph: two damped pendulums at right angles move one pen.
   x = e^(-d t) sin(fx t + phase), y = e^(-d t) sin(fy t). The drawing stops when the swing is 1.5% of its start.
   All drawing uses a 560 x 440 sheet that is scaled to the width of the canvas. */
(() => {
  'use strict';

  const TAU = Math.PI * 2, DEG = Math.PI / 180;

  const S = {
    fx: 2.00, fy: 3.01, phase: 0, decay: 28,
    playing: false, done: true,
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');
  const RM = matchMedia('(prefers-reduced-motion: reduce)');


  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (n) => s.getPropertyValue(n).trim();
    C = {bg: g('--bg'), rule: g('--rule'), ink3: g('--ink-3'), ring: g('--gold'), slate: g('--slate'), slateText: g('--slate-text'), pen: g('--accent'), pen2: g('--accent-text')};
  }
  readColors();
  const mq = matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener && mq.addEventListener('change', () => { readColors(); draw(); });

  const cv = $('harm');
  const BASE_W = 560, BASE_H = 440;
  function fit(canvas, baseW, baseH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = canvas.clientWidth || baseW;
    const h = w * baseH / baseW;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d'), k = dpr * w / baseW;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    return ctx;
  }

  const PAPER = { L: 66, T: 6, SIDE: 428 };
  PAPER.R = PAPER.L + PAPER.SIDE; PAPER.B = PAPER.T + PAPER.SIDE; PAPER.CX = (PAPER.L + PAPER.R) / 2; PAPER.CY = (PAPER.T + PAPER.B) / 2;
  const SC = PAPER.SIDE / 2 * 0.9;
  const MX = (x) => PAPER.CX + x * SC;
  const MY = (y) => PAPER.CY - y * SC;

  // ---------- helpers ----------
  function gcd(a, b) { while (b) { [a, b] = [b, a % b]; } return a; }
  function withA(hex, a) {
    const c = hex.replace('#', ''); if (c.length < 6) return hex;
    return `rgba(${parseInt(c.slice(0,2),16)},${parseInt(c.slice(2,4),16)},${parseInt(c.slice(4,6),16)},${a})`;
  }
  const dVal = () => S.decay * 0.0009;                        // slider → decay constant
  const tauEnd = () => Math.log(1 / 0.015) / dVal();          // envelope falls to 1.5%
  function pos(tau) {
    const e = Math.exp(-dVal() * tau);
    return { x: e * Math.sin(S.fx * tau + S.phase * DEG), y: e * Math.sin(S.fy * tau), e };
  }
  function bestRatio(r) {
    let best = { p: 1, q: 1, err: 1e9 };
    for (let q = 1; q <= 5; q++) for (let p = 1; p <= 5; p++) {
      const e = Math.abs(r - p / q);
      if (e < best.err - 1e-9) best = { p, q, err: e };
    }
    const g = gcd(best.p, best.q);
    return { p: best.p / g, q: best.q / g, err: best.err };
  }

  // ---------- the drawn path ----------
  let pts = [], tau = 0;
  const fineStep = () => Math.max(tauEnd() / 6000, (TAU / Math.max(S.fx, S.fy)) / 48);
  function computeFull() {
    pts = []; const end = tauEnd(), ds = fineStep();
    for (let t = 0; t <= end; t += ds) pts.push(pos(t));
    tau = end; S.done = true;
  }

  // ---------- drawing ----------
  function drawPaper(ctx) {
    ctx.fillStyle = withA(C.ink3, 0.04); ctx.fillRect(PAPER.L, PAPER.T, PAPER.SIDE, PAPER.SIDE);
    ctx.strokeStyle = withA(C.slateText, 0.4); ctx.lineWidth = 1.2; ctx.strokeRect(PAPER.L, PAPER.T, PAPER.SIDE, PAPER.SIDE);
    // centre mark
    ctx.strokeStyle = withA(C.rule, 1); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(PAPER.CX - 5, PAPER.CY); ctx.lineTo(PAPER.CX + 5, PAPER.CY); ctx.moveTo(PAPER.CX, PAPER.CY - 5); ctx.lineTo(PAPER.CX, PAPER.CY + 5); ctx.stroke();
  }
  function drawGhost(ctx) {
    // the closed figure without friction, only near a simple ratio (elsewhere there is none)
    const b = ratioInfo();
    const pct = Math.abs((S.fx / S.fy / (b.p / b.q) - 1) * 100);
    if (pct > 1.5) return;
    ctx.strokeStyle = withA(C.slate, 0.5); ctx.lineWidth = 1.2; ctx.setLineDash([2, 4]); ctx.beginPath();
    const N = 600;
    for (let i = 0; i <= N; i++) {
      const s = TAU * i / N;
      const X = MX(Math.sin(b.p * s + S.phase * DEG)), Y = MY(Math.sin(b.q * s));
      i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
  function drawCurve(ctx) {
    if (pts.length < 2) return;
    ctx.strokeStyle = C.pen; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) { const X = MX(pts[i].x), Y = MY(pts[i].y); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();
  }
  function drawEnvAndPen(ctx) {
    if (S.done || pts.length < 2) return;
    const last = pts[pts.length - 1];
    // the size of the swing now
    ctx.strokeStyle = withA(C.ring, 0.4); ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(PAPER.CX, PAPER.CY, last.e * SC, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    // pen
    ctx.fillStyle = C.pen2; ctx.beginPath(); ctx.arc(MX(last.x), MY(last.y), 4.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.bg; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(MX(last.x), MY(last.y), 4.5, 0, TAU); ctx.stroke();
  }
  function draw() {
    const ctx = fit(cv, BASE_W, BASE_H);
    ctx.clearRect(0, 0, BASE_W, BASE_H);
    drawPaper(ctx);
    drawGhost(ctx);
    drawCurve(ctx);
    drawEnvAndPen(ctx);
    setVerdict();
  }

  // ---------- readings ----------
  function ratioInfo() { return bestRatio(S.fx / S.fy); }
  function updateReading() {
    const b = ratioInfo();
    $('r-ratio').textContent = b.p + ' : ' + b.q;
    const pct = (S.fx / S.fy / (b.p / b.q) - 1) * 100;
    $('r-detune').textContent = Math.abs(pct) < 0.05 ? 'none' : (pct > 0 ? '+' : '') + pct.toFixed(2) + '%';
    const favg = (S.fx + S.fy) / 2, period = TAU / favg;
    const tHalf = Math.log(2) / dVal();
    $('r-half').textContent = (tHalf / period).toFixed(1);
  }
  function setVerdict() {
    const b = ratioInfo(), pct = Math.abs((S.fx / S.fy / (b.p / b.q) - 1) * 100);
    $('verdict').classList.toggle('v-info', S.playing && !S.done);
    $('verdict-text').textContent = pct < 0.05 ? 'Speeds in the ratio ' + b.p + ' : ' + b.q + ': the loops nest'
      : pct <= 1.5 ? 'Almost ' + b.p + ' : ' + b.q + ': each loop is a little turned' : 'Not near a simple ratio: the loops spread';
    $('verdict-sub').textContent = S.done ? '' : S.playing ? 'drawing' : 'paused';
  }

  function announce() {
    live.textContent = $('verdict-text').textContent + '. Half as large after ' + $('r-half').textContent + ' swings.';
  }

  // ---------- animation ----------
  const ANIM = 320;                                            // frames for a full draw
  function tick() {
    if (S.playing && !S.done && !RM.matches) {
      const end = tauEnd(), ds = fineStep();
      const target = Math.min(end, tau + end / ANIM);
      while (tau < target) { tau += ds; pts.push(pos(tau)); }
      if (tau >= end) { S.done = true; setPlaying(false); }
      draw();
    }
    requestAnimationFrame(tick);
  }
  function setPlaying(p) {
    if (p && RM.matches) p = false;
    S.playing = p; $('run-btn').textContent = p ? 'Pause' : S.done ? 'Draw it' : 'Continue';
  }
  function toggle() {
    if (S.playing) { setPlaying(false); draw(); }
    else if (!S.done) setPlaying(true);
    else startDraw();
  }
  function startDraw() {
    if (RM.matches) { computeFull(); draw(); return; }
    pts = []; tau = 0; S.done = false; setPlaying(true); draw();
  }

  // ---------- controls ----------
  const fxEl = $('fx'), fyEl = $('fy'), phEl = $('phase'), deEl = $('decay');
  fxEl.value = S.fx; fyEl.value = S.fy; phEl.value = S.phase; deEl.value = S.decay;
  function fillSlider(el, v, min, max) { el.style.setProperty('--fill', (v - min) / (max - min) * 100 + '%'); }
  function syncLabels() {
    $('fx-v').textContent = S.fx.toFixed(2); $('fy-v').textContent = S.fy.toFixed(2);
    $('phase-v').textContent = S.phase; $('decay-v').textContent = S.decay;
    fillSlider(fxEl, S.fx, 1, 4); fillSlider(fyEl, S.fy, 1, 4);
    fillSlider(phEl, S.phase, 0, 180); fillSlider(deEl, S.decay, 4, 100);
  }
  function onParam() {
    syncLabels(); updateReading();
    computeFull(); setPlaying(false); draw();
  }
  fxEl.addEventListener('input', () => { S.fx = +fxEl.value; onParam(); });
  fyEl.addEventListener('input', () => { S.fy = +fyEl.value; onParam(); });
  phEl.addEventListener('input', () => { S.phase = +phEl.value; onParam(); });
  deEl.addEventListener('input', () => { S.decay = +deEl.value; onParam(); });

  $('run-btn').addEventListener('click', toggle);
  [fxEl, fyEl, phEl, deEl].forEach((el) => el.addEventListener('change', announce));

  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === ' ') { e.preventDefault(); toggle(); }
  });

  RM.addEventListener && RM.addEventListener('change', () => { if (RM.matches) { computeFull(); setPlaying(false); } draw(); });
  window.addEventListener('resize', draw);

  // ---------- opening state ----------
  syncLabels(); updateReading(); computeFull(); draw();
  announce();
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, pos, dVal, tauEnd, bestRatio, PAPER, SC, size: [BASE_W, BASE_H] });
})();
