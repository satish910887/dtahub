/* DTAhub image worker: runs the heavy photo jobs of dta-img-ops.js (read, shrink, filter and write big pictures) away from the page, so the page
   stays smooth and a photo of any size cannot freeze it. Started by dta-img-job.js. Same-origin scripts only. */
"use strict";
importScripts("/js/dta-img.js", "/js/dta-img-jpeg.js", "/js/dta-img-jpegenc.js", "/js/dta-img-png.js", "/js/dta-img-ops.js");
/* the editor's pixel effects are only needed for fx jobs, so they are loaded the first time one arrives */
self.DTA_loadFx = function () { if (!self.DTAfx) importScripts("/js/imgfx.js"); };
/* the text remover (the editor's Text tools) is loaded the first time a job asks for text to be taken away */
self.DTA_loadInk = function () { if (!self.DTAink) importScripts("/js/dta-ink.js"); };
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
  self.DTAimgOps.run(m.op, m.args, ctx).then(function (v) {
    var tr = []; if (v && typeof v === "object") for (var k in v) if (v[k] instanceof ArrayBuffer) tr.push(v[k]);
    self.postMessage({ t: "r", id: m.id, v: v }, tr);
  }, function (e) {
    var x = { name: e && e.name, message: e && e.message ? String(e.message) : "error", code: e && e.code };
    if (e) { if (e.w) x.w = e.w; if (e.h) x.h = e.h; if (e.reason) x.reason = e.reason; if (e.limit) x.limit = e.limit; if (e.bytes) x.bytes = e.bytes; }
    self.postMessage({ t: "e", id: m.id, e: x });
  }).then(function () { jobs.delete(m.id); });
};
var offscreen = false; try { offscreen = typeof OffscreenCanvas === "function" && !!new OffscreenCanvas(1, 1).getContext("2d"); } catch (e) { offscreen = false; }
self.postMessage({ t: "ready", caps: { offscreen: offscreen, bitmap: typeof createImageBitmap === "function", decompress: typeof DecompressionStream === "function", compress: typeof CompressionStream === "function", memory: self.navigator && self.navigator.deviceMemory || 0 } });
