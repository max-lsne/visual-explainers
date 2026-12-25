/* Heel of a sailing boat, and the effect of a reef.
   Wind moment:  0.5 rho A C V^2 h cos^2(theta).   Hull moment:  disp g GM sin(theta), the small-angle model.
   With R = wind moment upright / (disp g GM):  R s^2 + s - R = 0  for s = sin(theta),
   so  s = (sqrt(1 + 4 R^2) - 1) / (2 R).
   A reef makes the sail area A smaller and its centre h lower. The boats are invented, not measured.
   SI units inside; knots, metres and degrees on the page. */
(function () {
  "use strict";

  var RHO = 1.225;           // air density, kg/m³
  var G_ACC = 9.80665;       // gravity, m/s²
  var KT = 0.514444;         // knot → m/s

  // A = full sail area (m2), h = height of its centre above the water (m), disp = mass (kg), GM = metacentric height (m),
  // C = force coefficient, comf = the angle the boat is meant for (deg), max = the angle at which the rail goes under (deg)
  var BOATS = {
    catboat:  { label: "catboat",  A: 34, h: 4.4, disp: 1900, GM: 1.70, C: 1.35, comf: 15, max: 26 },
    sloop:    { label: "sloop",    A: 48, h: 6.0, disp: 6500, GM: 1.35, C: 1.28, comf: 22, max: 34 },
    keelboat: { label: "keelboat", A: 22, h: 4.0, disp: 1500, GM: 1.15, C: 1.30, comf: 20, max: 30 },
    gaffer:   { label: "gaffer",   A: 64, h: 6.8, disp: 9000, GM: 0.95, C: 1.22, comf: 18, max: 42 }
  };

  // each reef leaves this part of the area and of the height
  var REEFS = [
    { name: "full sail",   a: 1.00, h: 1.00 },
    { name: "one reef",    a: 0.78, h: 0.90 },
    { name: "two reefs",   a: 0.58, h: 0.80 },
    { name: "three reefs", a: 0.42, h: 0.70 },
    { name: "deep reef",   a: 0.26, h: 0.58 }
  ];

  // the page opens with too much sail in a strong wind
  var DEFAULT = { boat: "gaffer", windKt: 36, reef: 0 };
  var state = Object.assign({}, DEFAULT);

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rad(d) { return d * Math.PI / 180; }
  function deg(r) { return r * 180 / Math.PI; }

  // ---- the balance ----
  function heelFor(b, A, h, V) {
    var q = 0.5 * RHO * V * V;                    // dynamic pressure, Pa
    var M_h0 = q * A * b.C * h;                    // heeling moment upright, N·m
    var WGM = b.disp * G_ACC * b.GM;               // righting stiffness, N·m/rad-ish
    var R = M_h0 / WGM;
    var s = R > 1e-9 ? (Math.sqrt(1 + 4 * R * R) - 1) / (2 * R) : 0;
    s = clamp(s, 0, 1);
    return { theta: Math.asin(s), M_bal: WGM * s, M_h0: M_h0, WGM: WGM };
  }

  // wind (kt) at which this sail would heel the boat to its rail-under angle
  function railWind(b, A, h) {
    var sm = Math.sin(rad(b.max)), cm = Math.cos(rad(b.max));
    var R_m = sm / (cm * cm);                       // R that puts θ exactly at max
    var M_h0 = R_m * b.disp * G_ACC * b.GM;
    var q = M_h0 / (A * b.C * h);
    var V = Math.sqrt(Math.max(0, q) / (0.5 * RHO));
    return V / KT;
  }

  function compute(s) {
    var b = BOATS[s.boat], rf = REEFS[s.reef];
    var A = b.A * rf.a, h = b.h * rf.h;
    var V = s.windKt * KT;
    var hl = heelFor(b, A, h, V);
    var thetaDeg = deg(hl.theta);

    var goodLo = b.comf * 0.6, goodHi = b.comf * 1.15, thetaMax = b.max;
    var verdict;
    if (thetaDeg > thetaMax) verdict = "under";
    else if (thetaDeg > goodHi) verdict = "much";
    else if (thetaDeg < goodLo) verdict = "little";
    else verdict = "good";

    return {
      boat: b, A: A, h: h, aFrac: rf.a, hFrac: rf.h,
      theta: hl.theta, thetaDeg: thetaDeg, M_bal: hl.M_bal,
      railKt: railWind(b, A, h),
      goodLo: goodLo, goodHi: goodHi, thetaMax: thetaMax, comf: b.comf,
      verdict: verdict
    };
  }

  // the reef that brings the boat nearest to the angle it is meant for, with the rail out of the water if possible
  function findReef(s) {
    var best = 0, bestScore = Infinity;
    for (var i = 0; i < REEFS.length; i++) {
      var r = compute(Object.assign({}, s, { reef: i }));
      var penalty = r.thetaDeg > r.thetaMax ? 1000 : 0;
      var score = penalty + Math.abs(r.thetaDeg - r.comf);
      if (score < bestScore) { bestScore = score; best = i; }
    }
    return best;
  }

  // ---- DOM -------------------------------------------------------------
  var $ = function (id) { return document.getElementById(id); };
  var inW = $("in-W"), inR = $("in-R");
  var boatBtns = Array.prototype.slice.call(document.querySelectorAll(".seg [data-boat]"));
  var live = $("live"), canvas = $("fig");

  var VERDICT = {
    little: { cls: "v-info", row: "",     text: "There is room for more sail" },
    good:   { cls: "v-good", row: "good", text: "Good: the boat is near its best angle" },
    much:   { cls: "v-warn", row: "warn", text: "Too much sail" },
    under:  { cls: "v-bad",  row: "bad",  text: "The rail is under water" }
  };

  function render(r) {
    $("lab-W").textContent = state.windKt + " knots";
    $("lab-R").textContent = REEFS[state.reef].name;
    boatBtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.boat === state.boat)); });
    [inW, inR].forEach(function (el) { el.style.setProperty("--fill", (el.value - el.min) / (el.max - el.min) * 100 + "%"); });

    var v = VERDICT[r.verdict];
    $("verdict").className = "verdict " + v.cls;
    $("verdict-text").textContent = v.text;
    $("verdict-sub").textContent = "best " + r.comf + "°, rail at " + r.thetaMax + "°";
    $("r-heel").textContent = Math.round(r.thetaDeg) + "°";
    $("r-heel").className = "v " + v.row;
    $("r-area").textContent = Math.round(r.A) + " m² (" + Math.round(r.aFrac * 100) + "%)";
    $("r-rail").textContent = Math.round(r.railKt) + " knots";

    var best = findReef(state);
    $("r-note").textContent = best === state.reef ? "This is the best size for this wind." : "Best for this wind: " + REEFS[best].name + ".";
  }

  // ---- the drawing ----
  // the drawing uses a sheet W units wide, scaled to the canvas; fs is a text size that is never under 12 px on the screen
  var ctx = canvas.getContext("2d"), fs = 12;
  var W = 520, H = 420, SEA_BOT = 330, dirty = true;
  function fit() {
    var dpr = Math.min(2.5, window.devicePixelRatio || 1), k = (canvas.clientWidth || W) / W;
    fs = Math.max(12, 12 / k); H = SEA_BOT + 34 + fs * 2.8;
    canvas.width = Math.round(W * k * dpr); canvas.height = Math.round(H * k * dpr);
    ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
  }

  var reduceMQ = window.matchMedia("(prefers-reduced-motion: reduce)"), reduce = reduceMQ.matches;

  var cssVar = function (name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  };
  function withAlpha(c, a) {
    if (c.charAt(0) === "#" && c.length === 7) {
      var n = parseInt(c.slice(1), 16);
      return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
    }
    return c;
  }

  var WL = 232;                                     // waterline, canvas y
  var RC = { x: 260, y: WL };                        // the boat turns around this point
  var deckY = -16, mastPx = 186, HOIST0 = 176, FOOT0 = 96;

  // the state on the screen, which follows the real state smoothly
  var shown = { theta: 0, aFrac: 1, hFrac: 1 };
  var lastTs = null;

  function draw(cur) {
    var col = {
      ink: cssVar("--ink"), text: cssVar("--ink-2"), rule: cssVar("--rule"), bg: cssVar("--bg"), hull: cssVar("--slate"),
      sea: cssVar("--blue"), wind: cssVar("--blue-text"), good: cssVar("--good"), warn: cssVar("--gold"), bad: cssVar("--bad"),
      goodText: cssVar("--good-text"), warnText: cssVar("--gold-text"), badText: cssVar("--bad-text"), infoText: cssVar("--teal-text")
    };
    var accent = { good: col.goodText, much: col.warnText, under: col.badText, little: col.infoText }[cur.verdict];

    fit();
    ctx.clearRect(0, 0, W, H);

    var th = shown.theta;
    var hoist = HOIST0 * shown.hFrac;
    var foot = FOOT0 * (shown.aFrac / shown.hFrac);

    // ---- the boat ----
    ctx.save();
    ctx.translate(RC.x, RC.y);
    ctx.rotate(th);

    // hull, seen from behind
    ctx.beginPath();
    ctx.moveTo(-60, deckY);
    ctx.lineTo(-64, 8);
    ctx.quadraticCurveTo(-42, 40, 0, 42);
    ctx.quadraticCurveTo(42, 40, 64, 8);
    ctx.lineTo(60, deckY);
    ctx.closePath();
    ctx.fillStyle = col.hull; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = col.text; ctx.stroke();

    // deck line
    ctx.strokeStyle = col.text; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-60, deckY); ctx.lineTo(60, deckY); ctx.stroke();

    // keel
    ctx.fillStyle = col.text;
    ctx.beginPath();
    ctx.moveTo(-6, 40); ctx.lineTo(6, 40); ctx.lineTo(3, 92); ctx.lineTo(-3, 92);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 94, 15, 7, 0, 0, 2 * Math.PI); ctx.fill();

    // mast
    ctx.strokeStyle = col.text; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(0, deckY); ctx.lineTo(0, deckY - mastPx); ctx.stroke();

    // sail
    var head = { x: 0, y: deckY - hoist };
    var tack = { x: 0, y: deckY };
    var clew = { x: foot, y: deckY };
    ctx.beginPath();
    ctx.moveTo(tack.x, tack.y);
    ctx.lineTo(head.x, head.y);
    ctx.quadraticCurveTo(foot * 0.72, deckY - hoist * 0.5, clew.x, clew.y);
    ctx.closePath();
    ctx.fillStyle = withAlpha(col.ink, 0.2); ctx.fill();
    ctx.lineWidth = 1.4; ctx.strokeStyle = col.text; ctx.stroke();

    // boom
    ctx.strokeStyle = col.text; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-6, deckY); ctx.lineTo(foot, deckY); ctx.stroke();

    // centre of the sail
    var ce = { x: foot / 3, y: deckY - hoist / 3 };
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(ce.x, ce.y, 3.4, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = col.bg; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ce.x, ce.y, 3.4, 0, 2 * Math.PI); ctx.stroke();

    ctx.restore();

    // ---- the sea, over the part of the boat that is under water ----
    ctx.fillStyle = withAlpha(col.sea, 0.45);
    ctx.fillRect(0, WL, W, SEA_BOT - WL);
    ctx.strokeStyle = col.sea; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, WL); ctx.lineTo(W, WL); ctx.stroke();

    // ---- the wind ----
    var force = clamp(state.windKt * 1.7, 14, 78);
    ctx.save();
    [0, 1, 2].forEach(function (i) {
      var y = 58 + i * 46;
      var x0 = 16, x1 = 16 + force;
      arrow(ctx, col.wind, x0, y, x1, y, 2.4, 8);
    });
    ctx.restore();
    label(ctx, col.wind, "wind", 16, 40, "left");

    // ---- the angle ----
    var rArc = 150;
    ctx.strokeStyle = withAlpha(col.text, 0.6); ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(RC.x, RC.y); ctx.lineTo(RC.x, RC.y - rArc - 12); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = accent; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(RC.x, RC.y, rArc, -Math.PI / 2, -Math.PI / 2 + th); ctx.stroke();
    var midA = -Math.PI / 2 + th / 2;
    label(ctx, accent, Math.round(cur.thetaDeg) + "°",
      RC.x + Math.cos(midA) * (rArc + 16), RC.y + Math.sin(midA) * (rArc + 16) + 4, "center");

    drawGauge(col, accent, cur);
  }

  // the scale: good range, too much sail, and the angle at which the rail goes under
  function drawGauge(col, accent, cur) {
    var gx0 = 24, gx1 = W - 24, gy = SEA_BOT + 22 + fs, scaleMax = 60;
    var xFor = function (d) { return gx0 + clamp(d, 0, scaleMax) / scaleMax * (gx1 - gx0); };
    var lo = xFor(cur.goodLo), hi = xFor(cur.goodHi), rail = xFor(cur.thetaMax), x = xFor(cur.thetaDeg);
    ctx.fillStyle = withAlpha(col.good, 0.35); ctx.fillRect(lo, gy - 8, hi - lo, 16);
    ctx.fillStyle = withAlpha(col.warn, 0.3); ctx.fillRect(hi, gy - 8, rail - hi, 16);
    ctx.fillStyle = withAlpha(col.bad, 0.3); ctx.fillRect(rail, gy - 8, gx1 - rail, 16);
    ctx.strokeStyle = col.text; ctx.lineWidth = 1; ctx.strokeRect(gx0, gy - 8, gx1 - gx0, 16);
    label(ctx, col.text, "0°", gx0, gy + 11 + fs, "left");
    label(ctx, col.text, "good", (lo + hi) / 2, gy + 11 + fs, "center");
    label(ctx, col.text, "rail under", rail, gy + 11 + fs, "left");
    ctx.strokeStyle = accent; ctx.fillStyle = accent; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, gy - 13); ctx.lineTo(x, gy + 10); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, gy - 13, 4.5, 0, 2 * Math.PI); ctx.fill();
  }

  // ---- small canvas helpers --------------------------------------------
  function arrow(c, color, x0, y0, x1, y1, w, head) {
    c.strokeStyle = color; c.fillStyle = color; c.lineWidth = w; c.lineCap = "round";
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    var a = Math.atan2(y1 - y0, x1 - x0);
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x1 - head * Math.cos(a - 0.42), y1 - head * Math.sin(a - 0.42));
    c.lineTo(x1 - head * Math.cos(a + 0.42), y1 - head * Math.sin(a + 0.42));
    c.closePath(); c.fill();
  }
  function label(c, color, text, x, y, align) {
    c.fillStyle = color; c.font = fs + "px ui-monospace, monospace";
    c.textAlign = align || "left"; c.fillText(text, x, y);
    c.textAlign = "left";
  }

  // ---- loop: draws only while something moves ----
  var current = compute(state);
  function frame(ts) {
    var dt = Math.min(0.05, (ts - (lastTs || ts)) / 1000), ease = reduce ? 1 : Math.min(1, dt * 11), moving = false;
    lastTs = ts;
    ["theta", "aFrac", "hFrac"].forEach(function (k) {
      var d = current[k] - shown[k];
      if (Math.abs(d) < 0.0005) shown[k] = current[k]; else { shown[k] += d * ease; moving = true; }
    });
    if (moving || dirty) { draw(current); dirty = false; }
    window.requestAnimationFrame(frame);
  }

  // ---- controls ----
  function update() {
    current = compute(state);
    render(current); announce(current); dirty = true;
  }

  // for screen readers, a moment after the last change
  var sayTimer = null;
  function announce(r) {
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () {
      live.textContent = VERDICT[r.verdict].text + ". Angle " + Math.round(r.thetaDeg) + " degrees with " + REEFS[state.reef].name + " in " + state.windKt + " knots. " + $("r-note").textContent;
    }, 260);
  }

  inW.addEventListener("input", function () { stopReef(); state.windKt = parseInt(inW.value, 10); update(); });
  inR.addEventListener("input", function () { stopReef(); state.reef = parseInt(inR.value, 10); update(); });
  boatBtns.forEach(function (b) {
    b.addEventListener("click", function () { stopReef(); state.boat = b.dataset.boat; update(); });
  });

  $("find").addEventListener("click", function () {
    animateReef(findReef(state));
  });
  $("reset").addEventListener("click", function () {
    stopReef(); state = Object.assign({}, DEFAULT);
    inW.value = state.windKt; inR.value = state.reef;
    update();
  });

  // Move the sail to the target one reef at a time, at once with reduced motion.
  // There is only one timer: a second click or any other control stops the first run.
  var reefTimer = null;
  function stopReef() { clearTimeout(reefTimer); reefTimer = null; }
  function animateReef(target) {
    stopReef();
    if (state.reef === target) return;
    state.reef = reduce ? target : state.reef + (target > state.reef ? 1 : -1);
    inR.value = state.reef; update();
    if (state.reef !== target) reefTimer = setTimeout(function () { animateReef(target); }, 200);
  }

  function nudge(field, delta, lo, hi, input) {
    stopReef();
    state[field] = clamp(state[field] + delta, lo, hi);
    input.value = state[field];
    update();
  }

  var BOAT_KEYS = { "1": "catboat", "2": "sloop", "3": "keelboat", "4": "gaffer" };
  document.addEventListener("keydown", function (e) {
    var on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === "INPUT" || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    var k = e.key;
    if (k === "f" || k === "F") { $("find").click(); }
    else if (k === "r" || k === "R") { $("reset").click(); }
    else if (BOAT_KEYS[k]) { stopReef(); state.boat = BOAT_KEYS[k]; update(); }
    else if (k === "[") { nudge("reef", -1, 0, REEFS.length - 1, inR); }
    else if (k === "]") { nudge("reef", 1, 0, REEFS.length - 1, inR); }
    else if (k === "-" || k === "_") { nudge("windKt", -1, 4, 45, inW); }
    else if (k === "=" || k === "+") { nudge("windKt", 1, 4, 45, inW); }
    else return;
    e.preventDefault();
  });

  reduceMQ.addEventListener("change", function (e) { reduce = e.matches; });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { dirty = true; });
  window.addEventListener("resize", function () { dirty = true; });

  inW.value = state.windKt; inR.value = state.reef;
  shown = { theta: current.theta, aFrac: current.aFrac, hFrac: current.hFrac };
  update();
  window.requestAnimationFrame(frame);

  // the tests in ../tests read these
  if (typeof exposeForTests === "function") exposeForTests({ RHO, G_ACC, KT, BOATS, REEFS, heelFor, railWind, compute, findReef });
})();
