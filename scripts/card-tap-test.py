#!/usr/bin/env python3
"""Taps and clicks on the tool cards (regression test for "tapping a card sometimes does not open it").

The card's own link only reached the title row, so taps on the icon, description, tags or padding did nothing.
js/tool.js now forwards a tap anywhere on the card to its link. This checks phones (touch) and desktop (mouse),
the favourite star, text selection, modifier clicks, other pages that show cards, Hindi, and the "recent" row.

Run the site first (node scripts/serve.mjs), then: python3 scripts/card-tap-test.py   (BASE=http://host:port to change the address)
"""
import os, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:8787")
n = bad = 0


def check(name, ok, extra=""):
    global n, bad
    n += 1
    if not ok:
        bad += 1
        print("FAIL", name, extra)


POINTS = """(sel) => {
  const c = document.querySelector(sel); c.scrollIntoView({block: 'center'});
  const r = c.getBoundingClientRect(), q = (s) => c.querySelector(s);
  const mid = (e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  return {ico: mid(q('.ico')), title: mid(q('h3 a span')), desc: mid(q('p')), tag: mid(q('.meta .tag')), pad: [r.x + r.width - 10, r.y + r.height - 8],
          href: q('h3 a').getAttribute('href')};
}"""


def settle(pg, ms=1400):
    pg.wait_for_timeout(ms)  # let the card entrance animation finish


def phone_ctx(b, lang="en", seed=None):
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
    js = "try{localStorage.setItem('lang','%s');%s}catch(e){}" % (lang, ("localStorage.setItem('dta_recent','%s');" % seed) if seed else "")
    ctx.add_init_script(js)
    return ctx


with sync_playwright() as p:
    b = p.chromium.launch()

    # 1) phone: every part of the first cards opens the tool
    ctx = phone_ctx(b)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    for i in range(3):
        for reg in ("ico", "title", "desc", "tag", "pad"):
            pg.goto(BASE + "/", wait_until="load")
            pg.wait_for_timeout(500)
            sel = "#grid .card:nth-child(%d)" % (i + 1)
            pg.evaluate(POINTS, sel)
            settle(pg)
            pts = pg.evaluate(POINTS, sel)
            start = pg.url
            pg.touchscreen.tap(*pts[reg])
            pg.wait_for_timeout(800)
            check("phone card %d tap %s opens the tool" % (i + 1, reg), pg.url != start and "/tools/" in pg.url, pg.url)

    # 2) the favourite star saves and does not open the card
    pg.goto(BASE + "/", wait_until="load")
    pg.wait_for_timeout(500)
    sel = "#grid .card:nth-child(1)"
    pg.evaluate(POINTS, sel)
    settle(pg)
    box = pg.locator(sel + " .fav").bounding_box()
    start = pg.url
    pg.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    pg.wait_for_timeout(700)
    check("star tap stays on the page", pg.url == start, pg.url)
    check("star tap saves the favourite", pg.get_attribute(sel + " .fav", "aria-pressed") == "true")
    check("no script errors on the phone home page", not errs, str(errs))
    ctx.close()

    # 3) the "recent" row on a phone (horizontal scroller)
    ctx = phone_ctx(b, seed='["pdf-merge","emi","qr-code"]')
    pg = ctx.new_page()
    pg.goto(BASE + "/", wait_until="load")
    pg.wait_for_timeout(900)
    if pg.locator("#recGrid .card").count():
        sel = "#recGrid .card:nth-child(1)"
        pg.evaluate(POINTS, sel)
        settle(pg)
        pts = pg.evaluate(POINTS, sel)
        pg.touchscreen.tap(*pts["desc"])
        pg.wait_for_timeout(800)
        check("recent row: tap on the description opens the tool", "/tools/" in pg.url, pg.url)
    else:
        check("recent row is shown when there are recent tools", False)
    ctx.close()

    # 4) Hindi
    ctx = phone_ctx(b, lang="hi")
    pg = ctx.new_page()
    pg.goto(BASE + "/", wait_until="load")
    pg.wait_for_timeout(500)
    pg.evaluate(POINTS, "#grid .card:nth-child(2)")
    settle(pg)
    pts = pg.evaluate(POINTS, "#grid .card:nth-child(2)")
    pg.touchscreen.tap(*pts["desc"])
    pg.wait_for_timeout(800)
    check("Hindi: tap on the description opens the tool", "/tools/" in pg.url, pg.url)
    ctx.close()

    # 5) category tiles are plain links and keep working
    ctx = phone_ctx(b)
    pg = ctx.new_page()
    for where in ("left", "right"):
        pg.goto(BASE + "/", wait_until="load")
        pg.wait_for_timeout(500)
        pg.evaluate("document.querySelector('.ccard').scrollIntoView({block:'center'})")
        settle(pg)
        bb = pg.locator(".ccard").first.bounding_box()
        x = bb["x"] + (12 if where == "left" else bb["width"] - 12)
        pg.touchscreen.tap(x, bb["y"] + bb["height"] / 2)
        pg.wait_for_timeout(800)
        check("category tile tap (%s edge) opens the category" % where, "/category/" in pg.url, pg.url)
    ctx.close()

    # 6) other pages that show cards: tools list, a category, a tool page (related tools), the 404 page
    ctx = phone_ctx(b)
    pg = ctx.new_page()
    for path, sel in (("/tools/", "#tiGrid .card:nth-child(1)"), ("/category/pdf/", "#allGrid .card:nth-child(1)"),
                      ("/tools/emi", ".grid .card:nth-child(1)"), ("/definitely-not-a-page", "#g .card:nth-child(1)")):
        pg.goto(BASE + path, wait_until="load")
        pg.wait_for_timeout(800)
        if not pg.locator(sel).count():
            check("cards found on " + path, False, sel)
            continue
        pg.evaluate(POINTS, sel)
        settle(pg)
        pts = pg.evaluate(POINTS, sel)
        start = pg.url
        pg.touchscreen.tap(*pts["desc"])
        pg.wait_for_timeout(800)
        check("%s: tap on the description opens the tool" % path, pg.url != start and "/tools/" in pg.url, pg.url)
    ctx.close()

    # 7) desktop with a mouse
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    navs = []
    pg.on("framenavigated", lambda f: navs.append(f.url) if f == pg.main_frame else None)
    for reg in ("ico", "desc", "tag", "pad", "title"):
        pg.goto(BASE + "/", wait_until="load")
        pg.wait_for_timeout(500)
        sel = "#grid .card:nth-child(1)"
        pg.evaluate(POINTS, sel)
        settle(pg)
        pts = pg.evaluate(POINTS, sel)
        del navs[:]
        pg.mouse.click(*pts[reg])
        pg.wait_for_timeout(900)
        check("desktop click on %s opens the tool" % reg, "/tools/" in pg.url, pg.url)
        check("desktop click on %s navigates exactly once" % reg, len(navs) == 1, str(navs))

    # text selection with the mouse must not open the card
    pg.goto(BASE + "/", wait_until="load")
    pg.wait_for_timeout(500)
    sel = "#grid .card:nth-child(1)"
    pg.evaluate(POINTS, sel)
    settle(pg)
    pb = pg.locator(sel + " p").bounding_box()
    start = pg.url
    pg.mouse.move(pb["x"] + 3, pb["y"] + 6)
    pg.mouse.down()
    pg.mouse.move(pb["x"] + pb["width"] - 6, pb["y"] + 6, steps=12)
    pg.mouse.up()
    pg.wait_for_timeout(600)
    check("selecting the description text does not open the card", pg.url == start, pg.url)
    check("the text stays selected", len(pg.evaluate("String(getSelection())")) > 0)

    # ctrl+click opens a new tab and leaves this one alone
    pg.goto(BASE + "/", wait_until="load")
    pg.wait_for_timeout(500)
    pg.evaluate(POINTS, sel)
    settle(pg)
    pts = pg.evaluate(POINTS, sel)
    start = pg.url
    before = len(ctx.pages)
    pg.keyboard.down("Control")
    pg.mouse.click(*pts["desc"])
    pg.keyboard.up("Control")
    pg.wait_for_timeout(1200)
    check("ctrl+click on the description keeps this tab on the home page", pg.url == start, pg.url)
    check("ctrl+click on the description opens a new tab", len(ctx.pages) == before + 1, "tabs %d -> %d" % (before, len(ctx.pages)))
    ctx.close()
    b.close()

print("%d passed, %d failed" % (n - bad, bad))
sys.exit(1 if bad else 0)
