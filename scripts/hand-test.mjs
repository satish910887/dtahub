// Tests for passing a file between tools (js/dta-hand.js), the home "start with a file" box and the Android share target.
// Checks the tool list against each tool page's real file box, the helper functions, and the manifest / service worker / share page.
// The browser side (dialog, paste, drop, download offer, share through the worker) is exercised by the Playwright run described in the project notes.
// Run: node scripts/hand-test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const PUB = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../public");
const rd = (f) => fs.readFileSync(path.join(PUB, f), "utf8");
const C = require("../public/js/dta-core.js");
const D = require("../public/js/tools-data.js");
globalThis.self = globalThis; globalThis.DTA = D; globalThis.DTAcore = C;
require("../public/js/dta-hand.js");
const H = globalThis.DTAhand;
let n = 0, bad = 0;
const t = (name, f) => { try { f(); n++; } catch (e) { bad++; process.exitCode = 1; console.error("FAIL", name, "\n ", e.message); } };
const file = (name, type = "") => ({ name, type });
const box = (accept) => ({ getAttribute: (k) => (k === "accept" ? accept : null) });

/* ---- the list of tools that take a file ---- */
t("every tool in TAKES exists, with a clear kind and a hint in both languages", () => {
  for (const [id, v] of Object.entries(D.TAKES)) {
    assert.ok(D.tool(id), id + " is not a tool");
    assert.match(v, /^(img|pdf)\+?$/, id);
    const h = D.HINT[id]; assert.ok(h && h[0] && h[1] && /[ऀ-ॿ]/.test(h[1]), "hint for " + id);
  }
  assert.deepEqual(Object.keys(D.HINT).filter((k) => !D.TAKES[k]), []);
});
t("TAKES matches each tool page's own file box (kind and one-or-many)", () => {
  for (const [id, v] of Object.entries(D.TAKES)) {
    const html = rd("tools/" + id + ".html");
    const boxes = [...html.matchAll(/<label class="drop"[^>]*>\s*<input([^>]*)>/g)].map((m) => m[1]).filter((a) => !/\bcapture\b/.test(a));
    assert.ok(boxes.length, id + " has no file box");
    const kind = v.slice(0, 3), many = v.endsWith("+");
    const ok = boxes.find((a) => { const acc = (/accept="([^"]*)"/.exec(a) || [, ""])[1].toLowerCase(); return kind === "img" ? acc.includes("image") : acc.includes("pdf"); });
    assert.ok(ok, id + ": no file box takes " + kind);
    assert.equal(/\bmultiple\b/.test(ok), many, id + ": multiple does not match TAKES");
  }
});
t("every tool whose box takes photos or PDFs and is a clear 'start here' tool is offered", () => {
  const must = ["image-compress", "image-resize", "image-convert", "image-to-pdf", "image-editor", "exam-photo", "doc-scanner", "pdf-merge", "pdf-split", "pdf-organize", "pdf-fill", "pdf-to-image"];
  assert.deepEqual(must.filter((id) => !D.TAKES[id]), []);
});
t("handoffTools: kind, several files, and leaving out the tool you are in", () => {
  assert.deepEqual(D.handoffTools("img", false).slice(0, 2), ["image-compress", "exam-photo"]);
  assert.ok(!D.handoffTools("img", true).includes("image-editor") && D.handoffTools("img", true).includes("image-to-pdf"));
  assert.deepEqual(D.handoffTools("pdf", true), ["pdf-merge"]);
  assert.ok(!D.handoffTools("img", false, "image-compress").includes("image-compress"));
  assert.deepEqual(D.handoffTools("zip", false), []);
});

/* ---- what a file is ---- */
t("kindOf and kindOfAll", () => {
  assert.equal(H.kindOf(file("a.JPG")), "img"); assert.equal(H.kindOf(file("x", "image/heic")), "img"); assert.equal(H.kindOf(file("doc.pdf")), "pdf");
  assert.equal(H.kindOf(file("x", "application/pdf")), "pdf"); assert.equal(H.kindOf(file("a.txt", "text/plain")), ""); assert.equal(H.kindOf(null), "");
  assert.equal(H.kindOfAll([file("a.jpg"), file("b.png")]), "img"); assert.equal(H.kindOfAll([file("a.pdf"), file("b.pdf")]), "pdf");
  assert.equal(H.kindOfAll([file("a.jpg"), file("b.pdf")]), "mixed"); assert.equal(H.kindOfAll([file("a.jpg"), file("b.txt")]), ""); assert.equal(H.kindOfAll([]), "");
});
t("takes: a file box takes a file by type, extension or wildcard", () => {
  assert.ok(H.takes(box("image/*"), file("a.jpg", "image/jpeg"))); assert.ok(H.takes(box("image/*"), file("a.heic", "")));
  assert.ok(!H.takes(box("image/*"), file("a.pdf", "application/pdf"))); assert.ok(H.takes(box("application/pdf,.pdf"), file("scan.PDF", "")));
  assert.ok(H.takes(box(".csv,.json"), file("DATA.CSV", ""))); assert.ok(!H.takes(box(".csv,.json"), file("a.png", "image/png")));
  assert.ok(H.takes(box(""), file("anything.bin"))); assert.ok(H.takes(box("text/plain"), file("n", "text/plain")));
});

/* ---- the share target and the pieces around it ---- */
t("manifest declares a POST share target for photos and PDFs", () => {
  const m = JSON.parse(rd("manifest.webmanifest")), s = m.share_target;
  assert.ok(s); assert.equal(s.action, "/share-target"); assert.equal(s.method, "POST"); assert.equal(s.enctype, "multipart/form-data");
  const f = s.params.files[0]; assert.equal(f.name, "files"); assert.ok(f.accept.includes("image/*") && f.accept.includes("application/pdf"));
});
t("service worker handles the share POST, keeps the same record shape as dta-hand.js, and caches /share", () => {
  const sw = rd("sw.js"), hand = rd("js/dta-hand.js");
  assert.match(sw, /pathname === "\/share-target"/); assert.match(sw, /Response\.redirect\(failed \? "\/share\?e=1" : "\/share", 303\)/);
  assert.match(sw, /indexedDB\.open\("dta-hand", 1\)/); assert.match(hand, /var DB = "dta-hand", ST = "files"/); assert.match(hand, /indexedDB\.open\(DB, 1\)/);
  assert.match(sw, /createObjectStore\("files", \{ keyPath: "id", autoIncrement: true \}\)/); assert.match(hand, /createObjectStore\(ST, \{ keyPath: "id", autoIncrement: true \}\)/);
  assert.match(sw, /s\.add\(\{ t, src: "share", name: f\.name \|\| "file", type: f\.type \|\| "", blob: f \}\)/); assert.match(hand, /s\.add\(\{ t: t, src: src \|\| "", name: files\[i\]\.name \|\| "file", type: files\[i\]\.type \|\| "", blob: files\[i\] \}\)/);
  const pre = JSON.parse(/const PRE = (\[.*?\]);/.exec(sw)[1]); assert.ok(pre.includes("/share") && !pre.includes("/share.html"));
  assert.ok(sw.indexOf('r.method === "POST"') < sw.indexOf('r.method !== "GET"'), "POST must be looked at before non-GET requests are ignored");
});
t("share page is not indexed, not in the sitemap, and loads what it needs in order", () => {
  const h = rd("share.html"); assert.match(h, /<meta name="robots" content="noindex">/);
  assert.ok(!rd("sitemap.xml").includes("/share"));
  const order = ["/js/dta-core.js", "/js/tools-data.js", "/js/tool.js", "/js/dta-hand.js", "/js/pg/share.js"].map((s) => h.indexOf(s)); assert.ok(order.every((x) => x > 0) && order.every((x, i) => !i || x > order[i - 1]), order.join());
  assert.ok(fs.existsSync(path.join(PUB, "js/pg/share.js"))); assert.match(h, /id="shareBox"/); assert.match(h, /id="shareFile"/);
});
t("home page has the start-with-a-file box for photos and PDFs", () => {
  const h = rd("index.html"), m = /<label class="hero-file[^"]*" id="heroFile">\s*<input([^>]*)>/.exec(h); assert.ok(m, "no #heroFile");
  assert.ok(/accept="[^"]*image\/\*/.test(m[1]) && /accept="[^"]*application\/pdf/.test(m[1]) && /\bmultiple\b/.test(m[1]) && /aria-label=/.test(m[1]));
});
t("file boxes stay reachable with the keyboard (input is hidden visually, not with display:none)", () => {
  const css = rd("css/tool.css") + rd("css/style.css");
  assert.ok(!/\.drop input\s*\{\s*display:\s*none/.test(css), ".drop input must not be display:none");
  assert.match(css, /\.drop:focus-within\s*\{/); assert.match(css, /\.hero-file:focus-within\s*\{/);
});
t("tool.js wires paste, drop anywhere, the download offer and receiving", () => {
  const j = rd("js/tool.js");
  for (const needle of ['addEventListener("paste"', '"dragenter"', "onSaved", "from=hand", "H.receive()", "H.route(", "H.chooser(", ".hero-file"]) assert.ok(j.includes(needle), needle);
  assert.match(rd("js/dta-core.js"), /C\.files\.onSaved\(blob, name, quiet\)/);
});
t("settings page also clears the parked file", () => assert.match(rd("js/pg/settings.js"), /deleteDatabase\("dta-hand"\)/));

console.log(bad ? bad + " hand test(s) FAILED" : "hand-test: " + n + " checks passed");
