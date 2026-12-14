// Tests for the text tools of the image editor: the text remover (public/js/dta-ink.js) and the handwriting engine (public/js/dta-ink-hw.js).
// Self-contained: it makes its own pictures (scripts/fixtures/ink-synth.mjs: paper, a pen drawn from a small stroke alphabet, ruled lines).
// Run: node scripts/ink-test.mjs        (QUICK=1 skips the 12 megapixel speed check)
import { createRequire } from "module";
import { paper, pen, rules, note } from "./fixtures/ink-synth.mjs";
const require = createRequire(import.meta.url);
const I = require("../public/js/dta-ink.js"); globalThis.DTAink = I;
const hw = require("../public/js/dta-ink-hw.js");
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; process.exitCode = 1; console.log("FAIL", m); } };
const info = (m) => console.log("   " + m);
const T0 = Date.now(), lap = (n) => console.log("  " + n + "  (" + ((Date.now() - T0) / 1000).toFixed(1) + " s)");
const asData = (img) => ({ width: img.w, height: img.h, data: Uint8ClampedArray.from(img.d) });
/* number of pixels in a window whose colour differs by more than th in any channel */
function diffCount(a, b, W, x0, y0, x1, y1, th) {
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; if (Math.abs(a[i] - b[i]) > th || Math.abs(a[i + 1] - b[i + 1]) > th || Math.abs(a[i + 2] - b[i + 2]) > th) n++; }
  return n;
}
/* root-mean-square difference of the red channel over a window, optionally skipping some rows */
function rmse(a, b, W, x0, y0, x1, y1, skip) {
  let e = 0, n = 0;
  for (let y = y0; y < y1; y++) { if (skip && skip.indexOf(y) >= 0) continue; for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; e += (a[i] - b[i]) ** 2; n++; } }
  return Math.sqrt(e / Math.max(1, n));
}
/* pen-blue pixels (the ink of the synthetic notes) */
function blue(d, W, x0, y0, x1, y1) { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; if (d[i + 2] - d[i] > 45 && d[i] < 150) n++; } return n; }
const ms = (f) => { const t = Date.now(); const r = f(); return [r, Date.now() - t]; };

console.log("Text remover");
{
  /* a ruled note with three lines of writing; the first line is removed with a box */
  const W = 1600, H = 1000, clean = rules(paper(W, H, 11, { noise: 7, grad: .14 })), src = note(), id = asData(src);
  const [st, t] = ms(() => I.removeRegions(id, [{ k: "r", x: .05, y: .17, w: .77, h: .21, sm: 1 }], null));
  ok(st.regions === 1 && st.empty === 0 && st.pixels > 5000, "box on ruled paper: one region cleaned " + JSON.stringify(st));
  const left = blue(id.data, W, 80, 170, 1310, 390), was = blue(src.d, W, 80, 170, 1310, 390);
  ok(was > 8000 && left === 0, "box: all writing is gone (" + was + " -> " + left + ")");
  ok(diffCount(id.data, src.d, W, 0, 400, W, H, 0) === 0, "box: the writing below the box is untouched, pixel for pixel");
  ok(diffCount(id.data, src.d, W, 0, 0, W, 140, 0) === 0 && diffCount(id.data, src.d, W, 1380, 0, W, H, 0) === 0, "box: nothing changes far from the box");
  ok(rmse(id.data, clean.d, W, 80, 170, 1310, 390, [300]) < 3, "box: the cleaned paper matches the paper that never had writing (rmse " + rmse(id.data, clean.d, W, 80, 170, 1310, 390, [300]).toFixed(2) + ")");
  ok(rmse(id.data, clean.d, W, 80, 190, 1310, 191) < 3, "box: a ruled line the writing does not touch is kept (rmse " + rmse(id.data, clean.d, W, 80, 190, 1310, 191).toFixed(2) + ")");
  ok(rmse(id.data, clean.d, W, 80, 298, 1310, 303) < 14, "box: the rule the writing sat on is rebuilt closely (rmse " + rmse(id.data, clean.d, W, 80, 298, 1310, 303).toFixed(2) + ")");
  ok(t < 4000, "box: fast enough (" + t + " ms)");
  /* the same twice gives the same picture; and a second pass over cleaned paper changes nothing */
  const id2 = asData(src); I.removeRegions(id2, [{ k: "r", x: .05, y: .17, w: .77, h: .21, sm: 1 }], null);
  ok(diffCount(id.data, id2.data, W, 0, 0, W, H, 0) === 0, "the result is the same every time");
  /* a second pass over the cleaned box: there is no writing left, so the only "ink" it can find is the faint ruled lines, which it may treat as writing (they are all that is there) */
  const st2 = I.removeRegions(id, [{ k: "r", x: .05, y: .17, w: .77, h: .21, sm: 1 }], null);
  ok(blue(id.data, W, 80, 170, 1310, 390) === 0 && diffCount(id.data, id2.data, W, 0, 400, W, H, 0) === 0 && diffCount(id.data, id2.data, W, 1380, 0, W, H, 0) === 0, "a second pass over the cleaned area leaves no writing and does not touch anything else " + JSON.stringify(st2));
  /* a crop: the region is given in the whole picture, the pixels are only a part of it */
  const cx = 48, cw = W - cx, crop = { width: cw, height: H, data: new Uint8ClampedArray(cw * H * 4) };
  for (let y = 0; y < H; y++) crop.data.set(src.d.subarray((y * W + cx) * 4, (y * W + W) * 4), y * cw * 4);
  I.removeRegions(crop, [{ k: "r", x: .05, y: .17, w: .77, h: .21, sm: 1 }], { x: cx / W, y: 0, w: cw / W, h: 1, W: W, H: H });
  let far = 0; for (let y = 0; y < H; y++) for (let x = 0; x < cw; x++) { const a = (y * cw + x) * 4, b = (y * W + x + cx) * 4; if (Math.abs(crop.data[a] - id2.data[b]) > 20 || Math.abs(crop.data[a + 1] - id2.data[b + 1]) > 20 || Math.abs(crop.data[a + 2] - id2.data[b + 2]) > 20) far++; }
  ok(far < 20, "a cropped picture gives the same result as the whole picture (" + far + " pixels differ by more than 20)");
  lap("box on ruled paper");
}
{
  /* nothing to remove: clean paper stays exactly as it is */
  const W = 1000, H = 600, img = paper(W, H, 4, { noise: 8 }), id = asData(img);
  const st = I.removeRegions(id, [{ k: "r", x: .1, y: .1, w: .6, h: .5, sm: 1 }], null);
  ok(st.empty === 1 && st.pixels === 0 && diffCount(id.data, img.d, W, 0, 0, W, H, 0) === 0, "clean paper is not changed " + JSON.stringify(st));
  /* a plain box (not smart) fills the whole box */
  const idb = asData(img); pen(img, "plain", 100, 300, 60, {});
  const id3 = asData(img), st3 = I.removeRegions(id3, [{ k: "r", x: .05, y: .3, w: .6, h: .35, sm: 0 }], null);
  ok(st3.regions === 1 && st3.pixels >= .6 * W * .35 * H * .9, "a plain box fills everything in it " + JSON.stringify(st3));
  ok(blue(id3.data, W, 0, 0, W, H) === 0, "a plain box removes the writing too");
  ok(I.removeRegions(idb, [], null).regions === 0 && I.removeRegions(idb, null, null).regions === 0, "no regions: nothing to do");
  const idz = asData(img), bad = I.removeRegions(idz, [{ k: "r", x: 5, y: 5, w: 1, h: 1, sm: 1 }, { k: "b", s: .01, p: [], sm: 1 }, { k: "z" }, { k: "r", x: .2, y: .2, w: 0, h: 0, sm: 1 }], null);
  ok(bad.pixels === 0 && diffCount(idz.data, img.d, W, 0, 0, W, H, 0) === 0, "boxes outside the picture, empty strokes, empty boxes and unknown kinds change nothing " + JSON.stringify(bad));
}
{
  /* the brush: only the letters it touches go (with their dots); a neighbour word and a long drawn line stay */
  const W = 1400, H = 500, img = paper(W, H, 5, { noise: 6 });
  for (let y = 140; y < H; y += 100) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) { const i = (y * W + x) * 4 + k; img.d[i] = img.d[i] * .8 + (k == 2 ? 60 : 30) * .2; }
  const clean = Uint8ClampedArray.from(img.d);
  pen(img, "quick brown", 100, 300, 40, { jit: .04 });
  for (let x = 100; x < 1300; x++) for (let t = 0; t < 5; t++) { const i = ((420 + t) * W + x) * 4; img.d[i] = 30; img.d[i + 1] = 40; img.d[i + 2] = 150; }
  /* "quick" is 5 letters of 46 px; the zigzag crosses the middle of the first four */
  const stroke = (mid, amp) => { const pts = []; for (let k = 0; k <= 26; k++) pts.push([(108 + k * 7) / W, (mid + (k % 2 ? amp : -amp)) / H]); return pts; };
  const id = asData(img), [st, t] = ms(() => I.removeRegions(id, [{ k: "b", s: 7 / Math.min(W, H), sm: 1, p: stroke(278, 12) }], null));
  const before = blue(img.d, W, 90, 200, 280, 360), after = blue(id.data, W, 90, 200, 280, 360);
  ok(before > 1800 && after === 0, "brush: the letters it crosses are gone, dot of the i included (" + before + " -> " + after + ")");
  ok(blue(id.data, W, 380, 200, 900, 360) === blue(img.d, W, 380, 200, 900, 360), "brush: the next word is not touched");
  ok(blue(id.data, W, 100, 415, 1300, 430) === blue(img.d, W, 100, 415, 1300, 430), "brush: a long drawn line is not swallowed");
  ok(rmse(id.data, clean, W, 90, 200, 280, 360) < 6, "brush: the brushed paper looks like clean paper (rmse " + rmse(id.data, clean, W, 90, 200, 280, 360).toFixed(2) + ")");
  ok(st.regions === 1 && t < 2500, "brush: one region, fast (" + t + " ms)");
  /* a stroke low on the letters does not reach the dot of the i, yet the dot goes with its letter */
  const idd = asData(img); I.removeRegions(idd, [{ k: "b", s: 7 / Math.min(W, H), sm: 1, p: stroke(288, 6) }], null);
  ok(blue(idd.data, W, 90, 200, 280, 360) === 0, "brush: a dot above the letter goes with the letter (" + blue(idd.data, W, 90, 200, 280, 360) + " left)");
  /* a brush that misses the writing changes nothing */
  const id2 = asData(img), miss = []; for (let k = 0; k <= 10; k++) miss.push([(500 + k * 7) / W, 60 / H]);
  const st2 = I.removeRegions(id2, [{ k: "b", s: 6 / Math.min(W, H), sm: 1, p: miss }], null);
  ok(diffCount(id2.data, img.d, W, 0, 0, W, H, 0) === 0, "brush over bare paper changes nothing " + JSON.stringify(st2));
  lap("brush");
}
{
  /* other kinds of paper and ink: each must be cleaned back to the paper that never had writing */
  const W = 900, H = 400;
  const cases = [
    ["light writing on dark paper", { dark: true, noise: 5 }, { col: [240, 240, 232] }, 3.5],
    ["red ink", { noise: 6 }, { col: [185, 35, 40] }, 3],
    ["soft pencil", { noise: 6 }, { col: [118, 118, 124], sw: 2.4 }, 3.5],
    ["strong shading across the paper", { noise: 6, grad: .42 }, { col: [25, 40, 150] }, 3.5],
    ["grainy paper", { noise: 22 }, { col: [25, 40, 150] }, 7]
  ];
  for (const [name, po, pn, lim] of cases) {
    const clean = paper(W, H, 21, po), img = paper(W, H, 21, po); pen(img, "fox 25 jump", 80, 220, 60, { jit: .04, ...pn });
    const id = asData(img), st = I.removeRegions(id, [{ k: "r", x: .05, y: .25, w: .9, h: .6, sm: 1 }], null);
    const left = diffCount(id.data, clean.d, W, 40, 100, 860, 330, 55), e = rmse(id.data, clean.d, W, 40, 100, 860, 330);
    ok(st.regions === 1 && st.pixels > 3000, name + ": something was cleaned " + JSON.stringify(st));
    ok(left < 40, name + ": no writing left (" + left + " pixels still differ)");
    ok(e < lim, name + ": the paper matches (rmse " + e.toFixed(2) + ", limit " + lim + ")");
  }
  lap("paper and ink kinds");
}
if (!process.env.QUICK) {
  /* a 12 megapixel photo with one line of writing */
  const W = 4000, H = 3000, img = paper(W, H, 8, { noise: 8 }); pen(img, "the quick brown fox", 300, 1500, 150, { jit: .04 });
  const id = asData(img), [st, t] = ms(() => I.removeRegions(id, [{ k: "r", x: .05, y: .38, w: .9, h: .25, sm: 1 }], null));
  ok(st.regions === 1 && blue(id.data, W, 200, 1100, 3800, 1900) === 0, "12 megapixels: the writing is gone " + JSON.stringify(st));
  ok(t < 20000, "12 megapixels: " + t + " ms");
  info("12 megapixel box took " + t + " ms");
  lap("12 megapixels");
}

console.log("Handwriting engine");
{
  /* learning from a line of writing: where it sits, how big and how tilted it is, which letters were read */
  const dist = (px, py, ox, oy, rot) => { const a = rot * Math.PI / 180; return -(px - ox) * Math.sin(a) + (py - oy) * Math.cos(a); };   // signed distance from the true baseline
  const cases = [["upright", "the quick brown fox", {}, 1500, 300, 60, 150, 0], ["tilted +3", "the quick brown fox", { rot: 3 }, 1500, 300, 36, 100, 3], ["tilted -4", "the quick brown fox", { rot: -4 }, 1500, 400, 36, 200, -4],
    ["small writing", "the lazy dog", {}, 900, 200, 14, 100, 0], ["large photo", "the quick fox", {}, 4200, 900, 90, 500, 0]];
  for (const [name, T, opt, W, H, xh, oy, rot] of cases) {
    const img = paper(W, H, 5, { noise: 6 }), ox = 60; pen(img, T, ox, oy, xh, { jit: .04, ...opt });
    const L = hw.learn(img.d, W, H, T), M = hw.measure(img.d, W, H), letters = T.replace(/\s/g, "").length;
    ok(!L.error && L.report.letters >= letters - 1 && L.report.skipped.length === 0, name + ": the letters are read (" + (L.error || L.report.letters + " of " + letters) + ")");
    if (L.error) continue;
    const g = L.geo.lines[0], m = M.geo.lines[0];
    ok(Math.abs(L.geo.angle - rot) < .8 && Math.abs(M.geo.angle - rot) < .8, name + ": the tilt is found (" + L.geo.angle.toFixed(1) + " / " + M.geo.angle.toFixed(1) + ", true " + rot + ")");
    ok(Math.abs(dist(g.x, g.y, ox, oy, rot)) / xh < .12 && Math.abs(dist(m.x, m.y, ox, oy, rot)) / xh < .12, name + ": the baseline is found (" + (dist(g.x, g.y, ox, oy, rot) / xh).toFixed(2) + " / " + (dist(m.x, m.y, ox, oy, rot) / xh).toFixed(2) + " x-heights off)");
    ok(g.xh / xh > .95 && g.xh / xh < 1.3 && m.xh / xh > .95 && m.xh / xh < 1.3, name + ": the x-height is found (" + (g.xh / xh).toFixed(2) + " / " + (m.xh / xh).toFixed(2) + " of the pen's)");
    ok(Math.abs(g.x - ox - .16 * xh / .6) < .5 * xh && Math.abs(m.x - g.x) < .3 * xh, name + ": the start of the line is found (" + ((g.x - ox) / xh).toFixed(2) + " x-heights)");
    ok(M.guess === true && M.error === null && m.x1 > m.x, name + ": measure() on its own agrees");
  }
  /* two lines: the distance between them */
  const W = 1500, H = 500, img = paper(W, H, 6, {}); pen(img, "the quick brown", 60, 150, 36, {}); pen(img, "fox jumps over", 60, 150 + 36 * 2.2, 36, {});
  const L2 = hw.learn(img.d, W, H, "the quick brown\nfox jumps over");
  ok(!L2.error && L2.geo.lines.length === 2 && Math.abs(L2.geo.pitch - 2.0) < .35, "two lines: pitch found (" + (L2.geo.pitch || 0).toFixed(2) + " x-heights, the pen's 2.2 is measured on its centre line)");
}
{
  /* the guards: wrong or missing input is not turned into wrong letters */
  const W = 1500, H = 300, T = "the quick brown fox", img = paper(W, H, 5, { noise: 6 }); pen(img, T, 60, 190, 60, { jit: .04 });
  const wrong = hw.learn(img.d, W, H, "the quick brown fox jumps");
  ok(!wrong.error && wrong.glyphs.length === 0 && wrong.report.skipped.length === 1 && wrong.report.letters === 0, "a text with more words than the picture has learns nothing " + JSON.stringify(wrong.report));
  ok(hw.learn(paper(W, H, 5, { noise: 6 }).d, W, H, "hello").error === "noink", "a picture without writing: noink");
  ok(hw.learn(img.d, W, H, "  \n ").error === "notext", "no text typed: notext");
  ok(hw.measure(paper(W, H, 5, { noise: 6 }).d, W, H).error === "noink", "measure on bare paper: noink");
}
{
  /* a profile and the layout of new writing */
  const W = 1500, H = 300, T = "the quick brown fox", img = paper(W, H, 5, { noise: 6 }); pen(img, T, 60, 190, 60, { jit: .04 });
  const L = hw.learn(img.d, W, H, T), P = hw.newProfile("t1", "Test"); hw.addToProfile(P, L);
  const have = Object.keys(P.glyphs).sort().join("");
  ok(have === "bcefhiknoqrtuwx" && P.n === L.report.letters, "the profile holds each different letter: " + have);
  ok(hw.missing(P, "the fox").length === 0 && hw.missing(P, "zebra quiz").join("") === "za" && hw.missing(P, "THE").join("") === "THE", "missing() lists the letters that were not learned");
  const key = (lay) => lay.items.map((i) => [i.ch, +i.x.toFixed(4), +i.y.toFixed(4), +i.r.toFixed(4), +i.s.toFixed(4)].join()).join(";");
  const a = hw.layout(P, "the fox", { seed: 3 }), b = hw.layout(P, "the fox", { seed: 3 }), c = hw.layout(P, "the fox", { seed: 4 });
  ok(a.items.length === 6 && a.missing.length === 0 && a.w > 4 && a.w < 12 && a.top < -1 && a.bottom > 0 && a.lh === 1.9, "layout of a known text: 6 letters, width " + a.w.toFixed(2) + " x-heights");
  ok(key(a) === key(b) && key(a) !== key(c), "the same seed gives the same layout, another seed a different one");
  const flat = hw.layout(P, "the fox", { seed: 3, jt: 0 });
  ok(flat.items.every((i) => i.y === 0 && i.r === 0 && i.s === 1), "natural variation 0 puts every letter on the line, straight and at full size");
  const two = hw.layout(P, "the\nfox", { jt: 0 }), three = hw.layout(P, "the\nfox", { jt: 0, lh: 3 });
  ok(two.items.filter((i) => i.y === 1.9).length === 3 && three.items.filter((i) => i.y === 3).length === 3 && three.bottom > two.bottom, "a second line sits one line height below");
  ok(hw.layout(P, "the fox", { sp: 50, jt: 0 }).w > flat.w && hw.layout(P, "the fox", { sp: -50, jt: 0 }).w < flat.w, "spacing widens and narrows the writing");
  const fb = hw.layout(P, "zebra", { fallback: { adv: () => .8 } });
  ok(fb.missing.join("") === "za" && fb.items.filter((i) => i.fb).length === 2 && fb.items.find((i) => i.ch === "z").w === .8, "letters that were not learned are drawn with the fallback font and reported");
  ok(hw.layout(P, "", {}).items.length === 0 && hw.layout(P, "   ", {}).items.length === 0, "an empty text lays out nothing");
  /* the store keeps working with no database (this test runs outside a browser): it falls back to memory */
  const put = await hw.store.put(P), list = await hw.store.list();
  ok(put === false && list.some((q) => q.id === "t1"), "the store falls back to memory when there is no database");
}
console.log("\n" + (pass + fail) + " checks, " + fail + " failed" + (fail ? "" : "  - all passed") + "  (" + ((Date.now() - T0) / 1000).toFixed(1) + " s)");
