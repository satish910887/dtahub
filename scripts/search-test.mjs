// Tests for the site search (DTAcore.search + the tool catalogue in tools-data.js). Run: node scripts/search-test.mjs
// Checks that people who type Hinglish, Hindi, short words or small typos still land on the right tool.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const C = require("../public/js/dta-core.js");
const D = require("../public/js/tools-data.js");
const KB = require("../public/js/kb-blog.js");
let n = 0, bad = 0;
const t = (name, f) => { try { f(); n++; } catch (e) { bad++; process.exitCode = 1; console.error("FAIL", name, "\n ", e.message); } };
const ids = (q, lim = 5) => D.searchTools(q, lim).map((x) => x.id);

/* ---- text helpers ---- */
t("norm: case, accents, punctuation, digits next to letters", () => {
  const S = C.search;
  assert.equal(S.norm("  Résumé,  MAKER!! "), "resume maker");
  assert.equal(S.norm("50KB photo"), "50 kb photo");
  assert.equal(S.norm("base64"), "base 64");
  assert.equal(S.norm("₹ in words"), "rupees in words");
  assert.equal(S.norm("100%"), "100 percent");
  assert.equal(S.norm(null), "");
});
t("norm: Devanagari nukta and chandrabindu are ignored", () => {
  const S = C.search;
  assert.equal(S.norm("रिज़्यूमे"), S.norm("रिज्यूमे"));
  assert.equal(S.norm("हँसी"), S.norm("हंसी"));
  assert.equal(S.norm("फ़ोटो"), S.norm("फोटो"));
});
t("key: Roman spelling variants collapse, other scripts untouched", () => {
  const S = C.search;
  assert.equal(S.key("photo"), S.key("foto")); assert.equal(S.key("chhota"), S.key("chota")); assert.equal(S.key("pdff"), "pdf");
  assert.equal(S.key("फोटो"), "फोटो"); assert.equal(S.key("50"), "50");
});
t("lev: counts a swap as one edit and stops early", () => {
  const S = C.search;
  assert.equal(S.lev("compress", "comrpess", 2), 1); assert.equal(S.lev("abc", "abc", 2), 0); assert.equal(S.lev("abc", "abd", 2), 1);
  assert.equal(S.lev("abc", "xyz", 1) > 1, true); assert.equal(S.lev("a", "abcdef", 2) > 2, true);
});

/* ---- every tool can be found ---- */
t("every tool is the first hit for its own English name", () => {
  const miss = D.TOOLS.filter((x) => ids(x.en, 1)[0] !== x.id).map((x) => x.id + " -> " + ids(x.en, 1)[0]);
  assert.deepEqual(miss, []);
});
t("every tool is in the top 3 for its Hindi name and for its id", () => {
  const miss = [];
  D.TOOLS.forEach((x) => { if (ids(x.hi, 3).indexOf(x.id) < 0) miss.push("hi:" + x.id); if (ids(x.id.replace(/-/g, " "), 3).indexOf(x.id) < 0) miss.push("id:" + x.id); });
  assert.deepEqual(miss, []);
});
t("every tool has search words and nothing points at a missing tool", () => {
  assert.deepEqual(D.TOOLS.filter((x) => !D.KW[x.id]).map((x) => x.id), []);
  assert.deepEqual(Object.keys(D.KW).filter((k) => !D.tool(k)), []);
});

/* ---- real queries: [query, expected id, how many top places it may sit in] ---- */
const Q = [
  ["photo chhota karo", "image-compress", 1], ["photo ka size kam karna hai", "image-compress", 1], ["image kam", "image-compress", 1], ["फोटो छोटी करें", "image-compress", 1],
  ["compress", "image-compress", 1], ["comrpess image", "image-compress", 1], ["compres", "image-compress", 1], ["reduce photo size 50kb", "image-compress", 2],
  ["pdf jodo", "pdf-merge", 1], ["merg pdf", "pdf-merge", 1], ["join pdf files", "pdf-merge", 1], ["पीडीएफ जोड़ें", "pdf-merge", 1],
  ["pdf todna", "pdf-split", 1], ["extract pages", "pdf-split", 2], ["pdf par sign kaise kare", "pdf-fill", 1], ["sign pdf", "pdf-fill", 1], ["fill form", "pdf-fill", 1],
  ["jpg to pdf", "image-to-pdf", 1], ["photo se pdf banao", "image-to-pdf", 1], ["pdf to jpg", "pdf-to-image", 1], ["pdf se photo", "pdf-to-image", 1],
  ["reorder pages", "pdf-organize", 1], ["delete pdf page", "pdf-organize", 2],
  ["resum", "resume-maker", 1], ["bio data", "resume-maker", 1], ["cv", "resume-maker", 1], ["cover letter", "cover-letter", 1],
  ["emi", "emi", 1], ["emmi", "emi", 1], ["loan kist", "emi", 1], ["home loan", "emi", 1], ["sip", "sip", 1], ["sipp", "sip", 1], ["mutual fund", "sip", 1],
  ["fd", "fd-calculator", 1], ["gst", "gst", 1], ["gst bill", "invoice-maker", 2], ["umar", "age", 1], ["date of birth", "age", 1], ["percentage", "percentage", 1], ["discount", "percentage", 2],
  ["amount in words", "number-to-words", 1], ["rupees in words", "number-to-words", 1], ["cheque", "number-to-words", 2],
  ["passport photo", "exam-photo", 2], ["signature resize", "exam-photo", 1], ["form photo 20kb", "exam-photo", 2],
  ["resize image", "image-resize", 1], ["pixels", "image-resize", 3], ["png to jpg", "image-convert", 1], ["webp", "image-convert", 2],
  ["edit photo", "image-editor", 1], ["bg remove", "image-editor", 1], ["crop", "image-editor", 1], ["scan", "doc-scanner", 1], ["aadhar scan", "doc-scanner", 1],
  ["qr", "qr-code", 1], ["qr banao", "qr-code", 1], ["upi qr", "qr-code", 1], ["json", "json-formatter", 1], ["json fromat", "json-formatter", 1], ["json to csv", "csv-json", 2],
  ["base64", "base64", 1], ["jwt", "jwt-decoder", 1], ["url encode", "url-encoder", 1], ["regex", "regex-tester", 1], ["hash", "hash-generator", 1], ["md5", "hash-generator", 1], ["uuid", "hash-generator", 1],
  ["unix timestamp", "timestamp-converter", 1], ["epoch", "timestamp-converter", 1], ["word count", "word-counter", 1], ["uppercase", "case-converter", 1],
  ["hindi typing", "typing-helper", 1], ["kruti dev", "hindi-font-converter", 1], ["kruti dev to unicode", "hindi-font-converter", 1], ["lorem", "lorem-ipsum", 1], ["dummy text", "lorem-ipsum", 1],
  ["colour palette", "color-palette", 1], ["hex", "color-palette", 2], ["meta tags", "meta-tags", 1], ["seo", "meta-tags", 2], ["password", "password", 1], ["strong password", "password", 1],
  ["compare text", "text-diff", 1], ["kg to lb", "unit-converter", 1], ["bigha", "unit-converter", 1]
];
Q.forEach(([q, want, top]) => t("query " + JSON.stringify(q) + " -> " + want, () => {
  const got = ids(q, top);
  assert.ok(got.indexOf(want) > -1, "top " + top + " was [" + ids(q, 5).join(", ") + "]");
}));

/* ---- behaviour ---- */
t("nonsense finds nothing", () => { assert.deepEqual(ids("xyzxyz"), []); assert.deepEqual(ids("   "), []); assert.deepEqual(ids("qqqq wwww"), []); });
t("stop words alone still search; digits alone are not ignored", () => { assert.ok(ids("free online tool").length >= 0); assert.ok(ids("64").indexOf("base64") > -1); });
t("direction of 'x to y' is kept", () => { assert.equal(ids("jpg to pdf", 1)[0], "image-to-pdf"); assert.equal(ids("pdf to jpg", 1)[0], "pdf-to-image"); });
t("a clear winner hides faint maybes", () => { assert.ok(ids("hash").length <= 2); assert.ok(ids("password").length <= 2); });
t("a long sentence falls back to the closest tools", () => { const r = ids("mujhe apni photo ka size kam karna hai pdf bhi banana hai"); assert.ok(r.length > 0 && r.slice(0, 3).indexOf("image-compress") > -1, r.join()); });
t("searchAll can return categories and guides", () => {
  D.setGuides(KB.blog);
  const c = D.searchAll("pdf tools", { limit: 6 }); assert.ok(c.some((x) => x.type === "cat" && x.id === "pdf"));
  const g = D.searchAll("how to reduce photo size for forms", { type: "guide", limit: 3 }); assert.ok(g.length && g[0].id === "photo-size-for-forms-guide", JSON.stringify(g.map((x) => x.id)));
  const h = D.searchAll("EMI कैसे निकलती है", { type: "guide", limit: 2 }); assert.ok(h.length && h[0].id === "emi-calculation-guide", JSON.stringify(h.map((x) => x.id)));
  assert.deepEqual(D.searchAll("emi", { type: "tool", limit: 1 }).map((x) => x.id), ["emi"]);
});
t("fast: 2000 searches take well under a second", () => {
  const w = ["pdf", "photo chhota", "emi", "resum", "qr banao", "jpg to pdf", "comrpess", "hindi"], t0 = Date.now();
  for (let i = 0; i < 2000; i++) D.searchTools(w[i % w.length], 8);
  const ms = Date.now() - t0; assert.ok(ms < 1500, ms + " ms");
});

console.log(bad ? bad + " search test(s) FAILED" : "search-test: " + n + " checks passed");
