/* DTApdfJob: the page's side of the DTAhub PDF worker. It starts the worker when a job is needed, hands over File objects
   (nothing is copied: a File is only a handle), passes progress back, and can cancel a job. If a worker cannot be started the same job
   runs on the page itself (dta-pdf-ops.js), so every tool keeps working, just without the background speed.
     var p = DTApdfJob.run("merge", { inputs: [...] }, { onProgress: function (fraction) {} });  p.cancel();  var r = await p;
     var doc = await DTApdfJob.view(file);   // like DTApdfView.getDocument(...).promise, but pages are painted in the worker
   Original code, no third-party dependency. */
(function (root) {
  "use strict";
  var WORKER_URL = "/js/dta-pdf-worker.js", IDLE_MS = 30000, lanes = {}, nextId = 1, nextFid = 1, fids = new WeakMap(), broken = typeof root.Worker !== "function";
  var VIEW_OPS = { render: 1, renderBlob: 1, pageInfo: 1, annotations: 1, thumb: 1 };
  /* a number that stands for one File for as long as the page lives, so the worker can recognise a file it already has open */
  function fidOf(f) { if (!f || typeof f !== "object") return null; var v = fids.get(f); if (!v) { v = "f" + nextFid++; fids.set(f, v); } return v; }
  function mkErr(e) {
    var x = new Error(e && e.message ? e.message : "error"); x.name = (e && e.name) || "Error"; if (e && e.code) x.code = e.code;
    if (x.code === "cancelled" || x.name === "RenderingCancelled") x.name = "Cancelled";
    return x;
  }
  function cancelErr() { var x = new Error("cancelled"); x.name = "Cancelled"; x.code = "cancelled"; return x; }

  function Lane(name) { this.name = name; this.w = null; this.pending = new Map(); this.ready = null; this.caps = null; this.timer = 0; }
  Lane.prototype.start = function () {
    var self = this, w, isReady = false;
    this.pending = new Map(); this.caps = null;
    try { w = new root.Worker(WORKER_URL); } catch (e) { broken = true; this.w = null; this.ready = Promise.reject(e); this.ready.catch(function () { /* handled by the caller */ }); return; }
    this.w = w; var rs, rj; this.ready = new Promise(function (a, b) { rs = a; rj = b; }); this.ready.catch(function () { /* handled by the caller */ });
    w.onmessage = function (ev) {
      var m = ev.data; if (!m) return;
      if (m.t === "ready") { isReady = true; self.caps = m.caps; rs(m.caps); return; }
      var j = self.pending.get(m.id);
      if (!j) { if (m.v && m.v.bitmap && m.v.bitmap.close) { try { m.v.bitmap.close(); } catch (e) { /* ignore */ } } return; }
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
  /* stops the worker at once (this is how a running job is cancelled) and fails every job it still had */
  Lane.prototype.kill = function (err) { var p = this.pending; this.pending = new Map(); this.drop(); p.forEach(function (j) { j.reject(err); }); };
  /* a worker that has been idle for a while is closed so its memory goes back to the device; the next job starts a fresh one */
  Lane.prototype.idleSoon = function () { var self = this; clearTimeout(this.timer); if (this.pending.size) return; this.timer = setTimeout(function () { if (!self.pending.size) self.drop(); }, IDLE_MS); };
  function laneOf(name) { var l = lanes[name] || (lanes[name] = new Lane(name)); clearTimeout(l.timer); if (!l.w) l.start(); return l; }

  /* same job, on the page (used when there is no worker) */
  async function runHere(op, args, opt, st) {
    if (!root.DTApdfOps) throw new Error("The PDF engine is not loaded on this page.");
    await new Promise(function (r) { setTimeout(r, 0); });
    if (st.cancelled) throw cancelErr();
    var ctx = { progress: function (f, l) { if (opt.onProgress) opt.onProgress(f, l); }, isCancelled: function () { return st.cancelled; }, onCancel: function (f) { st.hook = f; } };
    try { return await root.DTApdfOps.run(op, args, ctx); } catch (e) { if (st.cancelled) throw cancelErr(); throw mkErr(e); }
  }
  /* run(op, args, {onProgress, lane}) -> Promise (with .cancel()). A cancelled job rejects with an error named "Cancelled". */
  function run(op, args, opt) {
    opt = opt || {};
    var st = { cancelled: false, lane: null, id: 0, hook: null };
    var p = (async function () {
      var lane = null;
      for (var tries = 0; tries < 3 && !broken; tries++) { /* a worker stopped by a cancel while we waited is simply started again */
        lane = laneOf(opt.lane || (VIEW_OPS[op] ? "view" : "job"));
        try { await lane.ready; } catch (e) { lane = null; break; }
        if (lane.w) break; lane = null;
      }
      if (st.cancelled) throw cancelErr();
      if (!lane || !lane.w) return runHere(op, args, opt, st);
      return new Promise(function (resolve, reject) {
        st.lane = lane; st.id = nextId++;
        lane.pending.set(st.id, { resolve: resolve, reject: reject, onProgress: opt.onProgress });
        lane.w.postMessage({ t: "run", id: st.id, op: op, args: args });
      });
    })();
    p.cancel = function () {
      st.cancelled = true; if (st.hook) { try { st.hook(); } catch (e) { /* ignore */ } }
      var lane = st.lane; if (!lane || !lane.w || !lane.pending.has(st.id)) return;
      if (lane.name === "job") lane.kill(cancelErr()); /* hard stop: a long copy or save loop cannot be interrupted any other way */
      else { var j = lane.pending.get(st.id); lane.pending.delete(st.id); j.reject(cancelErr()); lane.w.postMessage({ t: "x", id: st.id }); lane.idleSoon(); }
    };
    return p;
  }

  /* ---------- page viewer that paints in the worker: the same small API as DTApdfView ---------- */
  function viewErr(e) {
    if (e && e.code === "encrypted") { var pe = new Error(e.message); pe.name = "PasswordException"; pe.code = 1; return pe; }
    if (e && e.code === "not-pdf") { var ie = new Error(e.message); ie.name = "InvalidPDFException"; return ie; }
    return e;
  }
  function ViewDoc(file, fid, n) { this.file = file; this.fid = fid; this.numPages = n; this.info = new Map(); }
  ViewDoc.prototype.getPage = async function (n) {
    if (!(n >= 1 && n <= this.numPages)) { var e = new Error("page " + n + " does not exist"); e.name = "InvalidPageRequest"; throw e; }
    var inf = this.info.get(n);
    if (!inf) { /* sizes are fetched in groups of 64, so a long document does not cost one round trip per page */
      var r = await run("pageInfo", { file: this.file, fid: this.fid, from: n, count: Math.min(64, this.numPages - n + 1) }, { lane: "view" });
      for (var i = 0; i < r.pages.length; i++) this.info.set(n + i, r.pages[i]);
      inf = this.info.get(n);
    }
    return new ViewPage(this, n, inf);
  };
  ViewDoc.prototype.destroy = function () { this.info.clear(); return run("close", { fid: this.fid }, { lane: "view" }).then(function () { /* closed */ }, function () { /* worker already gone */ }); };
  function ViewPage(doc, n, inf) { this._d = doc; this.pageNumber = n; this.view = inf.v; this.rotate = inf.r; }
  ViewPage.prototype.cleanup = function () { return true; };
  ViewPage.prototype.getViewport = function (o) { o = o || {}; var rot = o.rotation === undefined ? this.rotate : o.rotation; return new root.DTApdfView.Viewport(this.view, rot, o.scale || 1, o.offsetX, o.offsetY); };
  ViewPage.prototype.render = function (o) {
    var c = o.canvasContext, vp = o.viewport, cv = c.canvas;
    var job = run("render", { file: this._d.file, fid: this._d.fid, page: this.pageNumber, transform: vp.transform, w: cv.width, h: cv.height, background: o.background, annotationMode: o.annotationMode }, { lane: "view" });
    var promise = job.then(function (r) {
      try { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(r.bitmap, 0, 0); c.restore(); } finally { if (r.bitmap && r.bitmap.close) r.bitmap.close(); }
    }, function (e) { if (e && e.name === "Cancelled") { var x = new Error("cancelled"); x.name = "RenderingCancelled"; throw x; } throw e; });
    return { promise: promise, cancel: function () { job.cancel(); } };
  };
  ViewPage.prototype.getAnnotations = function () { return run("annotations", { file: this._d.file, fid: this._d.fid, page: this.pageNumber }, { lane: "view" }).then(function (r) { return r.list; }); };

  /* view(file) -> Promise<doc> with numPages, getPage(n), destroy(). Uses the worker when it can paint (OffscreenCanvas), else DTApdfView on the page. */
  async function view(file) {
    var ok = false;
    if (!broken && typeof root.OffscreenCanvas === "function" && root.DTApdfView) { try { var caps = await laneOf("view").ready; ok = !!(caps && caps.offscreen && caps.sync && caps.bitmap); } catch (e) { ok = false; } }
    if (!ok) { var V = root.DTApdfView; if (!V) throw new Error("The page renderer is not loaded on this page."); return V.open(new Uint8Array(await file.arrayBuffer())); }
    var fid = fidOf(file), r;
    try { r = await run("open", { file: file, fid: fid }, { lane: "view" }); } catch (e) { throw viewErr(e); }
    if (!r.pages) { var np = new Error("This PDF has no pages."); np.name = "InvalidPDFException"; throw np; }
    return new ViewDoc(file, fid, r.pages);
  }

  /* A progress line with a Cancel button, shown in front of `anchor` (a tool's message box) while a long job runs.
     var ui = DTApdfJob.progress(anchor, onCancel);  ui.update(fraction);  ui.end();  Text follows the page language. */
  function progress(anchor, onCancel) {
    var d = root.document, T = function (en, hi) { return typeof root.L === "function" ? root.L(en, hi) : en; };
    if (!d || !anchor || !anchor.parentNode) return { update: function () {}, end: function () {} };
    var box = d.createElement("div"), bar = d.createElement("progress"), txt = d.createElement("span"), btn = d.createElement("button"), shown = -1;
    box.className = "jobbar"; bar.max = 100; bar.value = 0; bar.setAttribute("aria-label", T("Progress", "प्रगति"));
    txt.setAttribute("role", "status"); txt.setAttribute("aria-live", "polite"); txt.textContent = T("Working…", "काम हो रहा है…");
    btn.type = "button"; btn.className = "btn"; btn.textContent = T("Cancel", "रद्द करें");
    btn.onclick = function () { btn.disabled = true; txt.textContent = T("Cancelling…", "रद्द हो रहा है…"); if (onCancel) onCancel(); };
    box.appendChild(bar); box.appendChild(txt); box.appendChild(btn); anchor.parentNode.insertBefore(box, anchor);
    return {
      update: function (f) { var pc = Math.max(0, Math.min(100, Math.round((f || 0) * 100))); bar.value = pc; if (pc === 100 || pc - shown >= 10 || shown < 0) { shown = pc; if (!btn.disabled) txt.textContent = T("Working… ", "काम हो रहा है… ") + pc + "%"; } },
      end: function () { if (box.parentNode) box.parentNode.removeChild(box); }
    };
  }
  /* turns a job error into a short sentence for the person; unknown -> the fallback text */
  function explain(e, fallbackEn, fallbackHi) {
    var T = function (en, hi) { return typeof root.L === "function" ? root.L(en, hi) : en; };
    if (e && e.name === "Cancelled") return T("Cancelled.", "रद्द किया गया।");
    if (e && (e.name === "WorkerCrashed" || e.name === "RangeError" || /memory|allocation|too large/i.test(e.message || ""))) return T("This device ran out of memory for such a big file. Try fewer or smaller files, or close other tabs and apps.", "इतनी बड़ी फाइल के लिए डिवाइस की मेमोरी कम पड़ गई। कम या छोटी फाइलें आज़माएं, या दूसरे टैब/ऐप बंद करें।");
    if (e && e.code === "encrypted") return T("This PDF is password protected.", "यह PDF पासवर्ड से सुरक्षित है।");
    return T(fallbackEn, fallbackHi);
  }

  root.DTApdfJob = { run: run, view: view, fidOf: fidOf, progress: progress, explain: explain, supported: function () { return !broken; } };
})(typeof window !== "undefined" ? window : self);
