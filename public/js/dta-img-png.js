/* DTAimg PNG codec (original code). Decoder: every PNG there is (grey, RGB, palette, grey+alpha, RGBA; 1, 2, 4, 8, 16 bits; transparency; Adam7
   interlacing; ICC profile). Rows come out one at a time, as 8-bit grey (1 channel), RGB (3) or RGBA (4), while the file is read in pieces and
   inflated by the browser's own DecompressionStream: only a row or two is held, so a 100 megapixel PNG needs no more memory than a small one
   (an interlaced PNG needs the whole picture, which the caller can refuse with maxPixels). Encoder: rows go in one at a time, are filtered (the usual
   "smallest sum" choice per row) and deflated by CompressionStream, and come out as PNG chunks. Needs dta-img.js. */
(function (root) {
  "use strict";
  var I = root.DTAimg, err = I.error;
  function bad(m) { return err("png", m); }
  function supported() { return typeof root.DecompressionStream === "function" && typeof root.CompressionStream === "function"; }
  function u32(d, p) { return ((d[p] << 24) | (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3]) >>> 0; }
  function tag(d, p) { return String.fromCharCode(d[p], d[p + 1], d[p + 2], d[p + 3]); }

  /* a Blob, ArrayBuffer or Uint8Array read in pieces */
  function bytesOf(src) {
    if (src instanceof Uint8Array) return { size: src.length, read: function (o, n) { return Promise.resolve(src.subarray(o, Math.min(src.length, o + n))); } };
    if (src instanceof ArrayBuffer) return bytesOf(new Uint8Array(src));
    if (typeof Blob !== "undefined" && src instanceof Blob) return { size: src.size, read: function (o, n) { return src.slice(o, Math.min(src.size, o + n)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); } };
    throw err("input", "expected a Blob, ArrayBuffer or Uint8Array");
  }
  var NS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  function inflateSmall(data) { /* a zlib stream that fits in memory */
    var ds = new root.DecompressionStream("deflate"), w = ds.writable.getWriter(), r = ds.readable.getReader(), parts = [], n = 0;
    w.write(data).then(function () { return w.close(); }).catch(function () { /* the reader sees the error */ });
    return (async function () { for (;;) { var x = await r.read(); if (x.done) break; parts.push(x.value); n += x.value.length; if (n > 64 << 20) throw bad("profile too large"); } var o = new Uint8Array(n), k = 0; parts.forEach(function (p) { o.set(p, k); k += p.length; }); return o; })();
  }
  /* IHDR and the chunks before the first IDAT */
  async function readHead(bs, wantProfile) {
    var sig = await bs.read(0, 8), i, h = null, plte = null, trns = null, icc = null, off = 8, first = -1;
    if (sig.length < 8) throw bad("not a PNG file");
    var S = [137, 80, 78, 71, 13, 10, 26, 10]; for (i = 0; i < 8; i++) if (sig[i] !== S[i]) throw bad("not a PNG file");
    while (off + 8 <= bs.size) {
      var ch = await bs.read(off, 8), len = u32(ch, 0), type = tag(ch, 4), body;
      if (type === "IDAT") { first = off; break; }
      if (type === "IEND") break;
      if (type === "IHDR" || type === "PLTE" || type === "tRNS" || type === "iCCP") {
        if (len > 16 << 20) throw bad("chunk too large");
        body = await bs.read(off + 8, len);
        if (type === "IHDR") {
          if (len < 13) throw bad("bad header");
          h = { w: u32(body, 0), h: u32(body, 4), depth: body[8], type: body[9], interlace: body[12] };
          var okd = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }[h.type];
          if (!okd || okd.indexOf(h.depth) < 0 || body[10] !== 0 || body[11] !== 0 || h.interlace > 1) throw bad("unusual PNG header");
          if (!h.w || !h.h || h.w > 0x7FFFFFFF || h.h > 0x7FFFFFFF) throw bad("bad picture size");
        } else if (type === "PLTE") plte = body;
        else if (type === "tRNS") trns = body;
        else if (type === "iCCP" && wantProfile) {
          var z = 0; while (z < len && body[z] !== 0) z++;
          if (z + 2 < len && body[z + 1] === 0 && supported()) { try { icc = await inflateSmall(body.subarray(z + 2)); } catch (e) { icc = null; } }
        }
      }
      off += 12 + len;
    }
    if (!h) throw bad("no PNG header");
    var key = null, alpha = h.type === 4 || h.type === 6;
    if (h.type === 3 && !plte) throw bad("palette missing");
    if (trns && h.type === 0 && trns.length >= 2) { key = [(trns[0] << 8) | trns[1]]; alpha = true; }
    else if (trns && h.type === 2 && trns.length >= 6) { key = [(trns[0] << 8) | trns[1], (trns[2] << 8) | trns[3], (trns[4] << 8) | trns[5]]; alpha = true; }
    else if (trns && h.type === 3) alpha = true;
    h.plte = plte; h.trns = trns; h.key = key; h.icc = icc; h.first = first; h.alpha = alpha;
    h.ch = h.type === 3 ? (alpha ? 4 : 3) : (h.type === 0 || h.type === 2) ? (alpha ? 4 : (h.type === 0 ? 1 : 3)) : 4;
    h.samples = NS[h.type]; h.bits = h.samples * h.depth; h.bpp = Math.max(1, h.bits >> 3);
    return h;
  }
  /* size, colour type, whether it has transparency: from the first bytes only */
  async function probe(src) {
    var h = await readHead(bytesOf(src), false);
    return { type: "png", w: h.w, h: h.h, ch: h.ch, depth: h.depth, colorType: h.type, interlaced: !!h.interlace, alpha: h.alpha, orient: 1 };
  }

  /* ---- one row of raw samples -> 8-bit gray / RGB / RGBA ---- */
  function converter(h) {
    var w = h.w, d = h.depth, t = h.type, P = h.plte, T = h.trns, key = h.key, ch = h.ch, i, k;
    var scale = d < 8 ? 255 / ((1 << d) - 1) : 1;
    function samp(cur, x) { /* sample number x of a row (not for 16 bits) */
      if (d === 8) return cur[x];
      var bit = x * d; return (cur[bit >> 3] >> (8 - d - (bit & 7))) & ((1 << d) - 1);
    }
    if (t === 3) {
      var lut = new Uint8Array(256 * ch), n = Math.min(256, (P.length / 3) | 0);
      for (i = 0; i < n; i++) { lut[i * ch] = P[i * 3]; lut[i * ch + 1] = P[i * 3 + 1]; lut[i * ch + 2] = P[i * 3 + 2]; if (ch === 4) lut[i * ch + 3] = T && i < T.length ? T[i] : 255; }
      if (ch === 4) for (i = n; i < 256; i++) lut[i * 4 + 3] = 255;
      return function (cur, out) { for (var x = 0, o = 0; x < w; x++, o += ch) { var s = samp(cur, x) * ch; out[o] = lut[s]; out[o + 1] = lut[s + 1]; out[o + 2] = lut[s + 2]; if (ch === 4) out[o + 3] = lut[s + 3]; } };
    }
    if (d === 8 && !key && (t === 0 || t === 2 || t === 6)) return function (cur, out) { out.set(cur.subarray(0, w * ch)); };
    var hi = function (cur, p) { return cur[p]; }, v16 = function (cur, p) { return (((cur[p] << 8) | cur[p + 1]) * 255 + 32767) / 65535 | 0; };
    var rd = d === 16 ? v16 : hi;
    if (t === 0) { /* gray, 1..16 bits, maybe a transparent value */
      return function (cur, out) {
        for (var x = 0, o = 0; x < w; x++, o += ch) {
          var s, raw;
          if (d === 16) { raw = (cur[x * 2] << 8) | cur[x * 2 + 1]; s = (raw * 255 + 32767) / 65535 | 0; } else { raw = samp(cur, x); s = d === 8 ? raw : (raw * scale + 0.5) | 0; }
          if (ch === 1) out[o] = s; else { out[o] = s; out[o + 1] = s; out[o + 2] = s; out[o + 3] = key && raw === key[0] ? 0 : 255; }
        }
      };
    }
    if (t === 2) {
      return function (cur, out) {
        for (var x = 0, o = 0, p = 0; x < w; x++, o += ch) {
          if (d === 8) { out[o] = cur[p]; out[o + 1] = cur[p + 1]; out[o + 2] = cur[p + 2]; if (ch === 4) out[o + 3] = key && cur[p] === key[0] && cur[p + 1] === key[1] && cur[p + 2] === key[2] ? 0 : 255; p += 3; }
          else { out[o] = v16(cur, p); out[o + 1] = v16(cur, p + 2); out[o + 2] = v16(cur, p + 4); if (ch === 4) out[o + 3] = key && ((cur[p] << 8) | cur[p + 1]) === key[0] && ((cur[p + 2] << 8) | cur[p + 3]) === key[1] && ((cur[p + 4] << 8) | cur[p + 5]) === key[2] ? 0 : 255; p += 6; }
        }
      };
    }
    if (t === 4) return function (cur, out) { for (var x = 0, o = 0, p = 0, q = d === 16 ? 2 : 1; x < w; x++, o += 4, p += 2 * q) { var g = rd(cur, p); out[o] = g; out[o + 1] = g; out[o + 2] = g; out[o + 3] = rd(cur, p + q); } };
    /* t === 6, 16 bits */
    return function (cur, out) { for (var x = 0, o = 0, p = 0; x < w; x++, o += 4, p += 8) { out[o] = v16(cur, p); out[o + 1] = v16(cur, p + 2); out[o + 2] = v16(cur, p + 4); out[o + 3] = v16(cur, p + 6); } };
  }
  /* undo the filter of one row in place; prev is the finished row above (zeros for the first) */
  function unfilter(f, cur, prev, n, bpp) {
    var i, a, b, c, p, pa, pb, pc;
    if (f === 0) return;
    if (f === 1) { for (i = bpp; i < n; i++) cur[i] = (cur[i] + cur[i - bpp]) & 255; }
    else if (f === 2) { for (i = 0; i < n; i++) cur[i] = (cur[i] + prev[i]) & 255; }
    else if (f === 3) { for (i = 0; i < bpp && i < n; i++) cur[i] = (cur[i] + (prev[i] >> 1)) & 255; for (i = bpp; i < n; i++) cur[i] = (cur[i] + ((cur[i - bpp] + prev[i]) >> 1)) & 255; }
    else if (f === 4) {
      for (i = 0; i < bpp && i < n; i++) cur[i] = (cur[i] + prev[i]) & 255;
      for (i = bpp; i < n; i++) {
        a = cur[i - bpp]; b = prev[i]; c = prev[i - bpp]; p = a + b - c; pa = p > a ? p - a : a - p; pb = p > b ? p - b : b - p; pc = p > c ? p - c : c - p;
        cur[i] = (cur[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    } else throw bad("damaged data (bad filter)");
  }
  var ADAM = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

  function damaged(st) { if (st.error) return st.error; var e = bad("the PNG data is incomplete or damaged"); e.code = "damaged"; return e; }
  /* open(src, {maxPixels, partial}) -> Promise<source>: { w, h, ch, icc, orient: 1, read(n, out) -> Promise<rows>, cancel(), truncated }. Rows must be read from top to bottom.
     Damaged or cut-off data throws an error with code "damaged" - or, with partial: true, leaves the rest of the picture empty (truncated = true). */
  async function open(src, opt) {
    opt = opt || {};
    if (!supported()) throw err("unsupported", "this browser cannot inflate PNG data");
    var bs = bytesOf(src), h = await readHead(bs, true);
    if (h.first < 0) throw bad("no image data");
    if (opt.maxPixels && h.w * h.h > opt.maxPixels) { var e = err("toolarge", "the picture is too large to decode here"); e.w = h.w; e.h = h.h; throw e; }
    var ds = new root.DecompressionStream("deflate"), writer = ds.writable.getWriter(), reader = ds.readable.getReader(), st = { stop: false, error: null };
    async function rd(o, n) { try { return await bs.read(o, n); } catch (x) { st.error = x; throw x; } } /* only a failure to read the file itself is kept as an error; damaged zlib data shows up on the reading side */
    var feeder = (async function () {
      try {
        var o = h.first;
        while (!st.stop && o + 8 <= bs.size) {
          var hd = await rd(o, 8), len = u32(hd, 0);
          if (tag(hd, 4) !== "IDAT") break;
          var p = o + 8, end = Math.min(p + len, bs.size);
          while (p < end && !st.stop) { var piece = await rd(p, Math.min(end - p, 1 << 20)); if (!piece.length) break; await writer.write(piece); p += piece.length; }
          o = end + 4;
        }
        if (!st.stop) await writer.close();
      } catch (x) { try { await writer.abort(x); } catch (y) { /* ignore */ } }
    })();
    feeder.catch(function () { /* recorded in st.error */ });
    var q = [], qOff = 0, qLen = 0, ended = false, truncated = false;
    async function need(n) {
      while (qLen < n) {
        if (ended) return false;
        var r; try { r = await reader.read(); } catch (x) { ended = true; return false; }
        if (r.done) { ended = true; return false; }
        q.push(r.value); qLen += r.value.length;
      }
      return true;
    }
    function take(n, dst) {
      var o = 0, c, k;
      while (o < n) { c = q[0]; k = Math.min(c.length - qOff, n - o); dst.set(c.subarray(qOff, qOff + k), o); o += k; qOff += k; if (qOff === c.length) { q.shift(); qOff = 0; } }
      qLen -= n;
    }
    var w = h.w, ch = h.ch, conv = converter(h), rowBytes = (w * h.bits + 7) >> 3, bufs = [new Uint8Array(rowBytes + 1), new Uint8Array(rowBytes + 1)], flip = 0, y = 0, self;
    bufs[1].fill(0); bufs[0].fill(0);
    var full = null; /* interlaced: the whole picture */
    async function readRow(buf, prev, n) { /* one filtered row of n bytes into buf (with its filter byte), unfiltered; false at the end of the data */
      if (!(await need(n + 1))) return false;
      take(n + 1, buf); unfilter(buf[0], buf.subarray(1), prev.subarray(1), n, h.bpp); return true;
    }
    async function decodeAdam7() {
      full = new Uint8Array(w * h.h * ch);
      var pass, pr = new Uint8Array(w * ch), tmpH = Object.assign({}, h);
      for (pass = 0; pass < 7; pass++) {
        var a = ADAM[pass], pw = w > a[0] ? Math.ceil((w - a[0]) / a[2]) : 0, ph = h.h > a[1] ? Math.ceil((h.h - a[1]) / a[3]) : 0;
        if (!pw || !ph) continue;
        var rb = (pw * h.bits + 7) >> 3, b0 = new Uint8Array(rb + 1), b1 = new Uint8Array(rb + 1), cv = converter(Object.assign({}, h, { w: pw })), yy, xx, k, f = 0, sample;
        for (yy = 0; yy < ph; yy++) {
          var cur = f ? b1 : b0, prev = f ? b0 : b1;
          if (!(await readRow(cur, prev, rb))) { if (!opt.partial) throw damaged(st); truncated = true; return; }
          cv(cur.subarray(1), pr);
          for (xx = 0; xx < pw; xx++) { var dst = (((a[1] + yy * a[3]) * w) + a[0] + xx * a[2]) * ch; for (k = 0; k < ch; k++) full[dst + k] = pr[xx * ch + k]; }
          f ^= 1;
        }
      }
    }
    var decodedAll = false;
    self = {
      type: "png", w: w, h: h.h, ch: ch, depth: h.depth, alpha: h.alpha, interlaced: !!h.interlace, icc: h.icc, orient: 1, truncated: false,
      read: async function (n, out) {
        var r, cur, prev;
        if (st.error) throw st.error;
        if (h.interlace) {
          if (!decodedAll) { await decodeAdam7(); decodedAll = true; self.truncated = truncated; self.cancel(); }
          out.set(full.subarray(y * w * ch, (y + n) * w * ch)); y += n; return n;
        }
        for (r = 0; r < n; r++) {
          if (y >= h.h) { out.fill(0, r * w * ch, n * w * ch); break; }
          cur = bufs[flip]; prev = bufs[flip ^ 1];
          if (truncated || !(await readRow(cur, prev, rowBytes))) { if (!opt.partial) throw damaged(st); truncated = true; self.truncated = true; out.fill(0, r * w * ch, (r + 1) * w * ch); y++; continue; }
          conv(cur.subarray(1), out.subarray(r * w * ch, (r + 1) * w * ch)); flip ^= 1; y++;
        }
        if (y >= h.h) self.cancel();
        return n;
      },
      cancel: function () { st.stop = true; try { reader.cancel().catch(function () { /* ignore */ }); } catch (x) { /* ignore */ } try { writer.abort().catch(function () { /* ignore */ }); } catch (x2) { /* ignore */ } q = []; }
    };
    return self;
  }

  /* ================================================================================== encoder */
  function paeth(a, b, c) { var p = a + b - c, pa = p > a ? p - a : a - p, pb = p > b ? p - b : b - p, pc = p > c ? p - c : c - p; return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
  /* the filter with the smallest sum of absolute (signed) values, written into out after its type byte at o; returns the type.
     allowed is a bit mask of the filters to try (bit 0 = none ... bit 4 = Paeth). Each candidate is scored in loops of its own (the first bpp bytes,
     which have no pixel to the left, apart from the rest) and dropped as soon as its sum passes the best so far. */
  function filterRow(cur, prev, n, bpp, out, o, allowed) {
    var best = 0, bs = Infinity, i, v, a, b, c, s, p, pa, pb, pc, m = n < bpp ? n : bpp;
    if (allowed === 1) { out[o] = 0; out.set(cur.subarray(0, n), o + 1); return 0; }
    if (allowed & 1) { s = 0; for (i = 0; i < n; i++) { v = cur[i] << 24 >> 24; s += v < 0 ? -v : v; } bs = s; best = 0; }
    if (allowed & 2) { s = 0; for (i = 0; i < m; i++) { v = cur[i] << 24 >> 24; s += v < 0 ? -v : v; } for (i = bpp; i < n && s < bs; i++) { v = (cur[i] - cur[i - bpp]) << 24 >> 24; s += v < 0 ? -v : v; } if (s < bs) { bs = s; best = 1; } }
    if (allowed & 4) { s = 0; for (i = 0; i < n && s < bs; i++) { v = (cur[i] - prev[i]) << 24 >> 24; s += v < 0 ? -v : v; } if (s < bs) { bs = s; best = 2; } }
    if (allowed & 8) { s = 0; for (i = 0; i < m; i++) { v = (cur[i] - (prev[i] >> 1)) << 24 >> 24; s += v < 0 ? -v : v; } for (i = bpp; i < n && s < bs; i++) { v = (cur[i] - ((cur[i - bpp] + prev[i]) >> 1)) << 24 >> 24; s += v < 0 ? -v : v; } if (s < bs) { bs = s; best = 3; } }
    if (allowed & 16) {
      s = 0;
      for (i = 0; i < m; i++) { v = (cur[i] - prev[i]) << 24 >> 24; s += v < 0 ? -v : v; }
      for (i = bpp; i < n && s < bs; i++) {
        a = cur[i - bpp]; b = prev[i]; c = prev[i - bpp]; p = a + b - c; pa = p > a ? p - a : a - p; pb = p > b ? p - b : b - p; pc = p > c ? p - c : c - p;
        v = (cur[i] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) << 24 >> 24; s += v < 0 ? -v : v;
      }
      if (s < bs) { bs = s; best = 4; }
    }
    out[o] = best; o++;
    if (best === 0) out.set(cur.subarray(0, n), o);
    else if (best === 1) { for (i = 0; i < m; i++) out[o + i] = cur[i]; for (i = bpp; i < n; i++) out[o + i] = cur[i] - cur[i - bpp]; }
    else if (best === 2) { for (i = 0; i < n; i++) out[o + i] = cur[i] - prev[i]; }
    else if (best === 3) { for (i = 0; i < m; i++) out[o + i] = cur[i] - (prev[i] >> 1); for (i = bpp; i < n; i++) out[o + i] = cur[i] - ((cur[i - bpp] + prev[i]) >> 1); }
    else {
      for (i = 0; i < m; i++) out[o + i] = cur[i] - prev[i];
      for (i = bpp; i < n; i++) { a = cur[i - bpp]; b = prev[i]; c = prev[i - bpp]; p = a + b - c; pa = p > a ? p - a : a - p; pb = p > b ? p - b : b - p; pc = p > c ? p - c : c - p; out[o + i] = cur[i] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
    }
    return best;
  }
  function chunk(type, data) {
    var n = data.length, o = new Uint8Array(12 + n), i;
    o[0] = n >>> 24; o[1] = n >>> 16; o[2] = n >>> 8; o[3] = n;
    for (i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i);
    o.set(data, 8);
    var c = I.crc32(o, 4, 8 + n); o[8 + n] = c >>> 24; o[9 + n] = c >>> 16; o[10 + n] = c >>> 8; o[11 + n] = c;
    return o;
  }
  /* new Encoder(w, h, ch, { icc, filters: bit mask of 0..4 (default all) }) ; await push(rows, n) ... ; await finish() -> { parts, size } */
  function Encoder(w, h, ch, opt) {
    opt = opt || {};
    if (!supported()) throw err("unsupported", "this browser cannot deflate PNG data");
    if (!(ch === 1 || ch === 3 || ch === 4)) throw err("png", "PNG rows must be gray, RGB or RGBA");
    this.w = w; this.h = h; this.ch = ch; this.rowBytes = w * ch; this.bpp = ch; this.y = 0;
    this.allowed = opt.filters === undefined ? 31 : opt.filters;
    this.prev = new Uint8Array(this.rowBytes); this.cur = new Uint8Array(this.rowBytes);
    this.batch = new Uint8Array(Math.max(this.rowBytes + 1, 1 << 18)); this.bn = 0;
    this.parts = []; this.size = 0; this.pend = []; this.pendN = 0; this.failed = null;
    var self = this, ih = new Uint8Array(13), sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    ih[0] = w >>> 24; ih[1] = w >>> 16; ih[2] = w >>> 8; ih[3] = w; ih[4] = h >>> 24; ih[5] = h >>> 16; ih[6] = h >>> 8; ih[7] = h; ih[8] = 8; ih[9] = ch === 1 ? 0 : ch === 3 ? 2 : 6;
    this.add(sig); this.add(chunk("IHDR", ih));
    this.iccDone = Promise.resolve();
    if (opt.icc && opt.icc.length) {
      var name = new Uint8Array([0x49, 0x43, 0x43, 0, 0]); /* "ICC", end of name, method 0 */
      this.iccDone = (async function () {
        var cs = new root.CompressionStream("deflate"), wr = cs.writable.getWriter(), rd = cs.readable.getReader(), bits = [], n = 0;
        wr.write(opt.icc).then(function () { return wr.close(); }).catch(function () { /* seen by the reader */ });
        for (;;) { var x = await rd.read(); if (x.done) break; bits.push(x.value); n += x.value.length; }
        var body = new Uint8Array(name.length + n); body.set(name); var k = name.length; bits.forEach(function (b) { body.set(b, k); k += b.length; });
        self.iccChunk = chunk("iCCP", body);
      })();
    }
    this.cs = new root.CompressionStream("deflate"); this.wr = this.cs.writable.getWriter(); var rd2 = this.cs.readable.getReader();
    this.reading = (async function () {
      try { for (;;) { var x = await rd2.read(); if (x.done) break; self.pend.push(x.value); self.pendN += x.value.length; if (self.pendN >= 1 << 17) self.flushIdat(); } self.flushIdat(); }
      catch (e) { self.failed = e; }
    })();
  }
  Encoder.prototype.add = function (u8) { this.parts.push(u8); this.size += u8.length; };
  Encoder.prototype.flushIdat = function () {
    if (!this.pendN) return;
    var o = new Uint8Array(this.pendN), k = 0; this.pend.forEach(function (p) { o.set(p, k); k += p.length; }); this.pend = []; this.pendN = 0;
    if (this.idatStarted === undefined) { this.idatStarted = true; if (this.iccChunk) { /* the profile goes before the first IDAT */ } }
    this.add(chunk("IDAT", o));
  };
  Encoder.prototype.push = async function (rows, n) {
    var rb = this.rowBytes, r, tmp;
    if (this.failed) throw this.failed;
    for (r = 0; r < n; r++) {
      if (this.y >= this.h) throw err("png", "more rows than the picture has");
      this.cur.set(rows.subarray(r * rb, (r + 1) * rb));
      filterRow(this.cur, this.prev, rb, this.bpp, this.batch, this.bn, this.allowed); this.bn += rb + 1;
      tmp = this.prev; this.prev = this.cur; this.cur = tmp; this.y++;
      if (this.bn + rb + 1 > this.batch.length) { var chunkOut = this.batch.slice(0, this.bn); this.bn = 0; await this.wr.write(chunkOut); if (this.failed) throw this.failed; }
    }
  };
  Encoder.prototype.finish = async function () {
    if (this.y !== this.h) throw err("png", "fewer rows than the picture has");
    if (this.bn) { var last = this.batch.slice(0, this.bn); this.bn = 0; await this.wr.write(last); }
    await this.wr.close(); await this.reading; await this.iccDone;
    if (this.failed) throw this.failed;
    if (this.iccChunk) { this.parts.splice(2, 0, this.iccChunk); this.size += this.iccChunk.length; } /* after IHDR, before the first IDAT */
    this.add(chunk("IEND", new Uint8Array(0)));
    return { parts: this.parts, size: this.size };
  };
  /* a raster in memory -> PNG */
  async function encode(r, opt) {
    opt = opt || {}; var e = new Encoder(r.w, r.h, r.ch, opt), band = 32, rl = r.w * r.ch, y;
    for (y = 0; y < r.h; y += band) { var n = Math.min(band, r.h - y); await e.push(r.data.subarray(y * rl, (y + n) * rl), n); if (opt.onProgress) opt.onProgress((y + n) / r.h); if (opt.cancelled && opt.cancelled()) throw err("cancelled", "cancelled"); }
    return e.finish();
  }
  I.png = { supported: supported, probe: probe, open: open, Encoder: Encoder, encode: encode };
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
