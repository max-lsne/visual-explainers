/* What each spot in a room can see.
   For every open grid cell: build the visibility polygon of its centre (rays to every wall end and wall
   crossing and just beside it, nearest hit, sorted by angle), and score the cell by polygon area / open floor area.
   Cost: one polygon per cell, each O(E^2) for E wall segments. The work is cut into 14 ms slices. */
(() => {
  'use strict';

  const SCENES = { pillars: 'Blocks', shards: 'Thin walls', warren: 'Blocks and thin walls' };

  const S = {
    scene: 'pillars',
    res: 40,
    seed: 7,
    hover: null,     // {i, j}
  };

  const $ = (id) => document.getElementById(id);
  const live = $('live');


  let C = {};
  function readColors() {
    const s = getComputedStyle(document.documentElement);
    const g = (k) => s.getPropertyValue(k).trim();
    C = {bg: g('--bg'), panel: g('--panel'), ink: g('--ink'), accentText: g('--accent-text'), good: g('--good'), gold: g('--gold'), goldSoft: g('--gold-soft'), bad: g('--bad')};
  }
  readColors();
  const mqD = matchMedia('(prefers-color-scheme: dark)');
  mqD.addEventListener && mqD.addEventListener('change', () => { readColors(); needDraw = true; });

  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---- the room ----
  function rect(x, y, w, h) { return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]; }
  function polyEdges(poly) { const e = []; for (let i = 0; i < poly.length; i++) e.push({ a: poly[i], b: poly[(i + 1) % poly.length] }); return e; }
  const BOX = [
    { a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }, { a: { x: 1, y: 0 }, b: { x: 1, y: 1 } },
    { a: { x: 1, y: 1 }, b: { x: 0, y: 1 } }, { a: { x: 0, y: 1 }, b: { x: 0, y: 0 } },
  ];

  let segs = [], targets = [], obstacles = [];
  function buildScene() {
    const r = mulberry32(S.seed * 2654435761 >>> 0);
    const polys = [], loose = [];
    const n = 5;
    if (S.scene === 'pillars') {
      let tries = 0;
      while (polys.length < n && tries < 400) { tries++; const w = 0.08 + r() * 0.16, h = 0.08 + r() * 0.16; const x = 0.1 + r() * (0.8 - w), y = 0.1 + r() * (0.8 - h); let ok = true; for (const p of polys) { if (x < p.x + p.w + 0.05 && x + w + 0.05 > p.x && y < p.y + p.h + 0.05 && y + h + 0.05 > p.y) { ok = false; break; } } if (ok) polys.push({ x, y, w, h }); }
      obstacles = polys.map((b) => rect(b.x, b.y, b.w, b.h));
    } else if (S.scene === 'shards') {
      obstacles = [];
      for (let i = 0; i < n + 2; i++) { const cx = 0.14 + r() * 0.72, cy = 0.14 + r() * 0.72, ang = r() * Math.PI, len = 0.12 + r() * 0.26; loose.push({ a: { x: cx - Math.cos(ang) * len / 2, y: cy - Math.sin(ang) * len / 2 }, b: { x: cx + Math.cos(ang) * len / 2, y: cy + Math.sin(ang) * len / 2 } }); }
    } else {
      let tries = 0;
      while (polys.length < Math.max(2, n - 2) && tries < 400) { tries++; const w = 0.1 + r() * 0.2, h = 0.06 + r() * 0.12; const x = 0.1 + r() * (0.8 - w), y = 0.1 + r() * (0.8 - h); let ok = true; for (const p of polys) { if (x < p.x + p.w + 0.06 && x + w + 0.06 > p.x && y < p.y + p.h + 0.06 && y + h + 0.06 > p.y) { ok = false; break; } } if (ok) polys.push({ x, y, w, h }); }
      obstacles = polys.map((b) => rect(b.x, b.y, b.w, b.h));
      for (let i = 0; i < 2; i++) { const horiz = r() < 0.5, len = 0.2 + r() * 0.3, c = 0.2 + r() * 0.6, off = 0.2 + r() * 0.6; loose.push(horiz ? { a: { x: c - len / 2, y: off }, b: { x: c + len / 2, y: off } } : { a: { x: off, y: c - len / 2 }, b: { x: off, y: c + len / 2 } }); }
    }
    segs = BOX.slice();
    for (const poly of obstacles) for (const e of polyEdges(poly)) segs.push(e);
    for (const s of loose) segs.push(s);
    // a view can only change direction at the end of a wall or where two walls cross
    targets = segs.flatMap((s) => [s.a, s.b]);
    for (const s of loose) for (const o of segs) {
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, t = o === s ? null : raySeg(s.a.x, s.a.y, dx, dy, o.a.x, o.a.y, o.b.x, o.b.y);
      if (t !== null && t < 1) targets.push({ x: s.a.x + t * dx, y: s.a.y + t * dy });
    }
  }

  function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (((a.y > p.y) !== (b.y > p.y)) && (p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x)) c = !c; } return c; }
  function freeSpace(p) { if (p.x < 0.012 || p.x > 0.988 || p.y < 0.012 || p.y > 0.988) return false; for (const poly of obstacles) if (inPoly(p, poly)) return false; return true; }

  // ---- the visibility polygon ----
  const EPS = 1e-9;
  function raySeg(px, py, dx, dy, ax, ay, bx, by) { const ex = bx - ax, ey = by - ay, denom = dx * ey - dy * ex; if (Math.abs(denom) < 1e-15) return null; const t = ((ax - px) * ey - (ay - py) * ex) / denom, u = ((ax - px) * dy - (ay - py) * dx) / denom; if (t > EPS && u >= -EPS && u <= 1 + EPS) return t; return null; }
  function castDir(L, dx, dy) { let best = Infinity; for (const s of segs) { const t = raySeg(L.x, L.y, dx, dy, s.a.x, s.a.y, s.b.x, s.b.y); if (t !== null && t < best) best = t; } return isFinite(best) ? best : null; }
  function visibility(L) { const EW = 1e-5, angles = []; for (const p of targets) { const base = Math.atan2(p.y - L.y, p.x - L.x); angles.push(base - EW, base, base + EW); } const hits = []; for (const a of angles) { const t = castDir(L, Math.cos(a), Math.sin(a)); if (t !== null) hits.push({ x: L.x + Math.cos(a) * t, y: L.y + Math.sin(a) * t }); } hits.sort((p, q) => Math.atan2(p.y - L.y, p.x - L.x) - Math.atan2(q.y - L.y, q.x - L.x)); const poly = []; for (const h of hits) { const last = poly[poly.length - 1]; if (!last || Math.hypot(last.x - h.x, last.y - h.y) > 1e-7) poly.push(h); } return poly; }
  function area(poly) { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p.x * q.y - q.x * p.y; } return Math.abs(a) / 2; }
  function roomArea() { let a = 1; for (const poly of obstacles) a -= area(poly); return a; }

  // ---- the coverage grid ----
  let R = S.res, cov = null, done = 0, total = 0, roomA = 1;
  let best = null, worst = null, meanCov = 0, hoverCov = null;
  function startGrid() {
    buildScene(); R = S.res; roomA = roomArea();
    cov = new Float32Array(R * R).fill(-1);
    done = 0; total = R * R; best = null; worst = null; meanCov = 0;
    computing = true; S.hover = null;
    needDraw = true;
  }
  function cellCentre(i, j) { return { x: (i + 0.5) / R, y: (j + 0.5) / R }; }
  let computing = false;
  function computeChunk(budgetMs) {
    const t0 = performance.now();
    // resume scanning from `done`
    while (done < total) {
      const i = done % R, j = (done / R) | 0;
      const c = cellCentre(i, j);
      if (freeSpace(c)) { const f = Math.max(0, Math.min(1, area(visibility(c)) / roomA)); cov[done] = f; }
      done++;
      if ((done & 31) === 0 && performance.now() - t0 > budgetMs) break;
    }
    if (done >= total) finishGrid();
  }
  function finishGrid() {
    computing = false;
    let bi = -1, bf = -1, di = -1, df = 2, sum = 0, cnt = 0;
    for (let k = 0; k < total; k++) { const f = cov[k]; if (f < 0) continue; sum += f; cnt++; if (f > bf) { bf = f; bi = k; } if (f < df) { df = f; di = k; } }
    meanCov = cnt ? sum / cnt : 0;
    best = bi >= 0 ? { i: bi % R, j: (bi / R) | 0, f: bf } : null;
    worst = di >= 0 ? { i: di % R, j: (di / R) | 0, f: df } : null;
    needDraw = true; announce();
  }

  // ---- canvas ----
  const cv = $('fig');
  function fit() { const dpr = Math.min(window.devicePixelRatio || 1, 2.5); const w = cv.clientWidth || 520; cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return { ctx, w }; }
  function withA(hex, a) { const c = hex.replace('#', ''); if (c.length < 6) return hex; return `rgba(${parseInt(c.slice(0, 2), 16)},${parseInt(c.slice(2, 4), 16)},${parseInt(c.slice(4, 6), 16)},${a})`; }
  function hexRGB(hex) { const c = hex.replace('#', ''); return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ramp(t) { // floor colour -> pale gold -> gold
    const a = hexRGB(C.panel), b = hexRGB(C.goldSoft), d = hexRGB(C.gold);
    let r, g, bl;
    if (t < 0.5) { const u = t / 0.5; r = lerp(a[0], b[0], u); g = lerp(a[1], b[1], u); bl = lerp(a[2], b[2], u); }
    else { const u = (t - 0.5) / 0.5; r = lerp(b[0], d[0], u); g = lerp(b[1], d[1], u); bl = lerp(b[2], d[2], u); }
    return `rgb(${r | 0},${g | 0},${bl | 0})`;
  }
  let FR = null;
  function frame(w) { const pad = Math.max(10, w * 0.03), s = w - 2 * pad; FR = { X: (u) => pad + u * s, Y: (v) => pad + v * s, s, pad }; return FR; }

  // display normalisation over the free cells computed so far
  function minMax() { let mn = 2, mx = -1; for (let k = 0; k < total; k++) { const f = cov[k]; if (f < 0) continue; if (f < mn) mn = f; if (f > mx) mx = f; } if (mx < 0) { mn = 0; mx = 1; } if (mx - mn < 1e-6) mx = mn + 1e-6; return { mn, mx }; }

  function draw() {
    const { ctx, w } = fit();
    const F = frame(w);
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = C.panel; ctx.fillRect(F.X(0), F.Y(0), F.s, F.s);

    // heatmap cells
    if (cov) {
      const { mn, mx } = minMax();
      const cw = F.s / R + 0.6;
      for (let k = 0; k < done; k++) {
        const f = cov[k]; if (f < 0) continue;
        const i = k % R, j = (k / R) | 0;
        ctx.fillStyle = ramp((f - mn) / (mx - mn));
        ctx.fillRect(F.X(i / R), F.Y(j / R), cw, cw);
      }
    }

    // hovered cell's visibility polygon, overlaid, and its coverage read out
    hoverCov = null;
    if (S.hover && !computing) {
      const c = cellCentre(S.hover.i, S.hover.j);
      if (freeSpace(c)) {
        const poly = visibility(c);
        hoverCov = roomA > 0 ? Math.max(0, Math.min(1, area(poly) / roomA)) : 0;
        if (poly.length > 2) { ctx.beginPath(); for (let i = 0; i < poly.length; i++) { const p = poly[i]; i ? ctx.lineTo(F.X(p.x), F.Y(p.y)) : ctx.moveTo(F.X(p.x), F.Y(p.y)); } ctx.closePath(); ctx.fillStyle = withA(C.gold, 0.22); ctx.fill(); ctx.strokeStyle = withA(C.gold, 0.8); ctx.lineWidth = 1.2; ctx.stroke(); }
        ctx.fillStyle = C.accentText; ctx.beginPath(); ctx.arc(F.X(c.x), F.Y(c.y), 4, 0, Math.PI * 2); ctx.fill();
      }
    }

    // obstacles + walls
    ctx.fillStyle = withA(C.ink, 0.92);
    for (const poly of obstacles) { ctx.beginPath(); for (let i = 0; i < poly.length; i++) { const p = poly[i]; i ? ctx.lineTo(F.X(p.x), F.Y(p.y)) : ctx.moveTo(F.X(p.x), F.Y(p.y)); } ctx.closePath(); ctx.fill(); }
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath();
    for (const s of segs) { ctx.moveTo(F.X(s.a.x), F.Y(s.a.y)); ctx.lineTo(F.X(s.b.x), F.Y(s.b.y)); }
    ctx.stroke();

    // markers
    if (!computing && best) {
      const c = cellCentre(best.i, best.j); const bx = F.X(c.x), by = F.Y(c.y);
      ctx.fillStyle = C.good; ctx.beginPath(); ctx.arc(bx, by, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = C.bg; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = withA(C.good, 0.9); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.stroke();
    }
    if (!computing && worst) {
      const c = cellCentre(worst.i, worst.j); const dx = F.X(c.x), dy = F.Y(c.y);
      ctx.fillStyle = C.bad; ctx.beginPath(); ctx.arc(dx, dy, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = C.bg; ctx.lineWidth = 1.8; ctx.stroke();
    }

    updateReading();
  }

  function updateReading() {
    $('r-best').textContent = best ? (best.f * 100).toFixed(1) + '%' : '…';
    $('r-mean').textContent = computing ? '…' : (meanCov * 100).toFixed(1) + '%';
    $('r-blind').textContent = worst ? (worst.f * 100).toFixed(1) + '%' : '…';
    $('r-cells').textContent = computing ? done.toLocaleString() + ' / ' + total.toLocaleString() : total.toLocaleString();
    const hv = $('r-hover');
    if (hoverCov != null) {
      hv.textContent = (hoverCov * 100).toFixed(1) + '%';
    } else hv.textContent = 'none';
    const prog = total ? done / total : 0;
    const v = $('verdict'); v.classList.remove('v-good', 'v-warn');
    if (computing) { v.classList.add('v-warn'); $('verdict-text').textContent = 'Checking every cell'; $('verdict-sub').textContent = (prog * 100).toFixed(0) + '%'; }
    else if (best) {
      v.classList.add('v-good'); $('verdict-text').textContent = 'Best cell sees ' + (best.f * 100).toFixed(0) + '% of the floor, worst sees ' + (worst.f * 100).toFixed(0) + '%';
      $('verdict-sub').textContent = R + '×' + R + ' grid';
    }
  }

  // ---- controls ----
  const rEl = $('res');
  function fillSlider(el, v) { el.style.setProperty('--fill', (v - +el.min) / (+el.max - +el.min) * 100 + '%'); }
  function syncLabels() {
    $('res-v').textContent = S.res + '×' + S.res; rEl.value = S.res; fillSlider(rEl, S.res);
    document.querySelectorAll('#scene-seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === S.scene ? 'true' : 'false'));
  }

  document.querySelectorAll('#scene-seg button').forEach((b) => { b.addEventListener('click', () => { if (S.scene === b.dataset.s) return; S.scene = b.dataset.s; syncLabels(); startGrid(); }); });
  rEl.addEventListener('input', () => { S.res = +rEl.value; syncLabels(); });
  rEl.addEventListener('change', () => { startGrid(); });
  $('reseed-btn').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0 || 1; startGrid(); });

  function pointToUnit(ev) { const r = cv.getBoundingClientRect(); const F = FR || frame(cv.clientWidth || 520); return { x: (ev.clientX - r.left - F.pad) / F.s, y: (ev.clientY - r.top - F.pad) / F.s }; }
  function pick(e) { const u = pointToUnit(e); const i = Math.floor(u.x * R), j = Math.floor(u.y * R); if (i >= 0 && i < R && j >= 0 && j < R) { if (!S.hover || S.hover.i !== i || S.hover.j !== j) { S.hover = { i, j }; needDraw = true; } } }
  cv.addEventListener('pointermove', pick);
  cv.addEventListener('pointerdown', pick);
  cv.addEventListener('pointerleave', (e) => { if (S.hover && e.pointerType === 'mouse') { S.hover = null; needDraw = true; } });

  // arrow keys move the chosen cell, starting from the best one and stepping over walls
  const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  cv.addEventListener('keydown', (e) => {
    const d = STEP[e.key]; if (!d || computing || !best || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    let c = S.hover || best;
    if (S.hover) for (let i = c.i + d[0], j = c.j + d[1]; i >= 0 && i < R && j >= 0 && j < R; i += d[0], j += d[1]) if (cov[j * R + i] >= 0) { c = { i, j }; break; }
    S.hover = { i: c.i, j: c.j }; needDraw = true;
    live.textContent = 'Column ' + (c.i + 1) + ', row ' + (c.j + 1) + ': sees ' + (cov[c.j * R + c.i] * 100).toFixed(0) + '% of the floor.';
  });

  window.addEventListener('keydown', (e) => {
    const on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === 'INPUT' || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); S.res = Math.min(+rEl.max, S.res + 6); syncLabels(); startGrid(); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); S.res = Math.max(+rEl.min, S.res - 6); syncLabels(); startGrid(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); $('reseed-btn').click(); }
    else if (e.key === '1') { e.preventDefault(); document.querySelector('#scene-seg button[data-s=pillars]').click(); }
    else if (e.key === '2') { e.preventDefault(); document.querySelector('#scene-seg button[data-s=shards]').click(); }
    else if (e.key === '3') { e.preventDefault(); document.querySelector('#scene-seg button[data-s=warren]').click(); }
  });

  window.addEventListener('resize', () => { needDraw = true; });

  function announce() {
    if (computing || !best) return;
    live.textContent = SCENES[S.scene] + ', ' + R + ' by ' + R + ' grid: the best cell sees ' + (best.f * 100).toFixed(0) + '% of the floor, the average cell ' + (meanCov * 100).toFixed(0) + '%, the worst ' + (worst.f * 100).toFixed(0) + '%.';
  }

  let needDraw = true;
  function tick() {
    if (computing) { computeChunk(14); needDraw = true; }
    if (needDraw) { draw(); needDraw = false; }
    requestAnimationFrame(tick);
  }

  syncLabels(); startGrid();
  requestAnimationFrame(tick);

  // the tests in ../tests read these
  if (typeof exposeForTests === 'function') exposeForTests({ S, buildScene, visibility, area, freeSpace, roomArea, walls: () => segs });
})();
