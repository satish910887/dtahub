/* DTAhub PDF worker: runs the heavy PDF and photo jobs of dta-pdf-ops.js away from the page, so the page stays smooth while a
   big file is read, merged, split, rendered or turned into a PDF. Started by dta-pdf-job.js. Same-origin scripts only. */
"use strict";
importScripts("/js/dta-pdf.js", "/js/zip.js", "/js/dta-pdf-ops.js");
/* the page renderer (fonts, content streams) is only needed for render jobs, so it is loaded the first time one arrives */
self.DTA_loadViewer = function () { if (!self.DTApdfView) importScripts("/js/dta-pdf-data.js", "/js/dta-pdf-font.js", "/js/dta-pdfview.js"); };
var jobs = new Map();
self.onmessage = function (ev) {
  var m = ev.data; if (!m) return;
  if (m.t === "x") { var j0 = jobs.get(m.id); if (j0) { j0.cancelled = true; j0.hooks.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); } return; }
  if (m.t !== "run") return;
  var job = { cancelled: false, hooks: [], last: 0 }; jobs.set(m.id, job);
  var ctx = {
    progress: function (f, l) { var now = Date.now(); if (f < 1 && now - job.last < 80) return; job.last = now; self.postMessage({ t: "p", id: m.id, f: f, l: l }); },
    isCancelled: function () { return job.cancelled; },
    onCancel: function (fn) { job.hooks.push(fn); }
  };
  self.DTApdfOps.run(m.op, m.args, ctx).then(function (v) {
    var tr = []; if (v && typeof ImageBitmap === "function") for (var k in v) if (v[k] instanceof ImageBitmap) tr.push(v[k]);
    self.postMessage({ t: "r", id: m.id, v: v }, tr);
  }, function (e) {
    self.postMessage({ t: "e", id: m.id, e: { name: e && e.name, message: e && e.message ? String(e.message) : "error", code: e && e.code } });
  }).then(function () { jobs.delete(m.id); });
};
var offscreen = false; try { offscreen = typeof OffscreenCanvas === "function" && !!new OffscreenCanvas(1, 1).getContext("2d"); } catch (e) { offscreen = false; }
self.postMessage({ t: "ready", caps: { sync: typeof FileReaderSync === "function", offscreen: offscreen, bitmap: typeof createImageBitmap === "function", decompress: typeof DecompressionStream === "function" } });
