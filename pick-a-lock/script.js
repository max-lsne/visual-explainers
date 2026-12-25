/* A pin tumbler lock, cut open from the side.
   Each stack is a key pin and a driver pin. The plug turns only when every gap between them is on the shear line.
     key:   lifts every stack by its own height L at the same time.
     pick:  the holes are a little off line (dir * tolerance), so the plug presses one driver first.
            Pins bind in the order of dir, from the largest. Set one, and the next one binds.
     spool: a driver with a narrow middle. It catches in a false set first and needs a second touch.
   With no tolerance no pin binds first, so this model has no order to pick. */
(function () {
  "use strict";

  // ---- the lock ----
  var PINS_MIN = 3, PINS_MAX = 6, PINS_DEF = 5;
  var CUT_LEVELS = 5;                 // lift of a stack, 1 to 5
  var CU = 8;                         // units of drawing for one level of lift
  var TOL_FLOOR = 0.05;               // under this, no pin binds first

  var TWO_PI = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function clampInt(v, a, b) { v = Math.round(+v); if (!isFinite(v)) return a; return v < a ? a : v > b ? b : v; }

  // random numbers from a seed, so the lock stays the same until New lock
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var state = { pins: PINS_DEF, tol: 55, seed: (Date.now() & 0x7fffffff) || 1, security: 0 };

  // L = the lift each stack needs, dir = how far each hole is off line (-1 to 1), order = pins by dir, largest first
  var L = [], dir = [], order = [], spoolBase = [];
  function cutLock() {
    var rb = mulberry32(state.seed);
    var rd = mulberry32(state.seed ^ 0x9e3779b9);
    var rs = mulberry32(state.seed ^ 0x85ebca6b);
    L = []; dir = []; spoolBase = [];
    for (var i = 0; i < state.pins; i++) {
      L.push(1 + Math.floor(rb() * CUT_LEVELS));      // 1..CUT_LEVELS
      dir.push(rd() * 2 - 1);
      spoolBase.push(rs() < 0.55);                     // which drivers are spools, when spools are on
    }
    // not all lifts the same
    var flat = L.every(function (v) { return v === L[0]; });
    if (flat) L[Math.floor(state.pins / 2)] = ((L[0] + 1) % CUT_LEVELS) + 1;
    // at least one spool
    if (!spoolBase.some(Boolean)) spoolBase[Math.floor(state.pins / 2)] = true;
    order = L.map(function (_, i) { return i; }).sort(function (a, b) { return dir[b] - dir[a]; });
  }
  cutLock();
  function isSpool(i) { return !!(state.security && spoolBase[i]); }

  var sim = {
    mode: "locked",      // locked | picking | open
    openedBy: null,      // "key" | "pick"
    set: [],             // pins that are set
    falseSet: [],        // spools that have caught too early
    lift: [],            // lift on the screen
    rot: 0               // turn of the plug on the screen, 0 to 1
  };
  function relock() {
    stopPick();
    sim.mode = "locked"; sim.openedBy = null;
    sim.set = []; sim.falseSet = []; sim.lift = [];
    for (var i = 0; i < state.pins; i++) { sim.set.push(false); sim.falseSet.push(false); sim.lift.push(0); }
    sim.rot = 0;
  }
  relock();

  function tolFrac() { return state.tol / 100; }
  function hasOrder() { return tolFrac() >= TOL_FLOOR; }
  function setsCount() { var c = 0; for (var i = 0; i < sim.set.length; i++) if (sim.set[i]) c++; return c; }
  function falseCount() { var c = 0; for (var i = 0; i < sim.falseSet.length; i++) if (sim.falseSet[i] && !sim.set[i]) c++; return c; }

  // the pin to touch next: first every new pin in order, then the spools that caught too early
  function nextToAct() {
    var k, i;
    for (k = 0; k < order.length; k++) { i = order[k]; if (!sim.set[i] && !sim.falseSet[i]) return { i: i, fresh: true }; }
    for (k = 0; k < order.length; k++) { i = order[k]; if (!sim.set[i] && sim.falseSet[i]) return { i: i, fresh: false }; }
    return { i: -1, fresh: true };
  }
  function bindingPin() {
    if (sim.mode !== "picking" || !hasOrder()) return -1;
    return nextToAct().i;
  }

  // ---- where the drawing moves to ----
  function liftTarget(i) {
    if (sim.mode === "open" || sim.openedBy === "key") return L[i];   // every gap on the line
    if (sim.set[i]) return L[i];
    if (sim.falseSet[i]) return Math.max(0, L[i] - 0.7);              // caught a little too low
    return 0;                                                         // down
  }
  function rotTarget() {
    if (sim.mode === "open") return 1;
    // the plug turns a little with each set pin, and more with a false set
    if (sim.mode === "picking") return clamp(0.05 + 0.05 * setsCount() + 0.13 * falseCount(), 0, 0.52);
    return 0;
  }

  // ---- page ----
  var $ = function (id) { return document.getElementById(id); };
  var inPins = $("in-pins"), inTol = $("in-tol"), live = $("live"), canvas = $("fig");
  var btnKey = $("key"), btnPick = $("pick"), btnStep = $("step"), btnRekey = $("rekey"), btnReset = $("reset");
  var secBtns = Array.prototype.slice.call(document.querySelectorAll("#seg-sec [data-sec]"));

  function render() {
    var n = state.pins, k = setsCount(), f = falseCount(), b = bindingPin(), t = tolFrac(), open = sim.mode === "open";
    $("lab-pins").textContent = n; inPins.value = n;
    $("lab-tol").textContent = t < TOL_FLOOR ? "none" : t < 0.3 ? "a little" : t < 0.65 ? "some" : "a lot"; inTol.value = state.tol;
    [inPins, inTol].forEach(function (el) { el.style.setProperty("--fill", (el.value - el.min) / (el.max - el.min) * 100 + "%"); });
    secBtns.forEach(function (bn) { bn.setAttribute("aria-pressed", String(+bn.dataset.sec === state.security)); });
    btnStep.disabled = btnPick.disabled = open; btnKey.disabled = open && sim.openedBy === "key";
    $("tol-note").textContent = hasOrder() ? "" : "No pin is pressed first, so there is nothing to pick. Only the key opens it.";

    var v = open ? ["v-good", sim.openedBy === "key" ? "Open, with the key" : "Open, picked pin by pin"]
      : sim.mode === "picking" && !hasOrder() ? ["v-bad", "Cannot be picked: no pin is pressed first"]
      : f > 0 ? ["v-warn", "False set: a spool has caught too early"]
      : sim.mode === "picking" ? ["v-info", "Pin " + (b + 1) + " is next"] : ["", "Locked"];
    $("verdict").className = "verdict " + v[0];
    $("verdict-text").textContent = v[1];
    $("verdict-sub").textContent = k + " of " + n + " set";
    $("r-set").textContent = k + " of " + n + (f > 0 ? ", " + f + " false" : "");
    $("r-bind").textContent = b >= 0 ? "pin " + (b + 1) + (isSpool(b) ? ", a spool" : "") : "none";
    $("r-cuts").textContent = L.join(" ");
  }

  // ---- the drawing ----
  // the drawing uses a sheet W units wide, scaled to the canvas; fs is a text size that is never under 12 px on the screen
  var ctx = canvas.getContext("2d"), fs = 12;
  var W = 560, H = 430, ROW = 20, PANEL = 296, dirty = true;
  function fit() {
    var dpr = Math.min(2.5, window.devicePixelRatio || 1), k = (canvas.clientWidth || W) / W;
    fs = Math.max(12, 12 / k); ROW = fs + 6; H = PANEL + fs * 2.4 + ROW * PINS_MAX;   // the height does not change with the number of pins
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

  // ---- geometry ----
  var FX0 = 14, FX1 = 546;              // left and right side of the lock
  var SHELL_TOP = 46;                   // the springs start here
  var SL = 138;                         // the shear line
  var PLUG_BOT = 230;                   // bottom of the plug
  var DRV = 50;                         // length of a driver pin; more than the largest lift, so it always blocks at rest
  var SHIFT_MAX = 30;                   // the turn of the plug is drawn as a slide of this length
  var PAD = 52;

  function pinX(i) {
    var n = state.pins;
    if (n === 1) return (FX0 + FX1) / 2;
    var usable = (FX1 - FX0) - 2 * PAD;
    return FX0 + PAD + usable * i / (n - 1);
  }
  function breakY(i) { return SL + (L[i] - sim.lift[i]) * CU; }   // the gap between the two pins

  function draw() {
    var col = {
      ink: cssVar("--ink"), text: cssVar("--ink-2"), rule: cssVar("--rule"),
      plug: cssVar("--gold"), plugText: cssVar("--gold-text"), steel: cssVar("--slate"), steelText: cssVar("--slate-text"),
      set: cssVar("--good"), setText: cssVar("--good-text"), bind: cssVar("--gold"), bindText: cssVar("--gold-text"), block: cssVar("--bad")
    };
    fit();
    ctx.clearRect(0, 0, W, H);
    drawLock(col);
    drawOrder(col);
  }

  function drawLock(col) {
    var shift = sim.rot * SHIFT_MAX, b = bindingPin(), open = sim.mode === "open";
    // shell
    ctx.fillStyle = withAlpha(col.steel, 0.12); roundRect(FX0, 26, FX1 - FX0, PLUG_BOT - 18, 12); ctx.fill();
    ctx.strokeStyle = withAlpha(col.steel, 0.7); ctx.lineWidth = 1.4; ctx.stroke();
    // plug, which slides to the right when it turns
    ctx.save();
    roundRect(FX0 + 6, SL, FX1 - FX0 - 12, PLUG_BOT - SL, 9); ctx.clip();
    ctx.translate(shift, 0);
    ctx.fillStyle = withAlpha(col.plug, open ? 0.3 : 0.2); ctx.fillRect(FX0 + 6, SL, FX1 - FX0 + SHIFT_MAX, PLUG_BOT - SL);
    ctx.fillStyle = withAlpha(col.ink, 0.14); roundRect(FX0 + 18, PLUG_BOT - 26, FX1 - FX0 - 36, 16, 4); ctx.fill();
    ctx.restore();
    // shear line
    ctx.strokeStyle = open ? col.set : col.steelText; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(FX0 + 2, SL); ctx.lineTo(FX1 - 2, SL); ctx.stroke(); ctx.setLineDash([]);

    for (var i = 0; i < state.pins; i++) {
      var x = pinX(i), set = sim.set[i] || open, caught = sim.falseSet[i] && !set, bk = breakY(i);
      var busy = caught || (i === b && !open), keyShift = set || caught ? shift : 0;   // the key pin moves with the plug
      drawSpring(col, x, SHELL_TOP + 2, bk - DRV - 2);
      pinBar(x, bk - DRV, bk, set ? col.set : busy ? col.bind : bk > SL + 0.8 ? col.block : col.steel, isSpool(i));
      pinBar(x + keyShift, bk, Math.min(PLUG_BOT - 14, bk + (PLUG_BOT - 20 - SL)), set ? col.set : busy ? col.bind : col.steel, false);
      ctx.fillStyle = col.ink; ctx.fillRect(x - 11 + keyShift / 2, bk - 1, 22, 2);     // the gap
      if (busy) label(ctx, col.bindText, caught ? "false" : "pressed", x, SHELL_TOP - 4, "center");
      label(ctx, set ? col.setText : col.text, String(i + 1), x + keyShift, PLUG_BOT + 8 + fs * 1.1, "center");
    }
    if (open && sim.openedBy === "key") drawKey(col, shift);
    else if (sim.mode === "picking" && b >= 0) {
      ctx.strokeStyle = col.ink; ctx.lineWidth = 2; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(FX1 + 4, PLUG_BOT - 8); ctx.lineTo(pinX(b) + 34 + shift, PLUG_BOT - 8); ctx.lineTo(pinX(b) + shift, PLUG_BOT - 13); ctx.stroke();
      ctx.lineCap = "butt";
    }
  }

  function pinBar(x, yTop, yBot, c, spool) {
    var h = yBot - yTop, w = 8.5, nw = 4, cap = 11;
    if (h < 1) return;
    ctx.beginPath();
    if (spool) {
      [[-w, yTop], [w, yTop], [w, yTop + cap], [nw, yTop + cap + 3], [nw, yBot - cap - 3], [w, yBot - cap], [w, yBot],
       [-w, yBot], [-w, yBot - cap], [-nw, yBot - cap - 3], [-nw, yTop + cap + 3], [-w, yTop + cap]]
        .forEach(function (p, i) { if (i) ctx.lineTo(x + p[0], p[1]); else ctx.moveTo(x + p[0], p[1]); });
      ctx.closePath();
    } else roundRect(x - w, yTop, 2 * w, h, 3);
    ctx.fillStyle = withAlpha(c, 0.6); ctx.fill();
    ctx.strokeStyle = c; ctx.lineWidth = 1.4; ctx.stroke();
  }

  function drawSpring(col, x, yTop, yBot) {
    if (yBot - yTop < 2) return;
    ctx.strokeStyle = withAlpha(col.steelText, 0.7); ctx.lineWidth = 1.1;
    var coils = 6, amp = 5, h = yBot - yTop;
    ctx.beginPath(); ctx.moveTo(x, yTop);
    for (var c = 1; c <= coils; c++) {
      var y = yTop + h * c / coils;
      var xx = x + (c % 2 ? amp : -amp);
      ctx.lineTo(xx, y - h / coils / 2);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function drawKey(col, shift) {
    ctx.save(); ctx.translate(shift, 0);
    ctx.beginPath(); ctx.moveTo(FX0 + 22, PLUG_BOT - 2);
    for (var i = 0; i < state.pins; i++) {
      var x = pinX(i), top = Math.min(PLUG_BOT - 14, breakY(i) + (PLUG_BOT - 20 - SL)), side = PLUG_BOT - 22 + (CUT_LEVELS - L[i]) * 1.4;
      ctx.lineTo(x - 9, side); ctx.lineTo(x, top); ctx.lineTo(x + 9, side);
    }
    ctx.lineTo(FX1 - SHIFT_MAX, PLUG_BOT - 16); ctx.lineTo(FX1 - SHIFT_MAX, PLUG_BOT - 2);
    ctx.closePath();
    ctx.fillStyle = withAlpha(col.plug, 0.75); ctx.fill();
    ctx.strokeStyle = col.plugText; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.restore();
  }

  // ---- the order in which the pins bind: how far each hole is off line, largest first ----
  function drawOrder(col) {
    var n = state.pins, b = bindingPin(), open = sim.mode === "open", x0 = FX0, x1 = FX1, y0 = PANEL + fs * 1.2;
    label(ctx, col.text, hasOrder() ? "order in which the pins are pressed" : "all holes in line: no order", x0, PANEL, "left");
    if (!hasOrder()) return;
    var left = x0 + fs * 6.5, mid = (left + x1) / 2, half = (x1 - left) / 2;
    ctx.strokeStyle = col.text; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(mid, y0 - 4); ctx.lineTo(mid, y0 + ROW * n); ctx.stroke();
    for (var r = 0; r < n; r++) {
      var i = order[r], y = y0 + r * ROW + ROW / 2, set = sim.set[i] || open, caught = sim.falseSet[i] && !set, busy = caught || i === b;
      var len = dir[i] * tolFrac() * half, text = set ? col.setText : busy ? col.bindText : col.text;
      ctx.fillStyle = set ? col.set : busy ? col.bind : col.steel;
      ctx.fillRect(Math.min(mid, mid + len), y - 5, Math.max(2, Math.abs(len)), 10);
      label(ctx, text, (r + 1) + ". pin " + (i + 1), x0, y + fs * 0.35, "left");
      var word = set ? "set" : caught ? "false set" : i === b ? "pressed now" : "";
      label(ctx, text, word, mid + (len >= 0 ? -8 : 8), y + fs * 0.35, len >= 0 ? "right" : "left");
    }
  }

  // ---- small drawing helpers ----
  function roundRect(x, y, w, h, r) {
    if (h < 0) { y += h; h = -h; }
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function label(c, color, text, x, y, align) {
    c.fillStyle = color; c.font = fs + "px ui-monospace, monospace";
    c.textAlign = align || "left"; c.fillText(text, x, y);
    c.textAlign = "left";
  }

  // ---- loop: draws only while something moves ----
  function approach(cur, tar, dt, rate) {
    if (reduce) return tar;
    var d = tar - cur;
    if (Math.abs(d) < 0.001) return tar;
    return cur + d * (1 - Math.exp(-rate * dt));
  }
  var lastTs = null;
  function frame(ts) {
    var dt = Math.min(0.05, (ts - (lastTs || ts)) / 1000), before = sim.rot + sim.lift.reduce(function (a, v) { return a + v; }, 0);
    lastTs = ts;
    for (var i = 0; i < state.pins; i++) sim.lift[i] = approach(sim.lift[i], liftTarget(i), dt, 14);
    sim.rot = approach(sim.rot, rotTarget(), dt, 10);
    if (dirty || before !== sim.rot + sim.lift.reduce(function (a, v) { return a + v; }, 0)) { draw(); dirty = false; }
    window.requestAnimationFrame(frame);
  }

  // ---- picking ----
  var pickTimer = null;
  function stopPick() { if (pickTimer) { clearTimeout(pickTimer); pickTimer = null; } }

  // touch the pin under pressure; false when there is nothing left to do.
  // a plain pin sets at the first touch, a spool catches first and sets at the second touch
  function setNext() {
    if (sim.mode === "open") return false;
    sim.mode = "picking";
    if (!hasOrder()) { return false; }
    var a = nextToAct();
    if (a.i < 0) { sim.mode = "open"; sim.openedBy = "pick"; return false; }
    if (a.fresh && isSpool(a.i)) { sim.falseSet[a.i] = true; }
    else if (a.fresh) { sim.set[a.i] = true; sim.falseSet[a.i] = false; }
    else { sim.set[a.i] = true; sim.falseSet[a.i] = false; }
    if (setsCount() >= state.pins) { sim.mode = "open"; sim.openedBy = "pick"; }
    return true;
  }

  function autoPick() {
    stopPick();
    if (sim.mode === "open") return;
    sim.mode = "picking";
    if (!hasOrder()) { update(); return; }
    if (reduce) {                          // no movement: straight to the end
      for (var k = 0; k < state.pins; k++) { sim.set[order[k]] = true; sim.falseSet[order[k]] = false; }
      sim.mode = "open"; sim.openedBy = "pick"; update(); return;
    }
    var tick = function () {
      var more = setNext();
      update();
      if (more && sim.mode === "picking") pickTimer = setTimeout(tick, 620);
      else pickTimer = null;
    };
    tick();
  }

  // ---- controls ----
  function update() { render(); announce(); dirty = true; }

  inPins.addEventListener("input", function () {
    state.pins = clampInt(inPins.value, PINS_MIN, PINS_MAX);
    cutLock(); relock(); update();
  });
  inTol.addEventListener("input", function () {
    state.tol = clamp(Math.round(inTol.value / 5) * 5, 0, 100);
    update();
  });

  secBtns.forEach(function (bn) {
    bn.addEventListener("click", function () {
      state.security = +bn.dataset.sec;
      relock();
     
      update();
    });
  });

  btnKey.addEventListener("click", function () {
    stopPick();
    sim.mode = "open"; sim.openedBy = "key";
    for (var i = 0; i < state.pins; i++) { sim.set[i] = true; sim.falseSet[i] = false; }
   
    update();
  });
  btnPick.addEventListener("click", autoPick);
  btnStep.addEventListener("click", function () { stopPick(); setNext(); update(); });
  btnRekey.addEventListener("click", function () {
    state.seed = (Math.floor(Math.random() * 0x7fffffff)) || 1;
    cutLock(); relock();
   
    update();
  });
  btnReset.addEventListener("click", function () { relock(); update(); });

  // for screen readers, a moment after the last change
  var sayTimer = null;
  function announce() {
    clearTimeout(sayTimer);
    sayTimer = setTimeout(function () {
      live.textContent = $("verdict-text").textContent + ". " + $("verdict-sub").textContent + ". " + $("tol-note").textContent;
    }, 260);
  }

  document.addEventListener("keydown", function (e) {
    var on = e.target.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || on === "INPUT" || (/^(BUTTON|A)$/.test(on) && /^( |Enter)$/.test(e.key))) return;
    var k = e.key;
    if (k === "k" || k === "K") btnKey.click();
    else if (k === "p" || k === "P") btnPick.click();
    else if (k === "n" || k === "N" || k === " ") btnStep.click();
    else if (k === "x" || k === "X") btnRekey.click();
    else if (k === "r" || k === "R") btnReset.click();
    else if (k === "d" || k === "D") { state.security = state.security ? 0 : 1; relock(); update(); }
    else if (k === "]") { state.pins = clampInt(state.pins + 1, PINS_MIN, PINS_MAX); cutLock(); relock(); update(); }
    else if (k === "[") { state.pins = clampInt(state.pins - 1, PINS_MIN, PINS_MAX); cutLock(); relock(); update(); }
    else if (k === "=" || k === "+") { state.tol = clamp(state.tol + 5, 0, 100); update(); }
    else if (k === "-" || k === "_") { state.tol = clamp(state.tol - 5, 0, 100); update(); }
    else return;
    e.preventDefault();
  });

  // if reduced motion is turned on in the middle of a run, go straight to the end
  reduceMQ.addEventListener("change", function (e) { reduce = e.matches; if (reduce && pickTimer) autoPick(); });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { dirty = true; });
  window.addEventListener("resize", function () { dirty = true; });

  btnKey.setAttribute("aria-keyshortcuts", "K");
  btnPick.setAttribute("aria-keyshortcuts", "P");
  btnStep.setAttribute("aria-keyshortcuts", "N");
  btnRekey.setAttribute("aria-keyshortcuts", "X");
  btnReset.setAttribute("aria-keyshortcuts", "R");

  update();
  window.requestAnimationFrame(frame);

  // the tests in ../tests read these
  if (typeof exposeForTests === "function") exposeForTests({ state, sim, cutLock, relock, setNext, nextToAct, lock: function () { return { L: L, dir: dir, order: order }; } });
})();
