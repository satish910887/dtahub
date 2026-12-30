#!/usr/bin/env node
/* DTAhub build: keeps every page consistent from the central registry (public/js/tools-data.js).
   Safe to run many times: injected parts live between <!--DTA:NAME--> markers and are replaced in place.
   Usage:  node scripts/build.mjs            (site = address in tools-data.js)
           SITE_URL=https://dtahub.com node scripts/build.mjs   (after you buy a domain)           */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import cp from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PUB = path.join(ROOT, "public");
const D = require(path.join(PUB, "js/tools-data.js"));
const SITE = (process.env.SITE_URL || D.SITE).replace(/\/+$/, "");
const YEAR = new Date().getFullYear();
const e = D.esc;
const bi = (en, hi, tag = "span", attrs = "") => `<${tag}${attrs} data-en="${e(en)}" data-hi="${e(hi)}">${e(en)}</${tag}>`;
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const clean = (p) => p.replace(/index\.html$/, "").replace(/\.html$/, "");
const abs = (p) => SITE + clean(p);

const mark = (n, c) => `<!--DTA:${n}-->${c}<!--/DTA:${n}-->`;
function block(html, name, content, place) {
  const re = new RegExp(`<!--DTA:${name}-->[\\s\\S]*?<!--/DTA:${name}-->`);
  const m = mark(name, content);
  return re.test(html) ? html.replace(re, () => m) : place(html, m);
}
const lastMain = /<\/main>(?![\s\S]*<\/main>)/;

const logo = (s = 32) => `<svg width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="t${s}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#63a4ff"/><stop offset=".5" stop-color="#2f5bea"/><stop offset="1" stop-color="#5a3df0"/></linearGradient><linearGradient id="h${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><linearGradient id="s${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".6" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#9ad7ff" stop-opacity=".35"/></linearGradient><linearGradient id="d${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d3e1ff"/></linearGradient><linearGradient id="n${s}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#3b82f6"/></linearGradient><clipPath id="c${s}"><rect x="2" y="2" width="60" height="60" rx="16"/></clipPath></defs><g class="lg-t"><rect x="2" y="2" width="60" height="60" rx="16" fill="url(#t${s})"/><g clip-path="url(#c${s})"><rect x="2" y="2" width="60" height="30" fill="url(#h${s})"/><circle cx="58" cy="64" r="27" fill="#22d3ee" opacity=".2"/><circle cx="6" cy="2" r="22" fill="#fff" opacity=".07"/></g><rect x="2.6" y="2.6" width="58.8" height="58.8" rx="15.4" fill="none" stroke="url(#s${s})" stroke-width="1.3"/></g><g clip-path="url(#c${s})"><g transform="rotate(24 32 32)"><rect class="lg-sh" x="-6" y="-14" width="14" height="92" fill="#fff" opacity=".38"/></g></g><g class="lg-d"><path fill-rule="evenodd" fill="#0e1f7a" opacity=".3" transform="translate(0 1.8)" d="M18 15h14a17 17 0 0 1 0 34H18zM26.500 23v18H32a9 9 0 0 0 0-18z"/><path fill-rule="evenodd" fill="url(#d${s})" d="M18 15h14a17 17 0 0 1 0 34H18zM26.500 23v18H32a9 9 0 0 0 0-18z"/></g><circle class="lg-n" cx="32.500" cy="32" r="3.600" fill="url(#n${s})"/><path class="lg-s" fill="#bff6ff" d="M48 11.500l1.500 4 4 1.500-4 1.500-1.500 4-1.500-4-4-1.500 4-1.500z"/></svg>`;

/* ---------- shared chrome ---------- */
function header() {
  const cats = D.CATS.map((c) => `<a href="${D.catUrl(c)}">${D.icon(c.icon, 20)}${bi(c.en, c.hi)}</a>`).join("");
  return `<a class="skip" href="#main">${bi("Skip to content", "मुख्य सामग्री पर जाएं")}</a>
<header class="nav">
 <a class="logo" href="/" aria-label="DTAhub – Your Everyday Digital Toolkit">${logo(32)}<span>DTA<b>hub</b></span></a>
 <nav class="links" aria-label="Main"><a href="/tools/">${bi("Tools", "टूल्स")}</a><div class="dd"><a href="/#categories" aria-haspopup="true">${bi("Categories", "श्रेणियां")}<svg class="ddc" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></a><div class="ddp">${cats}</div></div><a href="/blog/">${bi("Guides", "गाइड्स")}</a><a href="/contact.html">${bi("Contact", "संपर्क")}</a></nav>
 <div class="actions">
  <button class="kbd-btn" type="button" data-open-palette>${D.icon("search", 18)}${bi("Search tools…", "टूल खोजें…")}<kbd>Ctrl K</kbd></button>
  <button class="icon-btn s-btn" type="button" data-open-palette aria-label="Search">${D.icon("search", 19)}</button>
  <button class="icon-btn" id="langBtn" type="button" aria-label="हि – switch to Hindi">हि</button>
  <button class="icon-btn" id="themeBtn" type="button" aria-label="Theme">${D.icon("sun", 19)}</button>
  <button class="icon-btn menu-btn" id="menuBtn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="mnav">${D.icon("menu", 20)}</button>
 </div>
</header>
<div class="mscrim" id="mscrim"></div>
<nav class="mnav" id="mnav" aria-label="More">
 <a href="/">${D.icon("bolt", 20)}${bi("Home", "होम")}</a>
 <a href="/tools/">${D.icon("search", 20)}${bi("All tools", "सभी टूल्स")}</a>
 <a href="/blog/">${D.icon("text", 20)}${bi("Guides", "गाइड्स")}</a>
 <a href="/about.html">${D.icon("shield", 20)}${bi("About", "हमारे बारे में")}</a>
 <a href="/contact.html">${D.icon("plus", 20)}${bi("Contact and requests", "संपर्क और मांग")}</a>
 <a href="/settings.html">${D.icon("settings", 20)}${bi("Settings", "सेटिंग्स")}</a>
 <div class="sep"></div><small>${bi("Categories", "श्रेणियां")}</small><div class="mcats">${cats}</div>
 <div class="sep"></div><a href="#" data-install hidden>${D.icon("download", 20)}${bi("Install app", "ऐप इंस्टॉल करें")}</a>
</nav>
<nav class="bnav" aria-label="Quick">
 <a href="/" data-b="home">${D.icon("bolt", 22)}${bi("Home", "होम")}</a>
 <a href="/tools/" data-b="tools">${D.icon("calc", 22)}${bi("Tools", "टूल्स")}</a>
 <button type="button" data-open-palette>${D.icon("search", 22)}${bi("Search", "खोजें")}</button>
 <a href="/blog/" data-b="blog">${D.icon("text", 22)}${bi("Guides", "गाइड्स")}</a>
 <button type="button" id="moreBtn" aria-haspopup="true" aria-expanded="false" aria-controls="mnav">${D.icon("menu", 22)}${bi("More", "और")}</button>
</nav>`;
}

function footer() {
  const li = (h, i) => `<li><a href="${h}">${i}</a></li>`;
  return `<footer class="foot"><div class="foot-in">
 <div><a class="logo" href="/">${logo(28)}<span>DTA<b>hub</b></span></a><p class="blurb">${bi("DTAhub – Your Everyday Digital Toolkit. Free tools that run privately in your browser.", "DTAhub – आपका रोज़ का डिजिटल टूलकिट। मुफ्त टूल्स जो आपके ब्राउज़र में प्राइवेट तरीके से चलते हैं।")}</p><p><button class="btn" type="button" data-install hidden>${D.icon("download", 18)}${bi("Install app", "ऐप इंस्टॉल करें")}</button></p></div>
 <div><div class="fh">${bi("Categories", "श्रेणियां")}</div><ul>${li("/tools/", bi("All tools", "सभी टूल्स"))}${D.CATS.map((c) => li(D.catUrl(c), bi(c.en, c.hi))).join("")}</ul></div>
 <div><div class="fh">${bi("Company", "कंपनी")}</div><ul>${li("/blog/", bi("Guides", "गाइड्स"))}${li("/about.html", bi("About", "हमारे बारे में"))}${li("/contact.html", bi("Contact", "संपर्क"))}${li("/contact.html#request", bi("Request a tool", "टूल मांगें"))}${li("/settings.html", bi("Settings", "सेटिंग्स"))}${li("/privacy.html", bi("Privacy Policy", "प्राइवेसी पॉलिसी"))}${li("/terms.html", bi("Terms", "शर्तें"))}</ul></div>
 <details class="fd" open><summary class="fh">${bi("All tools", "सभी टूल्स")} <span class="fdn">${D.TOOLS.length}</span></summary><ul class="two">${D.TOOLS.map((t) => li(D.toolUrl(t), bi(t.en, t.hi))).join("")}</ul></details>
</div><div class="foot-bot"><span>© ${YEAR} DTAhub</span><span>${bi("Made with care in India.", "भारत में प्यार से बनाया गया।")}</span></div></footer>`;
}

function crumbs(items) {
  const lis = items.map((it, i) => (i === items.length - 1 ? `<li aria-current="page">${bi(it.en, it.hi)}</li>` : `<li><a href="${it.url}">${bi(it.en, it.hi)}</a></li>`)).join("");
  return `<nav aria-label="Breadcrumb"><ol class="crumbs">${lis}</ol></nav>`;
}
const crumbLD = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.en, item: abs(it.url || it.path || "/") })) });

function headBlock(m) {
  const url = abs(m.path);
  return `<title>${e(m.title)}</title>
<meta name="description" content="${e(m.desc)}">
<link rel="preload" href="/fonts/space-grotesk-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>
${m.noindex ? '<meta name="robots" content="noindex">' : `<meta name="robots" content="index, follow, max-image-preview:large">\n<link rel="canonical" href="${url}">`}
<meta property="og:type" content="website"><meta property="og:site_name" content="DTAhub"><meta property="og:locale" content="en_IN">
<meta property="og:title" content="${e(m.title)}"><meta property="og:description" content="${e(m.desc)}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${e(m.title)}"><meta name="twitter:description" content="${e(m.desc)}"><meta name="twitter:image" content="${SITE}/og.png">
<meta name="theme-color" content="#f4f7fe">
<meta name="google-site-verification" content="pVzOBFgeCkMA5nz0v4wBgB06biWAj7AIt9ABl4Ha6D4">
<link rel="icon" href="/favicon-v2.svg" type="image/svg+xml"><link rel="icon" href="/icons/dta2-192.png" sizes="192x192" type="image/png"><link rel="apple-touch-icon" href="/icons/dta2-180.png"><script>try{sessionStorage.getItem("dta_lg")?document.documentElement.classList.add("lg-seen"):sessionStorage.setItem("dta_lg","1")}catch(e){}</script><link rel="manifest" href="/manifest.webmanifest">
<script>try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);var ac=localStorage.getItem("accent");if(ac==="emerald"||ac==="rose")document.documentElement.setAttribute("data-accent",ac);if(localStorage.getItem("lang")==="hi")document.documentElement.lang="hi";if(localStorage.getItem("motion")==="off")document.documentElement.setAttribute("data-motion","off")}catch(e){}try{var pz=parseFloat(localStorage.getItem("dta_pz"));if(pz>=.8&&pz<=2){var pw=document.documentElement.clientWidth||innerWidth;document.documentElement.style.setProperty("--pz",String(Math.min(pz,pw<440?1.5:pw<720?1.75:2)))}}catch(e){}</script>
<noscript><style>.reveal{opacity:1!important;transform:none!important}</style></noscript>
${(m.jsonld || []).map(ld).join("\n")}`;
}

/* ---------- page processor ---------- */
function processPage(file, m, parts = {}) {
  let h = fs.readFileSync(file, "utf8");
  h = h.replace(/<title>[\s\S]*?<\/title>\s*/, "").replace(/<meta name="description"[^>]*>\s*/, "");
  h = block(h, "META", headBlock(m), (s, x) => s.replace("</head>", () => x + "\n</head>"));
  h = h.replace(/<body[^>]*>/, () => `<body data-page="${m.type}"${m.toolId ? ` data-tool="${m.toolId}"` : ""}${NOPZ.has(m.toolId) ? ' data-pz="0"' : ""}>`);
  h = block(h, "NAV", header(), (s, x) => s.replace(/<body[^>]*>/, (b) => b + "\n" + x));
  h = h.replace(/<main(?![^>]*\bid=)/, '<main id="main"');
  h = h.replace(/<b data-n="(tools|cats)">\d+<\/b>/g, (_, k) => `<b data-n="${k}">${k === "tools" ? D.TOOLS.length : D.CATS.length}</b>`);
  if (parts.crumbs) h = block(h, "CRUMBS", crumbs(parts.crumbs), (s, x) => (/<a class="back"/.test(s) ? s.replace(/<a class="back"[^>]*>[\s\S]*?<\/a>/, () => x) : s.replace(/(<main[^>]*>)/, (y) => y + "\n" + x)));
  if (parts.actions) h = block(h, "ACTIONS", parts.actions, (s, x) => s.replace(/(<p class="lead"[^>]*>[\s\S]*?<\/p>)/, (y) => y + "\n" + x));
  if (parts.extra) h = block(h, "EXTRA", parts.extra, (s, x) => s.replace(lastMain, () => x + "\n</main>"));
  h = block(h, "FOOT", footer(), (s, x) => s.replace(lastMain, () => "</main>\n" + x));
  h = h.replace(/<script src="\/js\/tools-data\.js"><\/script>\s*/g, "").replace('<script src="/js/tool.js"></script>', () => '<script src="/js/tools-data.js"></script>\n<script src="/js/tool.js"></script>');
  if (/src="\/js\/tool\.js"/.test(h) && !h.includes('src="/js/dta-core.js"')) h = h.replace(/<script( defer)? src="\/js\/tools-data\.js"><\/script>|<script( defer)? src="\/js\/tool\.js"><\/script>/, (m) => `<script${m.includes(" defer") ? " defer" : ""} src="/js/dta-core.js"></script>\n` + m);
  if (parts.actions && /src="\/js\/tool\.js"/.test(h) && !h.includes('/js/dta-zoom.js')) h = h.replace(/<script( defer)? src="\/js\/tool\.js"><\/script>/, (m0, d) => m0 + `\n<script${d || ""} src="/js/dta-zoom.js"></script>`);
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== h) fs.writeFileSync(file, h);
}

/* ---------- tool pages ---------- */
function descFor(t) {
  const first = t.about.en.split(/(?<=\.)\s+/)[0];
  const d = (first + " Free, private, no sign-up.").length <= 158 ? first + " Free, private, no sign-up." : first;
  return d.length > 160 ? d.slice(0, 157) + "…" : d;
}
const PRIV = {
  file: ["Your files are processed on your device and never uploaded. Limits: 30 MB per image, 50 MB per PDF.", "आपकी फाइलें आपके डिवाइस पर प्रोसेस होती हैं, अपलोड नहीं होतीं। सीमा: हर इमेज 30 MB, हर PDF 50 MB।"],
  fileBig: ["Your files are processed on your device and never uploaded. Big files are handled in small pieces, so the limit is your device's memory (roughly up to 400 MB per photo and 2 GB per PDF on a computer, less on an older phone).", "आपकी फाइलें आपके डिवाइस पर प्रोसेस होती हैं, अपलोड नहीं होतीं। बड़ी फाइलें छोटे हिस्सों में चलती हैं, इसलिए सीमा आपके डिवाइस की मेमोरी पर निर्भर है (कंप्यूटर पर लगभग 400 MB तक की फोटो और 2 GB तक की PDF, पुराने फोन पर कम)।"],
  text: ["Your text stays in your browser. Nothing is stored or sent anywhere.", "आपका टेक्स्ट आपके ब्राउज़र में ही रहता है। कुछ भी सेव या कहीं भेजा नहीं जाता।"],
  builder: ["Your details are saved only on this device while you type. Nothing is uploaded. Use Export to keep a backup file.", "आपकी जानकारी टाइप करते समय सिर्फ इसी डिवाइस पर सेव होती है। कुछ भी अपलोड नहीं होता। बैकअप के लिए Export इस्तेमाल करें।"],
  doc: ["Your details are saved only on this device while you type. Nothing is uploaded.", "आपकी जानकारी टाइप करते समय सिर्फ इसी डिवाइस पर सेव होती है। कुछ भी अपलोड नहीं होता।"],
  gen: ["Everything runs in your browser. Nothing you enter is stored or sent.", "सब कुछ आपके ब्राउज़र में चलता है। आप जो डालते हैं वो सेव या भेजा नहीं जाता।"],
  calc: ["Calculations run in your browser. Nothing you enter is stored or sent.", "हिसाब आपके ब्राउज़र में होता है। आप जो डालते हैं वो सेव या भेजा नहीं जाता।"]
};
/* tools that have their own zoom on the picture or the PDF pages (a page zoom would fight with their touch handling) */
const NOPZ = new Set(["image-editor", "pdf-fill", "doc-scanner", "pdf-organize"]);
function zoomGroup(t) {
  if (NOPZ.has(t.id)) return "";
  return `<div class="pzg" role="group" data-label-en="Page zoom" data-label-hi="पेज ज़ूम" aria-label="Page zoom"><span class="pzl" aria-hidden="true">${bi("Zoom", "ज़ूम")}</span><button class="btn pzb" type="button" data-pzb="-1" data-label-en="Zoom out" data-label-hi="ज़ूम घटाएं" aria-label="Zoom out">\u2212</button><button class="btn pzv" type="button" data-pzb="0" data-pzv data-label-en="Back to 100 percent" data-label-hi="100 प्रतिशत पर वापस" aria-label="Back to 100 percent">100%</button><button class="btn pzb" type="button" data-pzb="1" data-label-en="Zoom in" data-label-hi="ज़ूम बढ़ाएं" aria-label="Zoom in">+</button></div>`;
}
function toolActions(t) {
  return `<div class="tool-acts">
 <button class="btn" type="button" data-fav="${t.id}" aria-pressed="false">${D.icon("star", 18)}<span class="n" data-en="Save" data-hi="सेव करें">Save</span><span class="y" data-en="Saved" data-hi="सेव हो गया">Saved</span></button>
 <button class="btn" type="button" data-share>${D.icon("share", 18)}${bi("Share", "शेयर")}</button>
 ${t.noReset ? "" : `<button class="btn" type="button" data-reset>${bi("Reset", "रीसेट")}</button>`}
${zoomGroup(t)}
</div>`;
}
function toolExtra(t) {
  const steps = D.KINDS[t.kind], p = t.big ? PRIV.fileBig : PRIV[t.kind];
  const rel = (t.related || []).map(D.tool).filter(Boolean).map((r) => D.cardHTML(r)).join("");
  const sib = D.TOOLS.filter((x) => x.cat === t.cat), ix = sib.findIndex((x) => x.id === t.id), pv = sib[ix - 1], nx = sib[ix + 1];
  const pn = pv || nx ? `<nav class="pn" aria-label="${"More in this category"}">${pv ? `<a rel="prev" href="${D.toolUrl(pv)}"><small>${bi("Previous tool", "पिछला टूल")}</small><b>${bi(pv.en, pv.hi)}</b></a>` : "<span></span>"}${nx ? `<a rel="next" href="${D.toolUrl(nx)}"><small>${bi("Next tool", "अगला टूल")}</small><b>${bi(nx.en, nx.hi)}</b></a>` : "<span></span>"}</nav>` : "";
  return `<aside class="privacy-note">${D.icon("shield", 20)}${bi(p[0], p[1], "p")}</aside>
<section class="seo-about">
 ${bi("About " + t.en, t.hi + " के बारे में", "h2")}
 ${bi(t.about.en, t.about.hi, "p")}
 ${bi("How to use", "कैसे इस्तेमाल करें", "h2")}
 <ol>${steps.en.map((s, i) => bi(s, steps.hi[i], "li")).join("")}</ol>
 ${bi("Good to know", "काम की बात", "h2")}
 ${bi(t.tip.en, t.tip.hi, "p")}
 ${bi("Related tools", "मिलते-जुलते टूल्स", "h2")}
 <div class="grid sm">${rel}</div>
</section>${pn}`;
}
function buildTools() {
  for (const t of D.TOOLS) {
    const file = path.join(PUB, "tools", t.id + ".html");
    if (!fs.existsSync(file)) { console.error("MISSING page for tool:", t.id); process.exitCode = 1; continue; }
    const c = D.cat(t.cat), p = D.toolUrl(t);
    const cr = [{ en: "Home", hi: "होम", url: "/" }, { en: c.en, hi: c.hi, url: D.catUrl(c) }, { en: t.en, hi: t.hi, url: p }];
    const desc = descFor(t);
    processPage(file, {
      type: "tool", toolId: t.id, path: p, title: `${t.en} – Free Online Tool | DTAhub`, desc,
      jsonld: [{ "@context": "https://schema.org", "@type": "WebApplication", name: t.en, url: abs(p), description: desc, applicationCategory: "UtilitiesApplication", operatingSystem: "Any (web browser)", browserRequirements: "Requires JavaScript", inLanguage: ["en", "hi"], isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "INR" }, publisher: { "@type": "Organization", name: "DTAhub", url: SITE + "/" } }, crumbLD(cr)]
    }, { crumbs: cr, actions: toolActions(t), extra: toolExtra(t) });
  }
  const known = new Set([...D.TOOLS.map((t) => t.id + ".html"), "index.html"]);
  for (const f of fs.readdirSync(path.join(PUB, "tools"))) if (!known.has(f)) console.warn("WARNING: tools/" + f + " is not in the registry (not in sitemap/directory).");
}

/* ---------- category pages ---------- */
function toolsPage() {
  const dir = path.join(PUB, "tools"), file = path.join(dir, "index.html"), p = "/tools/";
  const cr = [{ en: "Home", hi: "होम", url: "/" }, { en: "All tools", hi: "सभी टूल्स", url: p }];
  const chip = (id, en, hi, n, on) => `<button type="button" class="chip${on ? " on" : ""}" data-cat="${id}" aria-pressed="${on ? "true" : "false"}">${bi(en, hi, "span")} <small>${n}</small></button>`;
  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><script>try{sessionStorage.getItem("dta_lg")?document.documentElement.classList.add("lg-seen"):sessionStorage.setItem("dta_lg","1")}catch(e){}</script><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/tool.css"></head>
<body><div class="bg-glow"></div>
<main id="main" class="wrap">
<div class="page-h"><!--DTA:CRUMBS--><!--/DTA:CRUMBS-->
 <h1>${bi("All tools", "सभी टूल्स")}</h1>
 ${bi("Every free DTAhub tool in one place. Search, pick a category, and open it. No sign-up needed.", "DTAhub के सारे मुफ्त टूल एक जगह। खोजें, श्रेणी चुनें और खोलें। साइन-अप की ज़रूरत नहीं।", "p", ' class="lead-l"')}
 <div class="cat-bar"><div class="field">${D.icon("search", 18)}<input id="tiQ" type="search" autocomplete="off" aria-label="Search all tools" data-ph-en="Search all ${D.TOOLS.length} tools…" data-ph-hi="सभी ${D.TOOLS.length} टूल्स में खोजें…" placeholder="Search all ${D.TOOLS.length} tools…"></div>
  <label class="sr" for="tiSort">Sort</label><select id="tiSort" class="sel"><option value="rec" data-en="Recommended" data-hi="सुझाए गए">Recommended</option><option value="az" data-en="A to Z" data-hi="A से Z">A to Z</option><option value="new" data-en="Newest" data-hi="सबसे नए">Newest</option></select></div>
 <div class="chips" id="tiChips" role="group" aria-label="Categories">${chip("all", "All", "सभी", D.TOOLS.length, true)}${D.CATS.map((c) => chip(c.id, c.short ? c.short.en : c.en, c.short ? c.short.hi : c.hi, D.TOOLS.filter((x) => x.cat === c.id).length, false)).join("")}</div>
 <p id="tiCount" class="count" aria-live="polite"></p>
</div>
<section class="sec"><h2 class="sr" data-en="All tools" data-hi="सभी टूल्स">All tools</h2><div id="tiGrid" class="grid">${D.TOOLS.map((t) => D.cardHTML(t)).join("")}</div>
 <div id="tiEmpty" class="empty" hidden><b data-en="No tool found" data-hi="कोई टूल नहीं मिला">No tool found</b><span data-en="Try a different word, or ask us to build it." data-hi="कोई और शब्द आज़माएं, या हमसे बनवाने को कहें।">Try a different word, or ask us to build it.</span><br><br><a class="btn gold" href="/contact.html#request" data-en="Request a tool" data-hi="टूल मांगें">Request a tool</a></div>
</section>
</main>
<script src="/js/tools-data.js"></script>
<script src="/js/tool.js"></script>
<script src="/js/pg/tools-index.js"></script>
</body></html>`;
  fs.writeFileSync(file, html);
  const items = D.TOOLS.map((t, i) => ({ "@type": "ListItem", position: i + 1, url: abs(D.toolUrl(t)), name: t.en }));
  processPage(file, {
    type: "category", path: p, title: "All Free Online Tools | DTAhub", desc: `Browse all ${D.TOOLS.length} free DTAhub tools for PDF, images, text, calculators, developers and careers. No sign-up, works in Hindi and English.`,
    jsonld: [{ "@context": "https://schema.org", "@type": "CollectionPage", name: "All tools", url: abs(p), mainEntity: { "@type": "ItemList", itemListElement: items } }, crumbLD(cr)]
  }, { crumbs: cr });
}
function catPage(c) {
  const tools = D.TOOLS.filter((t) => t.cat === c.id);
  const rel = (c.related || []).map(D.cat).filter(Boolean);
  const p = D.catUrl(c);
  const cr = [{ en: "Home", hi: "होम", url: "/" }, { en: c.en, hi: c.hi, url: p }];
  const dir = path.join(PUB, "category", c.id); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "index.html");
  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><script>try{sessionStorage.getItem("dta_lg")?document.documentElement.classList.add("lg-seen"):sessionStorage.setItem("dta_lg","1")}catch(e){}</script><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/tool.css"></head>
<body><div class="bg-glow"></div>
<main id="main" class="wrap">
<div class="page-h"><!--DTA:CRUMBS--><!--/DTA:CRUMBS-->
 <h1><span class="ico" style="display:inline-grid;vertical-align:middle;margin-right:10px">${D.icon(c.icon, 24)}</span>${bi(c.en, c.hi)}</h1>
 ${bi(c.intro.en, c.intro.hi, "p", ' class="lead-l"')}
 <nav class="catrow" aria-label="${"Categories"}">${D.CATS.map((x) => `<a href="${D.catUrl(x)}"${x.id === c.id ? ' aria-current="page"' : ""}>${D.icon(x.icon, 16)}${bi(x.short ? x.short.en : x.en, x.short ? x.short.hi : x.hi)}</a>`).join("")}</nav>
 <div class="cat-bar"><div class="field">${D.icon("search", 18)}<input id="catQ" type="search" autocomplete="off" aria-label="Search in ${e(c.en)}" data-ph-en="Search tools…" data-ph-hi="टूल खोजें…" placeholder="Search in ${e(c.en)}…"></div>
  <label class="sr" for="catSort">Sort</label><select id="catSort" class="sel"><option value="rec" data-en="Recommended" data-hi="सुझाए गए">Recommended</option><option value="az" data-en="A to Z" data-hi="A से Z">A to Z</option></select></div>
</div>
<section class="sec"><div class="sec-h"><div>${bi("All " + c.en, "सभी " + c.hi, "h2")}</div></div>
 <div id="allGrid" class="grid">${tools.map((t) => D.cardHTML(t)).join("")}</div>
 <div id="catEmpty" class="empty" hidden><b data-en="No tool found" data-hi="कोई टूल नहीं मिला">No tool found</b><a class="btn gold" href="/contact.html#request" data-en="Request a tool" data-hi="टूल मांगें">Request a tool</a></div>
</section>
<section class="seo-about"><h2>${bi("About " + c.en, c.hi + " के बारे में", "span")}</h2>${bi(c.body.en, c.body.hi, "p")}</section>
<section class="sec"><div class="sec-h"><div>${bi("Related categories", "मिलती-जुलती श्रेणियां", "h2")}</div></div><div class="cgrid">${rel.map(D.catCardHTML).join("")}</div></section>
<div class="cta-band reveal">${bi("Need a different tool?", "कोई और टूल चाहिए?", "h2")}${bi("Tell us what to build next.", "बताइए अगला क्या बनाएं।", "p")}<a class="btn gold" href="/contact.html#request" data-en="Request a tool" data-hi="टूल मांगें">Request a tool</a></div>
</main>
<script src="/js/tools-data.js"></script>
<script src="/js/tool.js"></script>
<script>(function(){var g=document.getElementById("allGrid"),q=document.getElementById("catQ"),s=document.getElementById("catSort"),em=document.getElementById("catEmpty"),orig=[].slice.call(g.children);
function run(){var v=q.value.trim().toLowerCase().split(/\\s+/).filter(Boolean),a=orig.slice(),n=0;
if(s.value==="az")a.sort(function(x,y){return x.querySelector("h3").textContent.localeCompare(y.querySelector("h3").textContent)});
a.forEach(function(c){var h=c.getAttribute("data-q"),ok=v.every(function(t){return h.indexOf(t)>-1});c.hidden=!ok;if(ok)n++;g.appendChild(c)});em.hidden=n>0}
q.addEventListener("input",run);s.addEventListener("change",run)})();</script>
</body></html>`;
  fs.writeFileSync(file, html);
  const items = tools.map((t, i) => ({ "@type": "ListItem", position: i + 1, url: abs(D.toolUrl(t)), name: t.en }));
  processPage(file, {
    type: "category", path: p, title: `${c.en} – Free Online Tools | DTAhub`, desc: c.intro.en,
    jsonld: [{ "@context": "https://schema.org", "@type": "CollectionPage", name: c.en, url: abs(p), description: c.intro.en, mainEntity: { "@type": "ItemList", itemListElement: items } }, crumbLD(cr)]
  }, { crumbs: cr });
}

/* ---------- home, static, blog, 404 ---------- */
const BLOG = {
  "emi-calculation-guide": { en: "How loan EMI is calculated, with an example", hi: "लोन की EMI कैसे निकलती है, उदाहरण के साथ", desc: "The EMI formula explained in simple steps, a worked example for a 5 lakh loan, and ways to reduce the interest you pay.", date: "2026-11-18" },
  "fd-vs-rd-guide": { en: "FD vs RD: which deposit suits you?", hi: "FD बनाम RD: आपके लिए कौन सा बेहतर?", desc: "The difference between a fixed deposit and a recurring deposit, how compounding changes the maturity value, and a worked FD example.", date: "2026-11-18" },
  "photo-size-for-forms-guide": { en: "How to reduce photo size for online forms (50 KB, 100 KB)", hi: "ऑनलाइन फॉर्म के लिए फोटो का साइज़ कैसे घटाएं (50 KB, 100 KB)", desc: "Meet the photo and signature size limits of online forms: resize to the required pixels or centimetres, then compress to the required KB.", date: "2026-11-18" },
  "hindi-typing-guide": { en: "How to type Hindi using English letters", hi: "अंग्रेज़ी अक्षरों से हिंदी कैसे टाइप करें", desc: "Type Hinglish in English letters and get Devanagari instantly. Learn the simple rules for matras, ट ड ण and anusvara.", date: "2026-11-18" },
  "qr-code-guide": { en: "How to make a QR code for a link, WiFi or UPI payment", hi: "लिंक, WiFi या UPI पेमेंट के लिए QR कोड कैसे बनाएं", desc: "Make a free QR code for a link, WiFi password, UPI payment, contact, WhatsApp or map location, and download it as PNG or SVG.", date: "2026-11-18" },
  "percentage-guide": { en: "Percentage made easy: increase, decrease and discount", hi: "प्रतिशत आसान भाषा में: बढ़ोतरी, कमी और डिस्काउंट", desc: "The four percentage formulas you need for discounts, marks, profit and price changes, with simple worked examples.", date: "2026-11-18" },
  "strong-password-guide": { en: "How to create a strong password you can remember", hi: "ऐसा मज़बूत पासवर्ड कैसे बनाएं जो याद रहे", desc: "Why length beats complexity, how a passphrase works, and simple habits that keep your accounts safe. Generate one free on your device.", date: "2026-11-18" },
  "ats-resume-guide": { en: "How to make an ATS-friendly resume for free", hi: "फ्री में ATS-फ्रेंडली रिज़्यूमे कैसे बनाएं", desc: "Simple rules for a resume that people and applicant tracking systems can both read, and how to build one free on your phone.", date: "2026-11-14" },
  "sip-returns-guide": { en: "How to estimate your SIP returns", hi: "अपने SIP रिटर्न का अनुमान कैसे लगाएं", desc: "How a SIP return estimate works, with the formula, a worked example and a free calculator.", date: "2026-11-14" },
  "gst-invoice-guide": { en: "What a GST invoice should contain and how to make one", hi: "GST इनवॉइस में क्या होना चाहिए और कैसे बनाएं", desc: "A simple checklist of what a GST tax invoice shows, and how to prepare one free with Invoice Maker.", date: "2026-11-14" },
  "land-area-units-guide": { en: "Acre, hectare, gaj and sq ft: land area units explained", hi: "एकड़, हेक्टेयर, गज और वर्ग फुट: ज़मीन की इकाइयां समझें", desc: "Convert acre, hectare, gaj, square feet and square metres with exact conversions and a free converter.", date: "2026-11-14" },
  "compress-image-guide": { en: "How to compress an image without losing quality", hi: "क्वालिटी खोए बिना इमेज कैसे छोटी करें", desc: "Step by step guide to compress photos for forms, WhatsApp and websites without visible quality loss.", date: "2026-11-13" },
  "merge-pdf-guide": { en: "How to merge PDF files on your phone", hi: "फोन पर PDF फाइलें कैसे जोड़ें", desc: "Step by step guide to combine several PDF files into one on your phone, free and private.", date: "2026-11-13" }
};
function buildPages() {
  const S = D.STATIC_PAGES, H = { en: "Home", hi: "होम", url: "/" };
  const faq = D.FAQ.map((f) => `<details><summary>${bi(f.q.en, f.q.hi)}</summary>${bi(f.a.en, f.a.hi, "p")}</details>`).join("");
  let idx = fs.readFileSync(path.join(PUB, "index.html"), "utf8");
  idx = block(idx, "FAQ", faq, (s, x) => s);
  fs.writeFileSync(path.join(PUB, "index.html"), idx);
  processPage(path.join(PUB, "index.html"), {
    type: "home", path: "/", title: S["/"].title, desc: S["/"].desc,
    jsonld: [
      { "@context": "https://schema.org", "@type": "WebSite", name: "DTAhub", url: SITE + "/", description: S["/"].desc, inLanguage: ["en", "hi"] },
      { "@context": "https://schema.org", "@type": "Organization", name: "DTAhub", url: SITE + "/", logo: SITE + "/icons/dta2-512.png" },
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: D.FAQ.map((f) => ({ "@type": "Question", name: f.q.en, acceptedAnswer: { "@type": "Answer", text: f.a.en } })) }
    ]
  });
  const st = [["contact.html", "/contact.html", { en: "Contact", hi: "संपर्क" }], ["privacy.html", "/privacy.html", { en: "Privacy Policy", hi: "प्राइवेसी पॉलिसी" }], ["terms.html", "/terms.html", { en: "Terms of Use", hi: "उपयोग की शर्तें" }], ["about.html", "/about.html", { en: "About", hi: "हमारे बारे में" }]];
  for (const [f, p, n] of st) { const cr = [H, { ...n, url: p }]; processPage(path.join(PUB, f), { type: "page", path: p, title: `${S[p].title} | DTAhub`, desc: S[p].desc, jsonld: [crumbLD(cr)] }, { crumbs: cr }); }
  processPage(path.join(PUB, "settings.html"), { type: "page", path: "/settings.html", noindex: true, title: "Settings | DTAhub", desc: S["/settings.html"].desc }, { crumbs: [H, { en: "Settings", hi: "सेटिंग्स", url: "/settings.html" }] });
  processPage(path.join(PUB, "share.html"), { type: "page", path: "/share.html", noindex: true, title: `${S["/share.html"].title} | DTAhub`, desc: S["/share.html"].desc }, { crumbs: [H, { en: "Open a file", hi: "फाइल खोलें", url: "/share.html" }] });
  const bcr = [H, { en: "Guides", hi: "गाइड्स", url: "/blog/" }];
  processPage(path.join(PUB, "blog/index.html"), { type: "page", path: "/blog/", title: `${S["/blog/"].title} | DTAhub`, desc: S["/blog/"].desc, jsonld: [crumbLD(bcr)] }, { crumbs: bcr });
  for (const [slug, b] of Object.entries(BLOG)) {
    const p = `/blog/${slug}.html`, cr = [H, { en: "Guides", hi: "गाइड्स", url: "/blog/" }, { en: b.en, hi: b.hi, url: p }];
    processPage(path.join(PUB, "blog", slug + ".html"), {
      type: "article", path: p, title: `${b.en} | DTAhub`, desc: b.desc,
      jsonld: [{ "@context": "https://schema.org", "@type": "Article", headline: b.en, description: b.desc, datePublished: b.date, dateModified: b.date, mainEntityOfPage: abs(p), author: { "@type": "Organization", name: "DTAhub" }, publisher: { "@type": "Organization", name: "DTAhub", logo: { "@type": "ImageObject", url: SITE + "/icons/dta2-512.png" } }, image: SITE + "/og.png" }, crumbLD(cr)]
    }, { crumbs: cr });
  }
  processPage(path.join(PUB, "404.html"), { type: "404", path: "/404", noindex: true, title: "Page not found | DTAhub", desc: "This page could not be found. Search DTAhub for the tool you need." });
}

/* ---------- sitemap, robots, manifest, headers, service worker ---------- */
function walk(dir, out = []) { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); fs.statSync(p).isDirectory() ? walk(p, out) : out.push(p); } return out; }
/* CSP: no inline scripts in the page body. Each one becomes a real file under /js/pg/ (category pages share files by content hash). */
function externalScript(f, code) {
  const rel = path.relative(PUB, f).replace(/\\/g, "/").replace(/\/index\.html$|\.html$/, "");
  const cat = rel.startsWith("category/"), base = cat ? "cat-" + crypto.createHash("sha1").update(code).digest("hex").slice(0, 8) : (rel || "index").replace(/\//g, "-");
  const n = (seen.get(f) || 0) + 1; seen.set(f, n);
  const name = cat || n === 1 ? base : base + "-" + n;
  fs.mkdirSync(path.join(PUB, "js", "pg"), { recursive: true });
  fs.writeFileSync(path.join(PUB, "js", "pg", name + ".js"), code.trim() + "\n");
  return '<script type="module" src="/js/pg/' + name + '.js"></script>';
}
const seen = new Map();
/* No <style> in the body either. Every one needs a hash in the CSP header, and Cloudflare silently ignores a header line over 2000 characters,
   which would drop the whole policy. So page styles live in /css/pg/ (identical blocks share one file, an existing file is never overwritten). */
function externalStyle(f, css) {
  const dir = path.join(PUB, "css", "pg"), body = css.trim() + "\n";
  const base = path.relative(PUB, f).replace(/\\/g, "/").replace(/\/index\.html$|\.html$/, "").replace(/^tools\//, "").replace(/\//g, "-") || "index";
  fs.mkdirSync(dir, { recursive: true });
  const same = fs.readdirSync(dir).find((n) => fs.readFileSync(path.join(dir, n), "utf8").replace(/^\/\*[\s\S]*?\*\/\n/, "") === body);
  let name = same ? same.slice(0, -4) : base;
  if (!same) { for (let k = 2; fs.existsSync(path.join(dir, name + ".css")); k++) name = base + "-" + k; fs.writeFileSync(path.join(dir, name + ".css"), body); }
  return '<link rel="stylesheet" href="/css/pg/' + name + '.css">';
}
/* speed: scripts after <body> no longer block the first paint (external ones get defer, inline ones become modules, which also wait for the page) */
/* Home hero on desktop: a glass "window" with six real tools and a few feature chips. Pre-rendered so it is in the HTML and takes its space from the first paint. */
function heroShow() {
  const e = D.esc, ids = ["pdf-merge", "image-compress", "resume-maker", "emi", "qr-code", "typing-helper"];
  const tile = (id) => {
    const t = D.tool(id), c = D.cat(t.cat);
    return `<a class="hx-tile" style="--h:${c.hue || 45}" href="${D.toolUrl(t)}" tabindex="-1"><span class="ico">${D.icon(t.id, 22)}</span><span class="hx-t"><b data-en="${e(t.en)}" data-hi="${e(t.hi)}">${e(t.en)}</b><small data-en="${e(t.den)}" data-hi="${e(t.dhi)}">${e(t.den)}</small></span></a>`;
  };
  const chip = (cls, icon, en, hi) => `<div class="hx-chip ${cls}">${D.icon(icon, 18)}<span data-en="${e(en)}" data-hi="${e(hi)}">${e(en)}</span></div>`;
  return `<div class="hx" id="hx"><i class="hx-halo"></i>` +
    `<div class="hx-win"><div class="hx-bar"><b>DTAhub</b></div>` +
    `<button type="button" class="hx-find" data-open-palette tabindex="-1">${D.icon("search", 18)}<span data-en="Search pdf, emi, qr…" data-hi="खोजें: pdf, emi, qr…">Search pdf, emi, qr…</span><kbd>Ctrl K</kbd></button>` +
    `<div class="hx-grid">${ids.map(tile).join("")}</div><i class="hx-glare"></i></div>` +
    chip("hx-c1", "shield", "Files stay on your device", "फाइलें आपके डिवाइस पर रहती हैं") +
    chip("hx-c2", "bolt", "Works offline", "ऑफलाइन भी चलता है") +
    chip("hx-c3", "globe", "Hindi and English", "हिंदी और English") +
    chip("hx-c4", "gift", "No sign-up", "बिना साइन-अप") + `</div>`;
}

function finalizePages() {
  /* Make the visible fallback text equal to the English text (data-en) so no-JS readers and crawlers see real wording, not short stubs. */
  for (const f of walk(PUB).filter((x) => x.endsWith(".html"))) {
    let h = fs.readFileSync(f, "utf8"), n = h;
    n = n.replace(/<(span|p|h1|h2|h3|button|label|a|b|small|li)([^>]*?)\sdata-en="([^"]*)"([^>]*)>([^<]*)<\/\1>/g, (m, tag, a1, en, a2, txt) => (txt.trim() === en || /data-(?:hi|en)-skip/.test(a1 + a2)) ? m : `<${tag}${a1} data-en="${en}"${a2}>${en}</${tag}>`);
    if (n !== h) fs.writeFileSync(f, n);
  }
  /* Pre-render the tool lists so they are in the HTML itself (search engines, no-JS readers, faster first paint); app.js re-renders the same cards. */
  {
    const f = path.join(PUB, "index.html");
    if (fs.existsSync(f)) {
      let h = fs.readFileSync(f, "utf8");
      const put = (k, inner) => { h = h.replace(new RegExp("<!--DTA:" + k + "-->[\\s\\S]*?<!--/DTA:" + k + "-->"), () => "<!--DTA:" + k + "-->" + inner + "<!--/DTA:" + k + "-->"); };
      const feat = D.TOOLS.map((t, i) => ({ t, i })).sort((a, b) => (b.t.featured ? 1 : 0) - (a.t.featured ? 1 : 0) || a.i - b.i).map((x) => x.t);
      put("GRID", feat.map((t) => D.cardHTML(t, false)).join(""));
      put("CATS", D.CATS.map(D.catCardHTML).join(""));
      put("SHOW", heroShow());
      fs.writeFileSync(f, h);
    }
  }
for (const f of walk(PUB).filter((x) => x.endsWith(".html"))) {
  const h = fs.readFileSync(f, "utf8"), i = h.indexOf("<body");
  if (i < 0) continue;
  const cleanHref = (m, p, s) => `href="${p.endsWith("/index") ? p.slice(0, -5) : p}${s || ""}"`;
  const out = h.slice(0, i).replace(/href="(\/[^"#?]*?)\.html([#?][^"]*)?"/g, cleanHref) + h.slice(i).replace(/href="(\/[^"#?]*?)\.html([#?][^"]*)?"/g, cleanHref).replace(/<script src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>').replace(/<script( type="module")?>([\s\S]*?)<\/script>/g, (m, t, c) => externalScript(f, c));
  const links = [], j = out.indexOf("<body");
  let done = out.slice(0, j) + out.slice(j).replace(/(<noscript>\s*)?<style(?:\s[^>]*)?>([\s\S]*?)<\/style>[ \t]*\n?/g, (m, ns, css) => (ns ? m : (links.push(externalStyle(f, css)), "")));
  if (links.length) done = done.replace("</head>", () => links.join("\n") + "\n</head>");
  if (done !== h) fs.writeFileSync(f, done);
}
}
function buildSite() {
  const urls = ["/", "/tools/", ...D.CATS.map(D.catUrl), ...D.TOOLS.map(D.toolUrl), "/blog/", ...Object.keys(BLOG).map((s) => `/blog/${s}`), "/about", "/contact", "/privacy", "/terms"];
  /* lastmod = date of the last git commit that touched the page's file (today if it is not committed yet) */
  const today = new Date().toISOString().slice(0, 10), memo = {};
  const fileOf = (u) => (u === "/" ? "index.html" : u.endsWith("/") ? u.slice(1) + "index.html" : u.slice(1) + ".html");
  const gitDate = (rel) => { if (memo[rel]) return memo[rel]; let d = ""; try { d = cp.execFileSync("git", ["log", "-1", "--format=%cs", "--", "public/" + rel], { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); if (d && cp.execFileSync("git", ["status", "--porcelain", "--", "public/" + rel], { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim()) d = today; } catch (e) {} return (memo[rel] = d || today); };
  const newest = (a) => a.reduce((m, x) => (x > m ? x : m), "0000-00-00");
  const lm = {};
  for (const u of urls) lm[u] = gitDate(fileOf(u));
  for (const c of D.CATS) lm[D.catUrl(c)] = newest([lm[D.catUrl(c)], ...D.TOOLS.filter((t) => t.cat === c.id).map((t) => lm[D.toolUrl(t)])]);
  lm["/blog/"] = newest(["/blog/", ...Object.keys(BLOG).map((s) => `/blog/${s}`)].map((u) => lm[u]));
  lm["/"] = newest(Object.values(lm));
  const meta = (u) => (u === "/" ? ["daily", "1.0"] : u === "/tools/" ? ["weekly", "0.9"] : u.startsWith("/category/") ? ["weekly", "0.8"] : u.startsWith("/tools/") ? ["monthly", D.TOOLS.find((t) => D.toolUrl(t) === u).featured ? "0.9" : "0.7"] : u.startsWith("/blog/") ? ["monthly", u === "/blog/" ? "0.6" : "0.5"] : ["yearly", "0.3"]);
  fs.writeFileSync(path.join(PUB, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => { const [cf, pr] = meta(u); return `<url><loc>${abs(u)}</loc><lastmod>${lm[u]}</lastmod><changefreq>${cf}</changefreq><priority>${pr}</priority></url>`; }).join("\n")}\n</urlset>\n`);
  fs.writeFileSync(path.join(PUB, "js", "kb-blog.js"), `/* generated by scripts/build.mjs: guide list for the assistant */\n(function(r){var k={blog:${JSON.stringify(Object.entries(BLOG).map(([slug, b]) => ({ slug, en: b.en, hi: b.hi, desc: b.desc })))}};if(typeof module!=="undefined")module.exports=k;else r.DTAKB=k})(typeof window!=="undefined"?window:globalThis);\n`);
  fs.writeFileSync(path.join(PUB, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /404\n\nSitemap: ${SITE}/sitemap.xml\n`);
  const sc = D.TOOLS.filter((t) => t.featured).slice(0, 4).map((t) => ({ name: t.en, short_name: t.en, url: D.toolUrl(t), icons: [{ src: "/icons/dta2-192.png", sizes: "192x192" }] }));
  fs.writeFileSync(path.join(PUB, "manifest.webmanifest"), JSON.stringify({ id: "/", name: "DTAhub – Your Everyday Digital Toolkit", short_name: "DTAhub", description: D.STATIC_PAGES["/"].desc, start_url: "/", scope: "/", display: "standalone", orientation: "portrait", background_color: "#f4f7fe", theme_color: "#2f5bea", lang: "en", categories: ["utilities", "productivity"], icons: [{ src: "/icons/dta2-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/dta2-512.png", sizes: "512x512", type: "image/png" }, { src: "/icons/dta2-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }], shortcuts: sc, share_target: { action: "/share-target", method: "POST", enctype: "multipart/form-data", params: { files: [{ name: "files", accept: ["image/*", "application/pdf", ".pdf"] }] } } }, null, 2) + "\n");
  /* hashes of the few inline scripts that remain (theme init in <head>); everything else is an external file */
  const inl = new Set();
  for (const f of walk(PUB).filter((x) => x.endsWith(".html"))) for (const m of fs.readFileSync(f, "utf8").matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) { if (/ld\+json/.test(m[1])) continue; inl.add("'sha256-" + crypto.createHash("sha256").update(m[2]).digest("base64") + "'"); }
  const sty = new Set();
  for (const f of walk(PUB).filter((x) => x.endsWith(".html"))) for (const m of fs.readFileSync(f, "utf8").matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/g)) sty.add("'sha256-" + crypto.createHash("sha256").update(m[1]).digest("base64") + "'");
  if (inl.size > 6) console.warn("WARNING: many distinct inline scripts:", inl.size);
  const CSP = `default-src 'self'; script-src 'self' ${[...inl].join(" ")}; script-src-attr 'none'; style-src 'self' ${[...sty].join(" ")}; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.web3forms.com; manifest-src 'self'; worker-src 'self'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests`;
  fs.writeFileSync(path.join(PUB, "_headers"), `# Security headers. If you add Google AdSense later, its domains must be added to script-src, img-src, frame-src and connect-src.
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Resource-Policy: same-origin
  X-Permitted-Cross-Domain-Policies: none
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=(), display-capture=(), midi=(), hid=(), idle-detection=(), screen-wake-lock=(), interest-cohort=()
  X-DNS-Prefetch-Control: off
  Origin-Agent-Cluster: ?1
  Content-Security-Policy: ${CSP}

/sw.js
  Cache-Control: no-cache

/js/vendor/*
  Cache-Control: public, max-age=604800

/fonts/*
  Cache-Control: public, max-age=31536000, immutable

/icons/*
  Cache-Control: public, max-age=604800

/og.png
  Cache-Control: public, max-age=86400

/favicon-v2.svg
  Cache-Control: public, max-age=86400
`);
  const long = fs.readFileSync(path.join(PUB, "_headers"), "utf8").split("\n").find((l) => l.length > 2000);
  if (long) throw new Error("_headers: a line is " + long.length + " characters. Cloudflare ignores lines over 2000, so " + long.trim().split(":")[0] + " would be lost.");

  /* service worker: version = hash of every public file, so any change refreshes the offline cache */
  const files = walk(PUB).filter((f) => !/sw\.js$|_headers$/.test(f)).sort();
  const hash = crypto.createHash("sha1"); hash.update("sw-offline-2"); for (const f of files) { hash.update(f); hash.update(fs.readFileSync(f)); }
  const ver = hash.digest("hex").slice(0, 10);
  // Precache only the small app shell. Tool/category/blog pages are cached the first time you open them,
  // so installing the worker never floods a slow phone connection.
  const pre = files.map((f) => "/" + path.relative(PUB, f).split(path.sep).join("/"))
    .filter((u) => !u.startsWith("/js/vendor/") && !u.startsWith("/fonts/hand/") && !/^\/(tools|category|blog)\//.test(u) && !/\.(txt|xml)$/.test(u) && u !== "/og.png" && !/^\/(about|contact|privacy|terms|settings)\.html$/.test(u))
    .map((u) => (u === "/index.html" ? "/" : u === "/share.html" ? "/share" : u)); /* pages are cached under their clean address */
  /* "Download for offline": every page and library that was left out of the install-time shell, with a short hash and size,
     so the worker can fetch them in the background, keep unchanged files across updates, and report progress. */
  const MAN = {};
  for (const f of files) {
    const u = "/" + path.relative(PUB, f).split(path.sep).join("/");
    if (!((/^\/(tools|category|blog)\/.+\.html$/.test(u)) || /^\/(about|contact|privacy|terms|settings)\.html$/.test(u) || u.startsWith("/js/vendor/") || (u.startsWith("/fonts/hand/") && u.endsWith(".woff2")))) continue;
    const key = u.endsWith("/index.html") ? u.slice(0, -10) : u.endsWith(".html") ? u.slice(0, -5) : u;
    const buf = fs.readFileSync(f);
    MAN[key] = [crypto.createHash("sha1").update(buf).digest("hex").slice(0, 8), buf.length];
  }
  fs.writeFileSync(path.join(PUB, "sw.js"), `/* DTAhub service worker (generated by scripts/build.mjs). Fast repeat visits and offline support. */
const V = "dtahub-${ver}";
const PRE = ${JSON.stringify(pre)};
const MAN = ${JSON.stringify(MAN)};
const fresh = (res) => (res.redirected ? new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers }) : res);
const keep = (r, res) => { if (res && res.ok && res.type === "basic") { const cp = fresh(res.clone()); caches.open(V).then((c) => c.put(r, cp)).catch(() => {}); } return res; };
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(V).then((c) => Promise.all(PRE.map((u) => fetch(u).then((r) => (r.ok ? c.put(u, fresh(r)) : null)).catch(() => null)))).then(() => self.skipWaiting()));
});
const MANKEY = "/__man";
let warming = false;
const say = async (msg) => { for (const c of await self.clients.matchAll()) c.postMessage(msg); };
const totals = () => { let n = 0, b = 0; for (const u in MAN) { n++; b += MAN[u][1]; } return { total: n, bytes: b }; };
async function cached() {
  const c = await caches.open(V), ks = await c.keys(), have = {}, set = new Set(ks.map((r) => new URL(r.url).pathname));
  let n = 0; for (const u in MAN) if (set.has(u)) { have[u] = MAN[u][0]; n++; }
  return { c, have, n };
}
async function saveMan() { const x = await cached(); await x.c.put(MANKEY, new Response(JSON.stringify(x.have), { headers: { "content-type": "application/json" } })); return x.n; }
async function carry() {
  const names = (await caches.keys()).filter((x) => x !== V && x.indexOf("dtahub-") === 0); if (!names.length) return 0;
  const nc = await caches.open(V);
  for (const n of names) {
    try {
      const oc = await caches.open(n), m = await oc.match(MANKEY); if (!m) continue;
      const om = await m.json();
      for (const u in om) if (MAN[u] && MAN[u][0] === om[u] && !(await nc.match(u))) { const r = await oc.match(u); if (r) await nc.put(u, r); }
    } catch (err) {}
  }
  return await saveMan();
}
async function warm() {
  if (warming) return; warming = true;
  try {
    const x = await cached(), t = totals(), todo = Object.keys(MAN).filter((u) => !(u in x.have));
    let done = x.n, failed = 0, i = 0;
    await say({ type: "warm", done, total: t.total, bytes: t.bytes });
    const worker = async () => {
      while (i < todo.length) {
        const u = todo[i++];
        try { const r = await fetch(u, { credentials: "same-origin" }); if (r.ok && r.type === "basic") { await x.c.put(u, fresh(r)); done++; } else failed++; } catch (err) { failed++; }
        if (done % 4 === 0 || i >= todo.length) await say({ type: "warm", done, total: t.total, bytes: t.bytes });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    await saveMan();
    await say({ type: "warm", done, total: t.total, bytes: t.bytes, finished: true, failed });
  } finally { warming = false; }
}
self.addEventListener("activate", (e) => {
  e.waitUntil(carry().catch(() => 0).then((n) => (n > 0 ? warm().catch(() => {}) : null)).then(() => caches.keys()).then((k) => Promise.all(k.filter((x) => x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "warm") e.waitUntil(warm());
  else if (d.type === "status") e.waitUntil(cached().then((x) => say(Object.assign({ type: "status", done: x.n, warming }, totals()))));
});
/* Android share menu ("Share" on a photo or PDF, then DTAhub): park the file in this browser's IndexedDB (same record shape as js/dta-hand.js)
   and send the person to /share to pick a tool. Nothing leaves the device. */
function parkShare(files) {
  return new Promise((ok, no) => {
    const o = indexedDB.open("dta-hand", 1);
    o.onupgradeneeded = () => { o.result.createObjectStore("files", { keyPath: "id", autoIncrement: true }); };
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const d = o.result, tx = d.transaction("files", "readwrite"), s = tx.objectStore("files"), t = Date.now();
      s.clear();
      for (const f of files) s.add({ t, src: "share", name: f.name || "file", type: f.type || "", blob: f });
      tx.oncomplete = () => { d.close(); ok(files.length); };
      tx.onerror = tx.onabort = () => { d.close(); no(tx.error); };
    };
  });
}
async function takeShare(r) {
  let failed = false;
  try {
    const files = (await r.formData()).getAll("files").filter((f) => f && typeof f !== "string" && f.size > 0);
    if (files.length) await parkShare(files); else failed = true;
  } catch (err) { failed = true; }
  return Response.redirect(failed ? "/share?e=1" : "/share", 303);
}
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method === "POST") { if (u.origin === location.origin && u.pathname === "/share-target") e.respondWith(takeShare(r)); return; }
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (r.mode === "navigate") {
    // Open instantly from cache when we have the page, and refresh it in the background.
    // First visit: go to the network, and fall back to the cache or home page if it fails.
    // Pages are stored under their clean address (/tools/emi), so an old link ending in .html is matched to it too.
    const clean = u.pathname.replace(/index[.]html$/, "").replace(/[.]html$/, "");
    e.respondWith(caches.match(r, { ignoreSearch: true }).then((h1) => h1 || (clean !== u.pathname ? caches.match(clean) : undefined)).then((hit) => {
      const net = fetch(r).then((res) => { keep(r, res); return fresh(res); });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net.catch(() => caches.match("/"));
    }));
    return;
  }
  e.respondWith(caches.match(r).then((hit) => {
    const net = fetch(r).then((res) => keep(r, res)).catch(() => hit);
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
`);
  console.log(`Built: ${D.TOOLS.length} tools, ${D.CATS.length} categories, ${urls.length} sitemap URLs, SW ${ver}, site ${SITE}`);
}

buildTools();
D.CATS.forEach(catPage);
toolsPage();
buildPages();
finalizePages();
buildSite();
