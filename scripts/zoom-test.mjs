// Browser test for zoom: node scripts/zoom-test.mjs   (dev server on :8787; ONLY=a,b picks sections; SP=<folder> keeps screenshots)
import { createRequire } from "module";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { note, png } from "./fixtures/ink-synth.mjs";
import { miniPdf } from "./fixtures/mini-pdf.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean);
const want = (k) => !ONLY.length || ONLY.includes(k);
const SP = process.env.SP || "";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dta-zoom-"));
const notePng = path.join(dir, "note.png"), pdfFile = path.join(dir, "m.pdf"), tinyPng = path.join(dir, "tiny.png");
{ const n = note(); fs.writeFileSync(notePng, png(n.w, n.h, n.d)); fs.writeFileSync(pdfFile, miniPdf(3)); const t = new Uint8ClampedArray(64 * 48 * 4); for (let i = 0; i < t.length; i += 4) { t[i] = 200; t[i + 1] = 120; t[i + 2] = 60; t[i + 3] = 255; } fs.writeFileSync(tinyPng, png(64, 48, t)); }
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;
const browser = await chromium.launch();
async function open(vp, touch) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: !!touch, isMobile: !!touch, reducedMotion: "reduce" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push("pageerror " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errs.push("console " + m.text().slice(0, 140)); });
  return { p, ctx, errs };
}
const rect = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
const label = (p, i = 0) => p.evaluate((i) => document.querySelectorAll(".dz-v")[i].textContent, i);
const click = async (p, a, i = 0) => { await p.locator('.dz-bar button[data-a="' + a + '"]').nth(i).click(); };
/* the part of the first selector that is really on screen (inside the viewport and every other selector) */
const vis = (p, sels) => p.evaluate((a) => { let x0 = 0, y0 = 0, x1 = innerWidth, y1 = innerHeight; for (const q of a) { const r = document.querySelector(q).getBoundingClientRect(); x0 = Math.max(x0, r.left); y0 = Math.max(y0, r.top); x1 = Math.min(x1, r.right); y1 = Math.min(y1, r.bottom); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }, sels);
const centre = (p, sel) => p.$eval(sel, (e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
const top = (p, sel) => p.$eval(sel, (e) => e.scrollIntoView({ block: "start", behavior: "instant" }));
const shot = async (p, n) => { if (SP) await p.screenshot({ path: path.join(SP, "zt_" + n + ".png") }); };

/* ---------- A: Image Editor ---------- */
async function editor(name, vp, touch) {
  const { p, ctx, errs } = await open(vp, touch);
  await p.goto(BASE + "/tools/image-editor", { waitUntil: "load" });
  await p.setInputFiles("#f", notePng); await p.waitForSelector("#ctl:not([hidden])"); await p.waitForTimeout(800);
  ok(!!(await p.$(".dz-bar")), name + ": bar present");
  ok((await label(p)) === "Fit", name + ": starts at Fit");
  ok(await p.$eval('.dz-b[data-a="out"]', (b) => b.disabled), name + ": minus off at Fit");
  await centre(p, ".ie-stage");
  const f0 = await rect(p, "#cv"), w0 = await p.$eval("#cv", (c) => c.width);
  /* shrink the crop box at Fit first (se handle inwards) so that it is smaller than the view at 200% */
  await p.click('[data-tab="pCrop"]'); await p.waitForTimeout(300); await centre(p, ".ie-stage");
  { const h = await rect(p, '#cbx b[data-h="se"]'), x = h.x + h.w / 2, y = h.y + h.h / 2, c = await rect(p, "#cv");
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - c.w * .3, y - c.h * .3, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
    const cb = await rect(p, "#cbx"); ok(near(cb.w / c.w, .7, .09) && near(cb.h / c.h, .7, .09), name + ": crop box shrinks at Fit (" + (cb.w / c.w).toFixed(2) + ")"); }
  for (let i = 0; i < 3; i++) { await click(p, "in"); await p.waitForTimeout(250); }
  await p.waitForTimeout(700);
  const f1 = await rect(p, "#cv"), w1 = await p.$eval("#cv", (c) => c.width);
  ok((await label(p)) === "200%", name + ": label 200% (" + (await label(p)) + ")");
  ok(near(f1.w / f0.w, 2, .06), name + ": shown size doubled (" + (f1.w / f0.w).toFixed(2) + ")");
  ok(w1 > w0 * 1.4, name + ": preview redrawn sharper (" + w0 + " -> " + w1 + ")");
  const sc = await p.$eval(".ie-stage", (s) => ({ sw: s.scrollWidth, cw: s.clientWidth, tab: s.getAttribute("tabindex"), on: s.classList.contains("dz-on") }));
  ok(sc.sw > sc.cw && sc.on && sc.tab === "0", name + ": stage scrolls and is focusable");
  ok(await p.$eval(".ie-stage", (s) => s.getAttribute("role") === "group" && /Zoomed area/.test(s.getAttribute("aria-label") || "")), name + ": the focusable stage has a name");
  await shot(p, "editor_" + name);
  /* crop handle at 200%: bring the nw handle into the middle of the view, drag it, the corner must follow the pointer */
  await centre(p, ".ie-stage");
  await p.$eval(".ie-stage", (s) => { const h = document.querySelector('#cbx b[data-h="nw"]').getBoundingClientRect(), r = s.getBoundingClientRect(); s.scrollLeft += h.x + h.width / 2 - (r.x + r.width / 2); s.scrollTop += h.y + h.height / 2 - (r.y + r.height / 2); });
  await p.waitForTimeout(200);
  const c0 = await rect(p, "#cbx"), h = await rect(p, '#cbx b[data-h="nw"]'), hx = h.x + h.w / 2, hy = h.y + h.h / 2;
  const vh = await vis(p, [".ie-stage"]); ok(hx > vh.x && hx < vh.x + vh.w && hy > vh.y && hy < vh.y + vh.h, name + ": handle is on screen before the drag");
  await p.mouse.move(hx, hy); await p.mouse.down(); await p.mouse.move(hx + 40, hy + 30, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300);
  const c1 = await rect(p, "#cbx");
  ok(near(c1.x, hx + 40, 4) && near(c1.y, hy + 30, 4), name + ": crop corner follows the pointer at 200% (corner " + (c1.x - hx).toFixed(1) + "," + (c1.y - hy).toFixed(1) + " from where it was grabbed, wanted 40,30)");
  ok(near(c1.x + c1.w, c0.x + c0.w, 4) && near(c1.y + c1.h, c0.y + c0.h, 4), name + ": opposite corner stays");
  /* drawing at 200%: the stroke must land where the pointer went */
  await p.click('[data-tab="pAnn"]'); await p.waitForTimeout(200); await p.click('[data-tool="pen"]'); await centre(p, ".ie-stage"); await p.waitForTimeout(100);
  await p.evaluate(() => { const c = document.getElementById("cv"); window.__s = c.getContext("2d").getImageData(0, 0, c.width, c.height).data.slice(); });
  const v = await vis(p, ["#cv", ".ie-stage"]);
  const ax = v.x + v.w * .2, ay = v.y + v.h * .25, bx = v.x + v.w * .7, by = v.y + v.h * .6;
  await p.mouse.move(ax, ay); await p.mouse.down(); await p.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 5 }); await p.mouse.move(bx, by, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(500);
  const d = await p.evaluate(() => { const c = document.getElementById("cv"), n = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, s = window.__s; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, k = 0; for (let i = 0; i < n.length; i += 4) { if (Math.abs(n[i] - s[i]) + Math.abs(n[i + 1] - s[i + 1]) + Math.abs(n[i + 2] - s[i + 2]) > 60) { const q = i / 4, x = q % c.width, y = (q / c.width) | 0; k++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } } return { k, x0, y0, x1, y1, w: c.width, h: c.height }; });
  const rc = await rect(p, "#cv"), ex = [(ax - rc.x) / rc.w, (ay - rc.y) / rc.h, (bx - rc.x) / rc.w, (by - rc.y) / rc.h];
  ok(d.k > 40, name + ": stroke was drawn (" + d.k + " px)");
  ok(d.k > 40 && near(d.x0 / d.w, ex[0], .03) && near(d.x1 / d.w, ex[2], .03) && near(d.y0 / d.h, Math.min(ex[1], ex[3]), .04) && near(d.y1 / d.h, Math.max(ex[1], ex[3]), .04),
    name + ": stroke lands under the pointer at 200% " + JSON.stringify([+(d.x0 / d.w).toFixed(3), +(d.x1 / d.w).toFixed(3), +(d.y0 / d.h).toFixed(3), +(d.y1 / d.h).toFixed(3)]) + " vs " + JSON.stringify(ex.map((q) => +q.toFixed(3))));
  /* move mode: a drag moves the picture and leaves the drawing alone */
  await click(p, "hand"); await p.$eval(".ie-stage", (s) => { s.scrollLeft = 0; s.scrollTop = 0; });
  const room = await p.$eval(".ie-stage", (s) => [s.scrollWidth - s.clientWidth, s.scrollHeight - s.clientHeight]);
  await p.evaluate(() => { const c = document.getElementById("cv"); window.__s = c.getContext("2d").getImageData(0, 0, c.width, c.height).data.slice(); });
  const sr2 = await vis(p, [".ie-stage"]), mx = sr2.x + sr2.w / 2, my = sr2.y + sr2.h / 2, dx = Math.min(90, room[0]), dy = Math.min(40, room[1]);
  await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(mx - dx, my - dy, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400);
  const after = await p.$eval(".ie-stage", (s) => [s.scrollLeft, s.scrollTop]);
  const same = await p.evaluate(() => { const c = document.getElementById("cv"), n = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, s = window.__s; let k = 0; for (let i = 0; i < n.length; i += 4) if (Math.abs(n[i] - s[i]) > 40) k++; return k; });
  ok(room[0] > 50 && near(after[0], dx, 3) && near(after[1], dy, 3), name + ": move mode pans (" + after + " of room " + room + ")");
  ok(same < 20, name + ": move mode draws nothing (" + same + ")");
  await click(p, "hand");
  /* Ctrl + wheel and keys */
  const l1 = await label(p); await p.mouse.move(mx, my); await p.keyboard.down("Control"); await p.mouse.wheel(0, -300); await p.keyboard.up("Control"); await p.waitForTimeout(400);
  const l2 = await label(p); ok(parseInt(l2) > parseInt(l1), name + ": Ctrl+wheel zooms in (" + l1 + " -> " + l2 + ")");
  await p.$eval(".ie-stage", (s) => s.focus({ preventScroll: true })); await p.keyboard.press("-"); await p.waitForTimeout(200);
  const l3 = await label(p); ok(parseInt(l3) < parseInt(l2), name + ": minus key zooms out (" + l2 + " -> " + l3 + ")");
  await p.keyboard.press("0"); await p.waitForTimeout(700);
  ok((await label(p)) === "Fit", name + ": 0 key returns to Fit");
  await centre(p, ".ie-stage"); const f2 = await rect(p, "#cv"), w2 = await p.$eval("#cv", (c) => c.width);
  ok(near(f2.w, f0.w, 2) && w2 <= w0, name + ": Fit restores size and preview (" + Math.round(f2.w) + "px, " + w2 + ")");
  ok(await p.$eval(".ie-stage", (s) => !s.hasAttribute("tabindex") && !s.hasAttribute("aria-label") && !s.hasAttribute("role")), name + ": at Fit the stage is plain again");
  if (touch) { /* two fingers: zoom, and no stray stroke */
    const cdp = await ctx.newCDPSession(p);
    await p.evaluate(() => { const c = document.getElementById("cv"); window.__s = c.getContext("2d").getImageData(0, 0, c.width, c.height).data.slice(); });
    const s3 = await vis(p, [".ie-stage"]), cx = s3.x + s3.w / 2, cy = s3.y + s3.h / 2;
    const pts = (q) => [{ x: cx - q, y: cy, id: 1 }, { x: cx + q, y: cy, id: 2 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(30) });
    for (let q = 30; q <= 110; q += 10) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(q) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(700);
    const lp = await label(p); ok(parseInt(lp) >= 200, name + ": two-finger pinch zooms (" + lp + ")");
    const stray = await p.evaluate(() => { const c = document.getElementById("cv"), n = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, s = window.__s; if (n.length !== s.length) return 0; let k = 0; for (let i = 0; i < n.length; i += 4) if (Math.abs(n[i] - s[i]) > 40) k++; return k; });
    ok(stray < 30, name + ": pinch leaves no stray stroke (" + stray + ")");
  }
  ok(errs.length === 0, name + ": no page errors " + errs.join(" | "));
  await ctx.close();
}
if (want("a")) { await editor("editor-desk", { width: 1280, height: 900 }, false); await editor("editor-phone", { width: 390, height: 844 }, true); }

/* ---------- B: PDF Fill ---------- */
async function pdfFill(name, vp, touch) {
  const { p, ctx, errs } = await open(vp, touch);
  await p.goto(BASE + "/tools/pdf-fill", { waitUntil: "load" });
  await p.setInputFiles("#f", pdfFile); await p.waitForSelector("#ctl:not([hidden])"); await p.waitForTimeout(1500);
  const pg0 = await rect(p, ".fpg"), bm0 = await p.$eval(".fpg canvas", (c) => c.width);
  ok(!!(await p.$(".dz-bar")) && (await label(p)) === "Fit", name + ": bar present, Fit");
  ok(near(pg0.w, bm0, 2), name + ": page and bitmap match at Fit (" + Math.round(pg0.w) + "/" + bm0 + ")");
  const place = async (tag) => { /* put a text box where we click (a spot on page 1 that nothing sticky covers) */
    if ((await p.$eval('[data-t="text"]', (b) => b.getAttribute("aria-pressed"))) !== "true") await p.click('[data-t="text"]');
    await top(p, "#pages"); await p.waitForTimeout(150);
    const pt = await p.evaluate(() => { const g = document.querySelector(".fpg"), r = g.getBoundingClientRect(), pr = document.getElementById("pages").getBoundingClientRect();
      const x0 = Math.max(r.left, pr.left), x1 = Math.min(r.right, pr.right, innerWidth), y0 = Math.max(r.top, pr.top), y1 = Math.min(r.bottom, pr.bottom, innerHeight);
      for (let fy = .9; fy >= .1; fy -= .05) for (let fx = .3; fx <= .71; fx += .1) { const x = x0 + (x1 - x0) * fx, y = y0 + (y1 - y0) * fy, e = document.elementFromPoint(x, y); if (e && e.closest(".fpg") === g && !e.closest(".it")) return { x, y }; } return null; });
    if (!pt) { ok(false, name + ": no free spot on the page to click " + tag); return null; }
    const n0 = await p.$$eval(".fpg .it", (e) => e.length);
    await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(500);
    const n1 = await p.$$eval(".fpg .it", (e) => e.length);
    if (n1 <= n0) { ok(false, name + ": text box was not added " + tag); return null; }
    const it = await p.$$eval(".fpg .it", (e) => { const r = e[e.length - 1].getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    ok(pt.x >= it.x - 6 && pt.x <= it.x + it.w + 6 && pt.y >= it.y - 4 && pt.y <= it.y + it.h + 6, name + ": text box appears at the click " + tag + " (box " + Math.round(it.x) + "," + Math.round(it.y) + " " + Math.round(it.w) + "x" + Math.round(it.h) + " vs click " + Math.round(pt.x) + "," + Math.round(pt.y) + ")");
    await p.keyboard.press("Escape"); return it; };
  await place("at Fit");
  for (let i = 0; i < 3; i++) { await click(p, "in"); await p.waitForTimeout(400); }
  await p.waitForTimeout(1500);
  const pg1 = await rect(p, ".fpg"), bm1 = await p.$eval(".fpg canvas", (c) => c.width);
  ok((await label(p)) === "200%" && near(pg1.w / pg0.w, 2, .05), name + ": pages doubled (" + (pg1.w / pg0.w).toFixed(2) + ")");
  ok(near(bm1, pg1.w, 3), name + ": page painted again sharper (" + bm0 + " -> " + bm1 + ")");
  const first = await p.$eval(".fpg .it", (e) => { const r = e.getBoundingClientRect(), g = e.closest(".fpg").getBoundingClientRect(); return (r.x - g.x) / g.width; });
  await p.$eval("#pages", (s) => { s.scrollLeft = 0; s.scrollTop = 0; });
  await place("at 200%");
  await click(p, "fit"); await p.waitForTimeout(1500);
  await top(p, "#pages");
  const pg2 = await rect(p, ".fpg"); ok(near(pg2.w, pg0.w, 2), name + ": Fit restores the page width (" + Math.round(pg2.w) + ")");
  const back = await p.$eval(".fpg .it", (e) => { const r = e.getBoundingClientRect(), g = e.closest(".fpg").getBoundingClientRect(); return (r.x - g.x) / g.width; });
  ok(near(back, first, .01), name + ": the first text box keeps its place on the page through zoom (" + first.toFixed(3) + " -> " + back.toFixed(3) + ")");
  ok(errs.length === 0, name + ": no page errors " + errs.join(" | "));
  await ctx.close();
}
if (want("b")) { await pdfFill("pdffill-desk", { width: 1280, height: 900 }, false); await pdfFill("pdffill-phone", { width: 390, height: 844 }, true); }

/* ---------- C: Doc Scanner ---------- */
async function scanner(name, vp, touch) {
  const { p, ctx, errs } = await open(vp, touch);
  await p.goto(BASE + "/tools/doc-scanner", { waitUntil: "load" });
  await p.setInputFiles("#f", notePng); await p.waitForSelector("#ctl:not([hidden])"); await p.waitForTimeout(1500);
  await p.click("#full"); await p.waitForTimeout(500);
  ok((await p.$$(".dz-bar")).length === 2, name + ": two zoom bars (corners and result)");
  ok((await label(p, 0)) === "Fit" && (await label(p, 1)) === "Fit", name + ": both start at Fit");
  const cc0 = await rect(p, "#cc"), cpx0 = await p.$eval("#cc", (c) => c.width), rpx0 = await p.$eval("#rc", (c) => c.width), rr0 = await rect(p, "#rc");
  let g = 0; while ((await label(p, 0)) !== "200%" && g++ < 8) { await click(p, "in", 0); await p.waitForTimeout(250); }
  await p.waitForTimeout(900);
  const cc1 = await rect(p, "#cc"), cpx1 = await p.$eval("#cc", (c) => c.width);
  ok((await label(p, 0)) === "200%" && near(cc1.w / cc0.w, 2, .06), name + ": corner picture doubled (" + (cc1.w / cc0.w).toFixed(2) + ", " + (await label(p, 0)) + ")");
  ok(cpx1 > cpx0 * 1.4, name + ": corner picture drawn with more pixels (" + cpx0 + " -> " + cpx1 + ")");
  const stage = ".dz-st"; /* the first stage is the corner picture */
  await p.$eval("#cc", (c) => { const st = c.closest(".dz-st"); st.scrollLeft = 0; st.scrollTop = 0; st.scrollIntoView({ block: "center", behavior: "instant" }); }); await p.waitForTimeout(200);
  /* drag the top-left corner marker at 200% */
  const v = await vis(p, ["#cc", stage]), sx = v.x + 3, sy = v.y + 3;
  await p.mouse.move(sx, sy); await p.mouse.down(); await p.mouse.move(sx + 60, sy + 40, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(500);
  const cc2 = await rect(p, "#cc");
  const col = await p.evaluate(([fx, fy]) => { const c = document.getElementById("cc"), x = Math.round(fx * c.width), y = Math.round(fy * c.height), d = c.getContext("2d").getImageData(x - 1, y - 1, 3, 3).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } return [r / 9, g / 9, b / 9]; }, [(sx + 60 - cc2.x) / cc2.w, (sy + 40 - cc2.y) / cc2.h]);
  ok(col[2] > 190 && col[2] - col[0] > 50, name + ": the corner marker sits where the pointer was left (colour " + col.map(Math.round) + ")");
  const sc0 = await p.$eval(stage, (s) => [s.scrollLeft, s.scrollTop]);
  /* a drag away from every corner moves the picture instead */
  const room = await p.$eval(stage, (s) => [s.scrollWidth - s.clientWidth, s.scrollHeight - s.clientHeight]);
  const v2 = await vis(p, ["#cc", stage]), mx = v2.x + v2.w / 2, my = v2.y + v2.h / 2;
  await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(mx - 50, my - (room[1] > 30 ? 30 : 0), { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400);
  const sc1 = await p.$eval(stage, (s) => [s.scrollLeft, s.scrollTop]);
  ok(room[0] > 60 ? sc1[0] - sc0[0] > 30 : true, name + ": dragging away from the corners pans the picture (" + (sc1[0] - sc0[0]) + "," + (sc1[1] - sc0[1]) + ")");
  const col2 = await p.evaluate(([fx, fy]) => { const c = document.getElementById("cc"), x = Math.round(fx * c.width), y = Math.round(fy * c.height), d = c.getContext("2d").getImageData(x - 1, y - 1, 3, 3).data; let r = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; b += d[i + 2]; } return [r / 9, b / 9]; }, [(sx + 60 - cc2.x) / cc2.w, (sy + 40 - cc2.y) / cc2.h]);
  ok(col2[1] > 190 && col2[1] - col2[0] > 50, name + ": the corner did not move when the picture was panned");
  /* the result gets its own bar and sharper pixels */
  g = 0; while ((await label(p, 1)) !== "200%" && g++ < 8) { await click(p, "in", 1); await p.waitForTimeout(250); }
  await p.waitForTimeout(1200);
  const rr1 = await rect(p, "#rc"), rpx1 = await p.$eval("#rc", (c) => c.width);
  ok((await label(p, 1)) === "200%" && near(rr1.w / Math.max(1, rr0.w), 2, .3) || rr1.w > rr0.w * 1.5, name + ": result picture is bigger (" + Math.round(rr0.w) + " -> " + Math.round(rr1.w) + ")");
  ok(rpx1 > rpx0 * 1.4, name + ": result redrawn with more pixels (" + rpx0 + " -> " + rpx1 + ")");
  await click(p, "fit", 0); await click(p, "fit", 1); await p.waitForTimeout(900);
  const cc3 = await rect(p, "#cc"); ok(near(cc3.w, cc0.w, 3), name + ": Fit brings the corner picture back (" + Math.round(cc3.w) + ")");
  ok(errs.length === 0, name + ": no page errors " + errs.join(" | "));
  await ctx.close();
}
if (want("c")) { await scanner("scanner-desk", { width: 1280, height: 900 }, false); await scanner("scanner-phone", { width: 390, height: 844 }, true); }

/* ---------- D: result previews (img.pimg) ---------- */
async function pimg(name, vp, touch) {
  const { p, ctx, errs } = await open(vp, touch);
  await p.goto(BASE + "/tools/image-resize", { waitUntil: "load" });
  await p.setInputFiles("#f", notePng); await p.waitForTimeout(800);
  const hiddenBefore = await p.$$eval("#res .dz-bar", (b) => b.map((x) => x.offsetParent === null));
  ok(hiddenBefore.length === 1 && hiddenBefore[0], name + ": the preview bar exists but is hidden before there is a result (" + JSON.stringify(hiddenBefore) + ")");
  await p.fill("#w", "900").catch(() => {}); await p.click("#go");
  await p.waitForSelector("#res:not([hidden])", { timeout: 30000 });
  await p.waitForFunction(() => { const i = document.getElementById("pv"); return i && i.complete && i.naturalWidth > 0 && !i.hidden; }, null, { timeout: 30000 });
  await p.waitForTimeout(400);
  const bar = await p.$eval("#res .dz-bar", (b) => b.offsetParent !== null);
  ok(bar, name + ": the preview bar shows with the result");
  await centre(p, "#pv"); const f0 = await rect(p, "#pv");
  let g = 0; while ((await label(p)) !== "200%" && g++ < 8) { await click(p, "in"); await p.waitForTimeout(200); }
  await p.waitForTimeout(500); const f1 = await rect(p, "#pv");
  ok((await label(p)) === "200%" && near(f1.w / f0.w, 2, .08) || f1.w > f0.w * 1.7, name + ": the result picture grows (" + Math.round(f0.w) + " -> " + Math.round(f1.w) + ", " + (await label(p)) + ")");
  await shot(p, "pimg_" + name);
  await p.$eval("#pv", (i) => { const s = i.closest(".dz-st"); s.focus({ preventScroll: true }); }); await p.keyboard.press("0"); await p.waitForTimeout(400);
  const f2 = await rect(p, "#pv"); ok((await label(p)) === "Fit" && near(f2.w, f0.w, 2), name + ": the 0 key returns to Fit");
  /* many files: no single preview, so no bar */
  await p.setInputFiles("#f", [notePng, tinyPng]); await p.waitForTimeout(800); await p.click("#go");
  await p.waitForFunction(() => document.getElementById("pv").hidden, null, { timeout: 30000 }); await p.waitForTimeout(500);
  const barMany = await p.$eval("#res .dz-bar", (b) => b.offsetParent !== null);
  ok(!barMany, name + ": the bar goes away when there is no single preview");
  ok(errs.length === 0, name + ": no page errors " + errs.join(" | "));
  await ctx.close();
}
if (want("d")) { await pimg("pimg-desk", { width: 1280, height: 900 }, false); await pimg("pimg-phone", { width: 390, height: 844 }, true); }

/* ---------- E: Photo to PDF viewer ---------- */
async function i2p(name, vp, touch) {
  const { p, ctx, errs } = await open(vp, touch);
  await p.goto(BASE + "/tools/image-to-pdf", { waitUntil: "load" });
  ok(await p.$eval("#vh", (h) => h.hidden), name + ": the tip is hidden while there are no photos");
  await p.setInputFiles("#f", [notePng, tinyPng]); await p.waitForSelector("#list .th", { timeout: 15000 }); await p.waitForTimeout(500);
  ok(!(await p.$eval("#vh", (h) => h.hidden)), name + ": the tip shows once there are photos");
  const th = p.locator("#list .th").first();
  ok((await th.getAttribute("role")) === "button" && (await th.getAttribute("tabindex")) === "0" && /View larger/.test((await th.getAttribute("aria-label")) || ""), name + ": thumbnails are buttons with a name");
  await th.click(); await p.waitForSelector('.dzl[role="dialog"]', { timeout: 8000 });
  await p.waitForSelector(".dzl .dz-st img, .dzl .dz-st canvas", { timeout: 8000 }); await p.waitForTimeout(500);
  ok(await p.$eval(".dzl", (d) => d.getAttribute("aria-modal") === "true"), name + ": the viewer is a modal dialog");
  ok(await p.evaluate(() => !!document.activeElement.closest(".dzl")), name + ": focus is inside the viewer");
  ok(await p.evaluate(() => document.documentElement.classList.contains("dzl-open")), name + ": page behind does not scroll");
  const lbl = () => p.$eval(".dzl .dz-v", (b) => b.textContent);
  const pic0 = await rect(p, ".dzl .dz-st img, .dzl .dz-st canvas");
  ok((await lbl()) === "Fit", name + ": viewer starts at Fit");
  for (let i = 0; i < 3; i++) { await p.locator('.dzl .dz-bar button[data-a="in"]').click(); await p.waitForTimeout(250); }
  await p.waitForTimeout(400);
  const pic1 = await rect(p, ".dzl .dz-st img, .dzl .dz-st canvas");
  ok((await lbl()) !== "Fit" && pic1.w > pic0.w * 1.5, name + ": zoom in works in the viewer (" + (await lbl()) + ", " + Math.round(pic0.w) + " -> " + Math.round(pic1.w) + ")");
  await shot(p, "lightbox_" + name);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok(!(await p.$(".dzl")), name + ": Escape closes the viewer");
  ok(await p.evaluate(() => document.activeElement && document.activeElement.classList.contains("th")), name + ": focus returns to the thumbnail");
  ok(await p.evaluate(() => !document.documentElement.classList.contains("dzl-open")), name + ": page scrolls again");
  /* keyboard open, phone Back closes */
  await p.locator("#list .th").nth(1).focus(); await p.keyboard.press("Enter"); await p.waitForSelector(".dzl", { timeout: 8000 });
  await p.goBack(); await p.waitForTimeout(500);
  ok(!(await p.$(".dzl")) && /image-to-pdf/.test(p.url()), name + ": Back closes the viewer and stays on the tool (" + p.url().replace(BASE, "") + ")");
  /* the viewer must not break the tool: make the PDF still works */
  ok(errs.length === 0, name + ": no page errors " + errs.join(" | "));
  await ctx.close();
}
if (want("e")) { await i2p("photo2pdf-desk", { width: 1280, height: 900 }, false); await i2p("photo2pdf-phone", { width: 390, height: 844 }, true); }

/* ---------- F: PDF Organize ---------- */
async function organize(name, vp, touch) {
  const { p, ctx, errs } = await open(vp, touch);
  await p.goto(BASE + "/tools/pdf-organize", { waitUntil: "load" });
  await p.setInputFiles("#f", pdfFile); await p.waitForSelector("#pg .pc", { timeout: 15000 }); await p.waitForTimeout(1800);
  ok((await label(p)) === "Normal", name + ": bar starts at Normal (" + (await label(p)) + ")");
  const t0 = await rect(p, "#pg .pc .tb"), px0 = await p.$eval("#pg .pc .tb canvas", (c) => c.width), ch0 = await rect(p, "#pg .pc .tb canvas");
  await click(p, "in"); await p.waitForTimeout(1800);
  const t1 = await rect(p, "#pg .pc .tb"), px1 = await p.$eval("#pg .pc .tb canvas", (c) => c.width), ch1 = await rect(p, "#pg .pc .tb canvas");
  ok((await label(p)) === "140%" && near(t1.h / t0.h, 1.4, .08), name + ": page boxes grow (" + Math.round(t0.h) + " -> " + Math.round(t1.h) + ", " + (await label(p)) + ")");
  ok(near(ch1.h / ch0.h, 1.4, .1) && px1 >= px0, name + ": the page pictures grow with their boxes and stay sharp (" + Math.round(ch0.h) + " -> " + Math.round(ch1.h) + " px high, bitmap " + px0 + " -> " + px1 + ")");
  await click(p, "out"); await click(p, "out"); await p.waitForTimeout(1500);
  const t2 = await rect(p, "#pg .pc .tb"); ok((await label(p)) === "70%" && t2.h < t0.h * .8, name + ": page boxes shrink (" + Math.round(t2.h) + ", " + (await label(p)) + ")");
  await click(p, "fit"); await p.waitForTimeout(1200);
  /* open one page in the viewer */
  const tb = p.locator("#pg .pc .tb").first();
  ok((await tb.getAttribute("role")) === "button", name + ": a page is a button");
  await tb.click(); await p.waitForSelector(".dzl canvas", { timeout: 15000 }); await p.waitForTimeout(800);
  const w0 = await p.$eval(".dzl canvas", (c) => c.width);
  for (let i = 0; i < 4; i++) { await p.locator('.dzl .dz-bar button[data-a="in"]').click(); await p.waitForTimeout(250); }
  await p.waitForTimeout(2500);
  const w1 = await p.$eval(".dzl canvas", (c) => c.width);
  ok(w1 > w0 * 1.2, name + ": the page is painted again sharper when zoomed (" + w0 + " -> " + w1 + ")");
  await shot(p, "organize_" + name);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok(!(await p.$(".dzl")), name + ": Escape closes the viewer");
  ok(errs.length === 0, name + ": no page errors " + errs.join(" | "));
  await ctx.close();
}
if (want("f")) { await organize("organize-desk", { width: 1280, height: 900 }, false); await organize("organize-phone", { width: 390, height: 844 }, true); }

/* ---------- G: QR code ---------- */
async function qr(name, vp, touch) {
  const { p, ctx, errs } = await open(vp, touch);
  await p.goto(BASE + "/tools/qr-code", { waitUntil: "load" });
  await p.fill("#t", "https://example.com/zoom-test");
  await p.waitForSelector("#res:not([hidden])", { timeout: 15000 }); await p.waitForTimeout(600);
  const bars = await p.$$eval("#res .dz-bar", (b) => b.map((x) => x.offsetParent !== null));
  ok(bars.length === 1 && bars[0], name + ": the QR code has a zoom bar (" + JSON.stringify(bars) + ")");
  await centre(p, "#cv"); const f0 = await rect(p, "#cv");
  let g = 0; while ((await label(p)) !== "200%" && g++ < 8) { await click(p, "in"); await p.waitForTimeout(200); }
  await p.waitForTimeout(400); const f1 = await rect(p, "#cv");
  ok(f1.w > f0.w * 1.7, name + ": the QR code grows (" + Math.round(f0.w) + " -> " + Math.round(f1.w) + ")");
  await click(p, "fit"); await p.waitForTimeout(300);
  const f2 = await rect(p, "#cv"); ok(near(f2.w, f0.w, 2), name + ": Fit brings it back");
  ok(errs.length === 0, name + ": no page errors " + errs.join(" | "));
  await ctx.close();
}
if (want("g")) { await qr("qr-desk", { width: 1280, height: 900 }, false); await qr("qr-phone", { width: 390, height: 844 }, true); }

/* ---------- H: page zoom on every other tool page ---------- */
if (want("h")) {
  const nopz = new Set((fs.readFileSync(new URL("./build.mjs", import.meta.url), "utf8").match(/NOPZ\s*=\s*new Set\(\[([^\]]*)\]/) || [, ""])[1].match(/[a-z0-9-]+/g) || []);
  const pages = fs.readdirSync(new URL("../public/tools/", import.meta.url)).filter((f) => f.endsWith(".html") && f !== "index.html").map((f) => f.replace(/\.html$/, ""));
  console.log("page zoom: " + pages.length + " tool pages, no group on " + [...nopz].join(", "));
  for (const [vname, vp, touch, top] of [["phone", { width: 390, height: 844 }, true, 150], ["desk", { width: 1280, height: 900 }, false, 200]]) {
    for (const t of pages) {
      const { p, ctx, errs } = await open(vp, touch); const tag = "pagezoom-" + vname + " " + t;
      try {
        await p.goto(BASE + "/tools/" + t, { waitUntil: "load" }); await p.waitForTimeout(250);
        if (nopz.has(t)) { ok((await p.$$(".pzg")).length === 0 && (await p.evaluate(() => document.body.dataset.pz)) === "0", tag + ": has its own zoom, no page-zoom group"); await ctx.close(); continue; }
        const n = (await p.$$(".pzg")).length; ok(n >= 1, tag + ": has the page-zoom group");
        if (!n) { await ctx.close(); continue; }
        const ov0 = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), hh0 = await p.evaluate(() => document.querySelector("header").getBoundingClientRect().height), bw0 = await p.$eval(".pzv", (b) => b.getBoundingClientRect().width);
        ok((await p.$eval("[data-pzv]", (b) => b.textContent)) === "100%", tag + ": starts at 100%");
        let g = 0; while (!(await p.$eval('[data-pzb="1"]', (b) => b.disabled)) && g++ < 10) await p.click('[data-pzb="1"]');
        const lab = await p.$eval("[data-pzv]", (b) => b.textContent);
        ok(lab === top + "%", tag + ": top step is " + top + "% (" + lab + ")");
        const ov1 = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), hh1 = await p.evaluate(() => document.querySelector("header").getBoundingClientRect().height);
        ok(ov1 <= Math.max(ov0, 0) + 1, tag + ": no sideways scroll at " + lab + " (" + ov0 + " -> " + ov1 + ")");
        ok(near(hh0, hh1, 1), tag + ": the header is not scaled");
        const bw1 = await p.$eval(".pzv", (b) => b.getBoundingClientRect().width); ok(near(bw0, bw1, 2), tag + ": the zoom buttons keep their size (" + Math.round(bw0) + " -> " + Math.round(bw1) + ")");
        const z = await p.evaluate(() => getComputedStyle(document.querySelector("main")).zoom);
        ok(Math.abs(parseFloat(z) - top / 100) < .01, tag + ": the page content is scaled (" + z + ")");
        await p.click('[data-pzb="0"]'); ok((await p.$eval("[data-pzv]", (b) => b.textContent)) === "100%", tag + ": the middle button resets");
        ok(errs.length === 0, tag + ": no page errors " + errs.join(" | "));
      } catch (e) { ok(false, tag + ": threw " + String(e.message).split("\n")[0]); }
      await ctx.close();
    }
  }
  /* it is remembered, shared across tools and does not touch the tools with their own zoom */
  const { p, ctx, errs } = await open({ width: 1280, height: 900 }, false);
  const first = pages.find((t) => !nopz.has(t)), second = pages.filter((t) => !nopz.has(t))[1];
  await p.goto(BASE + "/tools/" + first, { waitUntil: "load" });
  await p.click('[data-pzb="1"]'); await p.click('[data-pzb="1"]'); await p.click('[data-pzb="1"]');
  const lab1 = await p.$eval("[data-pzv]", (b) => b.textContent);
  await p.reload({ waitUntil: "load" }); ok((await p.$eval("[data-pzv]", (b) => b.textContent)) === lab1, "pagezoom: " + lab1 + " is remembered after a reload");
  const early = await p.evaluate(() => getComputedStyle(document.querySelector("main")).zoom); ok(Math.abs(parseFloat(early) - parseInt(lab1) / 100) < .01, "pagezoom: applied to the page on load (" + early + ")");
  await p.goto(BASE + "/tools/" + second, { waitUntil: "load" }); ok((await p.$eval("[data-pzv]", (b) => b.textContent)) === lab1, "pagezoom: the same level on another tool");
  await p.goto(BASE + "/tools/image-editor", { waitUntil: "load" }); ok((await p.evaluate(() => getComputedStyle(document.querySelector("main")).zoom)) === "1", "pagezoom: the Image Editor is left alone");
  await p.goto(BASE + "/tools/" + first, { waitUntil: "load" });
  await p.click("#langBtn"); await p.waitForTimeout(300);
  const hi = await p.evaluate(() => [document.querySelector(".pzl").textContent, document.querySelector(".pzg").getAttribute("aria-label"), document.querySelector('[data-pzb="1"]').getAttribute("aria-label")]);
  ok(hi.every((x) => /[\u0900-\u097F]/.test(x)), "pagezoom: labels switch to Hindi " + JSON.stringify(hi));
  ok(errs.length === 0, "pagezoom: no page errors " + errs.join(" | "));
  await ctx.close();
}

console.log(`zoom-test: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
