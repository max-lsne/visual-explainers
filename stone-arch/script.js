/* A stone arch and its line of thrust (Heyman's safe theorem).
   Half of the arch is cut into pieces at angle th from the top. Each carries its own weight and the earth above it.
   For a sideways push H and a height yc at the top, the line crosses each joint at a distance from the centre line of
     e(th) = Mc / N,  N = H cos(th) + V sin(th),  Mc = sum dW (x_i - x) - H (yc - y),  V = weight from the top to th.
   N is the part of the push that goes through the joint at a right angle.
   The line is inside the stone where |e| <= t/2. The page sweeps H and yc. The thinnest arch that still holds
   a line is tmin, and the safety factor is t / tmin. Units: half span = 1, stone density = 1, earth 0.9. */
(function () {
  "use strict";

  var N = 72;            // pieces in half of the arch
  var S = 1;             // half-span, model units
  var GAMMA = 0.9;       // density of the earth, stone = 1

  // sliders: rise 30..100 = height / half span in percent, t 40..220 = thickness in thousandths of R, fill 0..100 = earth in percent
  var DEFAULT = { rise: 100, t: 90, fill: 0, line: "min" };
  var state = Object.assign({}, DEFAULT);

  // ---- geometry and loads ----
  function buildArch(s) {
    var rho = s.rise / 100;
    var tfrac = s.t / 1000;
    var f = s.fill / 100;
    var alpha = 2 * Math.atan(rho);
    var R = S / Math.sin(alpha);
    var t = tfrac * R;
    var dth = alpha / N;

    var sprExtY = R * (1 - Math.cos(alpha)) - (t / 2) * Math.cos(alpha);
    var crownExtY = -t / 2;
    var ySurf = sprExtY + f * (crownExtY - sprExtY);   // fill surface height

    var nodes = [];
    var Wc = 0, WXc = 0;
    for (var j = 0; j <= N; j++) {
      // the joint, and the piece between this joint and the one before it
      var th = j * dth, mid = th - dth / 2;
      var x = R * Math.sin(th), y = R * (1 - Math.cos(th));
      var fillH = Math.max(0, R * (1 - Math.cos(mid)) - (t / 2) * Math.cos(mid) - ySurf);
      var dW = j === 0 ? 0 : t * R * dth + GAMMA * fillH * (R + t / 2) * Math.cos(mid) * dth;
      Wc += dW; WXc += dW * R * Math.sin(mid);
      nodes.push({ th: th, x: x, y: y, ox: Math.sin(th), oy: -Math.cos(th), cos: Math.cos(th), sin: Math.sin(th), dW: dW, Wc: Wc, WXc: WXc });
    }
    return { nodes: nodes, R: R, t: t, tfrac: tfrac, alpha: alpha, ySurf: ySurf,
             sprExtY: sprExtY, crownExtY: crownExtY, W: Wc, f: f };
  }

  // distance of the line from the centre line at each joint, for one H and yc
  function profile(arch, H, yc) {
    var nodes = arch.nodes, e = new Array(nodes.length);
    for (var j = 0; j < nodes.length; j++) {
      var nd = nodes[j];
      var Nf = H * nd.cos + nd.Wc * nd.sin;   // the part of the push that goes through the joint
      var Mc = (nd.WXc - nd.x * nd.Wc) - H * (yc - nd.y);
      e[j] = Mc / Nf;
    }
    return e;
  }

  // the place in lo..hi where f is smallest, for an f with one valley (golden section search)
  function lowest(lo, hi, f) {
    var g = (Math.sqrt(5) - 1) / 2, a = hi - g * (hi - lo), b = lo + g * (hi - lo), fa = f(a), fb = f(b);
    for (var i = 0; i < 32; i++) {
      if (fa < fb) { hi = b; b = a; fb = fa; a = hi - g * (hi - lo); fa = f(a); }
      else { lo = a; a = b; fa = fb; b = lo + g * (hi - lo); fb = f(b); }
    }
    return fa < fb ? a : b;
  }

  // for one H, the yc that keeps the line nearest to the centre line, and the largest |e| that is left
  function bestYc(arch, H) {
    var worst = function (yc) {
      for (var m = 0, j = 0; j <= N; j++) {
        var nd = arch.nodes[j];
        m = Math.max(m, Math.abs(nd.WXc - nd.x * nd.Wc - H * (yc - nd.y)) / (H * nd.cos + nd.Wc * nd.sin));
      }
      return m;
    };
    var yc = lowest(-0.2 * arch.R, 0.2 * arch.R, worst);
    return { max: worst(yc), yc: yc, e: profile(arch, H, yc) };
  }

  // the best line over all H gives tmin; the smallest and largest H that keep the line in the stone give the two other lines
  function analyse(arch) {
    var half = arch.t / 2, lo = 0.05 * arch.W, hi = 4 * arch.W, steps = 60, d = (hi - lo) / steps;
    var worst = function (H) { return bestYc(arch, H).max; };
    var H = lo, low = Infinity;
    for (var i = 0; i <= steps; i++) { var w = worst(lo + i * d); if (w < low) { low = w; H = lo + i * d; } }
    H = lowest(Math.max(lo, H - d), Math.min(hi, H + d), worst);
    var best = bestYc(arch, H), stands = best.max <= half;
    // the end of the range of good H on the side of "out"
    function edge(out) {
      if (worst(out) <= half) return out;
      for (var a = H, b = out, k = 0; k < 24; k++) { var m = (a + b) / 2; if (worst(m) <= half) a = m; else b = m; }
      return a;
    }
    return {
      tmin: 2 * best.max, best: { max: best.max, H: H, yc: best.yc, e: best.e },
      Hmin: stands ? edge(lo) : null, Hmax: stands ? edge(hi) : null, stands: stands
    };
  }

  // ---- the state of the arch ----
  function compute(s) {
    var arch = buildArch(s);
    var a = analyse(arch);
    var half = arch.t / 2;
    var gsf = arch.t / a.tmin;

    // which line to draw
    var H, e, yc;
    if (a.stands) {
      if (s.line === "min") H = a.Hmin;
      else if (s.line === "max") H = a.Hmax;
      else H = a.best.H;
      var b = bestYc(arch, H);
      e = b.e; yc = b.yc;
    } else {
      // no line fits: draw the one that leaves the stone by the least
      H = a.best.H; e = a.best.e; yc = a.best.yc;
    }

    // where the line is nearest to an edge; if several places tie, take the side of the arch
    var biteJ = 0, biteAbs = -1;
    for (var j = 0; j < e.length; j++) {
      var av = Math.abs(e[j]); if (av > biteAbs) { biteAbs = av; biteJ = j; }
    }
    for (var jb = 0; jb < e.length; jb++) {
      if (jb >= 0.2 * N && jb <= 0.8 * N && Math.abs(e[jb]) >= biteAbs * 0.97) { biteJ = jb; biteAbs = Math.abs(e[jb]); break; }
    }
    var biteDeg = arch.nodes[biteJ].th * 180 / Math.PI;
    var biteWhere = biteJ < 0.2 * N ? "top" : (biteJ > 0.8 * N ? "base" : "side");   // top and base are a fifth of the half arch each
    var margin = (half - biteAbs) / half;                // fraction of half-t left

    return {
      arch: arch, e: e, H: H, yc: yc, W: arch.W,
      tmin: a.tmin, gsf: gsf, stands: a.stands,
      biteJ: biteJ, biteDeg: biteDeg, biteWhere: biteWhere, margin: margin
    };
  }

  // the smallest amount of earth that gives a safety factor of 1.3
  function packTarget(s) {
    for (var f = s.fill; f <= 100; f += 2) {
      var r = compute(Object.assign({}, s, { fill: f }));
      if (r.gsf >= 1.3) return f;
    }
    return 100;
  }

  // ---- DOM ---------------------------------------------------------------
  var $ = function (id) { return document.getElementById(id); };
  var inRise = $("in-rise"), inT = $("in-t"), inFill = $("in-fill");
  var lineBtns = Array.prototype.slice.call(document.querySelectorAll(".seg [data-line]"));
  var live = $("live"), canvas = $("fig");

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function render(r) {
    $("lab-rise").textContent = (state.rise / 100).toFixed(2);
    $("lab-t").textContent = (state.t / 1000).toFixed(3) + " R";
    $("lab-fill").textContent = state.fill + "%";
    lineBtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.line === state.line)); b.disabled = !r.stands; });
    document.querySelectorAll('input[type="range"]').forEach(function (el) { el.style.setProperty("--fill", (el.value - el.min) / (el.max - el.min) * 100 + "%"); });

    var v = $("verdict"), close = r.stands && r.gsf < 1.25;
    v.className = "verdict " + (!r.stands ? "v-bad" : close ? "v-warn" : "v-good");
    $("verdict-text").textContent = !r.stands ? "It falls: the line leaves the stone" : close ? "It stands, but with little room" : "It stands";
    $("verdict-sub").textContent = "safety factor " + r.gsf.toFixed(2);

    $("r-tmin").textContent = (r.tmin / r.arch.R).toFixed(3) + " R";
    $("r-gsf").textContent = r.gsf.toFixed(2);
    $("r-gsf").className = "v " + (!r.stands ? "bad" : close ? "warn" : "good");
    $("r-push").textContent = (r.H / r.W).toFixed(2);
    $("r-bite").textContent = r.biteWhere + ", " + Math.round(r.biteDeg) + "° from the top";
  }

  // ---- the drawing ----
  // the drawing uses a sheet W units wide, scaled to the canvas; fs is a text size that is never under 12 px on the screen
  var ctx = canvas.getContext("2d"), fs = 12;
  var W = 560, H = 470, ARCH_TOP = 14, ARCH_BOT = 330, PADX = 40, LAD_TOP = 0, LAD_BOT = 0;
  function fit() {
    var dpr = Math.min(2.5, window.devicePixelRatio || 1), k = (canvas.clientWidth || W) / W;
    fs = Math.max(12, 12 / k);
    LAD_TOP = ARCH_BOT + fs * 2.6; LAD_BOT = LAD_TOP + 84; H = LAD_BOT + fs * 1.8;
    canvas.width = Math.round(W * k * dpr); canvas.height = Math.round(H * k * dpr);
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
  }

  var cssVar = function (n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); };
  function withA(c, a) {
    if (c.charAt(0) === "#" && c.length === 7) {
      var n = parseInt(c.slice(1), 16);
      return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
    }
    return c;
  }

  function draw(r) {
    var col = {
      text: cssVar("--ink-2"), rule: cssVar("--rule"), stone: cssVar("--slate"), earth: cssVar("--gold"),
      good: cssVar("--good"), warn: cssVar("--gold"), bad: cssVar("--bad"), bg: cssVar("--bg")
    };
    var accent = !r.stands ? col.bad : (r.gsf < 1.25 ? col.warn : col.good);
    fit();
    ctx.clearRect(0, 0, W, H);

    var arch = r.arch, nodes = arch.nodes, t = arch.t;

    // size of the arch and its supports
    var xExt = (arch.R + t / 2) * Math.sin(arch.alpha);
    var yTop = arch.crownExtY;
    var yBot = arch.sprExtY + 0.30;                 // with the support
    var bw = 2 * xExt, bh = yBot - yTop;
    var sc = Math.min((W - 2 * PADX) / bw, (ARCH_BOT - ARCH_TOP) / bh);
    var ox0 = W / 2, oy0 = ARCH_TOP - yTop * sc;
    var MX = function (x) { return ox0 + x * sc; };
    var MY = function (y) { return oy0 + y * sc; };

    // ground line
    var groundY = MY(arch.sprExtY + 0.02);
    ctx.strokeStyle = col.rule; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, groundY); ctx.lineTo(W, groundY); ctx.stroke();
    // ground hatch
    ctx.strokeStyle = withA(col.stone, 0.5); ctx.lineWidth = 1;
    for (var gx = 8; gx < W; gx += 16) {
      ctx.beginPath(); ctx.moveTo(gx, groundY); ctx.lineTo(gx - 7, groundY + 8); ctx.stroke();
    }

    // outer face, inner face, right half
    function pt(nd, off) { return { x: nd.x + nd.ox * off, y: nd.y + nd.oy * off }; }
    var ext = [], intr = [];
    for (var j = 0; j <= N; j++) {
      ext.push(pt(nodes[j], t / 2));
      intr.push(pt(nodes[j], -t / 2));
    }

    // ---- supports ----
    var spE = ext[N], spI = intr[N];
    [1, -1].forEach(function (sgn) {
      ctx.fillStyle = withA(col.stone, 0.55);
      ctx.strokeStyle = col.stone; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MX(sgn * spI.x), MY(spI.y));
      ctx.lineTo(MX(sgn * spE.x), MY(spE.y));
      ctx.lineTo(MX(sgn * (spE.x + 0.10)), MY(yBot));
      ctx.lineTo(MX(sgn * (spI.x - 0.02)), MY(yBot));
      ctx.closePath(); ctx.fill(); ctx.stroke();
    });

    // ---- earth on the sides ----
    if (arch.f > 0.001) {
      [1, -1].forEach(function (sgn) {
        ctx.beginPath();
        // down along the outer face
        for (var k = 0; k <= N; k++) ctx.lineTo(MX(sgn * ext[k].x), MY(ext[k].y));
        // back along the top of the earth
        ctx.lineTo(MX(sgn * spE.x), MY(arch.ySurf));
        ctx.lineTo(MX(0), MY(arch.ySurf));
        ctx.closePath();
        ctx.fillStyle = withA(col.earth, 0.16 + 0.30 * arch.f);
        ctx.fill();
      });
      ctx.strokeStyle = withA(col.earth, 0.7); ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(MX(-spE.x), MY(arch.ySurf)); ctx.lineTo(MX(spE.x), MY(arch.ySurf));
      ctx.stroke(); ctx.setLineDash([]);
    }

    // ---- the stone ----
    function ringPath(sgn) {
      ctx.beginPath();
      for (var k = 0; k <= N; k++) ctx.lineTo(MX(sgn * ext[k].x), MY(ext[k].y));
      for (var m = N; m >= 0; m--) ctx.lineTo(MX(sgn * intr[m].x), MY(intr[m].y));
      ctx.closePath();
    }
    [1, -1].forEach(function (sgn) {
      ringPath(sgn);
      ctx.fillStyle = withA(col.stone, 0.3); ctx.fill();
      ctx.strokeStyle = col.stone; ctx.lineWidth = 1.4; ctx.stroke();
    });
    // some of the joints
    ctx.strokeStyle = withA(col.stone, 0.75); ctx.lineWidth = 1;
    for (var jj = 0; jj <= N; jj += 6) {
      [1, -1].forEach(function (sgn) {
        ctx.beginPath();
        ctx.moveTo(MX(sgn * ext[jj].x), MY(ext[jj].y));
        ctx.lineTo(MX(sgn * intr[jj].x), MY(intr[jj].y));
        ctx.stroke();
      });
    }
    ctx.strokeStyle = withA(col.stone, 0.9); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(MX(0), MY(ext[0].y)); ctx.lineTo(MX(0), MY(intr[0].y)); ctx.stroke();

    // ---- the line of thrust ----
    var e = r.e;
    function thrustPt(j, sgn) {
      var nd = nodes[j];
      return { x: sgn * (nd.x + nd.ox * e[j]), y: nd.y + nd.oy * e[j] };
    }
    ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = accent;
    ctx.beginPath();
    for (var L = N; L >= 0; L--) { var p = thrustPt(L, -1); ctx.lineTo(MX(p.x), MY(p.y)); }
    for (var Rr = 0; Rr <= N; Rr++) { var q = thrustPt(Rr, 1); ctx.lineTo(MX(q.x), MY(q.y)); }
    ctx.stroke();

    // dots where the line reaches or leaves the edge
    var half = t / 2;
    for (var h = 0; h <= N; h++) {
      // one dot for each stretch, at its worst joint
      var out = function (i) { return i >= 0 && i <= N && Math.abs(e[i]) >= half * 0.985 ? Math.abs(e[i]) : 0; };
      var a0 = h, b0 = h; while (out(a0 - 1)) a0--; while (out(b0 + 1)) b0++;
      var worstHere = out(h) > 0; for (var i0 = a0; i0 <= b0; i0++) if (out(i0) > out(h) || (out(i0) === out(h) && i0 < h)) worstHere = false;
      if (worstHere) {
        [1, -1].forEach(function (sgn) {
          var pp = thrustPt(h, sgn);
          ctx.fillStyle = col.bad;
          ctx.beginPath(); ctx.arc(MX(pp.x), MY(pp.y), 4.2, 0, 2 * Math.PI); ctx.fill();
          ctx.strokeStyle = col.bg; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(MX(pp.x), MY(pp.y), 4.2, 0, 2 * Math.PI); ctx.stroke();
        });
      }
    }
    var cp = thrustPt(0, 1);
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(MX(cp.x), MY(cp.y), 3, 0, 2 * Math.PI); ctx.fill();

    ctx.font = fs + "px ui-monospace, monospace"; ctx.fillStyle = col.text; ctx.textAlign = "center";
    ctx.fillText("line of thrust", MX(0), MY(intr[0].y) + fs * 1.6);

    drawUnrolled(col, accent, r);
  }

  // the same line, with half of the arch laid flat: the two outer lines are the edges of the stone
  function drawUnrolled(col, accent, r) {
    var e = r.e, half = r.arch.t / 2;
    var x0 = PADX, x1 = W - PADX, midY = (LAD_TOP + LAD_BOT) / 2, hh = (LAD_BOT - LAD_TOP) / 2 - 6;
    var xFor = function (j) { return x0 + (x1 - x0) * j / N; };
    var far = Math.max.apply(null, e.map(Math.abs).concat(half));   // the stone gets thinner on this chart when the line goes far outside it
    var yFor = function (ev) { return midY - ev / far * hh; };

    ctx.strokeStyle = withA(col.bad, 0.8); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x0, yFor(half)); ctx.lineTo(x1, yFor(half)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0, yFor(-half)); ctx.lineTo(x1, yFor(-half)); ctx.stroke();
    ctx.strokeStyle = col.rule; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(x0, midY); ctx.lineTo(x1, midY); ctx.stroke(); ctx.setLineDash([]);

    ctx.fillStyle = col.text;
    ctx.textAlign = "left"; ctx.fillText("top", x0, LAD_BOT + fs);
    ctx.textAlign = "center"; ctx.fillText("outer edge of the stone", (x0 + x1) / 2, yFor(half) - fs * 0.4);
    ctx.fillText("side", (x0 + x1) / 2, LAD_BOT + fs);
    ctx.textAlign = "right"; ctx.fillText("base", x1, LAD_BOT + fs);

    ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.textAlign = "left";
    ctx.beginPath();
    for (var j = 0; j <= N; j++) { var X = xFor(j), Y = yFor(e[j]); if (j === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); }
    ctx.stroke();

    // the place nearest to an edge
    var bx = xFor(r.biteJ), by = yFor(e[r.biteJ]);
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(bx, by, 3.4, 0, 2 * Math.PI); ctx.fill();
  }

  // ---- controls ----
  var current = null;
  function update() {
    current = compute(state);
    render(current); draw(current); announce(current);
  }

  // for screen readers, a moment after the last change
  var sayTimer = null;
  function announce(r) {
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () {
      live.textContent = $("verdict-text").textContent + ". Safety factor " + r.gsf.toFixed(2) + ". Weakest place: " + $("r-bite").textContent + ".";
    }, 280);
  }

  inRise.addEventListener("input", function () { state.rise = parseInt(inRise.value, 10); update(); });
  inT.addEventListener("input", function () { state.t = parseInt(inT.value, 10); update(); });
  inFill.addEventListener("input", function () { fillRun++; state.fill = parseInt(inFill.value, 10); update(); });
  lineBtns.forEach(function (b) {
    b.addEventListener("click", function () { state.line = b.dataset.line; update(); });
  });

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  // raise the earth to the target, at once with reduced motion; a new call stops the old one
  var fillRun = 0;
  function animateFill(target) {
    var run = ++fillRun;
    if (reduce.matches) { state.fill = target; inFill.value = target; update(); return; }
    var start = state.fill, t0 = null, dur = 560;
    function step(ts) {
      if (run !== fillRun) return;
      if (t0 == null) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur);
      var eo = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      state.fill = Math.round(start + (target - start) * eo);
      inFill.value = state.fill; update();
      if (p < 1) window.requestAnimationFrame(step);
    }
    window.requestAnimationFrame(step);
  }

  $("pack").addEventListener("click", function () { animateFill(packTarget(state)); });
  $("reset").addEventListener("click", function () {
    fillRun++; state = Object.assign({}, DEFAULT);
    inRise.value = state.rise; inT.value = state.t; inFill.value = state.fill;
    update();
  });

  function nudgeFill(delta) {
    fillRun++;
    state.fill = clamp(state.fill + delta, 0, 100);
    inFill.value = state.fill; update();
  }

  document.addEventListener("keydown", function (e) {
    var on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === "INPUT" || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    var k = e.key;
    if (k === "p" || k === "P") { $("pack").click(); }
    else if (k === "r" || k === "R") { $("reset").click(); }
    else if (k === "1") { state.line = "min"; update(); }
    else if (k === "2") { state.line = "seat"; update(); }
    else if (k === "3") { state.line = "max"; update(); }
    else if (k === "[") { nudgeFill(-5); }
    else if (k === "]") { nudgeFill(5); }
    else return;
    e.preventDefault();
  });

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { draw(current); });
  window.addEventListener("resize", function () { draw(current); });

  inRise.value = state.rise; inT.value = state.t; inFill.value = state.fill;
  update();

  // the tests in ../tests read these
  if (typeof exposeForTests === "function") exposeForTests({ buildArch, analyse, compute, packTarget });
})();
