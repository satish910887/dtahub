/* DTAimg: DTAhub's own image engine (original code, no third-party libraries). Works on the page and in a Web Worker, and in Node for the tests.
   This file: shared helpers (checksums, header probing, EXIF orientation, ICC profile) and the resampler.
   dta-img-jpeg.js: JPEG decoder (baseline and progressive, scaled decoding 1/2 1/4 1/8) and encoder.
   dta-img-png.js: PNG decoder (streaming) and encoder (streaming).
   Why it exists: the browser's canvas cannot hold a big photo (about 16.7 megapixels on iPhones, and memory elsewhere), decodes the whole picture
   before it can shrink it, and does all of it on the page's thread. These codecs work in small pieces, so a 100 megapixel photo can be
   read at a reduced size, resized, filtered and written again with memory proportional to the result. */
(function (root) {
  "use strict";
  var I = root.DTAimg || (root.DTAimg = {});

  /* ---------- errors ---------- */
  function err(code, msg) { var e = new Error(msg); e.name = "ImageError"; e.code = code; return e; }
  I.error = err;

  /* ---------- checksums ---------- */
  var CT = null;
  function crcTable() { if (!CT) { CT = new Int32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CT[n] = c; } } return CT; }
  I.crc32 = function (u8, start, end, prev) {
    var t = crcTable(), c = prev === undefined ? -1 : ~prev; start = start || 0; end = end === undefined ? u8.length : end;
    for (var i = start; i < end; i++) c = t[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return ~c >>> 0;
  };
  I.adler32 = function (u8, start, end, prev) {
    var a = prev === undefined ? 1 : prev & 0xFFFF, b = prev === undefined ? 0 : prev >>> 16; start = start || 0; end = end === undefined ? u8.length : end;
    while (start < end) { var n = Math.min(end - start, 3800); for (var i = 0; i < n; i++) { a += u8[start + i]; b += a; } start += n; a %= 65521; b %= 65521; }
    return ((b << 16) | a) >>> 0;
  };

  /* ---------- bytes ---------- */
  I.bytes = async function (src) {
    if (src instanceof Uint8Array) return src;
    if (src instanceof ArrayBuffer) return new Uint8Array(src);
    if (typeof Blob !== "undefined" && src instanceof Blob) return new Uint8Array(await src.arrayBuffer());
    throw err("input", "expected a Blob, ArrayBuffer or Uint8Array");
  };
  function u16(d, p, le) { return le ? d[p] | (d[p + 1] << 8) : (d[p] << 8) | d[p + 1]; }
  function u32(d, p, le) { return le ? (d[p] | (d[p + 1] << 8) | (d[p + 2] << 16) | (d[p + 3] << 24)) >>> 0 : ((d[p] << 24) | (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3]) >>> 0; }
  I._u16 = u16; I._u32 = u32;

  /* ---------- EXIF orientation (1..8, 1 = upright) from the APP1 segment of a JPEG ---------- */
  I.exifOrientation = function (d, p, end) { /* p: first byte after "Exif\0\0" (start of the TIFF header) */
    var le;
    if (p + 8 > end) return 1;
    if (d[p] === 0x49 && d[p + 1] === 0x49) le = true; else if (d[p] === 0x4D && d[p + 1] === 0x4D) le = false; else return 1;
    var ifd = p + u32(d, p + 4, le); if (ifd + 2 > end) return 1;
    var n = u16(d, ifd, le);
    for (var i = 0; i < n; i++) {
      var e = ifd + 2 + i * 12; if (e + 12 > end) break;
      if (u16(d, e, le) === 0x0112) { var v = u16(d, e + 8, le); return v >= 1 && v <= 8 ? v : 1; }
    }
    return 1;
  };

  /* ---------- pixel containers ----------
     A raster is { w, h, ch, data } with ch = 1 (gray), 3 (RGB) or 4 (RGBA) and data a Uint8Array/Uint8ClampedArray of w*h*ch bytes. */
  I.raster = function (w, h, ch) { return { w: w, h: h, ch: ch, data: new Uint8Array(w * h * ch) }; };
  /* RGB/gray raster -> RGBA bytes (for canvas ImageData); copies only the rows asked for */
  I.toRGBA = function (r, y0, n, out) {
    y0 = y0 || 0; n = n === undefined ? r.h - y0 : n;
    var w = r.w, ch = r.ch, s = r.data, o = out || new Uint8ClampedArray(w * n * 4), i, j, x, y;
    for (y = 0; y < n; y++) {
      i = (y0 + y) * w * ch; j = y * w * 4;
      if (ch === 4) { for (x = 0; x < w * 4; x++) o[j + x] = s[i + x]; }
      else if (ch === 3) { for (x = 0; x < w; x++, i += 3, j += 4) { o[j] = s[i]; o[j + 1] = s[i + 1]; o[j + 2] = s[i + 2]; o[j + 3] = 255; } }
      else { for (x = 0; x < w; x++, i++, j += 4) { o[j] = o[j + 1] = o[j + 2] = s[i]; o[j + 3] = 255; } }
    }
    return o;
  };

  /* apply an EXIF orientation to a raster (returns a new raster; the same one for orientation 1) */
  I.orient = function (r, o) {
    if (!o || o === 1) return r;
    var w = r.w, h = r.h, ch = r.ch, s = r.data, sw = o >= 5, W = sw ? h : w, H = sw ? w : h, d = new Uint8Array(W * H * ch), x, y, k, dx, dy, si, di;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      switch (o) {
        case 2: dx = w - 1 - x; dy = y; break; case 3: dx = w - 1 - x; dy = h - 1 - y; break; case 4: dx = x; dy = h - 1 - y; break;
        case 5: dx = y; dy = x; break; case 6: dx = h - 1 - y; dy = x; break; case 7: dx = h - 1 - y; dy = w - 1 - x; break; default: dx = y; dy = w - 1 - x;
      }
      si = (y * w + x) * ch; di = (dy * W + dx) * ch; for (k = 0; k < ch; k++) d[di + k] = s[si + k];
    }
    return { w: W, h: H, ch: ch, data: d };
  };

  /* ---------- resampler ----------
     Separable resizing with a choice of filters. Rows go in one at a time and finished rows come out as soon as they are complete, so a very
     tall picture is never held in memory: only the rows that the filter still needs. Filters: "box" (area average: exact for shrinking),
     "triangle", "cubic" (Catmull-Rom), "lanczos" (Lanczos 3). When shrinking, the filter is stretched by the scale factor, as usual. */
  var FILTERS = {
    box: { s: 0.5, f: function (x) { return x >= -0.5 && x < 0.5 ? 1 : 0; } },
    triangle: { s: 1, f: function (x) { x = Math.abs(x); return x < 1 ? 1 - x : 0; } },
    cubic: { s: 2, f: function (x) { x = Math.abs(x); return x < 1 ? 1.5 * x * x * x - 2.5 * x * x + 1 : x < 2 ? -0.5 * x * x * x + 2.5 * x * x - 4 * x + 2 : 0; } },
    lanczos: { s: 3, f: function (x) { x = Math.abs(x); if (x < 1e-9) return 1; if (x >= 3) return 0; var p = Math.PI * x; return 3 * Math.sin(p) * Math.sin(p / 3) / (p * p); } }
  };
  /* for every output position: first source index and weights */
  function weights(src, dst, name) {
    var F = FILTERS[name] || FILTERS.lanczos, scale = src / dst, fs = Math.max(1, scale), support = F.s * fs, out = new Array(dst), i, j;
    for (i = 0; i < dst; i++) {
      var c = (i + 0.5) * scale, lo = Math.max(0, Math.floor(c - support + 0.5)), hi = Math.min(src, Math.ceil(c + support - 0.5)), w = [], sum = 0;
      if (name === "box" && scale <= 1) { lo = Math.max(0, Math.min(src - 1, Math.floor(c))); hi = lo + 1; }
      for (j = lo; j < hi; j++) { var v = name === "box" ? boxCover(j, c, scale) : F.f((j + 0.5 - c) / fs); w.push(v); sum += v; }
      if (!(sum > 0)) { lo = Math.max(0, Math.min(src - 1, Math.floor(c))); w = [1]; sum = 1; hi = lo + 1; }
      for (j = 0; j < w.length; j++) w[j] /= sum;
      out[i] = { lo: lo, w: Float32Array.from(w) };
    }
    return out;
  }
  function boxCover(j, c, scale) { var a = Math.max(j, c - scale / 2), b = Math.min(j + 1, c + scale / 2); return Math.max(0, b - a); }
  /* new Resizer(srcW, srcH, dstW, dstH, ch, filter) ; .push(rowBytes) -> calls onRow(y, bytes) ; also .run(raster) */
  function Resizer(sw, sh, dw, dh, ch, filter, onRow) {
    this.sw = sw; this.sh = sh; this.dw = dw; this.dh = dh; this.ch = ch; this.onRow = onRow;
    this.ident = sw === dw && sh === dh; this.hident = sw === dw;
    this.hx = this.hident ? null : weights(sw, dw, filter); this.vy = sh === dh ? null : weights(sh, dh, filter);
    this.y = 0; this.next = 0; this.acc = {}; this.tmp = new Float32Array(dw * ch);
    /* the last source row each output row needs, to know when it is complete */
    this.last = new Int32Array(dh); for (var i = 0; i < dh; i++) this.last[i] = this.vy ? this.vy[i].lo + this.vy[i].w.length - 1 : i;
    this.first = 0; /* first output row that still needs rows */
    this.outRow = new Uint8Array(dw * ch);
  }
  Resizer.prototype.push = function (row) {
    var sw = this.sw, dw = this.dw, ch = this.ch, hx = this.hx, t = this.tmp, x, k, c, e, v, i, y = this.y++;
    if (this.ident) { this.onRow(y, row); return; }
    /* horizontal pass into tmp (float) */
    if (this.hident) { for (i = 0; i < dw * ch; i++) t[i] = row[i]; }
    else if (ch === 3) {
      for (x = 0; x < dw; x++) { e = hx[x]; var r = 0, g = 0, b = 0, p = e.lo * 3, w = e.w, n = w.length; for (k = 0; k < n; k++, p += 3) { v = w[k]; r += row[p] * v; g += row[p + 1] * v; b += row[p + 2] * v; } t[x * 3] = r; t[x * 3 + 1] = g; t[x * 3 + 2] = b; }
    } else {
      for (x = 0; x < dw; x++) { e = hx[x]; for (c = 0; c < ch; c++) { var s = 0, q = e.lo * ch + c; for (k = 0; k < e.w.length; k++, q += ch) s += row[q] * e.w[k]; t[x * ch + c] = s; } }
    }
    /* vertical: add into the accumulators of every output row that uses this source row */
    var vy = this.vy, dh = this.dh, o = this.first, n2 = dw * ch;
    if (!vy) { for (i = 0; i < n2; i++) { v = t[i] + 0.5; this.outRow[i] = v < 0 ? 0 : v > 255 ? 255 : v | 0; } this.first = y + 1; this.onRow(y, this.outRow); return; }
    for (; o < dh; o++) {
      var V = vy[o]; if (V.lo > y) break;
      if (y >= V.lo && y < V.lo + V.w.length) {
        var a = this.acc[o]; if (!a) a = this.acc[o] = new Float32Array(n2);
        var wv = V.w[y - V.lo]; for (i = 0; i < n2; i++) a[i] += t[i] * wv;
      }
    }
    /* finish the output rows that are complete */
    while (this.first < dh && this.last[this.first] <= y) {
      var f = this.first, A = this.acc[f], out = this.outRow;
      if (!A) A = new Float32Array(n2);
      for (i = 0; i < n2; i++) { v = A[i] + 0.5; out[i] = v < 0 ? 0 : v > 255 ? 255 : v | 0; }
      delete this.acc[f]; this.first++; this.onRow(f, out);
    }
  };
  I.Resizer = Resizer;
  /* whole raster in, whole raster out (for pictures that are small enough to hold) */
  I.resize = function (r, dw, dh, filter) {
    if (r.w === dw && r.h === dh) return r;
    var out = I.raster(dw, dh, r.ch), rs = new Resizer(r.w, r.h, dw, dh, r.ch, filter || "lanczos", function (y, row) { out.data.set(row, y * dw * r.ch); }), y, rl = r.w * r.ch;
    for (y = 0; y < r.h; y++) rs.push(r.data.subarray(y * rl, (y + 1) * rl));
    return out;
  };
  /* size that fits inside max (longest side) without enlarging */
  I.fit = function (w, h, max) { var m = Math.max(w, h); if (!(max > 0) || m <= max) return [w, h]; var k = max / m; return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; };

  if (typeof module !== "undefined" && module.exports) module.exports = I;
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
