// Heavy-file tests for the PDF engine and the ZIP writer (public/js/dta-pdf.js, public/js/zip.js). Self-contained: it makes its own files.
// Run: node scripts/pdf-heavy-test.mjs     (uses qpdf, pdfinfo, pdfimages and python3 when they are installed; those checks are skipped otherwise)
import { createRequire } from "module"; import fs from "fs"; import os from "os"; import path from "path"; import zlib from "zlib";
import { execFileSync } from "child_process";
const require = createRequire(import.meta.url);
const P = require("../public/js/dta-pdf.js"), Z = require("../public/js/zip.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dta-heavy-"));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const have = (c) => { try { execFileSync("which", [c], { stdio: "pipe" }); return true; } catch (e) { return false; } };
const run = (c, a) => execFileSync(c, a, { stdio: "pipe", maxBuffer: 1 << 26 }).toString();
const write = async (name, data) => { const f = path.join(dir, name); fs.writeFileSync(f, data instanceof Blob ? Buffer.from(await data.arrayBuffer()) : data); return f; };

/* ---- ZIP writer: checksums, Blob entries, ZIP64 (forced with a small threshold) ---- */
{
  const a = new Uint8Array(100000).map((_, i) => (i * 7) & 255), b = new Blob([new Uint8Array(5000000).map((_, i) => (i * 13) & 255)]);
  ok(Z.crc32(a) === zlib.crc32(Buffer.from(a)), "crc32 of bytes");
  ok(Z.crc32(a.subarray(50000), Z.crc32(a.subarray(0, 50000))) === Z.crc32(a), "crc32 continues over pieces");
  ok(await Z.crcBlob(b) === zlib.crc32(Buffer.from(await b.arrayBuffer())), "crc32 of a Blob read in pieces");
  const verify = async (name, blob, count) => {
    const f = await write(name, blob);
    if (have("python3")) {
      const r = run("python3", ["-c", "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip() or 'ok',len(z.namelist()))", f]).trim();
      ok(r === "ok " + count, name + " python zipfile: " + r);
    }
    if (have("unzip")) { try { run("unzip", ["-tq", f]); ok(true); } catch (e) { ok(false, name + " unzip -t: " + e.stdout); } }
  };
  await verify("plain.zip", await Z.buildAsync([{ name: "a.bin", data: a }, { name: "b.bin", blob: b }, { name: "a.bin", data: a }]), 3);
  Z._limit(1000); /* entries of 1000 bytes or more, and archives past that offset, take the ZIP64 route */
  await verify("zip64.zip", await Z.buildAsync([{ name: "a.bin", data: a }, { name: "b.bin", blob: b }, { name: "c.bin", data: new Uint8Array(10) }]), 3);
  Z._limit(0xFFFFFFFF);
  const many = []; for (let i = 0; i < 70000; i++) many.push({ name: "f" + i + ".txt", data: new Uint8Array([i & 255]) });
  await verify("many.zip", Z.build(many), 70000); /* more than 65 535 files -> ZIP64 end records */
}

/* ---- PDF: many pages, saved as Blob parts, reloaded lazily, merged, trimmed ---- */
{
  const N = 3000, doc = P.Doc.create(), font = await doc.embedFont("Helvetica");
  for (let i = 0; i < N; i++) { const pg = doc.addPage([300, 200]); pg.drawText("Page " + (i + 1) + " of " + N, { x: 20, y: 100, size: 14, font }); }
  doc.setTitle("Heavy ✓");
  const blob = await doc.saveBlob();
  ok(blob instanceof Blob && blob.size > 100000, "saveBlob returns a Blob");
  const f = await write("many.pdf", blob);
  if (have("qpdf")) { try { run("qpdf", ["--check", f]); ok(true); } catch (e) { ok(false, "qpdf --check many.pdf: " + e.stdout + e.stderr); } }
  if (have("pdfinfo")) { ok(/Pages:\s+3000\b/.test(run("pdfinfo", [f])), "pdfinfo pages 3000"); }
  if (have("pdftotext")) { ok(run("pdftotext", ["-f", "2999", "-l", "2999", f, "-"]).includes("Page 2999 of 3000"), "page 2999 text"); }
  const back = await P.Doc.loadAsync(blob);
  ok(back.getPageCount() === N, "loadAsync(Blob) page count");
  ok(typeof back.trim === "function" && back.trim() === back, "Doc.trim() returns the document");
  const out = P.Doc.create(), cp = await out.copyPages(back, [0, 1499, 2999]); cp.forEach((p) => out.addPage(p));
  const o2 = await write("pick.pdf", await out.saveBlob());
  if (have("pdftotext")) { const t = run("pdftotext", [o2, "-"]).replace(/\s+/g, " "); ok(t.includes("Page 1 of 3000") && t.includes("Page 1500 of 3000") && t.includes("Page 3000 of 3000"), "copied pages keep their text: " + t); }
  /* a Blob-backed page image stays out of the JavaScript heap: embedJpgBlob keeps it as a Blob until the file is written */
  const jpg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDw2w8O5x8n6V0lh4azj5P0rvtL8O5x8lddpfhrOPk/SvGwlb60eflHEnLbU84sPC+cfJ+lFe1WuixwkKI97+g7fWitKtfLKM3CrVXMuyb/ABSaP0nB8STdJNM//9k=", "base64");
  const d2 = P.Doc.create(), im = await d2.embedJpgBlob(new Blob([jpg]), new Uint8Array(jpg.subarray(0, 65536)));
  ok(im.width === 24 && im.height === 16, "embedJpgBlob reads the frame header: " + im.width + "x" + im.height);
  d2.addPage([100, 100]).drawImage(im, { x: 10, y: 10, width: 48, height: 32 });
  const o3 = await write("jpg.pdf", await d2.saveBlob());
  if (have("qpdf")) { try { run("qpdf", ["--check", o3]); ok(true); } catch (e) { ok(false, "qpdf --check jpg.pdf: " + e.stdout + e.stderr); } }
  if (have("pdfimages")) { const l = run("pdfimages", ["-list", o3]); ok(/\b24\s+16\b.*jpeg/.test(l), "pdfimages sees the JPEG: " + l); }
  /* the stored picture is byte for byte the Blob that was given */
  if (have("pdfimages")) { const pre = path.join(dir, "ex"); run("pdfimages", ["-all", o3, pre]); const g = fs.readdirSync(dir).filter((n) => n.startsWith("ex-")); ok(g.length === 1 && Buffer.compare(fs.readFileSync(path.join(dir, g[0])), jpg) === 0, "JPEG data copied unchanged"); }
}

/* ---- deep and damaged input must fail cleanly, not hang or blow the stack ---- */
{
  const deep = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[" + Array.from({ length: 5000 }, (_, i) => (i + 3) + " 0 R").join(" ") + "]/Count 5000>>endobj\n" + Array.from({ length: 5000 }, (_, i) => (i + 3) + " 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\n").join("") + "trailer<</Root 1 0 R/Size 5003>>\n%%EOF\n";
  const d = P.Doc.load(new TextEncoder().encode(deep)); ok(d.getPageCount() === 5000, "5000 pages in a file with no cross-reference table (recovery scan): " + d.getPageCount());
  let threw = false; try { P.Doc.load(new TextEncoder().encode("not a pdf")); } catch (e) { threw = true; } ok(threw, "junk is rejected");
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
