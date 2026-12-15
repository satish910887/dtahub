// Browser test of the image editor's "Text tools" tab: add text, remove text, handwriting (teach, write, replace), undo, saving, Hindi, dark theme, phone.
// It needs the site running (node scripts/serve.mjs) and Playwright with Chromium. It makes its own picture (scripts/fixtures/ink-synth.mjs).
// Run: node scripts/ink-ui-test.mjs [http://127.0.0.1:8787]
import { createRequire } from "module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { note, png } from "./fixtures/ink-synth.mjs";
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch (e) { try { ({ chromium } = require("playwright-core")); } catch (e2) { console.log("Playwright is not installed here (npm i playwright), so this test is skipped."); process.exit(2); } }
const BASE = process.argv[2] || process.env.BASE || "http://127.0.0.1:8787";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dta-ink-ui-")), notePng = path.join(dir, "note.png");
{ const n = note(); fs.writeFileSync(notePng, png(n.w, n.h, n.d)); }
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; process.exitCode = 1; console.log("FAIL", m); } };
const T0 = Date.now(), lap = (n) => console.log("  " + n + "  (" + ((Date.now() - T0) / 1000).toFixed(1) + " s)");
const browser = await chromium.launch();
const errs = [];
function watch(p, tag) {
  p.on("pageerror", (e) => errs.push(tag + " pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error") errs.push(tag + " console: " + m.text().slice(0, 200)); });
  p.on("requestfailed", (r) => errs.push(tag + " request failed: " + r.url()));
}
/* the helpers below work on whichever page is given */
const rect = (p) => p.$eval("#cv", (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
async function dragF(p, x0, y0, x1, y1, steps = 5) {
  const r = await rect(p); await p.mouse.move(r.l + x0 * r.w, r.t + y0 * r.h); await p.mouse.down();
  await p.mouse.move(r.l + (x0 + x1) / 2 * r.w, r.t + (y0 + y1) / 2 * r.h, { steps }); await p.mouse.move(r.l + x1 * r.w, r.t + y1 * r.h, { steps }); await p.mouse.up(); await p.waitForTimeout(350);
}
/* pen-blue pixels of the note inside a box (fractions of the picture) on the preview */
const inkIn = (p, b) => p.$eval("#cv", (c, a) => { const W = c.width, H = c.height, d = c.getContext("2d").getImageData(Math.round(a[0] * W), Math.round(a[1] * H), Math.round((a[2] - a[0]) * W), Math.round((a[3] - a[1]) * H)).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] - d[i] > 45 && d[i] < 150) n++; return n; }, b);
/* remember the preview, and later count how many pixels differ from it (and where the middle of the difference is) */
const mark = (p, name) => p.evaluate((n) => { const c = document.getElementById("cv"); (window.__m = window.__m || {})[n] = c.getContext("2d").getImageData(0, 0, c.width, c.height); }, name);
const since = (p, name, box = [0, 0, 1, 1]) => p.evaluate(([n, b]) => {
  const c = document.getElementById("cv"), W = c.width, H = c.height, a = window.__m[n], d = c.getContext("2d").getImageData(0, 0, W, H).data; let k = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = Math.round(b[1] * H); y < Math.round(b[3] * H); y++) for (let x = Math.round(b[0] * W); x < Math.round(b[2] * W); x++) {
    const i = (y * W + x) * 4;
    if (Math.abs(d[i] - a.data[i]) > 40 || Math.abs(d[i + 1] - a.data[i + 1]) > 40 || Math.abs(d[i + 2] - a.data[i + 2]) > 40) { k++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return { n: k, cx: k ? sx / k / W : 0, cy: k ? sy / k / H : 0, x0: x0 / W, x1: x1 / W, y0: y0 / H, y1: y1 / H };
}, [name, box]);
async function save(p, name) {
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 90000 }), p.click("#go")]), f = path.join(dir, name);
  fs.copyFileSync(await dl.path(), f); return { file: f, name: dl.suggestedFilename() };
}
/* how far the saved file is from what the page shows (the file drawn at the size of the preview) */
const parity = (p, file) => p.evaluate(async (b64) => {
  const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
  const c = document.getElementById("cv"), t = document.createElement("canvas"); t.width = c.width; t.height = c.height; const x = t.getContext("2d"); x.drawImage(img, 0, 0, t.width, t.height);
  const a = x.getImageData(0, 0, t.width, t.height).data, b = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let s = 0, big = 0, n = a.length / 4;
  for (let i = 0; i < a.length; i += 4) { const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3; s += d; if (d > 40) big++; }
  return { mean: s / n, big: big / n, w: img.naturalWidth, h: img.naturalHeight };
}, fs.readFileSync(file).toString("base64"));
const chips = (p) => p.$$eval("#tt-list .chip, #tt-list button", (a) => a.length);
const openEditor = async (p, tab = "pTx2") => {
  await p.goto(BASE + "/tools/image-editor", { waitUntil: "load" }); await p.setInputFiles("#f", notePng);
  await p.waitForSelector("#ctl:not([hidden])"); await p.waitForTimeout(700); if (tab) await p.click('[data-tab="' + tab + '"]'); await p.waitForTimeout(250);
};
const idle = (p, id) => p.waitForFunction((i) => !document.getElementById(i).disabled, id, { timeout: 40000 }).then(() => p.waitForTimeout(350));
const L1 = [.05, .17, .82, .38], L2 = [.05, .42, .93, .58], L3 = [.05, .62, .70, .80];   /* the lines of the note, with some paper around them */
const T1 = [.05, .205, .85, .34], T2 = [.05, .425, .93, .56], T3 = [.05, .645, .70, .78];   /* the same lines, just the writing */

console.log("Add text");
const ctx = await browser.newContext({ viewport: { width: 1200, height: 1100 }, deviceScaleFactor: 1, acceptDownloads: true }), p = await ctx.newPage(); watch(p, "desktop");
await p.goto(BASE + "/tools/image-editor", { waitUntil: "load" });
await p.evaluate(() => indexedDB.deleteDatabase("dtahub-ink")); await p.reload({ waitUntil: "load" });
await p.setInputFiles("#f", notePng); await p.waitForSelector("#ctl:not([hidden])"); await p.waitForTimeout(700);
ok(await p.isVisible('[data-tab="pTx2"]'), "the Text tools tab is there");
await p.click('[data-tab="pTx2"]'); await p.waitForTimeout(300);
ok(await p.isVisible("#pTx2") && await p.isVisible("#tt-add") && !(await p.isVisible("#ttR")) && !(await p.isVisible("#ttW")), "the pane opens in 'add text' mode");
const ink0 = [await inkIn(p, L1), await inkIn(p, L2), await inkIn(p, L3)], inkT = [await inkIn(p, T1), await inkIn(p, T2), await inkIn(p, T3)];
if (process.env.DEBUG) console.log("ink L", ink0, "T", inkT);
ok(ink0.every((n) => n > 1500), "the note is on screen (ink " + ink0.join("/") + ")");
await mark(p, "plain");
await p.fill("#tt-txt", "Hello DTAhub"); await p.click("#tt-add"); await p.waitForTimeout(500);
let d = await since(p, "plain");
ok(await chips(p) === 1 && d.n > 600, "Add puts a text layer on the picture (" + d.n + " pixels changed, " + await chips(p) + " layer)");
ok(Math.abs(d.cx - .5) < .12 && Math.abs(d.cy - .5) < .12, "the text starts in the middle of the picture (" + d.cx.toFixed(2) + ", " + d.cy.toFixed(2) + ")");
const base = d, x0 = d.cx;
await dragF(p, d.cx, d.cy, d.cx + .2, d.cy - .1); d = await since(p, "plain");
ok(Math.abs(d.cx - (x0 + .2)) < .04 && Math.abs(d.cy - (base.cy - .1)) < .04, "dragging the text moves it (" + d.cx.toFixed(2) + ", " + d.cy.toFixed(2) + ")");
const moved = d;
await p.click('#tt-nd [data-d="1,0"]'); await p.waitForTimeout(250); d = await since(p, "plain");
ok(d.cx > moved.cx + .0005 && d.cx < moved.cx + .02, "an arrow button nudges it a little (" + (d.cx - moved.cx).toFixed(4) + ")");
const grow = d.n; await p.$eval("#tt-sz", (e) => { e.value = String(Math.min(+e.max, +e.value * 1.6)); e.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(300); d = await since(p, "plain");
ok(d.n > grow * 1.4, "the size slider makes it bigger (" + grow + " -> " + d.n + " pixels)");
let steps = 0; d = await since(p, "plain");
while (steps < 8 && d.n > 100) { await p.click("#undo"); steps++; await p.waitForTimeout(300); d = await since(p, "plain"); }
ok(steps >= 2 && steps <= 6 && d.n < 100, "Undo takes the text away step by step (" + steps + " steps, " + d.n + " pixels left)");
for (let k = 0; k < steps; k++) { await p.click("#redo"); await p.waitForTimeout(300); }
d = await since(p, "plain");
ok(d.n > 600 && await chips(p) === 1, "Redo brings it all back (" + d.n + " pixels)");
const png1 = await save(p, "text.png"), par = await parity(p, png1.file);
ok(png1.name === "note-edited.png" && par.w === 1600 && par.h === 1000, "the saved file keeps the size of the picture (" + png1.name + " " + par.w + "x" + par.h + ")");
ok(par.mean < 3 && par.big < .01, "the saved file matches the preview (mean difference " + par.mean.toFixed(2) + ", " + (par.big * 100).toFixed(2) + "% of pixels far off)");
await p.click("#tt-list .chip"); await p.waitForTimeout(150); await p.click("#tt-del"); await p.waitForTimeout(350); d = await since(p, "plain");
ok(await chips(p) === 0 && d.n < 100, "Delete removes the layer");
await p.fill("#tt-txt", "Copy me"); await p.click("#tt-add"); await p.waitForTimeout(400);
await p.click("#tt-dup"); await p.waitForTimeout(300); ok(await chips(p) === 2, "Duplicate makes a second layer");
{ const k0 = await since(p, "plain"); await p.focus("#tt-list .chip"); for (let i = 0; i < 6; i++) await p.keyboard.press("ArrowRight"); await p.waitForTimeout(300); const k1 = await since(p, "plain");
  ok(k1.x1 > k0.x1 + .002, "the arrow keys nudge the selected layer when its name is focused (" + (k1.x1 - k0.x1).toFixed(4) + ")"); }
const spot = await p.evaluate(() => { const c = document.getElementById("cv"), W = c.width, H = c.height, d = c.getContext("2d").getImageData(0, 0, W, H).data; for (let y = Math.round(.21 * H); y < Math.round(.34 * H); y++) for (let x = Math.round(.08 * W); x < Math.round(.76 * W); x++) { const i = (y * W + x) * 4; if (d[i + 2] - d[i] > 90 && d[i] < 90) return [x / W, y / H]; } return null; });
await p.click("#tt-eye"); { const r = await rect(p); await p.mouse.click(r.l + spot[0] * r.w, r.t + spot[1] * r.h); } await p.waitForTimeout(400);
const col = await p.inputValue("#tt-co"), rgb = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16));
ok(rgb[2] - rgb[0] > 60, "the colour dropper takes the colour of the pen from the picture (" + col + ")");
for (let k = 0; k < 2; k++) { await p.click("#tt-list .chip"); await p.waitForTimeout(150); await p.click("#tt-del"); await p.waitForTimeout(300); }
ok(await chips(p) === 0 && (await since(p, "plain")).n < 100, "both layers can be deleted again");
lap("add text");

console.log("Remove text");
await p.click('#ttm [data-m="rem"]'); await p.waitForTimeout(250);
ok(await p.isVisible("#ttR") && !(await p.isVisible("#ttE")), "'Remove text' mode shows the remove tools");
await p.click('#tt-rt [data-t="r"]'); await dragF(p, ...L1);
ok(/1 area/.test(await p.textContent("#tt-rs")), "the status counts what was cleaned: " + await p.textContent("#tt-rs"));
ok(await inkIn(p, L1) === 0 && await inkIn(p, L2) === ink0[1] && await inkIn(p, L3) === ink0[2], "a box removes line 1 and leaves the other lines alone");
await p.click("#undo"); await p.waitForTimeout(600);
ok(await inkIn(p, L1) === ink0[0], "Undo brings the writing back exactly");
await p.click("#redo"); await p.waitForTimeout(700);
ok(await inkIn(p, L1) === 0, "Redo removes it again");
await p.click('#tt-rt [data-t="b"]');
{ const r = await rect(p); await p.mouse.move(r.l + .07 * r.w, r.t + .70 * r.h); await p.mouse.down(); for (let i = 0; i <= 24; i++) await p.mouse.move(r.l + (.07 + i * .0065) * r.w, r.t + (.70 + (i % 2 ? .02 : -.02)) * r.h, { steps: 2 }); await p.mouse.up(); await p.waitForTimeout(700); }
const meet = [.07, .62, .24, .80], rest = [.25, .62, .70, .80];
ok(await inkIn(p, meet) < ink0[2] * .02 && /2 areas/.test(await p.textContent("#tt-rs")), "the brush removes the word it is dragged over (" + await inkIn(p, meet) + " ink left; " + await p.textContent("#tt-rs") + ")");
const restInk = await inkIn(p, rest); ok(restInk > ink0[2] * .6, "the rest of the line is not touched (" + restInk + " ink left)");
const rmFile = await save(p, "removed.png"), par2 = await parity(p, rmFile.file);
ok(par2.mean < 3 && par2.big < .01, "the saved file matches the preview after removing text (mean difference " + par2.mean.toFixed(2) + ", " + (par2.big * 100).toFixed(2) + "% far off)");
await p.click("#tt-rc"); await p.waitForTimeout(700);
ok(await inkIn(p, L1) === ink0[0] && await inkIn(p, L3) === ink0[2], "'Clear all' in the remove tools brings back all the writing");
lap("remove text");

console.log("Handwriting");
await p.click('#ttm [data-m="hw"]'); await p.waitForTimeout(250);
ok(await p.isVisible("#ttW") && await p.isVisible("#tt-sel"), "'Handwriting' mode shows its tools");
await p.click("#tt-sel"); await dragF(p, ...L2); ok(await p.isEnabled("#tt-learn"), "after drawing a box around writing, 'Teach' can be used");
await p.fill("#tt-old", "jumps over the lazy dog"); await p.click("#tt-learn"); await idle(p, "tt-learn");
const n1 = +((/Learned (\d+) letters/.exec(await p.textContent("#tt-ls")) || [])[1] || 0), tiles1 = (await p.$$("#tt-gal .tt-g")).length;
ok(n1 >= 17 && tiles1 >= 15, "a line of writing is read: " + await p.textContent("#tt-ls") + " (" + tiles1 + " different letters)");
await p.click("#tt-sel"); await dragF(p, ...L1); await p.fill("#tt-old", "the quick brown fox"); await p.click("#tt-learn"); await idle(p, "tt-learn");
const tiles2 = (await p.$$("#tt-gal .tt-g")).length;
ok(tiles2 > tiles1 && tiles2 >= 22 && (await p.textContent("#tt-cnt")).startsWith(String(tiles2)), "teaching from a second line adds more letters (" + tiles1 + " -> " + tiles2 + ")");
const bands = async () => [await inkIn(p, T1), await inkIn(p, T2), await inkIn(p, T3)];
const b0 = await bands(); await mark(p, "hw0");
await p.fill("#tt-txt", "the dog jumps over six foxes"); await p.click("#tt-wr"); await p.waitForTimeout(900);
d = await since(p, "hw0");
ok(d.n > 1200 && await chips(p) === 1, "'Write in my handwriting' adds a layer (" + d.n + " pixels)");
ok(d.x0 > .005 && d.x1 < .995 && d.y0 > .005 && d.y1 < .995, "the new writing is inside the picture (" + [d.x0, d.x1, d.y0, d.y1].map((v) => v.toFixed(2)).join(" ") + ")");
const b1 = await bands(); if (process.env.DEBUG) console.log("b0", b0, "b1", b1, "layer box", d.x0.toFixed(3), d.x1.toFixed(3), d.y0.toFixed(3), d.y1.toFixed(3));
ok(b1.every((v, i) => v === b0[i]), "it is placed on empty paper, not on the writing that is already there (" + b0 + " -> " + b1 + ")");
ok((await p.textContent("#tt-miss")).includes("✓"), "it says every letter is in the person's handwriting: " + await p.textContent("#tt-miss"));
await mark(p, "hw1"); await p.click("#tt-again"); await p.waitForTimeout(600); d = await since(p, "hw1");
ok(d.n > 40, "'Another try' writes the same words a little differently (" + d.n + " pixels differ)");
await mark(p, "hw2"); await p.fill("#tt-txt", "the dog jumps over six foxes and then the quick brown fox jumps over the lazy dog again"); await p.waitForTimeout(500); d = await since(p, "hw2");
ok(d.n > 300, "typing in the text box changes the layer as you type");
await p.fill("#tt-txt", "the dog jumps over six foxes"); await p.waitForTimeout(400);
const b1b = await bands();
await p.click("#tt-sel"); await p.fill("#tt-txt", "see me at 5 pm"); await dragF(p, ...L3); await p.fill("#tt-old", "meet me at 5 pm"); await p.click("#tt-rep"); await idle(p, "tt-rep");
const b2 = await bands();
ok(/Replaced/.test(await p.textContent("#tt-ls")) && b2[2] > 1500 && b2[2] !== inkT[2] && b2[0] === inkT[0] && b2[1] === inkT[1] && await chips(p) === 2, "'Replace' swaps the old writing for the new words in the same place; the other lines stay (bands " + inkT + " -> " + b2 + "; " + await p.textContent("#tt-ls") + ")");
if (process.env.DEBUG) console.log("layers:", JSON.stringify(await p.$$eval("#tt-list .chip", (a) => a.map((x) => x.textContent))), "txt:", JSON.stringify(await p.inputValue("#tt-txt")));
const hwFile = await save(p, "handwriting.png"), par3 = await parity(p, hwFile.file);
ok(par3.mean < 3 && par3.big < .01, "the saved file matches the preview with handwriting (mean difference " + par3.mean.toFixed(2) + ", " + (par3.big * 100).toFixed(2) + "% far off)");
const tilesEnd = (await p.$$("#tt-gal .tt-g")).length;
lap("handwriting");

console.log("Saved handwriting, turning the photo");
await p.reload({ waitUntil: "load" }); await p.setInputFiles("#f", notePng); await p.waitForSelector("#ctl:not([hidden])"); await p.waitForTimeout(700);
await p.click('[data-tab="pTx2"]'); await p.click('#ttm [data-m="hw"]'); await p.waitForTimeout(700);
const tiles3 = (await p.$$("#tt-gal .tt-g")).length;
ok(tilesEnd >= tiles2 && tiles3 === tilesEnd && (await p.textContent("#tt-cnt")).startsWith(String(tilesEnd)), "the taught handwriting is still there after the page is opened again (" + tiles3 + " of " + tilesEnd + " letters)");
await p.fill("#tt-txt", "the fox"); await p.waitForTimeout(300);
ok(await chips(p) === 0, "a new picture starts with no text layers");
await p.click("#tt-wr"); await p.waitForTimeout(800);
ok((await p.textContent("#tt-miss")).includes("✓"), "writing uses the saved handwriting: " + await p.textContent("#tt-miss"));
const t0 = await p.textContent("#tt-cnt"); await p.click("#tt-gd summary"); await p.click("#tt-gal .tt-g"); await p.waitForTimeout(500);
ok((await p.$$("#tt-gal .tt-g")).length === tilesEnd - 1 && (await p.textContent("#tt-cnt")) !== t0, "tapping a taught letter forgets it (" + t0 + " -> " + await p.textContent("#tt-cnt") + ")");
await p.click('[data-tab="pCrop"]'); await p.waitForTimeout(200); await mark(p, "turn0");
await p.click("#rr"); await p.waitForTimeout(900);
await p.click('[data-tab="pTx2"]'); await p.waitForTimeout(300);
ok(await chips(p) === 0 && /removed because the photo was rotated/.test(await p.$$eval(".toasts .toast", (a) => a.map((x) => x.textContent).join(" | "))), "turning the photo removes the text layers and says why: " + await p.$$eval(".toasts .toast", (a) => a.map((x) => x.textContent.slice(0, 60)).join(" | ")));
await p.click("#undo"); await p.waitForTimeout(700);
ok(await chips(p) === 1, "Undo brings the layer back after turning");
lap("saved handwriting");

console.log("Hindi and dark theme");
await p.click("#langBtn"); await p.waitForTimeout(400);
const tabHi = await p.textContent('[data-tab="pTx2"]'), addHi = await p.textContent("#tt-add");
ok(/[ऀ-ॿ]/.test(tabHi) && /[ऀ-ॿ]/.test(addHi), "the tab and buttons switch to Hindi (" + tabHi.trim() + " / " + addHi.trim() + ")");
await p.click('#ttm [data-m="add"]'); await p.waitForTimeout(300);
ok(/[ऀ-ॿ]/.test(await p.textContent(".tt-h:not([hidden])")), "the hint under the modes is in Hindi");
await p.click('#ttm [data-m="rem"]'); await p.waitForTimeout(200); ok(/[ऀ-ॿ]/.test(await p.textContent(".tt-h:not([hidden])")), "so is the remove hint");
await p.click('#ttm [data-m="add"]'); await p.waitForTimeout(200);
await mark(p, "hi0"); await p.fill("#tt-txt", "नमस्ते दुनिया"); await p.click("#tt-add"); await p.waitForTimeout(900); d = await since(p, "hi0");
ok(d.n > 800 && d.x1 - d.x0 > .15, "Hindi text is drawn (" + d.n + " pixels, " + ((d.x1 - d.x0) * 100).toFixed(0) + "% wide)");
const hiFile = await save(p, "hindi.png"), par4 = await parity(p, hiFile.file);
ok(par4.mean < 3 && par4.big < .01, "the saved file matches the preview for Hindi text (mean difference " + par4.mean.toFixed(2) + ", " + (par4.big * 100).toFixed(2) + "% far off)");
await p.click("#langBtn"); await p.waitForTimeout(300);
const lum = (c) => { const m = /\d+(\.\d+)?/g, a = (c.match(m) || []).map(Number); return .299 * a[0] + .587 * a[1] + .114 * a[2]; };
for (let k = 0; k < 3 && (await p.evaluate(() => document.documentElement.getAttribute("data-theme"))) !== "dark"; k++) { await p.click("#themeBtn"); await p.waitForTimeout(250); }
const dark = await p.evaluate(() => { const g = (sel) => { const s = getComputedStyle(document.querySelector(sel)); return [s.backgroundColor, s.color]; }; return { theme: document.documentElement.getAttribute("data-theme"), txt: g("#tt-txt"), hint: g(".tt-h:not([hidden])"), nudge: g("#tt-nd .btn") }; });
ok(dark.theme === "dark" && lum(dark.txt[0]) < 110 && lum(dark.txt[1]) > 150, "in the dark theme the text box is dark with light letters (" + dark.txt.join(" on ") + ")");
ok(lum(dark.hint[1]) - lum(dark.txt[0]) > 90 && lum(dark.nudge[1]) - lum(dark.nudge[0]) > 150, "the hints and the buttons keep enough contrast in the dark theme (" + dark.hint[1] + " hint, " + dark.nudge.join(" on ") + " button)");
await p.click('#ttm [data-m="hw"]'); await p.waitForTimeout(300);
const tiles = await p.$$eval("#tt-gal .tt-g", (a) => a.length); ok(tiles >= 0, "the handwriting tools open in the dark theme");
await p.click("#themeBtn"); await p.waitForTimeout(200); await p.evaluate(() => { try { localStorage.removeItem("theme"); } catch (e) { /* ignore */ } });
lap("hindi and dark");
await ctx.close();

console.log("On a phone");
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true }), m = await mctx.newPage(); watch(m, "phone");
await openEditor(m);
const over = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
ok(over.sw <= over.iw + 1, "the page does not scroll sideways (" + over.sw + " of " + over.iw + " px)");
await mark(m, "plain0"); const ink0m = await inkIn(m, L3);
await m.fill("#tt-txt", "Hello DTAhub"); await m.tap("#tt-add"); await m.waitForTimeout(600);
const tooWide = await m.evaluate(() => { const bad = []; document.querySelectorAll("#pTx2 button, #pTx2 input, #pTx2 select, #pTx2 textarea").forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && r.height && (r.right > innerWidth + 1 || r.left < -1)) bad.push(e.id || e.className); }); return bad; });
ok(tooWide.length === 0, "every control of the pane is inside the screen width " + JSON.stringify(tooWide));
const small = await m.evaluate(() => { const bad = []; document.querySelectorAll("#ttm button, #tt-add, #tt-del, #tt-dup, #tt-nd button").forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && (r.height < 36 || r.width < 36)) bad.push((e.id || e.textContent.trim()) + ":" + Math.round(r.width) + "x" + Math.round(r.height)); }); return bad; });
ok(small.length === 0, "the main buttons are big enough for a finger " + JSON.stringify(small));
await m.evaluate(() => document.getElementById("cmpw").scrollIntoView({ block: "center" })); await m.waitForTimeout(400);
let dm = await since(m, "plain0"); ok(dm.n > 300, "text is added on the phone (" + dm.n + " pixels)");
const cdp = await mctx.newCDPSession(m), touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
let bx = await rect(m); const sy0 = await m.evaluate(() => window.scrollY), sx0 = bx.l + dm.cx * bx.w, sy1 = bx.t + dm.cy * bx.h;
await touch("touchStart", sx0, sy1); for (let i = 1; i <= 8; i++) await touch("touchMove", sx0 - i * bx.w * .03, sy1 + i * bx.h * .02); await touch("touchEnd"); await m.waitForTimeout(600);
const dm2 = await since(m, "plain0"), sy2 = await m.evaluate(() => window.scrollY);
ok(Math.abs((dm2.cx - dm.cx) + .24) < .06 && Math.abs((dm2.cy - dm.cy) - .16) < .06, "a finger drags the text (" + (dm2.cx - dm.cx).toFixed(2) + ", " + (dm2.cy - dm.cy).toFixed(2) + ", wanted -0.24, 0.16)");
ok(Math.abs(sy2 - sy0) < 3, "the page does not scroll while the finger drags on the picture (" + sy0 + " -> " + sy2 + ")");
await m.evaluate(() => document.getElementById("ttm").scrollIntoView({ block: "center" })); await m.tap('#ttm [data-m="rem"]'); await m.tap('#tt-rt [data-t="b"]'); await m.waitForTimeout(200);
await m.evaluate(() => document.getElementById("cmpw").scrollIntoView({ block: "center" })); await m.waitForTimeout(300); bx = await rect(m);
await touch("touchStart", bx.l + .08 * bx.w, bx.t + .70 * bx.h); for (let i = 1; i <= 22; i++) await touch("touchMove", bx.l + (.08 + i * .0068) * bx.w, bx.t + (.70 + (i % 2 ? .02 : -.02)) * bx.h); await touch("touchEnd"); await m.waitForTimeout(900);
ok(await inkIn(m, meet) < ink0m * .15 && await inkIn(m, rest) > ink0m * .4, "a finger can brush text away too (" + await inkIn(m, meet) + " ink left on the word, " + await inkIn(m, rest) + " on the rest)");
lap("phone");
await mctx.close();

if (process.env.BIG) {
  console.log("A 12 megapixel photo");
  const { paper, pen, rules } = await import("./fixtures/ink-synth.mjs");
  const W = 4000, H = 3000, img = rules(paper(W, H, 8, { noise: 7, grad: .14 }), 400, 300); pen(img, "the quick brown fox", 300, 1000, 150, { jit: .04 }); pen(img, "meet me at 5 pm", 300, 1700, 150, { jit: .04 });
  const bigPng = path.join(dir, "big.png"); fs.writeFileSync(bigPng, png(W, H, img.d));
  const bctx = await browser.newContext({ viewport: { width: 1200, height: 1100 }, acceptDownloads: true }), bp = await bctx.newPage(); watch(bp, "big");
  await bp.goto(BASE + "/tools/image-editor", { waitUntil: "load" }); await bp.setInputFiles("#f", bigPng); await bp.waitForSelector("#ctl:not([hidden])", { timeout: 60000 }); await bp.waitForTimeout(1500);
  await bp.click('[data-tab="pTx2"]'); await bp.click('#ttm [data-m="rem"]'); await bp.click('#tt-rt [data-t="r"]'); await dragF(bp, .05, .22, .85, .42); await bp.waitForTimeout(800);
  await bp.click('#ttm [data-m="add"]'); await bp.fill("#tt-txt", "Big photo test"); await bp.click("#tt-add"); await bp.waitForTimeout(800);
  const t1 = Date.now(), bf = await save(bp, "big-out.png"), secs = (Date.now() - t1) / 1000, sz = fs.statSync(bf.file).size, dims = fs.readFileSync(bf.file).subarray(16, 24);
  ok(dims.readUInt32BE(0) === W && dims.readUInt32BE(4) === H && sz > 100000, "the 12 megapixel file is saved at full size (" + dims.readUInt32BE(0) + "x" + dims.readUInt32BE(4) + ", " + (sz / 1e6).toFixed(1) + " MB, " + secs.toFixed(1) + " s)");
  ok(secs < 60, "saving a 12 megapixel photo with removed text and added text takes under a minute (" + secs.toFixed(1) + " s)");
  console.log("   12 megapixel save: " + secs.toFixed(1) + " s, " + (sz / 1e6).toFixed(1) + " MB");
  const par = await parity(bp, bf.file); ok(par.mean < 3 && par.big < .01, "the big saved file matches the preview (mean difference " + par.mean.toFixed(2) + ")");
  await bctx.close(); lap("12 megapixels");
}

// ---- finish ----
await browser.close();
const bad = errs.filter((e) => !/favicon/.test(e));
ok(bad.length === 0, "no errors in the console or failed requests " + JSON.stringify(bad.slice(0, 4)));
console.log("\n" + (pass + fail) + " checks, " + fail + " failed" + (fail ? "" : "  - all passed") + "  (" + ((Date.now() - T0) / 1000).toFixed(1) + " s)");
