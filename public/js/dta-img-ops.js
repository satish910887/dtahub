/* DTAimgOps: the jobs of the DTAhub image worker (dta-img-worker.js), written so that a photo of any size is read, shrunk and written again in small pieces.
   Needs dta-img.js, dta-img-jpeg.js, dta-img-jpegenc.js and dta-img-png.js. Works in a Web Worker, on the page, and in Node (tests). Original code.
     probe    { file }                              -> { type, w, h, orient, bytes, alpha, icc, ... }   (header only, nothing is decoded)
     load     { file, maxPixels, maxSide }          -> { w, h, ow, oh, scale, rgba: ArrayBuffer, alpha }  a reduced, upright picture (for editors and previews)
     process  { file, w, h, maxSide, fit, bg, format, quality, maxBytes, ... } -> { blob, w, h, size, quality, tries, ... }  read, resize, write
     encode   { rgba, w, h, format, quality, maxBytes, bg } -> { blob, ... }  pixels that are already in memory, written as JPEG, PNG or WebP
     fx       { rgba, w, h, params, cutout, rm }    -> { rgba }   the photo-editor effects (imgfx.js) and the text remover (dta-ink.js, rm = removal list) away from the page's thread
   JPEG and PNG pictures go through the codecs of this engine (a 100 megapixel photo needs memory for the result only). Other formats (WebP, GIF,
   BMP, AVIF, HEIC) are opened by the browser at the reduced size. Every limit below is a guess from the device's memory, passed in as args.limits. */
(function (root) {
  "use strict";
  var I = root.DTAimg, err = I.error;

  /* ---------- what this device can hold (pixels / bytes) ---------- */
  function defaultLimits() {
    var nav = typeof navigator === "object" && navigator ? navigator : {}, ua = String(nav.userAgent || ""), L;
    var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1), mobile = ios || /Android|Mobile/i.test(ua), gb = nav.deviceMemory || (mobile ? 3 : 8);
    if (gb >= 8) L = { hold: 40e6, decodeBytes: 900e6, bitmapMax: 120e6, fileBytes: 400e6, edit: 36e6 };
    else if (gb >= 4) L = { hold: 24e6, decodeBytes: 450e6, bitmapMax: 60e6, fileBytes: 220e6, edit: 20e6 };
    else if (gb >= 2) L = { hold: 13e6, decodeBytes: 220e6, bitmapMax: 30e6, fileBytes: 110e6, edit: 12.5e6 };
    else L = { hold: 6e6, decodeBytes: 110e6, bitmapMax: 16e6, fileBytes: 60e6, edit: 5e6 };
    if (ios) { L.hold = Math.min(L.hold, 16e6); L.edit = Math.min(L.edit, 16e6); L.bitmapMax = Math.min(L.bitmapMax, 30e6); }
    L.gb = gb; L.ios = ios; L.mobile = mobile; return L;
  }
  function limitsOf(a) { var d = defaultLimits(), g = a && a.limits; if (g) for (var k in g) if (typeof g[k] === "number") d[k] = g[k]; return d; }
  function tooLarge(msg, extra) { var e = err("toolarge", msg); if (extra) for (var k in extra) e[k] = extra[k]; return e; }
  function cancelled() { return err("cancelled", "cancelled"); }

  /* a job's link to the outside: progress(0..1), isCancelled(), tick() -> promise or null (gives the thread back now and then) */
  function wrapCtx(c) {
    c = c || {}; var last = Date.now();
    return {
      progress: function (f, l) { if (c.progress) c.progress(f, l); },
      isCancelled: function () { return !!(c.isCancelled && c.isCancelled()); },
      check: function () { if (c.isCancelled && c.isCancelled()) throw cancelled(); },
      tick: function () { var t = Date.now(); if (t - last < 60) return null; last = t; return c.tick === null ? null : new Promise(function (r) { setTimeout(r, 0); }); },
      onCancel: function (f) { if (c.onCancel) c.onCancel(f); }
    };
  }
  async function pause(C) { C.check(); var t = C.tick(); if (t) { await t; C.check(); } }

  /* ---------- file reading and sniffing ---------- */
  function sizeOf(f) { return f && f.size !== undefined ? f.size : f.length; }
  async function head(f, n) { if (f instanceof Uint8Array) return f.subarray(0, n); return new Uint8Array(await f.slice(0, n).arrayBuffer()); }
  function ascii(d, a, b) { var s = ""; for (var i = a; i < b && i < d.length; i++) s += String.fromCharCode(d[i]); return s; }
  function i32(d, p) { return d[p] | (d[p + 1] << 8) | (d[p + 2] << 16) | (d[p + 3] << 24); }
  function sniff(d) {
    if (d.length >= 3 && d[0] === 0xFF && d[1] === 0xD8 && d[2] === 0xFF) return "jpeg";
    if (d.length >= 8 && d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4E && d[3] === 0x47) return "png";
    if (d.length >= 6 && d[0] === 0x47 && d[1] === 0x49 && d[2] === 0x46 && d[3] === 0x38) return "gif";
    if (d.length >= 12 && ascii(d, 0, 4) === "RIFF" && ascii(d, 8, 12) === "WEBP") return "webp";
    if (d.length >= 26 && d[0] === 0x42 && d[1] === 0x4D) return "bmp";
    if (d.length >= 12 && ascii(d, 4, 8) === "ftyp") { var b = ascii(d, 8, 12); return /^(avif|avis)$/.test(b) ? "avif" : /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(b) ? "heic" : "isobmff"; }
    return "other";
  }
  var MIME = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", bmp: "image/bmp", avif: "image/avif", heic: "image/heic" };
  /* the header of a picture: size, orientation, ... The width and height are of the picture as stored; ow, oh are as it is shown (turned upright). */
  async function probeFile(file) {
    var size = sizeOf(file), d = await head(file, 1 << 16), type = sniff(d), o = { type: type, mime: MIME[type] || "", bytes: size, w: 0, h: 0, orient: 1, alpha: false, icc: false, progressive: false, native: false }, j, n, all, dd, p;
    if (type === "jpeg") {
      n = 1 << 18;
      for (;;) { all = n >= size; dd = await head(file, all ? size : n); try { j = I.jpeg.probe(dd); break; } catch (e) { if (all) throw e; n *= 16; } }
      o.w = j.w; o.h = j.h; o.orient = j.orient || 1; o.icc = !!j.icc; o.progressive = j.progressive; o.comps = j.comps;
      o.native = j.precision === 8 && !j.arith && !j.lossless && (j.comps === 1 || j.comps === 3 || j.comps === 4);
    } else if (type === "png") {
      p = await I.png.probe(file); o.w = p.w; o.h = p.h; o.alpha = !!p.alpha; o.interlaced = !!p.interlaced; o.native = I.png.supported();
    } else if (type === "gif") { o.w = d[6] | (d[7] << 8); o.h = d[8] | (d[9] << 8); o.alpha = true; }
    else if (type === "bmp") { o.w = i32(d, 18); o.h = Math.abs(i32(d, 22)); }
    else if (type === "webp") {
      var c = ascii(d, 12, 16), v;
      if (c === "VP8 " && d.length > 30) { o.w = (d[26] | (d[27] << 8)) & 0x3FFF; o.h = (d[28] | (d[29] << 8)) & 0x3FFF; }
      else if (c === "VP8L" && d.length > 25) { v = (d[21] | (d[22] << 8) | (d[23] << 16) | (d[24] << 24)) >>> 0; o.w = (v & 0x3FFF) + 1; o.h = ((v >>> 14) & 0x3FFF) + 1; o.alpha = !!((v >>> 28) & 1); }
      else if (c === "VP8X" && d.length > 30) { o.w = 1 + (d[24] | (d[25] << 8) | (d[26] << 16)); o.h = 1 + (d[27] | (d[28] << 8) | (d[29] << 16)); o.alpha = !!(d[20] & 0x10); }
    } else if (type === "avif" || type === "heic" || type === "isobmff") {
      for (var i = 4; i + 16 <= d.length; i++) if (d[i] === 0x69 && d[i + 1] === 0x73 && d[i + 2] === 0x70 && d[i + 3] === 0x65) { /* "ispe": the size of an image item */
        var iw = ((d[i + 8] << 24) | (d[i + 9] << 16) | (d[i + 10] << 8) | d[i + 11]) >>> 0, ih = ((d[i + 12] << 24) | (d[i + 13] << 16) | (d[i + 14] << 8) | d[i + 15]) >>> 0;
        if (iw * ih > o.w * o.h) { o.w = iw; o.h = ih; }
      }
    }
    o.ow = o.orient >= 5 ? o.h : o.w; o.oh = o.orient >= 5 ? o.w : o.h; o.mp = o.w * o.h / 1e6;
    return o;
  }

  /* ---------- small pixel helpers ---------- */
  function hexRGB(s) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(s || "")), t;
    if (m) { var n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
    t = /^#?([0-9a-f]{3})$/i.exec(String(s || "")); if (t) { t = t[1]; return [parseInt(t[0] + t[0], 16), parseInt(t[1] + t[1], 16), parseInt(t[2] + t[2], 16)]; }
    return [255, 255, 255];
  }
  function flattenRow(row, w, bg, out) { /* RGBA over a colour -> RGB */
    for (var i = 0, j = 0, x = 0; x < w; x++, i += 4, j += 3) {
      var a = row[i + 3];
      if (a === 255) { out[j] = row[i]; out[j + 1] = row[i + 1]; out[j + 2] = row[i + 2]; }
      else { var b = 255 - a; out[j] = (row[i] * a + bg[0] * b + 127) / 255 | 0; out[j + 1] = (row[i + 1] * a + bg[1] * b + 127) / 255 | 0; out[j + 2] = (row[i + 2] * a + bg[2] * b + 127) / 255 | 0; }
    }
  }
  function premulRow(row, w) { for (var i = 0, x = 0; x < w; x++, i += 4) { var a = row[i + 3]; if (a !== 255) { row[i] = (row[i] * a + 127) / 255 | 0; row[i + 1] = (row[i + 1] * a + 127) / 255 | 0; row[i + 2] = (row[i + 2] * a + 127) / 255 | 0; } } }
  function unpremulRow(row, w) {
    for (var i = 0, x = 0; x < w; x++, i += 4) {
      var a = row[i + 3]; if (a === 255) continue;
      if (a === 0) { row[i] = row[i + 1] = row[i + 2] = 0; continue; }
      var r = (row[i] * 255 + (a >> 1)) / a | 0, g = (row[i + 1] * 255 + (a >> 1)) / a | 0, b = (row[i + 2] * 255 + (a >> 1)) / a | 0;
      row[i] = r > 255 ? 255 : r; row[i + 1] = g > 255 ? 255 : g; row[i + 2] = b > 255 ? 255 : b;
    }
  }
  function toRGB(r) { /* gray -> RGB (a new raster); other rasters are returned as they are */
    if (r.ch !== 1) return r;
    var o = I.raster(r.w, r.h, 3), s = r.data, d = o.data, n = r.w * r.h;
    for (var i = 0, j = 0; i < n; i++, j += 3) d[j] = d[j + 1] = d[j + 2] = s[i];
    return o;
  }
  function opaque(r) { if (r.ch !== 4) return true; var d = r.data, n = d.length; for (var i = 3; i < n; i += 4) if (d[i] !== 255) return false; return true; }
  function dropAlpha(r) { var o = I.raster(r.w, r.h, 3), s = r.data, d = o.data, n = r.w * r.h; for (var i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) { d[k] = s[j]; d[k + 1] = s[j + 1]; d[k + 2] = s[j + 2]; } return o; }
  function flattenRaster(r, bg) { if (r.ch !== 4) return r; var o = I.raster(r.w, r.h, 3), t = new Uint8Array(r.w * 3), rl = r.w * 4; for (var y = 0; y < r.h; y++) { flattenRow(r.data.subarray(y * rl, (y + 1) * rl), r.w, bg, t); o.data.set(t, y * r.w * 3); } return o; }
  function bandRows(w, ch) { return Math.max(1, Math.min(64, ((1 << 20) / (w * ch)) | 0)); }

  /* ---------- the size of the result ---------- */
  function planOf(ow, oh, a) {
    var tw = a.w > 0 ? Math.round(a.w) : 0, th = a.h > 0 ? Math.round(a.h) : 0, k, m;
    if (!tw && !th) { tw = ow; th = oh; } else if (!tw) tw = Math.max(1, Math.round(ow * th / oh)); else if (!th) th = Math.max(1, Math.round(oh * tw / ow));
    if (a.maxSide > 0) { m = Math.max(tw, th); if (m > a.maxSide) { k = a.maxSide / m; tw = Math.max(1, Math.round(tw * k)); th = Math.max(1, Math.round(th * k)); } }
    var fit = a.fit === "cover" || a.fit === "contain" ? a.fit : "stretch", p = { tw: tw, th: th, fit: fit, rw: tw, rh: th, ox: 0, oy: 0 };
    if (fit === "cover") { k = Math.max(tw / ow, th / oh); p.rw = Math.max(tw, Math.round(ow * k)); p.rh = Math.max(th, Math.round(oh * k)); p.ox = Math.floor((p.rw - tw) / 2); p.oy = a.focus === "top" ? 0 : Math.floor((p.rh - th) / 2); }
    else if (fit === "contain") { k = Math.min(tw / ow, th / oh); p.rw = Math.max(1, Math.min(tw, Math.round(ow * k))); p.rh = Math.max(1, Math.min(th, Math.round(oh * k))); p.ox = Math.floor((tw - p.rw) / 2); p.oy = Math.floor((th - p.rh) / 2); }
    return p;
  }

  /* ---------- reading a picture as rows (JPEG and PNG codecs of the engine) ---------- */
  /* -> { w, h, ch, alpha, icc, orient, scale, read(n, out), close() }: rows as stored (not turned upright), top to bottom, at the size that is
     the smallest the codec can give that is still at least tw x th (sensor orientation) */
  async function openSource(file, pr, tw, th, lim, C, cache) {
    var s, y = 0;
    if (pr.type === "png") {
      if (pr.interlaced && pr.w * pr.h * 4 > lim.decodeBytes) throw tooLarge("this interlaced PNG is too large to open on this device", { w: pr.w, h: pr.h });
      s = await I.png.open(file, { maxPixels: pr.interlaced ? Math.floor(lim.decodeBytes / 4) : 0, partial: false });
      return { w: s.w, h: s.h, ch: s.ch, alpha: s.alpha, icc: s.icc, orient: 1, scale: 1, read: function (n, out) { return s.read(n, out); }, close: function () { s.cancel(); } };
    }
    var d = cache && cache.d; if (!d) { d = await I.bytes(file); if (cache) cache.d = d; }
    var scale = I.jpeg.pickScale(pr.w, pr.h, tw, th), inf = I.jpeg.info(d, scale), pic;
    if (inf.streamable) pic = I.jpeg.stream(d, { scale: scale, maxBytes: lim.decodeBytes });
    else pic = await I.jpeg.decodeAsync(d, { scale: scale, maxBytes: lim.decodeBytes, cancelled: function () { return C.isCancelled(); }, onProgress: function (f) { C.progress(Math.min(0.9, f) * 0.5); } });
    return { w: pic.w, h: pic.h, ch: pic.ch, alpha: false, icc: pr.comps === 4 ? null : pic.icc, orient: pic.orient, scale: scale, read: async function (n, out) { pic.rows(y, n, out); y += n; return n; }, close: function () { pic.free(); } };
  }

  /* the picture at (rw x rh) turned upright, as a raster: used by load and by the held path of process. o: { flat: [r,g,b] to flatten alpha over, filter } */
  async function decodeToRaster(file, pr, rw, rh, o, lim, C, cache) {
    var sw = pr.orient >= 5 ? rh : rw, sh = pr.orient >= 5 ? rw : rh, src = await openSource(file, pr, sw, sh, lim, C, cache), ch = src.ch, flat = !!o.flat && ch === 4, outCh = flat ? 3 : ch;
    try {
      var res = I.raster(sw, sh, outCh), rs = new I.Resizer(src.w, src.h, sw, sh, outCh, o.filter || "lanczos", function (y, row) { if (outCh === 4 && !rs.ident) unpremulRow(row, sw); res.data.set(row, y * sw * outCh); });
      var premul = outCh === 4 && !rs.ident, band = bandRows(src.w, ch), buf = new Uint8Array(band * src.w * ch), tmp = flat ? new Uint8Array(src.w * 3) : null, rl = src.w * ch, y = 0, r, row;
      while (y < src.h) {
        var n = Math.min(band, src.h - y); await src.read(n, buf);
        for (r = 0; r < n; r++) {
          row = buf.subarray(r * rl, (r + 1) * rl);
          if (flat) { flattenRow(row, src.w, o.flat, tmp); row = tmp; } else if (premul) premulRow(row, src.w);
          rs.push(row);
        }
        y += n; C.progress(0.05 + 0.75 * y / src.h); await pause(C);
      }
      return { r: I.orient(res, pr.orient), icc: src.icc, scale: src.scale, alpha: ch === 4 };
    } finally { src.close(); }
  }

  /* ---------- pictures the browser has to open (WebP, GIF, BMP, AVIF, HEIC) ---------- */
  function makeCanvas(w, h) {
    if (typeof OffscreenCanvas === "function") { try { var c = new OffscreenCanvas(w, h); if (c.getContext("2d")) return c; } catch (e) { /* try the page */ } }
    if (typeof document === "object" && document && document.createElement) { var d = document.createElement("canvas"); d.width = w; d.height = h; return d; }
    var e2 = err("needpage", "a canvas is needed for this picture type"); throw e2;
  }
  async function bitmapToRaster(file, pr, a, lim, C) {
    if (typeof createImageBitmap !== "function") throw err("needpage", "this browser cannot open this picture type here");
    var bmp, known = pr.w > 0 && pr.h > 0, plan, o = { imageOrientation: "from-image" };
    if (known && pr.w * pr.h > lim.bitmapMax) throw tooLarge("this picture is too large for this device", { w: pr.w, h: pr.h });
    try {
      if (known) {
        plan = planOf(pr.ow, pr.oh, a);
        var need = plan.rw !== pr.ow || plan.rh !== pr.oh, ro = need ? { imageOrientation: "from-image", resizeWidth: plan.rw, resizeHeight: plan.rh, resizeQuality: "high" } : o;
        bmp = await createImageBitmap(file, ro);
      } else {
        var b0 = await createImageBitmap(file, o);
        if (b0.width * b0.height > lim.bitmapMax) { b0.close(); throw tooLarge("this picture is too large for this device", { w: b0.width, h: b0.height }); }
        pr.ow = b0.width; pr.oh = b0.height; pr.w = pr.ow; pr.h = pr.oh; plan = planOf(b0.width, b0.height, a);
        if (plan.rw !== b0.width || plan.rh !== b0.height) { bmp = await createImageBitmap(b0, { resizeWidth: plan.rw, resizeHeight: plan.rh, resizeQuality: "high" }); b0.close(); } else bmp = b0;
      }
    } catch (e) { if (e && e.name === "ImageError") throw e; var e2 = err("unreadable", "this picture could not be opened"); e2.cause = e; throw e2; }
    C.progress(0.5);
    var w = bmp.width, h = bmp.height, cv = makeCanvas(w, h), cx = cv.getContext("2d", { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0); if (bmp.close) bmp.close();
    var id = cx.getImageData(0, 0, w, h), r = { w: w, h: h, ch: 4, data: id.data };
    if (opaque(r)) r = dropAlpha(r);
    return { r: r, plan: plan };
  }

  /* ---------- composing, flattening, overlays ---------- */
  function composeRaster(r, plan, bg) { /* r is rw x rh: crop it to tw x th (cover) or place it on a tw x th background (contain) */
    if (plan.fit === "stretch" || (r.w === plan.tw && r.h === plan.th)) return r;
    var tw = plan.tw, th = plan.th, ch = r.ch, y;
    if (plan.fit === "cover") {
      var o = I.raster(tw, th, ch), rl = r.w * ch, ol = tw * ch;
      for (y = 0; y < th; y++) o.data.set(r.data.subarray((y + plan.oy) * rl + plan.ox * ch, (y + plan.oy) * rl + plan.ox * ch + ol), y * ol);
      return o;
    }
    if (ch === 1) { r = toRGB(r); ch = 3; }
    var c = I.raster(tw, th, ch), d = c.data, i, n = tw * th;
    for (i = 0; i < n; i++) { d[i * ch] = bg[0]; d[i * ch + 1] = bg[1]; d[i * ch + 2] = bg[2]; if (ch === 4) d[i * 4 + 3] = 255; }
    for (y = 0; y < r.h; y++) d.set(r.data.subarray(y * r.w * ch, (y + 1) * r.w * ch), ((y + plan.oy) * tw + plan.ox) * ch);
    return c;
  }
  function overlayOn(r, ov) { /* ov: { rgba, w, h } the size of r; alpha-composited over r (in place; r may change channels) */
    if (!ov || !ov.rgba) return r;
    if (ov.w !== r.w || ov.h !== r.h) throw err("input", "the overlay must be as large as the result");
    var o = ov.rgba instanceof ArrayBuffer ? new Uint8Array(ov.rgba) : ov.rgba, n = r.w * r.h, i, a, b, ch;
    r = toRGB(r); ch = r.ch; var d = r.data;
    for (i = 0; i < n; i++) {
      a = o[i * 4 + 3]; if (!a) continue;
      if (ch === 3) { b = 255 - a; d[i * 3] = (o[i * 4] * a + d[i * 3] * b + 127) / 255 | 0; d[i * 3 + 1] = (o[i * 4 + 1] * a + d[i * 3 + 1] * b + 127) / 255 | 0; d[i * 3 + 2] = (o[i * 4 + 2] * a + d[i * 3 + 2] * b + 127) / 255 | 0; }
      else { var A = d[i * 4 + 3], oa = a + A * (255 - a) / 255; if (oa <= 0) continue; for (var k = 0; k < 3; k++) d[i * 4 + k] = Math.min(255, (o[i * 4 + k] * a + d[i * 4 + k] * A * (255 - a) / 255) / oa + 0.5 | 0); d[i * 4 + 3] = oa + 0.5 | 0; }
    }
    return r;
  }

  /* ---------- writing ---------- */
  var OUT = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif" };
  function fmtOf(a, pr) { var f = String(a.format || "jpeg").toLowerCase().replace("image/", "").replace("jpg", "jpeg"); return f === "same" ? (pr && pr.type === "png" ? "png" : "jpeg") : (f === "png" || f === "webp" || f === "avif" ? f : "jpeg"); }
  function subOf(a, q) { return a.sub || (q >= 90 ? "444" : "420"); }
  async function canvasEncode(r, type, q) {
    var c = makeCanvas(r.w, r.h), x = c.getContext("2d"), px = r.ch === 4 && r.data instanceof Uint8ClampedArray ? r.data : I.toRGBA(r);
    x.putImageData(new ImageData(px, r.w, r.h), 0, 0);
    var b = c.convertToBlob ? await c.convertToBlob({ type: type, quality: q }) : await new Promise(function (res) { c.toBlob(res, type, q); });
    if (!b || b.type !== type) throw err("unsupported", "this browser cannot write " + type);
    return b;
  }
  /* a raster -> { blob, quality, tries, fits } */
  async function encodeRaster(r, a, fmt, C, extra) {
    var q = Math.min(100, Math.max(1, Math.round(a.quality || 85))), icc = a.keepIcc === false ? null : (extra && extra.icc) || null, res, tries = 1, fits = true;
    if (fmt === "jpeg") {
      if (r.ch === 4) r = flattenRaster(r, hexRGB(a.bg));
      var sub = subOf(a, q);
      if (a.maxBytes > 0) {
        res = I.fitJpeg(r, a.maxBytes, { sub: a.sub || "420", minQuality: a.minQuality || 5, maxQuality: Math.min(98, Math.max(a.minQuality || 5, a.quality ? Math.round(a.quality) : 95)), optimize: true, icc: icc, onTry: function (t) { C.progress(0.85 + 0.1 * Math.min(1, t / 5)); } });
        q = res.quality; tries = res.tries; fits = res.fits;
      } else res = I.encodeJpeg(r, { quality: q, sub: sub, optimize: true, icc: icc });
      return { blob: new Blob(res.parts, { type: OUT.jpeg }), quality: q, tries: tries, fits: fits, size: res.size };
    }
    if (fmt === "png") {
      var p = await I.png.encode(r, { icc: icc, onProgress: function (f) { C.progress(0.85 + 0.14 * f); }, cancelled: function () { return false; } });
      return { blob: new Blob(p.parts, { type: OUT.png }), quality: 100, tries: 1, fits: !(a.maxBytes > 0) || p.size <= a.maxBytes, size: p.size };
    }
    /* WebP and AVIF: the browser's own encoder (searching for the size when one is wanted) */
    if (r.ch === 1) r = toRGB(r);
    var mt = OUT[fmt], lo = (a.minQuality || 5) / 100, hi = Math.min(0.98, (a.quality || 90) / 100), b = await canvasEncode(r, mt, hi);
    if (!(a.maxBytes > 0) || b.size <= a.maxBytes) return { blob: b, quality: Math.round(hi * 100), tries: 1, fits: true, size: b.size };
    var best = null, bq = lo, t = 1, m, bb;
    bb = await canvasEncode(r, mt, lo); t++; if (bb.size > a.maxBytes) return { blob: bb, quality: Math.round(lo * 100), tries: t, fits: false, size: bb.size };
    best = bb; bq = lo;
    while (hi - lo > 0.015 && t < 9) { m = (lo + hi) / 2; bb = await canvasEncode(r, mt, m); t++; if (bb.size <= a.maxBytes) { lo = m; best = bb; bq = m; } else hi = m; await pause(C); }
    return { blob: best, quality: Math.round(bq * 100), tries: t, fits: true, size: best.size };
  }

  /* ---------- process ---------- */
  var ABORT = { abort: true };
  /* pictures too large to hold are written straight from the rows: one pass with a fixed quality, or (for a wanted size) a search that stops each try as soon as it is too big */
  async function streamProcess(file, pr, a, plan, fmt, lim, C) {
    var bg = hexRGB(a.bg), swap = pr.orient >= 5, rwS = swap ? plan.rh : plan.rw, rhS = swap ? plan.rw : plan.rh, outW = swap ? plan.th : plan.tw, outH = swap ? plan.tw : plan.th, cache = {};
    if (pr.orient !== 1 && (fmt !== "jpeg" || plan.fit !== "stretch")) throw tooLarge("this rotated photo is too large to be turned upright at this size; choose a smaller size", { reason: "orient", limit: lim.hold });
    var q0 = Math.min(100, Math.max(1, Math.round(a.quality || 85))), want = a.maxBytes > 0 && fmt === "jpeg", tries = 0, lo = a.minQuality || 5, hi = Math.min(98, a.quality ? Math.round(a.quality) : 95), best = null, bestQ = 0, planned = want ? 5 : 1;
    async function once(q, cap) {
      var src = await openSource(file, pr, rwS, rhS, lim, C, cache), ch = src.ch, flat = ch === 4 && fmt === "jpeg", outCh = flat ? 3 : ch, parts = [], total = 0, coder = null, enc = null, rowsOut = 0;
      try {
        if (fmt === "jpeg") coder = new I.JpegCoder(outW, outH, outCh === 4 ? 3 : outCh, { sub: subOf(a, q), stream: { quality: q, icc: a.keepIcc === false ? null : src.icc, orient: pr.orient, chunk: cap ? Math.max(4096, Math.min(1 << 18, cap >> 3)) : 1 << 18, onData: function (c) { parts.push(c); total += c.length; if (cap && total > cap) throw ABORT; } } });
        else enc = new I.png.Encoder(outW, outH, outCh, { icc: a.keepIcc === false ? null : src.icc });
        var oc = outCh, ol = outW * oc, batch = new Uint8Array(ol * 16), bn = 0, pend = Promise.resolve();
        async function flush() { if (!bn) return; if (coder) coder.feed(batch, bn); else await enc.push(batch, bn); bn = 0; }
        function emit(row) { batch.set(row, bn * ol); bn++; rowsOut++; if (bn === 16) return flush(); return null; }
        var padRow = null, luma = Math.round(0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]);
        if (plan.fit === "contain") { padRow = new Uint8Array(ol); for (var i = 0; i < outW; i++) { if (oc === 1) padRow[i] = luma; else { padRow[i * oc] = bg[0]; padRow[i * oc + 1] = bg[1]; padRow[i * oc + 2] = bg[2]; if (oc === 4) padRow[i * 4 + 3] = 255; } } }
        var line = (plan.fit === "contain") ? new Uint8Array(ol) : null, queue = [];
        var rs = new I.Resizer(src.w, src.h, rwS, rhS, outCh, a.filter || "lanczos", function (y, row) {
          if (outCh === 4 && !rs.ident) unpremulRow(row, rwS);
          if (plan.fit === "stretch") queue.push(row.slice());
          else if (plan.fit === "cover") { if (y >= plan.oy && y < plan.oy + plan.th) queue.push(row.slice(plan.ox * oc, (plan.ox + plan.tw) * oc)); }
          else {
            var k; if (y === 0) for (k = 0; k < plan.oy; k++) queue.push(padRow);
            line.set(padRow); line.set(row.subarray(0, rwS * oc), plan.ox * oc); queue.push(line.slice());
            if (y === rhS - 1) for (k = plan.oy + plan.rh; k < plan.th; k++) queue.push(padRow);
          }
        });
        var premul = outCh === 4 && !rs.ident, band = bandRows(src.w, ch), buf = new Uint8Array(band * src.w * ch), tmp = flat ? new Uint8Array(src.w * 3) : null, rl = src.w * ch, y = 0, r, row, n, j;
        while (y < src.h) {
          n = Math.min(band, src.h - y); await src.read(n, buf);
          for (r = 0; r < n; r++) {
            row = buf.subarray(r * rl, (r + 1) * rl);
            if (flat) { flattenRow(row, src.w, bg, tmp); row = tmp; } else if (premul) premulRow(row, src.w);
            rs.push(row);
            for (j = 0; j < queue.length; j++) { var p = emit(queue[j]); if (p) await p; }
            queue.length = 0;
          }
          y += n; C.progress(0.05 + 0.9 * ((tries + y / src.h) / planned > 1 ? 0.99 : (tries + y / src.h) / planned)); await pause(C);
        }
        await flush();
        if (coder) coder.finish(); else { var fin = await enc.finish(); parts = fin.parts; total = fin.size; }
        return { parts: parts, size: total };
      } catch (e) { if (e === ABORT) return { over: true, est: Math.max(Math.round(cap * 1.02), Math.round(total * outH / Math.max(1, rowsOut))) }; throw e; } finally { src.close(); }
    }
    var res;
    if (!want) { res = await once(q0, 0); tries = 1; best = res; bestQ = q0; }
    else {
      /* quality search: the highest quality whose result fits (within 3% of the wanted size is close enough). The first try is the top quality; each try that is too big stops
         early and gives an estimate of its full size, and I.QualitySearch turns the sizes known so far into the next quality to try (about 4 tries in all). */
      var srch = new I.QualitySearch(a.maxBytes, lo, hi, 0.03), q = srch.next();
      while (q !== null && tries < 14) {
        res = await once(q, a.maxBytes); tries++;
        if (!res.over) { srch.record(q, res.size); best = res; bestQ = q; } else srch.record(q, res.est);
        q = srch.next();
      }
      if (!best && (!srch.over || srch.over.q > lo)) { res = await once(lo, a.maxBytes); tries++; if (!res.over) { best = res; bestQ = lo; } }
      if (!best) { best = await once(lo, 0); tries++; bestQ = lo; best.nofit = true; }
    }
    return { blob: new Blob(best.parts, { type: OUT[fmt] }), w: outW, h: outH, size: best.size, quality: fmt === "jpeg" ? bestQ : 100, tries: tries, fits: !best.nofit, streamed: true };
  }

  async function processOp(a, C) {
    var lim = limitsOf(a), file = a.file; if (!file) throw err("input", "no file");
    var pr = await probeFile(file), raw = !!a.raw, fmt = raw ? "jpeg" : fmtOf(a, pr), bg = hexRGB(a.bg), plan, base, icc = null, alpha = false, scale = 1;
    if (pr.bytes > lim.fileBytes) throw tooLarge("this file is too large for this device", { bytes: pr.bytes, limit: lim.fileBytes });
    if (pr.type === "other") throw err("unreadable", "this is not a picture the tool can open");
    C.progress(0.01);
    if (pr.native) {
      plan = planOf(pr.ow, pr.oh, a);
      if (plan.tw > 65535 || plan.th > 65535 || plan.rw > 65535 || plan.rh > 65535) throw tooLarge("a picture can be at most 65535 pixels wide or high");
      var held = Math.max(plan.rw * plan.rh, plan.tw * plan.th) <= lim.hold;
      if (!held) {
        if (raw) throw tooLarge("this picture is too large to be edited at this size on this device", { reason: "hold", limit: lim.hold });
        if (fmt === "webp" || fmt === "avif") throw tooLarge("WebP and AVIF output is limited to " + Math.floor(lim.hold / 1e6) + " megapixels on this device; use JPEG or PNG", { reason: "webp", limit: lim.hold });
        if (a.overlay) throw tooLarge("this picture is too large to put text on at this size", { reason: "overlay", limit: lim.hold });
        var s = await streamProcess(file, pr, a, plan, fmt, lim, C); C.progress(1);
        s.inW = pr.ow; s.inH = pr.oh; s.inBytes = pr.bytes; s.inType = pr.type; s.type = OUT[fmt]; return s;
      }
      var got = await decodeToRaster(file, pr, plan.rw, plan.rh, { flat: fmt === "jpeg" ? bg : null, filter: a.filter }, lim, C, {});
      base = got.r; icc = got.icc; alpha = got.alpha; scale = got.scale;
    } else {
      var bm = await bitmapToRaster(file, pr, a, lim, C); base = bm.r; plan = bm.plan; alpha = base.ch === 4;
      if (Math.max(plan.rw * plan.rh, plan.tw * plan.th) > lim.hold) throw tooLarge("this picture is too large for this device at that size", { reason: "hold", limit: lim.hold });
    }
    var r = composeRaster(base, plan, bg), ch0 = base.ch; base = null;
    if (a.overlay) r = overlayOn(r, a.overlay);
    if (ch0 === 1 && r.ch !== 1) icc = null; /* a gray profile does not describe RGB pixels */
    if (raw) { /* the pixels, flattened on the background colour, for a tool that goes on working on them */
      r = flattenRaster(r, bg); var px = I.toRGBA(r); C.progress(1);
      return { rgba: px.buffer.byteLength === px.length ? px.buffer : px.slice().buffer, w: r.w, h: r.h, inW: pr.ow, inH: pr.oh, inBytes: pr.bytes, inType: pr.type, scale: scale, alpha: false };
    }
    C.progress(0.85); await pause(C);
    var out = await encodeRaster(r, a, fmt, C, { icc: icc });
    C.progress(1);
    return { blob: out.blob, type: OUT[fmt], w: r.w, h: r.h, size: out.blob.size, quality: out.quality, tries: out.tries, fits: out.fits, streamed: false, inW: pr.ow, inH: pr.oh, inBytes: pr.bytes, inType: pr.type, scale: scale, alpha: alpha };
  }

  /* ---------- load: a reduced, upright copy as RGBA, for editors and previews ---------- */
  async function loadOp(a, C) {
    var lim = limitsOf(a), file = a.file; if (!file) throw err("input", "no file");
    var pr = await probeFile(file), cap = Math.min(a.maxPixels > 0 ? a.maxPixels : lim.edit, lim.edit), r, rw, rh, alpha = false, scale = 1;
    if (pr.bytes > lim.fileBytes) throw tooLarge("this file is too large for this device", { bytes: pr.bytes, limit: lim.fileBytes });
    if (pr.type === "other") throw err("unreadable", "this is not a picture the tool can open");
    function target(ow, oh) {
      var k = 1; if (a.maxSide > 0) k = Math.min(k, a.maxSide / Math.max(ow, oh)); if (ow * oh * k * k > cap) k = Math.sqrt(cap / (ow * oh));
      return k >= 1 ? [ow, oh] : [Math.max(1, Math.floor(ow * k)), Math.max(1, Math.floor(oh * k))];
    }
    C.progress(0.01);
    if (pr.native) {
      var t = target(pr.ow, pr.oh);
      if (pr.type === "jpeg" && t[0] < pr.ow) { /* the JPEG decoder can shrink by 2, 4 or 8 while it reads (much faster than reading everything and resizing): use that size as it is when it keeps most of the pixels */
        for (var sc = 2; sc <= 8; sc *= 2) {
          var dw = Math.ceil(pr.w / sc), dh = Math.ceil(pr.h / sc), ows = pr.orient >= 5 ? dh : dw, ohs = pr.orient >= 5 ? dw : dh;
          if (ows * ohs <= cap && !(a.maxSide > 0 && Math.max(ows, ohs) > a.maxSide)) { if (ows * ohs >= 0.6 * t[0] * t[1]) t = [ows, ohs]; break; }
        }
      }
      rw = t[0]; rh = t[1];
      var got = await decodeToRaster(file, pr, rw, rh, { flat: null, filter: a.filter || "lanczos" }, lim, C, {});
      r = got.r; alpha = got.alpha; scale = got.scale;
    } else {
      if (typeof createImageBitmap !== "function") throw err("needpage", "this browser cannot open this picture type here");
      var known = pr.w > 0 && pr.h > 0; if (known && pr.w * pr.h > lim.bitmapMax) throw tooLarge("this picture is too large for this device", { w: pr.w, h: pr.h });
      var ar = { w: 0, h: 0, maxSide: 0 };
      if (known) { var t2 = target(pr.ow, pr.oh); ar.w = t2[0]; ar.h = t2[1]; }
      else { var b0; try { b0 = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { throw err("unreadable", "this picture could not be opened"); } var t3 = target(b0.width, b0.height); b0.close(); ar.w = t3[0]; ar.h = t3[1]; }
      var bm = await bitmapToRaster(file, pr, ar, lim, C); r = bm.r; alpha = r.ch === 4;
    }
    C.progress(0.9);
    var rgba = r.ch === 4 && r.data instanceof Uint8ClampedArray ? r.data : I.toRGBA(r);
    C.progress(1);
    var buf = rgba.buffer.byteLength === rgba.length ? rgba.buffer : rgba.slice().buffer;
    return { w: r.w, h: r.h, ow: pr.ow, oh: pr.oh, scale: pr.ow / r.w, rgba: buf, alpha: alpha, type: pr.type, bytes: pr.bytes, icc: pr.icc, orient: pr.orient };
  }

  /* ---------- encode: pixels in memory -> a file ---------- */
  async function encodeOp(a, C) {
    var w = a.w, h = a.h, d = a.rgba instanceof ArrayBuffer ? new Uint8ClampedArray(a.rgba) : a.rgba, fmt = fmtOf(a, null), lim = limitsOf(a);
    if (!(w >= 1 && h >= 1) || !d || d.length < w * h * 4) throw err("input", "pixels do not match the size");
    if (w * h > lim.hold) throw tooLarge("this picture is too large to write on this device", { limit: lim.hold });
    var r = { w: w, h: h, ch: 4, data: d };
    if (fmt !== "jpeg" && opaque(r)) r = dropAlpha(r);
    var o = await encodeRaster(r, a, fmt, C, { icc: null });
    return { blob: o.blob, type: OUT[fmt], w: w, h: h, size: o.blob.size, quality: o.quality, tries: o.tries, fits: o.fits };
  }

  /* ---------- fx: the editor's effects (imgfx.js) ---------- */
  async function fxOp(a, C) {
    var rm = a.rm && a.rm.length ? a.rm : null, needFx = !rm || !!a.cutout || !!a.params;
    if (needFx && !root.DTAfx && root.DTA_loadFx) root.DTA_loadFx();
    var F = root.DTAfx; if (needFx && !F) throw err("needpage", "the effects engine is not loaded here");
    if (rm && !root.DTAink && root.DTA_loadInk) root.DTA_loadInk();
    var K = root.DTAink; if (rm && !K) throw err("needpage", "the text remover is not loaded here");
    var d = a.rgba instanceof ArrayBuffer ? new Uint8ClampedArray(a.rgba) : a.rgba, id = { width: a.w, height: a.h, data: d };
    if (!(a.w >= 1 && a.h >= 1) || d.length < a.w * a.h * 4) throw err("input", "pixels do not match the size");
    C.progress(0.05); await pause(C);
    if (rm) { K.removeRegions(id, rm, null); C.progress(0.3); await pause(C); }
    if (a.cutout) F.cutout(id, a.cutout);
    C.progress(0.4); await pause(C);
    if (a.params) F.process(id, a.params);
    C.progress(1);
    return { rgba: d.buffer, w: a.w, h: a.h };
  }

  var OPS = { probe: function (a) { return probeFile(a.file); }, load: loadOp, process: processOp, encode: encodeOp, fx: fxOp, limits: function (a) { return Promise.resolve(limitsOf(a)); } };
  root.DTAimgOps = {
    run: function (op, args, ctx) { var f = OPS[op]; if (!f) return Promise.reject(err("input", "unknown job: " + op)); return Promise.resolve().then(function () { return f(args || {}, wrapCtx(ctx)); }); },
    probe: probeFile, sniff: sniff, defaultLimits: defaultLimits, planOf: planOf
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.DTAimgOps;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
