/* DTAink.hw - original handwriting engine for the DTAhub image editor (no third-party code, no AI model, nothing leaves the device).
   learn(p, w, h, text)   reads a picture of someone's own writing, given what it says, and cuts out every letter as a soft ink mask
   measure(p, w, h)       finds where a line of writing sits, how tall its small letters are and how it is tilted (the words are not needed)
   newProfile / addToProfile / missing / layout   a person's letters, kept as a profile, and the placing of new writing in them
   paint(ctx, P, L, ...)  draws a layout with the learned letters, tinted with any ink colour
   store                  keeps profiles on this device (IndexedDB; memory when there is no database)
   Needs dta-ink.js (DTAink.inkAlpha) to load first. */
(function (root) {
  "use strict";
  var min = Math.min, max = Math.max, abs = Math.abs, round = Math.round, floor = Math.floor, ceil = Math.ceil, sqrt = Math.sqrt, PI = Math.PI;
  var I = root.DTAink; if (!I) throw new Error("dta-ink.js must load first");
  var DEV = /[ऀ-ॿ]/, BASE_CH = "abcdefhiklmnorstuvwxzABCDEFHIKLMNOPRSTUVWXYZ0123456789", XH_CH = "acemnorsuvwxz", NARROW = "iljtfrI1!|.,;:'`", WIDE = "mwMW";

  /* ---------- small helpers ---------- */
  function med(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length; return n & 1 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; }
  /* the pixels that clearly hold ink, as indexes, thinned out to at most cap of them */
  function sampleInk(A, n, cap) {
    var tot = 0, i, step, acc = 0, out = [];
    for (i = 0; i < n; i++) if (A[i] >= 100) tot++;
    step = max(1, tot / cap);
    for (i = 0; i < n; i++) if (A[i] >= 100) { acc++; if (acc >= step) { acc -= step; out.push(i); } }
    return out;
  }
  /* connected pieces of ink (8 neighbours): n pieces; lab = piece number + 1 for every pixel (0 = no ink); box = x0,y0,x1,y1 of each piece; area = its pixel count */
  function components(bin, W, H) {
    var n = W * H, lab = new Int32Array(n), q = new Int32Array(n), cnt = 0, box = [], area = [], i, p, x, y, s0, t, x0, y0, x1, y1, dx, dy, nx, ny, np;
    for (i = 0; i < n; i++) {
      if (!bin[i] || lab[i]) continue;
      cnt++; s0 = 0; t = 0; q[t++] = i; lab[i] = cnt; x0 = x1 = i % W; y0 = y1 = (i / W) | 0;
      while (s0 < t) {
        p = q[s0++]; x = p % W; y = (p / W) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) {
          nx = x + dx; ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          np = ny * W + nx; if (bin[np] && !lab[np]) { lab[np] = cnt; q[t++] = np; }
        }
      }
      box.push(x0, y0, x1, y1); area.push(t);
    }
    return { n: cnt, lab: lab, box: Int32Array.from(box), area: Int32Array.from(area) };
  }
  /* the tilt of the lines of writing in degrees (positive = going down to the right): the angle at which the ink piles up into the sharpest rows */
  function estimateSkew(A, W, H) {
    var pts = sampleInk(A, W * H, 30000), m = pts.length, xs, ys, j, i, nb = W + H + 8;
    if (m < 40) return 0;
    xs = new Float32Array(m); ys = new Float32Array(m);
    for (j = 0; j < m; j++) { i = pts[j]; xs[j] = i % W; ys[j] = floor(i / W); }
    function score(deg) {
      var t = deg * PI / 180, s = Math.sin(t), c = Math.cos(t), bins = new Float64Array(nb), sc = 0, k;
      for (k = 0; k < m; k++) bins[floor(-xs[k] * s + ys[k] * c + W)]++;
      for (k = 0; k < nb; k++) sc += bins[k] * bins[k];
      return sc;
    }
    var best = 0, s0 = score(0), bs = s0, d, v, c0;
    for (d = -15; d <= 15; d++) { v = score(d); if (v > bs) { bs = v; best = d; } }
    c0 = best; for (d = c0 - 1; d <= c0 + 1.001; d += .25) { v = score(d); if (v > bs) { bs = v; best = d; } }
    c0 = best; for (d = c0 - .25; d <= c0 + .251; d += .05) { v = score(d); if (v > bs) { bs = v; best = d; } }
    return bs > s0 * 1.03 ? best : 0;
  }
  /* turns the picture so the lines of writing run level (a copy; small tilts are left alone) */
  function levelPlane(A, w, h, ang) {
    if (abs(ang) < .35) return { a: A, w: w, h: h, dx: 0, dy: 0 };
    var r = -ang * PI / 180, c = Math.cos(r), s = Math.sin(r), W = ceil(abs(w * c) + abs(h * s)), H = ceil(abs(w * s) + abs(h * c)), o = new Uint8ClampedArray(W * H), x, y, u, v, sx, sy, x0, y0, x1, y1, fx, fy;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      u = x - W / 2 + .5; v = y - H / 2 + .5; sx = u * c + v * s + w / 2 - .5; sy = -u * s + v * c + h / 2 - .5;
      if (sx < -.5 || sy < -.5 || sx > w - .5 || sy > h - .5) continue;
      x0 = floor(sx); y0 = floor(sy); fx = sx - x0; fy = sy - y0; x1 = min(w - 1, x0 + 1); y1 = min(h - 1, y0 + 1); x0 = max(0, x0); y0 = max(0, y0);
      o[y * W + x] = (A[y0 * w + x0] * (1 - fx) + A[y0 * w + x1] * fx) * (1 - fy) + (A[y1 * w + x0] * (1 - fx) + A[y1 * w + x1] * fx) * fy;
    }
    return { a: o, w: W, h: H, dx: (W - w) / 2, dy: (H - h) / 2 };
  }

  /* ---------- units: one letter, or the pieces of a letter, as a box and the pieces of ink it holds ---------- */
  function unitOf(c, q) { return { ids: [q], x0: c.box[q * 4], y0: c.box[q * 4 + 1], x1: c.box[q * 4 + 2], y1: c.box[q * 4 + 3], conf: 1 }; }
  function join(a, b) { return { ids: a.ids.concat(b.ids), x0: min(a.x0, b.x0), y0: min(a.y0, b.y0), x1: max(a.x1, b.x1), y1: max(a.y1, b.y1), conf: min(a.conf, b.conf) }; }
  /* a small mark (the dot of i and j, an accent) belongs to the letter it sits over or under; marks with no letter near stay on their own (a full stop) */
  function mergeMarks(us, U) {
    var list = us.slice().sort(function (a, b) { return a.x0 - b.x0; }), out = [], marks = [];
    list.forEach(function (u) { (u.x1 - u.x0 + 1 <= .4 * U && u.y1 - u.y0 + 1 <= .4 * U ? marks : out).push(u); });
    marks.forEach(function (m) {
      var cx = (m.x0 + m.x1) / 2, best = -1, bd = 1e9, i, b, bw, bh, gap;
      for (i = 0; i < out.length; i++) {
        b = out[i]; bw = b.x1 - b.x0 + 1; bh = b.y1 - b.y0 + 1;
        if (cx < b.x0 - .15 * bw || cx > b.x1 + .15 * bw) continue;
        gap = m.y1 < b.y0 ? b.y0 - m.y1 : m.y0 > b.y1 ? m.y0 - b.y1 : 0;
        if (gap > .8 * bh || gap >= bd) continue;
        bd = gap; best = i;
      }
      if (best >= 0) out[best] = join(out[best], m); else out.push(m);
    });
    return out.sort(function (a, b) { return a.x0 - b.x0; });
  }
  /* cuts one line of units into the words it was said to have. The widest gaps are the spaces, but a narrow letter (i, l, t) leaves a wide gap on each side,
     so the number of letters each word has is weighed in too: of all the ways to cut, the one whose words have about as many pieces as letters wins.
     ok is false when the gaps do not tell words from letters. lens[k] = letters of word k (0 = not known, as for Devanagari). */
  function splitWords(us, nWords, U, lens) {
    var m = us.length, i, j, c, v, NEG = -1e18;
    if (nWords <= 1) return { g: [us], ok: true };
    if (m < nWords) return { g: [us], ok: false };
    var gap = [], reach = us[0].x1;
    for (i = 0; i + 1 < m; i++) { gap.push((us[i + 1].x0 - reach) / U); reach = max(reach, us[i + 1].x1); }
    if (!lens || lens.length !== nWords) lens = null;
    function pen(cnt, k) { var l = lens ? lens[k] : 0; return l > 0 ? abs(cnt - l) / max(1, l) : 0; }
    var dp = [], from = [];
    for (c = 0; c < nWords - 1; c++) { dp.push(new Float64Array(m - 1).fill(NEG)); from.push(new Int32Array(m - 1).fill(-1)); }
    for (j = 0; j < m - 1; j++) dp[0][j] = gap[j] - pen(j + 1, 0);
    for (c = 1; c < nWords - 1; c++) for (j = c; j < m - 1; j++) for (i = c - 1; i < j; i++) {
      if (dp[c - 1][i] === NEG) continue;
      v = dp[c - 1][i] + gap[j] - pen(j - i, c);
      if (v > dp[c][j]) { dp[c][j] = v; from[c][j] = i; }
    }
    var best = NEG, bj = -1;
    for (j = nWords - 2; j < m - 1; j++) { if (dp[nWords - 2][j] === NEG) continue; v = dp[nWords - 2][j] - pen(m - 1 - j, nWords - 1); if (v > best) { best = v; bj = j; } }
    if (bj < 0) return { g: [us], ok: false };
    var cuts = [], chosen = {}; j = bj;
    for (c = nWords - 2; c >= 0; c--) { cuts.unshift(j); chosen[j] = 1; j = from[c][j]; }
    var small = 1e9, next = -1e9, out = [], s0 = 0, mism = 0, known = false;
    cuts.forEach(function (cj) { small = min(small, gap[cj]); });
    for (i = 0; i < m - 1; i++) if (!chosen[i]) next = max(next, gap[i]);
    cuts.concat([m - 1]).forEach(function (cj, k) { var part = us.slice(s0, cj + 1); out.push(part); if (lens && lens[k] > 0) { known = true; mism += abs(part.length - lens[k]); } s0 = cj + 1; });
    var nx = max(next, .02), ok = small >= .12 && (next === -1e9 || small >= 1.6 * nx || (known && mism === 0 && small >= 1.15 * nx));
    return { g: out, ok: ok };
  }
  /* a word with more pieces than letters: the letters that were drawn in parts are put together again (pieces that overlap first, then the closest) */
  function shrinkTo(us, k) {
    var a = us.slice(), i, bi, bs, s, A1, B1, w1, w2, o, j;
    while (a.length > k) {
      bi = 0; bs = -1e9;
      for (i = 0; i + 1 < a.length; i++) {
        A1 = a[i]; B1 = a[i + 1]; w1 = A1.x1 - A1.x0 + 1; w2 = B1.x1 - B1.x0 + 1; o = min(A1.x1, B1.x1) - max(A1.x0, B1.x0) + 1;
        s = o > 0 ? 1 + o / min(w1, w2) : -(B1.x0 - A1.x1);
        if (s > bs) { bs = s; bi = i; }
      }
      j = join(a[bi], a[bi + 1]); j.conf = min(j.conf, .85); a.splice(bi, 2, j);
    }
    return a;
  }
  function wOf(ch) { return NARROW.indexOf(ch) >= 0 ? .5 : WIDE.indexOf(ch) >= 0 ? 1.5 : /[A-Z]/.test(ch) ? 1.1 : 1; }
  /* a word with fewer pieces than letters (letters that touch): each piece is shared out to the letters it must hold by width, and cut where the ink is thinnest.
     A cut through almost no ink is sure (conf near 1); a cut through a joining stroke is only rough (conf .4). */
  function splitTo(us, letters, colInk) {
    var k = letters.length, total = 0, sumW = 0, pos = 0, out = [];
    us.forEach(function (u) { total += u.x1 - u.x0 + 1; }); letters.forEach(function (ch) { sumW += wOf(ch); });
    var unitW = total / sumW;
    us.forEach(function (u, j) {
      var uw = u.x1 - u.x0 + 1, maxTake = (k - pos) - (us.length - j - 1), take = 1, acc = wOf(letters[pos]);
      while (take < maxTake && acc + wOf(letters[pos + take]) * .5 <= uw / unitW) { acc += wOf(letters[pos + take]); take++; }
      if (j === us.length - 1) take = k - pos;
      if (take === 1) { out.push(u); pos += 1; return; }
      var ink = [], cx, refs = [], ref, cum = 0, cuts = [], b, lo, hi, bestx, bv, v, tw = 0, q;
      for (q = 0; q < take; q++) tw += wOf(letters[pos + q]);
      for (cx = u.x0; cx <= u.x1; cx++) { v = colInk(u, cx); ink.push(v); if (v > 0) refs.push(v); }
      ref = med(refs) || 1;
      for (q = 0; q < take - 1; q++) {
        cum += wOf(letters[pos + q]); b = u.x0 + uw * cum / tw; var win = max(2, .35 * uw / take);
        lo = max(u.x0 + 1, floor(b - win)); hi = min(u.x1, ceil(b + win)); bestx = round(b); bv = 1e18;
        for (cx = lo; cx <= hi; cx++) { v = ink[cx - u.x0] + .02 * ref * abs(cx - b) / win; if (v < bv) { bv = v; bestx = cx; } }
        cuts.push({ x: bestx, conf: max(.4, min(1, 1 - .6 * (ink[bestx - u.x0] / ref))) });
      }
      var xa = u.x0, cf = 1;
      cuts.concat([{ x: u.x1 + 1, conf: 1 }]).forEach(function (c2, qi) {
        out.push({ ids: u.ids, x0: xa, y0: u.y0, x1: c2.x - 1, y1: u.y1, conf: min(u.conf, qi > 0 ? min(cf, cuts[qi - 1].conf) : 1, qi < cuts.length ? cuts[qi].conf : 1), cut: true });
        cf = c2.conf; xa = c2.x;
      });
      pos += take;
    });
    return out;
  }
  /* a straight line y = m x + c through points (x, y); points far from it (letters with tails, a stray mark) are left out and the line is fitted again */
  function lineFit(pts, U) {
    if (!pts.length) return { m: 0, c: 0 };
    var keep = pts, m = 0, c = 0, it, n, sx, sy, sxx, sxy, d, res, tol, nk;
    for (it = 0; it < 4; it++) {
      n = keep.length; sx = sy = sxx = sxy = 0;
      keep.forEach(function (p) { sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; });
      d = n * sxx - sx * sx; m = n > 1 && abs(d) > 1e-6 ? (n * sxy - sx * sy) / d : 0; c = (sy - m * sx) / n;
      res = pts.map(function (p) { return abs(p[1] - (m * p[0] + c)); }); tol = max(.12 * U, 2.5 * 1.4826 * med(res));
      nk = pts.filter(function (p, i) { return res[i] <= tol; });
      if (nk.length < 2 || nk.length === keep.length) break;
      keep = nk;
    }
    return { m: max(-.35, min(.35, m)), c: c };
  }
  /* scales a plane of 0..255 values by k (area average when it gets smaller, bilinear when it gets larger) */
  function resample(a, w, h, k) {
    var W = max(1, round(w * k)), H = max(1, round(h * k)), o = new Uint8ClampedArray(W * H), x, y, i, j;
    if (k < 1) {
      var sx = w / W, sy = h / H, ya, yb, xa, xb, ia, ib, ja, jb, s, ws, wy, wx, ww;
      for (y = 0; y < H; y++) {
        ya = y * sy; yb = (y + 1) * sy; ia = floor(ya); ib = min(h - 1, ceil(yb) - 1);
        for (x = 0; x < W; x++) {
          xa = x * sx; xb = (x + 1) * sx; ja = floor(xa); jb = min(w - 1, ceil(xb) - 1); s = ws = 0;
          for (i = ia; i <= ib; i++) { wy = min(yb, i + 1) - max(ya, i); for (j = ja; j <= jb; j++) { wx = min(xb, j + 1) - max(xa, j); ww = wx * wy; s += a[i * w + j] * ww; ws += ww; } }
          o[y * W + x] = ws ? s / ws : 0;
        }
      }
    } else {
      var gx, gy, x0, y0, x1, y1, fx, fy;
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        gx = (x + .5) / k - .5; gy = (y + .5) / k - .5; x0 = floor(gx); y0 = floor(gy); fx = gx - x0; fy = gy - y0;
        x1 = min(w - 1, max(0, x0 + 1)); y1 = min(h - 1, max(0, y0 + 1)); x0 = min(w - 1, max(0, x0)); y0 = min(h - 1, max(0, y0));
        o[y * W + x] = (a[y0 * w + x0] * (1 - fx) + a[y0 * w + x1] * fx) * (1 - fy) + (a[y1 * w + x0] * (1 - fx) + a[y1 * w + x1] * fx) * fy;
      }
    }
    return { a: o, w: W, h: H };
  }
  /* cuts one letter out of the levelled picture as a soft ink mask (only its own pieces of ink; the faint grey of ruled paper is taken out), scaled by k.
     bl = where the baseline is in the cut-out (pixels from its top), m = the empty margin on each side. */
  function extract(A, lab, W, H, u, base, k) {
    var m = 2, own = {}, i, x, y, l, ya = 1e9, yb = -1e9;
    for (i = 0; i < u.ids.length; i++) own[u.ids[i] + 1] = 1;
    for (y = u.y0; y <= u.y1; y++) for (x = u.x0; x <= u.x1; x++) { l = lab[y * W + x]; if (l && own[l]) { if (y < ya) ya = y; if (y > yb) yb = y; } }
    if (ya > yb) { ya = u.y0; yb = u.y1; }
    var X0 = max(0, u.x0 - m), X1 = min(W - 1, u.x1 + m), Y0 = max(0, ya - m), Y1 = min(H - 1, yb + m), gw = X1 - X0 + 1, gh = Y1 - Y0 + 1, a = new Uint8ClampedArray(gw * gh), v, inside;
    for (y = Y0; y <= Y1; y++) for (x = X0; x <= X1; x++) {
      l = lab[y * W + x]; inside = x >= u.x0 && x <= u.x1;
      if (l ? (inside && own[l]) : true) { v = (A[y * W + x] - 48) * 255 / 207; a[(y - Y0) * gw + (x - X0)] = v < 0 ? 0 : v; }
    }
    var r = k === 1 ? { a: a, w: gw, h: gh } : resample(a, gw, gh, k);
    return { w: r.w, h: r.h, bl: (base - Y0) * k, m: m * k, a: r.a };
  }

  /* how far the writing leans, in degrees (positive = to the right): the shear that makes the strokes pile up into the sharpest columns */
  function shearSlant(A, W, H, base) {
    var pts = sampleInk(A, W * H, 40000), i, x, y, s, t, bins, nb = W + H + 8, j, sc, S = [];
    if (pts.length < 40) return 0;
    for (s = -35; s <= 35; s++) {
      t = Math.tan(s * PI / 180); bins = new Float64Array(nb); sc = 0;
      for (j = 0; j < pts.length; j++) { i = pts[j]; x = i % W; y = (i - x) / W; bins[floor(x + (y - base) * t + H)]++; }
      for (j = 0; j < nb; j++) sc += bins[j] * bins[j];
      S.push(sc);
    }
    var sm = S.map(function (v, k) { return ((S[k - 1] || v) + v + (S[k + 1] || v)) / 3; }), bk = 0;
    for (j = 1; j < sm.length; j++) if (sm[j] > sm[bk]) bk = j;
    return sm[bk] > sm[35] * 1.08 ? bk - 35 : 0;
  }

  /* ---------- learn from a picture of handwriting ----------
     p, w, h: the RGBA pixels of the part of the photo that was picked. text: what it says (new line = new line of writing). */
  function learn(p, w, h, text, o) {
    var lines = String(text || "").split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!lines.length) return { error: "notext" };
    var ia = I.inkAlpha(p, w, h); if (!ia.found) return { error: "noink" };
    var angle = estimateSkew(ia.a, w, h), lv = levelPlane(ia.a, w, h, angle), A = lv.a, W = lv.w, H = lv.h, n = W * H, i, x, y, q;
    var bin = new Uint8Array(n); for (i = 0; i < n; i++) bin[i] = A[i] >= 100 ? 1 : 0;
    var cc = components(bin, W, H), lab = cc.lab, ar = 0, per = 0;
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) { i = y * W + x; if (!bin[i]) continue; ar++; if (!bin[i - 1] || !bin[i + 1] || !bin[i - W] || !bin[i + W]) per++; }
    var sw = per ? max(1, 2 * ar / per) : 2, units = [];
    for (q = 0; q < cc.n; q++) if (cc.area[q] >= max(3, .25 * sw * sw)) units.push(unitOf(cc, q));
    if (!units.length) return { error: "noink" };
    var U = med(units.map(function (u) { return u.y1 - u.y0 + 1; })), groups;
    if (lines.length === 1) groups = [units];
    else {
      var byY = units.slice().sort(function (a, b) { return (a.y0 + a.y1) - (b.y0 + b.y1); }), gp = [], s0 = 0;
      for (i = 0; i + 1 < byY.length; i++) gp.push({ i: i, g: (byY[i + 1].y0 + byY[i + 1].y1) / 2 - (byY[i].y0 + byY[i].y1) / 2 });
      gp.sort(function (a, b) { return b.g - a.g; }); groups = [];
      gp.slice(0, lines.length - 1).map(function (g) { return g.i; }).sort(function (a, b) { return a - b; }).forEach(function (c) { groups.push(byY.slice(s0, c + 1)); s0 = c + 1; });
      groups.push(byY.slice(s0));
    }
    function colInk(u, cx) { var s = 0, yy, l; for (yy = u.y0; yy <= u.y1; yy++) { l = lab[yy * W + cx]; if (l && u.ids.indexOf(l - 1) >= 0) s += A[yy * W + cx]; } return s; }
    var rep = { lines: lines.length, letters: 0, approx: 0, words: 0, skipped: [] }, infos = [];
    groups.forEach(function (g, li) {
      var us = mergeMarks(g.slice(), U), words = lines[li] ? lines[li].split(/\s+/) : [], sw2 = splitWords(us, words.length, U, words.map(function (wd) { return DEV.test(wd) ? 0 : Array.from(wd).length; })), ws = sw2.g, mine = [];
      if (!sw2.ok) { rep.skipped.push(lines[li]); rep.lineGaps = (rep.lineGaps || 0) + 1; words = []; }
      words.forEach(function (wd, wi) {
        var wu = ws[wi]; if (!wu || !wu.length) { rep.skipped.push(wd); return; }
        var letters = Array.from(wd), all = wu.reduce(join);
        if (wu.length > letters.length * 2 + 1) { rep.skipped.push(wd); return; }
        if (DEV.test(wd)) { all.conf = 1; mine.push({ word: true, text: wd, unit: all, wi: wi }); return; }
        var u2 = wu.length > letters.length ? shrinkTo(wu, letters.length) : wu.length < letters.length ? splitTo(wu, letters, colInk) : wu;
        if (u2.length !== letters.length) { rep.skipped.push(wd); return; }
        u2.forEach(function (u, k) { mine.push({ ch: letters[k], unit: u, wi: wi, k: k }); });
        if (wu.length !== letters.length && wd.length > 1 && wd.length <= 24) mine.push({ word: true, text: wd, unit: all, wi: wi, extra: true });
      });
      infos.push({ items: mine });
    });
    var xhs = [], gaps = [], wgaps = [], slants = [];
    infos.forEach(function (L) {
      var pts = [], hs = [], caps = [], base;
      L.items.forEach(function (it) { if (!it.word && BASE_CH.indexOf(it.ch) >= 0 && it.unit.conf >= .8) pts.push([(it.unit.x0 + it.unit.x1) / 2, it.unit.y1]); });
      if (!pts.length) L.items.forEach(function (it) { pts.push([(it.unit.x0 + it.unit.x1) / 2, it.unit.y1]); });
      var fit = lineFit(pts, U); L.fit = fit; base = function (xc) { return fit.m * xc + fit.c; };
      L.items.forEach(function (it) {
        it.base = base((it.unit.x0 + it.unit.x1) / 2); if (it.word) return;
        if (XH_CH.indexOf(it.ch) >= 0) hs.push(it.base - it.unit.y0 + 1);
        else if (/[A-Z0-9]/.test(it.ch) && it.unit.conf >= .8) caps.push(it.base - it.unit.y0 + 1);
      });
      L.guess = !hs.length;
      L.xh = hs.length ? med(hs) : caps.length ? .72 * med(caps) : L.items.length ? .5 * med(L.items.map(function (it) { return it.unit.y1 - it.unit.y0 + 1; })) : U * .5;
      xhs.push(L.xh);
    });
    if (!xhs.length) return { error: "nomatch", report: rep };
    var xhP = min(48, med(xhs)), glyphs = [], wordsOut = [];
    infos.forEach(function (L) {
      var k = max(.2, min(1.6, xhP / L.xh));
      L.items.forEach(function (it, idx) {
        var G = extract(A, lab, W, H, it.unit, it.base, k), nx = L.items[idx + 1];
        if (it.word) { if (!it.extra) rep.words++; wordsOut.push({ text: it.text, G: G, conf: it.extra ? .8 : 1 }); return; }
        glyphs.push({ ch: it.ch, G: G, conf: it.unit.conf }); if (it.unit.conf >= .8) rep.letters++; else rep.approx++;
        if (nx && !nx.word && nx.wi === it.wi && it.unit.conf === 1 && nx.unit.conf === 1) gaps.push((nx.unit.x0 - it.unit.x1) / L.xh);
        else if (nx && !nx.word && nx.wi !== it.wi) wgaps.push((nx.unit.x0 - it.unit.x1) / L.xh);
      });
    });
    var gap = gaps.length ? med(gaps) : .1, wgap = wgaps.length ? med(wgaps) : .6, slant = shearSlant(A, W, H, H / 2);
    return { glyphs: glyphs, words: wordsOut, ink: ia.ink, paper: ia.paper, xh: xhP, gap: max(-.3, min(.6, gap)), wgap: max(.25, min(1.6, wgap)), slant: max(-35, min(35, slant)), angle: angle,
      sw: sw / med(xhs), guess: infos.some(function (L) { return L.guess; }), report: rep, geo: geometry(infos, angle, W, H, w, h) };
  }
  /* where the lines sit in the picture that was given (not the levelled copy): start and end of each baseline, x-height in pixels, and the line pitch in x-heights */
  function geometry(infos, angle, W, H, w, h) {
    var lev = abs(angle) >= .35, r = -angle * PI / 180, c = Math.cos(r), s = Math.sin(r);
    function src(x, y) { if (!lev) return [x, y]; var u = x - W / 2 + .5, v = y - H / 2 + .5; return [u * c + v * s + w / 2 - .5, -u * s + v * c + h / 2 - .5]; }
    var lines = [], i;
    infos.forEach(function (L) {
      if (!L.items.length || !L.fit) return;
      var x0 = 1e9, x1 = -1e9; L.items.forEach(function (it) { x0 = min(x0, it.unit.x0); x1 = max(x1, it.unit.x1); });
      var y0 = L.fit.m * x0 + L.fit.c, y1 = L.fit.m * x1 + L.fit.c, a = src(x0, y0), b = src(x1 + 1, y1);
      lines.push({ x: a[0], y: a[1], x1: b[0], y1: b[1], xh: L.xh, yl: y0 });
    });
    var pit = []; for (i = 0; i + 1 < lines.length; i++) pit.push((lines[i + 1].yl - lines[i].yl) / ((lines[i].xh + lines[i + 1].xh) / 2));
    lines.forEach(function (l) { delete l.yl; });
    return { angle: angle, lines: lines, pitch: pit.length ? med(pit) : 0 };
  }
  /* one line of writing whose words are not known: where it starts, how tall its small letters are and how it is tilted. A guess, so the layer can be adjusted by hand. */
  function measure(p, w, h) {
    var ia = I.inkAlpha(p, w, h); if (!ia.found) return { error: "noink" };
    var angle = estimateSkew(ia.a, w, h), lv = levelPlane(ia.a, w, h, angle), A = lv.a, W = lv.w, H = lv.h, n = W * H, i, x, y, bin = new Uint8Array(n);
    for (i = 0; i < n; i++) bin[i] = A[i] >= 100 ? 1 : 0;
    var cc = components(bin, W, H), ar = 0, per = 0, q;
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) { i = y * W + x; if (!bin[i]) continue; ar++; if (!bin[i - 1] || !bin[i + 1] || !bin[i - W] || !bin[i + W]) per++; }
    var sw = per ? max(1, 2 * ar / per) : 2, us = [];
    for (q = 0; q < cc.n; q++) if (cc.area[q] >= max(3, .25 * sw * sw)) us.push(unitOf(cc, q));
    if (!us.length) return { error: "noink" };
    var U = med(us.map(function (u) { return u.y1 - u.y0 + 1; })); us = mergeMarks(us, U);
    var fit = lineFit(us.filter(function (u) { return u.y1 - u.y0 + 1 >= .35 * U; }).map(function (u) { return [(u.x0 + u.x1) / 2, u.y1]; }), U), hs = [], x0 = 1e9, x1 = -1e9;
    us.forEach(function (u) { x0 = min(x0, u.x0); x1 = max(x1, u.x1); var b = fit.m * (u.x0 + u.x1) / 2 + fit.c, hh = b - u.y0 + 1; if (hh >= .35 * U && abs(u.y1 - b) <= .35 * U) hs.push(hh); });
    if (!hs.length) hs.push(U * .8);
    hs.sort(function (a, b) { return a - b; });
    /* small letters share one height, tall letters and capitals share another: the lowest height that many letters share is the x-height */
    var xh = hs[floor(hs.length * .4)], need = max(2, ceil(.3 * hs.length)), k, grp;
    for (k = 0; k < hs.length; k++) { grp = hs.filter(function (v) { return v >= hs[k] * .85 && v <= hs[k] * 1.18; }); if (grp.length >= need) { xh = med(grp); break; } }
    return { error: null, geo: geometry([{ items: us.map(function (u) { return { unit: u }; }), fit: fit, xh: xh }], angle, W, H, w, h), xh: xh, angle: angle, guess: true, n: us.length };
  }

  /* ---------- a person's handwriting kept on this device ---------- */
  function pickFont(sw, slant) { if (slant > 9) return sw < .1 ? "nothing" : "caveat"; return sw < .08 ? "shadows" : sw < .15 ? "patrick" : "gloria"; }
  function newProfile(id, name) { return { id: id, name: name || "My handwriting", v: 1, ink: [20, 30, 120], pol: 1, xh: 0, gap: .1, wgap: .6, slant: 0, sw: .12, fb: "patrick", glyphs: {}, words: {}, n: 0, t: 0 }; }
  function rescale(G, k) { var r = resample(G.a, G.w, G.h, k); return { w: r.w, h: r.h, a: r.a, bl: G.bl * k, m: G.m * k, c: G.c, t: G.t }; }
  var stamp = 0;
  function addToProfile(P, L, o) {
    var k = P.xh ? P.xh / L.xh : 1, wn = P.n || 0, add = L.glyphs.length || 1, i;
    L.glyphs.forEach(function (g) {
      var G = abs(k - 1) > .08 ? rescale(g.G, k) : g.G, list = P.glyphs[g.ch] || (P.glyphs[g.ch] = []);
      G.c = g.conf; G.t = ++stamp + Date.now(); list.push(G);
      if (list.length > 6) { list.sort(function (a, b) { return b.c - a.c || b.t - a.t; }); list.length = 6; }
    });
    L.words.forEach(function (wd) { var G = abs(k - 1) > .08 ? rescale(wd.G, k) : wd.G; G.c = wd.conf; G.t = ++stamp + Date.now(); P.words[wd.text] = G; });
    var keys = Object.keys(P.words); if (keys.length > 60) { keys.sort(function (a, b) { return P.words[a].t - P.words[b].t; }); for (i = 0; i < keys.length - 60; i++) delete P.words[keys[i]]; }
    function mix(a, b) { return (a * wn + b * add) / (wn + add); }
    P.ink = L.ink.map(function (v, c) { return round(mix(P.ink[c], v)); }); P.pol = L.pol || P.pol || 1;
    P.gap = mix(P.gap, L.gap); P.wgap = mix(P.wgap, L.wgap); P.slant = mix(P.slant, L.slant); P.sw = mix(P.sw, L.sw);
    P.xh = P.xh || L.xh; P.n = wn + add; P.t = Date.now(); P.fb = pickFont(P.sw, P.slant);
    return P;
  }
  /* letters cut out of joined-up writing (conf < .5) are only rough, so they are used only when rough = true */
  function usable(P, ch, rough) { var l = P.glyphs[ch]; return l ? l.filter(function (g) { return rough || (g.c === undefined ? 1 : g.c) >= .5; }) : []; }
  function have(P, ch, rough) { return usable(P, ch, rough).length > 0; }
  /* the letters of text that this handwriting has not learned yet (spaces do not count) */
  function missing(P, text, rough) {
    var seen = {}, out = [];
    String(text || "").split(/(\s+)/).forEach(function (tok) {
      if (!tok || /^\s+$/.test(tok) || P.words[tok]) return;
      Array.from(tok).forEach(function (ch) { if (!have(P, ch, rough) && !seen[ch]) { seen[ch] = 1; out.push(ch); } });
    });
    return out;
  }
  function rng(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /* ---------- where every letter goes (all sizes in x-heights, y down, the first baseline is y = 0, so it works at any size) ----------
     o.sp spacing -50..50, o.jt natural variation 0..100, o.seed, o.lh line height, o.align "l"|"c"|"r", o.fallback = { adv(ch) } width of a letter drawn with a font */
  function layout(P, text, o) {
    o = o || {}; var sp = 1 + (o.sp || 0) / 100, jt = (o.jt === undefined ? 40 : o.jt) / 100, rnd = rng(o.seed || 1), lh = o.lh || 1.9, fb = o.fallback || { adv: function () { return .9; } };
    var items = [], lines = String(text || "").split("\n"), widths = [], asc = 0, desc = 0, last = {}, miss = [], px = P.xh || 1;
    lines.forEach(function (ln, li) {
      var x = 0, y0 = li * lh, start = items.length; ln = ln.replace(/\s+$/, "");
      ln.split(/(\s+)/).forEach(function (tok) {
        if (!tok) return;
        if (/^\s+$/.test(tok)) { x += max(.15, P.wgap - P.gap) * sp + (tok.length - 1) * .6 * sp; return; }
        var W = P.words[tok];
        if (W) {
          items.push({ ch: tok, G: W, x: x, y: y0, r: 0, s: 1, word: true, l: li });
          var ww = (W.w - 2 * W.m) / px; x += ww + P.gap * sp; asc = max(asc, W.bl / px); desc = max(desc, (W.h - W.bl) / px); return;
        }
        Array.from(tok).forEach(function (ch) {
          var list = usable(P, ch, o.rough), it;
          if (list.length) {
            var best = 0; list.forEach(function (g) { best = max(best, g.c || 1); });
            var c = list.filter(function (g) { return (g.c || 1) >= best - .3; }), k = floor(rnd() * c.length);
            if (c.length > 1 && last[ch] === k) k = (k + 1) % c.length; last[ch] = k;
            var G = c[k], sc = 1 + (rnd() - .5) * 2 * jt * .05, gw = (G.w - 2 * G.m) / px * sc;
            it = { ch: ch, G: G, x: x, y: y0 + (rnd() - .5) * 2 * jt * .08, r: (rnd() - .5) * 2 * jt * .03, s: sc, l: li };
            x += gw + (P.gap * sp + (rnd() - .5) * 2 * jt * .06); asc = max(asc, G.bl / px * sc); desc = max(desc, (G.h - G.bl) / px * sc);
          } else {
            var aw = fb.adv(ch); it = { ch: ch, fb: true, x: x, y: y0, r: 0, s: 1, w: aw, l: li }; x += aw + .08 * sp; asc = max(asc, 1.5); desc = max(desc, .5);
            if (miss.indexOf(ch) < 0) miss.push(ch);
          }
          items.push(it);
        });
      });
      widths.push(x - (items.length > start ? P.gap * sp : 0));
    });
    var W0 = max.apply(null, widths.concat([.1]));
    if (o.align === "c" || o.align === "r") items.forEach(function (it) { it.x += (W0 - widths[it.l]) * (o.align === "c" ? .5 : 1); });
    return { items: items, w: W0, top: -asc, bottom: (lines.length - 1) * lh + desc, lh: lh, missing: miss };
  }

  /* ---------- drawing the letters ----------
     Every letter is a soft ink mask. It is tinted with the ink colour when drawn, and a small copy is made for each halving of the size,
     so a letter drawn at a quarter of its size is smooth, not jagged. */
  var cache = typeof WeakMap === "function" ? new WeakMap() : null, mk = function (w, h) { return typeof document !== "undefined" ? Object.assign(document.createElement("canvas"), { width: w, height: h }) : new OffscreenCanvas(w, h); };
  function levelFor(G, f) {
    var c = cache.get(G); if (!c) { c = { lv: [{ a: G.a, w: G.w, h: G.h, f: 1, t: {} }] }; cache.set(G, c); }
    var L = c.lv[c.lv.length - 1];
    while (f < L.f * .55 && L.w > 6 && L.h > 6) { var r = resample(L.a, L.w, L.h, .5); L = { a: r.a, w: r.w, h: r.h, f: L.f * .5, t: {} }; c.lv.push(L); }
    var best = c.lv[0]; c.lv.forEach(function (v) { if (v.f >= f * .99) best = v; });
    return best;
  }
  function tinted(L, rgb) {
    var c = L.t[rgb.join(",")];
    if (c) return c;
    var ks = Object.keys(L.t); if (ks.length > 5) delete L.t[ks[0]];
    c = mk(L.w, L.h); var x = c.getContext("2d"), im = x.createImageData(L.w, L.h), d = im.data, i, n = L.w * L.h;
    for (i = 0; i < n; i++) { d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = L.a[i]; }
    x.putImageData(im, 0, 0); L.t[rgb.join(",")] = c; return c;
  }
  /* draws a layout on a canvas context: (ax, ay) = where the first line starts (its baseline), xh = pixels per x-height,
     o.rgb = ink colour, o.rot = degrees, o.alpha 0..1, o.mode "multiply" (ink into paper) or "source-over", o.fb = font for letters that were never taught */
  function paint(ctx, P, L, ax, ay, xh, o) {
    o = o || {};
    var rgb = (o.rgb || P.ink || [30, 30, 40]).map(function (v) { return max(0, min(255, round(v))); }), px = P.xh || 1, fb = o.fb || { family: "cursive", emPerXh: 2 }, css = "rgb(" + rgb.join(",") + ")";
    ctx.save(); ctx.translate(ax, ay); if (o.rot) ctx.rotate(o.rot * PI / 180);
    ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha; ctx.globalCompositeOperation = o.mode === "multiply" ? "multiply" : "source-over";
    ctx.imageSmoothingEnabled = true; if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high";
    L.items.forEach(function (it) {
      var x = it.x * xh, y = it.y * xh;
      if (it.fb) { ctx.font = (xh * fb.emPerXh) + "px " + fb.family; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; ctx.fillStyle = css; ctx.fillText(it.ch, x, y); return; }
      var G = it.G, sc = xh * it.s / px, lv = levelFor(G, sc);
      ctx.save(); ctx.translate(x, y); if (it.r) ctx.rotate(it.r);
      ctx.drawImage(tinted(lv, rgb), -G.m * sc, -G.bl * sc, G.w * sc, G.h * sc); ctx.restore();
    });
    ctx.restore();
  }

  /* ---------- keeping profiles on this device ----------
     IndexedDB when the browser has it; otherwise (private windows, old browsers, tests) the profiles live in memory until the page closes.
     put() answers true when it reached the database. */
  var mem = {};
  var store = {
    ok: false,
    run: function (mode, fn) {
      return new Promise(function (res) {
        try {
          var rq = root.indexedDB.open("dtahub-ink", 1);
          rq.onupgradeneeded = function () { if (!rq.result.objectStoreNames.contains("p")) rq.result.createObjectStore("p", { keyPath: "id" }); };
          rq.onerror = rq.onblocked = function () { res(null); };
          rq.onsuccess = function () {
            var db = rq.result, t, r;
            try { t = db.transaction("p", mode); r = fn(t.objectStore("p")); } catch (e) { db.close(); res(null); return; }
            t.oncomplete = function () { db.close(); store.ok = true; res({ v: r && r.result }); };
            t.onerror = t.onabort = function () { db.close(); res(null); };
          };
        } catch (e) { res(null); }
      });
    },
    list: function () {
      return store.run("readonly", function (s) { return s.getAll(); }).then(function (r) {
        var m = {}; ((r && r.v) || []).forEach(function (P) { if (P && P.id) m[P.id] = P; });
        Object.keys(mem).forEach(function (k) { if (!m[k]) m[k] = mem[k]; });
        return Object.keys(m).map(function (k) { return m[k]; });
      });
    },
    put: function (P) { mem[P.id] = P; return store.run("readwrite", function (s) { return s.put(P); }).then(function (r) { return !!r; }); },
    del: function (id) { delete mem[id]; return store.run("readwrite", function (s) { return s.delete(id); }).then(function (r) { return !!r; }); }
  };

  var API = { components: components, estimateSkew: estimateSkew, levelPlane: levelPlane, learn: learn, measure: measure, newProfile: newProfile, addToProfile: addToProfile, missing: missing, have: have, layout: layout, usable: usable, paint: paint, store: store, pickFont: pickFont, resample: resample, rng: rng };
  I.hw = API;
  if (typeof module === "object" && module.exports) module.exports = API;
})(typeof self !== "undefined" ? self : globalThis);
