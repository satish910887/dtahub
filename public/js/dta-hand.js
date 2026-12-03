/* DTAhand: move a file from one tool to another (or in from the home page, the clipboard or the Android share menu)
   without uploading anything. The file is parked for a few minutes in this browser's own IndexedDB ("dta-hand");
   the next page takes it and removes it. The service worker writes the same record shape for the Android share target.
   Loaded on demand by tool.js and by the share page. */
(function (root) {
  "use strict";
  var DB = "dta-hand", ST = "files", TTL = 30 * 60 * 1000;
  var D = root.DTA, C = root.DTAcore, doc = root.document;
  function L(a, b) { return C.i18n.L(a, b); }
  function esc(s) { return D.esc(s); }

  /* ---------------- parking place ---------------- */
  function open() {
    return new Promise(function (ok, no) {
      var r = root.indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(ST, { keyPath: "id", autoIncrement: true }); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
    });
  }
  function finish(tx) { return new Promise(function (ok, no) { tx.oncomplete = function () { ok(); }; tx.onerror = tx.onabort = function () { no(tx.error); }; }); }
  /* park files, replacing whatever was parked before */
  function put(files, src) {
    return open().then(function (d) {
      var tx = d.transaction(ST, "readwrite"), s = tx.objectStore(ST), t = Date.now();
      s.clear();
      for (var i = 0; i < files.length; i++) s.add({ t: t, src: src || "", name: files[i].name || "file", type: files[i].type || "", blob: files[i] });
      return finish(tx).then(function () { d.close(); return files.length; });
    });
  }
  /* parked files younger than TTL as File objects; remove = true also empties the parking place */
  function read(remove) {
    return open().then(function (d) {
      var tx = d.transaction(ST, "readwrite"), s = tx.objectStore(ST), rows = [], q = s.getAll();
      q.onsuccess = function () { rows = q.result || []; if (remove) s.clear(); };
      return finish(tx).then(function () {
        d.close(); var now = Date.now();
        return rows.filter(function (r) { return now - r.t < TTL && r.blob; }).map(function (r) { return new root.File([r.blob], r.name, { type: r.type || r.blob.type || "" }); });
      });
    });
  }

  /* ---------------- what a file is ---------------- */
  function kindOf(f) {
    var t = String(f && f.type || "").toLowerCase(), n = String(f && f.name || "").toLowerCase();
    if (t.indexOf("image/") === 0 || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/.test(n)) return "img";
    if (t === "application/pdf" || /\.pdf$/.test(n)) return "pdf";
    return "";
  }
  /* "img", "pdf", "mixed" (both) or "" (something else, or nothing) */
  function kindOfAll(files) {
    var k = "";
    for (var i = 0; i < files.length; i++) { var x = kindOf(files[i]); if (!x) return ""; if (k && k !== x) return "mixed"; k = x; }
    return k;
  }
  function here() { var m = /^\/tools\/([a-z0-9-]+)/.exec(root.location.pathname); return m ? m[1] : ""; }
  function toFile(blob, name) { return blob instanceof root.File ? blob : new root.File([blob], name, { type: blob.type || "" }); }

  /* ---------------- put files into this page's main file box, like a drop would ---------------- */
  /* does this file box take this file? accept = ".csv,.json", "image/*", "application/pdf" ...; no accept = anything */
  function takes(inp, f) {
    var acc = (inp.getAttribute("accept") || "").toLowerCase(); if (!acc) return true;
    var n = String(f.name || "").toLowerCase(), t = String(f.type || "").toLowerCase(), k = kindOf(f), tk = acc.split(",");
    for (var i = 0; i < tk.length; i++) {
      var a = tk[i].trim(); if (!a) continue;
      if (a.charAt(0) === ".") { if (n.slice(-a.length) === a) return true; }
      else if (a.slice(-2) === "/*") { if (t.indexOf(a.slice(0, -1)) === 0 || (a === "image/*" && k === "img")) return true; }
      else if (a === t || (a === "application/pdf" && k === "pdf")) return true;
    }
    return false;
  }
  function boxes() {
    return Array.prototype.filter.call(doc.querySelectorAll('.drop input[type="file"]'), function (inp) { return !inp.disabled && !inp.hasAttribute("capture"); });
  }
  function primaryInput(files) {
    var list = boxes();
    for (var i = 0; i < list.length; i++) if (files.every(function (f) { return takes(list[i], f); })) return list[i];
    return null;
  }
  function load(files, src) {
    files = Array.prototype.slice.call(files);
    var inp = primaryInput(files); if (!inp) return false;
    var use = inp.multiple ? files : files.slice(0, 1);
    try {
      var dt = new root.DataTransfer(); use.forEach(function (f) { dt.items.add(f); });
      inp.files = dt.files; inp.dispatchEvent(new root.Event("change", { bubbles: true }));
    } catch (e) { return false; }
    var what = use.length > 1 ? use.length + " " + L("files", "फाइलें") : use[0].name;
    C.ui.toast((src === "paste" ? L("Pasted ", "पेस्ट हुआ: ") : L("Opened ", "खुल गई: ")) + what + (use.length < files.length ? " " + L("(this tool takes one file, so the first was used)", "(यह टूल एक फाइल लेता है, इसलिए पहली ली गई)") : ""));
    return true;
  }
  function route(files, src) {
    files = Array.prototype.slice.call(files); if (!files.length) return;
    if (load(files, src)) return;
    /* a page with its own file box that does not take this kind of file (a CSV tool given a Word file): say so, as the box itself would */
    if (!kindOfAll(files) && boxes().length) return C.ui.toast(L("This tool cannot open that kind of file: ", "यह टूल इस तरह की फाइल नहीं खोल सकता: ") + files[0].name, "err");
    chooser(files, { src: src, except: here() });
  }
  /* on a tool page opened with ?from=hand: take the parked files and load them */
  function receive() {
    return read(true).then(function (files) {
      try { root.history.replaceState(null, "", root.location.pathname + root.location.hash); } catch (e) { /* the address stays as it is */ }
      if (!files.length) return;
      if (!load(files, "hand")) chooser(files, { src: "hand", except: here() });
    }).catch(function () { /* nothing parked, or storage is blocked: the person just picks the file again */ });
  }

  /* ---------------- "what do you want to do with this file?" ---------------- */
  var openBox = null;
  function go(href, files, src, row) {
    if (row) { row.classList.add("busy"); row.setAttribute("aria-busy", "true"); }
    put(files, src).then(function () { root.location.href = href; }, function () {
      C.ui.toast(L("That file is too big to pass along. Choose it again in the next tool.", "यह फाइल आगे भेजने के लिए बहुत बड़ी है। अगले टूल में दोबारा चुनें।"), "err");
      setTimeout(function () { root.location.href = href.replace(/\?.*$/, ""); }, 1500);
    });
  }
  function chooser(files, o) {
    o = o || {}; files = Array.prototype.slice.call(files); if (!files.length) return;
    var kind = kindOfAll(files), many = files.length > 1, lang = C.i18n.lang();
    var ids = kind === "img" || kind === "pdf" ? D.handoffTools(kind, many, o.except) : [];
    var total = files.reduce(function (n, f) { return n + (f.size || 0); }, 0);
    var sub = many ? files.length + " " + L("files", "फाइलें") + " · " + C.files.sizeOf(total) : files[0].name + " · " + C.files.sizeOf(files[0].size);
    var body = "";
    if (ids.length) {
      body = '<div class="hand-list" role="list">' + ids.map(function (id) {
        var t = D.tool(id), h = D.HINT[id] || ["", ""];
        return '<a class="hand-row" role="listitem" href="' + D.toolUrl(t) + '?from=hand" data-id="' + id + '"><span class="ico" style="--h:' + (D.cat(t.cat).hue || 45) + '">' + D.icon(id, 22) + '</span><span class="hand-t"><b>' + esc(t[lang]) + "</b><small>" + esc(h[lang === "hi" ? 1 : 0]) + '</small></span><span class="hand-go" aria-hidden="true">→</span></a>';
      }).join("") + "</div>";
    } else if (kind === "mixed") {
      var ni = files.filter(function (f) { return kindOf(f) === "img"; }).length, np = files.length - ni;
      body = '<p class="hand-msg">' + esc(L("These are photos and PDFs together. A tool takes one kind at a time. Which do you want to use?", "ये फोटो और PDF साथ हैं। एक टूल एक बार में एक ही तरह की फाइल लेता है। कौन सी इस्तेमाल करनी है?")) + '</p><div class="hand-pick"><button class="btn" type="button" data-only="img">' + esc(L("Only the photos", "सिर्फ फोटो")) + " (" + ni + ')</button><button class="btn" type="button" data-only="pdf">' + esc(L("Only the PDFs", "सिर्फ PDF")) + " (" + np + ")</button></div>";
    } else if (kind === "img" || kind === "pdf") {
      body = '<p class="hand-msg">' + esc(L("No tool here takes several files of this kind at once. Choose a single file to see the tools.", "यहां इस तरह की कई फाइलें एक साथ लेने वाला टूल नहीं है। टूल देखने के लिए एक ही फाइल चुनें।")) + "</p>";
    } else {
      body = '<p class="hand-msg">' + esc(L("DTAhub opens photos and PDFs from here. For other files, open a tool and choose the file there.", "यहां से DTAhub फोटो और PDF खोलता है। दूसरी फाइलों के लिए कोई टूल खोलकर वहीं फाइल चुनें।")) + '</p><p><a class="btn" href="/tools/">' + esc(L("Browse all tools", "सभी टूल्स देखें")) + "</a></p>";
    }
    var inner = '<div class="hand-h"><div><h2 id="handT">' + esc(L("What do you want to do?", "आप क्या करना चाहते हैं?")) + '</h2><p class="hand-sub">' + esc(sub) + "</p></div>" + (o.into ? "" : '<button type="button" class="hand-x" aria-label="' + esc(L("Close", "बंद करें")) + '">×</button>') + "</div>" + body +
      '<p class="hand-note">' + esc(L("The file stays on this device. Nothing is uploaded.", "फाइल इसी डिवाइस पर रहती है। कुछ भी अपलोड नहीं होता।")) + "</p>";
    var box, bg, back = doc.activeElement;
    function onKey(e) { /* while the dialog is open, Esc closes it and Tab stays inside it, wherever the focus happens to be */
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key !== "Tab") return;
      var f = box.querySelectorAll("a[href],button:not([disabled])"); if (!f.length) return;
      var a = f[0], z = f[f.length - 1], cur = doc.activeElement;
      if (!box.contains(cur)) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
      else if (e.shiftKey && cur === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && cur === z) { e.preventDefault(); a.focus(); }
    }
    function close() {
      if (!bg) return; doc.removeEventListener("keydown", onKey, true);
      bg.classList.remove("open"); var b = bg; bg = null; openBox = null; setTimeout(function () { b.remove(); }, 250);
      if (back && back.focus) try { back.focus(); } catch (e) { /* element is gone */ }
    }
    if (o.into) { box = o.into; box.innerHTML = inner; }
    else {
      if (openBox) openBox();
      bg = doc.createElement("div"); bg.className = "pal-bg hand-bg"; bg.innerHTML = '<div class="pal hand" role="dialog" aria-modal="true" aria-labelledby="handT">' + inner + "</div>";
      doc.body.appendChild(bg); box = bg.firstChild; openBox = close;
      requestAnimationFrame(function () { if (!bg) return; bg.classList.add("open"); setTimeout(function () { var f = bg && (box.querySelector(".hand-row,[data-only]") || box.querySelector("a,button")); if (f) f.focus(); }, 60); }); /* focus once the fade-in has made it visible */
      bg.addEventListener("mousedown", function (e) { if (e.target === bg) close(); });
      doc.addEventListener("keydown", onKey, true);
      var x = box.querySelector(".hand-x"); if (x) x.addEventListener("click", close);
    }
    if (box.handClick) box.removeEventListener("click", box.handClick);
    box.handClick = function (e) {
      var a = e.target.closest && e.target.closest("a.hand-row");
      if (a) { e.preventDefault(); go(a.getAttribute("href"), files, o.src || "chooser", a); return; }
      var only = e.target.closest && e.target.closest("[data-only]");
      if (only) { var k = only.getAttribute("data-only"); close(); chooser(files.filter(function (f) { return kindOf(f) === k; }), o); }
    };
    box.addEventListener("click", box.handClick);
  }

  /* ---------------- after a download: "use this in another tool?" ---------------- */
  var pend = [], pt = 0, offerEl = null;
  function dismissOffer() { if (offerEl) { offerEl.remove(); offerEl = null; } }
  function offer(blob, name) {
    var f = toFile(blob, name); if (!kindOf(f)) return;
    pend.push(f); if (pend.length > 12) pend.shift();
    clearTimeout(pt);
    pt = setTimeout(function () {
      var files = pend.splice(0), k = kindOfAll(files); if (k !== "img" && k !== "pdf") files = files.slice(-1), k = kindOf(files[0]);
      if (!D.handoffTools(k, files.length > 1, here()).length) return;
      dismissOffer();
      var c = doc.querySelector(".toasts"); if (!c) { c = doc.createElement("div"); c.className = "toasts"; c.setAttribute("aria-live", "polite"); doc.body.appendChild(c); }
      var t = doc.createElement("div"); t.className = "toast hand-offer";
      t.innerHTML = "<span>" + esc(files.length > 1 ? L("Use these files in another tool?", "इन फाइलों को किसी और टूल में इस्तेमाल करें?") : L("Use this file in another tool?", "इस फाइल को किसी और टूल में इस्तेमाल करें?")) + '</span><button type="button" class="btn gold">' + esc(L("Choose tool", "टूल चुनें")) + '</button><button type="button" class="hand-x" aria-label="' + esc(L("Close", "बंद करें")) + '">×</button>';
      c.appendChild(t); offerEl = t;
      t.querySelector(".btn").addEventListener("click", function () { dismissOffer(); chooser(files, { src: "output", except: here() }); });
      t.querySelector(".hand-x").addEventListener("click", dismissOffer);
      setTimeout(function () { if (offerEl === t) dismissOffer(); }, 15000);
    }, 700);
  }

  root.DTAhand = { takes: takes, kindOf: kindOf, kindOfAll: kindOfAll, put: put, take: function () { return read(true); }, peek: function () { return read(false); }, chooser: chooser, offer: offer, load: load, route: route, receive: receive };
})(typeof self !== "undefined" ? self : this);
