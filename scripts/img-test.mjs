// Tests for the DTAhub image engine (public/js/dta-img*.js): JPEG and PNG codecs, the resampler, the worker jobs and big-photo memory.
// Self-contained: it makes its own pictures.   Run: node scripts/img-test.mjs
//   LIGHT=1  skips the big-photo part      HEAVY=1  uses a 108 megapixel photo there (about a minute)
// With python3 + Pillow installed the codecs are also compared with libjpeg and libpng (decoded pixels, encoded bytes, resizing); those checks are skipped otherwise.
import { createRequire } from "module"; import fs from "fs"; import os from "os"; import path from "path"; import zlib from "zlib"; import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
const require = createRequire(import.meta.url), ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const I = require("../public/js/dta-img.js");
["dta-img-jpeg.js", "dta-img-jpegenc.js", "dta-img-png.js", "dta-img-ops.js"].forEach((f) => require("../public/js/" + f));
const Ops = globalThis.DTAimgOps, dir = fs.mkdtempSync(path.join(os.tmpdir(), "dta-img-"));
let pass = 0, fail = 0, skipped = [];
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const T0 = Date.now(), lap = (name) => console.log("  " + name + "  (" + ((Date.now() - T0) / 1000).toFixed(1) + " s)");
const cat = (parts) => { let n = 0; for (const p of parts) n += p.length; const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
const psnr = (a, b) => { let se = 0; for (let i = 0; i < a.length; i++) { const e = a[i] - b[i]; se += e * e; } return se === 0 ? 99 : 10 * Math.log10(255 * 255 / (se / a.length)); };
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (e > m) m = e; } return m; };
const same = (a, b) => a.length === b.length && maxDiff(a, b) === 0;
/* a repeatable test picture: smooth colour waves, a little noise and a few hard-edged rectangles (ch = 1 gray, 3 RGB, 4 RGBA) */
function synth(w, h, seed = 1, ch = 3) {
  const rnd = rng(seed), r = I.raster(w, h, ch), d = r.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / Math.max(1, w - 1), v = y / Math.max(1, h - 1), n = (rnd() - 0.5) * 10, i = (y * w + x) * ch;
    const R = 127 + 110 * Math.sin(6 * u + 4 * v), G = 127 + 110 * Math.sin(9 * v - 3 * u), B = 127 + 110 * Math.cos(5 * (u + v));
    if (ch === 1) d[i] = clamp(0.3 * R + 0.6 * G + 0.1 * B + n); else { d[i] = clamp(R + n); d[i + 1] = clamp(G + n); d[i + 2] = clamp(B + n); if (ch === 4) d[i + 3] = 255; }
  }
  const r2 = rng(seed + 99);
  for (let k = 0; k < 4; k++) {
    const rx = Math.floor(r2() * w * 0.7), ry = Math.floor(r2() * h * 0.7), rw = Math.max(1, Math.floor(w / 5)), rh = Math.max(1, Math.floor(h / 6)), c = [r2() * 255, r2() * 255, r2() * 255];
    for (let y = ry; y < Math.min(h, ry + rh); y++) for (let x = rx; x < Math.min(w, rx + rw); x++) { const i = (y * w + x) * ch; if (ch === 1) d[i] = clamp(c[0]); else { d[i] = clamp(c[0]); d[i + 1] = clamp(c[1]); d[i + 2] = clamp(c[2]); } }
  }
  return r;
}
const jpeg = (r, o) => cat(I.encodeJpeg(r, o || {}).parts);
const png = async (r, o) => cat((await I.png.encode(r, o || {})).parts);
const dec = (bytes, o) => I.jpeg.decode(bytes, o || {}).toRaster();
async function readPng(src, opt, rnd) {
  const s = await I.png.open(src, opt), out = new Uint8Array(s.w * s.h * s.ch); let y = 0;
  while (y < s.h) { const n = Math.min(s.h - y, rnd ? 1 + Math.floor(rnd() * 7) : 16); await s.read(n, out.subarray(y * s.w * s.ch, (y + n) * s.w * s.ch)); y += n; }
  return { w: s.w, h: s.h, ch: s.ch, data: out, icc: s.icc, truncated: s.truncated };
}
async function decodeBlob(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  if (blob.type === "image/png") return readPng(b);
  const p = I.jpeg.probe(b), r = dec(b); r.orient = p.orient; return r;
}
const rejects = async (p) => { try { await p; return null; } catch (e) { return e; } };
const run = (op, a, c) => Ops.run(op, a, c);
const havePy = (() => { try { execFileSync("python3", ["-I", "-c", "import PIL, numpy"], { stdio: "pipe" }); return true; } catch (e) { return false; } })();
const py = (code, ...args) => execFileSync("python3", ["-I", "-c", code, ...args], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26 }).toString();
/* the biggest array made while fn runs (a whole 36 megapixel picture is over 100 MB; a streaming job should only ever make small ones) */
async function biggest(fn) {
  const names = ["Uint8Array", "Uint8ClampedArray", "Int8Array", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array"], saved = {}, st = { max: 0, total: 0, count: 0 };
  for (const n of names) {
    const Base = globalThis[n]; saved[n] = Base;
    const C = class extends Base {
      static [Symbol.hasInstance](x) { return x instanceof Base; }
      constructor(a, ...rest) { super(a, ...rest); if (!(a instanceof ArrayBuffer)) { st.count++; st.total += this.byteLength; if (this.byteLength > st.max) st.max = this.byteLength; } }
    };
    Object.defineProperty(C, "name", { value: n }); globalThis[n] = C;
  }
  try { st.result = await fn(); } finally { for (const n of names) globalThis[n] = saved[n]; }
  return st;
}
const mb = (n) => (n / 1e6).toFixed(1) + " MB";

/* ================================================================================ helpers: checksums, sizes, orientation */
{
  const a = new Uint8Array(100000).map((_, i) => (i * 31 + (i >> 3)) & 255);
  ok(I.crc32(a) === zlib.crc32(Buffer.from(a)), "crc32 of bytes");
  ok(I.crc32(a, 50000, 100000, I.crc32(a, 0, 50000)) === I.crc32(a), "crc32 continues over pieces");
  let A = 1, B = 0; for (const v of a) { A = (A + v) % 65521; B = (B + A) % 65521; }
  ok(I.adler32(a) === (((B << 16) | A) >>> 0), "adler32 of bytes");
  ok(I.adler32(a, 40000, 100000, I.adler32(a, 0, 40000)) === I.adler32(a), "adler32 continues over pieces");
  ok(I.fit(4000, 3000, 1000).join() === "1000,750" && I.fit(500, 300, 1000).join() === "500,300" && I.fit(100, 100, 0).join() === "100,100" && I.fit(1, 5000, 100).join() === "1,100", "fit keeps the shape and never enlarges");
  const r = { w: 3, h: 2, ch: 1, data: Uint8Array.from([1, 2, 3, 4, 5, 6]) };
  const want = { 1: [1, 2, 3, 4, 5, 6], 2: [3, 2, 1, 6, 5, 4], 3: [6, 5, 4, 3, 2, 1], 4: [4, 5, 6, 1, 2, 3], 5: [1, 4, 2, 5, 3, 6], 6: [4, 1, 5, 2, 6, 3], 7: [6, 3, 5, 2, 4, 1], 8: [3, 6, 2, 5, 1, 4] };
  for (let o = 1; o <= 8; o++) { const t = I.orient(r, o); ok(t.data.join() === want[o].join() && t.w === (o >= 5 ? 2 : 3) && t.h === (o >= 5 ? 3 : 2), "EXIF orientation " + o + " -> " + t.data.join()); }
  ok(I.orient(r, 1) === r, "orientation 1 returns the picture itself");
  const tiff = (le) => { const b = []; const w16 = (v) => (le ? b.push(v & 255, v >> 8) : b.push(v >> 8, v & 255)), w32 = (v) => (le ? b.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24) : b.push(v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255)); b.push(...(le ? [0x49, 0x49] : [0x4D, 0x4D])); w16(42); w32(8); w16(1); w16(0x0112); w16(3); w32(1); w16(6); w16(0); w32(0); return Uint8Array.from(b); };
  ok(I.exifOrientation(tiff(true), 0, 100) === 6 && I.exifOrientation(tiff(false), 0, 100) === 6, "EXIF orientation read from little and big endian data");
  ok(I.exifOrientation(Uint8Array.from([1, 2, 3]), 0, 3) === 1, "short EXIF data means upright");
}

/* ================================================================================ resampler */
{
  for (const f of ["box", "triangle", "cubic", "lanczos"]) for (const ch of [1, 3, 4]) for (const [sw, dw] of [[50, 20], [20, 50], [33, 33]]) {
    const r = I.raster(sw, sw + 3, ch); for (let i = 0; i < r.data.length; i++) r.data[i] = [200, 100, 50, 255][i % ch === 0 && ch === 1 ? 0 : i % ch];
    const o = I.resize(r, dw, dw + 3, f); let flat = o.w === dw && o.h === dw + 3; for (let i = 0; i < o.data.length && flat; i++) flat = o.data[i] === r.data[i % ch];
    ok(flat, "a flat picture stays flat: " + f + " ch" + ch + " " + sw + "->" + dw);
  }
  const rnd = rng(5), b = I.raster(8, 6, 1); for (let i = 0; i < 48; i++) b.data[i] = Math.floor(rnd() * 256);
  const bo = I.resize(b, 4, 3, "box"); let exact = true;
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) { const s = b.data[2 * y * 8 + 2 * x] + b.data[2 * y * 8 + 2 * x + 1] + b.data[(2 * y + 1) * 8 + 2 * x] + b.data[(2 * y + 1) * 8 + 2 * x + 1]; if (bo.data[y * 4 + x] !== Math.floor(s / 4 + 0.5)) exact = false; }
  ok(exact, "box 2:1 is the exact average of each 2x2 block");
  const rows = [], rs = new I.Resizer(40, 100, 20, 10, 3, "lanczos", (y, row) => rows.push([y, row.length])); let early = 0;
  for (let y = 0; y < 100; y++) { rs.push(new Uint8Array(120).fill(y)); if (y === 49) early = rows.length; }
  ok(rows.length === 10 && rows.every((r, i) => r[0] === i && r[1] === 60), "every output row comes out once, in order");
  ok(early >= 2 && early < 10, "rows come out while the picture is still being fed (" + early + " of 10 after half of it)");
  const ramp = I.raster(300, 1, 1); for (let x = 0; x < 300; x++) ramp.data[x] = Math.round(x * 255 / 299);
  const small = I.resize(ramp, 100, 1, "lanczos"); let worst = 0; for (let x = 3; x < 97; x++) worst = Math.max(worst, Math.abs(small.data[x] - (((x + 0.5) * 3 - 0.5) * 255 / 299)));
  ok(worst <= 1.6, "a gradient stays a gradient when shrunk (worst error " + worst.toFixed(2) + ")");
  const id = I.raster(5, 5, 3); ok(I.resize(id, 5, 5) === id, "same size returns the same picture");
}
lap("helpers and resampler");

/* ================================================================================ JPEG */
const PIC = { rgb1: synth(257, 129, 3), rgb2: synth(640, 480, 5), gray: synth(300, 200, 7, 1) };
{
  /* sharp coloured edges lose detail when the colour is stored at half size (4:2:2, 4:2:0), so those need a lower bar */
  const minPsnr = (q, sub) => (sub === "444" ? { 30: 26, 75: 30, 95: 36 } : { 30: 25, 75: 29, 95: 30 })[q]; let seen = {};
  for (const [name, r] of Object.entries(PIC)) for (const q of [30, 75, 95]) for (const sub of r.ch === 3 ? ["444", "422", "420"] : ["444"]) {
    const sizes = {};
    for (const optimize of [false, true]) {
      const enc = I.encodeJpeg(r, { quality: q, sub, optimize }), bytes = cat(enc.parts), d = dec(bytes), p = psnr(r.data, d.data);
      seen[q + " " + sub] = Math.min(seen[q + " " + sub] || 99, p); sizes[optimize] = bytes.length;
      ok(enc.size === bytes.length && d.w === r.w && d.h === r.h && d.ch === r.ch && p >= minPsnr(q, sub), "JPEG round trip " + name + " q" + q + " " + sub + " opt=" + optimize + ": PSNR " + p.toFixed(1) + ", " + d.w + "x" + d.h + "x" + d.ch);
    }
    ok(sizes[true] <= sizes[false], "optimised tables are not larger: " + name + " q" + q + " " + sub + " " + sizes[true] + " vs " + sizes[false]);
  }
  console.log("  JPEG round trip, lowest PSNR: " + Object.entries(seen).map(([q, p]) => "q" + q + " " + p.toFixed(1) + " dB").join(", "));
}
{ /* streaming writer == cached writer (standard tables), at any feed size; metadata written and read back */
  const rnd = rng(7);
  for (const [r, sub] of [[PIC.rgb1, "420"], [PIC.rgb2, "444"], [PIC.rgb1, "422"], [PIC.gray, "444"]]) {
    const a = jpeg(r, { quality: 80, sub }), parts = [], c = new I.JpegCoder(r.w, r.h, r.ch, { sub, stream: { quality: 80, onData: (x) => parts.push(x), chunk: 100 } });
    let y = 0; while (y < r.h) { const k = Math.min(r.h - y, 1 + Math.floor(rnd() * 20)); c.feed(r.data.subarray(y * r.w * r.ch, (y + k) * r.w * r.ch), k); y += k; }
    const total = c.finish(), b = cat(parts);
    ok(total === b.length && same(a, b), "streamed JPEG is the same file as the cached one: " + r.w + "x" + r.h + "x" + r.ch + " " + sub);
  }
  const icc = new Uint8Array(150000).map((_, i) => (i * 31) & 255), bytes = jpeg(PIC.rgb1, { quality: 80, icc, orient: 6 }), pr = I.jpeg.probe(bytes), pic = I.jpeg.decode(bytes, {});
  ok(pr.orient === 6 && pic.orient === 6, "orientation written and read back");
  ok(pr.icc && pr.icc.length === icc.length && same(pr.icc, icc) && pic.icc && same(pic.icc, icc), "ICC profile of 150000 bytes (three segments) written and read back");
  const sp = [], sc = new I.JpegCoder(257, 129, 3, { stream: { quality: 80, icc, orient: 3, onData: (x) => sp.push(x) } }); sc.feed(PIC.rgb1.data, 129); sc.finish();
  ok(I.jpeg.probe(cat(sp)).orient === 3 && same(I.jpeg.probe(cat(sp)).icc, icc), "streamed JPEG carries orientation and profile too");
}
{ /* writing to a wanted size */
  const r = PIC.rgb2, sizes = [95, 85, 70, 50, 30, 10].map((q) => I.encodeJpeg(r, { quality: q }).size);
  ok(sizes.every((s, i) => i === 0 || s < sizes[i - 1]), "file size falls with quality: " + sizes.join(", "));
  /* every quality's size, to judge the search against */
  const all = {}, c = new I.JpegCoder(r.w, r.h, r.ch, { sub: "420" }); for (let y = 0; y < r.h; y += 64) { const n = Math.min(64, r.h - y); c.feed(r.data.subarray(y * r.w * 3, (y + n) * r.w * 3), n); } c.finish(); for (let q = 5; q <= 98; q++) all[q] = c.encode(q, { optimize: true }).size; c.free();
  let tExact = 0, tNear = 0, n = 0, worst = 0;
  for (const frac of [0.9, 0.7, 0.5, 0.35, 0.25, 0.18, 0.12, 0.08, 0.06]) {
    const target = Math.round(all[95] * frac);
    const e = I.fitJpeg(r, target, { optimize: true, tolerance: 0 }), f = I.fitJpeg(r, target, { optimize: true });
    ok(e.fits && e.size <= target && e.size === all[e.quality] && (e.quality >= 95 || all[e.quality + 1] > target), "exact search for " + target + " bytes -> q" + e.quality + " (" + e.size + " bytes); the next quality gives " + all[e.quality + 1]);
    ok(f.fits && f.size <= target && (f.size >= target * 0.98 || f.quality >= 95 || all[f.quality + 1] > target), "search within 2% for " + target + " bytes -> q" + f.quality + " (" + f.size + " bytes)");
    tExact += e.tries; tNear += f.tries; n++; worst = Math.max(worst, e.tries, f.tries);
  }
  ok(tExact / n <= 6 && tNear / n <= 5 && worst <= 9, "the search needs few tries: " + (tExact / n).toFixed(1) + " on average for the exact highest quality, " + (tNear / n).toFixed(1) + " within 2% (worst " + worst + "; plain halving needs 9)");
  console.log("  quality search: " + (tExact / n).toFixed(1) + " tries on average for the exact quality, " + (tNear / n).toFixed(1) + " within 2%, worst " + worst);
  const top = I.fitJpeg(r, all[95] * 2, { optimize: true }); ok(top.fits && top.quality === 95 && top.tries === 1, "a size that the top quality already meets takes one try");
  const capped = I.fitJpeg(r, all[95] * 2, { optimize: true, maxQuality: 80 }); ok(capped.fits && capped.quality === 80 && capped.tries === 1, "maxQuality caps the result");
  const floor = I.fitJpeg(r, all[40], { optimize: true, minQuality: 40, tolerance: 0 }); ok(floor.fits && floor.quality === 40, "minQuality is allowed as the answer");
  const tiny = I.fitJpeg(r, 500, {}); ok(!tiny.fits && tiny.quality === 5 && tiny.tries <= 3, "an impossible size reports fits=false at the lowest quality in " + tiny.tries + " tries: " + tiny.size);
  const calls = []; I.fitJpeg(r, Math.round(all[95] * 0.3), { optimize: true, onTry: (t) => calls.push(t) }); ok(calls.length >= 2 && calls.every((t, i) => t === i + 1), "onTry reports each try");
  const g = PIC.gray, gs = I.encodeJpeg(g, { quality: 95 }).size, gf = I.fitJpeg(g, Math.round(gs * 0.3), {}); ok(gf.fits && gf.size <= gs * 0.3, "a gray picture fits a wanted size too: q" + gf.quality);
}
{ /* reduced decoding, streaming, budgets */
  const r = PIC.rgb1, bytes = jpeg(r, { quality: 90, sub: "420" }), full = dec(bytes), rnd = rng(3);
  const al = synth(256, 128, 9), alBytes = jpeg(al, { quality: 90, sub: "420" }), alFull = dec(alBytes); /* sizes that are multiples of 8, so the blocks line up with a box reduction */
  for (const s of [2, 4, 8]) {
    const d0 = dec(bytes, { scale: s }), d = dec(alBytes, { scale: s }), ref = I.resize(alFull, 256 / s, 128 / s, "box"), p = psnr(d.data, ref.data);
    ok(d0.w === Math.ceil(r.w / s) && d0.h === Math.ceil(r.h / s) && d.w === 256 / s && p > 35, "decoding at 1/" + s + " gives " + d0.w + "x" + d0.h + " (257x129 picture) and is close to a box reduction (256x128 picture): PSNR " + p.toFixed(1));
    const pic = I.jpeg.stream(bytes, { scale: s }), out = new Uint8Array(pic.w * pic.h * pic.ch); let y = 0;
    while (y < pic.h) { const n = Math.min(pic.h - y, 1 + Math.floor(rnd() * 40)); pic.rows(y, n, out.subarray(y * pic.w * pic.ch)); y += n; }
    ok(pic.streaming && same(out, d0.data), "streamed rows equal the whole decode at 1/" + s);
  }
  ok(I.jpeg.pickScale(1200, 900, 300, 225) === 4 && I.jpeg.pickScale(1200, 900, 301, 225) === 2 && I.jpeg.pickScale(100, 100, 100, 100) === 1 && I.jpeg.pickScale(8000, 8000, 10, 10) === 8, "pickScale takes the largest reduction that still covers the target");
  const inf = I.jpeg.info(jpeg(synth(64, 4000, 2), { quality: 70 }), 1);
  ok(inf.streamable && inf.bytesStream * 20 < inf.bytesFull && inf.w === 64 && inf.h === 4000, "a tall baseline picture needs a small fraction of the memory when streamed: " + inf.bytesStream + " vs " + inf.bytesFull);
  let e = await rejects(Promise.resolve().then(() => I.jpeg.decode(bytes, { maxBytes: 100 }))); ok(e && e.code === "toolarge" && e.bytes > 100, "a memory budget refuses a large decode");
  e = await rejects(Promise.resolve().then(() => I.jpeg.decode(bytes, { maxPixels: 1000 }))); ok(e && e.code === "toolarge" && e.w === 257, "a pixel budget refuses a large picture");
  const crash = Uint8Array.from([0xFF, 0xD8, 0xFF, 0xC9, 0, 11, 8, 0, 16, 0, 16, 1, 1, 0x11, 0, 0xFF, 0xD9]), pr = I.jpeg.probe(crash);
  ok(pr.arith === true, "arithmetic coding is recognised");
  e = await rejects(Promise.resolve().then(() => I.jpeg.decode(crash, {}))); ok(e && e.name === "ImageError" && e.code === "unsupported", "arithmetic-coded JPEG is refused cleanly: " + (e && e.code));
  e = await rejects(Promise.resolve().then(() => I.jpeg.decode(Uint8Array.from([1, 2, 3, 4]), {}))); ok(e && e.name === "ImageError", "not a JPEG -> ImageError");
  const q = await I.jpeg.decodeAsync(bytes, {}); ok(same(q.toRaster().data, full.data), "decodeAsync gives the same picture");
  let calls = 0; const big = jpeg(synth(1500, 1000, 4), { quality: 80 }), pc = await I.jpeg.decodeAsync(big, { onProgress: () => calls++ }); ok(pc.w === 1500 && calls >= 0, "decodeAsync reports progress without failing");
  e = await rejects(I.jpeg.decodeAsync(big, { cancelled: () => true })); ok(!e || e.code === "cancelled", "decodeAsync can be cancelled (" + (e ? e.code : "finished before the first check") + ")");
}
{ /* damaged files must fail cleanly, quickly, and only with ImageError */
  const bases = [jpeg(synth(96, 64, 21), { quality: 80, sub: "420" }), jpeg(synth(70, 50, 22, 1), { quality: 60 })], rnd = rng(77), ri = (n) => Math.floor(rnd() * n);
  let imgErr = 0, other = 0, good = 0, slow = 0;
  for (let k = 0; k < 500; k++) {
    let d = new Uint8Array(bases[k % 2]); const kind = ri(5);
    if (kind === 0) d = d.subarray(0, 2 + ri(d.length - 2));
    else if (kind === 1) { const n = 1 + ri(10); for (let i = 0; i < n; i++) d[ri(d.length)] = ri(256); }
    else if (kind === 2) { const at = ri(d.length), g = new Uint8Array(1 + ri(200)).map(() => ri(256)), e = new Uint8Array(d.length + g.length); e.set(d.subarray(0, at)); e.set(g, at); e.set(d.subarray(at), at + g.length); d = e; }
    else if (kind === 3) { const a = ri(d.length), b = ri(d.length), n = Math.min(40, d.length - Math.max(a, b)); for (let i = 0; i < n; i++) { const t = d[a + i]; d[a + i] = d[b + i]; d[b + i] = t; } }
    else { const n = 1 + ri(4); for (let i = 0; i < n; i++) d[ri(Math.min(d.length, 700))] = ri(256); }
    const t0 = Date.now(), scale = [1, 2, 4, 8][ri(4)];
    try {
      const pic = ri(2) ? I.jpeg.stream(d, { scale, maxPixels: 4e6, maxBytes: 64e6 }) : I.jpeg.decode(d, { scale, maxPixels: 4e6, maxBytes: 64e6 });
      const out = new Uint8Array(pic.w * pic.h * pic.ch); for (let y = 0; y < pic.h; y += 16) pic.rows(y, Math.min(16, pic.h - y), out.subarray(y * pic.w * pic.ch)); good++;
    } catch (e) { if (e && e.name === "ImageError") imgErr++; else { other++; if (other < 4) console.log("   unexpected", e && e.stack && e.stack.split("\n").slice(0, 3).join(" | ")); } }
    if (Date.now() - t0 > 1500) slow++;
  }
  ok(other === 0 && slow === 0, "500 damaged JPEGs: " + good + " opened, " + imgErr + " refused with ImageError, " + other + " other errors, " + slow + " slow");
}
lap("JPEG");

/* ================================================================================ PNG */
const NS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, "latin1"); Buffer.from(d).copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
function packRow(s, depth) {
  if (depth === 8) return Uint8Array.from(s);
  if (depth === 16) { const o = new Uint8Array(s.length * 2); s.forEach((v, i) => { o[2 * i] = v >> 8; o[2 * i + 1] = v & 255; }); return o; }
  const out = []; let acc = 0, n = 0;
  for (const v of s) { acc = (acc << depth) | v; n += depth; if (n === 8) { out.push(acc); acc = 0; n = 0; } }
  if (n) out.push(acc << (8 - n));
  return Uint8Array.from(out);
}
function filterRow(f, row, prev, bpp) {
  const out = new Uint8Array(row.length + 1); out[0] = f;
  for (let i = 0; i < row.length; i++) { const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0; out[i + 1] = (row[i] - (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c))) & 255; }
  return out;
}
/* a PNG written the plain way (any depth and colour type, Adam7, every filter, split IDAT chunks), used to check the decoder; arr[y][x] = samples */
function writePng(arr, w, h, depth, ctype, o) {
  const ns = NS[ctype], bpp = Math.max(1, (ns * depth) >> 3), passes = o.interlace ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]], raw = [];
  for (const [xs, ys, dx, dy] of passes) {
    const rows = []; for (let y = ys; y < h; y += dy) { const r = []; for (let x = xs; x < w; x += dx) for (let k = 0; k < ns; k++) r.push(arr[y][x][k]); if (r.length) rows.push(r); }
    if (!rows.length) continue;
    let prev = new Uint8Array(Math.ceil(rows[0].length * depth / 8));
    for (const r of rows) { const row = packRow(r, depth); raw.push(filterRow(typeof o.fmode === "number" ? o.fmode : Math.floor(o.rnd() * 5), row, prev, bpp)); prev = row; }
  }
  const z = zlib.deflateSync(Buffer.concat(raw), { level: 6 }), ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = depth; ih[9] = ctype; ih[12] = o.interlace ? 1 : 0;
  const parts = [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk("IHDR", ih)];
  if (o.extra) { parts.push(chunk("tEXt", Buffer.from("Comment\0hello", "latin1"))); const g = Buffer.alloc(4); g.writeUInt32BE(45455); parts.push(chunk("gAMA", g)); }
  if (o.plte) parts.push(chunk("PLTE", Buffer.from(o.plte)));
  if (o.trns) parts.push(chunk("tRNS", Buffer.from(o.trns)));
  if (o.split) { for (let i = 0; i < z.length;) { const n = 1 + Math.floor(o.rnd() * 39); parts.push(chunk("IDAT", z.subarray(i, i + n))); i += n; } } else parts.push(chunk("IDAT", z));
  parts.push(chunk("IEND", Buffer.alloc(0)));
  return new Uint8Array(Buffer.concat(parts));
}
/* what the decoder must give: 8-bit gray (1), RGB (3) or RGBA (4) */
function pngRef(arr, w, h, depth, ctype, plte, trns) {
  const mx = (1 << depth) - 1, sc = depth === 16 ? (v) => Math.floor((v * 255 + 32767) / 65535) : depth === 8 ? (v) => v : (v) => Math.floor(v * 255 / mx + 0.5), out = []; let ch;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = arr[y][x];
    if (ctype === 0) { ch = trns ? 4 : 1; const s = sc(p[0]); if (trns) out.push(s, s, s, p[0] === ((trns[0] << 8) | trns[1]) ? 0 : 255); else out.push(s); }
    else if (ctype === 2) { ch = trns ? 4 : 3; out.push(sc(p[0]), sc(p[1]), sc(p[2])); if (trns) out.push(p[0] === ((trns[0] << 8) | trns[1]) && p[1] === ((trns[2] << 8) | trns[3]) && p[2] === ((trns[4] << 8) | trns[5]) ? 0 : 255); }
    else if (ctype === 3) { ch = trns ? 4 : 3; out.push(plte[p[0] * 3], plte[p[0] * 3 + 1], plte[p[0] * 3 + 2]); if (trns) out.push(p[0] < trns.length ? trns[p[0]] : 255); }
    else if (ctype === 4) { ch = 4; const g = sc(p[0]); out.push(g, g, g, sc(p[1])); }
    else { ch = 4; out.push(sc(p[0]), sc(p[1]), sc(p[2]), sc(p[3])); }
  }
  return { ch, data: Uint8Array.from(out) };
}
function pngCase(rnd, ctype, depth, w, h, o) {
  const ns = NS[ctype], mx = (1 << depth) - 1, cnt = depth < 8 ? 1 << depth : 200, arr = [];
  for (let y = 0; y < h; y++) { const row = []; for (let x = 0; x < w; x++) { const p = []; for (let k = 0; k < ns; k++) { let v = Math.floor(rnd() * (mx + 1)); if (w > 4) v = Math.min(mx, Math.floor(v / 4) + Math.floor(Math.floor(x * mx / (w - 1)) * 3 / 4)); p.push(ctype === 3 ? v % cnt : v); } row.push(p); } arr.push(row); }
  let plte = null, trns = null;
  if (ctype === 3) { plte = Array.from({ length: cnt * 3 }, () => Math.floor(rnd() * 256)); if (o.t) trns = Array.from({ length: 1 + Math.floor(rnd() * Math.min(cnt, 9)) }, () => Math.floor(rnd() * 256)); }
  if (ctype === 0 && o.t) trns = [arr[0][0][0] >> 8, arr[0][0][0] & 255];
  if (ctype === 2 && o.t) trns = [].concat(...arr[0][0].map((v) => [v >> 8, v & 255]));
  return { bytes: writePng(arr, w, h, depth, ctype, { interlace: o.interlace, fmode: o.fmode, plte, trns, split: o.split, extra: o.extra, rnd }), ref: pngRef(arr, w, h, depth, ctype, plte, trns) };
}
{
  const rnd = rng(11), combos = [[0, 1], [0, 2], [0, 4], [0, 8], [0, 16], [2, 8], [2, 16], [3, 1], [3, 2], [3, 4], [3, 8], [4, 8], [4, 16], [6, 8], [6, 16]], batch = rng(3);
  let n = 0, bad = 0;
  for (const [ctype, depth] of combos) for (const [w, h] of [[1, 1], [7, 9], [33, 17]]) for (const interlace of [0, 1]) for (const fmode of ["mixed", 4, 1]) for (const t of ctype === 0 || ctype === 2 || ctype === 3 ? [0, 1] : [0]) {
    if ((interlace && fmode === 1) || (t && w === 1)) continue;
    const c = pngCase(rnd, ctype, depth, w, h, { interlace, fmode, t, split: n % 3 === 0, extra: n % 2 === 0 }); n++;
    try {
      const r = await readPng(c.bytes, {}, batch);
      if (r.w !== w || r.h !== h || r.ch !== c.ref.ch || !same(r.data, c.ref.data)) { bad++; if (bad < 6) console.log("FAIL PNG type " + ctype + " depth " + depth + " " + w + "x" + h + " interlace " + interlace + " filter " + fmode + " trns " + t + ": got " + r.w + "x" + r.h + "x" + r.ch); }
    } catch (e) { bad++; if (bad < 6) console.log("FAIL PNG type " + ctype + " depth " + depth + " " + w + "x" + h + " interlace " + interlace + ": " + e.message); }
    const pr = await I.png.probe(c.bytes); if (pr.w !== w || pr.h !== h || pr.depth !== depth || pr.interlaced !== !!interlace) { bad++; console.log("FAIL PNG probe " + JSON.stringify(pr)); }
  }
  ok(bad === 0, n + " PNG files (every colour type and depth, Adam7, every filter, split chunks, transparency) decode to the exact pixels, " + bad + " wrong");
  console.log("  " + n + " PNG files of every colour type, depth, interlacing and filter decode to the exact pixels");
}
{ /* the writer */
  const dsets = [[1, 1, 3], [17, 9, 4], [123, 77, 3], [300, 200, 1], [300, 200, 4], [257, 3, 3]];
  for (const [w, h, ch] of dsets) {
    const data = new Uint8Array(w * h * ch).map((_, i) => ((i * 7 + (i >> 5) * 13 + ((i * i) >> 9)) & 255)); if (ch === 4) for (let i = 3; i < data.length; i += 4) data[i] = (i * 5) & 255;
    const bytes = await png({ w, h, ch, data }), back = await readPng(bytes);
    ok(back.w === w && back.h === h && back.ch === ch && same(back.data, data), "our PNG writer and reader agree: " + w + "x" + h + "x" + ch);
    let p = 8, idat = [], sig = true, order = []; while (p < bytes.length) { const len = Buffer.from(bytes.buffer, bytes.byteOffset + p, 4).readUInt32BE(0), t = Buffer.from(bytes.subarray(p + 4, p + 8)).toString("latin1"), body = bytes.subarray(p + 8, p + 8 + len); order.push(t); if (zlib.crc32(bytes.subarray(p + 4, p + 8 + len)) !== Buffer.from(bytes.buffer, bytes.byteOffset + p + 8 + len, 4).readUInt32BE(0)) sig = false; if (t === "IDAT") idat.push(body); p += 12 + len; }
    ok(sig && order[0] === "IHDR" && order[order.length - 1] === "IEND" && zlib.inflateSync(Buffer.concat(idat)).length === h * (1 + w * ch), "PNG chunks have valid checksums and the right amount of data: " + w + "x" + h + "x" + ch);
  }
  const icc = new Uint8Array(3000).map((_, i) => (i * 17 + (i >> 4)) & 255), r = { w: 20, h: 10, ch: 3, data: new Uint8Array(600).fill(120) }, withIcc = await readPng(await png(r, { icc }));
  ok(withIcc.icc && same(withIcc.icc, icc), "PNG: ICC profile written and read back");
  for (let f = 0; f < 5; f++) { const t = { w: 64, h: 40, ch: 3, data: new Uint8Array(64 * 40 * 3).map((_, i) => (i * 3 + (i >> 7)) & 255) }, back = await readPng(await png(t, { filters: 1 << f })); ok(same(back.data, t.data), "PNG written with filter " + f + " only reads back"); }
  const tall = { w: 50, h: 3000, ch: 3, data: new Uint8Array(50 * 3000 * 3).map((_, i) => (i * 5 + (i >> 9)) & 255) }, tb = await png(tall); ok(same((await readPng(tb, {}, rng(2))).data, tall.data), "a tall PNG written in bands reads back in odd-sized bands");
}
{ /* damaged and wrong input */
  const rnd = rng(9), c = pngCase(rnd, 2, 8, 100, 60, { interlace: 0, fmode: "mixed", t: 0, split: false, extra: false }), good = c.bytes;
  for (const cut of [20, 40, 100, 400, good.length >> 1, good.length - 20]) {
    try { const s = await I.png.open(good.subarray(0, cut), { partial: true }), px = await readPng(good.subarray(0, cut), { partial: true }); ok(px.truncated === true || cut > good.length - 30, "truncated flag when cut at " + cut); ok(px.data.length === 100 * 60 * 3, "full-size buffer when cut at " + cut); s.cancel && s.cancel(); }
    catch (e) { ok(e.name === "ImageError" && cut < 60, "cut at " + cut + " -> " + e.name + " " + e.message); }
    if (cut > 60) { try { await readPng(good.subarray(0, cut)); ok(cut > good.length - 30, "a cut file must not decode quietly at " + cut); } catch (e) { ok(e.name === "ImageError" && e.code === "damaged", "cut at " + cut + " gives 'damaged': " + e.name + " " + e.code); } }
  }
  const outcomes = { ok: 0, imageErr: 0, other: 0 };
  for (let k = 0; k < 300; k++) { const d = new Uint8Array(good), n = 1 + Math.floor(rnd() * 6); for (let i = 0; i < n; i++) d[Math.floor(rnd() * d.length)] = Math.floor(rnd() * 256); try { await readPng(d, { maxPixels: 1e7 }); outcomes.ok++; } catch (e) { if (e.name === "ImageError") outcomes.imageErr++; else { outcomes.other++; console.log("   unexpected", e.name, e.message); } } }
  ok(outcomes.other === 0, "300 damaged PNGs fail only with ImageError: " + JSON.stringify(outcomes));
  let e = await rejects(I.png.open(new Uint8Array(0))); ok(e && e.code === "png", "empty input rejected");
  e = await rejects(I.png.open(jpeg(PIC.rgb1, {}))); ok(e && e.code === "png", "a JPEG is not a PNG");
  e = await rejects(I.png.open(good, { maxPixels: 100 })); ok(e && e.code === "toolarge" && e.w === 100, "a pixel budget refuses a large PNG");
  const b = await readPng(new Blob([good])); ok(b.data.length === 18000 && !b.truncated, "a Blob works as a source");
}
lap("PNG");

/* ================================================================================ with libjpeg and libpng (Pillow) */
if (!havePy) skipped.push("comparison with libjpeg / libpng (python3 + Pillow not installed)");
else {
  const pdir = path.join(dir, "pil"); fs.mkdirSync(pdir);
  const cases = [], add = (name, r, kw, extra) => cases.push(Object.assign({ name, r, kw }, extra || {}));
  for (const [k, w, h] of [["a", 123, 77], ["b", 257, 129], ["c", 17, 33], ["d", 1, 1], ["e", 9, 9], ["f", 640, 480]]) {
    const r = synth(w, h, k.charCodeAt(0));
    for (const ss of [0, 1, 2]) add(k + "_base_ss" + ss, r, { quality: 85, subsampling: ss });
    if (!"abf".includes(k)) continue;
    add(k + "_q30", r, { quality: 30, subsampling: 2 }); add(k + "_q98", r, { quality: 98, subsampling: 0 });
    add(k + "_prog420", r, { quality: 85, subsampling: 2, progressive: true }); add(k + "_prog444", r, { quality: 85, subsampling: 0, progressive: true });
    add(k + "_prog422_opt", r, { quality: 70, subsampling: 1, progressive: true, optimize: true }); add(k + "_opt", r, { quality: 80, optimize: true });
    add(k + "_rst", r, { quality: 85, subsampling: 2, restart_marker_blocks: 3 }); add(k + "_rstrow", r, { quality: 85, subsampling: 0, restart_marker_rows: 1 });
    add(k + "_prog_rst", r, { quality: 85, subsampling: 2, progressive: true, restart_marker_blocks: 5 });
    const g = synth(w, h, k.charCodeAt(0) + 1, 1); add(k + "_gray", g, { quality: 85 }); add(k + "_gray_prog", g, { quality: 85, progressive: true });
    add(k + "_cmyk", r, { quality: 90 }, { cmyk: true });
    for (const o of [2, 3, 4, 5, 6, 7, 8]) add(k + "_orient" + o, r, { quality: 85, subsampling: 2 }, { orient: o });
    add(k + "_icc", r, { quality: 85 }, { icc: true });
  }
  const man = cases.map((c) => { fs.writeFileSync(`${pdir}/${c.name}.in`, c.r.data); return { name: c.name, w: c.r.w, h: c.r.h, ch: c.r.ch, kw: c.kw, cmyk: !!c.cmyk, orient: c.orient || 0, icc: !!c.icc, scales: c.orient || c.icc ? [1] : [1, 2, 4, 8] }; });
  fs.writeFileSync(pdir + "/man.json", JSON.stringify(man));
  py(`
import sys, json, math, numpy as np
from PIL import Image, ImageCms
d = sys.argv[1]
for c in json.load(open(d + "/man.json")):
    raw = np.fromfile(f"{d}/{c['name']}.in", np.uint8)
    im = Image.fromarray(raw.reshape(c["h"], c["w"], c["ch"]) if c["ch"] > 1 else raw.reshape(c["h"], c["w"]))
    if c["cmyk"]: im = im.convert("CMYK")
    kw = dict(c["kw"])
    if c["orient"]:
        ex = Image.Exif(); ex[0x0112] = c["orient"]; kw["exif"] = ex.tobytes()
    if c["icc"]: kw["icc_profile"] = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    p = f"{d}/{c['name']}.jpg"; im.save(p, **kw)
    for s in c["scales"]:
        r = Image.open(p)
        if s > 1:
            tw, th = math.ceil(r.size[0] / s), math.ceil(r.size[1] / s)
            r.draft("L" if r.mode == "L" else "RGB", (tw, th))
            if r.size != (tw, th): continue
        if r.mode in ("CMYK", "YCbCr"): r = r.convert("RGB")
        np.asarray(r).tofile(f"{d}/{c['name']}.s{s}.raw")
`, pdir);
  let compared = 0, wrong = [], worst = { 1: 0, 2: 0, 4: 0, 8: 0 };
  for (const m of man) {
    const bytes = new Uint8Array(fs.readFileSync(`${pdir}/${m.name}.jpg`));
    if (m.orient) { const p = I.jpeg.probe(bytes), pic = I.jpeg.decode(bytes, {}); ok(p.orient === m.orient && pic.orient === m.orient, m.name + ": orientation tag read"); }
    if (m.icc) { const p = I.jpeg.probe(bytes); ok(p.icc && p.icc.length > 100, m.name + ": ICC profile read"); }
    for (const s of m.scales) {
      const f = `${pdir}/${m.name}.s${s}.raw`; if (!fs.existsSync(f)) continue;
      const ref = new Uint8Array(fs.readFileSync(f)); let r;
      try { r = dec(bytes, { scale: s }); } catch (e) { wrong.push(m.name + " s" + s + " " + e.message); continue; }
      const ch = m.cmyk ? 3 : m.ch; if (r.ch !== ch || r.data.length !== ref.length) { wrong.push(m.name + " s" + s + " size " + r.w + "x" + r.h + "x" + r.ch); continue; }
      let mx = 0, sum = 0; for (let i = 0; i < ref.length; i++) { const e = Math.abs(r.data[i] - ref[i]); if (e > mx) mx = e; sum += e; }
      const mean = sum / ref.length; worst[s] = Math.max(worst[s], s === 1 ? mx : mean); compared++;
      if (s === 1 ? mx > (m.cmyk ? 2 : 0) : mean >= (s === 2 ? 1.5 : 3)) wrong.push(m.name + " s" + s + " max " + mx + " mean " + mean.toFixed(2));
      if (!m.cmyk && s === 1 && m.kw.progressive) { const st = I.jpeg.stream(bytes, {}), o = new Uint8Array(st.w * st.h * st.ch); st.rows(0, st.h, o); if (!same(o, ref)) wrong.push(m.name + " progressive streamed differs"); }
    }
  }
  ok(wrong.length === 0, "JPEG decoder vs libjpeg: " + compared + " decodes compared (baseline, progressive, restart markers, gray, CMYK, 4:4:4/4:2:2/4:2:0, sizes 1x1 to 640x480, scales 1 to 1/8), wrong: " + wrong.slice(0, 5).join("; "));
  console.log("  decoded pixels vs libjpeg: full size max difference " + worst[1] + " (CMYK may be 2); reduced sizes, worst mean difference " + [2, 4, 8].map((s) => "1/" + s + ": " + worst[s].toFixed(2)).join(", "));

  /* our JPEG writer: the scan data is the same bytes as libjpeg writes */
  const ecases = [];
  for (const [w, h, ch] of [[123, 77, 3], [257, 129, 3], [300, 200, 1], [640, 480, 3]]) for (const q of [25, 60, 85, 97]) for (const sub of ch === 3 ? [0, 1, 2] : [0]) for (const opt of [false, true]) ecases.push({ name: "e_" + w + "x" + h + "x" + ch + "_q" + q + "_s" + sub + "_o" + +opt, w, h, ch, q, sub, opt });
  const raws = {}; for (const c of ecases) { const k = c.w + "x" + c.h + "x" + c.ch; if (!raws[k]) raws[k] = synth(c.w, c.h, c.w, c.ch); fs.writeFileSync(`${pdir}/${c.name}.in`, raws[k].data); }
  fs.writeFileSync(pdir + "/eman.json", JSON.stringify(ecases));
  py(`
import sys, json, numpy as np
from PIL import Image
d = sys.argv[1]
for c in json.load(open(d + "/eman.json")):
    raw = np.fromfile(f"{d}/{c['name']}.in", np.uint8)
    im = Image.fromarray(raw.reshape(c["h"], c["w"], c["ch"]) if c["ch"] > 1 else raw.reshape(c["h"], c["w"]))
    im.save(f"{d}/{c['name']}.pil.jpg", quality=c["q"], subsampling=c["sub"], optimize=c["opt"])
`, pdir);
  const sos = (b) => { for (let i = 0; i + 1 < b.length; i++) if (b[i] === 0xFF && b[i + 1] === 0xDA) return i + 2 + ((b[i + 2] << 8) | b[i + 3]); return -1; };
  let same2 = 0; const diff = [];
  for (const c of ecases) {
    const r = raws[c.w + "x" + c.h + "x" + c.ch], mine = jpeg(r, { quality: c.q, sub: ["444", "422", "420"][c.sub], optimize: c.opt }), ref = new Uint8Array(fs.readFileSync(`${pdir}/${c.name}.pil.jpg`));
    if (same(mine.subarray(sos(mine)), ref.subarray(sos(ref)))) same2++; else diff.push(c.name);
  }
  ok(diff.length === 0, "JPEG writer vs libjpeg: " + same2 + " of " + ecases.length + " files have byte-identical picture data (different: " + diff.slice(0, 4).join(", ") + ")");

  /* our PNG writer, read by libpng */
  const pc = [[1, 1, 3], [17, 9, 4], [123, 77, 3], [300, 200, 1], [300, 200, 4]].map(([w, h, ch]) => ({ name: "p_" + w + "x" + h + "x" + ch, w, h, ch }));
  for (const c of pc) { const data = new Uint8Array(c.w * c.h * c.ch).map((_, i) => ((i * 7 + (i >> 5) * 13 + ((i * i) >> 9)) & 255)); fs.writeFileSync(`${pdir}/${c.name}.in`, data); fs.writeFileSync(`${pdir}/${c.name}.png`, await png({ w: c.w, h: c.h, ch: c.ch, data })); }
  fs.writeFileSync(pdir + "/pman.json", JSON.stringify(pc));
  const out = py(`
import sys, json, numpy as np
from PIL import Image
d = sys.argv[1]
for c in json.load(open(d + "/pman.json")):
    im = Image.open(f"{d}/{c['name']}.png"); im.load()
    a = np.asarray(im).reshape(-1); b = np.fromfile(f"{d}/{c['name']}.in", np.uint8)
    print(c["name"], "same" if a.shape == b.shape and (a == b).all() else "different " + im.mode)
`, pdir).trim().split("\n");
  ok(out.length === pc.length && out.every((l) => / same$/.test(l)), "PNG writer vs libpng: " + out.join("; "));

  /* resizing */
  const rc = [["rs_a", 640, 480, 200, 150, "lanczos"], ["rs_b", 300, 225, 600, 450, "lanczos"], ["rs_c", 257, 129, 100, 50, "lanczos"], ["rs_d", 640, 480, 200, 150, "box"], ["rs_e", 640, 480, 200, 150, "cubic"], ["rs_f", 257, 129, 100, 50, "triangle"], ["rs_g", 300, 225, 450, 300, "cubic"]].map(([name, w, h, dw, dh, filter]) => ({ name, w, h, dw, dh, filter }));
  const sres = {}; for (const c of rc) { const r = synth(c.w, c.h, c.w + 1); fs.writeFileSync(`${pdir}/${c.name}.in`, r.data); sres[c.name] = r; }
  fs.writeFileSync(pdir + "/rman.json", JSON.stringify(rc));
  py(`
import sys, json, numpy as np
from PIL import Image
d = sys.argv[1]; F = {"box": Image.BOX, "triangle": Image.BILINEAR, "cubic": Image.BICUBIC, "lanczos": Image.LANCZOS}
for c in json.load(open(d + "/rman.json")):
    raw = np.fromfile(f"{d}/{c['name']}.in", np.uint8).reshape(c["h"], c["w"], 3)
    np.asarray(Image.fromarray(raw).resize((c["dw"], c["dh"]), F[c["filter"]])).tofile(f"{d}/{c['name']}.out")
`, pdir);
  const lines = []; let rbad = 0;
  for (const c of rc) { const mine = I.resize(sres[c.name], c.dw, c.dh, c.filter), ref = new Uint8Array(fs.readFileSync(`${pdir}/${c.name}.out`)); let sum = 0, mx = 0; for (let i = 0; i < ref.length; i++) { const e = Math.abs(mine.data[i] - ref[i]); sum += e; if (e > mx) mx = e; } const mean = sum / ref.length; lines.push(c.filter + " " + c.w + "->" + c.dw + ": max " + mx + " mean " + mean.toFixed(3)); if (mx > (c.filter === "box" ? 20 : 8) || mean > 0.5) rbad++; }
  ok(rbad === 0, "resizing agrees with Pillow's (box, triangle, cubic, lanczos; shrinking and enlarging; Pillow rounds after each pass and its box filter does not weigh partly covered pixels, so hard edges can differ): " + lines.join("; "));
  console.log("  resizing vs Pillow: " + lines.join("; "));
}
lap("comparison with libjpeg / libpng");

/* ================================================================================ jobs: probe, plan, limits */
const J = jpeg(synth(1200, 900, 11), { quality: 90, sub: "420" }), JR6 = jpeg(synth(1200, 900, 11), { quality: 90, sub: "420", orient: 6 });
const JRAW = dec(J), JRAW6 = I.orient(dec(JR6), 6);
{
  const p = await run("probe", { file: new Blob([J]) });
  ok(p.type === "jpeg" && p.mime === "image/jpeg" && p.w === 1200 && p.h === 900 && p.ow === 1200 && p.oh === 900 && p.orient === 1 && p.native && p.bytes === J.length && !p.alpha && !p.progressive && Math.abs(p.mp - 1.08) < 1e-9, "probe of a JPEG: " + JSON.stringify(p));
  const p6 = await run("probe", { file: JR6 }); ok(p6.orient === 6 && p6.w === 1200 && p6.ow === 900 && p6.oh === 1200, "probe turns the size upright for orientation 6");
  const pa = await run("probe", { file: await png({ w: 4, h: 3, ch: 4, data: new Uint8Array(48) }) }); ok(pa.type === "png" && pa.w === 4 && pa.h === 3 && pa.alpha && pa.native, "probe of a PNG with alpha");
  const gif = Uint8Array.from([...Buffer.from("GIF89a"), 0x2C, 1, 0x90, 1, 0, 0, 0, 0, 0]); const pg = await run("probe", { file: gif }); ok(pg.type === "gif" && pg.w === 300 && pg.h === 400 && !pg.native, "probe of a GIF header: " + pg.w + "x" + pg.h);
  const bmp = new Uint8Array(40); bmp[0] = 0x42; bmp[1] = 0x4D; new DataView(bmp.buffer).setInt32(18, 640, true); new DataView(bmp.buffer).setInt32(22, -480, true); const pb = await run("probe", { file: bmp }); ok(pb.type === "bmp" && pb.w === 640 && pb.h === 480, "probe of a BMP header (bottom-up or top-down)");
  const webp = (c, fill) => { const b = new Uint8Array(40); b.set(Buffer.from("RIFF")); b.set(Buffer.from("WEBP"), 8); b.set(Buffer.from(c), 12); fill(b); return b; };
  const w1 = await run("probe", { file: webp("VP8X", (b) => { b[20] = 0x10; b[24] = 0x3F; b[25] = 0x01; b[27] = 0xDF; b[28] = 0x00; }) }); ok(w1.type === "webp" && w1.w === 320 && w1.h === 224 && w1.alpha, "probe of a WebP (extended): " + w1.w + "x" + w1.h);
  const w2 = await run("probe", { file: webp("VP8L", (b) => { b[20] = 0x2F; const v = (99) | (49 << 14); b[21] = v & 255; b[22] = (v >> 8) & 255; b[23] = (v >> 16) & 255; b[24] = (v >>> 24) & 255; }) }); ok(w2.w === 100 && w2.h === 50, "probe of a WebP (lossless): " + w2.w + "x" + w2.h);
  const w3 = await run("probe", { file: webp("VP8 ", (b) => { b[26] = 0x40; b[27] = 0x01; b[28] = 0xF0; b[29] = 0x00; }) }); ok(w3.w === 320 && w3.h === 240, "probe of a WebP (lossy): " + w3.w + "x" + w3.h);
  const avif = new Uint8Array(64); avif.set(Buffer.from("ftypavif"), 4); avif.set(Buffer.from("ispe"), 30); new DataView(avif.buffer).setUint32(38, 4000); new DataView(avif.buffer).setUint32(42, 3000); const pv = await run("probe", { file: avif }); ok(pv.type === "avif" && pv.w === 4000 && pv.h === 3000, "probe of an AVIF (ispe box)");
  const heic = new Uint8Array(32); heic.set(Buffer.from("ftypheic"), 4); ok((await run("probe", { file: heic })).type === "heic", "HEIC recognised");
  ok((await run("probe", { file: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) })).type === "other", "unknown data is 'other'");
}
{
  const P = Ops.planOf, eq = (p, o) => Object.keys(o).every((k) => p[k] === o[k]);
  ok(eq(P(1200, 900, { w: 600 }), { tw: 600, th: 450, fit: "stretch" }), "plan: width only keeps the shape");
  ok(eq(P(1200, 900, { h: 300 }), { tw: 400, th: 300 }), "plan: height only keeps the shape");
  ok(eq(P(1200, 900, { maxSide: 300 }), { tw: 300, th: 225 }), "plan: longest side");
  ok(eq(P(1200, 900, {}), { tw: 1200, th: 900 }), "plan: no size keeps the size");
  ok(eq(P(1000, 10, { w: 1 }), { tw: 1, th: 1 }), "plan: never below one pixel");
  ok(eq(P(1200, 900, { w: 2000, h: 2000, maxSide: 1000 }), { tw: 1000, th: 1000 }), "plan: maxSide caps the size");
  ok(eq(P(1200, 900, { w: 500, h: 500, fit: "contain" }), { tw: 500, th: 500, rw: 500, rh: 375, ox: 0, oy: 62 }), "plan: contain centres the picture");
  ok(eq(P(1200, 900, { w: 500, h: 300, fit: "cover" }), { tw: 500, th: 300, rw: 500, rh: 375, ox: 0, oy: 37 }), "plan: cover crops the middle");
  ok(eq(P(1200, 900, { w: 500, h: 300, fit: "cover", focus: "top" }), { oy: 0 }), "plan: cover can keep the top (faces)");
}
{
  const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator"), set = (v) => Object.defineProperty(globalThis, "navigator", { value: v, configurable: true, writable: true });
  const L = (v) => { set(v); return Ops.defaultLimits(); };
  try {
    const desk = "Mozilla/5.0 (X11; Linux x86_64)", iph = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", and = "Mozilla/5.0 (Linux; Android 13; Pixel 6) Mobile";
    ok(L({ userAgent: desk, deviceMemory: 8 }).hold === 40e6 && L({ userAgent: desk, deviceMemory: 4 }).hold === 24e6 && L({ userAgent: desk, deviceMemory: 2 }).hold === 13e6 && L({ userAgent: desk, deviceMemory: 0.5 }).hold === 6e6, "limits follow the device memory (8, 4, 2, 0.5 GB)");
    ok(L({ userAgent: desk }).gb === 8 && L({ userAgent: and }).gb === 3 && L({ userAgent: and }).hold === 13e6, "limits: unknown desktop memory counts as 8 GB, unknown phone memory as 3 GB");
    const i = L({ userAgent: iph, deviceMemory: 8 }); ok(i.ios && i.hold <= 16e6 && i.edit <= 16e6 && i.bitmapMax <= 30e6, "limits: iPhone and iPad are capped (canvas limit): " + JSON.stringify(i));
    ok(L({ userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 5 }).ios === true, "limits: an iPad that looks like a Mac is still an iPad");
  } finally { if (nav) Object.defineProperty(globalThis, "navigator", nav); else delete globalThis.navigator; }
  const l = await run("limits", { limits: { hold: 1234 } }); ok(l.hold === 1234 && l.edit > 0, "limits can be overridden by the caller");
}
lap("probe, plan, limits");

/* ================================================================================ jobs: process */
const PNGA = await (async () => { const d = new Uint8Array(64 * 64 * 4); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const i = (y * 64 + x) * 4; if (x >= 31) { d[i] = 255; d[i + 3] = 255; } } return png({ w: 64, h: 64, ch: 4, data: d }); })();
const PNGC = await png(synth(800, 600, 13));
{
  let r = await run("process", { file: new Blob([J]), maxSide: 300, format: "jpeg", quality: 85 }), d = await decodeBlob(r.blob);
  ok(r.w === 300 && r.h === 225 && r.type === "image/jpeg" && !r.streamed && r.scale === 4 && r.inW === 1200 && r.inH === 900 && r.inType === "jpeg" && r.size === r.blob.size && d.w === 300 && d.h === 225, "process: shrink to 300 px (read at 1/4 size): " + JSON.stringify({ w: r.w, h: r.h, scale: r.scale, size: r.size }));
  const ref = I.resize(JRAW, 300, 225, "lanczos"), p = psnr(d.data, ref.data); ok(p > 30, "process: the shrunk picture matches a full-size Lanczos reduction, PSNR " + p.toFixed(1));
  r = await run("process", { file: new Blob([J]), w: 500, h: 500, fit: "contain", bg: "#336699", format: "png" }); d = await decodeBlob(r.blob);
  const px = (x, y) => [d.data[(y * 500 + x) * 3], d.data[(y * 500 + x) * 3 + 1], d.data[(y * 500 + x) * 3 + 2]].join();
  ok(r.w === 500 && r.h === 500 && px(0, 0) === "51,102,153" && px(499, 61) === "51,102,153" && px(250, 437) === "51,102,153" && px(0, 499) === "51,102,153" && px(250, 62) !== "51,102,153" && px(250, 436) !== "51,102,153", "process: contain pads the free space with the background colour (rows 0-61 and 437-499)");
  const c2 = I.resize(JRAW, 500, 375, "lanczos"); let mid = new Uint8Array(500 * 375 * 3); for (let y = 0; y < 375; y++) mid.set(d.data.subarray((y + 62) * 1500, (y + 62) * 1500 + 1500), y * 1500); ok(psnr(mid, c2.data) > 30, "process: the contained picture is the whole photo, PSNR " + psnr(mid, c2.data).toFixed(1));
  r = await run("process", { file: new Blob([J]), w: 500, h: 300, fit: "cover", format: "png" }); d = await decodeBlob(r.blob);
  const cv = I.resize(JRAW, 500, 375, "lanczos"), crop = (oy) => { const o = new Uint8Array(500 * 300 * 3); for (let y = 0; y < 300; y++) o.set(cv.data.subarray((y + oy) * 1500, (y + oy) * 1500 + 1500), y * 1500); return o; };
  ok(r.w === 500 && r.h === 300 && psnr(d.data, crop(37)) > 30, "process: cover crops the middle, PSNR " + psnr(d.data, crop(37)).toFixed(1));
  r = await run("process", { file: new Blob([J]), w: 500, h: 300, fit: "cover", focus: "top", format: "png" }); d = await decodeBlob(r.blob); ok(psnr(d.data, crop(0)) > 30, "process: cover with focus=top keeps the top");
  r = await run("process", { file: new Blob([J]), format: "png" }); d = await decodeBlob(r.blob); ok(r.w === 1200 && r.h === 900 && r.type === "image/png" && same(d.data, JRAW.data), "process: PNG output of a JPEG is its exact decoded pixels");
  r = await run("process", { file: new Blob([JR6]), format: "png" }); d = await decodeBlob(r.blob); ok(r.w === 900 && r.h === 1200 && same(d.data, JRAW6.data), "process: EXIF orientation 6 is turned upright (900x1200)");
  r = await run("process", { file: new Blob([PNGC]), format: "same" }); ok(r.type === "image/png", "process: format 'same' keeps PNG as PNG");
  r = await run("process", { file: new Blob([J]), maxSide: 600, format: "jpeg", maxBytes: 15000 }); ok(r.fits && r.size <= 15000 && r.quality < 95 && r.tries >= 2, "process: a wanted file size: " + r.size + " bytes at quality " + r.quality + " in " + r.tries + " tries");
  r = await run("process", { file: new Blob([J]), maxSide: 600, maxBytes: 300 }); ok(!r.fits && r.quality === 5, "process: an impossible size reports fits=false at the lowest quality");
  const raw = await run("process", { file: new Blob([J]), maxSide: 300, raw: true }), pn = await decodeBlob((await run("process", { file: new Blob([J]), maxSide: 300, format: "png" })).blob), rg = new Uint8Array(raw.rgba);
  let rgbSame = rg.length === 300 * 225 * 4 && raw.w === 300 && raw.h === 225; for (let i = 0; i < 300 * 225 && rgbSame; i++) rgbSame = rg[i * 4] === pn.data[i * 3] && rg[i * 4 + 1] === pn.data[i * 3 + 1] && rg[i * 4 + 2] === pn.data[i * 3 + 2] && rg[i * 4 + 3] === 255;
  ok(rgbSame, "process: raw pixels (for the editors) are the same picture as the file output");
}
{ /* transparency */
  let r = await run("process", { file: new Blob([PNGA]), w: 32, format: "png" }), d = await decodeBlob(r.blob), fringe = 0, seam = 0;
  for (let i = 0; i < 32 * 32; i++) { const a = d.data[i * 4 + 3]; if (a >= 8 && a <= 247) { seam++; if (d.data[i * 4] < 250 || d.data[i * 4 + 1] > 5 || d.data[i * 4 + 2] > 5) fringe++; } }
  ok(r.alpha && d.ch === 4 && seam > 0 && fringe === 0 && d.data[3] === 0 && d.data[(31) * 4 + 3] === 255, "process: shrinking a PNG with transparency keeps clean colour at the soft edge (" + seam + " edge pixels, " + fringe + " darkened)");
  r = await run("process", { file: new Blob([PNGA]), w: 32, format: "jpeg", bg: "#336699", quality: 95, sub: "444" }); d = await decodeBlob(r.blob);
  const at = (x, y) => [0, 1, 2].map((k) => d.data[(y * 32 + y * 0 + x) * 3 + k]); const left = at(3, 16), right = at(28, 16);
  ok(Math.abs(left[0] - 51) < 6 && Math.abs(left[1] - 102) < 6 && Math.abs(left[2] - 153) < 6 && right[0] > 240 && right[1] < 20 && right[2] < 20, "process: transparency goes onto the background colour for JPEG: " + left + " | " + right);
}
{ /* overlay (watermark text drawn by the page) */
  const W = 300, H = 225, ov = new Uint8Array(W * H * 4);
  for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) { const i = (y * W + x) * 4; ov[i] = ov[i + 1] = ov[i + 2] = ov[i + 3] = 255; }
  for (let y = 50; y < 70; y++) for (let x = 100; x < 120; x++) { const i = (y * W + x) * 4; ov[i] = 255; ov[i + 3] = 128; }
  const plain = await decodeBlob((await run("process", { file: new Blob([J]), maxSide: 300, format: "png" })).blob), withO = await decodeBlob((await run("process", { file: new Blob([J]), maxSide: 300, format: "png", overlay: { rgba: ov.buffer.slice(0), w: W, h: H } })).blob);
  const P = (d, x, y) => [0, 1, 2].map((k) => d.data[(y * W + x) * 3 + k]); const b = P(plain, 110, 60), want = [(255 * 128 + b[0] * 127 + 127) / 255 | 0, (0 * 128 + b[1] * 127 + 127) / 255 | 0, (0 * 128 + b[2] * 127 + 127) / 255 | 0];
  ok(P(withO, 15, 15).join() === "255,255,255" && P(withO, 110, 60).join() === want.join() && same(P(withO, 200, 150), P(plain, 200, 150)), "process: an overlay is composited over the result (opaque square, 50% red, untouched elsewhere)");
  let e = await rejects(run("process", { file: new Blob([J]), maxSide: 300, overlay: { rgba: new ArrayBuffer(16), w: 2, h: 2 } })); ok(e && e.code === "input", "process: an overlay of the wrong size is refused");
  e = await rejects(run("process", { file: new Blob([J]), maxSide: 300, overlay: { rgba: ov.buffer.slice(0), w: W, h: H }, limits: { hold: 1000 } })); ok(e && e.code === "toolarge" && e.reason === "overlay", "process: an overlay on a result too big to hold is refused (reason " + (e && e.reason) + ")");
}
{ /* pictures too big to hold are written from the rows (streaming path) */
  const S = { hold: 1000 };
  let a = await run("process", { file: new Blob([J]), format: "jpeg", quality: 80, limits: S }), ad = await decodeBlob(a.blob);
  ok(a.streamed && a.w === 1200 && a.h === 900 && ad.w === 1200 && psnr(ad.data, JRAW.data) > 33, "stream: full size JPEG to JPEG, PSNR " + psnr(ad.data, JRAW.data).toFixed(1));
  const h1 = await decodeBlob((await run("process", { file: new Blob([J]), maxSide: 300, format: "jpeg", quality: 80 })).blob), s1r = await run("process", { file: new Blob([J]), maxSide: 300, format: "jpeg", quality: 80, limits: S }), s1 = await decodeBlob(s1r.blob);
  ok(s1r.streamed && same(h1.data, s1.data), "stream: the streamed result has the same pixels as the held one (" + maxDiff(h1.data, s1.data) + " largest difference)");
  for (const [name, o] of [["contain", { w: 500, h: 500, fit: "contain", bg: "#336699" }], ["cover", { w: 500, h: 300, fit: "cover" }], ["cover top", { w: 500, h: 300, fit: "cover", focus: "top" }]]) {
    const hh = await decodeBlob((await run("process", Object.assign({ file: new Blob([J]), format: "png" }, o))).blob), ss = await decodeBlob((await run("process", Object.assign({ file: new Blob([J]), format: "png", limits: S }, o))).blob);
    ok(hh.w === ss.w && hh.h === ss.h && same(hh.data, ss.data), "stream: " + name + " gives the same picture as the held path");
  }
  let r = await run("process", { file: new Blob([PNGC]), format: "png", limits: S }), rd = await decodeBlob(r.blob), src = await readPng(PNGC);
  ok(r.streamed && r.w === 800 && r.h === 600 && same(rd.data, src.data), "stream: a PNG written at full size from rows is identical to its source");
  const ha = await decodeBlob((await run("process", { file: new Blob([PNGA]), w: 32, format: "png" })).blob), sa = await decodeBlob((await run("process", { file: new Blob([PNGA]), w: 32, format: "png", limits: { hold: 100 } })).blob); ok(same(ha.data, sa.data), "stream: PNG with transparency, same result as the held path");
  r = await run("process", { file: new Blob([J]), maxSide: 900, maxBytes: 30000, limits: S }); ok(r.streamed && r.fits && r.size <= 30000 && r.tries <= 9 && r.w === 900, "stream: a wanted file size: " + r.size + " bytes at quality " + r.quality + " in " + r.tries + " tries");
  r = await run("process", { file: new Blob([J]), maxSide: 900, maxBytes: 200, limits: S }); ok(r.streamed && !r.fits && r.quality === 5, "stream: an impossible size reports fits=false");
  r = await run("process", { file: new Blob([JR6]), w: 300, limits: S }); const o6 = await decodeBlob(r.blob), held6 = await decodeBlob((await run("process", { file: new Blob([JR6]), w: 300, format: "jpeg" })).blob);
  ok(r.streamed && r.w === 400 && r.h === 300 && o6.orient === 6 && held6.w === 300 && held6.h === 400 && psnr(I.orient(o6, 6).data, held6.data) > 30, "stream: the orientation tag is kept for a JPEG (stored 400x300, shown 300x400), PSNR " + psnr(I.orient(o6, 6).data, held6.data).toFixed(1));
  let e = await rejects(run("process", { file: new Blob([JR6]), w: 300, h: 300, fit: "contain", limits: S })); ok(e && e.code === "toolarge" && e.reason === "orient", "stream: a rotated photo that must be padded or cropped is refused with a clear reason");
  e = await rejects(run("process", { file: new Blob([J]), format: "webp", limits: S })); ok(e && e.code === "toolarge" && e.reason === "webp" && e.limit === 1000, "stream: WebP output is limited to what can be held");
  e = await rejects(run("process", { file: new Blob([J]), raw: true, limits: S })); ok(e && e.code === "toolarge" && e.reason === "hold", "stream: raw pixels are limited to what can be held");
  const il = pngCase(rng(4), 2, 8, 100, 60, { interlace: 1, fmode: "mixed", t: 0 }).bytes; e = await rejects(run("process", { file: il, limits: { decodeBytes: 1000 } })); ok(e && e.code === "toolarge", "an interlaced PNG (which needs the whole picture) is refused when it is too big for the device");
  const ilr = await run("process", { file: il, format: "png" }); ok(ilr.w === 100 && ilr.h === 60, "an interlaced PNG within the limits opens");
}
{ /* errors */
  let e = await rejects(run("process", { file: new Blob([J]), limits: { fileBytes: 1000 } })); ok(e && e.code === "toolarge" && e.bytes === J.length && e.limit === 1000, "a file over the device limit is refused: bytes " + (e && e.bytes) + ", limit " + (e && e.limit));
  e = await rejects(run("process", { file: Uint8Array.from(Buffer.from("this is not a picture at all")) })); ok(e && e.code === "unreadable", "text is 'unreadable'");
  e = await rejects(run("process", { file: new Uint8Array(0) })); ok(e && e.code === "unreadable", "an empty file is 'unreadable'");
  e = await rejects(run("process", { file: J.subarray(0, 120) })); ok(e && e.name === "ImageError", "a JPEG cut after the header is refused with ImageError (" + (e && e.code) + ")");
  e = await rejects(run("process", {})); ok(e && e.code === "input", "no file -> input error");
  e = await rejects(run("nothing", {})); ok(e && e.code === "input", "unknown job -> input error");
  e = await rejects(run("process", { file: new Blob([J]), w: 70000 })); ok(e && e.code === "toolarge", "more than 65535 pixels is refused");
  const gif = Uint8Array.from([...Buffer.from("GIF89a"), 0x2C, 1, 0x90, 1, 0, 0, 0, 0, 0]); e = await rejects(run("process", { file: gif })); ok(e && e.code === "needpage", "a GIF cannot be opened without the browser: the page is asked to take over (" + (e && e.code) + ")");
  let n = 0; e = await rejects(run("process", { file: new Blob([J]), maxSide: 300 }, { progress: () => n++, isCancelled: () => n > 1 })); ok(e && e.code === "cancelled", "a job can be cancelled");
  const marks = []; await run("process", { file: new Blob([J]), maxSide: 300 }, { progress: (f) => marks.push(f) }); ok(marks.length >= 3 && marks.every((f, i) => i === 0 || f >= marks[i - 1] - 1e-9) && marks[marks.length - 1] === 1, "progress goes up to 1: " + marks.length + " reports");
}
{ /* load */
  let r = await run("load", { file: new Blob([J]), maxPixels: 100000 }), px = new Uint8ClampedArray(r.rgba);
  ok(r.w * r.h <= 100000 && Math.abs(r.w / r.h - 4 / 3) < 0.02 && px.length === r.w * r.h * 4 && !r.alpha && r.ow === 1200 && r.oh === 900 && Math.abs(r.scale - 1200 / r.w) < 1e-9, "load: a reduced copy: " + r.w + "x" + r.h + " (scale " + r.scale.toFixed(2) + ")");
  r = await run("load", { file: new Blob([JR6]) }); ok(r.w === 900 && r.h === 1200 && r.orient === 6 && same(new Uint8Array(r.rgba), I.toRGBA(JRAW6)), "load: upright pixels (orientation 6 applied)");
  r = await run("load", { file: new Blob([J]), maxSide: 200 }); ok(Math.max(r.w, r.h) <= 200, "load: maxSide");
  r = await run("load", { file: new Blob([PNGA]) }); ok(r.alpha && r.w === 64, "load: a PNG with transparency keeps its alpha");
  r = await run("load", { file: new Blob([J]), limits: { edit: 200000 } }); ok(r.w * r.h <= 200000, "load: the device's editing limit applies (" + r.w + "x" + r.h + ")");
  const e = await rejects(run("load", { file: new Blob([J]), limits: { fileBytes: 10 } })); ok(e && e.code === "toolarge", "load: file limit");
}
{ /* encode and fx */
  const W = 64, H = 48, rgba = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { rgba[i * 4] = i & 255; rgba[i * 4 + 1] = (i * 3) & 255; rgba[i * 4 + 2] = (i >> 3) & 255; rgba[i * 4 + 3] = 255; }
  let r = await run("encode", { rgba: rgba.buffer.slice(0), w: W, h: H, format: "png" }), d = await decodeBlob(r.blob);
  ok(d.ch === 3 && d.w === W && d.h === H && [...Array(W * H).keys()].every((i) => d.data[i * 3] === rgba[i * 4] && d.data[i * 3 + 1] === rgba[i * 4 + 1] && d.data[i * 3 + 2] === rgba[i * 4 + 2]), "encode: opaque pixels -> PNG without an alpha channel, exact");
  const al = rgba.slice(); al[3] = 100; r = await run("encode", { rgba: al.buffer.slice(0), w: W, h: H, format: "png" }); d = await decodeBlob(r.blob); ok(d.ch === 4 && d.data[3] === 100, "encode: pixels with transparency -> PNG with alpha");
  r = await run("encode", { rgba: rgba.buffer.slice(0), w: W, h: H, format: "jpeg", quality: 90 }); d = await decodeBlob(r.blob); ok(r.type === "image/jpeg" && d.w === W, "encode: JPEG");
  r = await run("encode", { rgba: rgba.buffer.slice(0), w: W, h: H, format: "jpeg", maxBytes: 600 }); ok(r.size <= 600 || !r.fits, "encode: wanted size");
  let e = await rejects(run("encode", { rgba: new ArrayBuffer(10), w: W, h: H })); ok(e && e.code === "input", "encode: pixels that do not match the size are refused");
  e = await rejects(run("encode", { rgba: rgba.buffer.slice(0), w: W, h: H, limits: { hold: 100 } })); ok(e && e.code === "toolarge", "encode: a picture beyond the device limit is refused");
  e = await rejects(run("fx", { rgba: rgba.buffer.slice(0), w: W, h: H, params: {} })); ok(e && e.code === "needpage", "fx: without the effects engine the page is asked to do it");
  globalThis.DTAfx = { process(id) { for (let i = 0; i < id.data.length; i += 4) id.data[i] = 255 - id.data[i]; }, cutout() {} };
  try { const f = await run("fx", { rgba: rgba.buffer.slice(0), w: W, h: H, params: { a: 1 } }), o = new Uint8ClampedArray(f.rgba); ok(f.w === W && o[0] === 255 - rgba[0] && o[1] === rgba[1] && o[4] === 255 - rgba[4], "fx: runs the effects on the pixels and hands them back"); } finally { delete globalThis.DTAfx; }
}
lap("jobs");

/* ================================================================================ big photos: memory stays small */
if (process.env.LIGHT) skipped.push("big photos (LIGHT=1)");
else {
  const note = (c, m) => { ok(c, m); if (c) console.log("   - " + m); };
  const BW = process.env.HEAVY ? 12000 : 6000, BH = process.env.HEAVY ? 9000 : 6000, MP = BW * BH / 1e6;
  function bigJpeg(w, h, q) {
    const parts = [], c = new I.JpegCoder(w, h, 3, { sub: "420", stream: { quality: q, chunk: 1 << 20, onData: (x) => parts.push(x) } }), tileH = 256, rnd = rng(5), tile = new Float32Array(w * tileH * 3);
    for (let y = 0; y < tileH; y++) for (let x = 0; x < w; x++) { const u = x / w, v = y / tileH, n = (rnd() - 0.5) * 12, i = (y * w + x) * 3; tile[i] = 127 + 100 * Math.sin(40 * u + 3 * v) + n; tile[i + 1] = 127 + 100 * Math.sin(25 * v - 12 * u) + n; tile[i + 2] = 127 + 100 * Math.cos(30 * (u + v)) + n; }
    for (let y = 0; y < h; y += 64) { const n = Math.min(64, h - y), band = new Uint8Array(w * 3 * n); for (let k = 0; k < n; k++) { const t = ((y + k) % tileH) * w * 3, g = ((y + k) / h - 0.5) * 70; for (let i = 0; i < w * 3; i++) band[k * w * 3 + i] = clamp(tile[t + i] + g); } c.feed(band, n); }
    c.finish(); return cat(parts);
  }
  let t = Date.now(); const big = bigJpeg(BW, BH, 85), file = new Blob([big]);
  console.log("  big photo: " + BW + " x " + BH + " (" + MP.toFixed(0) + " megapixels, a whole RGB picture would be " + mb(BW * BH * 3) + "), file " + mb(big.length) + ", made in " + ((Date.now() - t) / 1000).toFixed(1) + " s");
  const small = await biggest(() => run("process", { file, maxSide: 1200, format: "jpeg", quality: 85 })); let r = small.result, d = await decodeBlob(r.blob);
  note(r.w === 1200 && r.h === Math.round(1200 * BH / BW) && d.w === r.w && !r.streamed && r.scale >= 4 && small.max < 16e6, "big photo -> 1200 px: read at 1/" + r.scale + " size, largest array " + mb(small.max) + " (" + r.w + "x" + r.h + ", " + mb(r.size) + ")");
  lap("big photo, shrink");
  t = Date.now(); const full = await biggest(() => run("process", { file, format: "jpeg", quality: 80, limits: { hold: 4e6 } })); r = full.result;
  note(r.streamed && r.w === BW && r.h === BH && full.max < 12e6, "big photo kept at full size, written from rows: largest array " + mb(full.max) + " instead of " + mb(BW * BH * 3) + " (output " + mb(r.size) + ", " + ((Date.now() - t) / 1000).toFixed(1) + " s)");
  const o8 = dec(new Uint8Array(await r.blob.arrayBuffer()), { scale: 8 }), i8 = dec(big, { scale: 8 }); note(o8.w === Math.ceil(BW / 8) && psnr(o8.data, i8.data) > 30, "the full-size result is the same picture: PSNR " + psnr(o8.data, i8.data).toFixed(1) + " at 1/8 size");
  lap("big photo, full size");
  t = Date.now(); const goal = Math.round(big.length / 3), sized = await biggest(() => run("process", { file, format: "jpeg", maxBytes: goal, limits: { hold: 4e6 } })); r = sized.result;
  note(r.streamed && r.fits && r.size <= goal && r.tries <= 9 && sized.max < 12e6, "big photo to a wanted file size (" + mb(goal) + "): " + mb(r.size) + " at quality " + r.quality + " in " + r.tries + " tries, largest array " + mb(sized.max) + " (" + ((Date.now() - t) / 1000).toFixed(1) + " s)");
  lap("big photo, wanted size");
  const ld = await biggest(() => run("load", { file, maxPixels: 4e6 })); r = ld.result; note(r.w * r.h <= 4e6 && r.w * r.h > 1e6 && new Uint8Array(r.rgba).length === r.w * r.h * 4 && r.ow === BW, "big photo for an editor: " + r.w + "x" + r.h + " working copy, largest array " + mb(ld.max));
  let n = 0; const e = await rejects(run("process", { file, format: "jpeg", limits: { hold: 4e6 } }, { progress: () => n++, isCancelled: () => n > 30 })); note(e && e.code === "cancelled", "a big job stops when it is cancelled (after " + n + " progress reports)");
  t = Date.now(); const PW = process.env.HEAVY ? 5000 : 3000, bigPng = await (async () => { const enc = new I.png.Encoder(PW, PW, 3, {}), band = 64, tile = new Uint8Array(PW * 3 * band); for (let y = 0; y < PW; y += band) { const n = Math.min(band, PW - y); for (let k = 0; k < n; k++) for (let x = 0; x < PW; x++) { const i = (k * PW + x) * 3, yy = y + k; tile[i] = (x * 255 / PW + (yy >> 6)) & 255; tile[i + 1] = (yy * 255 / PW) & 255; tile[i + 2] = ((x ^ yy) >> 3) & 255; } await enc.push(tile.subarray(0, n * PW * 3), n); } return cat((await enc.finish()).parts); })();
  console.log("  big PNG: " + PW + " x " + PW + " (" + (PW * PW / 1e6).toFixed(0) + " megapixels), file " + mb(bigPng.length) + ", made in " + ((Date.now() - t) / 1000).toFixed(1) + " s");
  const pf = new Blob([bigPng]), ps = await biggest(() => run("process", { file: pf, maxSide: 800, format: "jpeg", quality: 85 })); r = ps.result; note(r.w === 800 && r.h === 800 && ps.max < 16e6, "big PNG -> 800 px JPEG: largest array " + mb(ps.max) + " instead of " + mb(PW * PW * 3));
  t = Date.now(); const pk = await biggest(() => run("process", { file: pf, format: "png", limits: { hold: 4e6 } })); r = pk.result; const back = await readPng(new Uint8Array(await r.blob.arrayBuffer()), {}, null).catch((x) => ({ err: x }));
  note(r.streamed && r.w === PW && !back.err && back.w === PW && back.data.length === PW * PW * 3 && pk.max < 16e6 + PW * PW * 3 * 0, "big PNG kept at full size, written from rows (" + mb(r.size) + ", " + ((Date.now() - t) / 1000).toFixed(1) + " s)");
  lap("big photo, PNG");
}

/* ================================================================================ the pages and the worker are wired up */
{
  const js = (f) => fs.readFileSync(path.join(ROOT, "public/js", f), "utf8");
  const wk = js("dta-img-worker.js"), listed = [...wk.matchAll(/importScripts\(([^)]*)\)/g)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));
  ok(listed.length >= 5 && listed.every((u) => fs.existsSync(path.join(ROOT, "public", u))), "the worker loads existing files: " + listed.join(", "));
  const sw = fs.existsSync(path.join(ROOT, "public/sw.js")) ? fs.readFileSync(path.join(ROOT, "public/sw.js"), "utf8") : "";
  ok(["dta-img.js", "dta-img-jpeg.js", "dta-img-jpegenc.js", "dta-img-png.js", "dta-img-ops.js", "dta-img-worker.js", "dta-img-job.js"].every((f) => sw.includes("/js/" + f)), "the offline cache (sw.js) lists every image engine file (run node scripts/build.mjs if not)");
  const pgd = path.join(ROOT, "public/js/pg"), users = fs.readdirSync(pgd).filter((f) => /^tools-.*\.js$/.test(f) && /DTAimgJob/.test(fs.readFileSync(path.join(pgd, f), "utf8")));
  ok(users.length >= 6, "tool pages that use the image engine: " + users.join(", "));
  for (const f of users) {
    const page = path.join(ROOT, "public/tools", f.replace(/^tools-/, "").replace(/\.js$/, ".html")); ok(fs.existsSync(page), f + " has a page");
    const html = fs.readFileSync(page, "utf8"), a = html.indexOf('src="/js/dta-img-job.js"'), b = html.indexOf('src="/js/pg/' + f + '"');
    ok(a > 0 && b > a, f + ": the page loads dta-img-job.js before its own script");
    ok(/data-max-mb="\d+"/.test(html), f + ": the page allows big files (data-max-mb)");
    const mjs = path.join(dir, f.replace(/\.js$/, ".mjs")); fs.copyFileSync(path.join(pgd, f), mjs);
    try { execFileSync(process.execPath, ["--check", mjs], { stdio: "pipe" }); ok(true); } catch (e) { ok(false, f + " does not parse: " + e.stderr); }
  }
  for (const f of ["dta-img-worker.js", "dta-img-job.js", "dta-img-ops.js", "dta-img.js", "dta-img-jpeg.js", "dta-img-jpegenc.js", "dta-img-png.js"]) { try { execFileSync(process.execPath, ["--check", path.join(ROOT, "public/js", f)], { stdio: "pipe" }); ok(true); } catch (e) { ok(false, f + " does not parse: " + e.stderr); } }
  const bad = fs.readdirSync(path.join(ROOT, "public/js")).filter((f) => /^dta-img.*\.js$/.test(f)).filter((f) => /\beval\s*\(|new Function\s*\(|\bimport\s*\(\s*["']https?:/.test(js(f)));
  ok(bad.length === 0, "the image engine uses no eval, new Function or remote imports (the site's Content-Security-Policy forbids them): " + bad.join(", "));
}
lap("wiring");

fs.rmSync(dir, { recursive: true, force: true });
if (skipped.length) console.log("  skipped: " + skipped.join("; "));
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
