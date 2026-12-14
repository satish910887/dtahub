/* DTAink - original text remover for the DTAhub image editor. No third-party code, no AI model: every pixel is worked out here, on the device.
     inkAlpha(p, w, h)                 how much "writing" each pixel holds (0..255), plus the colour of the writing and of the paper behind it
     inpaint(c, w, h, mask, o)         fills the masked pixels from the paper around them (smooth surface + grain, ruled lines carried across)
     removeRegions(imageData, list, map)   list: brush strokes {k:"b",s,sm,p:[[x,y]..]} and boxes {k:"r",x,y,w,h,sm}, in fractions of the whole picture;
                                       sm = 1 removes only the writing inside the stroke or box and keeps the paper, 0 fills everything
   Runs in a page and in the image worker (importScripts). */
(function (root) {
  "use strict";
  var min = Math.min, max = Math.max, abs = Math.abs, round = Math.round, floor = Math.floor, ceil = Math.ceil, sqrt = Math.sqrt;

  /* ---------- small helpers ---------- */
  function lumOf(r, g, b) { return .299 * r + .587 * g + .114 * b; }
  function medianOf(v) {
    var a = Array.prototype.slice.call(v).sort(function (x, y) { return x - y; }), n = a.length;
    return n ? (n & 1 ? a[n >> 1] : (a[n / 2 - 1] + a[n / 2]) / 2) : 0;
  }
  /* the threshold that best splits a 256-bin histogram into two groups (Otsu) */
  function otsu(hist, total) {
    var sum = 0, i, wB = 0, sB = 0, best = 0, bt = 0, wF, mB, mF, v;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; wF = total - wB; if (!wF) break;
      sB += i * hist[i]; mB = sB / wB; mF = (sum - sB) / wF; v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; bt = i; }
    }
    return bt;
  }
  /* box blur of a plane with radius r (running sums, so the cost does not depend on r); returns a Float32Array */
  function blurPlane(a, w, h, r) {
    var n = w * h, o = new Float32Array(n), t = new Float32Array(n), pre = new Float64Array(max(w, h) + 1), x, y, lo, hi;
    for (y = 0; y < h; y++) {
      pre[0] = 0; for (x = 0; x < w; x++) pre[x + 1] = pre[x] + a[y * w + x];
      for (x = 0; x < w; x++) { lo = max(0, x - r); hi = min(w, x + r + 1); t[y * w + x] = (pre[hi] - pre[lo]) / (hi - lo); }
    }
    for (x = 0; x < w; x++) {
      pre[0] = 0; for (y = 0; y < h; y++) pre[y + 1] = pre[y] + t[y * w + x];
      for (y = 0; y < h; y++) { lo = max(0, y - r); hi = min(h, y + r + 1); o[y * w + x] = (pre[hi] - pre[lo]) / (hi - lo); }
    }
    return o;
  }
  /* grows a 0/1 mask by r pixels in every direction (a square, in linear time) */
  function dilate(m, w, h, r) {
    var n = w * h, o = new Uint8Array(n), t = new Uint8Array(n), pre = new Int32Array(max(w, h) + 1), x, y;
    if (r < 1) { o.set(m); return o; }
    for (y = 0; y < h; y++) {
      pre[0] = 0; for (x = 0; x < w; x++) pre[x + 1] = pre[x] + (m[y * w + x] ? 1 : 0);
      for (x = 0; x < w; x++) t[y * w + x] = pre[min(w, x + r + 1)] - pre[max(0, x - r)] > 0 ? 1 : 0;
    }
    for (x = 0; x < w; x++) {
      pre[0] = 0; for (y = 0; y < h; y++) pre[y + 1] = pre[y] + t[y * w + x];
      for (y = 0; y < h; y++) o[y * w + x] = pre[min(h, y + r + 1)] - pre[max(0, y - r)] > 0 ? 1 : 0;
    }
    return o;
  }
  /* mean colour of the pixels a mask selects, or null */
  function pickColour(p, w, h, mask) {
    var s0 = 0, s1 = 0, s2 = 0, c = 0, i, n = w * h;
    for (i = 0; i < n; i++) if (mask[i]) { s0 += p[i * 4]; s1 += p[i * 4 + 1]; s2 += p[i * 4 + 2]; c++; }
    return c ? [round(s0 / c), round(s1 / c), round(s2 / c)] : null;
  }

  /* ---------- how much writing is in each pixel ----------
     The paper is found block by block: for every block the middle colour and the colours near both ends of its range are kept. Writing is the minority side,
     so the paper is the "bright end" of a block when the writing is dark (the "dark end" when it is light), and shading or a gradient is followed because every
     block has its own paper colour, blended smoothly between block centres. Every pixel then gets a strength 0..255 relative to the strongest writing in the
     picture; faint things such as ruled lines get a low strength. */
  function inkAlpha(p, w, h) {
    var n = w * h, B = max(8, min(64, round(sqrt(n) / 26))), bx = ceil(w / B), by = ceil(h / B), nb = bx * by, st = n > 1500000 ? 2 : 1;
    var med = new Float32Array(nb * 3), hi = new Float32Array(nb * 3), lo = new Float32Array(nb * 3), hist = new Uint32Array(768), spread = [];
    var c, i, x, y, k, v, acc, cnt, x0, y0, x1, y1, bxx, byy, b, sd = 0, sl = 0, d1, d2;
    for (byy = 0; byy < by; byy++) for (bxx = 0; bxx < bx; bxx++) {
      hist.fill(0); x0 = bxx * B; y0 = byy * B; x1 = min(w, x0 + B); y1 = min(h, y0 + B); cnt = 0; b = byy * bx + bxx;
      for (y = y0; y < y1; y += st) for (x = x0; x < x1; x += st) { i = (y * w + x) * 4; hist[p[i]]++; hist[256 + p[i + 1]]++; hist[512 + p[i + 2]]++; cnt++; }
      var sp = 0;
      for (c = 0; c < 3; c++) {
        var m = 0, h2 = 0, l2 = 0, got = 0; acc = 0;
        for (v = 0; v < 256; v++) { acc += hist[c * 256 + v]; if (!got && acc >= .15 * cnt) { l2 = v; got = 1; } if (got === 1 && acc * 2 >= cnt) { m = v; got = 2; } if (got === 2 && acc >= .85 * cnt) { h2 = v; break; } }
        med[b * 3 + c] = m; hi[b * 3 + c] = h2; lo[b * 3 + c] = l2; sp += h2 - l2;
        d1 = m - l2; d2 = h2 - m; sd += d1; sl += d2;
      }
      spread.push(sp / 3);
    }
    /* which side the writing is on: the side where the blocks spread out more than the grain explains */
    spread.sort(function (u, v) { return u - v; });
    var grain = spread[floor(spread.length * .25)] || 0, sigma = max(.5, grain / 2.07), pol = sd >= sl ? 1 : -1, T0 = max(12, 5 * sigma);
    var bg = pol > 0 ? hi : lo, BG = new Uint8ClampedArray(n * 3), D = new Uint8Array(n), dh = new Uint32Array(256), gx = new Float32Array(w), ix0 = new Int32Array(w), ix1 = new Int32Array(w), nd = 0, dmaxv = 0;
    for (x = 0; x < w; x++) { var q = min(bx - 1, max(0, (x + .5 - B / 2) / B)); ix0[x] = floor(q); ix1[x] = min(bx - 1, ix0[x] + 1); gx[x] = q - ix0[x]; }
    for (y = 0; y < h; y++) {
      var qy = min(by - 1, max(0, (y + .5 - B / 2) / B)), r0 = floor(qy), r1 = min(by - 1, r0 + 1), fy = qy - r0;
      for (x = 0; x < w; x++) {
        var fx = gx[x], a00 = (r0 * bx + ix0[x]) * 3, a01 = (r0 * bx + ix1[x]) * 3, a10 = (r1 * bx + ix0[x]) * 3, a11 = (r1 * bx + ix1[x]) * 3, dm = 0, d;
        i = y * w + x;
        for (c = 0; c < 3; c++) {
          var g = (bg[a00 + c] * (1 - fx) + bg[a01 + c] * fx) * (1 - fy) + (bg[a10 + c] * (1 - fx) + bg[a11 + c] * fx) * fy;
          BG[i * 3 + c] = g; d = pol > 0 ? g - p[i * 4 + c] : p[i * 4 + c] - g; if (d > dm) dm = d;
        }
        v = dm > 255 ? 255 : round(dm); D[i] = v; dh[v]++;
      }
    }
    for (v = 0; v < 256; v++) if (v > T0) nd += dh[v];
    for (v = 0, acc = 0; v < 256; v++) { if (v <= T0) continue; acc += dh[v]; if (nd && acc >= .995 * nd) { dmaxv = v; break; } }
    var found = nd >= max(12, n * 3e-5) && dmaxv >= max(24, 5 * sigma), scale = max(dmaxv, 48), a = new Uint8ClampedArray(n), floorv = .5 * T0;
    var ink = pol > 0 ? [30, 30, 30] : [235, 235, 235], paper = [0, 0, 0], hh = new Uint32Array(256), nh = 0, thr = 64, cs = 0;
    for (k = 0; k < nb; k++) { paper[0] += med[k * 3]; paper[1] += med[k * 3 + 1]; paper[2] += med[k * 3 + 2]; }
    paper = paper.map(function (s2) { return round(s2 / nb); });
    if (found) {
      /* the colour of the writing: the average of its strongest pixels */
      var s0 = 0, s1 = 0, s2 = 0, stp = n > 2e6 ? 3 : 1, lim = max(T0 + 1, .9 * dmaxv);
      for (i = 0; i < n; i += stp) if (D[i] >= lim) { s0 += p[i * 4]; s1 += p[i * 4 + 1]; s2 += p[i * 4 + 2]; cs++; }
      if (cs) ink = [s0 / cs, s1 / cs, s2 / cs];
      /* how much of each pixel is writing: its place on the way from the paper colour behind it to the colour of the writing (so shaded paper does not weaken the writing) */
      var cr, cg, cb, den, num;
      for (i = 0; i < n; i++) {
        if (D[i] < floorv) continue;
        cr = BG[i * 3] - ink[0]; cg = BG[i * 3 + 1] - ink[1]; cb = BG[i * 3 + 2] - ink[2]; den = cr * cr + cg * cg + cb * cb; if (den < 900) continue;
        num = cr * (BG[i * 3] - p[i * 4]) + cg * (BG[i * 3 + 1] - p[i * 4 + 1]) + cb * (BG[i * 3 + 2] - p[i * 4 + 2]); v = 255 * num / den; a[i] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
      ink = [round(ink[0]), round(ink[1]), round(ink[2])];
      for (i = 0; i < n; i++) { v = a[i]; if (v >= 24) { hh[v]++; nh++; } }
      thr = min(110, max(48, otsu(hh, nh)));
    } else for (i = 0; i < n; i++) { v = D[i]; a[i] = v < floorv ? 0 : 255 * v / scale; }
    for (i = 0, cs = 0; i < n; i++) if (a[i] >= thr) cs++;
    return { a: a, ink: ink, paper: paper, pol: pol, thr: thr, lvl: scale, found: found, frac: cs / n, sigma: sigma };
  }

  /* ---------- masks ---------- */
  function stampDisc(m, w, h, cx, cy, r) {
    var x0 = max(0, floor(cx - r)), x1 = min(w - 1, ceil(cx + r)), y0 = max(0, floor(cy - r)), y1 = min(h - 1, ceil(cy + r)), r2 = r * r, x, y, dx, dy;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) { dx = x + .5 - cx; dy = y + .5 - cy; if (dx * dx + dy * dy <= r2) m[y * w + x] = 1; }
  }
  /* joins mask pixels that are at most g pixels apart in a row or a column (the specks left between the parts of one letter) */
  function closeGaps(m, w, h, g) {
    var o = Uint8Array.from(m), x, y, last, k;
    for (y = 0; y < h; y++) { last = -1e9; for (x = 0; x < w; x++) if (m[y * w + x]) { if (x - last > 1 && x - last - 1 <= g) for (k = last + 1; k < x; k++) o[y * w + k] = 1; last = x; } }
    for (x = 0; x < w; x++) { last = -1e9; for (y = 0; y < h; y++) if (m[y * w + x]) { if (y - last > 1 && y - last - 1 <= g) for (k = last + 1; k < y; k++) o[k * w + x] = 1; last = y; } }
    return o;
  }

  /* ---------- filling ----------
     smoothFill: "pull-push". Pixels that may be used as paper (src = 1) are averaged into ever coarser pictures (pull); then, from the coarsest down, every
     pixel without paper takes its colour from the next coarser picture, smoothly blended (push). The result is a soft surface that follows shading and gradients. */
  function smoothFill(c, w, h, src) {
    var lv = [], W = w, H = h, n = w * h, col = new Float32Array(n * 3), cf = new Float32Array(n), i, x, y, dx, dy, j, f, l, mr = 0, mg = 0, mb = 0;
    for (i = 0; i < n; i++) { mr += c[i * 4]; mg += c[i * 4 + 1]; mb += c[i * 4 + 2]; if (src[i]) { cf[i] = 1; col[i * 3] = c[i * 4]; col[i * 3 + 1] = c[i * 4 + 1]; col[i * 3 + 2] = c[i * 4 + 2]; } }
    lv.push({ col: col, cf: cf, w: W, h: H });
    while (W > 1 || H > 1) {
      var nW = (W + 1) >> 1, nH = (H + 1) >> 1, nc = new Float32Array(nW * nH * 3), nf = new Float32Array(nW * nH), P = lv[lv.length - 1], sf, s0, s1, s2, xx, yy, o2;
      for (y = 0; y < nH; y++) for (x = 0; x < nW; x++) {
        sf = s0 = s1 = s2 = 0;
        for (dy = 0; dy < 2; dy++) for (dx = 0; dx < 2; dx++) {
          xx = 2 * x + dx; yy = 2 * y + dy; if (xx >= W || yy >= H) continue;
          j = yy * W + xx; f = P.cf[j]; if (f > 0) { sf += f; s0 += f * P.col[j * 3]; s1 += f * P.col[j * 3 + 1]; s2 += f * P.col[j * 3 + 2]; }
        }
        if (sf > 0) { o2 = y * nW + x; nc[o2 * 3] = s0 / sf; nc[o2 * 3 + 1] = s1 / sf; nc[o2 * 3 + 2] = s2 / sf; nf[o2] = min(1, sf / 2); }
      }
      lv.push({ col: nc, cf: nf, w: nW, h: nH }); W = nW; H = nH;
    }
    var top = lv[lv.length - 1]; if (top.cf[0] < 1) { var tf = top.cf[0]; top.col[0] = tf * top.col[0] + (1 - tf) * mr / n; top.col[1] = tf * top.col[1] + (1 - tf) * mg / n; top.col[2] = tf * top.col[2] + (1 - tf) * mb / n; }
    for (l = lv.length - 2; l >= 0; l--) {
      var F = lv[l], C = lv[l + 1], gx, gy, x0, y0, x1, y1, fx, fy, a0, a1, a2, a3, k;
      for (y = 0; y < F.h; y++) for (x = 0; x < F.w; x++) {
        j = y * F.w + x; f = F.cf[j]; if (f >= 1) continue;
        gx = (x + .5) / 2 - .5; gy = (y + .5) / 2 - .5; x0 = floor(gx); y0 = floor(gy); fx = gx - x0; fy = gy - y0;
        x1 = min(C.w - 1, x0 + 1); y1 = min(C.h - 1, y0 + 1); x0 = max(0, x0); y0 = max(0, y0);
        a0 = (y0 * C.w + x0) * 3; a1 = (y0 * C.w + x1) * 3; a2 = (y1 * C.w + x0) * 3; a3 = (y1 * C.w + x1) * 3;
        for (k = 0; k < 3; k++) {
          var up = (C.col[a0 + k] * (1 - fx) + C.col[a1 + k] * fx) * (1 - fy) + (C.col[a2 + k] * (1 - fx) + C.col[a3 + k] * fx) * fy;
          F.col[j * 3 + k] = f * F.col[j * 3 + k] + (1 - f) * up;
        }
      }
    }
    return lv[0].col;
  }

  /* ruled lines and borders: where a masked run along a row or a column has ends that look alike (the line) but differ from the smooth fill (the paper),
     the two ends are joined with a straight bridge, so a line that went under the writing continues on the other side */
  function bridge(c, w, h, mask, F, o) {
    var a = o.a || null, lim = o.lim || 255, tb = o.tb || 6, Lmax = max(w, h), done = new Uint8Array(w * h), e0 = [0, 0, 0], e1 = [0, 0, 0], x, y;
    function ends(base, step, cnt, out) {
      var s0 = 0, s1 = 0, s2 = 0, m = 0, t, i;
      for (t = 0; t < cnt; t++) {
        i = base + step * t; if (mask[i] || (a && a[i] >= lim)) break;
        s0 += c[i * 4]; s1 += c[i * 4 + 1]; s2 += c[i * 4 + 2]; m++;
      }
      if (!m) return 0; out[0] = s0 / m; out[1] = s1 / m; out[2] = s2 / m; return m;
    }
    function scan(base, stride, len, second) {
      var t = 0, ta, tz, L, i0, i1, d01, d0, d1, k, i, f, m0, m1;
      while (t < len) {
        if (!mask[base + t * stride]) { t++; continue; }
        ta = t; while (t < len && mask[base + t * stride]) t++; tz = t - 1; L = tz - ta + 1;
        if (L > Lmax || ta < 1 || tz > len - 2) continue;
        m0 = ends(base + (ta - 1) * stride, -stride, min(3, ta), e0); m1 = ends(base + (tz + 1) * stride, stride, min(3, len - 1 - tz), e1);
        if (!m0 || !m1) continue;
        i0 = base + ta * stride; i1 = base + tz * stride;
        d01 = max(abs(e0[0] - e1[0]), abs(e0[1] - e1[1]), abs(e0[2] - e1[2]));
        d0 = max(abs(e0[0] - F[i0 * 3]), abs(e0[1] - F[i0 * 3 + 1]), abs(e0[2] - F[i0 * 3 + 2]));
        d1 = max(abs(e1[0] - F[i1 * 3]), abs(e1[1] - F[i1 * 3 + 1]), abs(e1[2] - F[i1 * 3 + 2]));
        if (d01 > 12 || d0 < tb || d1 < tb) continue;
        for (k = ta; k <= tz; k++) {
          i = base + k * stride; if (second && done[i]) continue;
          f = (k - ta + 1) / (L + 1); F[i * 3] = e0[0] + (e1[0] - e0[0]) * f; F[i * 3 + 1] = e0[1] + (e1[1] - e0[1]) * f; F[i * 3 + 2] = e0[2] + (e1[2] - e0[2]) * f; done[i] = 1;
        }
      }
    }
    for (y = 0; y < h; y++) scan(y * w, 1, w, false);
    for (x = 0; x < w; x++) scan(x, w, h, true);
  }
  /* the grain of the paper: how much a pixel differs from the average of its four neighbours, over pixels that are plain paper */
  function grainSigma(c, w, h, src) {
    var s = 0, s2 = 0, m = 0, st = max(1, floor(sqrt(w * h / 60000))), x, y, i, r;
    function L(j) { return .299 * c[j * 4] + .587 * c[j * 4 + 1] + .114 * c[j * 4 + 2]; }
    for (y = 1; y < h - 1; y += st) for (x = 1; x < w - 1; x += st) {
      i = y * w + x; if (!(src[i] && src[i - 1] && src[i + 1] && src[i - w] && src[i + w])) continue;
      r = L(i) - (L(i - 1) + L(i + 1) + L(i - w) + L(i + w)) / 4; s += r; s2 += r * r; m++;
    }
    if (m < 50) return 0;
    return min(30, sqrt(max(0, s2 / m - (s / m) * (s / m)) / 1.25));
  }
  function hz(i) { var t = Math.imul(i + 1, 2654435761) >>> 0; t ^= t >>> 15; t = Math.imul(t, 2246822519); t ^= t >>> 13; t = Math.imul(t, 3266489917); t ^= t >>> 16; return (t >>> 0) / 4294967296; }
  /* fills the masked pixels of c (RGBA, w x h) and returns how many there were.
     o.a = the writing strength of each pixel (from inkAlpha): faint or strong writing next to the mask is not used as paper, and o.lim is the strength from which a pixel can not be the end of a ruled line. */
  function inpaint(c, w, h, mask, o) {
    o = o || {}; var n = w * h, cnt = 0, ns = 0, i, k, src = new Uint8Array(n), a = o.a || null;
    for (i = 0; i < n; i++) if (mask[i]) cnt++;
    if (!cnt) return 0;
    for (i = 0; i < n; i++) if (!mask[i] && !(a && a[i] >= 24)) { src[i] = 1; ns++; }
    if (ns < 16) for (i = 0; i < n; i++) src[i] = mask[i] ? 0 : 1;
    var F = smoothFill(c, w, h, src), sg = grainSigma(c, w, h, src), z, v;
    bridge(c, w, h, mask, F, { a: a, lim: o.lim, tb: max(6, 3 * sg) });
    for (i = 0; i < n; i++) {
      if (!mask[i]) continue;
      z = sg > .7 ? 2 * sg * (hz(i * 3) + hz(i * 3 + 1) + hz(i * 3 + 2) - 1.5) : 0;
      for (k = 0; k < 3; k++) { v = F[i * 3 + k] + z; c[i * 4 + k] = v < 0 ? 0 : v > 255 ? 255 : round(v); }
    }
    return cnt;
  }

  /* ---------- taking whole letters ---------- */
  /* can: which sides of the working area have more picture behind them. Returns the pixels that go, and whether the area was too small to tell
     (a letter, or the dot above it, is cut by an edge that can move). */
  function growTouched(a, w, h, seed, thr, maxDim, can) {
    var n = w * h, lab = new Uint8Array(n), q = new Int32Array(n), out = new Uint8Array(seed), t = 0, i, p, x, y, k, nx, ny, x0, x1, y0, y1, hit, s0, comps = [], more = false;
    can = can || {};
    for (i = 0; i < n; i++) {
      if (lab[i] || a[i] < thr) continue;
      s0 = t; q[t++] = i; lab[i] = 1; x0 = x1 = i % w; y0 = y1 = (i / w) | 0; hit = false;
      for (k = s0; k < t; k++) {
        p = q[k]; x = p % w; y = (p / w) | 0; if (seed[p]) hit = true;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (ny = y - 1; ny <= y + 1; ny++) for (nx = x - 1; nx <= x + 1; nx++) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          var np = ny * w + nx; if (lab[np] || a[np] < thr) continue; lab[np] = 1; q[t++] = np;
        }
      }
      comps.push({ s: s0, e: t, x0: x0, x1: x1, y0: y0, y1: y1, hit: hit, ok: x1 - x0 + 1 <= maxDim && y1 - y0 + 1 <= maxDim,
        cut: (x0 === 0 && can.l) || (y0 === 0 && can.t) || (x1 === w - 1 && can.r) || (y1 === h - 1 && can.b) });
    }
    var grown = comps.filter(function (c) { return c.hit && c.ok; }), take = function (c) { for (var j = c.s; j < c.e; j++) out[q[j]] = 1; };
    grown.forEach(function (c) { take(c); if (c.cut) more = true; });
    /* a small mark that belongs to a letter that goes (the dot of i and j, an accent) goes with it */
    comps.forEach(function (c) {
      if (c.hit || !c.ok) return;
      var cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1, cx = (c.x0 + c.x1) / 2;
      for (var g = 0; g < grown.length; g++) {
        var G = grown[g], gw = G.x1 - G.x0 + 1, gh = G.y1 - G.y0 + 1;
        if (cw > .45 * gh || ch > .45 * gh || cx < G.x0 - .15 * gw || cx > G.x1 + .15 * gw) continue;
        if ((c.y1 < G.y0 ? G.y0 - c.y1 : c.y0 > G.y1 ? c.y0 - G.y1 : 0) > .8 * gh) continue;
        if (c.cut) more = true; else take(c);
        return;
      }
    });
    return { out: out, more: more };
  }

  /* ---------- removing ----------
     list: brush strokes and boxes in fractions of the whole picture; map = where the pixels sit in it (when the pixels are only a crop), else the pixels are the whole picture */
  function removeRegions(id, list, map, o) {
    var w = id.width, h = id.height, p = id.data, st = { regions: 0, pixels: 0, empty: 0 };
    if (!list || !list.length) return st;
    var m = map || { x: 0, y: 0, w: 1, h: 1, W: w, H: h }, unit = min(m.W, m.H) * w / (m.w * m.W);
    var X = function (v) { return (v - m.x) / m.w * w; }, Y = function (v) { return (v - m.y) / m.h * h; };
    var rd = max(1, round(unit / 1200)), pad = max(10, round(unit / 50)), gi, g, i, x, y, k;
    for (gi = 0; gi < list.length; gi++) {
      g = list[gi]; var P = null, r = 0, gx0, gy0, gx1, gy1;
      if (g.k === "b") {
        if (!g.p || !g.p.length) continue;
        r = max(2, g.s * unit); P = g.p.map(function (q) { return [X(q[0]), Y(q[1])]; });
        gx0 = gx1 = P[0][0]; gy0 = gy1 = P[0][1];
        for (k = 1; k < P.length; k++) { gx0 = min(gx0, P[k][0]); gx1 = max(gx1, P[k][0]); gy0 = min(gy0, P[k][1]); gy1 = max(gy1, P[k][1]); }
        gx0 -= r; gy0 -= r; gx1 += r; gy1 += r;
      } else if (g.k === "r") {
        gx0 = min(X(g.x), X(g.x + g.w)); gx1 = max(X(g.x), X(g.x + g.w)); gy0 = min(Y(g.y), Y(g.y + g.h)); gy1 = max(Y(g.y), Y(g.y + g.h));
      } else continue;
      var pd = P && g.sm ? max(pad, round(4 * r)) : pad, maxPd = pd + round(max(10 * r, .25 * unit)), again, x0, y0, x1, y1, bw, bh, c, sel, mask, ia, a, ts;
      do {
        again = false; ia = null; a = null; ts = 0;
        x0 = max(0, floor(gx0 - pd)); y0 = max(0, floor(gy0 - pd)); x1 = min(w, ceil(gx1 + pd)); y1 = min(h, ceil(gy1 + pd)); bw = x1 - x0; bh = y1 - y0;
        if (bw < 3 || bh < 3) break;
        c = new Uint8ClampedArray(bw * bh * 4); sel = new Uint8Array(bw * bh);
        for (y = 0; y < bh; y++) c.set(p.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + bw) * 4), y * bw * 4);
        if (P) {
          var step = max(1, r / 2), A, B, len, nn, t;
          for (k = 0; k < P.length; k++) {
            A = P[max(0, k - 1)]; B = P[k]; len = Math.hypot(B[0] - A[0], B[1] - A[1]); nn = k === 0 ? 1 : max(1, ceil(len / step));
            for (t = 1; t <= nn; t++) { var f = k === 0 ? 1 : t / nn; stampDisc(sel, bw, bh, A[0] + (B[0] - A[0]) * f - x0, A[1] + (B[1] - A[1]) * f - y0, r); }
          }
        } else {
          var rx0 = max(0, round(gx0) - x0), rx1 = min(bw, round(gx1) - x0), ry0 = max(0, round(gy0) - y0), ry1 = min(bh, round(gy1) - y0);
          for (y = ry0; y < ry1; y++) for (x = rx0; x < rx1; x++) sel[y * bw + x] = 1;
        }
        mask = sel;
        if (g.sm) {
          /* writing = pixels clearly stronger than the faint lines of ruled paper; the soft edge of a stroke (and a rule line only where a letter crosses it) comes in through the halo */
          ia = inkAlpha(c, bw, bh); a = ia.a; ts = max(40, round(ia.thr * 1.6)); var near = dilate(sel, bw, bh, rd), strong = new Uint8Array(bw * bh);
          if (ia.found) for (i = 0; i < bw * bh; i++) if (sel[i] && a[i] >= ts) strong[i] = 1;
          if (P && ia.found) {
            var gt = growTouched(a, bw, bh, strong, ts, round(max(10 * r, .25 * unit)), { l: x0 > 0, t: y0 > 0, r: x1 < w, b: y1 < h });
            strong = gt.out;
            /* a letter or its dot reaches past the working area: look at a larger one */
            if (gt.more && pd < maxPd) { pd = min(maxPd, round(pd * 2.2)); again = true; continue; }
          }
          var core = dilate(strong, bw, bh, rd), halo = dilate(strong, bw, bh, rd + 2);
          mask = new Uint8Array(bw * bh);
          for (i = 0; i < bw * bh; i++) if (core[i] || (halo[i] && a[i] >= 24)) mask[i] = 1;
          mask = closeGaps(mask, bw, bh, 3);
          if (!P) for (i = 0; i < bw * bh; i++) if (!near[i]) mask[i] = 0;
        }
      } while (again);
      if (bw < 3 || bh < 3) continue;
      var cnt = inpaint(c, bw, bh, mask, { m: unit, a: a, lim: ts });
      if (cnt) for (y = 0; y < bh; y++) for (x = 0; x < bw; x++) { i = y * bw + x; if (mask[i]) { var q = ((y0 + y) * w + x0 + x) * 4, s = i * 4; p[q] = c[s]; p[q + 1] = c[s + 1]; p[q + 2] = c[s + 2]; p[q + 3] = c[s + 3]; } }
      st.regions++; st.pixels += cnt; if (!cnt) st.empty++;
    }
    return st;
  }

  var API = { inkAlpha: inkAlpha, inpaint: inpaint, removeRegions: removeRegions, dilate: dilate, blurPlane: blurPlane, lumOf: lumOf, otsu: otsu, medianOf: medianOf, pickColour: pickColour };
  root.DTAink = API;
  if (typeof module === "object" && module.exports) module.exports = API;
})(typeof self !== "undefined" ? self : globalThis);
