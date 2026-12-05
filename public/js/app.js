/* DTAhub homepage: renders everything from the central registry (tools-data.js). */
(function () {
  var D = window.DTA, first = true, cat = "all", q = "", sort = "featured";
  var DAY = 864e5;
  function $$(id) { return document.getElementById(id); }
  function isNew(t) { return t.added > D.LAUNCH && Date.now() - Date.parse(t.added) < 45 * DAY; }
  function cards(list) { return list.map(function (t) { return D.cardHTML(t, isNew(t)); }).join(""); }
  function done() { DTAapply(); DTAsync(); DTAwatch(); }

  function stats() {
    var n = D.TOOLS.length, c = D.CATS.length;
    $$("stats").innerHTML =
      '<span class="st st-n">' + D.icon("bolt", 16) + '<b data-count="' + n + '">' + n + '</b> <span data-en="free tools" data-hi="मुफ्त टूल्स">free tools</span></span>' +
      '<span class="st st-n">' + D.icon("globe", 16) + '<b data-count="' + c + '">' + c + '</b> <span data-en="categories" data-hi="श्रेणियां">categories</span></span>' +
      '<span class="st">' + D.icon("shield", 16) + '<span data-en="Files stay on your device" data-hi="फाइलें आपके डिवाइस पर रहती हैं">Files stay on your device</span></span>' +
      '<span class="st">' + D.icon("gift", 16) + '<span data-en="No sign-up" data-hi="बिना साइन-अप">No sign-up</span></span>';
  }
  function visuals() {
    document.querySelectorAll("[data-count]").forEach(function (b) { DTAcount(b, +b.getAttribute("data-count")); });
    var pids = ["pdf-merge", "image-compress", "qr-code", "resume-maker"];
    $$("pop").innerHTML = pids.map(function (id) { var t = D.tool(id); return t ? '<a class="pchip" style="--h:' + (D.cat(t.cat).hue || 45) + '" href="' + D.toolUrl(t) + '">' + D.icon(t.id, 16) + '<span data-en="' + D.esc(t.en) + '" data-hi="' + D.esc(t.hi) + '">' + D.esc(t.en) + "</span></a>" : ""; }).join("");
    var pill = function (t, hid) { var c = D.cat(t.cat); return '<a class="pill" style="--h:' + c.hue + '" href="' + D.toolUrl(t) + '"' + (hid ? ' tabindex="-1" aria-hidden="true"' : "") + ">" + D.icon(t.id, 18) + '<span data-en="' + D.esc(t.en) + '" data-hi="' + D.esc(t.hi) + '">' + D.esc(t.en) + "</span></a>"; };
    $$("marq").innerHTML = D.TOOLS.map(function (t) { return pill(t, true); }).join("") + D.TOOLS.map(function (t) { return pill(t, true); }).join("");
  }
  function renderCats() { $$("catGrid").innerHTML = D.CATS.map(D.catCardHTML).join(""); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function renderNew() {
    var l = D.TOOLS.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) { return Date.parse(b.t.added) - Date.parse(a.t.added) || b.i - a.i; }).slice(0, 6).map(function (x) { return x.t; });
    $$("newList").innerHTML = l.map(function (t) {
      var c = D.cat(t.cat), d = new Date(t.added), e = D.esc;
      return '<li style="--h:' + (c.hue || 45) + '"><a href="' + D.toolUrl(t) + '"><span class="ico">' + D.icon(t.id, 20) + '</span><span class="rn"><b data-en="' + e(t.en) + '" data-hi="' + e(t.hi) + '">' + e(t.en) + '</b><small data-en="' + e(t.den) + '" data-hi="' + e(t.dhi) + '">' + e(t.den) + '</small></span><time datetime="' + t.added + '">' + d.getUTCDate() + " " + MON[d.getUTCMonth()] + " " + d.getUTCFullYear() + "</time></a></li>";
    }).join("");
  }
  function renderMine() {
    var fv = DTAfav.list().map(D.tool).filter(Boolean), rc = DTArecent().map(D.tool).filter(Boolean).slice(0, 6);
    $$("recSec").hidden = !rc.length;
    $$("favSec").hidden = !fv.length;
    $$("favGrid").className = fv.length ? "grid sm" : "";
    $$("favGrid").innerHTML = fv.length ? cards(fv) : '<div class="empty-sm"><svg class="st" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m32 8 7.500 15.200 16.800 2.400-12.200 11.900 2.900 16.700L32 46.200 17 54.200l2.900-16.700L7.700 25.600l16.800-2.400z"/><path d="M32 22v14M25 29h14" stroke="#8b6cf6"/></svg><div><b data-en="No favourites yet" data-hi="अभी कोई पसंदीदा नहीं">No favourites yet</b><span data-en="Tap the star on any tool to keep it here." data-hi="किसी भी टूल का स्टार दबाएं, वो यहां रहेगा।">Tap the star on any tool to keep it here.</span></div></div>';
    $$("recGrid").innerHTML = cards(rc);
  }
  function renderChips() {
    var all = [{ id: "all", icon: "", en: "All", hi: "सभी" }].concat(D.CATS);
    $$("chips").innerHTML = all.map(function (c) {
      return '<button type="button" class="chip' + (c.id === cat ? " on" : "") + '" data-id="' + c.id + '" aria-pressed="' + (c.id === cat) + '">' + (c.icon ? D.icon(c.icon, 16) : "") + '<span data-en="' + D.esc(c.en) + '" data-hi="' + D.esc(c.hi) + '">' + D.esc(c.en) + "</span></button>";
    }).join("");
    inkMove();
  }
  var ink = document.createElement("i"); ink.className = "chip-ink"; ink.setAttribute("aria-hidden", "true");
  function inkMove() {
    var box = $$("chips"), on = box.querySelector(".chip.on"); box.classList.add("ink"); box.appendChild(ink);
    if (!on) return;
    requestAnimationFrame(function () { ink.style.width = on.offsetWidth + "px"; ink.style.transform = "translateX(" + on.offsetLeft + "px)"; ink.style.opacity = "1"; });
  }
  window.addEventListener("resize", function () { inkMove(); }, { passive: true });
  function list() {
    var s = q.trim(), l;
    if (s) return D.searchTools(s).filter(function (t) { return cat === "all" || t.cat === cat; }); /* best match first, whatever the sort says */
    l = D.TOOLS.filter(function (t) { return cat === "all" || t.cat === cat; });
    if (sort === "az") l.sort(function (a, b) { return a.en.localeCompare(b.en); });
    else if (sort === "new") l = l.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) { return Date.parse(b.t.added) - Date.parse(a.t.added) || b.i - a.i; }).map(function (x) { return x.t; });
    else l = l.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) { return (b.t.featured ? 1 : 0) - (a.t.featured ? 1 : 0) || a.i - b.i; }).map(function (x) { return x.t; });
    return l;
  }
  function renderGrid() {
    var l = list(); $$("grid").innerHTML = cards(l); $$("empty").hidden = l.length > 0; $$("grid").hidden = !l.length;
    $$("count").textContent = l.length + " / " + D.TOOLS.length;
    if (window.DTAstagger) DTAstagger();
    var g = $$("grid"); if (first) first = false; else { g.classList.remove("sweep"); void g.offsetWidth; g.classList.add("sweep"); }
    done();
  }

  /* suggestions under the hero search box */
  var sug = $$("sug"), si = $$("search"), act = -1, sugItems = [];
  function suggest() {
    var v = si.value.trim().toLowerCase();
    if (!v) { sug.hidden = true; si.setAttribute("aria-expanded", "false"); sugItems = []; return; }
    sugItems = D.searchTools(v, 5); act = sugItems.length ? 0 : -1;
    sug.innerHTML = sugItems.length ? sugItems.map(function (t, i) {
      return '<a role="option" id="sg' + i + '" class="' + (i === act ? "on" : "") + '" href="' + D.toolUrl(t) + '">' + D.icon(t.id, 20) + "<span>" + D.esc(t[DTAlang()]) + "</span><small>" + D.esc(D.cat(t.cat)[DTAlang()]) + "</small></a>";
    }).join("") : '<a href="/contact#request">' + D.icon("plus", 20) + "<span>" + D.esc(L("No tool found. Request it?", "टूल नहीं मिला। मांगें?")) + "</span></a>";
    sug.hidden = false; si.setAttribute("aria-expanded", "true");
  }
  $$("sbtn").addEventListener("click", function () { sug.hidden = true; document.getElementById("tools").scrollIntoView(); });
  si.addEventListener("input", function () { q = si.value; suggest(); renderGrid(); });
  si.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!sugItems.length) return; e.preventDefault(); act = (act + (e.key === "ArrowDown" ? 1 : -1) + sugItems.length) % sugItems.length;
      sug.querySelectorAll("a").forEach(function (a, i) { a.classList.toggle("on", i === act); });
    } else if (e.key === "Enter") { if (sugItems[act]) location.assign(D.toolUrl(sugItems[act])); else document.getElementById("tools").scrollIntoView(); }
    else if (e.key === "Escape") { si.value = ""; q = ""; suggest(); renderGrid(); }
  });
  document.addEventListener("click", function (e) { if (!e.target.closest(".search")) sug.hidden = true; });
  si.addEventListener("focus", function () { if (si.value) suggest(); });

  $$("chips").addEventListener("click", function (e) { var b = e.target.closest(".chip"); if (!b) return; cat = b.getAttribute("data-id"); renderChips(); renderGrid(); });
  $$("sort").addEventListener("change", function () { sort = this.value; renderGrid(); });
  $$("reset").addEventListener("click", function () { cat = "all"; q = ""; si.value = ""; sort = "featured"; $$("sort").value = "featured"; sug.hidden = true; renderChips(); renderGrid(); });
  document.addEventListener("favchange", function () { renderMine(); done(); });
  document.addEventListener("langchange", function () { if (sugItems.length || si.value) suggest(); });

  /* desktop hero: the showcase leans a little towards the mouse. Mouse only; off for "reduce motion" and when animation is switched off in Settings. */
  function heroTilt() {
    var hx = $$("hx"), box = document.querySelector(".hero-wrap");
    if (!hx || !box || !window.matchMedia) return;
    var mm = function (q) { return window.matchMedia(q).matches; };
    if (!mm("(hover:hover) and (pointer:fine)") || mm("(prefers-reduced-motion:reduce)") || document.documentElement.getAttribute("data-motion") === "off") return;
    var tx = 0, ty = 0, cx = 0, cy = 0, gx = "50%", gy = "28%", raf = 0, seen = true;
    function frame() {
      raf = 0; cx += (tx - cx) * 0.12; cy += (ty - cy) * 0.12;
      hx.style.setProperty("--px", cx.toFixed(3)); hx.style.setProperty("--py", cy.toFixed(3));
      hx.style.setProperty("--mx", gx); hx.style.setProperty("--my", gy);
      if (Math.abs(tx - cx) > 0.002 || Math.abs(ty - cy) > 0.002) raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf && seen && !document.hidden) raf = requestAnimationFrame(frame); }
    box.addEventListener("pointermove", function (e) {
      if (e.pointerType && e.pointerType !== "mouse") return;
      var r = hx.getBoundingClientRect(); if (!r.width) return;
      var nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = ((e.clientY - r.top) / r.height) * 2 - 1;
      tx = Math.max(-1, Math.min(1, nx)); ty = Math.max(-1, Math.min(1, ny));
      gx = Math.max(0, Math.min(100, (nx + 1) * 50)).toFixed(1) + "%"; gy = Math.max(0, Math.min(100, (ny + 1) * 50)).toFixed(1) + "%";
      kick();
    }, { passive: true });
    box.addEventListener("pointerleave", function () { tx = 0; ty = 0; kick(); });
    if (window.IntersectionObserver) new IntersectionObserver(function (en) { seen = en[0].isIntersecting; if (seen) kick(); }).observe(box);
  }

  stats(); visuals(); renderCats(); renderNew(); renderMine(); renderChips(); renderGrid();
  heroTilt();
  if (location.hash === "#tools" || location.hash === "#categories") setTimeout(function () { var el = document.querySelector(location.hash); if (el) el.scrollIntoView(); }, 50);
})();
