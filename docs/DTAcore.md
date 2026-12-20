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
