/* DTAhub original ZIP writer (store method, no compression). Used for "download all" in image and PDF tools.
   Works on the page and inside a Web Worker. Entries can hold bytes or a Blob, so a big archive is assembled from Blob parts and
   never has to exist as one array. More than 65 535 files or more than 4 GB switch to ZIP64 automatically. */
(function (root) {
  var T = null;
  function table() { if (!T) { T = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; } } return T; }
  /* crc32(bytes) or, to continue a running checksum, crc32(nextBytes, crcSoFar) */
  function crc(u8, prev) {
    var t = table(), r = prev === undefined ? 0xFFFFFFFF : (prev ^ 0xFFFFFFFF) >>> 0;
    for (var i = 0; i < u8.length; i++) r = t[(r ^ u8[i]) & 255] ^ (r >>> 8);
    return (r ^ 0xFFFFFFFF) >>> 0;
  }
  /* checksum of a Blob, read in 4 MB pieces */
  async function crcBlob(blob, onPiece) {
    var CH = 4194304, r;
    for (var p = 0; p < blob.size; p += CH) { r = crc(new Uint8Array(await blob.slice(p, Math.min(blob.size, p + CH)).arrayBuffer()), r); if (onPiece) onPiece(p); }
    return r === undefined ? 0 : r;
  }
  function dosTime(d) { return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]; }
  var M32 = 0xFFFFFFFF, LIM = M32; /* LIM: size/offset from which ZIP64 is used (lowered only by the tests) */
  /* entries: [{name, data: Uint8Array | Blob, size, crc}] with size and crc already known -> Blob */
  function assemble(entries) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0, used = {}, dt = dosTime(new Date());
    entries.forEach(function (f) {
      var name = f.name || "file", base = name, n = 1;
      while (used[name]) { n++; var i = base.lastIndexOf("."); name = i > 0 ? base.slice(0, i) + " (" + n + ")" + base.slice(i) : base + " (" + n + ")"; }
      used[name] = 1;
      var nb = enc.encode(name), size = f.size, big = size >= LIM, offBig = off >= LIM;
      var lx = big ? 20 : 0, h = new DataView(new ArrayBuffer(30)), hx = new DataView(new ArrayBuffer(lx));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, big ? 45 : 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dt[0], true); h.setUint16(12, dt[1], true);
      h.setUint32(14, f.crc, true); h.setUint32(18, big ? M32 : size, true); h.setUint32(22, big ? M32 : size, true); h.setUint16(26, nb.length, true); h.setUint16(28, lx, true);
      if (big) { hx.setUint16(0, 1, true); hx.setUint16(2, 16, true); hx.setBigUint64(4, BigInt(size), true); hx.setBigUint64(12, BigInt(size), true); }
      parts.push(new Uint8Array(h.buffer), nb, new Uint8Array(hx.buffer), f.data);
      var ex = (big ? 16 : 0) + (offBig ? 8 : 0), z = new DataView(new ArrayBuffer(46)), zx = new DataView(new ArrayBuffer(ex ? ex + 4 : 0));
      z.setUint32(0, 0x02014b50, true); z.setUint16(4, ex ? 45 : 20, true); z.setUint16(6, ex ? 45 : 20, true); z.setUint16(8, 0x0800, true); z.setUint16(10, 0, true); z.setUint16(12, dt[0], true); z.setUint16(14, dt[1], true);
      z.setUint32(16, f.crc, true); z.setUint32(20, big ? M32 : size, true); z.setUint32(24, big ? M32 : size, true); z.setUint16(28, nb.length, true); z.setUint16(30, ex ? ex + 4 : 0, true); z.setUint32(42, offBig ? M32 : off, true);
      if (ex) { var q = 0; zx.setUint16(q, 1, true); zx.setUint16(q + 2, ex, true); q += 4; if (big) { zx.setBigUint64(q, BigInt(size), true); zx.setBigUint64(q + 8, BigInt(size), true); q += 16; } if (offBig) zx.setBigUint64(q, BigInt(off), true); }
      central.push(new Uint8Array(z.buffer), nb, new Uint8Array(zx.buffer));
      off += 30 + lx + nb.length + size;
    });
    var cs = 0; central.forEach(function (c) { cs += c.length; });
    var cnt = entries.length, tail = [];
    if (cnt >= 0xFFFF || cs >= LIM || off >= LIM) { /* ZIP64 end records */
      var z64 = new DataView(new ArrayBuffer(56 + 20));
      z64.setUint32(0, 0x06064b50, true); z64.setBigUint64(4, 44n, true); z64.setUint16(12, 45, true); z64.setUint16(14, 45, true); z64.setUint32(16, 0, true); z64.setUint32(20, 0, true);
      z64.setBigUint64(24, BigInt(cnt), true); z64.setBigUint64(32, BigInt(cnt), true); z64.setBigUint64(40, BigInt(cs), true); z64.setBigUint64(48, BigInt(off), true);
      z64.setUint32(56, 0x07064b50, true); z64.setUint32(60, 0, true); z64.setBigUint64(64, BigInt(off + cs), true); z64.setUint32(72, 1, true);
      tail.push(new Uint8Array(z64.buffer));
    }
    var e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, Math.min(cnt, 0xFFFF), true); e.setUint16(10, Math.min(cnt, 0xFFFF), true); e.setUint32(12, cs >= LIM ? M32 : cs, true); e.setUint32(16, off >= LIM ? M32 : off, true);
    tail.push(new Uint8Array(e.buffer));
    return new Blob(parts.concat(central, tail), { type: "application/zip" });
  }
  /* files: [{name:"a.jpg", data:Uint8Array}] -> Blob (application/zip). Duplicate names get " (2)" etc. */
  function build(files) {
    return assemble(files.map(function (f) { return { name: f.name, data: f.data, size: f.data.length, crc: crc(f.data) }; }));
  }
  /* files: [{name, data: Uint8Array} or {name, blob: Blob}] -> Promise<Blob>. Blob entries are checksummed piece by piece. */
  async function buildAsync(files, onProgress) {
    var es = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i], d = f.blob || f.data;
      if (f.blob) es.push({ name: f.name, data: f.blob, size: f.blob.size, crc: await crcBlob(f.blob) });
      else es.push({ name: f.name, data: d, size: d.length, crc: crc(d) });
      if (onProgress && (i & 15) === 0) onProgress(i + 1, files.length);
    }
    if (onProgress) onProgress(files.length, files.length);
    return assemble(es);
  }
  root.DTAzip = { crc32: crc, crcBlob: crcBlob, build: build, buildAsync: buildAsync, _assemble: assemble, _limit: function (n) { LIM = n; } };
  if (typeof module !== "undefined" && module.exports) module.exports = root.DTAzip; /* for the Node tests */
})(typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : globalThis);
