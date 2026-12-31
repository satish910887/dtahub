# DTAcore

DTAhub's own small framework (`public/js/dta-core.js`). Original code, no third-party dependency, about 300 lines.
Loaded first on every page (the build injects it). Pure modules also run in Node: `node scripts/core-test.mjs`.

| Module | What it gives you |
| --- | --- |
| `DTAcore.str` | `esc`, `slug` (Hindi safe), `truncate`, `pad`, `isBlank`, `graphemes` |
| `DTAcore.num` | `parse` (blank or junk is `NaN`, never 0), `fmtIN` (12,34,567.89), `inr`, `compact` (L, Cr), `bytes`, `pct`, `round`, `clamp` |
| `DTAcore.store` | safe localStorage with memory fallback: `get`, `put`, `del`, `json`, `putJson`, `list`, `push`. `DTAcore.store(backend)` makes an isolated store |
| `DTAcore.events` / `bus` | tiny emitter: `on`, `off`, `once`, `emit` (one bad handler cannot break the rest) |
| `DTAcore.i18n` | `lang`, `set`, `toggle`, `L(en, hi)`, `pick({en, hi})` |
| `DTAcore.hash` | shareable state in the URL hash: `parse`, `stringify`, `read`, `write` |
| `DTAcore.validate` | `number(v, {min, max, int, required})` returns `{ok, value, error:{en, hi}}`, plus `email`, `url`, `hexColor` |
| `DTAcore.dom` | `$`, `$$`, `h(tag, attrs, kids)`, `on`, `delegate`, `debounce`, `throttle`, `ready` |
| `DTAcore.files` | `baseName`, `extOf`, `sizeOf`, `safeName`, `saveBlob`, `saveText`, `readBuffer`, `readText`, `loadImage`, `validate`, `reasonText` |
| `DTAcore.img` | `fit(w, h, max)`, `render(im, w, h, type, q)` |
| `DTAcore.ui` | `toast`, `copy` |

The old globals (`$`, `L`, `fmt`, `toast`, `copyText`, `sizeOf`, `saveBlob`, `baseName`, `extOf`, `renderImg`, `DTAstore`) are
kept as aliases of these functions so every tool script keeps working. New tool code should call `DTAcore.*` directly.

Other original engines in the repo: `kruti-engine.js` (Kruti Dev and Unicode), `assistant-engine.js` (on-device assistant),
`zip.js` (ZIP writer), `pdfw.js` (image to PDF writer), `imgfx.js` (image effects), `build.mjs` (static site generator).

## DTAqr (own QR engine)

`public/js/dta-qr.js`: ISO 18004 encoder, versions 1 to 40, levels L/M/Q/H, numeric, alphanumeric and byte (UTF-8) modes, all 8 masks.
`DTAqr.create(text, {ec, mode, mask, minVersion, maxVersion})` returns `{size, version, mask, mode, isDark(r, c), matrix(), toSvg(opts)}`.
Tests: `node scripts/qr-test.mjs` compares 240 matrices bit for bit with an independent implementation kept in `scripts/fixtures/` (test only,
not shipped), and real QR decoders were used to scan the output. It replaced the third-party qrcode.js.

## DTAink (own text remover and handwriting engine)

Two engines for the Image Editor's **Text tools** tab (UI in `public/js/pg/tools-image-editor-text.js`). Both are original code with no
third-party dependency, and they run in the browser and in Node.

- `public/js/dta-ink.js` (`DTAink`): the **text remover**. It finds the writing inside a region (or inside strokes the person paints), rebuilds the
  paper or background underneath, and keeps ruled lines and paper texture. `DTAink.removeRegions(imageData, regions, progress)` also runs inside
  the image worker, so the saved file gets the same removal as the preview, even for 12 MP photos.
- `public/js/dta-ink-hw.js` (`DTAink.hw`): the **handwriting engine**. `learn` reads a photo of the person's own writing, splits it into lines, words
  and letters, levels the page and measures slant and size. `layout` and `paint` then write new words in that hand, with natural variation, the
  same ink colour and a fallback font for letters not taught yet. `store` keeps handwriting profiles on the device only (IndexedDB, with a memory
  fallback). Nothing is uploaded.
- Ten OFL handwriting fonts live in `public/fonts/hand/` with their licence file, and `public/css/ie-fonts.css` loads them on demand.

Tests: `node scripts/ink-test.mjs` (85 checks on generated handwriting and noisy paper) and `node scripts/ink-ui-test.mjs` (browser: add text,
remove text, learn and replace a handwritten word, undo and redo, save-versus-preview match, 12 MP photo, phone width).

Known limits: letters taught from strongly joined cursive come out approximate, Devanagari is learned as whole words, and busy backgrounds are
smoothed rather than rebuilt. Use it only on pictures you may edit, never to copy someone else's signature or to alter a document or record.

## DTAzoom (own zoom engine)

`public/js/dta-zoom.js` (`DTAzoom`, about 350 lines, original code). The build adds it to every tool page after `tool.js`. Two layers:

1. **Zoom for a picture** (`DTAzoom.create`, `wrap`, `lightbox`). A bar with `-`, a percentage button (Fit or Normal) and `+`, and a Move button on editors.
   Works with the buttons, `Ctrl` + wheel, two-finger pinch, double tap or double click, `+ - 0` keys and arrow keys on the focused area, and drag to move.
   Two modes: *size mode* (the engine sets the picture's size inside a scrolling area; used for previews and the QR code) and *apply mode*
   (`o.apply(z)` lets the tool lay itself out again, used by PDF Fill and PDF Organize; `o.focus` keeps the spot under the fingers in place and
   `o.onChange(z, final)` lets the tool redraw sharper once zooming settles). Other options: `levels`, `min`, `max`, `home`, `hand`, `sticky`, `idle`.
   - Image Editor: the preview is redrawn at a higher resolution while zooming (capped by device memory), crop handles, pen, text and retouch
     all stay under the finger. Move mode pans without drawing, and a pinch never leaves a stray stroke.
   - PDF Fill: pages, boxes and items scale together; pages repaint sharper when zooming stops.
   - Doc Scanner: the corner picture and the result each have a bar; a drag away from a corner moves the picture, near a corner it moves the corner.
   - PDF Organize: page boxes 70% to 180%; tapping a page opens the viewer, which repaints the page sharper as you zoom.
   - Photo to PDF: tapping a photo opens the full-screen viewer (`DTAzoom.lightbox`: dialog, Esc, close button, focus trap, phone Back closes it).
   - Result previews (`img.pimg`, `[data-zoom]`) and the QR code are wrapped automatically.
2. **Page zoom** for every other tool page: `- 100% +` in the row under the title. CSS `zoom` on `main`, steps 85% to 200% (150% on a phone,
   175% on a small tablet), remembered on the device (`dta_pz`) and applied before first paint by the shared head script. The row itself keeps its size.
   Tools with their own zoom (`image-editor`, `pdf-fill`, `doc-scanner`, `pdf-organize`) are listed in `NOPZ` in `scripts/build.mjs` and have no page zoom group.
   The control hides itself where the browser has no CSS `zoom`.

Tests: `node scripts/zoom-test.mjs` (browser, desktop and phone, about 830 checks: bars and labels, size and sharpness at 200%, crop handle, pen stroke, text
box and scanner corner landing under the pointer, Move mode, Ctrl + wheel, keys, two-finger pinch, the viewers, and page zoom on all 41 tool pages with no
sideways scroll, remembered level, Hindi labels).

Known limits: tested in Chromium (desktop and emulated touch), not yet on real iPhones or Firefox; page zoom needs Chrome, Edge, Safari or Firefox 126+; pointer
maths under page zoom is exact in current engines but older WebViews can be off by the zoom factor (the resume section drag is the one place that matters);
the Image Editor's sharp preview is capped by device memory (2400, 1800 or 1300 px).

## Security headers and page styles

`scripts/build.mjs` writes `public/_headers`, including the Content-Security-Policy. **Cloudflare silently ignores any `_headers` line longer than
2000 characters**, which would switch the whole policy off with only a build-log warning. So:

- A `<style>` block written in a page body is moved by the build into `public/css/pg/<page>.css` (identical blocks share one file) and linked from
  `<head>`. The policy therefore needs no hash per page style. Only the small `<noscript>` style keeps a hash.
- `build.mjs` stops if any header line is over 2000 characters. `node scripts/security-check.mjs` also fails on a new inline style or a missing
  stylesheet.

Accessibility notes for new tool code: give a region that needs a name a `role` plus `data-label-en` / `data-label-hi`; an image that acts as a button
takes its name from `alt` (not `aria-label` with an empty `alt`); escape `"` in anything placed inside an HTML attribute (`DTAcore.str.esc` does).
