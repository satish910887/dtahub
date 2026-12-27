/* DTAzoom: zoom and move for pictures, canvases and PDF pages, and a page zoom for tool pages.
   Original code, no library. Nothing is sent anywhere.

   DTAzoom.create({stage,target,...}) puts a small bar (-  Fit  +  and an optional Move button) above a stage and lets the person
   zoom with the buttons, Ctrl + wheel, two fingers, double tap and the + - 0 keys, and move with scrollbars, a drag or two fingers.
   Two ways to zoom:
   - size mode (default): the target gets a bigger CSS size inside the scrolling stage (the tool keeps working: its own pointer
     maths uses getBoundingClientRect, which follows the new size);
   - apply mode (o.apply): the tool lays itself out again for the new zoom (PDF pages are painted again at the new size).
   o.onChange(z, final) tells the tool when to draw sharper (final = true once the zoom has settled).
   o.idle(e) lets a tool say that a press at that spot is not for it, so a drag there moves the picture (when zoomed). */
(function (g) {
  "use strict";
  var LV = [1, 1.25, 1.5, 2, 3, 4, 6, 8];
  function T(en, hi) { return typeof g.L === "function" ? g.L(en, hi) : (document.documentElement.lang === "hi" ? hi : en); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function isCtl(t) { return !!(t && t.closest && t.closest("input,textarea,select,button,a,[contenteditable='true'],[data-nodz]")); }
  var MOVE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>';

  function create(o) {
    var stage = o.stage, target = o.target || stage, min = o.min || 1, max = o.max || 8, free = !!o.free,
      lv = (o.levels || LV).filter(function (l) { return l >= min - 1e-6 && l <= max + 1e-6; }),
      z = 1, fit = null, sig = "", hand = false, idle = 0, dead = false, raf = 0, lastW = 0, bar, btn = {}, ro, mo,
      pan = null, ptrs = {}, gest = false, pz = null, tap = null, off = [];
    stage.classList.add("dz-st");
    if (free) stage.classList.add("dz-free");
    if (o.noMaxH) stage.classList.add("dz-nomh");

    function on(t, n, f, p) { t.addEventListener(n, f, p); off.push(function () { t.removeEventListener(n, f, p); }); }
    function stepTo(dir) {
      var i;
      if (dir > 0) { for (i = 0; i < lv.length; i++) if (lv[i] > z + 1e-3) return lv[i]; return max; }
      for (i = lv.length - 1; i >= 0; i--) if (lv[i] < z - 1e-3) return lv[i];
      return min;
    }
    /* ---- size mode ---- */
    function pics() { return /^(IMG|CANVAS)$/.test(target.tagName) ? [target] : [].slice.call(target.querySelectorAll("canvas,img")); }
    /* what the picture is, not how many pixels it has: a sharper redraw of the same picture must not change the fit size */
    function signature() { return pics().map(function (e) { var w = e.naturalWidth || e.width || 0, h = e.naturalHeight || e.height || 0; return (e.tagName === "IMG" ? e.currentSrc || e.src : "") + "|" + Math.round(w / (h || 1) * 200); }).join(","); }
    function extra() {
      var c = getComputedStyle(target);
      if (c.boxSizing === "border-box") return { w: 0, h: 0 };
      return { w: (parseFloat(c.paddingLeft) || 0) + (parseFloat(c.paddingRight) || 0) + (parseFloat(c.borderLeftWidth) || 0) + (parseFloat(c.borderRightWidth) || 0),
        h: (parseFloat(c.paddingTop) || 0) + (parseFloat(c.paddingBottom) || 0) + (parseFloat(c.borderTopWidth) || 0) + (parseFloat(c.borderBottomWidth) || 0) };
    }
    /* a scrolling area that takes the keyboard gets a name, unless the page already named it */
    function nameIt(on) {
      var cur = stage.getAttribute("aria-label");
      if (on) {
        if (cur && cur !== stage.__dzn) return;
        var t = T("Zoomed area. Arrow keys move it, + and - zoom, 0 fits.", "ज़ूम किया हुआ हिस्सा। तीर वाली कुंजियाँ खिसकाती हैं, + और − ज़ूम करते हैं, 0 फिट करता है।");
        stage.setAttribute("aria-label", t); stage.__dzn = t;
        if (!stage.getAttribute("role")) { stage.setAttribute("role", "group"); stage.__dzr = 1; }
      } else if (cur && cur === stage.__dzn) {
        stage.removeAttribute("aria-label"); stage.__dzn = "";
        if (stage.__dzr) { stage.removeAttribute("role"); stage.__dzr = 0; }
      }
    }
    function plain() {
      target.classList.remove("dz-t"); target.style.width = target.style.height = "";
      stage.classList.remove("dz-on", "dz-sz"); stage.removeAttribute("tabindex"); nameIt(false);
    }
    function put() {
      var x = extra();
      target.classList.add("dz-t");
      target.style.width = Math.max(1, fit.w * z - x.w) + "px"; target.style.height = Math.max(1, fit.h * z - x.h) + "px";
      stage.classList.add("dz-on", "dz-sz"); stage.setAttribute("tabindex", "0"); nameIt(true);
    }
    function measure() {
      if (o.apply) return;
      plain();
      var r = target.getBoundingClientRect();
      fit = r.width > 0 && r.height > 0 ? { w: r.width, h: r.height } : null;
      sig = signature(); lastW = stage.offsetWidth;
      if (fit && z > 1) put();
    }
    function layout() {
      if (o.apply) { o.apply(z); if (o.scroll !== false) { stage.classList.toggle("dz-on", z > 1); if (z > 1) { stage.setAttribute("tabindex", "0"); nameIt(true); } else { stage.removeAttribute("tabindex"); nameIt(false); } } return; }
      if (!fit) measure();
      if (!fit) return;
      if (z > 1) put(); else plain();
    }
    function check() {
      raf = 0; if (dead || o.apply) return;
      if (z <= 1) { /* nothing is stretched: the picture shows its own size, so just compare it */
        var r = target.getBoundingClientRect();
        if (!fit || Math.abs(r.width - fit.w) > 1 || Math.abs(r.height - fit.h) > 1 || stage.offsetWidth !== lastW) measure();
      } else if (stage.offsetWidth !== lastW || signature() !== sig) measure();
    }
    function queue() { if (!raf && !dead) raf = requestAnimationFrame(check); }
    /* ---- zoom ---- */
    function place(cx, cy, a) {
      var r0 = target.getBoundingClientRect(),
        u = a ? a.u : (r0.width ? (cx - r0.left) / r0.width : .5), v = a ? a.v : (r0.height ? (cy - r0.top) / r0.height : .5);
      u = clamp(u, 0, 1); v = clamp(v, 0, 1);
      return function () {
        var r1 = target.getBoundingClientRect();
        stage.scrollLeft += r1.left + u * r1.width - cx; stage.scrollTop += r1.top + v * r1.height - cy;
      };
    }
    function fire(final) {
      clearTimeout(idle);
      if (!o.onChange) return;
      if (final) o.onChange(z, true);
      else { o.onChange(z, false); idle = setTimeout(function () { o.onChange(z, true); }, 180); }
    }
    function set(nz, cx, cy, final, anchor) {
      nz = clamp(nz, min, max);
      if (Math.abs(nz - z) < 1e-4 && !anchor) { ui(); if (final) fire(true); return; }
      var sr = stage.getBoundingClientRect();
      if (cx == null) { cx = clamp(g.innerWidth / 2, sr.left, sr.right); cy = clamp(g.innerHeight / 2, sr.top, sr.bottom); }
      var back = o.focus ? o.focus(cx, cy) : place(cx, cy, anchor);
      z = nz; layout(); back(); ui(); fire(final);
    }
    /* ---- bar ---- */
    function mk(a, txt) {
      var b = document.createElement("button"); b.type = "button"; b.className = a === "fit" ? "dz-v" : "dz-b"; b.setAttribute("data-a", a);
      if (txt) b.textContent = txt; else if (a === "hand") b.innerHTML = MOVE;
      bar.appendChild(b); btn[a] = b; return b;
    }
    function labels() {
      var nm = o.name ? " (" + o.name + ")" : "";
      bar.setAttribute("aria-label", T("Zoom", "ज़ूम") + nm);
      btn.out.setAttribute("aria-label", T("Zoom out", "ज़ूम घटाएं")); btn.out.title = T("Zoom out", "ज़ूम घटाएं");
      btn["in"].setAttribute("aria-label", T("Zoom in", "ज़ूम बढ़ाएं")); btn["in"].title = T("Zoom in", "ज़ूम बढ़ाएं");
      btn.fit.title = o.home ? T("Back to normal size", "सामान्य साइज़ पर वापस") : T("Back to fit", "फिट पर वापस"); btn.fit.setAttribute("aria-label", Math.abs(z - 1) > 1e-3 ? T("Back to " + (o.home ? "normal size" : "fit") + ". Now " + Math.round(z * 100) + " percent", (o.home ? "सामान्य साइज़" : "फिट") + " पर वापस। अभी " + Math.round(z * 100) + " प्रतिशत") : (o.home ? T(o.home[0], o.home[1]) : T("Fit to screen", "स्क्रीन में फिट")));
      if (btn.hand) { btn.hand.setAttribute("aria-label", T("Move the picture", "तस्वीर खिसकाएं")); btn.hand.title = T("Move: drag to move the picture", "खिसकाएं: खींचकर तस्वीर खिसकाएं"); }      if (stage.getAttribute("tabindex") === "0") nameIt(true);
    }
    function ui() {
      if (!bar) return;
      btn.fit.textContent = Math.abs(z - 1) > 1e-3 ? Math.round(z * 100) + "%" : o.home ? T(o.home[0], o.home[1]) : T("Fit", "फिट");
      btn.out.disabled = z <= min + 1e-3; btn["in"].disabled = z >= max - 1e-3;
      stage.classList.toggle("dz-hand", hand);
      if (btn.hand) btn.hand.setAttribute("aria-pressed", hand ? "true" : "false");
      labels();
    }
    function build() {
      bar = document.createElement("div"); bar.className = "dz-bar" + (o.sticky ? " dz-sticky" : "") + (o.barClass ? " " + o.barClass : ""); bar.setAttribute("role", "group");
      mk("out", "\u2212"); mk("fit", ""); mk("in", "+"); if (o.hand) mk("hand");
      if (o.bar) o.bar.appendChild(bar); else stage.parentNode.insertBefore(bar, stage);
      on(bar, "click", function (e) {
        var b = e.target.closest("button"); if (!b || b.disabled) return; var a = b.getAttribute("data-a");
        if (a === "in") set(stepTo(1), null, null, true);
        else if (a === "out") set(stepTo(-1), null, null, true);
        else if (a === "fit") set(1, null, null, true);
        else if (a === "hand") { hand = !hand; ui(); }
      });
      on(document, "langchange", ui);
    }
    /* ---- moving and two fingers ---- */
    function cancelOthers(id) {
      Object.keys(ptrs).forEach(function (k) {
        if (+k === id) return; var p = ptrs[k], ev;
        try { ev = new PointerEvent("pointercancel", { pointerId: +k, pointerType: "touch", isPrimary: p.isPrimary, bubbles: true, cancelable: false, composed: true }); ev.__dz = 1; (p.target || stage).dispatchEvent(ev); } catch (x) { }
      });
    }
    function pdown(e) {
      if (e.__dz) return;
      if (e.pointerType === "touch") {
        ptrs[e.pointerId] = e;
        if (Object.keys(ptrs).length >= 2) { e.stopPropagation(); if (!gest) { gest = true; pan = null; cancelOthers(e.pointerId); } return; }
      }
      var take = hand || (e.pointerType === "mouse" && e.button === 1) || (free && z > 1 && e.pointerType === "mouse" && e.button === 0 && !isCtl(e.target)) || (o.idle && z > 1 && (e.pointerType !== "mouse" || e.button === 0) && o.idle(e));
      if (!take) return;
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
      e.stopPropagation(); e.preventDefault(); stage.classList.add("dz-pan");
      try { stage.setPointerCapture(e.pointerId); } catch (x) { }
    }
    function pmove(e) {
      if (e.__dz) return;
      if (gest && e.pointerType === "touch") { e.stopPropagation(); return; }
      if (pan && e.pointerId === pan.id) { e.stopPropagation(); stage.scrollLeft = pan.l - (e.clientX - pan.x); stage.scrollTop = pan.t - (e.clientY - pan.y); }
    }
    function pup(e) {
      if (e.__dz) return;
      var was = gest && e.pointerType === "touch";
      if (e.pointerType === "touch") { delete ptrs[e.pointerId]; if (!Object.keys(ptrs).length) gest = false; }
      if (pan && e.pointerId === pan.id) { e.stopPropagation(); pan = null; stage.classList.remove("dz-pan"); }
      else if (was) e.stopPropagation();
      /* double tap on a plain picture: fit and bigger */
      if (free && e.type === "pointerup" && e.pointerType === "touch" && !was && !isCtl(e.target)) {
        var t = Date.now();
        if (tap && t - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 28) { tap = null; set(z > 1 ? 1 : Math.min(max, 2.5), e.clientX, e.clientY, true); }
        else tap = { t: t, x: e.clientX, y: e.clientY };
      }
    }
    function mid(ts) { return [(ts[0].clientX + ts[1].clientX) / 2, (ts[0].clientY + ts[1].clientY) / 2]; }
    function dist(ts) { return Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY); }
    function setup() {
      on(stage, "pointerdown", pdown, true); on(stage, "pointermove", pmove, true);
      on(stage, "pointerup", pup, true); on(stage, "pointercancel", pup, true);
      on(stage, "touchstart", function (e) {
        if (e.touches.length !== 2) return;
        var m = mid(e.touches), r = target.getBoundingClientRect();
        pz = { d: dist(e.touches) || 1, z: z, u: clamp((m[0] - r.left) / (r.width || 1), 0, 1), v: clamp((m[1] - r.top) / (r.height || 1), 0, 1) };
      }, { passive: true });
      on(stage, "touchmove", function (e) {
        if (!pz || e.touches.length !== 2) return;
        if (e.cancelable) e.preventDefault();
        var m = mid(e.touches); set(pz.z * dist(e.touches) / pz.d, m[0], m[1], false, { u: pz.u, v: pz.v });
      }, { passive: false });
      var end = function (e) { if (pz && e.touches.length < 2) { pz = null; fire(true); } };
      on(stage, "touchend", end, { passive: true }); on(stage, "touchcancel", end, { passive: true });
      on(stage, "wheel", function (e) {
        if (!(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        var k = e.deltaMode === 1 ? .05 : e.deltaMode === 2 ? 1 : .0025;
        set(z * Math.exp(-e.deltaY * k), e.clientX, e.clientY, false);
      }, { passive: false });
      on(stage, "keydown", function (e) {
        if (e.target !== stage || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === "+" || e.key === "=") { e.preventDefault(); set(stepTo(1), null, null, true); }
        else if (e.key === "-" || e.key === "_") { e.preventDefault(); set(stepTo(-1), null, null, true); }
        else if (e.key === "0") { e.preventDefault(); set(1, null, null, true); }
      });
      if (free) on(stage, "dblclick", function (e) { if (!isCtl(e.target)) set(z > 1 ? 1 : Math.min(max, 2.5), e.clientX, e.clientY, true); });
      if (!o.apply) {
        if (g.ResizeObserver) { ro = new ResizeObserver(queue); ro.observe(stage); }
        if (g.MutationObserver) { mo = new MutationObserver(queue); mo.observe(target, { attributes: true, subtree: true, attributeFilter: ["width", "height", "src"] }); }
        on(target, "load", queue, true); on(g, "resize", queue);
      }
    }
    build(); setup(); measure(); ui();
    return {
      get: function () { return z; },
      set: function (v, cx, cy) { set(v, cx, cy, true); },
      zoomIn: function () { set(stepTo(1), null, null, true); },
      zoomOut: function () { set(stepTo(-1), null, null, true); },
      fit: function () { set(1, null, null, true); },
      refresh: function () { fit = null; measure(); if (!o.apply) layout(); ui(); },
      bar: bar,
      destroy: function () { dead = true; clearTimeout(idle); off.forEach(function (f) { f(); }); if (ro) ro.disconnect(); if (mo) mo.disconnect(); z = 1; if (!o.apply) plain(); if (bar.parentNode) bar.parentNode.removeChild(bar); stage.classList.remove("dz-st", "dz-free", "dz-hand", "dz-pan", "dz-nomh"); }
    };
  }
  /* a plain picture: put a stage around it and add the bar. When the picture is hidden (the hidden attribute) its stage and bar go too,
     and a new picture starts at Fit. */
  function wrap(el, o) {
    var st = document.createElement("div"); st.className = "dz-st dz-free";
    el.parentNode.insertBefore(st, el); st.appendChild(el);
    var c = {}; for (var k in o) c[k] = o[k];
    c.stage = st; c.target = el; c.free = true;
    var ctl = create(c);
    function vis() { st.hidden = ctl.bar.hidden = el.hidden; }
    vis();
    if (g.MutationObserver) new MutationObserver(vis).observe(el, { attributes: true, attributeFilter: ["hidden"] });
    el.addEventListener("load", function () { if (ctl.get() > 1) ctl.fit(); });
    return ctl;
  }
  /* a full-screen viewer for one picture: lightbox({src | canvas, title, rot}). Esc, the Close button or the phone's Back button close it. */
  var openBox = null;
  function lightbox(o) {
    if (openBox) openBox();
    var prev = document.activeElement, ov = document.createElement("div"), top = document.createElement("div"), ttl = document.createElement("span"),
      bx = document.createElement("div"), x = document.createElement("button"), st = document.createElement("div"), pic, ctl, closed = false, pushed = false;
    ov.className = "dzl"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", o.title || T("Preview", "प्रीव्यू"));
    top.className = "dzl-top"; ttl.className = "dzl-t"; ttl.textContent = o.title || "";
    x.type = "button"; x.className = "dzl-x"; x.textContent = "\u2715"; x.setAttribute("aria-label", T("Close preview", "प्रीव्यू बंद करें")); x.title = T("Close (Esc)", "बंद करें (Esc)");
    st.className = "dzl-st";
    top.appendChild(ttl); top.appendChild(bx); top.appendChild(x); ov.appendChild(top); ov.appendChild(st);
    function turned(img) { /* a photo that was turned in the tool: draw it turned so it looks the same here */
      var w = img.naturalWidth, h = img.naturalHeight, r = ((o.rot % 360) + 360) % 360, q = r === 90 || r === 270, k = Math.min(1, 4096 / Math.max(w, h)),
        c = document.createElement("canvas"); c.width = Math.round((q ? h : w) * k); c.height = Math.round((q ? w : h) * k);
      var cx = c.getContext("2d"); cx.translate(c.width / 2, c.height / 2); cx.rotate(r * Math.PI / 180); cx.drawImage(img, -w * k / 2, -h * k / 2, w * k, h * k); return c;
    }
    function start() {
      if (closed) return;
      st.appendChild(pic);
      ctl = create({ stage: st, target: pic, free: true, bar: bx, max: o.max || 8, name: o.title, onChange: o.onZoom });
      ctl.bar.classList.add("dz-inbox");
    }
    if (o.canvas) { pic = o.canvas; start(); }
    else {
      var im = new Image(); im.alt = o.title || "";
      im.onload = function () { pic = o.rot ? turned(im) : im; start(); };
      im.onerror = function () { if (o.fallback && im.src !== o.fallback) { im.src = o.fallback; } else { ttl.textContent = T("This picture could not be shown.", "यह तस्वीर नहीं दिख सकी।"); } };
      im.src = o.src;
    }
    function close() {
      if (closed) return; closed = true; openBox = null;
      document.removeEventListener("keydown", key, true); g.removeEventListener("popstate", back);
      if (ctl) ctl.destroy();
      ov.parentNode && ov.parentNode.removeChild(ov);
      document.documentElement.classList.remove("dzl-open");
      if (pushed && history.state && history.state.dzl) { pushed = false; try { history.back(); } catch (e) { } }
      if (prev && prev.focus) try { prev.focus(); } catch (e) { }
      if (o.onClose) o.onClose();
    }
    function back() { pushed = false; close(); }
    function key(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key === "Tab") { /* keep the focus inside the viewer */
        var f = [].slice.call(ov.querySelectorAll("button:not(:disabled),[tabindex='0']"));
        if (!f.length) return;
        var i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
      }
    }
    x.addEventListener("click", close);
    document.addEventListener("keydown", key, true);
    document.body.appendChild(ov); document.documentElement.classList.add("dzl-open");
    try { history.pushState({ dzl: 1 }, ""); pushed = true; g.addEventListener("popstate", back); } catch (e) { }
    x.focus(); openBox = close;
    return { close: close };
  }
  /* pictures that are marked for zoom get it by themselves: img.pimg (the result picture of the image tools) and anything with data-zoom */
  function auto() {
    [].forEach.call(document.querySelectorAll("img.pimg,[data-zoom]"), function (e) {
      if (e.__dz || !(e.tagName === "IMG" || e.tagName === "CANVAS")) return;
      e.__dz = wrap(e, { name: e.getAttribute("data-zoom-name") || T("picture", "तस्वीर") });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto); else auto();
  g.DTAzoom = { create: create, wrap: wrap, lightbox: lightbox, LV: LV };
})(window);

/* Page zoom for tool pages: the  -  100%  +  buttons in the actions row make the tool bigger or smaller (CSS zoom on <main>).
   It is remembered on this device and is limited on small screens so the page never needs side scrolling. */
(function (g) {
  "use strict";
  var KEY = "dta_pz", ST = [.85, 1, 1.15, 1.3, 1.5, 1.75, 2], root = document.documentElement, cur = 1;
  function maxFor() { var w = root.clientWidth || g.innerWidth; return w < 440 ? 1.5 : w < 720 ? 1.75 : 2; }
  function steps() { var m = maxFor(); return ST.filter(function (s) { return s <= m + 1e-6; }); }
  function read() { try { var v = parseFloat(localStorage.getItem(KEY)); if (v >= .8 && v <= 2) return v; } catch (e) { } return 1; }
  function snap(v) { var a = steps(), b = a[0]; a.forEach(function (s) { if (Math.abs(s - v) < Math.abs(b - v)) b = s; }); return b; }
  function ui() {
    var a = steps(), t = Math.round(cur * 100) + "%";
    [].forEach.call(document.querySelectorAll("[data-pzv]"), function (b) { b.textContent = t; });
    [].forEach.call(document.querySelectorAll('[data-pzb="-1"]'), function (b) { b.disabled = cur <= a[0] + 1e-6; });
    [].forEach.call(document.querySelectorAll('[data-pzb="1"]'), function (b) { b.disabled = cur >= a[a.length - 1] - 1e-6; });
  }
  function set(v, save) {
    cur = snap(v);
    root.style.setProperty("--pz", String(cur));
    if (save) { try { if (cur === 1) localStorage.removeItem(KEY); else localStorage.setItem(KEY, String(cur)); } catch (e) { } }
    ui();
  }
  function init() {
    if (!document.querySelector("[data-pzb]")) return;
    if (!(g.CSS && CSS.supports && CSS.supports("zoom", "1.2"))) { [].forEach.call(document.querySelectorAll(".pzg"), function (e) { e.hidden = true; }); return; }
    set(read(), false);
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-pzb]"); if (!b || b.disabled) return;
      var d = +b.getAttribute("data-pzb"), a = steps(), i = a.indexOf(cur);
      if (i < 0) i = a.indexOf(snap(cur));
      set(d === 0 ? 1 : a[Math.min(a.length - 1, Math.max(0, i + d))], true);
    });
    g.addEventListener("resize", function () { set(cur, false); });
  }
  g.DTAzoom = g.DTAzoom || {};
  g.DTAzoom.page = { get: function () { return cur; }, set: function (v) { set(v, true); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(window);
