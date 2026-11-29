/* DTApdfOps: the heavy PDF and photo jobs of the DTAhub tools (merge, split, organize, render, images to PDF, zip), written once.
   They run inside a Web Worker (see dta-pdf-worker.js and dta-pdf-job.js), so the page never freezes, big files are read lazily from
   disk instead of being loaded into memory, progress is reported and a job can be cancelled. When workers are not available the very same
   code runs on the page itself.
     DTApdfOps.run(op, args, ctx) -> Promise      ctx = { progress(fraction, label), isCancelled(), onCancel(fn) }
   Files arrive as File/Blob objects. Results may contain Blobs and ImageBitmaps. Original code, no third-party dependency. */
(function (root) {
  "use strict";
  var P = root.DTApdf;
  var isWorker = typeof root.FileReaderSync === "function";
  function viewer() { if (!root.DTApdfView && root.DTA_loadViewer) root.DTA_loadViewer(); if (!root.DTApdfView) throw fail("env", "page renderer is not loaded"); return root.DTApdfView; }
  function fail(code, msg) { var e = new Error(msg); e.name = "OpError"; e.code = code; return e; }
  function chk(ctx) { if (ctx && ctx.isCancelled && ctx.isCancelled()) throw fail("cancelled", "cancelled"); }
  function prog(ctx, f, label) { if (ctx && ctx.progress) ctx.progress(Math.max(0, Math.min(1, f)), label); }
  /* on the page (no worker) give the browser a moment to paint and handle taps between pieces of work */
  function breathe(ctx) { return isWorker ? null : new Promise(function (r) { setTimeout(r, 0); }); }

  /* ---------- open documents are kept for a while, so thumbnails, export and so on do not re-read the file ---------- */
  var cache = new Map(), MAXDOCS = isWorker ? 3 : 1;
  function dropDoc(fid) { var e = cache.get(fid); if (!e) return; cache.delete(fid); try { if (e.view) e.view.destroy(); } catch (x) { /* already gone */ } }
  async function openDoc(a, opt) {
    var fid = a.fid, e = fid != null ? cache.get(fid) : null;
    if (e && e.size === a.file.size) { cache.delete(fid); cache.set(fid, e); return e; }
    if (e) dropDoc(fid);
    var doc = await P.Doc.loadAsync(a.file, opt);
    e = { doc: doc, size: a.file.size, view: null };
    if (fid != null) { cache.set(fid, e); while (cache.size > MAXDOCS) dropDoc(cache.keys().next().value); }
    return e;
  }
  async function viewOf(e) { if (!e.view) e.view = await viewer().open(e.doc); return e.view; }

  /* ---------- canvases that work in a worker (OffscreenCanvas) and on the page ---------- */
  function mkCanvas(w, h) {
    if (typeof OffscreenCanvas === "function") {
      var o = new OffscreenCanvas(w, h), c = o.getContext("2d");
      if (!c) throw fail("canvas", "canvas too large for this device");
      return { cv: o, c: c, blob: function (t, q) { return o.convertToBlob({ type: t, quality: q }); }, bitmap: function () { return o.transferToImageBitmap(); } };
    }
    var d = root.document.createElement("canvas"); d.width = w; d.height = h; var c2 = d.getContext("2d");
    if (!c2) throw fail("canvas", "canvas too large for this device");
    return { cv: d, c: c2, blob: function (t, q) { return new Promise(function (r) { d.toBlob(r, t, q); }); }, bitmap: function () { return createImageBitmap(d); } };
  }

  var OPS = {};
  OPS.ping = async function () { return { worker: isWorker, offscreen: typeof OffscreenCanvas === "function" }; };
  OPS.close = async function (a) { if (a.fid != null) dropDoc(a.fid); return {}; };

  /* ---------- open: page count and metadata ---------- */
  OPS.open = async function (a) {
    var e = await openDoc(a), d = e.doc;
    return { pages: d.getPageCount(), title: d.getTitle() || "", author: d.getAuthor() || "", repaired: !!d._rebuilt };
  };

  /* ---------- merge: inputs [{file, fid, indices|null, name}] ---------- */
  OPS.merge = async function (a, ctx) {
    var out = P.Doc.create(), ins = a.inputs, total = 0, done = 0, i;
    for (i = 0; i < ins.length; i++) total += ins[i].count || (ins[i].indices ? ins[i].indices.length : 1);
    for (i = 0; i < ins.length; i++) {
      chk(ctx);
      var inp = ins[i], e = await openDoc(inp), src = e.doc, n = src.getPageCount(), idx = inp.indices || src.getPageIndices(), k;
      for (k = 0; k < idx.length; k++) if (!(idx[k] >= 0 && idx[k] < n)) throw fail("range", (inp.name || "file") + ": page " + (idx[k] + 1) + " does not exist");
      var base = done, pages = await out.copyPages(src, idx, { progress: function (c, t) { chk(ctx); prog(ctx, 0.8 * (base + c) / Math.max(1, total), "copy"); } });
      pages.forEach(function (p) { out.addPage(p); });
      done += idx.length; src.trim(); await breathe();
    }
    var blob = await out.saveBlob({ progress: function (c, t) { prog(ctx, 0.8 + 0.2 * (t ? c / t : 1), "save"); }, isCancelled: ctx && ctx.isCancelled });
    return { blob: blob, pages: out.getPageCount() };
  };

  /* ---------- extract / split: jobs [{r: [page indexes], name}], zip: true bundles the pieces ---------- */
  OPS.extract = async function (a, ctx) {
    var e = await openDoc(a), src = e.doc, jobs = a.jobs, files = [], zipShare = a.zip && jobs.length > 1 ? 0.8 : 1;
    for (var j = 0; j < jobs.length; j++) {
      chk(ctx);
      var o = P.Doc.create(), pages = await o.copyPages(src, jobs[j].r);
      pages.forEach(function (p) { o.addPage(p); });
      files.push({ name: jobs[j].name, blob: await o.saveBlob({ isCancelled: ctx && ctx.isCancelled }) });
      prog(ctx, zipShare * (j + 1) / jobs.length, "pieces"); if ((j & 7) === 7) await breathe();
    }
    if (a.zip && files.length > 1) {
      if (!root.DTAzip) throw fail("env", "zip writer is not loaded");
      var zb = await root.DTAzip.buildAsync(files, function (c, t) { chk(ctx); prog(ctx, 0.8 + 0.2 * c / t, "zip"); });
      return { zip: zb, count: files.length };
    }
    return { files: files, count: files.length };
  };

  /* ---------- organize: ents [{s: source page or -1 for a blank page, r: extra rotation}] ---------- */
  function mapper(R, w, h) { return R === 90 ? function (x, y) { return [w - y, x]; } : R === 180 ? function (x, y) { return [w - x, h - y]; } : R === 270 ? function (x, y) { return [y, h - x]; } : function (x, y) { return [x, y]; }; }
  OPS.organize = async function (a, ctx) {
    var e = await openDoc(a), src = e.doc, ents = a.ents, n = ents.length, out = P.Doc.create(), i, want = [];
    if (!n) throw fail("empty", "no pages");
    var srcN = src.getPageCount(); for (i = 0; i < n; i++) if (ents[i].s >= 0) { if (ents[i].s >= srcN) throw fail("range", "page " + (ents[i].s + 1) + " does not exist"); want.push(ents[i].s); }
    var copies = await out.copyPages(src, want, { progress: function (c, t) { chk(ctx); prog(ctx, 0.6 * c / Math.max(1, t), "copy"); } });
    /* a blank page takes the size of the nearest real page */
    var prevReal = new Int32Array(n), nextReal = new Int32Array(n), last = -1;
    for (i = 0; i < n; i++) { if (ents[i].s >= 0) last = i; prevReal[i] = last; }
    last = -1; for (i = n - 1; i >= 0; i--) { if (ents[i].s >= 0) last = i; nextReal[i] = last; }
    var first = src.getPage(0).getSize(), ci = 0;
    for (i = 0; i < n; i++) {
      var en = ents[i], pg;
      if (en.s < 0) { var rj = prevReal[i] >= 0 ? prevReal[i] : nextReal[i], sz = rj >= 0 ? src.getPage(ents[rj].s).getSize() : first; pg = out.addPage([sz.width, sz.height]); }
      else { pg = copies[ci++]; out.addPage(pg); }
      var base = en.s >= 0 ? pg.getRotation().angle : 0; pg.setRotation(((base + en.r) % 360 + 360) % 360);
    }
    var pages = out.getPages();
    if (a.pn) {
      var font = out.embedFont("Helvetica"), st = Math.floor(a.pn.start) || 1, pos = a.pn.pos, fm = a.pn.fmt;
      pages.forEach(function (pg, i2) {
        var sz = pg.getSize(), w = sz.width, h = sz.height, R = pg.getRotation().angle % 360, VW = R % 180 ? h : w, VH = R % 180 ? w : h, num = st + i2, lastN = st + n - 1;
        var t = fm === "n" ? "" + num : fm === "p" ? "Page " + num : "Page " + num + " of " + lastN, fs = Math.max(9, Math.min(VW, VH) * 0.022), tw = font.widthOfTextAtSize(t, fs), mg = Math.min(VW, VH) * 0.04;
        var vx = pos[1] === "c" ? (VW - tw) / 2 : pos[1] === "r" ? VW - mg - tw : mg, vy = pos[0] === "b" ? mg : VH - mg - fs;
        var q = mapper(R, w, h)(vx, vy); pg.drawText(t, { x: q[0], y: q[1], size: fs, font: font, color: P.rgb(0.25, 0.25, 0.25), rotate: P.degrees(R) });
      });
    }
    if (a.wm) {
      var im = a.wm, img = await out.embedPng(im.png), op = im.opacity, sc = im.scale;
      pages.forEach(function (pg) {
        var sz = pg.getSize(), w = sz.width, h = sz.height, R = pg.getRotation().angle % 360, VW = R % 180 ? h : w, VH = R % 180 ? w : h;
        var iw = Math.min(VW, VH) * 1.2 * sc * (im.w / im.h > 4 ? 0.75 : 1), ih = iw * im.h / im.w; if (iw > VW * 0.95) { var k = VW * 0.95 / iw; iw *= k; ih *= k; }
        var ang = Math.PI / 4, cx = VW / 2, cy = VH / 2, ox = cx + (-iw / 2) * Math.cos(ang) - (-ih / 2) * Math.sin(ang), oy = cy + (-iw / 2) * Math.sin(ang) + (-ih / 2) * Math.cos(ang);
        var q = mapper(R, w, h)(ox, oy); pg.drawImage(img, { x: q[0], y: q[1], width: iw, height: ih, rotate: P.degrees(R + 45), opacity: op });
      });
    }
    if (a.title) out.setTitle(a.title); if (a.author) out.setAuthor(a.author); out.setProducer("DTAhub");
    var blob = await out.saveBlob({ progress: function (c, t) { prog(ctx, 0.6 + 0.4 * (t ? c / t : 1), "save"); }, isCancelled: ctx && ctx.isCancelled });
    return { blob: blob, pages: n };
  };

  /* ---------- page information and rendering ---------- */
  OPS.pageInfo = async function (a) {
    var e = await openDoc(a), view = await viewOf(e), out = [], to = Math.min(view.numPages, a.from + a.count - 1);
    for (var n = a.from; n <= to; n++) { var pg = await view.getPage(n); out.push({ v: pg.view, r: pg.rotate }); }
    return { pages: out, numPages: view.numPages };
  };
  OPS.annotations = async function (a) {
    var e = await openDoc(a), view = await viewOf(e), pg = await view.getPage(a.page);
    return { list: await pg.getAnnotations() };
  };
  /* paints one page into an ImageBitmap the page then draws onto its own canvas */
  OPS.render = async function (a, ctx) {
    var e = await openDoc(a), view = await viewOf(e), pg = await view.getPage(a.page), k = mkCanvas(a.w, a.h);
    var task = pg.render({ canvasContext: k.c, viewport: { transform: a.transform }, background: a.background, annotationMode: a.annotationMode });
    if (ctx && ctx.onCancel) ctx.onCancel(task.cancel);
    await task.promise; chk(ctx);
    return { bitmap: await k.bitmap(), w: a.w, h: a.h };
  };
  /* paints one page and encodes it (PNG/JPEG/WebP). Too big for the device? It is made smaller instead of failing.
     a: { page, scale, rotation, mime, quality, maxpx, maxpix, annotationMode, blank } */
  OPS.renderBlob = async function (a, ctx) {
    var e = await openDoc(a), view = await viewOf(e), pg = await view.getPage(a.page || 1);
    var v0 = pg.getViewport({ scale: 1, rotation: a.rotation }), sc = a.scale, shrunk = false;
    var lim = Math.min((a.maxpx || 4200) / Math.max(v0.width, v0.height), Math.sqrt((a.maxpix || 24e6) / (v0.width * v0.height)));
    if (sc > lim) { sc = lim; shrunk = true; }
    for (var attempt = 0; ; attempt++) {
      chk(ctx);
      try {
        var vp = pg.getViewport({ scale: sc, rotation: a.rotation }), w = Math.max(1, Math.floor(vp.width)), h = Math.max(1, Math.floor(vp.height)), k = mkCanvas(w, h);
        if (a.mime !== "image/png") { k.c.fillStyle = "#fff"; k.c.fillRect(0, 0, w, h); }
        if (!a.blank) { var task = pg.render({ canvasContext: k.c, viewport: vp, annotationMode: a.annotationMode }); if (ctx && ctx.onCancel) ctx.onCancel(task.cancel); await task.promise; }
        var blob = await k.blob(a.mime, a.mime === "image/png" ? undefined : a.quality);
        if (!blob) throw fail("encode", "could not encode the image");
        return { blob: blob, w: w, h: h, shrunk: shrunk };
      } catch (err) {
        if (attempt >= 2 || (err && (err.name === "RenderingCancelled" || err.code === "cancelled"))) throw err;
        sc *= 0.7; shrunk = true; /* not enough memory for this size: try a smaller one */
      }
    }
  };

  /* ---------- zip: files [{name, blob}] ---------- */
  OPS.zip = async function (a, ctx) {
    if (!root.DTAzip) throw fail("env", "zip writer is not loaded");
    return { blob: await root.DTAzip.buildAsync(a.files, function (c, t) { chk(ctx); prog(ctx, c / t, "zip"); }) };
  };

  /* ---------- photos: size probe, bounded decode, thumbnails, images to PDF ---------- */
  function u16(b, o, le) { return le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]; }
  function u32(b, o, le) { return le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
  function exifOrientation(b, p) { /* p: first byte after the "Exif\0\0" marker */
    var le = b[p] === 0x49 && b[p + 1] === 0x49; if (!le && !(b[p] === 0x4D && b[p + 1] === 0x4D)) return 1;
    var ifd = p + u32(b, p + 4, le); if (ifd + 2 > b.length) return 1;
    var n = u16(b, ifd, le); for (var i = 0; i < n && ifd + 2 + i * 12 + 12 <= b.length; i++) { var e = ifd + 2 + i * 12; if (u16(b, e, le) === 0x0112) { var v = u16(b, e + 8, le); return v >= 1 && v <= 8 ? v : 1; } }
    return 1;
  }
  /* width/height (and the JPEG orientation) from the first bytes of a picture file, without decoding it; null when not recognised */
  async function probeImage(file) {
    var b = new Uint8Array(await file.slice(0, Math.min(file.size, 2097152)).arrayBuffer()), i;
    if (b[0] === 0xFF && b[1] === 0xD8) {
      var p = 2, orient = 1;
      while (p + 4 <= b.length) {
        if (b[p] !== 0xFF) { p++; continue; } var m = b[p + 1]; if (m === 0xFF) { p++; continue; }
        if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { p += 2; continue; }
        var L = (b[p + 2] << 8) | b[p + 3];
        if (m === 0xE1 && b[p + 4] === 0x45 && b[p + 5] === 0x78 && b[p + 6] === 0x69 && b[p + 7] === 0x66) orient = exifOrientation(b, p + 10);
        if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { w: (b[p + 7] << 8) | b[p + 8], h: (b[p + 5] << 8) | b[p + 6], orient: orient, type: "jpeg" };
        if (m === 0xDA) break; p += 2 + L;
      }
      return null;
    }
    if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return { w: u32(b, 16, false), h: u32(b, 20, false), orient: 1, type: "png" };
    if (b.length >= 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8), orient: 1, type: "gif" };
    if (b.length >= 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
      var tag = String.fromCharCode(b[12], b[13], b[14], b[15]);
      if (tag === "VP8X") return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)), orient: 1, type: "webp" };
      if (tag === "VP8 ") return { w: u16(b, 26, true) & 0x3FFF, h: u16(b, 28, true) & 0x3FFF, orient: 1, type: "webp" };
      if (tag === "VP8L") return { w: 1 + (((b[22] & 0x3F) << 8) | b[21]), h: 1 + (((b[24] & 0x0F) << 10) | (b[23] << 2) | ((b[22] & 0xC0) >> 6)), orient: 1, type: "webp" };
      return null;
    }
    if (b.length >= 26 && b[0] === 0x42 && b[1] === 0x4D) { i = u32(b, 22, true) | 0; return { w: u32(b, 18, true), h: Math.abs(i), orient: 1, type: "bmp" }; }
    return null;
  }
  /* decodes a picture so that no side is longer than maxDim (a 100 megapixel photo is decoded at the reduced size, never in full when the browser can help) */
  async function decodeBitmap(file, maxDim) {
    if (typeof createImageBitmap !== "function") throw fail("env", "this browser cannot decode pictures here");
    var info = null; try { info = await probeImage(file); } catch (e) { info = null; }
    if (info && info.w > 0 && info.h > 0) {
      var swap = info.orient >= 5 && info.orient <= 8, dw = swap ? info.h : info.w, dh = swap ? info.w : info.h, big = Math.max(dw, dh);
      if (big > maxDim) {
        var k = maxDim / big, rw = Math.max(1, Math.round(dw * k)), rh = Math.max(1, Math.round(dh * k));
        try { var bm = await createImageBitmap(file, { resizeWidth: rw, resizeHeight: rh, resizeQuality: "high" }); if (bm && bm.width > 0) return bm; } catch (e2) { /* decode in full below */ }
      }
    }
    return createImageBitmap(file);
  }
  /* a picture as a JPEG no bigger than maxDim, turned by rot degrees: { blob, w, h } (a Blob, so it does not sit in the JavaScript heap) */
  async function toJpeg(file, rot, q, maxDim) {
    var bm = await decodeBitmap(file, maxDim), w = bm.width, h = bm.height, m = Math.max(w, h);
    if (m > maxDim) { var s = maxDim / m; w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s)); }
    var sw = rot % 180 !== 0, cw = sw ? h : w, ch = sw ? w : h, k = mkCanvas(cw, ch), c = k.c;
    c.fillStyle = "#fff"; c.fillRect(0, 0, cw, ch); c.imageSmoothingQuality = "high"; c.translate(cw / 2, ch / 2); c.rotate(rot * Math.PI / 180); c.drawImage(bm, -w / 2, -h / 2, w, h);
    if (bm.close) bm.close();
    var b = await k.blob("image/jpeg", q); if (!b) throw fail("encode", "could not encode the image");
    return { blob: b, w: cw, h: ch };
  }
  /* puts a JPEG Blob into the document; the first 64 KB are enough to read its frame header (the whole file is read if not) */
  async function embedBlob(doc, blob) {
    var head = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
    try { return await doc.embedJpgBlob(blob, head); } catch (e) { if (blob.size <= 65536) throw e; return doc.embedJpgBlob(blob, new Uint8Array(await blob.arrayBuffer())); }
  }
  /* a thumbnail (JPEG, longest side `size`) and the picture's real size: { blob, w, h, ow, oh, type } */
  OPS.thumb = async function (a) {
    var info = null; try { info = await probeImage(a.file); } catch (e) { info = null; }
    var bm = await decodeBitmap(a.file, a.size || 160), w = bm.width, h = bm.height, k = mkCanvas(w, h);
    k.c.fillStyle = "#fff"; k.c.fillRect(0, 0, w, h); k.c.drawImage(bm, 0, 0); if (bm.close) bm.close();
    var swap = info && info.orient >= 5 && info.orient <= 8;
    return { blob: await k.blob("image/jpeg", 0.8), w: w, h: h, ow: info ? (swap ? info.h : info.w) : 0, oh: info ? (swap ? info.w : info.h) : 0, type: info ? info.type : "" };
  };
  var SZ = { a4: [595.28, 841.89], letter: [612, 792], a5: [419.53, 595.28] };
  /* a: { items: [{file, rot}], size: "fit"|"a4"|"letter"|"a5", margin, fill, orient: "auto"|"p"|"l", quality, maxDim } */
  OPS.imagesToPdf = async function (a, ctx) {
    var doc = P.Doc.create(), items = a.items, fit = a.size === "fit", mg = +a.margin || 0, fill = !!a.fill, q = a.quality || 0.85, maxDim = a.maxDim || 2400;
    for (var i = 0; i < items.length; i++) {
      chk(ctx);
      var d = await toJpeg(items[i].file, items[i].rot || 0, q, maxDim), img = await embedBlob(doc, d.blob), page;
      if (fit) { page = doc.addPage([d.w, d.h]); page.drawImage(img, { x: 0, y: 0, width: d.w, height: d.h }); }
      else {
        var pz = SZ[a.size] || SZ.a4, PW = pz[0], PH = pz[1], land = a.orient === "auto" ? d.w > d.h : a.orient === "l";
        if (land) { var t = PW; PW = PH; PH = t; }
        var aw = PW - 2 * mg, ah = PH - 2 * mg, s = fill ? Math.max(aw / d.w, ah / d.h) : Math.min(aw / d.w, ah / d.h), w = d.w * s, h = d.h * s;
        page = doc.addPage([PW, PH]);
        page.drawImage(img, { x: (PW - w) / 2, y: (PH - h) / 2, width: w, height: h, clip: fill ? [mg, mg, PW - 2 * mg, PH - 2 * mg] : undefined });
      }
      prog(ctx, 0.9 * (i + 1) / items.length, "page " + (i + 1)); await breathe();
    }
    var blob = await doc.saveBlob({ isCancelled: ctx && ctx.isCancelled });
    return { blob: blob, pages: items.length };
  };

  /* a picture for stamping onto pages (signature, logo, photo): no side longer than maxDim. JPEG stays JPEG, everything else becomes PNG
     (so transparency stays): { blob, w, h, png } */
  OPS.shrink = async function (a) {
    var maxDim = a.maxDim || 1800, bm = await decodeBitmap(a.file, maxDim), w = bm.width, h = bm.height, m = Math.max(w, h);
    if (m > maxDim) { var s = maxDim / m; w = Math.max(1, Math.round(w * s)); h = Math.max(1, Math.round(h * s)); }
    var png = !(a.file.type === "image/jpeg" || /\.jpe?g$/i.test(a.file.name || "")), k = mkCanvas(w, h);
    if (!png) { k.c.fillStyle = "#fff"; k.c.fillRect(0, 0, w, h); }
    k.c.imageSmoothingQuality = "high"; k.c.drawImage(bm, 0, 0, w, h); if (bm.close) bm.close();
    var b = await k.blob(png ? "image/png" : "image/jpeg", 0.92); if (!b) throw fail("encode", "could not encode the image");
    return { blob: b, w: w, h: h, png: png };
  };

  /* ---------- fill and annotate: the editor's items are drawn on a copy of the document, its form is filled ---------- */
  OPS.formInfo = async function (a) {
    var d = await P.Doc.loadAsync(a.file), n = 0;
    try { n = d.getForm().getFields().length; } catch (e) { n = 0; }
    if (d.trim) d.trim();
    return { fields: n };
  };
  var FONTS = { h: ["Helvetica", "HelveticaBold", "HelveticaOblique", "HelveticaBoldOblique"], t: ["TimesRoman", "TimesRomanBold", "TimesRomanItalic", "TimesRomanBoldItalic"], c: ["Courier", "CourierBold", "CourierOblique", "CourierBoldOblique"] };
  var TXT = { text: 1, date: 1, stamp: 1 }, SHAPE = { hl: 1, white: 1, redact: 1, box: 1, oval: 1 };
  function fontName(it) { var a = FONTS[it.f || "h"] || FONTS.h; return a[it.b && it.i ? 3 : it.i ? 2 : it.b ? 1 : 0]; }
  function hexRgb(h) { h = /^#[0-9a-f]{6}$/i.test(h || "") ? h : "#111111"; return P.rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255); }
  function pgGeom(pg) { var cb = pg.getCropRect(), r = ((pg.getRotation().angle % 360) + 360) % 360; return { x0: cb.x, y0: cb.y, W: cb.width, H: cb.height, r: r, vw: r % 180 ? cb.height : cb.width, vh: r % 180 ? cb.width : cb.height }; }
  /* a point on the page as the person sees it (top left origin, rotation applied) -> PDF user space */
  function PT(g, x, y) { switch (g.r) { case 90: return [g.x0 + y, g.y0 + x]; case 180: return [g.x0 + g.W - x, g.y0 + y]; case 270: return [g.x0 + g.W - y, g.y0 + g.H - x]; default: return [g.x0 + x, g.y0 + g.H - y]; } }
  function ptsOf(g, pts) { return pts.map(function (p) { return PT(g, p[0], p[1]); }); }
  function ellipsePts(x, y, w, h) { var o = [], n = 48, i; for (i = 0; i < n; i++) { var an = i / n * 2 * Math.PI; o.push([x + w / 2 + Math.cos(an) * w / 2, y + h / 2 + Math.sin(an) * h / 2]); } return o; }
  async function drawItem(pdf, pg, g, it, fonts, a) {
    var col = hexRgb(it.ink), T = it.type;
    async function fnt() { var n = fontName(it); if (!fonts[n]) fonts[n] = await pdf.embedFont(P.StandardFonts[n]); return fonts[n]; }
    if (TXT[T]) {
      var lines = String(it.text || "").split("\n"); if (!lines.join("").trim()) return;
      var font = await fnt(), sz = it.size, rs = a.rasters && a.rasters[it.id];
      if (rs) { /* text the standard fonts cannot write (Hindi and so on) arrives as a picture drawn by the page */
        var png = await pdf.embedPng(rs.png), q2 = PT(g, it.x, it.y + rs.h / rs.k);
        pg.drawImage(png, { x: q2[0], y: q2[1], width: rs.w / rs.k, height: rs.h / rs.k, rotate: P.degrees(g.r) });
      } else {
        if (!font.canEncode(lines.join(""))) lines = lines.map(function (l) { return l.replace(/[^\x20-\x7e\xa0-\xff]/g, "?"); });
        lines.forEach(function (l, j) { var q = PT(g, it.x + (it.box ? 8 : 0), it.y + (it.box ? 2 : 0) + 0.945 * sz + j * 1.2 * sz); pg.drawText(l, { x: q[0], y: q[1], size: sz, font: font, color: col, rotate: P.degrees(g.r) }); });
        if (it.box) {
          var wd = 0; lines.forEach(function (l) { wd = Math.max(wd, font.widthOfTextAtSize(l, sz)); });
          var bw = wd + 16, bh = lines.length * 1.2 * sz + 4;
          pg.drawPolygon(ptsOf(g, [[it.x, it.y], [it.x + bw, it.y], [it.x + bw, it.y + bh], [it.x, it.y + bh]]), { borderColor: col, borderWidth: 1.6 });
        }
      }
    } else if (T === "tick" || T === "cross") {
      var S = it.size, Pp = function (px, py) { var q = PT(g, it.x + px * S, it.y + py * S); return { x: q[0], y: q[1] }; }, o = { thickness: S * 0.13, color: col, cap: "round" };
      if (T === "tick") { pg.drawLine(Object.assign({ start: Pp(0.12, 0.55), end: Pp(0.38, 0.82) }, o)); pg.drawLine(Object.assign({ start: Pp(0.38, 0.82), end: Pp(0.88, 0.18) }, o)); }
      else { pg.drawLine(Object.assign({ start: Pp(0.2, 0.2), end: Pp(0.8, 0.8) }, o)); pg.drawLine(Object.assign({ start: Pp(0.8, 0.2), end: Pp(0.2, 0.8) }, o)); }
    } else if (T === "sig" || T === "img") {
      var rec = a.images && a.images[it.dk]; if (!rec) return;
      var im = /^data:image\/jpe?g/.test(rec.url) ? await pdf.embedJpg(rec.url) : await pdf.embedPng(rec.url), q3 = PT(g, it.x, it.y + it.h);
      pg.drawImage(im, { x: q3[0], y: q3[1], width: it.w, height: it.h, rotate: P.degrees(g.r) });
    } else if (SHAPE[T]) {
      var rect = [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]];
      if (T === "hl") pg.drawPolygon(ptsOf(g, rect), { color: col, opacity: 0.4, blendMode: "Multiply" });
      else if (T === "white") pg.drawPolygon(ptsOf(g, rect), { color: P.rgb(1, 1, 1) });
      else if (T === "redact") pg.drawPolygon(ptsOf(g, rect), { color: P.rgb(0, 0, 0) });
      else if (T === "box") pg.drawPolygon(ptsOf(g, rect), { borderColor: col, borderWidth: it.lw });
      else pg.drawPolygon(ptsOf(g, ellipsePts(it.x, it.y, it.w, it.h)), { borderColor: col, borderWidth: it.lw });
    } else if (T === "pen") {
      pg.drawPolygon(ptsOf(g, it.pts), { borderColor: col, borderWidth: it.lw, round: true, close: false });
    } else if (T === "line" || T === "arrow") {
      var p1 = PT(g, it.x, it.y), p2 = PT(g, it.x2, it.y2);
      pg.drawLine({ start: { x: p1[0], y: p1[1] }, end: { x: p2[0], y: p2[1] }, thickness: it.lw, color: col, cap: "round" });
      if (T === "arrow") { var an2 = Math.atan2(it.y2 - it.y, it.x2 - it.x), hl = Math.max(8, it.lw * 5), tri = [[it.x2, it.y2], [it.x2 - hl * Math.cos(an2 - 0.45), it.y2 - hl * Math.sin(an2 - 0.45)], [it.x2 - hl * Math.cos(an2 + 0.45), it.y2 - hl * Math.sin(an2 + 0.45)]]; pg.drawPolygon(ptsOf(g, tri), { color: col }); }
    }
  }
  /* a: { file, items, FV: {field: value}, FD: [filled field names], hasForm, flatten, images: {key: {url}}, rasters: {itemId: {png, w, h, k}},
          rasterRedact, wm, wmOpacity (0-1), pn: "bc2" style code, title, author }  ->  { blob, skipped, pages } */
  OPS.fill = async function (a, ctx) {
    var pdf = await P.Doc.loadAsync(a.file), fonts = {}, skipped = 0, items = a.items || [], FV = a.FV || {}, names = a.FD || [], pn = a.pn || "", wm = (a.wm || "").trim();
    var redactPages = {}; items.forEach(function (it) { if (it.type === "redact") redactPages[it.page] = 1; });
    var raster = !!a.rasterRedact && Object.keys(redactPages).length > 0, n = pdf.getPageCount();
    prog(ctx, 0.03, "open"); chk(ctx);
    if (names.length || (raster && a.hasForm)) {
      try {
        var form = pdf.getForm();
        names.forEach(function (nm) {
          try {
            var f = form.getField(nm), v = FV[nm], kd = f.kind();
            if (kd === "text") f.setText(String(v));
            else if (kd === "checkbox") { if (v) f.check(); else f.uncheck(); }
            else if (kd === "radio") { if (v) f.select(v); }
            else if (kd === "dropdown" || kd === "list") f.select(v);
            else skipped++;
          } catch (e) { skipped++; }
        });
        if (a.flatten || raster) { try { form.updateFieldAppearances(); form.flatten(); } catch (e) { /* keep going without flattening */ } }
      } catch (e) { /* no form */ }
    }
    prog(ctx, 0.08, "form");
    for (var i = 0; i < items.length; i++) {
      var it = items[i]; if (!(it.page >= 0 && it.page < n)) continue;
      chk(ctx); var pg = pdf.getPage(it.page); await drawItem(pdf, pg, pgGeom(pg), it, fonts, a);
      if ((i & 15) === 15) { prog(ctx, 0.08 + 0.17 * i / items.length, "items"); await breathe(); }
    }
    if (wm || pn) {
      var hf = await pdf.embedFont(P.StandardFonts.HelveticaBold), rf = await pdf.embedFont(P.StandardFonts.Helvetica), wmOk = /^[\x20-\x7e\xa0-\xff]*$/.test(wm), wo = a.wmOpacity === undefined ? 0.2 : a.wmOpacity;
      for (var idx = 0; idx < n; idx++) {
        var pg2 = pdf.getPage(idx), g = pgGeom(pg2);
        if (wm && wmOk) {
          var sz = Math.min(g.vw / (wm.length * 0.42), g.vw * 0.16), tw = hf.widthOfTextAtSize(wm, sz), dx = Math.SQRT1_2, dy = -Math.SQRT1_2, nx = -dy, ny = dx,
            sx2 = g.vw / 2 - dx * tw / 2 + nx * sz * 0.35, sy2 = g.vh / 2 - dy * tw / 2 + ny * sz * 0.35, q = PT(g, sx2, sy2);
          pg2.drawText(wm, { x: q[0], y: q[1], size: sz, font: hf, color: P.rgb(0.5, 0.5, 0.5), opacity: wo, rotate: P.degrees(45 + g.r) });
        }
        if (pn) {
          var two = /2$/.test(pn), txt = two ? "Page " + (idx + 1) + " of " + n : "" + (idx + 1), ps = 10, w2 = rf.widthOfTextAtSize(txt, ps), vx = pn.charAt(1) === "c" ? (g.vw - w2) / 2 : g.vw - 36 - w2, vy = pn.charAt(0) === "b" ? g.vh - 22 : 30, q2 = PT(g, vx, vy);
          pg2.drawText(txt, { x: q2[0], y: q2[1], size: ps, font: rf, color: P.rgb(0.25, 0.25, 0.25), rotate: P.degrees(g.r) });
        }
        if ((idx & 63) === 63) { chk(ctx); prog(ctx, 0.25 + 0.05 * idx / n, "pages"); await breathe(); }
      }
    }
    if (a.title) pdf.setTitle(a.title); if (a.author) pdf.setAuthor(a.author);
    var shareSave = raster ? 0.35 : 0.7, out = await pdf.saveBlob({ progress: function (c, t) { prog(ctx, 0.3 + shareSave * (t ? c / t : 1), "save"); }, isCancelled: ctx && ctx.isCancelled });
    if (!raster) return { blob: out, skipped: skipped, pages: n };
    /* black boxes must really remove what is under them: those pages are painted and replaced by a picture of the result */
    var src = await P.Doc.loadAsync(out), rd = await viewer().open(src), fin = P.Doc.create(), total = src.getPageCount(), i2 = 0;
    while (i2 < total) {
      chk(ctx);
      if (redactPages[i2]) {
        var rp = await rd.getPage(i2 + 1), v1 = rp.getViewport({ scale: 1 }), sc = Math.min(2.4, 3200 / Math.max(v1.width, v1.height)), v2 = rp.getViewport({ scale: sc });
        var cw = Math.max(1, Math.round(v2.width)), ch = Math.max(1, Math.round(v2.height)), k = mkCanvas(cw, ch);
        k.c.fillStyle = "#fff"; k.c.fillRect(0, 0, cw, ch);
        var task = rp.render({ canvasContext: k.c, viewport: v2 }); if (ctx && ctx.onCancel) ctx.onCancel(task.cancel); await task.promise; chk(ctx);
        var jb = await k.blob("image/jpeg", 0.92); if (!jb) throw fail("encode", "could not encode the page");
        var ji = await embedBlob(fin, jb), np = fin.addPage([v1.width, v1.height]);
        np.drawImage(ji, { x: 0, y: 0, width: v1.width, height: v1.height }); i2++;
      } else {
        var run = []; while (i2 < total && !redactPages[i2] && run.length < 200) run.push(i2++);
        var cp = await fin.copyPages(src, run); cp.forEach(function (c) { fin.addPage(c); });
      }
      prog(ctx, 0.65 + 0.3 * i2 / total, "redact"); await breathe();
    }
    if (a.title) fin.setTitle(a.title); if (a.author) fin.setAuthor(a.author);
    var blob = await fin.saveBlob({ progress: function (c, t) { prog(ctx, 0.95 + 0.05 * (t ? c / t : 1), "save"); }, isCancelled: ctx && ctx.isCancelled });
    try { rd.destroy(); } catch (e) { /* done */ }
    return { blob: blob, skipped: skipped, pages: total };
  };

  root.DTApdfOps = { run: function (op, args, ctx) { var f = OPS[op]; if (!f) return Promise.reject(fail("op", "unknown job " + op)); return Promise.resolve().then(function () { return f(args || {}, ctx || {}); }); }, ops: OPS, isWorker: isWorker };
})(typeof globalThis !== "undefined" ? globalThis : self);
