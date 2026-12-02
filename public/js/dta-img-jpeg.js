/* DTAimg JPEG decoder (original code): baseline and progressive Huffman JPEG, 8-bit, 1, 3 or 4 components, restart markers, any sampling factors,
   EXIF orientation and ICC profile reading. Scaled decoding (1/2, 1/4, 1/8) happens in the DCT domain, so a 100 megapixel photo is read at 1/4 size
   with the memory and most of the time of a 6 megapixel one. Baseline files can also be streamed: rows come out from top to bottom while the file
   is decoded and only three MCU rows are ever held. Needs dta-img.js. (The encoder is in dta-img-jpegenc.js.) */
(function (root) {
  "use strict";
  var I = root.DTAimg, err = I.error;
  var ZZ = new Uint8Array([0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]);

  /* ======================================================================================== decoder */
  function bad(msg) { return err("jpeg", msg); }
  function unsupported(msg) { return err("unsupported", msg); }

  /* Huffman table: 9-bit lookup for short codes, canonical comparison for long ones */
  function buildHuff(counts, symbols) {
    var look = new Uint16Array(512), maxcode = new Int32Array(18), valptr = new Int32Array(17), mincode = new Int32Array(17), code = 0, k = 0, len, i, n;
    for (len = 1; len <= 16; len++) {
      valptr[len] = k; mincode[len] = code; n = counts[len - 1];
      for (i = 0; i < n; i++, k++, code++) {
        if (len <= 9) { var base = code << (9 - len), fill = 1 << (9 - len); for (var f = 0; f < fill; f++) look[(base + f) & 511] = (len << 8) | symbols[k]; }
      }
      maxcode[len] = n ? code - 1 : -1; code <<= 1;
    }
    maxcode[17] = 0x7FFFFFFF;
    return { look: look, maxcode: maxcode, valptr: valptr, mincode: mincode, symbols: symbols };
  }

  /* parse up to the first frame header: dimensions and what the tools need to plan the decode (does not decode anything) */
  function probe(d) {
    if (!d || d.length < 4 || d[0] !== 0xFF || d[1] !== 0xD8) throw bad("not a JPEG file");
    var pos = 2, info = { type: "jpeg", orient: 1, icc: null, adobe: -1, progressive: false }, chunks = [];
    while (pos < d.length) {
      if (d[pos] !== 0xFF) { pos++; continue; }
      var m = d[pos + 1]; if (m === 0xFF) { pos++; continue; }
      pos += 2;
      if (m === 0 || m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) continue;
      if (m === 0xD9) break;
      var len = (d[pos] << 8) | d[pos + 1], end = pos + len;
      if (m === 0xE1 && d[pos + 2] === 0x45 && d[pos + 3] === 0x78 && d[pos + 4] === 0x69 && d[pos + 5] === 0x66) info.orient = I.exifOrientation(d, pos + 8, end);
      else if (m === 0xE2 && d[pos + 2] === 0x49 && d[pos + 3] === 0x43 && d[pos + 4] === 0x43 && d[pos + 5] === 0x5F) chunks.push({ n: d[pos + 14], b: d.subarray(pos + 16, end) });
      else if (m === 0xEE && d[pos + 2] === 0x41 && d[pos + 3] === 0x64 && d[pos + 4] === 0x6F && d[pos + 5] === 0x62 && d[pos + 6] === 0x65) info.adobe = d[pos + 13];
      else if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
        info.sof = m; info.precision = d[pos + 2]; info.h = (d[pos + 3] << 8) | d[pos + 4]; info.w = (d[pos + 5] << 8) | d[pos + 6]; info.comps = d[pos + 7];
        info.progressive = m === 0xC2; info.arith = m >= 0xC9; info.lossless = m === 0xC3 || m === 0xC7 || m === 0xCB || m === 0xCF;
        break;
      }
      pos = end > pos ? end : pos + 1;
    }
    if (!info.sof) throw bad("no image data");
    info.icc = joinIcc(chunks);
    return info;
  }
  function joinIcc(chunks) {
    if (!chunks.length) return null;
    chunks.sort(function (a, b) { return a.n - b.n; });
    var tl = 0, o = 0; chunks.forEach(function (c) { tl += c.b.length; });
    var icc = new Uint8Array(tl); chunks.forEach(function (c) { icc.set(c.b, o); o += c.b.length; });
    return icc;
  }

  /* ---- the bit reader ---- */
  function Bits(d, pos) { this.d = d; this.pos = pos; this.buf = 0; this.cnt = 0; this.marker = 0; }
  Bits.prototype.fill = function () {
    var d = this.d, p = this.pos, n = d.length, buf = this.buf, cnt = this.cnt, b, b2;
    while (cnt <= 24) {
      if (this.marker || p >= n) { buf = buf << 8; cnt += 8; continue; } /* past the data of this segment: zeros */
      b = d[p++];
      if (b === 0xFF) {
        b2 = d[p];
        if (b2 === 0) p++;
        else if (b2 === undefined) { this.marker = 0xD9; p--; buf = buf << 8; cnt += 8; continue; }
        else if (b2 === 0xFF) continue; /* fill byte */
        else { this.marker = b2; p--; buf = buf << 8; cnt += 8; continue; }
      }
      buf = (buf << 8) | b; cnt += 8;
    }
    this.buf = buf; this.cnt = cnt; this.pos = p;
  };
  Bits.prototype.bits = function (n) { /* 1 <= n <= 16 */
    if (this.cnt < n) this.fill();
    this.cnt -= n; return (this.buf >>> this.cnt) & ((1 << n) - 1);
  };
  Bits.prototype.bit = function () { if (this.cnt < 1) this.fill(); this.cnt--; return (this.buf >>> this.cnt) & 1; };
  Bits.prototype.huff = function (t) {
    if (this.cnt < 16) this.fill();
    var e = t.look[(this.buf >>> (this.cnt - 9)) & 511];
    if (e) { this.cnt -= e >> 8; return e & 255; }
    var code = (this.buf >>> (this.cnt - 16)) & 0xFFFF, len = 10, c;
    for (; len <= 16; len++) { c = code >>> (16 - len); if (t.maxcode[len] >= 0 && c <= t.maxcode[len] && c >= t.mincode[len]) { this.cnt -= len; return t.symbols[t.valptr[len] + c - t.mincode[len]]; } }
    this.cnt -= 16; return 0; /* damaged data: carry on */
  };
  /* after a restart interval: forget buffered bits, find and skip the RSTn marker */
  Bits.prototype.restart = function () {
    var d = this.d, p = this.pos, n = d.length;
    this.buf = 0; this.cnt = 0;
    if (this.marker >= 0xD0 && this.marker <= 0xD7) { this.pos += 2; this.marker = 0; return true; } /* pos sits on the 0xFF of the marker */
    if (this.marker) return false;
    while (p + 1 < n) { if (d[p] === 0xFF && d[p + 1] >= 0xD0 && d[p + 1] <= 0xD7) { this.pos = p + 2; return true; } if (d[p] === 0xFF && d[p + 1] !== 0 && d[p + 1] !== 0xFF) return false; p++; }
    return false;
  };
  function extend(v, t) { return v < (1 << (t - 1)) ? v - (1 << t) + 1 : v; }
  var ZR = new Uint8Array(64), ZC = new Uint8Array(64); /* zigzag index -> row, column of the coefficient */
  (function () { for (var i = 0; i < 64; i++) { ZR[i] = ZZ[i] >> 3; ZC[i] = ZZ[i] & 7; } })();

  /* ---- inverse DCT. The standard integer transform (libjpeg "islow", 13-bit constants) for full size blocks ---- */
  var C1 = 2446, C2 = 3196, C3 = 4433, C4 = 6270, C5 = 7373, C6 = 9633, C7 = 12299, C8 = 15137, C9 = 16069, C10 = 16819, C11 = 20995, C12 = 25172;
  var WS = new Int32Array(64);
  function idct8(cf, co, q, out, oo, stride) {
    var ws = WS, c, r, t0, t1, t2, t3, t10, t11, t12, t13, z1, z2, z3, z4, z5, v, i;
    for (c = 0; c < 8; c++) {
      if (cf[co + 8 + c] === 0 && cf[co + 16 + c] === 0 && cf[co + 24 + c] === 0 && cf[co + 32 + c] === 0 && cf[co + 40 + c] === 0 && cf[co + 48 + c] === 0 && cf[co + 56 + c] === 0) {
        v = (cf[co + c] * q[c]) << 2; ws[c] = v; ws[8 + c] = v; ws[16 + c] = v; ws[24 + c] = v; ws[32 + c] = v; ws[40 + c] = v; ws[48 + c] = v; ws[56 + c] = v; continue;
      }
      z2 = cf[co + 16 + c] * q[16 + c]; z3 = cf[co + 48 + c] * q[48 + c]; z1 = (z2 + z3) * C3; t2 = z1 + z3 * -C8; t3 = z1 + z2 * C4;
      z2 = cf[co + c] * q[c]; z3 = cf[co + 32 + c] * q[32 + c]; t0 = (z2 + z3) << 13; t1 = (z2 - z3) << 13;
      t10 = t0 + t3; t13 = t0 - t3; t11 = t1 + t2; t12 = t1 - t2;
      t0 = cf[co + 56 + c] * q[56 + c]; t1 = cf[co + 40 + c] * q[40 + c]; t2 = cf[co + 24 + c] * q[24 + c]; t3 = cf[co + 8 + c] * q[8 + c];
      z1 = t0 + t3; z2 = t1 + t2; z3 = t0 + t2; z4 = t1 + t3; z5 = (z3 + z4) * C6;
      t0 *= C1; t1 *= C10; t2 *= C12; t3 *= C7; z1 *= -C5; z2 *= -C11; z3 *= -C9; z4 *= -C2; z3 += z5; z4 += z5;
      t0 += z1 + z3; t1 += z2 + z4; t2 += z2 + z3; t3 += z1 + z4;
      ws[c] = (t10 + t3 + 1024) >> 11; ws[56 + c] = (t10 - t3 + 1024) >> 11; ws[8 + c] = (t11 + t2 + 1024) >> 11; ws[48 + c] = (t11 - t2 + 1024) >> 11;
      ws[16 + c] = (t12 + t1 + 1024) >> 11; ws[40 + c] = (t12 - t1 + 1024) >> 11; ws[24 + c] = (t13 + t0 + 1024) >> 11; ws[32 + c] = (t13 - t0 + 1024) >> 11;
    }
    for (r = 0; r < 8; r++) {
      i = r * 8;
      z2 = ws[i + 2]; z3 = ws[i + 6]; z1 = (z2 + z3) * C3; t2 = z1 + z3 * -C8; t3 = z1 + z2 * C4;
      t0 = (ws[i] + ws[i + 4]) << 13; t1 = (ws[i] - ws[i + 4]) << 13;
      t10 = t0 + t3; t13 = t0 - t3; t11 = t1 + t2; t12 = t1 - t2;
      t0 = ws[i + 7]; t1 = ws[i + 5]; t2 = ws[i + 3]; t3 = ws[i + 1];
      z1 = t0 + t3; z2 = t1 + t2; z3 = t0 + t2; z4 = t1 + t3; z5 = (z3 + z4) * C6;
      t0 *= C1; t1 *= C10; t2 *= C12; t3 *= C7; z1 *= -C5; z2 *= -C11; z3 *= -C9; z4 *= -C2; z3 += z5; z4 += z5;
      t0 += z1 + z3; t1 += z2 + z4; t2 += z2 + z3; t3 += z1 + z4;
      var o = oo + r * stride;
      v = ((t10 + t3 + 131072) >> 18) + 128; out[o] = v < 0 ? 0 : v > 255 ? 255 : v;
      v = ((t10 - t3 + 131072) >> 18) + 128; out[o + 7] = v < 0 ? 0 : v > 255 ? 255 : v;
      v = ((t11 + t2 + 131072) >> 18) + 128; out[o + 1] = v < 0 ? 0 : v > 255 ? 255 : v;
      v = ((t11 - t2 + 131072) >> 18) + 128; out[o + 6] = v < 0 ? 0 : v > 255 ? 255 : v;
      v = ((t12 + t1 + 131072) >> 18) + 128; out[o + 2] = v < 0 ? 0 : v > 255 ? 255 : v;
      v = ((t12 - t1 + 131072) >> 18) + 128; out[o + 5] = v < 0 ? 0 : v > 255 ? 255 : v;
      v = ((t13 + t0 + 131072) >> 18) + 128; out[o + 3] = v < 0 ? 0 : v > 255 ? 255 : v;
      v = ((t13 - t0 + 131072) >> 18) + 128; out[o + 4] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  /* Reduced-size inverse DCT. A K x K block (K = 4, 2, 1) is the exact average of the 8 x 8 block's (8/K) x (8/K) pixel groups, computed from the
     coefficients with a K x nco matrix (nco = 8 when all 64 coefficients are at hand, K when only the low K x K corner was stored). */
  var MATS = {};
  function redMat(K, nco) {
    var key = K * 16 + nco, M = MATS[key]; if (M) return M;
    M = new Float64Array(K * nco); var r = 8 / K, n, u, j, s;
    for (n = 0; n < K; n++) for (u = 0; u < nco; u++) { s = 0; for (j = 0; j < r; j++) s += Math.cos((2 * (r * n + j) + 1) * u * Math.PI / 16); M[n * nco + u] = 0.5 * (u === 0 ? Math.SQRT1_2 : 1) * s / r; }
    return (MATS[key] = M);
  }
  var TMP = new Float64Array(64);
  /* t: coefficients (row stride ts), q: natural-order quantisation table, nr, nc: rows / columns that can hold non-zero values */
  function idctRed(t, to, ts, q, out, oo, stride, K, nco, nr, nc) {
    var M = redMat(K, nco), C = TMP, u, v, n, m, s, i, x;
    if (nr === 1 && nc === 1) { x = ((t[to] * q[0] + 4) >> 3) + 128; x = x < 0 ? 0 : x > 255 ? 255 : x; for (n = 0; n < K; n++) for (m = 0; m < K; m++) out[oo + n * stride + m] = x; return; }
    for (u = 0; u < nc; u++) for (n = 0; n < K; n++) { s = 0; for (v = 0; v < nr; v++) s += M[n * nco + v] * (t[to + v * ts + u] * q[v * 8 + u]); C[u * K + n] = s; }
    for (n = 0; n < K; n++) for (m = 0; m < K; m++) { s = 0; for (u = 0; u < nc; u++) s += M[m * nco + u] * C[u * K + n]; i = Math.round(s + 128); out[oo + n * stride + m] = i < 0 ? 0 : i > 255 ? 255 : i; }
  }

  /* ---- opening a file: markers up to the first scan ---- */
  function open(d, opt) {
    opt = opt || {};
    if (!d || d.length < 4 || d[0] !== 0xFF || d[1] !== 0xD8) throw bad("not a JPEG file");
    var den = opt.scale || 1, K = 8 / den;
    if (K !== 8 && K !== 4 && K !== 2 && K !== 1) throw bad("bad scale");
    var S = { opt: opt, d: d, K: K, den: den, qt: [null, null, null, null], hdc: [null, null, null, null], hac: [null, null, null, null], ri: 0, adobe: -1, orient: 1, chunks: [], frame: null, pos: 2, scan: null, scansDone: 0, mrows: 0, eoi: false };
    if (!parseMarkers(S)) throw bad(S.frame ? "no image data" : "no picture found in the file");
    S.icc = joinIcc(S.chunks);
    var f = S.frame, full = 0, strm = 0;
    f.comps.forEach(function (c) { strm += c.pw * c.mr * 3; full += c.pw * c.mr * f.mcusY; if (f.progressive) full += c.bw * c.bh * c.KK * 2 + (c.K < 8 ? c.bw * c.bh * 8 : 0); }); /* progressive: at least; more is used when it fits (alloc) */
    S.bytesFull = full; S.bytesStream = strm;
    S.streamable = !f.progressive && (S.scan.comps.length === f.comps.length);
    if (opt.maxPixels && f.ow * f.oh > opt.maxPixels) throw tooLarge(f, "the picture is too large to decode here");
    return S;
  }
  function tooLarge(f, msg) { var e = err("toolarge", msg); e.w = f.w; e.h = f.h; e.ow = f.ow; e.oh = f.oh; return e; }

  function parseMarkers(S) {
    var d = S.d, pos = S.pos, m, len, end, p, i, j, n, f;
    while (pos < d.length) {
      if (d[pos] !== 0xFF) { pos++; continue; }
      m = d[pos + 1]; if (m === 0xFF) { pos++; continue; }
      if (m === undefined) break;
      pos += 2;
      if (m === 0 || m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) continue;
      if (m === 0xD9) { S.eoi = true; break; }
      len = (d[pos] << 8) | d[pos + 1]; end = pos + len; p = pos + 2;
      if (end > d.length) end = d.length;
      switch (m) {
        case 0xE1: if (d[p] === 0x45 && d[p + 1] === 0x78 && d[p + 2] === 0x69 && d[p + 3] === 0x66) S.orient = I.exifOrientation(d, p + 6, end); break;
        case 0xE2: if (d[p] === 0x49 && d[p + 1] === 0x43 && d[p + 2] === 0x43 && d[p + 3] === 0x5F) S.chunks.push({ n: d[p + 12], b: d.subarray(p + 14, end) }); break;
        case 0xEE: if (d[p] === 0x41 && d[p + 1] === 0x64 && d[p + 2] === 0x6F && d[p + 3] === 0x62 && d[p + 4] === 0x65) S.adobe = d[p + 11]; break;
        case 0xDB:
          while (p < end) {
            var pq = d[p] >> 4, tq = d[p] & 15, t = new Int32Array(64); p++;
            if (tq > 3) throw bad("bad quantization table");
            for (i = 0; i < 64; i++) { t[ZZ[i]] = pq ? (d[p] << 8) | d[p + 1] : d[p]; p += pq ? 2 : 1; }
            S.qt[tq] = t;
          }
          break;
        case 0xC4:
          while (p + 17 <= end) {
            var tc = d[p] >> 4, th = d[p] & 15, counts = d.subarray(p + 1, p + 17), tot = 0; p += 17;
            for (i = 0; i < 16; i++) tot += counts[i];
            if (th > 3 || tot > 256 || p + tot > d.length) throw bad("bad Huffman table");
            (tc ? S.hac : S.hdc)[th] = buildHuff(counts, d.slice(p, p + tot)); p += tot;
          }
          break;
        case 0xDD: S.ri = (d[p] << 8) | d[p + 1]; break;
        case 0xC0: case 0xC1: case 0xC2:
          if (S.frame) throw unsupported("more than one frame");
          f = { progressive: m === 0xC2, precision: d[p], h: (d[p + 1] << 8) | d[p + 2], w: (d[p + 3] << 8) | d[p + 4], comps: [] };
          if (f.precision !== 8) throw unsupported("only 8-bit JPEG is supported");
          n = d[p + 5]; p += 6;
          if (!(n === 1 || n === 3 || n === 4) || !f.w || !f.h) throw bad("unusual frame header");
          for (i = 0; i < n; i++, p += 3) f.comps.push({ id: d[p], h: d[p + 1] >> 4, v: d[p + 1] & 15, tq: d[p + 2] });
          S.frame = f; geometry(S);
          break;
        case 0xC3: case 0xC5: case 0xC6: case 0xC7: case 0xC9: case 0xCA: case 0xCB: case 0xCD: case 0xCE: case 0xCF:
          throw unsupported("this kind of JPEG (lossless, hierarchical or arithmetic coding) is not supported");
        case 0xDA: {
          f = S.frame; if (!f) throw bad("scan before frame");
          var ns = d[p++], sc = [];
          if (!(ns >= 1 && ns <= 4) || p + 2 * ns + 3 > d.length) throw bad("bad scan header");
          for (i = 0; i < ns; i++, p += 2) { var cid = d[p], comp = null; for (j = 0; j < f.comps.length; j++) if (f.comps[j].id === cid) comp = f.comps[j]; if (!comp) throw bad("scan component not in frame"); comp.td = d[p + 1] >> 4; comp.ta = d[p + 1] & 15; sc.push(comp); }
          S.scan = { comps: sc, ss: d[p], se: d[p + 1], ah: d[p + 2] >> 4, al: d[p + 2] & 15 };
          S.pos = end; return true;
        }
        default: break;
      }
      pos = end > pos ? end : pos + 1;
    }
    S.pos = pos; return false;
  }

  /* sampling geometry for every component, at the chosen reduction (K = 8, 4, 2, 1 samples per block side).
     Like libjpeg, a subsampled component is decoded at a larger block size where it can (4:2:0 at 1/2 size: luma 4 x 4, chroma 8 x 8), so nothing needs upsampling. */
  function geometry(S) {
    var f = S.frame, K = S.K, Hm = 1, Vm = 1, i, c;
    if (f.comps.length === 1) { f.comps[0].h = 1; f.comps[0].v = 1; } /* a lone component is not subsampled, whatever its factors say */
    for (i = 0; i < f.comps.length; i++) { c = f.comps[i]; if (!(c.h >= 1 && c.h <= 4 && c.v >= 1 && c.v <= 4)) throw bad("bad sampling factors"); if (c.h > Hm) Hm = c.h; if (c.v > Vm) Vm = c.v; }
    f.Hm = Hm; f.Vm = Vm; f.mcusX = Math.ceil(f.w / (8 * Hm)); f.mcusY = Math.ceil(f.h / (8 * Vm));
    f.ow = Math.ceil(f.w * K / 8); f.oh = Math.ceil(f.h * K / 8);
    for (i = 0; i < f.comps.length; i++) {
      c = f.comps[i];
      if (Hm % c.h || Vm % c.v) throw unsupported("this chroma subsampling is not supported");
      var s = K; while (s < 8 && (Hm * K) % (c.h * s * 2) === 0 && (Vm * K) % (c.v * s * 2) === 0) s *= 2;
      c.K = s; c.KK = s * s; c.bw = f.mcusX * c.h; c.bh = f.mcusY * c.v; c.pw = c.bw * s; c.mr = c.v * s;
      c.Ks = s === 1 ? 1 : Math.min(8, s * 2); /* progressive files: side of the corner of coefficients kept per block (twice the output block, which makes the result exact for 1/2 size) */
      c.KKs = c.Ks * c.Ks;
      c.fx = (Hm * K) / (c.h * s); c.fy = (Vm * K) / (c.v * s); /* upsampling still needed to reach the output grid */
      c.cw = Math.ceil(f.ow / c.fx); c.chh = Math.ceil(f.oh / c.fy);
      mapCorner(c);
    }
  }
  function mapCorner(c) { var k, n = c.Ks; c.zmap = new Int16Array(64); for (k = 0; k < 64; k++) c.zmap[k] = ZR[k] < n && ZC[k] < n ? ZR[k] * n + ZC[k] : -1; } /* zigzag index -> position in the stored corner */
  /* ring: number of MCU rows kept (all of them, or 3 when rows are streamed out as they are decoded) */
  function alloc(S, ring) {
    var f = S.frame, opt = S.opt || {};
    if (f.progressive) { /* keep the larger corner of coefficients if it fits in the budget, else only as many as the output needs */
      var base = 0, big = 0;
      f.comps.forEach(function (c) { base += c.pw * c.mr * ring; big += c.bw * c.bh * c.KKs * 2 + (c.Ks < 8 ? c.bw * c.bh * 8 : 0); });
      var cap = Math.min(opt.coefBudget || 96e6, opt.maxBytes ? Math.max(0, opt.maxBytes - base) : Infinity);
      if (big > cap) f.comps.forEach(function (c) { if (c.Ks !== c.K) { c.Ks = c.K; c.KKs = c.KK; mapCorner(c); } });
    }
    f.comps.forEach(function (c) {
      c.ringRows = ring * c.mr; c.plane = new Uint8Array(c.pw * c.ringRows);
      if (f.progressive) { c.coefs = new Int16Array(c.bw * c.bh * c.KKs); if (c.Ks < 8) c.hid = new Uint32Array(c.bw * c.bh * 2); }
    });
    S.ring = ring;
  }

  /* ---- one scan: a generator that decodes one MCU row at a time and yields the share of the file read so far ---- */
  function* decodeScan(S) {
    var d = S.d, f = S.frame, sc = S.scan.comps, ss = S.scan.ss, se = S.scan.se, ah = S.scan.ah, al = S.scan.al, ri = S.ri, ring = S.ring;
    var br = new Bits(d, S.pos), prog = f.progressive, interleaved = sc.length > 1, only = sc[0], t = prog ? null : new Int32Array(64), i, c, mx, my, restartLeft, eobrun = 0;
    if (prog) { if (se > 63 || ss > se) throw bad("bad scan header"); }
    for (i = 0; i < sc.length; i++) {
      c = sc[i]; c.pred = 0;
      if (!prog) { if (!S.hdc[c.td] || !S.hac[c.ta]) throw bad("missing Huffman table"); c.q = S.qt[c.tq]; if (!c.q) throw bad("missing quantization table"); c.dct = S.hdc[c.td]; c.act = S.hac[c.ta]; }
      else { if (ss === 0 && ah === 0 && !S.hdc[c.td]) throw bad("missing Huffman table"); if (ss > 0 && !S.hac[c.ta]) throw bad("missing Huffman table"); c.dct = S.hdc[c.td]; c.act = S.hac[c.ta]; }
    }
    var mcusPerRow, mcuRows;
    if (interleaved) { mcusPerRow = f.mcusX; mcuRows = f.mcusY; }
    else { mcusPerRow = Math.ceil(Math.ceil(f.w * only.h / f.Hm) / 8); mcuRows = Math.ceil(Math.ceil(f.h * only.v / f.Vm) / 8); }
    if (!interleaved && (mcusPerRow > only.bw || mcuRows > only.bh)) throw bad("scan larger than the picture");

    /* baseline: decode a block and transform it straight into the plane */
    function baselineBlock(cc, dst) {
      var k = 1, s, r, rs, v, z, mr = 0, mc = 0, K = cc.K, ac = cc.act;
      t.fill(0);
      s = br.huff(cc.dct); v = s ? extend(br.bits(s), s) : 0; cc.pred += v; t[0] = cc.pred;
      while (k < 64) {
        rs = br.huff(ac); s = rs & 15; r = rs >> 4;
        if (s === 0) { if (r < 15) break; k += 16; continue; }
        k += r; if (k > 63) break;
        v = extend(br.bits(s), s); z = ZZ[k]; t[z] = v; if (ZR[k] > mr) mr = ZR[k]; if (ZC[k] > mc) mc = ZC[k]; k++;
      }
      if (K === 8) {
        if (mr === 0 && mc === 0) { /* only a DC value: a flat block */
          v = ((t[0] * cc.q[0] + 4) >> 3) + 128; v = v < 0 ? 0 : v > 255 ? 255 : v; var pl = cc.plane, o = dst, pw = cc.pw;
          for (r = 0; r < 8; r++, o += pw) { pl[o] = v; pl[o + 1] = v; pl[o + 2] = v; pl[o + 3] = v; pl[o + 4] = v; pl[o + 5] = v; pl[o + 6] = v; pl[o + 7] = v; }
        } else idct8(t, 0, cc.q, cc.plane, dst, cc.pw);
      } else idctRed(t, 0, 8, cc.q, cc.plane, dst, cc.pw, K, 8, mr + 1, mc + 1);
    }
    function progDC(cc, bi) {
      var cf = cc.coefs, co = bi * cc.KKs, s, v;
      if (ah === 0) { s = br.huff(cc.dct); v = s ? extend(br.bits(s), s) : 0; cc.pred += v; cf[co] = cc.pred * (1 << al); }
      else if (br.bit()) cf[co] |= 1 << al;
    }
    function acFirst(cc, bi) {
      if (eobrun > 0) { eobrun--; return; }
      var cf = cc.coefs, co = bi * cc.KKs, zm = cc.zmap, ac = cc.act, k = ss, rs, s, r, v, z;
      while (k <= se) {
        rs = br.huff(ac); s = rs & 15; r = rs >> 4;
        if (s === 0) { if (r < 15) { eobrun = (1 << r) - 1; if (r) eobrun += br.bits(r); break; } k += 16; continue; }
        k += r; if (k > 63) break;
        v = extend(br.bits(s), s); z = zm[k];
        if (z >= 0) cf[co + z] = v * (1 << al); else cc.hid[bi * 2 + (k >> 5)] |= 1 << (k & 31);
        k++;
      }
    }
    function acRefine(cc, bi) {
      var cf = cc.coefs, co = bi * cc.KKs, zm = cc.zmap, hid = cc.hid, hb = bi * 2, ac = cc.act, k = ss, rs, s, r, v, z, cur, p1 = 1 << al, m1 = -1 << al;
      if (eobrun <= 0) {
        for (; k <= se; k++) {
          rs = br.huff(ac); s = rs & 15; r = rs >> 4; v = 0;
          if (s) v = br.bit() ? p1 : m1;
          else if (r !== 15) { eobrun = 1 << r; if (r) eobrun += br.bits(r); break; }
          do {
            z = zm[k];
            if (z >= 0) { cur = cf[co + z]; if (cur !== 0) { if (br.bit() && (cur & p1) === 0) cf[co + z] = cur + (cur >= 0 ? p1 : m1); } else if (--r < 0) break; }
            else if ((hid[hb + (k >> 5)] >>> (k & 31)) & 1) br.bit(); /* a correction bit for a coefficient that is not kept */
            else if (--r < 0) break;
            k++;
          } while (k <= se);
          if (v && k <= 63) { z = zm[k]; if (z >= 0) cf[co + z] = v; else hid[hb + (k >> 5)] |= 1 << (k & 31); }
        }
      }
      if (eobrun > 0) {
        for (; k <= se; k++) {
          z = zm[k];
          if (z >= 0) { cur = cf[co + z]; if (cur !== 0 && br.bit() && (cur & p1) === 0) cf[co + z] = cur + (cur >= 0 ? p1 : m1); }
          else if (hid && ((hid[hb + (k >> 5)] >>> (k & 31)) & 1)) br.bit();
        }
        eobrun--;
      }
    }
    var progFn = ss === 0 ? progDC : ah === 0 ? acFirst : acRefine;
    restartLeft = ri || -1;
    scan: for (my = 0; my < mcuRows; my++) {
      for (mx = 0; mx < mcusPerRow; mx++) {
        if (restartLeft === 0) {
          if (!br.restart()) break scan;
          for (i = 0; i < sc.length; i++) sc[i].pred = 0;
          eobrun = 0; restartLeft = ri;
        }
        if (interleaved) {
          for (i = 0; i < sc.length; i++) {
            c = sc[i];
            for (var vy = 0; vy < c.v; vy++) for (var hx = 0; hx < c.h; hx++) {
              if (prog) progFn(c, (my * c.v + vy) * c.bw + mx * c.h + hx);
              else baselineBlock(c, ((((my % ring) * c.v) + vy) * c.K) * c.pw + (mx * c.h + hx) * c.K);
            }
          }
        } else if (prog) progFn(only, my * only.bw + mx);
        else baselineBlock(only, ((my % (ring * only.v)) * only.K) * only.pw + mx * only.K);
        if (restartLeft > 0) restartLeft--;
      }
      S.mrows = my + 1;
      yield br.pos / d.length;
    }
    S.mrows = mcuRows;
    /* where this scan's data ends: the next marker that is not a restart marker */
    var p = br.pos;
    if (br.marker && !(br.marker >= 0xD0 && br.marker <= 0xD7)) { S.pos = p; return; }
    while (p + 1 < d.length) { if (d[p] === 0xFF && d[p + 1] !== 0 && d[p + 1] !== 0xFF && !(d[p + 1] >= 0xD0 && d[p + 1] <= 0xD7)) { S.pos = p; return; } p++; }
    S.pos = d.length;
  }

  /* progressive files: the inverse transform of every stored block, once all scans are in */
  function* finishCoefs(S) {
    var f = S.frame, bx, by, ci;
    for (ci = 0; ci < f.comps.length; ci++) {
      var c = f.comps[ci], q = S.qt[c.tq], K = c.K, Ks = c.Ks, KKs = c.KKs, cf = c.coefs, co, mr, mc, r, u;
      if (!q) throw bad("missing quantization table");
      for (by = 0; by < c.bh; by++) {
        for (bx = 0; bx < c.bw; bx++) {
          co = (by * c.bw + bx) * KKs;
          if (K === 8) idct8(cf, co, q, c.plane, by * 8 * c.pw + bx * 8, c.pw);
          else {
            mr = 0; mc = 0;
            for (r = 0; r < Ks; r++) for (u = 0; u < Ks; u++) if (cf[co + r * Ks + u] !== 0) { if (r > mr) mr = r; if (u > mc) mc = u; }
            idctRed(cf, co, Ks, q, c.plane, by * K * c.pw + bx * K, c.pw, K, Ks, mr + 1, mc + 1);
          }
        }
        if ((by & 15) === 15) yield 1;
      }
      c.coefs = null; c.hid = null;
    }
  }
  function* runAll(S) {
    var f = S.frame, first = true, g, r;
    for (;;) {
      try {
        if (!first && !parseMarkers(S)) break;
        first = false;
        g = decodeScan(S);
        for (r = g.next(); !r.done; r = g.next()) yield r.value;
        S.scansDone++;
      } catch (e) { if (S.scansDone === 0 || !f.progressive) throw e; break; } /* damaged or cut-off later scan: keep what the earlier scans gave */
    }
    if (f.progressive) { g = finishCoefs(S); for (r = g.next(); !r.done; r = g.next()) yield 1; }
  }

  /* ---- the decoded picture: component planes at the reduced size, converted to RGB rows on demand.
     Made by decode() it holds the whole reduced picture (any row can be asked for, in any order); made by stream() from a baseline file it
     holds three MCU rows only and decodes further as rows are asked for (in increasing order). ---- */
  function Picture(S, gen) {
    var f = S.frame, n = f.comps.length;
    this.S = S; this.gen = gen || null; this.streaming = !!gen; this.lastY = 0;
    this.w = f.ow; this.h = f.oh; this.ow = f.w; this.oh = f.h; this.den = S.den; this.orient = S.orient; this.icc = S.icc;
    this.ch = n === 1 ? 1 : 3; /* gray stays gray, colour comes out as RGB (CMYK is converted) */
    this.mode = n === 3 ? (S.adobe === 0 ? "rgb" : "ycc") : n === 4 ? (S.adobe === 2 ? "ycck" : "cmyk") : "gray";
    if (n === 3 && f.comps[0].id === 0x52 && f.comps[1].id === 0x47 && f.comps[2].id === 0x42) this.mode = "rgb";
    this.lines = null;
  }
  var YT = null;
  function yccTables() {
    if (YT) return YT;
    var crr = new Int32Array(256), cbb = new Int32Array(256), crg = new Int32Array(256), cbg = new Int32Array(256), i, x;
    for (i = 0; i < 256; i++) { x = i - 128; crr[i] = (91881 * x + 32768) >> 16; cbb[i] = (116130 * x + 32768) >> 16; crg[i] = -46802 * x; cbg[i] = -22554 * x + 32768; }
    return (YT = { crr: crr, cbb: cbb, crg: crg, cbg: cbg });
  }
  /* make sure the MCU rows needed for output row y are decoded */
  Picture.prototype.ensure = function (y) {
    var S = this.S, f = S.frame, need = 0, i, c, rr, m;
    if (y < this.lastY) throw err("order", "rows of a streamed picture must be read from top to bottom");
    this.lastY = y;
    for (i = 0; i < f.comps.length; i++) {
      c = f.comps[i]; rr = c.fy === 1 ? y : Math.min(c.chh - 1, ((y / c.fy) | 0) + 1);
      m = (rr / c.mr) | 0; if (m > need) need = m;
    }
    if (need >= f.mcusY) need = f.mcusY - 1;
    while (this.gen && S.mrows <= need) { if (this.gen.next().done) this.gen = null; }
  };
  /* one full-width row of a component at the output grid (fancy triangle upsampling where libjpeg uses it, otherwise replication) */
  Picture.prototype.compRow = function (ci, y, out) {
    var S = this.S, c = S.frame.comps[ci], pl = c.plane, pw = c.pw, w = this.w, cw = c.cw, fancy = S.K > 1, x, rr = c.ringRows, fx = c.fx, fy = c.fy, b, i;
    if (fx === 1 && fy === 1) { b = (y % rr) * pw; for (x = 0; x < w; x++) out[x] = pl[b + x]; return; }
    if (fx === 2 && fy === 1 && fancy && cw > 2) { hfancy(pl, (y % rr) * pw, cw, out, w); return; }
    if (fx === 2 && fy === 2 && fancy && cw > 2) {
      var sy = y >> 1, far = (y & 1) ? Math.min(c.chh - 1, sy + 1) : Math.max(0, sy - 1), a = (sy % rr) * pw, bb = (far % rr) * pw, last = cw - 1, t0, cur, nxt, prev;
      cur = 3 * pl[a] + pl[bb]; nxt = 3 * pl[a + 1] + pl[bb + 1];
      out[0] = (cur * 4 + 8) >> 4; if (w > 1) out[1] = (cur * 3 + nxt + 7) >> 4;
      for (i = 1; i < last; i++) {
        prev = cur; cur = nxt; nxt = 3 * pl[a + i + 1] + pl[bb + i + 1];
        if (2 * i < w) out[2 * i] = (cur * 3 + prev + 8) >> 4; if (2 * i + 1 < w) out[2 * i + 1] = (cur * 3 + nxt + 7) >> 4;
      }
      prev = cur; cur = nxt;
      if (2 * last < w) out[2 * last] = (cur * 3 + prev + 8) >> 4; if (2 * last + 1 < w) out[2 * last + 1] = (cur * 4 + 7) >> 4;
      return;
    }
    if (fx === 1 && fy === 2 && fancy) {
      var s2 = y >> 1, f2 = (y & 1) ? Math.min(c.chh - 1, s2 + 1) : Math.max(0, s2 - 1), bias = (y & 1) ? 2 : 1, na = (s2 % rr) * pw, fa = (f2 % rr) * pw;
      for (x = 0; x < w; x++) out[x] = (3 * pl[na + x] + pl[fa + x] + bias) >> 2;
      return;
    }
    var s3 = Math.min(c.chh - 1, (y / fy) | 0), base = (s3 % rr) * pw;
    if (fx === 1) { for (x = 0; x < w; x++) out[x] = pl[base + x]; return; }
    for (x = 0; x < w; x++) out[x] = pl[base + Math.min(cw - 1, (x / fx) | 0)];
  };
  function hfancy(pl, base, cw, out, w) {
    var i, last = cw - 1, v;
    out[0] = pl[base]; if (w > 1) out[1] = (pl[base] * 3 + pl[base + 1] + 2) >> 2;
    for (i = 1; i < last; i++) { v = 3 * pl[base + i]; if (2 * i < w) out[2 * i] = (v + pl[base + i - 1] + 1) >> 2; if (2 * i + 1 < w) out[2 * i + 1] = (v + pl[base + i + 1] + 2) >> 2; }
    if (2 * last < w) out[2 * last] = (3 * pl[base + last] + pl[base + last - 1] + 1) >> 2; if (2 * last + 1 < w) out[2 * last + 1] = pl[base + last];
  }
  /* rows y0 .. y0+n-1 as interleaved bytes (RGB, or gray), into out (Uint8Array/Uint8ClampedArray) */
  Picture.prototype.rows = function (y0, n, out) {
    var w = this.w, ch = this.ch, comps = this.S.frame.comps.length, mode = this.mode, T = yccTables(), r, x, y, yy, cb, cr, o, k, L, A, B, C, D, R, G, Bl, kk, kv, inv;
    if (!this.lines) { this.lines = []; for (k = 0; k < comps; k++) this.lines.push(new Uint8Array(w + 2)); }
    L = this.lines;
    for (r = 0; r < n; r++) {
      y = y0 + r; o = r * w * ch;
      if (this.gen) this.ensure(y); else if (this.streaming) this.lastY = y;
      if (comps === 1) { this.compRow(0, y, L[0]); A = L[0]; for (x = 0; x < w; x++) out[o + x] = A[x]; continue; }
      for (k = 0; k < comps; k++) this.compRow(k, y, L[k]);
      A = L[0]; B = L[1]; C = L[2]; D = comps === 4 ? L[3] : null;
      if (mode === "ycc" || mode === "ycck") {
        for (x = 0; x < w; x++, o += 3) {
          yy = A[x]; cb = B[x]; cr = C[x];
          R = yy + T.crr[cr]; G = yy + ((T.cbg[cb] + T.crg[cr]) >> 16); Bl = yy + T.cbb[cb];
          if (D) { kk = D[x]; R = 255 - (R < 0 ? 0 : R > 255 ? 255 : R); G = 255 - (G < 0 ? 0 : G > 255 ? 255 : G); Bl = 255 - (Bl < 0 ? 0 : Bl > 255 ? 255 : Bl); R = 255 - (R + kk > 255 ? 255 : R + kk); G = 255 - (G + kk > 255 ? 255 : G + kk); Bl = 255 - (Bl + kk > 255 ? 255 : Bl + kk); }
          out[o] = R < 0 ? 0 : R > 255 ? 255 : R; out[o + 1] = G < 0 ? 0 : G > 255 ? 255 : G; out[o + 2] = Bl < 0 ? 0 : Bl > 255 ? 255 : Bl;
        }
      } else if (mode === "rgb") { for (x = 0; x < w; x++, o += 3) { out[o] = A[x]; out[o + 1] = B[x]; out[o + 2] = C[x]; } }
      else { /* CMYK: Adobe files store it inverted, so the colour is C*K/255 */ inv = this.S.adobe >= 0; for (x = 0; x < w; x++, o += 3) { kv = D[x]; if (inv) { out[o] = (A[x] * kv / 255 + 0.5) | 0; out[o + 1] = (B[x] * kv / 255 + 0.5) | 0; out[o + 2] = (C[x] * kv / 255 + 0.5) | 0; } else { out[o] = ((255 - A[x]) * (255 - kv) / 255 + 0.5) | 0; out[o + 1] = ((255 - B[x]) * (255 - kv) / 255 + 0.5) | 0; out[o + 2] = ((255 - C[x]) * (255 - kv) / 255 + 0.5) | 0; } } }
    }
    return out;
  };
  Picture.prototype.toRaster = function () {
    var r = I.raster(this.w, this.h, this.ch), band = 64, y;
    for (y = 0; y < this.h; y += band) this.rows(y, Math.min(band, this.h - y), r.data.subarray(y * this.w * this.ch));
    return r;
  };
  Picture.prototype.free = function () { this.S.frame.comps.forEach(function (c) { c.plane = null; c.coefs = null; c.hid = null; }); this.lines = null; this.gen = null; };

  /* ---- entry points ---- */
  function budget(S, opt, stream) {
    var b = stream ? S.bytesStream : S.bytesFull;
    if (opt && opt.maxBytes && b > opt.maxBytes) { var e = tooLarge(S.frame, "the picture is too large to decode here"); e.bytes = b; throw e; }
  }
  function drive(S, ring) { alloc(S, ring); var g = runAll(S); while (!g.next().done); }
  /* whole picture, reduced by opt.scale (1, 2, 4 or 8) */
  function decode(d, opt) { var S = open(d, opt); budget(S, opt, false); drive(S, S.frame.mcusY); return new Picture(S, null); }
  /* a picture whose rows are read from top to bottom; baseline files are decoded as the rows are asked for and need almost no memory */
  function stream(d, opt) {
    var S = open(d, opt);
    if (S.streamable) { budget(S, opt, true); alloc(S, 3); return new Picture(S, decodeScan(S)); }
    budget(S, opt, false); drive(S, S.frame.mcusY); return new Picture(S, null);
  }
  /* like decode(), but gives the page's thread back every few milliseconds; opt.onProgress(0..1), opt.cancelled() */
  async function decodeAsync(d, opt) {
    opt = opt || {};
    var S = open(d, opt); budget(S, opt, false); alloc(S, S.frame.mcusY);
    var g = runAll(S), t0 = Date.now(), r;
    for (r = g.next(); !r.done; r = g.next()) {
      if (Date.now() - t0 > 40) {
        if (opt.cancelled && opt.cancelled()) throw err("cancelled", "cancelled");
        if (opt.onProgress) opt.onProgress(r.value);
        await new Promise(function (res) { setTimeout(res, 0); });
        t0 = Date.now();
      }
    }
    return new Picture(S, null);
  }
  /* what a decode would need, without decoding: size, kind, memory for a whole decode and for a streamed one */
  function info(d, scale) {
    var S = open(d, { scale: scale || 1 }), f = S.frame;
    return { w: f.w, h: f.h, ow: f.ow, oh: f.oh, comps: f.comps.length, progressive: f.progressive, streamable: S.streamable, orient: S.orient, icc: S.icc, bytesFull: S.bytesFull, bytesStream: S.bytesStream };
  }

  /* the largest reduction (1, 2, 4 or 8) that still leaves the picture at least tw x th */
  function pickScale(w, h, tw, th) {
    var s = 1; for (var d = 2; d <= 8; d *= 2) { if (Math.ceil(w / d) >= tw && Math.ceil(h / d) >= th) s = d; else break; }
    return s;
  }

  I.jpeg = { probe: probe, info: info, decode: decode, stream: stream, decodeAsync: decodeAsync, pickScale: pickScale, ZZ: ZZ, _idct8: idct8, _idctRed: idctRed };
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
