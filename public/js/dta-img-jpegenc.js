/* DTAimg JPEG encoder (original code): baseline JPEG, 8-bit, grayscale or YCbCr (4:2:0, 4:2:2 or 4:4:4), standard or optimised Huffman tables,
   ICC profile and EXIF orientation written to the file. The standard tables and the quality scale are those of the JPEG standard (Annex K).
   Two ways to use it, both taking the picture as rows of bytes (RGB or gray) a few at a time:
     - streaming: new DTAimg.JpegCoder(w, h, ch, { stream: { quality, onData(chunk), icc, orient } }); feed(rows, n) ...; finish()
       Memory is a few MCU rows, whatever the size of the picture (so no optimised tables: they need two passes).
     - cached:    new DTAimg.JpegCoder(w, h, ch, { sub }); feed(rows, n) ...; finish(); then encode(quality, { optimize, icc, orient }) as often as wanted
       (the transform is done once and kept, so searching for the quality that gives a wanted file size is quick). Needs about 3 bytes per pixel.
   DTAimg.encodeJpeg(raster, opt) and DTAimg.fitJpeg(raster, maxBytes, opt) wrap the cached way for a picture that is in memory. Needs dta-img.js, dta-img-jpeg.js. */
(function (root) {
  "use strict";
  var I = root.DTAimg, err = I.error, ZZ = I.jpeg.ZZ;

  /* ---- tables of the standard (Annex K), natural order for quantisation ---- */
  var QL = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
  var QC = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99]; while (QC.length < 64) QC.push(99);
  var HT = {
    dcl: { bits: [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], vals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
    dcc: { bits: [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], vals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
    acl: { bits: [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125], vals: [1, 2, 3, 0, 4, 17, 5, 18, 33, 49, 65, 6, 19, 81, 97, 7, 34, 113, 20, 50, 129, 145, 161, 8, 35, 66, 177, 193, 21, 82, 209, 240, 36, 51, 98, 114, 130, 9, 10, 22, 23, 24, 25, 26, 37, 38, 39, 40, 41, 42, 52, 53, 54, 55, 56, 57, 58, 67, 68, 69, 70, 71, 72, 73, 74, 83, 84, 85, 86, 87, 88, 89, 90, 99, 100, 101, 102, 103, 104, 105, 106, 115, 116, 117, 118, 119, 120, 121, 122, 131, 132, 133, 134, 135, 136, 137, 138, 146, 147, 148, 149, 150, 151, 152, 153, 154, 162, 163, 164, 165, 166, 167, 168, 169, 170, 178, 179, 180, 181, 182, 183, 184, 185, 186, 194, 195, 196, 197, 198, 199, 200, 201, 202, 210, 211, 212, 213, 214, 215, 216, 217, 218, 225, 226, 227, 228, 229, 230, 231, 232, 233, 234, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250] },
    acc: { bits: [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119], vals: [0, 1, 2, 3, 17, 4, 5, 33, 49, 6, 18, 65, 81, 7, 97, 113, 19, 34, 50, 129, 8, 20, 66, 145, 161, 177, 193, 9, 35, 51, 82, 240, 21, 98, 114, 209, 10, 22, 36, 52, 225, 37, 241, 23, 24, 25, 26, 38, 39, 40, 41, 42, 53, 54, 55, 56, 57, 58, 67, 68, 69, 70, 71, 72, 73, 74, 83, 84, 85, 86, 87, 88, 89, 90, 99, 100, 101, 102, 103, 104, 105, 106, 115, 116, 117, 118, 119, 120, 121, 122, 130, 131, 132, 133, 134, 135, 136, 137, 138, 146, 147, 148, 149, 150, 151, 152, 153, 154, 162, 163, 164, 165, 166, 167, 168, 169, 170, 178, 179, 180, 181, 182, 183, 184, 185, 186, 194, 195, 196, 197, 198, 199, 200, 201, 202, 210, 211, 212, 213, 214, 215, 216, 217, 218, 226, 227, 228, 229, 230, 231, 232, 233, 234, 242, 243, 244, 245, 246, 247, 248, 249, 250] }
  };
  /* quantisation table for a quality 1..100 (the usual scale: 50 = the tables of the standard, 100 = all ones) */
  function quantTable(base, quality) {
    var q = Math.max(1, Math.min(100, Math.round(quality))), sc = q < 50 ? Math.floor(5000 / q) : 200 - q * 2, t = new Int32Array(64), i, v;
    for (i = 0; i < 64; i++) { v = Math.floor((base[i] * sc + 50) / 100); t[i] = v < 1 ? 1 : v > 255 ? 255 : v; }
    return t;
  }
  function huffCodes(bits, vals) {
    var code = 0, k = 0, co = new Uint16Array(256), si = new Uint8Array(256), len, i;
    for (len = 1; len <= 16; len++) { for (i = 0; i < bits[len - 1]; i++, k++) { co[vals[k]] = code++; si[vals[k]] = len; } code <<= 1; }
    return { code: co, size: si, bits: bits, vals: vals };
  }
  /* optimal Huffman table from symbol counts (the procedure of the standard, Annex K.2: codes of at most 16 bits, no code of all ones) */
  function optimalTable(freqIn) {
    var freq = new Float64Array(257), codesize = new Int32Array(257), others = new Int32Array(257).fill(-1), bits = new Int32Array(34), i, j, c1, c2, v, best;
    for (i = 0; i < 256; i++) freq[i] = freqIn[i]; freq[256] = 1;
    for (;;) {
      c1 = -1; v = Infinity; for (i = 0; i <= 256; i++) if (freq[i] > 0 && freq[i] <= v) { v = freq[i]; c1 = i; }
      c2 = -1; v = Infinity; for (i = 0; i <= 256; i++) if (freq[i] > 0 && freq[i] <= v && i !== c1) { v = freq[i]; c2 = i; }
      if (c2 < 0) break;
      freq[c1] += freq[c2]; freq[c2] = 0;
      codesize[c1]++; while (others[c1] >= 0) { c1 = others[c1]; codesize[c1]++; }
      others[c1] = c2;
      codesize[c2]++; while (others[c2] >= 0) { c2 = others[c2]; codesize[c2]++; }
    }
    for (i = 0; i <= 256; i++) if (codesize[i]) { if (codesize[i] > 32) throw err("jpeg", "Huffman code too long"); bits[codesize[i]]++; }
    for (i = 32; i > 16; i--) while (bits[i] > 0) { j = i - 2; while (bits[j] === 0) j--; bits[i] -= 2; bits[i - 1]++; bits[j + 1] += 2; bits[j]--; }
    for (i = 16; bits[i] === 0; i--); bits[i]--; /* the reserved symbol 256 took the longest code */
    var b16 = [], vals = [];
    for (i = 1; i <= 16; i++) b16.push(bits[i]);
    for (i = 1; i <= 32; i++) for (j = 0; j < 256; j++) if (codesize[j] === i) vals.push(j);
    return { bits: b16, vals: vals };
  }

  /* ---- forward DCT (the standard integer transform, 13-bit constants): in place on 64 level-shifted samples; results are 8 times the true DCT ---- */
  function fdct(d) {
    var i, t0, t1, t2, t3, t4, t5, t6, t7, t10, t11, t12, t13, z1, z2, z3, z4, z5;
    for (i = 0; i < 64; i += 8) {
      t0 = d[i] + d[i + 7]; t7 = d[i] - d[i + 7]; t1 = d[i + 1] + d[i + 6]; t6 = d[i + 1] - d[i + 6]; t2 = d[i + 2] + d[i + 5]; t5 = d[i + 2] - d[i + 5]; t3 = d[i + 3] + d[i + 4]; t4 = d[i + 3] - d[i + 4];
      t10 = t0 + t3; t13 = t0 - t3; t11 = t1 + t2; t12 = t1 - t2;
      d[i] = (t10 + t11) << 2; d[i + 4] = (t10 - t11) << 2;
      z1 = (t12 + t13) * 4433;
      d[i + 2] = (z1 + t13 * 6270 + 1024) >> 11; d[i + 6] = (z1 + t12 * -15137 + 1024) >> 11;
      z1 = t4 + t7; z2 = t5 + t6; z3 = t4 + t6; z4 = t5 + t7; z5 = (z3 + z4) * 9633;
      t4 *= 2446; t5 *= 16819; t6 *= 25172; t7 *= 12299; z1 *= -7373; z2 *= -20995; z3 *= -16069; z4 *= -3196; z3 += z5; z4 += z5;
      d[i + 7] = (t4 + z1 + z3 + 1024) >> 11; d[i + 5] = (t5 + z2 + z4 + 1024) >> 11; d[i + 3] = (t6 + z2 + z3 + 1024) >> 11; d[i + 1] = (t7 + z1 + z4 + 1024) >> 11;
    }
    for (i = 0; i < 8; i++) {
      t0 = d[i] + d[i + 56]; t7 = d[i] - d[i + 56]; t1 = d[i + 8] + d[i + 48]; t6 = d[i + 8] - d[i + 48]; t2 = d[i + 16] + d[i + 40]; t5 = d[i + 16] - d[i + 40]; t3 = d[i + 24] + d[i + 32]; t4 = d[i + 24] - d[i + 32];
      t10 = t0 + t3; t13 = t0 - t3; t11 = t1 + t2; t12 = t1 - t2;
      d[i] = (t10 + t11 + 2) >> 2; d[i + 32] = (t10 - t11 + 2) >> 2;
      z1 = (t12 + t13) * 4433;
      d[i + 16] = (z1 + t13 * 6270 + 16384) >> 15; d[i + 48] = (z1 + t12 * -15137 + 16384) >> 15;
      z1 = t4 + t7; z2 = t5 + t6; z3 = t4 + t6; z4 = t5 + t7; z5 = (z3 + z4) * 9633;
      t4 *= 2446; t5 *= 16819; t6 *= 25172; t7 *= 12299; z1 *= -7373; z2 *= -20995; z3 *= -16069; z4 *= -3196; z3 += z5; z4 += z5;
      d[i + 56] = (t4 + z1 + z3 + 16384) >> 15; d[i + 40] = (t5 + z2 + z4 + 16384) >> 15; d[i + 24] = (t6 + z2 + z3 + 16384) >> 15; d[i + 8] = (t7 + z1 + z4 + 16384) >> 15;
    }
  }
  /* RGB -> YCbCr tables (16-bit fixed point, rounded like the usual reference implementation) */
  var CT = null;
  function colorTables() {
    if (CT) return CT;
    var t = new Int32Array(2048), i, half = 1 << 15, off = (128 << 16) + half - 1;
    for (i = 0; i < 256; i++) {
      t[i] = 19595 * i; t[i + 256] = 38470 * i; t[i + 512] = 7471 * i + half;
      t[i + 768] = -11059 * i; t[i + 1024] = -21709 * i; t[i + 1280] = 32768 * i + off;
      t[i + 1536] = -27439 * i; t[i + 1792] = -5329 * i;
    }
    return (CT = t);
  }

  /* ---- bit writer ---- */
  function Emitter(sink, size) { this.buf = new Uint8Array(size || 65536); this.n = 0; this.acc = 0; this.cnt = 0; this.sink = sink; this.total = 0; }
  Emitter.prototype.flush = function () { if (this.n) { this.total += this.n; this.sink(this.buf.slice(0, this.n)); this.n = 0; } };
  Emitter.prototype.raw = function (a) { for (var i = 0; i < a.length; i++) { if (this.n >= this.buf.length - 4) this.flush(); this.buf[this.n++] = a[i]; } };
  Emitter.prototype.put = function (code, len) { /* len <= 16, code < 2^len */
    this.acc = (this.acc << len) | code; this.cnt += len;
    while (this.cnt >= 8) {
      var b = (this.acc >>> (this.cnt - 8)) & 255; this.cnt -= 8; this.buf[this.n++] = b;
      if (b === 255) this.buf[this.n++] = 0;
      if (this.n >= this.buf.length - 4) this.flush();
    }
  };
  Emitter.prototype.align = function () { if (this.cnt > 0) this.put((1 << (8 - this.cnt)) - 1, 8 - this.cnt); };

  /* quantise 64 transformed values (natural order, 8 x real) into zigzag order */
  function quantize(d, qd, out) {
    var i, z, x, q;
    for (i = 0; i < 64; i++) {
      z = ZZ[i]; x = d[z]; q = qd[z];
      if (x < 0) { x = -x + (q >> 1); out[i] = -((x / q) | 0); } else out[i] = ((x + (q >> 1)) / q) | 0;
    }
  }
  function catOf(a) { return a ? 32 - Math.clz32(a) : 0; }
  function encodeBlock(em, zz, pred, dc, ac) {
    var d = zz[0] - pred, a = d < 0 ? -d : d, nb = catOf(a), k, r = 0, v, sym;
    em.put(dc.code[nb], dc.size[nb]); if (nb) em.put(d < 0 ? (d - 1) & ((1 << nb) - 1) : d, nb);
    for (k = 1; k < 64; k++) {
      v = zz[k]; if (v === 0) { r++; continue; }
      while (r > 15) { em.put(ac.code[0xF0], ac.size[0xF0]); r -= 16; }
      a = v < 0 ? -v : v; nb = catOf(a); sym = (r << 4) | nb;
      em.put(ac.code[sym], ac.size[sym]); em.put(v < 0 ? (v - 1) & ((1 << nb) - 1) : v, nb); r = 0;
    }
    if (r > 0) em.put(ac.code[0], ac.size[0]);
  }
  function countBlock(zz, pred, dcf, acf) {
    var d = zz[0] - pred, a = d < 0 ? -d : d, k, r = 0, v;
    dcf[catOf(a)]++;
    for (k = 1; k < 64; k++) {
      v = zz[k]; if (v === 0) { r++; continue; }
      while (r > 15) { acf[0xF0]++; r -= 16; }
      acf[(r << 4) | catOf(v < 0 ? -v : v)]++; r = 0;
    }
    if (r > 0) acf[0]++;
  }

  /* ---- file headers ---- */
  function segment(em, marker, body) { em.raw([0xFF, marker, (body.length + 2) >> 8, (body.length + 2) & 255]); em.raw(body); }
  function exifOrientation(o) { return [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 0x2A, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]; }
  function writeHeaders(em, f, qts, tabs, icc, orient) {
    em.raw([0xFF, 0xD8]);
    segment(em, 0xE0, [0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
    if (orient > 1 && orient <= 8) segment(em, 0xE1, exifOrientation(orient));
    if (icc && icc.length) {
      var n = Math.ceil(icc.length / 65519), i;
      for (i = 0; i < n; i++) { var part = icc.subarray(i * 65519, (i + 1) * 65519), b = new Uint8Array(14 + part.length); b.set([0x49, 0x43, 0x43, 0x5F, 0x50, 0x52, 0x4F, 0x46, 0x49, 0x4C, 0x45, 0, i + 1, n]); b.set(part, 14); segment(em, 0xE2, b); }
    }
    qts.forEach(function (q, t) { var b = new Uint8Array(65); b[0] = t; for (var i = 0; i < 64; i++) b[1 + i] = q[ZZ[i]]; segment(em, 0xDB, b); });
    var sof = [8, f.h >> 8, f.h & 255, f.w >> 8, f.w & 255, f.comps.length];
    f.comps.forEach(function (c) { sof.push(c.id, (c.h << 4) | c.v, c.tq); });
    segment(em, 0xC0, sof);
    tabs.forEach(function (t) { var b = [t.cls * 16 + t.id].concat(t.h.bits, t.h.vals); segment(em, 0xC4, b); });
    var sos = [f.comps.length]; f.comps.forEach(function (c) { sos.push(c.id, (c.td << 4) | c.ta); }); sos.push(0, 63, 0);
    segment(em, 0xDA, sos);
  }

  /* ---- the coder ---- */
  function Coder(w, h, ch, opt) {
    opt = opt || {};
    if (!(w >= 1 && h >= 1 && w <= 65535 && h <= 65535)) throw err("jpeg", "JPEG pictures are at most 65535 pixels wide or high");
    if (ch !== 1 && ch !== 3) throw err("jpeg", "the encoder takes gray or RGB rows");
    this.w = w; this.h = h; this.ch = ch;
    var sub = ch === 1 ? "444" : (opt.sub || "420"), Hm = sub === "444" ? 1 : 2, Vm = sub === "420" ? 2 : 1, self = this;
    this.sub = sub; this.Hm = Hm; this.Vm = Vm;
    this.comps = ch === 1 ? [{ id: 1, h: 1, v: 1, tq: 0, td: 0, ta: 0 }] : [{ id: 1, h: Hm, v: Vm, tq: 0, td: 0, ta: 0 }, { id: 2, h: 1, v: 1, tq: 1, td: 1, ta: 1 }, { id: 3, h: 1, v: 1, tq: 1, td: 1, ta: 1 }];
    this.padW = Math.ceil(w / (8 * Hm)) * 8 * Hm; this.mcusX = this.padW / (8 * Hm); this.mcusY = Math.ceil(h / (8 * Vm));
    this.comps.forEach(function (c) { c.wib = Math.ceil(Math.ceil(w * c.h / Hm) / 8); c.hib = Math.ceil(Math.ceil(h * c.v / Vm) / 8); c.cw = self.padW * c.h / Hm; });
    var rows = 8 * Vm; this.rowsPer = rows; this.ry = 0; this.mrow = 0; this.done = false;
    this.P = [new Uint8Array(this.padW * rows)]; if (ch === 3) { this.P.push(new Uint8Array(this.padW * rows), new Uint8Array(this.padW * rows)); }
    this.D = []; if (ch === 3) { this.D.push(new Uint8Array(this.comps[0].cw * 8 * Vm), new Uint8Array(this.comps[1].cw * 8), new Uint8Array(this.comps[2].cw * 8)); } else this.D.push(null);
    this.blk = new Int32Array(64); this.zz = new Int32Array(64);
    this.stream = opt.stream || null; this.cache = null;
    if (this.stream) {
      var s = this.stream; this.qts = [quantTable(QL, s.quality)]; if (ch === 3) this.qts.push(quantTable(QC, s.quality));
      this.qd = this.qts.map(function (q) { var d = new Int32Array(64); for (var i = 0; i < 64; i++) d[i] = q[i] * 8; return d; });
      this.em = new Emitter(s.onData, s.chunk); this.preds = [0, 0, 0];
      this.tabs = [{ cls: 0, id: 0, h: HT.dcl }, { cls: 1, id: 0, h: HT.acl }]; this.dcs = [huffCodes(HT.dcl.bits, HT.dcl.vals)]; this.acs = [huffCodes(HT.acl.bits, HT.acl.vals)];
      if (ch === 3) { this.tabs.push({ cls: 0, id: 1, h: HT.dcc }, { cls: 1, id: 1, h: HT.acc }); this.dcs.push(huffCodes(HT.dcc.bits, HT.dcc.vals)); this.acs.push(huffCodes(HT.acc.bits, HT.acc.vals)); }
      writeHeaders(this.em, { w: w, h: h, comps: this.comps }, this.qts, this.tabs, s.icc, s.orient || 1);
    } else {
      this.cache = this.comps.map(function (c) { return new Int16Array(c.wib * c.hib * 64); });
    }
  }
  /* rows: n rows of w * ch bytes */
  Coder.prototype.feed = function (rows, n) {
    var w = this.w, ch = this.ch, padW = this.padW, T = colorTables(), r, x, o, i, p, Y = this.P[0], Cb = this.P[1], Cr = this.P[2], R, G, B, base, last;
    if (this.done) throw err("jpeg", "rows after the end of the picture");
    for (r = 0; r < n; r++) {
      if (this.mrow * this.rowsPer + this.ry >= this.h) throw err("jpeg", "more rows than the picture has");
      base = this.ry * padW; i = r * w * ch;
      if (ch === 1) { for (x = 0; x < w; x++) Y[base + x] = rows[i + x]; last = Y[base + w - 1]; for (x = w; x < padW; x++) Y[base + x] = last; }
      else {
        for (x = 0, p = base; x < w; x++, i += 3, p++) {
          R = rows[i]; G = rows[i + 1]; B = rows[i + 2];
          Y[p] = (T[R] + T[G + 256] + T[B + 512]) >> 16; Cb[p] = (T[R + 768] + T[G + 1024] + T[B + 1280]) >> 16; Cr[p] = (T[R + 1280] + T[G + 1536] + T[B + 1792]) >> 16;
        }
        for (x = w; x < padW; x++) { Y[base + x] = Y[base + w - 1]; Cb[base + x] = Cb[base + w - 1]; Cr[base + x] = Cr[base + w - 1]; }
      }
      if (++this.ry === this.rowsPer) this.mcuRow();
    }
  };
  /* the last, partly filled MCU row is completed by repeating the last row; then the file is closed (streaming) or the cache is complete */
  Coder.prototype.finish = function () {
    if (this.done) return this.em ? this.em.total : 0;
    if (this.mrow * this.rowsPer + this.ry < this.h) throw err("jpeg", "fewer rows than the picture has");
    if (this.ry > 0) {
      /* like the reference encoder: an odd last row is repeated to complete the pair that the chroma averages; rows below that are copies of the last
         luma row, and chroma rows below the last real one are copies of the last averaged row (not averages of copies) */
      var padW = this.padW, real = this.ry, r, c;
      if (this.Vm === 2 && (real & 1)) { for (c = 0; c < this.P.length; c++) this.P[c].copyWithin(real * padW, (real - 1) * padW, real * padW); real++; }
      for (r = real; r < this.rowsPer; r++) for (c = 0; c < this.P.length; c++) if (c === 0 || this.Vm === 1) this.P[c].copyWithin(r * padW, (real - 1) * padW, real * padW);
      this.groups = real / this.Vm;
      this.ry = this.rowsPer; this.mcuRow();
    }
    this.done = true;
    if (this.em) { this.em.align(); this.em.raw([0xFF, 0xD9]); this.em.flush(); return this.em.total; }
    return 0;
  };
  /* one MCU row is in the plane buffers: downsample the chroma, transform, and keep or write the blocks */
  Coder.prototype.mcuRow = function () {
    var padW = this.padW, Hm = this.Hm, Vm = this.Vm, comps = this.comps, ci, c, x, y, bias, o, a, b, src, dst, my = this.mrow, mx, vy, hx, bi, bj, lastDC, blk = this.blk, zz = this.zz, plane, stride, real;
    if (this.ch === 3 && (Hm > 1 || Vm > 1)) {
      for (ci = 1; ci < 3; ci++) {
        src = this.P[ci]; dst = this.D[ci]; var cw = comps[ci].cw, g = this.groups || 8;
        for (y = 0; y < 8; y++) {
          if (y >= g) { dst.copyWithin(y * cw, (g - 1) * cw, g * cw); continue; }
          if (Vm === 2) { a = 2 * y * padW; b = a + padW; for (x = 0, bias = 1; x < cw; x++, bias ^= 3) dst[y * cw + x] = (src[a + 2 * x] + src[a + 2 * x + 1] + src[b + 2 * x] + src[b + 2 * x + 1] + bias) >> 2; }
          else { a = y * padW; for (x = 0, bias = 0; x < cw; x++, bias ^= 1) dst[y * cw + x] = (src[a + 2 * x] + src[a + 2 * x + 1] + bias) >> 1; }
        }
      }
    }
    for (mx = 0; mx < this.mcusX; mx++) {
      for (ci = 0; ci < comps.length; ci++) {
        c = comps[ci]; lastDC = null;
        if (ci === 0) { plane = this.P[0]; stride = padW; } else if (Hm === 1 && Vm === 1) { plane = this.P[ci]; stride = padW; } else { plane = this.D[ci]; stride = c.cw; }
        for (vy = 0; vy < c.v; vy++) for (hx = 0; hx < c.h; hx++) {
          bi = mx * c.h + hx; bj = my * c.v + vy; real = bi < c.wib && bj < c.hib;
          if (real) {
            o = vy * 8 * stride + bi * 8;
            for (y = 0; y < 8; y++) for (x = 0; x < 8; x++) blk[y * 8 + x] = plane[o + y * stride + x] - 128;
            fdct(blk);
            if (this.cache) { var cf = this.cache[ci], q0 = (bj * c.wib + bi) * 64; for (x = 0; x < 64; x++) cf[q0 + x] = blk[x]; }
            else { quantize(blk, this.qd[c.tq], zz); lastDC = zz[0]; this.preds[ci] = this.putBlock(ci, zz); }
          } else if (this.em) { /* a block outside the picture, only there to fill the MCU: same DC as the one before, nothing else */
            zz.fill(0); zz[0] = lastDC === null ? this.preds[ci] : lastDC; this.preds[ci] = this.putBlock(ci, zz);
          }
        }
      }
    }
    this.mrow++; this.ry = 0;
  };
  Coder.prototype.putBlock = function (ci, zz) { var t = this.comps[ci].td; encodeBlock(this.em, zz, this.preds[ci], this.dcs[t], this.acs[t]); return zz[0]; };

  /* cached mode: quantise and write the kept transform at a quality. opt: { optimize, icc, orient, chunk } -> { parts, size } */
  Coder.prototype.encode = function (quality, opt) {
    if (!this.cache || !this.done) throw err("jpeg", "encode() needs a finished cached coder");
    opt = opt || {};
    var comps = this.comps, ch = this.ch, self = this, parts = [], em = new Emitter(function (c) { parts.push(c); }, opt.chunk), zz = new Int32Array(64), blk = new Int32Array(64), i, ci, mx, my, vy, hx, c, preds = [0, 0, 0], lastDC;
    var qts = [quantTable(QL, quality)]; if (ch === 3) qts.push(quantTable(QC, quality));
    var qd = qts.map(function (q) { var d = new Int32Array(64); for (var k = 0; k < 64; k++) d[k] = q[k] * 8; return d; });
    var nt = ch === 3 ? 2 : 1, tabs, dcs = [], acs = [];
    /* a walk over every block of the picture in scan order; fn(ci, zz, dummy) */
    function walk(fn) {
      var p = [0, 0, 0], k;
      for (my = 0; my < self.mcusY; my++) for (mx = 0; mx < self.mcusX; mx++) for (ci = 0; ci < comps.length; ci++) {
        c = comps[ci]; lastDC = null;
        for (vy = 0; vy < c.v; vy++) for (hx = 0; hx < c.h; hx++) {
          var bi = mx * c.h + hx, bj = my * c.v + vy;
          if (bi < c.wib && bj < c.hib) { var cf = self.cache[ci], q0 = (bj * c.wib + bi) * 64; for (k = 0; k < 64; k++) blk[k] = cf[q0 + k]; quantize(blk, qd[c.tq], zz); lastDC = zz[0]; }
          else { zz.fill(0); zz[0] = lastDC === null ? p[ci] : lastDC; }
          p[ci] = fn(ci, zz, p[ci]);
        }
      }
    }
    if (opt.optimize) {
      var dcf = [], acf = [];
      for (i = 0; i < nt; i++) { dcf.push(new Float64Array(257)); acf.push(new Float64Array(257)); }
      walk(function (ci, z, pred) { countBlock(z, pred, dcf[comps[ci].td], acf[comps[ci].ta]); return z[0]; });
      tabs = []; for (i = 0; i < nt; i++) { var dt = optimalTable(dcf[i]), at = optimalTable(acf[i]); tabs.push({ cls: 0, id: i, h: dt }, { cls: 1, id: i, h: at }); dcs.push(huffCodes(dt.bits, dt.vals)); acs.push(huffCodes(at.bits, at.vals)); }
    } else {
      tabs = [{ cls: 0, id: 0, h: HT.dcl }, { cls: 1, id: 0, h: HT.acl }]; dcs.push(huffCodes(HT.dcl.bits, HT.dcl.vals)); acs.push(huffCodes(HT.acl.bits, HT.acl.vals));
      if (ch === 3) { tabs.push({ cls: 0, id: 1, h: HT.dcc }, { cls: 1, id: 1, h: HT.acc }); dcs.push(huffCodes(HT.dcc.bits, HT.dcc.vals)); acs.push(huffCodes(HT.acc.bits, HT.acc.vals)); }
    }
    writeHeaders(em, { w: this.w, h: this.h, comps: comps }, qts, tabs, opt.icc, opt.orient || 1);
    walk(function (ci, z, pred) { encodeBlock(em, z, pred, dcs[comps[ci].td], acs[comps[ci].ta]); return z[0]; });
    em.align(); em.raw([0xFF, 0xD9]); em.flush();
    return { parts: parts, size: em.total, quality: quality };
  };
  /* release the cache */
  Coder.prototype.free = function () { this.cache = null; this.P = null; this.D = null; };

  /* ---- helpers for a picture that is in memory ---- */
  function feedRaster(coder, r) { var band = 64, y, rl = r.w * r.ch; for (y = 0; y < r.h; y += band) { var n = Math.min(band, r.h - y); coder.feed(r.data.subarray(y * rl, (y + n) * rl), n); } coder.finish(); }
  function encodeJpeg(r, opt) { opt = opt || {}; var c = new Coder(r.w, r.h, r.ch, { sub: opt.sub }); feedRaster(c, r); var out = c.encode(opt.quality === undefined ? 85 : opt.quality, opt); c.free(); return out; }
  /* ---- looking for the highest quality whose file still fits a wanted size ----
     File size follows nearly the same curve against quality for most photographs (QS: median size of ten photographs, relative to quality 95, written with optimised tables
     at 4:2:0), so one measured size already gives a good guess for the quality to try next, and two measurements on either side of the wanted size give a better one.
     Every try is a pass over the whole picture, so good guesses save most of the time (about 4 tries where plain halving needed 7 to 9). */
  var QT = [1, 5, 10, 20, 30, 40, 50, 60, 70, 75, 80, 85, 90, 95, 98, 100], QS = [0.033, 0.045, 0.08, 0.136, 0.188, 0.228, 0.268, 0.311, 0.375, 0.414, 0.475, 0.561, 0.712, 1, 1.353, 1.865];
  function lnRel(q) { /* ln of the typical size at quality q, relative to quality 95 */
    q = Math.max(1, Math.min(100, q)); var i = 0; while (i < QT.length - 2 && q > QT[i + 1]) i++;
    var f = (q - QT[i]) / (QT[i + 1] - QT[i]); return Math.log(QS[i]) + f * (Math.log(QS[i + 1]) - Math.log(QS[i]));
  }
  function qOfLnRel(t) { /* the quality (fractional) with that typical size */
    var i = 0; while (i < QT.length - 2 && t > Math.log(QS[i + 1])) i++;
    var a = Math.log(QS[i]), b = Math.log(QS[i + 1]); return QT[i] + (t - a) / (b - a) * (QT[i + 1] - QT[i]);
  }
  /* A search for the highest quality in lo..hi whose file is no larger than max (tol: how close to max is close enough, 0 = the exact highest quality).
     next() gives the quality to try (null when the search is over); record(q, size) reports what that try gave. A size may be an estimate when the try was stopped early
     for being too big. After the first try (the top quality) it interpolates between the best quality known to fit and the lowest known to be too big, along the curve above;
     when the same side is hit twice in a row it goes further than the interpolation says (the curve is not the typical one), and it falls back to halving after 7 tries. */
  function QualitySearch(max, lo, hi, tol) { this.max = max; this.lo = lo; this.hi = hi; this.tol = tol || 0; this.fit = null; this.over = null; this.hist = []; }
  QualitySearch.prototype.record = function (q, size) {
    var pt = { q: q, size: size }; this.hist.push(pt);
    if (size <= this.max) { if (!this.fit || q > this.fit.q) this.fit = pt; } else if (!this.over || q < this.over.q) this.over = pt;
  };
  QualitySearch.prototype.next = function () {
    var max = this.max, fit = this.fit, over = this.over, lo = this.lo, hi = this.hi, n = this.hist.length, q, t, b, h1, h2;
    if (!fit && !over) return hi;
    if (fit && (fit.q >= hi || fit.size >= max * (1 - this.tol))) return null;
    if (fit && over) {
      if (over.q - fit.q <= 1) return null;
      if (n >= 7) q = (fit.q + over.q) >> 1;
      else {
        t = lnRel(fit.q); b = Math.log(over.size / fit.size) / (lnRel(over.q) - t);
        if (!(b > 0.25 && b < 4)) b = 1;
        q = qOfLnRel(t + Math.log(max / fit.size) / b);
        h1 = this.hist[n - 1]; h2 = this.hist[n - 2];
        if (h2 && (h1.size <= max) === (h2.size <= max) && over.q - fit.q > 6) q = h1.size <= max ? fit.q + 2 * (q - fit.q) : over.q - 2 * (over.q - q);
        q = Math.round(q);
      }
      return Math.max(fit.q + 1, Math.min(over.q - 1, q));
    }
    if (over) { /* nothing fits yet: aim a little under the wanted size, measured from the lowest quality that was too big */
      if (over.q <= lo) return null;
      q = Math.floor(qOfLnRel(lnRel(over.q) + Math.log(max * 0.96 / over.size)));
      return Math.max(lo, Math.min(over.q - 1, q));
    }
    q = Math.round(qOfLnRel(lnRel(fit.q) + Math.log(max / fit.size))); /* only a fit, below the top: look upwards */
    return Math.max(fit.q + 1, Math.min(hi, q));
  };
  /* the highest quality (between opt.minQuality and opt.maxQuality) whose file is no larger than maxBytes (within opt.tolerance of it, 2% unless set; 0 for the exact
     highest quality); fits is false when even the lowest is too big */
  function fitJpeg(r, maxBytes, opt) {
    opt = opt || {};
    var c = new Coder(r.w, r.h, r.ch, { sub: opt.sub }), lo = opt.minQuality || 5, hi = Math.max(lo, opt.maxQuality || 95), tol = opt.tolerance === undefined ? 0.02 : opt.tolerance;
    var srch = new QualitySearch(maxBytes, lo, hi, tol), best = null, low = null, res, tries = 0, q = srch.next();
    feedRaster(c, r);
    while (q !== null && tries < 16) {
      res = c.encode(q, opt); tries++; srch.record(q, res.size);
      if (res.size <= maxBytes) best = res; else low = res;
      if (opt.onTry) opt.onTry(tries, best || res);
      q = srch.next();
    }
    if (!best && (!srch.over || srch.over.q > lo)) { res = c.encode(lo, opt); tries++; if (res.size <= maxBytes) best = res; else low = res; }
    c.free();
    if (best) { best.fits = true; best.tries = tries; return best; }
    low.fits = false; low.tries = tries; return low;
  }
  I.JpegCoder = Coder; I.encodeJpeg = encodeJpeg; I.fitJpeg = fitJpeg; I.QualitySearch = QualitySearch; I.jpegQuantTable = quantTable;
  I.jpegEnc = { fdct: fdct, quantTable: quantTable, optimalTable: optimalTable, QL: QL, QC: QC, HT: HT };
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
