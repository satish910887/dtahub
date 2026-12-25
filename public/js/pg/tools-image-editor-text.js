/* DTAhub Image Editor: text tools. Three things in one tab:
   1. add text (any font, size, turn, colour, outline) as layers that can be dragged on the photo,
   2. remove text (paint over it or draw a box; the paper or background is filled back in, in the preview and in the saved file),
   3. handwriting: learn a person's own letters from a photo of their writing, then write new words (or replace a line in the photo) the same way.
   Original code. The pixel work lives in /js/dta-ink.js (text remover) and /js/dta-ink-hw.js (handwriting). Nothing leaves the device.
   The editor (tools-image-editor.js) calls the object returned by initTextTools() at fixed points of its preview and its save. */
var PI = Math.PI;
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function hex2rgb(h) { var n = parseInt(String(h).slice(1), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; }
function rgb2hex(c) { return "#" + c.map(function (v) { return ("0" + Math.round(clamp(v, 0, 255)).toString(16)).slice(-2); }).join(""); }
function lumRGB(c) { return .299 * c[0] + .587 * c[1] + .114 * c[2]; }
function seedNow() { return Math.floor(Math.random() * 1e9) + 1; }
function normBox(b) { var x = Math.min(b.x, b.x + b.w), y = Math.min(b.y, b.y + b.h); return { x: x, y: y, w: Math.abs(b.w), h: Math.abs(b.h) }; }

/* fonts: four that every device has, and nine handwriting fonts that ship with the site (open licence, /fonts/hand/) */
var HF = [["caveat", "Caveat"], ["patrick", "Patrick Hand"], ["handlee", "Handlee"], ["gloria", "Gloria Hallelujah"], ["indie", "Indie Flower"], ["shadows", "Shadows Into Light"], ["nothing", "Nothing You Could Do"], ["dancing", "Dancing Script"], ["kalam", "Kalam (Hindi + English)"]];
var TAIL = ",'Kalam','Noto Sans Devanagari',cursive";
var DEV = /[ऀ-ॿ]/;

export function initTextTools(env) {
  var $ = window.$, L = window.L, toast = window.toast, I = window.DTAink, hw = I && I.hw;
  var FAM = { sans: env.FONTS.sans, serif: env.FONTS.serif, mono: env.FONTS.mono, bold: env.FONTS.bold };
  HF.forEach(function (f) { FAM[f[0]] = f[0] === "kalam" ? "'Kalam','Noto Sans Devanagari',cursive" : "'" + f[1] + "'" + TAIL; });
  function fam(f) { return FAM[f] || FAM.sans; }
  var S = env.S, wrap = env.wrap;
  var sel = -1, mode = "add", rmT = "b", pend = null, drag = null, dragIdx = -1, hsel = null, selecting = false, pickC = false, lastRm = null, lastGeo = null, occ = [];
  var fontTick = 0, loaded = {}, lc = {}, lcN = 0, fbc = {}, profs = {}, cur = "", busy = false, forgetT = 0;
  var dflt = { f: "sans", c: "#ffffff", s: .07, o: 100, ol: 1, b: 1 };
  var EMPTY = hw ? hw.newProfile("none", "") : null;
  function layers() { var s = S(); return s ? s.tl || (s.tl = []) : []; }
  function rms() { var s = S(); return s ? s.rm || (s.rm = []) : []; }
  function curL() { var l = layers(); return sel >= 0 && sel < l.length ? l[sel] : null; }
  function on() { return !$("pTx2").hidden; }
  function say(m) { $("tt-ls").textContent = m || ""; }

  /* ---------- fonts load on first use, then the picture is drawn again ---------- */
  function need(f, text) {
    if (!document.fonts || FAM[f] === undefined) return null;
    var hf = HF.some(function (q) { return q[0] === f; }); if (!hf) return null;
    var d = DEV.test(text || ""), key = f + (d ? "d" : "l"); if (loaded[key]) return loaded[key];
    var nm = HF.filter(function (q) { return q[0] === f; })[0][1].replace(/ \(.*/, ""), jobs = [document.fonts.load("400 40px '" + nm + "'", d ? "नमस्ते" : "Aa")];
    if (d) jobs.push(document.fonts.load("400 40px 'Kalam'", "नमस्ते"));
    return (loaded[key] = Promise.all(jobs).then(function () { fontTick++; fbc = {}; lc = {}; env.schedule(); }, function () { /* the system font stays */ }));
  }
  /* size of a fallback font's x-height and letter widths, in x-heights */
  function fbm(f) {
    var fm = fam(f), k = fm + "|" + fontTick; if (fbc[k]) return fbc[k];
    var c = document.createElement("canvas").getContext("2d"); c.font = "100px " + fm;
    var a = c.measureText("x").actualBoundingBoxAscent || 50;
    return (fbc[k] = { family: fm, xr: a / 100, adv: function (ch) { c.font = "100px " + fm; return c.measureText(ch).width / a; } });
  }

  /* ---------- drawing the layers ---------- */
  function drawT(x, l, W, H) {
    var m = Math.min(W, H), px = Math.max(6, l.s * m), lines = String(l.t).split("\n"), lh = px * 1.22; need(l.f, l.t);
    x.save(); x.translate(l.x * W, l.y * H); if (l.r) x.rotate(l.r * PI / 180);
    x.globalAlpha *= (l.o == null ? 100 : l.o) / 100; x.font = (l.b ? "700 " : "400 ") + px + "px " + fam(l.f); x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round";
    var y0 = -(lines.length - 1) * lh / 2, dark = lumRGB(hex2rgb(l.c)) <= 140;
    lines.forEach(function (t, i) {
      if (l.ol) { x.lineWidth = Math.max(2, px / 7); x.strokeStyle = dark ? "rgba(255,255,255,.85)" : "rgba(0,0,0,.8)"; x.strokeText(t, 0, y0 + i * lh); }
      x.fillStyle = l.c; x.fillText(t, 0, y0 + i * lh);
    });
    x.restore();
  }
  /* everything a handwriting layer needs: its profile, the layout of its letters (kept between frames) and the font for letters never taught */
  function hwBits(l) {
    var P = profs[l.p] || EMPTY, fk = l.fb || P.fb || "patrick"; need(fk, l.t);
    var m = fbm(fk), key = [l.t, P.id, P.t, P.n, l.sp, l.jt, l.seed, l.rg, fk, fontTick, l.lh || 0].join("|"), L0 = lc[key];
    if (!L0) {
      if (++lcN > 80) { lc = {}; lcN = 1; }
      L0 = lc[key] = hw.layout(P, String(l.t), { sp: l.sp || 0, jt: l.jt == null ? 40 : l.jt, seed: l.seed || 1, rough: !!l.rg, lh: l.lh || undefined, align: "l", fallback: { adv: m.adv } });
    }
    return { P: P, L: L0, fb: { family: m.family, emPerXh: 1 / m.xr } };
  }
  function drawH(x, l, W, H) {
    if (!hw) return;
    var b = hwBits(l), xh = Math.max(2, l.s * Math.min(W, H)), rgb = l.c ? hex2rgb(l.c) : b.P.ink, dark = l.c ? lumRGB(rgb) < 150 : b.P.pol >= 0;
    hw.paint(x, b.P, b.L, l.x * W, l.y * H, xh, { rgb: rgb, rot: l.r || 0, alpha: (l.o == null ? 100 : l.o) / 100, mode: dark ? "multiply" : "source-over", fb: b.fb });
  }
  /* stage 0 = layers blended into the photo (drawn before the colour and effect passes), stage 1 = on top of it */
  function draw(x, W, H, stage) {
    layers().forEach(function (l, i) {
      if (!l.t) return;
      if ((l.bl && i !== dragIdx ? 0 : 1) !== stage) return;
      if (l.k === "h") drawH(x, l, W, H); else drawT(x, l, W, H);
    });
  }
  function hasBl() { return layers().some(function (l, i) { return l.bl && l.t && i !== dragIdx; }); }
  function hasOv() { return layers().some(function (l, i) { return (!l.bl || i === dragIdx) && l.t; }); }
  /* everything that changes the cached, effect-processed picture */
  function key() {
    var a = [JSON.stringify(rms()), fontTick];
    layers().forEach(function (l, i) { if (l.bl && i !== dragIdx) { a.push(JSON.stringify(l)); if (l.k === "h") { var P = profs[l.p]; a.push(P ? P.t + ":" + P.n : "-"); } } });
    return a.join("|");
  }
  function removeIn(id) {
    if (!I || !rms().length) return null;
    lastRm = I.removeRegions(id, rms(), null); updRs(); return lastRm;
  }

  /* ---------- where a layer is (for touching it) ---------- */
  var meas = document.createElement("canvas").getContext("2d");
  function boxOf(l, W, H) {
    var m = Math.min(W, H), r = (l.r || 0) * PI / 180;
    if (l.k === "h") { var b = hwBits(l), xh = Math.max(2, l.s * m); return { ax: l.x * W, ay: l.y * H, r: r, x0: -.35 * xh, y0: (b.L.top - .35) * xh, x1: (b.L.w + .35) * xh, y1: (b.L.bottom + .35) * xh }; }
    var px = Math.max(6, l.s * m), lines = String(l.t).split("\n"), lh = px * 1.22, w = 0; need(l.f, l.t);
    meas.font = (l.b ? "700 " : "400 ") + px + "px " + fam(l.f); lines.forEach(function (t) { w = Math.max(w, meas.measureText(t).width); });
    w += px * .3; var h = lines.length * lh + px * .1;
    return { ax: l.x * W, ay: l.y * H, r: r, x0: -w / 2, y0: -h / 2, x1: w / 2, y1: h / 2 };
  }
  function handleOf(b) { return [b.ax + b.x1 * Math.cos(b.r) - b.y1 * Math.sin(b.r), b.ay + b.x1 * Math.sin(b.r) + b.y1 * Math.cos(b.r)]; }
  function hit(l, px, py, W, H, tol) {
    var b = boxOf(l, W, H), dx = px - b.ax, dy = py - b.ay, c = Math.cos(-b.r), s = Math.sin(-b.r), lx = dx * c - dy * s, ly = dx * s + dy * c;
    return lx >= b.x0 - tol && lx <= b.x1 + tol && ly >= b.y0 - tol && ly <= b.y1 + tol;
  }
  function kOf(W) { return W / Math.max(1, wrap.getBoundingClientRect().width); }
  /* what is drawn on top of the preview only: the box being drawn, the stroke being painted, the chosen layer with its handle */
  function guide(x, W, H) {
    if (!on()) return;
    var m = Math.min(W, H), lw = Math.max(1.5, m / 320), k = kOf(W), b;
    x.save();
    if (hsel && mode === "hw") { b = normBox(hsel); x.lineWidth = lw * 1.4; x.setLineDash([lw * 5, lw * 4]); x.strokeStyle = "#2f7bff"; x.fillStyle = "rgba(47,123,255,.13)"; x.fillRect(b.x * W, b.y * H, b.w * W, b.h * H); x.strokeRect(b.x * W, b.y * H, b.w * W, b.h * H); x.setLineDash([]); }
    if (pend) {
      if (pend.k === "b") {
        x.lineCap = x.lineJoin = "round"; x.lineWidth = Math.max(2, pend.s * m * 2); x.strokeStyle = "rgba(239,68,68,.4)"; x.beginPath();
        pend.p.forEach(function (q, i) { if (i) x.lineTo(q[0] * W, q[1] * H); else x.moveTo(q[0] * W, q[1] * H); });
        if (pend.p.length === 1) x.lineTo(pend.p[0][0] * W + .01, pend.p[0][1] * H); x.stroke();
      } else { b = normBox(pend); x.fillStyle = "rgba(239,68,68,.2)"; x.fillRect(b.x * W, b.y * H, b.w * W, b.h * H); x.lineWidth = lw * 1.4; x.setLineDash([lw * 5, lw * 4]); x.strokeStyle = "#ef4444"; x.strokeRect(b.x * W, b.y * H, b.w * W, b.h * H); x.setLineDash([]); }
    }
    var l = curL();
    if (l && l.t && mode !== "rem") {
      b = boxOf(l, W, H); x.translate(b.ax, b.ay); x.rotate(b.r); x.lineWidth = lw * 1.5; x.setLineDash([lw * 5, lw * 4]); x.strokeStyle = "#fff"; x.shadowColor = "rgba(0,0,0,.7)"; x.shadowBlur = 4;
      x.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); x.setLineDash([]); x.shadowBlur = 0;
      x.beginPath(); x.arc(b.x1, b.y1, 11 * k, 0, 2 * PI); x.fillStyle = "#f5b82e"; x.fill(); x.lineWidth = lw * 1.5; x.strokeStyle = "#17120a"; x.stroke();
    }
    x.restore();
  }

  /* ---------- touching the photo ---------- */
  function capture(e) { if (wrap.setPointerCapture) { try { wrap.setPointerCapture(e.pointerId); } catch (x) { /* not capturable */ } } e.preventDefault(); }
  function pt(e) { var rc = wrap.getBoundingClientRect(); return { fx: clamp((e.clientX - rc.left) / rc.width, 0, 1), fy: clamp((e.clientY - rc.top) / rc.height, 0, 1) }; }
  function down(e) {
    if (!env.hasImage() || !on() || (e.button && e.button !== 0) || (e.target.dataset && e.target.dataset.h)) return;
    var cv = $("cv"), W = cv.width, H = cv.height, k = kOf(W), p = pt(e), px = p.fx * W, py = p.fy * H;
    if (pickC) { eyedrop(p.fx, p.fy); e.preventDefault(); return; }
    if (mode === "rem") {
      var sm = $("tt-sm").checked ? 1 : 0;
      pend = rmT === "b" ? { k: "b", s: (+$("tt-rz").value) / 400, sm: sm, p: [[p.fx, p.fy]] } : { k: "r", x: p.fx, y: p.fy, w: 0, h: 0, sm: sm };
      drag = { m: "rem", ax: p.fx, ay: p.fy }; capture(e); env.schedule(); return;
    }
    if (mode === "hw" && selecting) { hsel = { x: p.fx, y: p.fy, w: 0, h: 0 }; drag = { m: "sel", ax: p.fx, ay: p.fy }; capture(e); env.schedule(); return; }
    var ls = layers(), l = curL(), i;
    if (l && l.t) {
      var b = boxOf(l, W, H), h = handleOf(b);
      if (Math.hypot(px - h[0], py - h[1]) <= 22 * k) {
        drag = { m: "rot", i: sel, a0: Math.atan2(py - b.ay, px - b.ax), d0: Math.max(8, Math.hypot(px - b.ax, py - b.ay)), s0: l.s, r0: l.r || 0 };
        if (l.bl) dragIdx = sel; capture(e); env.schedule(); return;
      }
    }
    for (i = ls.length - 1; i >= 0; i--) {
      if (ls[i].t && hit(ls[i], px, py, W, H, 8 * k)) {
        pick(i); drag = { m: "mv", i: i, dx: p.fx - ls[i].x, dy: p.fy - ls[i].y, x0: ls[i].x, y0: ls[i].y }; if (ls[i].bl) dragIdx = i; capture(e); env.schedule(); return;
      }
    }
    if (sel >= 0) pick(-1);
  }
  function move(e) {
    if (!drag) return;
    var p = pt(e), l = layers()[drag.i], cv = $("cv"), W = cv.width, H = cv.height;
    if (drag.m === "mv" && l) { l.x = clamp(p.fx - drag.dx, 0, 1); l.y = clamp(p.fy - drag.dy, 0, 1); }
    else if (drag.m === "rot" && l) {
      var ax = l.x * W, ay = l.y * H, px = p.fx * W, py = p.fy * H, d = Math.max(4, Math.hypot(px - ax, py - ay)), a = Math.atan2(py - ay, px - ax), r;
      l.s = clamp(drag.s0 * d / drag.d0, l.k === "h" ? .004 : .01, l.k === "h" ? .2 : .6);
      r = drag.r0 + (a - drag.a0) * 180 / PI; r = ((r + 540) % 360) - 180; if (Math.abs(r) < 1.5) r = 0; l.r = Math.round(r * 10) / 10;
    }
    else if (drag.m === "rem" && pend) {
      if (pend.k === "b") { var q = pend.p[pend.p.length - 1]; if (Math.hypot(p.fx - q[0], p.fy - q[1]) > .0025) pend.p.push([p.fx, p.fy]); }
      else { pend.w = p.fx - drag.ax; pend.h = p.fy - drag.ay; }
    }
    else if (drag.m === "sel" && hsel) { hsel.w = p.fx - drag.ax; hsel.h = p.fy - drag.ay; }
    env.schedule();
  }
  function up() {
    if (!drag) return;
    var d = drag; drag = null;
    if (d.m === "rem" && pend) {
      var g = pend; pend = null;
      if (g.k === "r") { var b = normBox(g); if (b.w < .006 || b.h < .006) { env.schedule(); return; } g = { k: "r", x: b.x, y: b.y, w: b.w, h: b.h, sm: g.sm }; }
      rms().push(g); env.schedule(); env.commit(); updRs(); return;
    }
    if (d.m === "sel" && hsel) {
      var q = normBox(hsel); selecting = false; $("tt-sel").setAttribute("aria-pressed", "false"); env.updMode();
      if (q.w < .01 || q.h < .006) hsel = null; else { hsel = q; say(L("Box set. Type what the writing in the box says, then tap Learn (or Replace).", "बॉक्स बन गया। बॉक्स की लिखावट में जो लिखा है वह टाइप करें, फिर सीखें (या बदलें) दबाएं।")); }
      env.schedule(); return;
    }
    if (dragIdx >= 0) dragIdx = -1;
    env.schedule(); env.commit(); syncProps();
  }
  wrap.addEventListener("pointerdown", down); wrap.addEventListener("pointermove", move);
  /* a second finger (zoom) or the browser took the touch over: put things back and drop what was half drawn */
  function cancel() {
    if (!drag) return;
    var d = drag, l = layers()[d.i]; drag = null; dragIdx = -1;
    if (d.m === "mv" && l && d.x0 != null) { l.x = d.x0; l.y = d.y0; }
    else if (d.m === "rot" && l) { l.s = d.s0; l.r = d.r0; }
    else if (d.m === "rem") pend = null;
    else if (d.m === "sel") hsel = null;
    env.schedule();
  }
  wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", cancel);

  /* a colour taken from the photo itself (average of a few pixels) */
  function eyedrop(fx, fy) {
    var b = env.base(), c = document.createElement("canvas"); c.width = c.height = 1;
    c.getContext("2d").drawImage(b, clamp(Math.round(fx * b.width) - 1, 0, Math.max(0, b.width - 3)), clamp(Math.round(fy * b.height) - 1, 0, Math.max(0, b.height - 3)), 3, 3, 0, 0, 1, 1);
    var d = c.getContext("2d").getImageData(0, 0, 1, 1).data, hex = rgb2hex([d[0], d[1], d[2]]), l = curL();
    pickC = false; $("tt-eye").setAttribute("aria-pressed", "false"); env.updMode();
    if (l) l.c = hex; else dflt.c = hex;
    syncProps(); env.schedule(); env.commit();
  }

  /* ---------- layers ---------- */
  function pick(i) {
    sel = i; var l = curL();
    if (l) $("tt-txt").value = l.t;
    sync(); env.schedule();
  }
  function cropCentre() { var c = S().crop; return { x: c.x + c.w / 2, y: c.y + c.h / 2, l: c.x + .08 * c.w }; }
  function addText() {
    var raw = $("tt-txt").value.trim(), txt = raw || L("Your text", "आपका टेक्स्ट"), c = cropCentre(), n = layers().length;
    var l = { k: "t", t: txt, x: c.x, y: clamp(c.y + .06 * (n % 4), 0, 1), s: dflt.s, r: 0, c: dflt.c, f: dflt.f, o: dflt.o, ol: dflt.ol, b: dflt.b, bl: 0 };
    layers().push(l); sel = layers().length - 1; $("tt-txt").value = txt; sync(); env.schedule(); env.commit();
    if (!raw) { $("tt-txt").focus(); $("tt-txt").select(); }
  }
  /* ---------- where new handwriting goes: free paper, never on top of writing that is already there ---------- */
  function widthOf(l, str) {
    var P = profs[l.p] || EMPTY, m = fbm(l.fb || P.fb || "patrick");
    return hw.layout(P, str, { sp: l.sp || 0, jt: 0, seed: 1, rough: !!l.rg, align: "l", fallback: { adv: m.adv } }).w * 1.03;
  }
  /* split the text into lines that are at most `maxXh` x-heights wide; null when one word is wider than that */
  function wrapText(l, maxXh) {
    var out = [], bad = false;
    function put(c) { if (c.indexOf(" ") < 0 && widthOf(l, c) > maxXh) bad = true; out.push(c); }
    String(l.t).split("\n").forEach(function (ln) {
      var cur = "";
      ln.split(/\s+/).filter(Boolean).forEach(function (w) {
        var t = cur ? cur + " " + w : w;
        if (!cur || widthOf(l, t) <= maxXh) { cur = t; return; }
        put(cur); cur = w;
      });
      put(cur);
    });
    return bad ? null : out.join("\n");
  }
  function boundsOf(ox, oy, a, w, top, bot) {
    var c = Math.cos(a), s = Math.sin(a), xs = [], ys = [];
    [[0, top], [w, top], [w, bot], [0, bot]].forEach(function (p) { xs.push(ox + p[0] * c - p[1] * s); ys.push(oy + p[0] * s + p[1] * c); });
    return { x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys), x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys) };
  }
  function overlap(a, b) { var w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return w > 0 && h > 0 ? w * h : 0; }
  function shrink(r, dy) { return { x0: r.x0, x1: r.x1, y0: r.y0 + dy, y1: Math.max(r.y0 + dy + 1, r.y1 - dy) }; }
  function markOcc(b) {
    var q = normBox(b);
    if (occ.some(function (o) { return Math.abs(o.x - q.x) + Math.abs(o.y - q.y) + Math.abs(o.w - q.w) + Math.abs(o.h - q.h) < 1e-6; })) return;
    occ.push(q); if (occ.length > 12) occ.shift();
  }
  /* the parts of the photo that already hold writing: boxes the person drew around writing, and the layers (a little smaller, so that lines may sit close) */
  function takenRects(W, H, skip, xh) {
    var out = occ.map(function (o) { var r = { x0: o.x * W, y0: o.y * H, x1: (o.x + o.w) * W, y1: (o.y + o.h) * H }; return shrink(r, Math.min(.15 * (r.y1 - r.y0), .5 * xh)); });
    layers().forEach(function (q) {
      if (!q.t || q === skip) return;
      var b = boxOf(q, W, H), c = Math.cos(b.r), s = Math.sin(b.r);
      out.push(shrink(boundsOf(b.ax + b.x0 * c, b.ay + b.x0 * s, b.r, b.x1 - b.x0, b.y0, b.y1), .35 * xh));
    });
    return out;
  }
  /* share of a part of the photo that is clearly darker or lighter than the paper around it (writing, drawings) */
  var probe = document.createElement("canvas"), pcx = probe.getContext("2d", { willReadFrequently: true });
  function inkIn(r, xh) {
    var b = env.base(), x0 = clamp(r.x0, 0, b.width - 1), y0 = clamp(r.y0, 0, b.height - 1), sw = clamp(r.x1, 1, b.width) - x0, sh = clamp(r.y1, 1, b.height) - y0;
    if (sw < 2 || sh < 2) return 0;
    var u = Math.max(1, xh / 6), dw = clamp(Math.ceil(sw / u), 4, 700), dh = clamp(Math.ceil(sh / u), 2, 200);
    probe.width = dw; probe.height = dh; pcx.imageSmoothingEnabled = true; pcx.imageSmoothingQuality = "high"; pcx.drawImage(b, x0, y0, sw, sh, 0, 0, dw, dh);
    var d = pcx.getImageData(0, 0, dw, dh).data, n = dw * dh, v = new Uint8Array(n), h = new Uint32Array(256), i, acc = 0, med = 0, c = 0;
    for (i = 0; i < n; i++) { v[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; h[v[i]]++; }
    for (i = 0; i < 256; i++) { acc += h[i]; if (acc * 2 >= n) { med = i; break; } }
    for (i = 0; i < n; i++) if (Math.abs(v[i] - med) > 45) c++;
    return c / n;
  }
  /* sets l.x, l.y, l.s and l.t so that the writing sits on the nearest empty line inside the picture (below the writing it was learned from, else above it).
     Long text is split into lines; if there is no room it is made smaller, down to half. Returns a note for the person about what had to change. */
  function placeHand(l) {
    var b = env.base(), W = b.width, H = b.height, m = Math.min(W, H), cr = S().crop, g = lastGeo, a = (l.r || 0) * PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    var X0 = (cr.x + .03 * cr.w) * W, X1 = (cr.x + .97 * cr.w) * W, Y0 = (cr.y + .03 * cr.h) * H, Y1 = (cr.y + .97 * cr.h) * H;
    var ox = g ? g.x * W : X0 + .05 * cr.w * W, oy = g ? g.y * H : cr.y * H + .22 * cr.h * H, t0 = l.t, s0 = l.s, note = "", pick = null, i, KS = [0];
    if (g && X1 - ox < .3 * (X1 - X0)) ox = X0 + .02 * (X1 - X0);
    for (i = 1; i <= 14; i++) KS.push(i); for (i = 1; i <= 14; i++) KS.push(-i);
    [1, .88, .77, .68, .6, .5].some(function (f) {
      l.s = Math.max(.004, s0 * f);
      var xh = Math.max(2, l.s * m), maxXh = Math.max(4, (X1 - ox) / Math.max(.5, ca) / xh), t = t0;
      if (widthOf(l, t0) > maxXh) { t = wrapText(l, maxXh); if (t === null) return false; }
      var L0 = hw.layout(profs[l.p] || EMPTY, t, { sp: l.sp || 0, jt: l.jt, seed: l.seed, rough: !!l.rg, lh: l.lh || undefined, align: "l", fallback: { adv: fbm(l.fb || (profs[l.p] || EMPTY).fb || "patrick").adv } });
      if (L0.w > maxXh) return false;
      var step = L0.lh * xh, taken = takenRects(W, H, l, xh), nl = String(t).split("\n").length, clean = null;
      KS.forEach(function (k) {
        var qx = ox - k * step * sa, qy = oy + k * step * ca, full = boundsOf(qx, qy, a, L0.w * xh, L0.top * xh, L0.bottom * xh);
        var out = Math.max(0, X0 - full.x0) + Math.max(0, full.x1 - X1) + Math.max(0, Y0 - full.y0) + Math.max(0, full.y1 - Y1);
        if (out >= .5) return;
        var core = boundsOf(qx, qy, a, L0.w * xh, -1.3 * xh, ((nl - 1) * L0.lh + .3) * xh), area = Math.max(1, (core.x1 - core.x0) * (core.y1 - core.y0)), hit = 0;
        taken.forEach(function (q) { hit += overlap(core, q); });
        var ink = hit ? 1 : inkIn(core, xh), ok = !hit && ink < .03, ord = Math.abs(k) * .01 + (k < 0 ? .005 : 0);
        var q = { x: qx, y: qy, s: l.s, t: t, clean: ok, pen: (hit / area) * 10 + ink * 8 + ord + (1 - f) * 1.2 };
        if (ok && (!clean || ord < clean.ord)) { q.ord = ord; clean = q; }
        if (!pick || (!pick.clean && (ok || q.pen < pick.pen))) pick = q;
      });
      if (clean) { pick = clean; return true; }
      return false;
    });
    if (!pick) { pick = { x: clamp(ox, X0, X1), y: clamp(oy, Y0, Y1), s: Math.max(.004, s0 * .5), t: t0, clean: false }; }
    l.x = clamp(pick.x / W, 0, 1); l.y = clamp(pick.y / H, 0, 1); l.s = pick.s; l.t = pick.t;
    if (l.t !== t0) note = L("The text was split into lines to fit the photo. ", "फोटो में फिट करने के लिए टेक्स्ट को लाइनों में बांटा गया। ");
    if (l.s < s0 * .97) note += L("It was made a little smaller to fit. ", "फिट करने के लिए इसे थोड़ा छोटा किया गया। ");
    if (!pick.clean) note += L("No clear empty space was found, so drag the writing to where you want it. ", "कोई खाली जगह नहीं मिली, इसलिए लिखावट को अपनी पसंद की जगह खींचकर ले जाएं। ");
    return note;
  }
  async function writeHand() {
    if (!hw || !env.hasImage() || busy) return;
    var raw = $("tt-txt").value.trim(), txt = raw || L("Your text", "आपका टेक्स्ट"), P = curProf(), g = lastGeo;
    var l = { k: "h", t: txt, x: 0, y: 0, s: g ? g.s : .022, r: g ? g.r : 0, c: "", o: 100, sp: 0, jt: 40, seed: seedNow(), p: P ? P.id : "", rg: 0, bl: 1, fb: "", lh: g && g.lh ? g.lh : 0 };
    /* the widths of letters that are drawn with a font are only known once that font is loaded */
    busy = true; try { await Promise.race([need(l.fb || (P && P.fb) || "patrick", txt), new Promise(function (r) { setTimeout(r, 1500); })]); } finally { busy = false; }
    if (!env.hasImage()) return;
    var note = placeHand(l);
    layers().push(l); sel = layers().length - 1; $("tt-txt").value = l.t; sync(); env.schedule(); env.commit();
    if (!P || !hasLetters(P)) note += L("No handwriting taught yet, so this uses a similar handwriting font. Teach it from a photo of your own writing to get your style.", "अभी कोई हैंडराइटिंग नहीं सिखाई गई, इसलिए यह मिलते-जुलते हैंडराइटिंग फॉन्ट में है। अपनी शैली के लिए अपनी लिखावट की फोटो से सिखाएं।");
    say(note.trim());
    if (!raw) { $("tt-txt").focus(); $("tt-txt").select(); }
  }
  function dupLayer() {
    var l = curL(); if (!l) return; var c = JSON.parse(JSON.stringify(l)); c.x = clamp(c.x + .03, 0, 1); c.y = clamp(c.y + .03, 0, 1); if (c.k === "h") c.seed = seedNow();
    layers().push(c); sel = layers().length - 1; sync(); env.schedule(); env.commit();
  }
  function delLayer() {
    var l = curL(); if (!l) return; layers().splice(sel, 1); sel = Math.min(sel, layers().length - 1); var n = curL(); if (n) $("tt-txt").value = n.t;
    sync(); env.schedule(); env.commit();
  }
  var STEP = .002;
  function nudge(dx, dy, big) { var l = curL(); if (!l) return; var s = STEP * (big ? 5 : 1); l.x = clamp(l.x + dx * s, 0, 1); l.y = clamp(l.y + dy * s, 0, 1); env.schedule(); }
  (function () {
    var t1 = 0, t2 = 0;
    function stop() { clearTimeout(t1); clearInterval(t2); if (t1 || t2) { t1 = t2 = 0; env.commit(); } }
    [].forEach.call($("tt-nd").children, function (b) {
      var d = b.dataset.d.split(",").map(Number);
      b.addEventListener("pointerdown", function (e) { if (e.button) return; e.preventDefault(); stop(); nudge(d[0], d[1]); t1 = setTimeout(function () { t2 = setInterval(function () { nudge(d[0], d[1], true); }, 70); }, 380); });
      ["pointerup", "pointercancel", "pointerleave", "blur"].forEach(function (ev) { b.addEventListener(ev, stop); });
      b.addEventListener("click", function (e) { if (e.detail === 0) { nudge(d[0], d[1]); env.commit(); } });   /* Enter or Space on a focused button */
    });
    /* arrow keys move the chosen layer while its name is focused (hold Shift for bigger steps) */
    var kt = 0, KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    $("tt-list").addEventListener("keydown", function (e) {
      var d = KEYS[e.key]; if (!d || !curL()) return;
      e.preventDefault(); nudge(d[0], d[1], e.shiftKey); clearTimeout(kt); kt = setTimeout(function () { env.commit(); }, 450);
    });
  })();

  /* ---------- what the remover did ---------- */
  function updRs() {
    var el = $("tt-rs"), n = rms().length; if (!el) return;
    el.textContent = !n ? L("Nothing cleaned yet.", "अभी कुछ साफ़ नहीं किया गया।")
      : L(n + (n === 1 ? " area" : " areas") + " cleaned. The paper or background was filled back in.", n === 1 ? "1 हिस्सा साफ़ किया गया। कागज़ या बैकग्राउंड वापस भर दिया गया।" : n + " हिस्से साफ़ किए गए। कागज़ या बैकग्राउंड वापस भर दिया गया।");
  }

  /* ---------- the person's handwritings (profiles), kept on this device ---------- */
  function curProf() { return cur && profs[cur] ? profs[cur] : null; }
  function saveCur() { try { localStorage.setItem("dta_ink_cur", cur || ""); } catch (e) { /* private mode */ } }
  function newProf() {
    var id = "h" + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36), P = hw.newProfile(id, L("My handwriting ", "मेरी हैंडराइटिंग ") + (Object.keys(profs).length + 1));
    profs[id] = P; cur = id; saveCur(); hw.store.put(P); return P;
  }
  function hasLetters(P) { return !!P && (Object.keys(P.glyphs).some(function (k) { return P.glyphs[k].length; }) || Object.keys(P.words).length > 0); }
  function learnedChars(P) { return Object.keys(P.glyphs).filter(function (k) { return P.glyphs[k].length; }).sort(); }
  function refreshProfs() {
    var s = $("tt-pr"), ids = Object.keys(profs).sort(function (a, b) { return (profs[a].t || 0) - (profs[b].t || 0); });
    s.textContent = "";
    if (!ids.length) { opt(s, "", L("None taught yet", "अभी कोई नहीं सिखाई")); s.disabled = true; }
    else { ids.forEach(function (id) { opt(s, id, profs[id].name + " (" + learnedChars(profs[id]).length + ")"); }); s.disabled = false; s.value = cur; }
    $("tt-pd").disabled = !curProf();
    var sp = $("tt-pd").firstElementChild; if (sp && !forgetT) sp.textContent = L("Forget", "भुलाएं");
  }
  /* the letters taught so far, each drawn small in the person's own ink; tap one to forget it */
  function renderGal() {
    var P = curProf(), box = $("tt-gal"); box.textContent = "";
    if (!P || !hw) { $("tt-cnt").textContent = "0"; return; }
    var chars = learnedChars(P), words = Object.keys(P.words); $("tt-cnt").textContent = chars.length + (words.length ? " + " + words.length + " " + L("words", "शब्द") : "");
    chars.concat(words).forEach(function (t) {
      var Lc = hw.layout(P, t, { jt: 0, seed: 1 }), xh = 15, w = Math.max(12, Math.ceil(Lc.w * xh) + 10), h = Math.max(12, Math.ceil((Lc.bottom - Lc.top) * xh) + 10);
      var b = document.createElement("button"), c = document.createElement("canvas"); b.type = "button"; b.className = "tt-g"; c.width = w; c.height = h; c.setAttribute("aria-hidden", "true");
      hw.paint(c.getContext("2d"), P, Lc, 5, 5 - Lc.top * xh, xh, { rgb: P.ink, mode: "source-over", fb: { family: "cursive", emPerXh: 2 } });
      b.setAttribute("aria-label", L("Learned “" + t + "”. Tap to forget it.", "सीखा हुआ “" + t + "”। भुलाने के लिए टैप करें।")); b.appendChild(c);
      b.onclick = function () {
        if (P.glyphs[t]) delete P.glyphs[t]; else delete P.words[t];
        hw.store.put(P); renderGal(); refreshProfs(); updMiss(); lc = {}; env.schedule(); env.commit();
        toast(L("Forgot “" + t + "”. Teach it again from another sample.", "“" + t + "” भुला दिया। किसी और नमूने से दोबारा सिखाएं।"));
      };
      box.appendChild(b);
    });
  }
  /* which letters of the text have never been taught (they are drawn with a similar handwriting font) */
  function updMiss() {
    var el = $("tt-miss"), P = curProf(), l = curL(), t = l && l.k === "h" ? l.t : $("tt-txt").value; if (!el) return;
    if (!hw || mode !== "hw" || !String(t).trim()) { el.textContent = ""; return; }
    var m = hw.missing(P || EMPTY, t, l && l.k === "h" && l.rg);
    el.textContent = !hasLetters(P) ? "" : m.length ? L("Not taught yet: " + m.join(" ") + ". They are drawn with a similar handwriting font. Teach them from another sample to use your own.", "अभी नहीं सिखाए गए: " + m.join(" ") + "। ये मिलते-जुलते हैंडराइटिंग फॉन्ट में बनेंगे। अपने अक्षर पाने के लिए किसी और नमूने से सिखाएं।") : L("Every letter of this text is in your handwriting ✓", "इस टेक्स्ट का हर अक्षर आपकी हैंडराइटिंग में है ✓");
  }
  function profInit() {
    if (!hw) return;
    hw.store.list().then(function (a) {
      a.forEach(function (P) { if (P && P.id && P.glyphs) profs[P.id] = P; });
      var c = ""; try { c = localStorage.getItem("dta_ink_cur") || ""; } catch (e) { /* private mode */ }
      cur = profs[c] ? c : Object.keys(profs)[0] || ""; refreshProfs(); renderGal(); updMiss(); env.schedule();
    }, function () { refreshProfs(); });
  }

  /* ---------- learn from a part of the photo, and replace a line of writing ---------- */
  function tick() { return new Promise(function (r) { setTimeout(r, 40); }); }
  function setBusy(b, msg) { busy = b; ["tt-learn", "tt-rep", "tt-wr", "tt-sel"].forEach(function (id) { $(id).disabled = b; }); if (msg !== undefined) say(msg); }
  function regionOf(box) { var c = env.region(box, 1600); return { c: c, id: c.getContext("2d").getImageData(0, 0, c.width, c.height) }; }
  function mapGeo(geo, c) {
    var ln = geo && geo.lines && geo.lines[0]; if (!ln) return null;
    return { x: (c.ox + ln.x) / c.cw, y: (c.oy + ln.y) / c.ch, s: ln.xh / Math.min(c.cw, c.ch), r: Math.round(geo.angle * 10) / 10, lh: geo.pitch ? Math.round(geo.pitch * 100) / 100 : 0 };
  }
  function errText(e) {
    return e === "noink" ? L("No writing found in the box. Draw it a little bigger, around the writing only.", "बॉक्स में कोई लिखावट नहीं मिली। उसे थोड़ा बड़ा बनाएं, सिर्फ लिखावट के चारों ओर।")
      : e === "notext" ? L("Type what the writing in the box says.", "बॉक्स की लिखावट में जो लिखा है वह टाइप करें।")
      : e === "nomatch" ? L("Could not match the typed words with the writing. Check the spelling, or draw the box around one word at a time.", "टाइप किए शब्द लिखावट से मेल नहीं खाए। स्पेलिंग जांचें, या एक बार में एक शब्द के चारों ओर बॉक्स बनाएं।")
      : L("Could not read that part of the photo.", "फोटो का वह हिस्सा पढ़ा नहीं जा सका।");
  }
  /* returns { res, geo } or null; the message for the person is written here */
  async function doLearn() {
    var old = $("tt-old").value.trim();
    if (!hsel || hsel.w < .01 || hsel.h < .006) { say(L("Draw a box around some of your writing first.", "पहले अपनी लिखावट के चारों ओर बॉक्स बनाएं।")); return null; }
    if (!old) { say(errText("notext")); $("tt-old").focus(); return null; }
    setBusy(true, L("Learning…", "सीख रहा है…")); await tick();
    var res, rd;
    try { rd = regionOf(hsel); res = hw.learn(rd.id.data, rd.c.width, rd.c.height, old); } catch (e) { res = { error: "fail" }; }
    setBusy(false);
    if (res.error) { say(errText(res.error)); return null; }
    var rp = res.report;
    if (!rp.letters && !rp.approx && !rp.words) { say(L("Nothing could be learned: the words could not be matched with the writing. Check the spelling, or draw the box around one word at a time.", "कुछ सीखा नहीं जा सका: शब्द लिखावट से मेल नहीं खाए। स्पेलिंग जांचें, या एक बार में एक शब्द के चारों ओर बॉक्स बनाएं।")); return null; }
    var P = curProf() || newProf(); hw.addToProfile(P, res); hw.store.put(P);
    refreshProfs(); renderGal(); updMiss(); lc = {};
    var geo = mapGeo(res.geo, rd.c); if (geo) lastGeo = geo;
    markOcc(hsel);
    say(L("Learned " + rp.letters + " letters" + (rp.words ? " and " + rp.words + " whole words" : "") + (rp.approx ? " (+" + rp.approx + " rough ones)" : "") + "." + (rp.skipped.length ? " Skipped: " + rp.skipped.join(", ") + " (draw the box around one word at a time)." : ""),
      rp.letters + " अक्षर" + (rp.words ? " और " + rp.words + " पूरे शब्द" : "") + (rp.approx ? " (+" + rp.approx + " कच्चे)" : "") + " सीखे।" + (rp.skipped.length ? " छोड़े गए: " + rp.skipped.join(", ") + " (एक बार में एक शब्द के चारों ओर बॉक्स बनाएं)।" : "")));
    return { res: res, geo: geo };
  }
  async function doReplace() {
    var txt = $("tt-txt").value.trim();
    if (!hsel || hsel.w < .01 || hsel.h < .006) { say(L("Draw a box around the writing you want to replace first.", "पहले उस लिखावट के चारों ओर बॉक्स बनाएं जिसे बदलना है।")); return; }
    if (!txt) { say(L("Type the new text in the Text box above.", "ऊपर टेक्स्ट बॉक्स में नया टेक्स्ट टाइप करें।")); $("tt-txt").focus(); return; }
    var box = { x: hsel.x, y: hsel.y, w: hsel.w, h: hsel.h }, geo = null, learnt = null;
    if ($("tt-old").value.trim()) { learnt = await doLearn(); if (learnt) geo = learnt.geo; }
    if (!geo) {
      setBusy(true, L("Measuring the writing…", "लिखावट नाप रहा है…")); await tick();
      try { var rd = regionOf(box), m = hw.measure(rd.id.data, rd.c.width, rd.c.height); if (!m.error) geo = mapGeo(m.geo, rd.c); } catch (e) { geo = null; }
      setBusy(false);
    }
    if (!geo) { say(L("No writing found in the box, so there is nothing to replace.", "बॉक्स में कोई लिखावट नहीं मिली, इसलिए बदलने को कुछ नहीं है।")); return; }
    var P = curProf(); markOcc(box);
    rms().push({ k: "r", x: box.x, y: box.y, w: box.w, h: box.h, sm: 1 });
    var l = { k: "h", t: txt, x: geo.x, y: geo.y, s: geo.s, r: geo.r, c: "", o: 100, sp: 0, jt: 40, seed: seedNow(), p: P ? P.id : "", rg: 0, bl: 1, fb: "", lh: geo.lh };
    layers().push(l); sel = layers().length - 1; lastGeo = geo; hsel = null; $("tt-txt").value = txt;
    sync(); env.schedule(); env.commit();
    say(L("Replaced. If it sits a little off, drag it, use the arrow buttons, or change Size and Turn." + (learnt ? "" : " The size and slant were measured from the box, so adjust them if needed."), "बदल दिया। थोड़ा खिसका हो तो उसे खींचें, तीर वाले बटन इस्तेमाल करें, या साइज़ और घुमाव बदलें।" + (learnt ? "" : " साइज़ और झुकाव बॉक्स से नापे गए हैं, ज़रूरत हो तो ठीक करें।")));
  }

  /* ---------- the controls ---------- */
  var TFN = [["sans", "Clean", "साफ़"], ["serif", "Serif", "सेरिफ़"], ["mono", "Typewriter", "टाइपराइटर"], ["bold", "Poster", "पोस्टर"]];
  function opt(parent, v, t) { var o = document.createElement("option"); o.value = v; o.textContent = t; parent.appendChild(o); }
  function fillFonts() {
    var f = $("tt-fo"), b = $("tt-fb"), v1 = f.value, v2 = b.value, g1 = document.createElement("optgroup"), g2 = document.createElement("optgroup");
    f.textContent = ""; b.textContent = ""; g1.label = L("Clean fonts", "साफ़ फॉन्ट"); g2.label = L("Handwriting fonts", "हैंडराइटिंग फॉन्ट");
    TFN.forEach(function (q) { opt(g1, q[0], L(q[1], q[2])); }); HF.forEach(function (q) { opt(g2, q[0], q[1]); });
    f.appendChild(g1); f.appendChild(g2); f.value = v1 || "sans";
    opt(b, "", L("Automatic (closest match)", "अपने आप (सबसे मिलता)")); HF.forEach(function (q) { opt(b, q[0], q[1]); }); b.value = v2 || "";
  }
  function chipLabel(q) { return (q.k === "h" ? "✍ " : "T ") + (String(q.t).replace(/\s+/g, " ").slice(0, 16) || "…"); }
  /* the settings of the chosen layer */
  function syncProps() {
    var l = curL(), p = $("tt-props"); p.hidden = !l; if (!l) return;
    var h = l.k === "h", sz = $("tt-sz"), P = h ? (profs[l.p] || EMPTY) : null, o = l.o == null ? 100 : l.o;
    $("tt-tx").hidden = h; $("tt-hx").hidden = !h;
    sz.min = h ? 2 : 1; sz.max = h ? 80 : 40; sz.step = h ? 1 : .5; sz.value = h ? l.s * 500 : l.s * 100; $("tt-szn").textContent = Math.round(+sz.value * 10) / 10;
    $("tt-ro").value = l.r || 0; $("tt-ron").textContent = Math.round(l.r || 0) + "°"; $("tt-op").value = o; $("tt-opn").textContent = Math.round(o);
    $("tt-co").value = l.c || (P && P.ink ? rgb2hex(P.ink) : "#222222"); $("tt-bl").checked = !!l.bl;
    if (h) { var j = l.jt == null ? 40 : l.jt; $("tt-sp").value = l.sp || 0; $("tt-spn").textContent = l.sp || 0; $("tt-jt").value = j; $("tt-jtn").textContent = j; $("tt-rg").checked = !!l.rg; $("tt-fb").value = l.fb || ""; }
    else { $("tt-fo").value = l.f; $("tt-ol").checked = !!l.ol; $("tt-bd").checked = !!l.b; }
  }
  function sync() {
    var ls = layers(), box = $("tt-list"), had = !!(document.activeElement && box.contains(document.activeElement));
    if (sel >= ls.length) sel = ls.length - 1;
    var l = curL();
    [].forEach.call($("ttm").children, function (b) { b.setAttribute("aria-pressed", b.dataset.m === mode ? "true" : "false"); });
    [].forEach.call(document.querySelectorAll(".tt-h"), function (p) { p.hidden = p.dataset.m !== mode; });
    $("ttE").hidden = mode === "rem"; $("ttR").hidden = mode !== "rem"; $("ttW").hidden = mode !== "hw";
    $("tt-add").hidden = mode === "hw"; $("tt-wr").hidden = mode !== "hw"; $("tt-dup").disabled = $("tt-del").disabled = !l;
    box.textContent = "";
    ls.forEach(function (q, i) {
      var b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.setAttribute("aria-pressed", i === sel ? "true" : "false"); b.textContent = chipLabel(q);
      b.onclick = function () { pick(i); if (box.children[i]) box.children[i].focus(); }; box.appendChild(b);
    });
    if (had && box.children[sel]) box.children[sel].focus();
    if (l && document.activeElement !== $("tt-txt")) $("tt-txt").value = l.t;
    [].forEach.call($("tt-rt").children, function (b) { b.setAttribute("aria-pressed", b.dataset.t === rmT ? "true" : "false"); });
    $("tt-rzn").textContent = $("tt-rz").value; $("tt-ru").disabled = $("tt-rc").disabled = !rms().length;
    syncProps(); updRs(); updMiss();
  }
  function setMode(m) {
    mode = m; selecting = false; pickC = false; pend = null; $("tt-sel").setAttribute("aria-pressed", "false"); $("tt-eye").setAttribute("aria-pressed", "false");
    sync(); env.updMode(); env.schedule();
  }
  function reset() {
    sel = -1; pend = null; drag = null; dragIdx = -1; hsel = null; selecting = false; pickC = false; lastGeo = null; lastRm = null; occ = [];
    $("tt-sel").setAttribute("aria-pressed", "false"); $("tt-eye").setAttribute("aria-pressed", "false"); $("tt-old").value = ""; say(""); sync();
  }
  function bindL(id, ev, fn, commit) { $(id).addEventListener(ev, function () { var l = curL(); if (!l) return; fn(l, this); env.schedule(); if (commit) env.commit(); }); }
  function onCommit(id) { $(id).addEventListener("change", function () { if (curL()) env.commit(); }); }
  bindL("tt-sz", "input", function (l, el) { l.s = l.k === "h" ? +el.value / 500 : +el.value / 100; $("tt-szn").textContent = el.value; if (l.k === "t") dflt.s = l.s; }); onCommit("tt-sz");
  bindL("tt-ro", "input", function (l, el) { l.r = +el.value; $("tt-ron").textContent = el.value + "°"; }); onCommit("tt-ro");
  bindL("tt-op", "input", function (l, el) { l.o = +el.value; $("tt-opn").textContent = el.value; if (l.k === "t") dflt.o = l.o; }); onCommit("tt-op");
  bindL("tt-co", "input", function (l, el) { l.c = el.value; if (l.k === "t") dflt.c = l.c; }); onCommit("tt-co");
  bindL("tt-fo", "change", function (l, el) { l.f = el.value; dflt.f = l.f; }, true);
  bindL("tt-ol", "change", function (l, el) { l.ol = el.checked ? 1 : 0; dflt.ol = l.ol; }, true);
  bindL("tt-bd", "change", function (l, el) { l.b = el.checked ? 1 : 0; dflt.b = l.b; }, true);
  bindL("tt-bl", "change", function (l, el) { l.bl = el.checked ? 1 : 0; }, true);
  bindL("tt-sp", "input", function (l, el) { l.sp = +el.value; $("tt-spn").textContent = el.value; }); onCommit("tt-sp");
  bindL("tt-jt", "input", function (l, el) { l.jt = +el.value; $("tt-jtn").textContent = el.value; }); onCommit("tt-jt");
  bindL("tt-rg", "change", function (l, el) { l.rg = el.checked ? 1 : 0; updMiss(); }, true);
  bindL("tt-fb", "change", function (l, el) { l.fb = el.value; }, true);
  $("tt-ink").onclick = function () { var l = curL(); if (!l) return; l.c = ""; syncProps(); env.schedule(); env.commit(); };
  $("tt-again").onclick = function () { var l = curL(); if (!l || l.k !== "h") return; l.seed = seedNow(); env.schedule(); env.commit(); };
  $("tt-txt").addEventListener("input", function () {
    var l = curL(); if (l) { l.t = this.value; var c = $("tt-list").children[sel]; if (c) c.textContent = chipLabel(l); env.schedule(); } updMiss();
  });
  $("tt-txt").addEventListener("change", function () { if (curL()) { env.commit(); sync(); } });
  [].forEach.call($("ttm").children, function (b) { b.addEventListener("click", function () { setMode(b.dataset.m); }); });
  [].forEach.call($("tt-rt").children, function (b) { b.addEventListener("click", function () { rmT = b.dataset.t; sync(); }); });
  $("tt-rz").addEventListener("input", function () { $("tt-rzn").textContent = this.value; });
  $("tt-ru").onclick = function () { if (rms().length) { rms().pop(); env.schedule(); env.commit(); sync(); } };
  $("tt-rc").onclick = function () { if (rms().length) { S().rm = []; lastRm = null; env.schedule(); env.commit(); sync(); } };
  $("tt-add").onclick = addText; $("tt-wr").onclick = writeHand; $("tt-dup").onclick = dupLayer; $("tt-del").onclick = delLayer;
  $("tt-eye").onclick = function () { pickC = !pickC; this.setAttribute("aria-pressed", pickC ? "true" : "false"); env.updMode(); };
  $("tt-sel").onclick = function () {
    selecting = !selecting; this.setAttribute("aria-pressed", selecting ? "true" : "false");
    if (selecting) { sel = -1; sync(); say(L("Drag on the photo to draw the box.", "फोटो पर खींचकर बॉक्स बनाएं।")); } env.updMode(); env.schedule();
  };
  $("tt-selc").onclick = function () { hsel = null; selecting = false; $("tt-sel").setAttribute("aria-pressed", "false"); say(""); env.updMode(); env.schedule(); };
  $("tt-learn").onclick = function () { if (!busy && hw) doLearn(); };
  $("tt-rep").onclick = function () { if (!busy && hw) doReplace(); };
  $("tt-pr").addEventListener("change", function () { cur = this.value; saveCur(); renderGal(); updMiss(); });
  $("tt-pn").onclick = function () {
    if (!hw) return; if (curProf() && !hasLetters(curProf())) { toast(L("This handwriting is still empty. Teach it below.", "यह हैंडराइटिंग अभी खाली है। नीचे से सिखाएं।")); return; }
    newProf(); refreshProfs(); renderGal(); updMiss(); toast(L("New handwriting started. Teach it below.", "नई हैंडराइटिंग शुरू हुई। नीचे से सिखाएं।"));
  };
  $("tt-pd").onclick = function () {
    var P = curProf(); if (!P) return; var sp = this.firstElementChild;
    if (!forgetT) { sp.textContent = L("Tap again to forget", "भुलाने के लिए फिर टैप करें"); forgetT = setTimeout(function () { forgetT = 0; sp.textContent = L("Forget", "भुलाएं"); }, 4000); return; }
    clearTimeout(forgetT); forgetT = 0; sp.textContent = L("Forget", "भुलाएं");
    hw.store.del(P.id); delete profs[P.id]; cur = Object.keys(profs)[0] || ""; saveCur(); refreshProfs(); renderGal(); updMiss(); lc = {}; env.schedule();
    toast(L("Handwriting forgotten from this device.", "यह हैंडराइटिंग इस डिवाइस से हटा दी गई।"));
  };
  document.addEventListener("langchange", function () { fillFonts(); sync(); renderGal(); refreshProfs(); });

  if (!hw || !I) { ["tt-wr", "tt-learn", "tt-rep", "tt-sel"].forEach(function (id) { $(id).disabled = true; }); say(L("The handwriting engine could not load. Reload the page.", "हैंडराइटिंग इंजन लोड नहीं हुआ। पेज रीलोड करें।")); }
  fillFonts(); refreshProfs(); sync(); profInit();
  return { key: key, removeIn: removeIn, draw: draw, hasBl: hasBl, hasOv: hasOv, guide: guide, sync: sync, reset: reset, picking: function () { return pickC || selecting; } };
}

