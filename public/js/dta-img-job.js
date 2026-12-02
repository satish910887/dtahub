/* DTAimgJob: the page's side of the DTAhub image worker. It starts the worker when a job is needed, hands over File objects (nothing is copied:
   a File is only a handle), passes progress back, and can cancel a job. If a worker cannot be started the same job runs on the page itself
   (the engine files are then loaded on the spot), so every tool keeps working, just without the background speed.
     var p = DTAimgJob.process(file, { maxSide: 2000, format: "jpeg", quality: 80 }, { onProgress: fn });  p.cancel();  var r = await p;  // r.blob, r.w, r.h
     var img = await DTAimgJob.load(file, { maxPixels: 16e6 });  // reduced, upright copy: img.rgba (ArrayBuffer), img.w, img.h, img.ow, img.oh
   Pictures the engine's own codecs cannot read (SVG, ...) go through the browser's <img> and a canvas instead, within the canvas limits of the device.
   Original code, no third-party dependency. */
(function (root) {
  "use strict";
  var WORKER_URL = "/js/dta-img-worker.js", IDLE_MS = 20000, nextId = 1, broken = typeof root.Worker !== "function", lane = null, enginePromise = null, cached = null;
  var ENGINE = ["/js/dta-img.js", "/js/dta-img-jpeg.js", "/js/dta-img-jpegenc.js", "/js/dta-img-png.js", "/js/dta-img-ops.js"];
  var T = function (en, hi) { return typeof root.L === "function" ? root.L(en, hi) : en; };

  /* what this device can hold, from its memory (the same guess the worker makes): pixels that may be held as a raster for a result (hold), the
     biggest picture opened by the browser (bitmapMax), the biggest file read into memory (fileBytes), the working copy of an editor (edit) */
  function limits() {
    if (!cached) {
      var nav = root.navigator || {}, ua = String(nav.userAgent || ""), L;
      var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1), mobile = ios || /Android|Mobile/i.test(ua), gb = nav.deviceMemory || (mobile ? 3 : 8);
      if (gb >= 8) L = { hold: 40e6, decodeBytes: 900e6, bitmapMax: 120e6, fileBytes: 400e6, edit: 36e6 };
      else if (gb >= 4) L = { hold: 24e6, decodeBytes: 450e6, bitmapMax: 60e6, fileBytes: 220e6, edit: 20e6 };
      else if (gb >= 2) L = { hold: 13e6, decodeBytes: 220e6, bitmapMax: 30e6, fileBytes: 110e6, edit: 12.5e6 };
      else L = { hold: 6e6, decodeBytes: 110e6, bitmapMax: 16e6, fileBytes: 60e6, edit: 5e6 };
      if (ios) { L.hold = Math.min(L.hold, 16e6); L.edit = Math.min(L.edit, 16e6); L.bitmapMax = Math.min(L.bitmapMax, 30e6); }
      L.gb = gb; L.ios = ios; L.mobile = mobile; cached = L;
    }
    var o = {}; for (var k in cached) o[k] = cached[k]; return o;
  }

  function mkErr(e) {
    var x = new Error(e && e.message ? e.message : "error"); x.name = (e && e.name) || "Error"; if (e && e.code) x.code = e.code;
    ["w", "h", "reason", "limit", "bytes"].forEach(function (k) { if (e && e[k] !== undefined) x[k] = e[k]; });
    if (x.code === "cancelled") x.name = "Cancelled";
    return x;
  }
  function cancelErr() { var x = new Error("cancelled"); x.name = "Cancelled"; x.code = "cancelled"; return x; }
  function codeErr(code, msg) { var x = new Error(msg); x.name = "ImageError"; x.code = code; return x; }

  /* ---------- the worker ---------- */
  function Lane() { this.w = null; this.pending = new Map(); this.ready = null; this.caps = null; this.timer = 0; }
  Lane.prototype.start = function () {
    var self = this, w, isReady = false;
    this.pending = new Map(); this.caps = null;
    try { w = new root.Worker(WORKER_URL); } catch (e) { broken = true; this.w = null; this.ready = Promise.reject(e); this.ready.catch(function () { /* handled by the caller */ }); return; }
    this.w = w; var rs, rj; this.ready = new Promise(function (a, b) { rs = a; rj = b; }); this.ready.catch(function () { /* handled by the caller */ });
    w.onmessage = function (ev) {
      var m = ev.data; if (!m) return;
      if (m.t === "ready") { isReady = true; self.caps = m.caps; rs(m.caps); return; }
      var j = self.pending.get(m.id); if (!j) return;
      if (m.t === "p") { if (j.onProgress) { try { j.onProgress(m.f, m.l); } catch (e) { /* ignore */ } } return; }
      self.pending.delete(m.id); self.idleSoon();
      if (m.t === "r") j.resolve(m.v); else j.reject(mkErr(m.e));
    };
    w.onerror = function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (!isReady) { broken = true; self.drop(); rj(new Error((ev && ev.message) || "worker could not start")); return; }
      var err = new Error("The background worker stopped, most likely because the device ran out of memory."); err.name = "WorkerCrashed"; self.kill(err);
    };
  };
  Lane.prototype.drop = function () { clearTimeout(this.timer); if (this.w) { try { this.w.terminate(); } catch (e) { /* ignore */ } } this.w = null; this.ready = null; };
  Lane.prototype.kill = function (err) { var p = this.pending; this.pending = new Map(); this.drop(); p.forEach(function (j) { j.reject(err); }); };
  Lane.prototype.idleSoon = function () { var self = this; clearTimeout(this.timer); if (this.pending.size) return; this.timer = setTimeout(function () { if (!self.pending.size) self.drop(); }, IDLE_MS); };
  function getLane() { if (!lane) lane = new Lane(); clearTimeout(lane.timer); if (!lane.w) lane.start(); return lane; }

  /* ---------- the same jobs on the page (no worker): the engine files are loaded when first needed ---------- */
  function loadScript(u) { return new Promise(function (ok, no) { var s = root.document.createElement("script"); s.src = u; s.onload = function () { ok(); }; s.onerror = function () { no(new Error("could not load " + u)); }; root.document.head.appendChild(s); }); }
  function ensureEngine() {
    if (root.DTAimgOps) return Promise.resolve();
    if (!enginePromise) enginePromise = ENGINE.reduce(function (p, u) { return p.then(function () { return loadScript(u); }); }, Promise.resolve());
    return enginePromise;
  }
  async function runHere(op, args, opt, st) {
    await ensureEngine(); if (st.cancelled) throw cancelErr();
    var ctx = { progress: function (f, l) { if (opt.onProgress) opt.onProgress(f, l); }, isCancelled: function () { return st.cancelled; }, onCancel: function (f) { st.hook = f; } };
    try { return await root.DTAimgOps.run(op, args, ctx); } catch (e) { if (st.cancelled) throw cancelErr(); throw mkErr(e); }
  }
  var NEEDS_CANVAS = { process: 1, load: 1 };

  /* run(op, args, {onProgress, transfer}) -> Promise (with .cancel()). A cancelled job rejects with an error named "Cancelled". */
  function run(op, args, opt) {
    opt = opt || {};
    var st = { cancelled: false, lane: null, id: 0, hook: null }, a = {}, k;
    for (k in (args || {})) a[k] = args[k];
    if (!a.limits) a.limits = limits();
    var p = (async function () {
      var l = null;
      for (var tries = 0; tries < 3 && !broken; tries++) { /* a worker stopped by a cancel while we waited is simply started again */
        l = getLane();
        try { await l.ready; } catch (e) { l = null; break; }
        if (l.w) break; l = null;
      }
      if (st.cancelled) throw cancelErr();
      if (!l || !l.w) return runHere(op, a, opt, st);
      if (op === "encode" && /webp|avif/.test(String(a.format || "")) && l.caps && !l.caps.offscreen) return runHere(op, a, opt, st); /* writing WebP needs a canvas */
      try {
        return await new Promise(function (resolve, reject) {
          st.lane = l; st.id = nextId++;
          l.pending.set(st.id, { resolve: resolve, reject: reject, onProgress: opt.onProgress });
          l.w.postMessage({ t: "run", id: st.id, op: op, args: a }, opt.transfer || []);
        });
      } catch (e) { if (e && e.code === "needpage" && NEEDS_CANVAS[op] && !st.cancelled) return runHere(op, a, opt, st); throw e; }
    })();
    p.cancel = function () {
      st.cancelled = true; if (st.hook) { try { st.hook(); } catch (e) { /* ignore */ } }
      var l = st.lane; if (l && l.w && l.pending.has(st.id)) l.kill(cancelErr()); /* a long decode cannot be interrupted any other way */
    };
    return p;
  }

  /* ---------- pictures the engine's codecs and the browser's bitmap reader cannot open (SVG, ...): <img> and a canvas, on the page ---------- */
  function legacyImage(file) {
    return new Promise(function (ok, no) {
      var u = root.URL.createObjectURL(file), im = new root.Image();
      im.onload = function () { root.URL.revokeObjectURL(u); ok(im); };
      im.onerror = function () { root.URL.revokeObjectURL(u); no(codeErr("unreadable", "this file could not be opened as a picture")); };
      im.src = u;
    });
  }
  function dimsOf(im) { return [im.naturalWidth || 1000, im.naturalHeight || 1000]; }
  function pageCanvas(w, h) { var c = root.document.createElement("canvas"); c.width = w; c.height = h; return c; }
  async function legacyLoad(file, a) {
    var lim = limits(), im = await legacyImage(file), d = dimsOf(im), cap = Math.min((a && a.maxPixels) || lim.edit, lim.edit), k = 1, ms = a && a.maxSide;
    if (ms > 0) k = Math.min(k, ms / Math.max(d[0], d[1])); if (d[0] * d[1] * k * k > cap) k = Math.sqrt(cap / (d[0] * d[1]));
    var w = Math.max(1, Math.floor(d[0] * Math.min(1, k))), h = Math.max(1, Math.floor(d[1] * Math.min(1, k))), c = pageCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high"; x.drawImage(im, 0, 0, w, h);
    var id = x.getImageData(0, 0, w, h);
    return { w: w, h: h, ow: d[0], oh: d[1], scale: d[0] / w, rgba: id.data.buffer, alpha: true, type: "other", bytes: file.size, icc: false, orient: 1 };
  }
  async function legacyProcess(file, a, opt) {
    await ensureEngine();
    var lim = limits(), im = await legacyImage(file), d = dimsOf(im), pl = root.DTAimgOps.planOf(d[0], d[1], a);
    if (Math.max(pl.rw * pl.rh, pl.tw * pl.th) > lim.hold) throw codeErr("toolarge", "this picture is too large for this device at that size");
    var fmt = String(a.format || "jpeg").replace("image/", "").replace("jpg", "jpeg"), c = pageCanvas(pl.tw, pl.th), x = c.getContext("2d", { willReadFrequently: true });
    if (fmt !== "png" || pl.fit === "contain") { x.fillStyle = a.bg || "#ffffff"; x.fillRect(0, 0, pl.tw, pl.th); }
    x.imageSmoothingQuality = "high";
    if (pl.fit === "cover") x.drawImage(im, -pl.ox, -pl.oy, pl.rw, pl.rh); else if (pl.fit === "contain") x.drawImage(im, pl.ox, pl.oy, pl.rw, pl.rh); else x.drawImage(im, 0, 0, pl.tw, pl.th);
    if (a.overlay && a.overlay.rgba) { var oc = pageCanvas(a.overlay.w, a.overlay.h); oc.getContext("2d").putImageData(new root.ImageData(new Uint8ClampedArray(a.overlay.rgba), a.overlay.w, a.overlay.h), 0, 0); x.drawImage(oc, 0, 0); }
    var id = x.getImageData(0, 0, pl.tw, pl.th), ea = {}, k;
    if (a.raw) return { rgba: id.data.buffer, w: pl.tw, h: pl.th, inW: d[0], inH: d[1], inBytes: file.size, inType: "other", scale: 1, alpha: false };
    for (k in a) if (k !== "file" && k !== "overlay") ea[k] = a[k];
    ea.rgba = id.data.buffer; ea.w = pl.tw; ea.h = pl.th; ea.format = fmt;
    var r = await run("encode", ea, { onProgress: opt && opt.onProgress, transfer: [ea.rgba] });
    r.inW = d[0]; r.inH = d[1]; r.inBytes = file.size; r.inType = "other"; return r;
  }
  function withFallback(job, legacy) { /* job() -> promise with cancel; legacy() runs when the picture type is not one the engine can open */
    var cur = null, cancelled = false;
    var p = (async function () {
      cur = job();
      try { return await cur; } catch (e) { if (cancelled || !(e && e.code === "unreadable")) throw e; }
      cur = null; return legacy();
    })();
    p.cancel = function () { cancelled = true; if (cur && cur.cancel) cur.cancel(); };
    return p;
  }

  /* process(file, args, {onProgress}): read -> resize -> write. args: w, h, maxSide, fit ("stretch"|"cover"|"contain"), bg, format ("jpeg"|"png"|"webp"),
     quality (1..100), maxBytes (the largest result wanted), minQuality, sub, filter, keepIcc, overlay ({ rgba, w, h } the size of the result) */
  function process(file, args, opt) {
    var a = {}, k; for (k in (args || {})) a[k] = args[k]; a.file = file;
    return withFallback(function () { return run("process", a, opt); }, function () { return legacyProcess(file, args || {}, opt); });
  }
  function load(file, args, opt) {
    var a = {}, k; for (k in (args || {})) a[k] = args[k]; a.file = file;
    return withFallback(function () { return run("load", a, opt); }, function () { return legacyLoad(file, args || {}); });
  }
  function probe(file) { return run("probe", { file: file }, {}); }
  /* a loaded picture as a canvas (the pixels of the result are given up) */
  function toCanvas(r) { var c = pageCanvas(r.w, r.h); c.getContext("2d").putImageData(new root.ImageData(new Uint8ClampedArray(r.rgba), r.w, r.h), 0, 0); r.rgba = null; return c; }
  /* the pixels of a canvas as an RGBA buffer for fx / encode (give it to the worker with transfer) */
  function pixelsOf(c) { return c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data.buffer; }

  /* A progress line with a Cancel button, shown in front of `anchor` (a tool's message box) while a long job runs.
     var ui = DTAimgJob.progress(anchor, onCancel);  ui.update(fraction);  ui.end();  Text follows the page language. */
  function progress(anchor, onCancel, delay) {
    var d = root.document;
    if (!d || !anchor || !anchor.parentNode) return { update: function () {}, end: function () {} };
    var box = null, bar, txt, btn, shown = -1, last = 0, lastLabel = "", timer = 0;
    function apply(f, label) { var pc = Math.max(0, Math.min(100, Math.round((f || 0) * 100))); bar.value = pc; if (pc === 100 || pc - shown >= 10 || shown < 0) { shown = pc; if (!btn.disabled) txt.textContent = (label ? label + " " : T("Working… ", "काम हो रहा है… ")) + pc + "%"; } }
    function build() {
      if (box || !anchor.parentNode) return;
      box = d.createElement("div"); bar = d.createElement("progress"); txt = d.createElement("span"); btn = d.createElement("button");
      box.className = "jobbar"; bar.max = 100; bar.value = 0; bar.setAttribute("aria-label", T("Progress", "प्रगति"));
      txt.setAttribute("role", "status"); txt.setAttribute("aria-live", "polite"); txt.textContent = T("Working…", "काम हो रहा है…");
      btn.type = "button"; btn.className = "btn"; btn.textContent = T("Cancel", "रद्द करें");
      btn.onclick = function () { btn.disabled = true; txt.textContent = T("Cancelling…", "रद्द हो रहा है…"); if (onCancel) onCancel(); };
      box.appendChild(bar); box.appendChild(txt); box.appendChild(btn); anchor.parentNode.insertBefore(box, anchor); apply(last, lastLabel);
    }
    if (delay > 0) timer = setTimeout(build, delay); else build(); /* quick jobs never flash a bar */
    return {
      update: function (f, label) { last = f; lastLabel = label; if (box) apply(f, label); },
      end: function () { clearTimeout(timer); if (box && box.parentNode) box.parentNode.removeChild(box); box = null; }
    };
  }
  /* a job error -> a short sentence for the person; unknown errors -> the fallback text */
  function explain(e, fallbackEn, fallbackHi) {
    if (e && e.name === "Cancelled") return T("Cancelled.", "रद्द किया गया।");
    var m = e && e.message || "";
    if (e && e.code === "toolarge") {
      if (e.reason === "webp") return T("This picture is too large for WebP or AVIF on this device. Choose JPEG or PNG.", "इस डिवाइस पर इतनी बड़ी तस्वीर WebP या AVIF में नहीं बन सकती। JPEG या PNG चुनें।");
      if (e.reason === "orient") return T("This rotated photo is too large to be turned upright at this size. Choose a smaller size.", "यह घुमी हुई फोटो इस साइज़ पर सीधी करने के लिए बहुत बड़ी है। छोटा साइज़ चुनें।");
      if (e.reason === "overlay") return T("This picture is too large to put text on at this size. Choose a smaller size.", "इस साइज़ पर इस तस्वीर पर टेक्स्ट लगाना संभव नहीं। छोटा साइज़ चुनें।");
      return T("This picture is too big for this device at that size. Choose a smaller size, or use a computer.", "यह तस्वीर इस डिवाइस के लिए इस साइज़ पर बहुत बड़ी है। छोटा साइज़ चुनें, या कंप्यूटर इस्तेमाल करें।");
    }
    if (e && (e.name === "WorkerCrashed" || e.name === "RangeError" || /memory|allocation/i.test(m))) return T("This device ran out of memory for such a big picture. Try a smaller size, or close other tabs and apps.", "इतनी बड़ी तस्वीर के लिए डिवाइस की मेमोरी कम पड़ गई। छोटा साइज़ आज़माएं, या दूसरे टैब/ऐप बंद करें।");
    if (e && (e.code === "unreadable" || e.code === "jpeg" || e.code === "png" || e.code === "damaged")) return T("This file could not be read as a picture. It may be damaged or not a picture.", "यह फाइल तस्वीर की तरह नहीं खुली। वह खराब हो सकती है या तस्वीर नहीं है।");
    if (e && e.code === "unsupported") return T("This browser cannot do that with this picture. Try JPEG or PNG output.", "यह ब्राउज़र इस तस्वीर के साथ यह नहीं कर सकता। JPEG या PNG आउटपुट आज़माएं।");
    return T(fallbackEn, fallbackHi);
  }

  root.DTAimgJob = { run: run, process: process, load: load, probe: probe, toCanvas: toCanvas, pixelsOf: pixelsOf, limits: limits, progress: progress, explain: explain, supported: function () { return !broken; } };
})(typeof window !== "undefined" ? window : self);
