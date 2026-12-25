import { createRequire } from "module";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { miniPdf } from "./fixtures/mini-pdf.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const SP = process.env.SP || "/tmp/claude-0/-home-claude/389ff9ba-1133-5213-a351-1b1010dd0fc1/scratchpad";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dta-zoom-")), pdf = path.join(dir, "m.pdf");
fs.writeFileSync(pdf, miniPdf(3));
const browser = await chromium.launch();
for (const [name, vp] of [["desk", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: name === "phone", isMobile: name === "phone" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push("pageerror " + e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push("console " + m.text().slice(0, 160)); });
  await p.goto(BASE + "/tools/pdf-fill", { waitUntil: "load" });
  await p.setInputFiles("#f", pdf); await p.waitForSelector("#ctl:not([hidden])"); await p.waitForTimeout(1500);
  const info = async (t) => console.log(name, t, JSON.stringify(await p.evaluate(() => { const g = document.querySelector(".fpg"), r = g.getBoundingClientRect(), c = g.querySelector("canvas"), s = document.getElementById("pages"); return { page: [Math.round(r.width), Math.round(r.height)], bitmap: c ? [c.width, c.height] : null, scroll: [s.scrollWidth, s.clientWidth], on: s.classList.contains("dz-on"), label: document.querySelector(".dz-v") && document.querySelector(".dz-v").textContent, docW: document.documentElement.scrollWidth, vw: innerWidth }; })));
  await info("start");
  await p.screenshot({ path: `${SP}/zoompdf_${name}_0.png` });
  for (let i = 0; i < 3; i++) { await p.click('.dz-b[data-a="in"]'); await p.waitForTimeout(700); }
  await info("after 3x plus");
  await p.screenshot({ path: `${SP}/zoompdf_${name}_3.png` });
  await p.click('.dz-v'); await p.waitForTimeout(900); await info("after fit");
  console.log(name, "errors:", errs.length ? errs.join(" | ") : "none");
  await ctx.close();
}
await browser.close();
