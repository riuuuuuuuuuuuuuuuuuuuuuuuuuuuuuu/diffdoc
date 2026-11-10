# Stage 6 plan: reuse the eyes (PDF pages, Word pictures and layout, SVG)

**State (2026-11-10): Part J is merged to master (e8566c9) (SVG inside the file, `review-shots/s6j.md`, SPEC decision 152): the element tree is compared (Element added, removed, changed, moved and Text changed, SPEC 3.9), the source side of `svg-01` to `svg-05` and the two new pairs `svg-06-reformatted` and `svg-07-style-vs-attribute` are scored, and SVG stays in `NOT_BUILT_YET` until Part K. Part K (SVG as a picture, the source view, and SVG on the site) is split by the owner into **K1** (the drawing and the picture comparison, the engine and the drawing only) and **K2** (the views, the source view, and SVG on the site). **K1 is built on branch `claude/s6-part-k` (`review-shots/s6k1.md`, SPEC decision 153), accepted by the owner (ac71473):** the drawing rules and the picture comparison of two drawings (`compare/svgPictures.ts`), the drawing the page has to make in the result (`pictureDraw`), the `svg-pictures` request in the worker, the page's drawing (`apps/web/src/svgDrawing.ts`), the Node drawing the answer key uses (`readers/svg/draw.node.ts`, sharp), the picture areas of `svg-01` to `svg-04` scored, `svg-05`'s picture side unscored (OQ-14), and `unsafe-10` and `unsafe-12` scored (`unsafe-12`'s expected.json is the one that changed: the canvas size is a change in the file). The drawing was checked in Chromium on its own (`tools/browser-checks/svg-drawing.mjs`): the browser's areas are the same as Node's, and no request leaves the page. SVG stayed in `NOT_BUILT_YET` until K2, so the site did not offer it and no browser check of the site was run. **K2 is built (report `review-shots/s6k2.md`, SPEC decision 154):** the source view (VIEW-11), the picture views of the two drawings with their areas, the card clicks, and SVG on the site (SVG leaves `NOT_BUILT_YET`; the temporary message, the table and its test are deleted). The browser check of the site (`tools/browser-checks/svg-site.mjs`) puts every SVG pair of the answer key through the built site. **Stage 6 is done.** Part R (six real photographs with spot-the-difference edits) joined the answer key on 2026-11-10 (`review-shots/real-photos.md`); the engine was not touched. Before: Part I is merged to master (298eaf5) (SVG cleaning and reading, `review-shots/s6i.md`, SPEC decision 151). Before: Part H is merged to master (a817061) (Word structural layout, `review-shots/s6h.md`, SPEC decision 150). Part I was built on branch `claude/s6-part-i` (`review-shots/s6i.md`, SPEC decision 151): the cleaner (an allow-list of elements and attributes, no scripts, no outside references), the reader, the shared XML rules, `unsafe-04` scored and `unsafe-11` and `unsafe-13` scored; `unsafe-10` and `unsafe-12` wait for Part K. Before: Part F is merged to master (549ff0c), Part G is merged to master (caab32f) (Word pictures, `review-shots/s6g.md`, SPEC decision 149). Part H built on branch `claude/s6-part-h` (`review-shots/s6h.md`, SPEC decision 150): a section's page orientation and size as Page layout changed at "Section N". Before: Part F built on branch `claude/s6-part-f` (`review-shots/s6f.md`, SPEC decision 148): the five picture views for one PDF page at a time beside Side by Side and Redline, one tab row, a page picker, pages drawn at 150 dpi in the comparison worker from the Files on request, cards that jump to their page and box; the owner chose all six design options on 2026-11-06. Part G not started. Before (2026-11-05): Part E built on branch `claude/s6-part-e` (`review-shots/s6e.md`, SPEC decision 147): PDF Page layout changed, the pictures-and-layout notice removed, early page cards, the Chromium measurements; `pdf-07` and the new `pdf-20` scored. Before: Part D built on branch `claude/s6-part-d` (`review-shots/s6d.md`, SPEC decision 146): PDF Image added, removed, changed, moved and resized; `pdf-06` scored. Earlier state (2026-11-02): Part C1 signed off; Part C2 started (`review-shots/s6c2.md`): Step 0 done (the page reading takes Blobs, the large-image rule samples three pages, the measurements of SPEC decisions 144 and 145 replaced), the pairing module built and unit-tested, its wiring into the comparison waiting for the owner (two open points in the report). Part B and B2 done. Plan written in Stage 6 Part A (`review-shots/s6a.md`). The owner approved the 8 decisions of section 6 on 2026-10-29, with the amendments recorded there. The Part B spike (`review-shots/s6b.md`) confirmed decision 1; Part B2 (`review-shots/s6b2.md`) made the host send the security policy as an HTTP header and recorded SPEC Stage 6 decisions 131 to 141. Part C0 (`review-shots/s6c0.md`, measurement only) found where the time goes on scanned PDFs; its results are SPEC Stage 6 decisions 142 to 145 (2026-10-31). Part C is split: C1 is the page-reading service, C2 the pairing and the page cards.**

This plan follows `docs/ROADMAP.md` Stage 6 and the SPEC. It changes no SPEC
decision. Where it needs one, the question is in section 6. Anything I think
is missing from the ROADMAP scope is listed as "proposed, needs approval",
never as scope.

Since SPEC decision 130 the picture views are five: Side by Side, Overlay,
Slider, Fade and Flicker. "The image views" in this plan means those five.

Measurements in this plan were taken in Node 22 on the development machine
on 2026-10-29, with the repo's own pdf.js (pdfjs-dist 6.4.299, legacy build)
and `@napi-rs/canvas` (already in `node_modules` as a pdf.js dependency).
The scratch scripts are in `/home/kawai/scratch-realworld/g6a/pdf/`
(`render.mjs`, `pages.mjs`). Browser figures come from the Part B spike and
Part B2 (`review-shots/s6b.md`, `s6b2.md`; scratch code in
`/home/kawai/scratch-realworld/g6b/`), in Playwright's headless Chromium
151.0.7922.34 on the same machine. "Renderer peak" is the summed RSS of the
Chromium renderer processes, which hold the worker.

---

## 1. What already exists

Checked in the code on 2026-10-29. None of it is rebuilt.

### 1.1 PDF

| What | Where | State |
| --- | --- | --- |
| Reader | `packages/engine/src/readers/pdf/read.ts`, `layout.ts`, `thresholds.ts` | pdf.js 6.4.299 legacy build, run inside our own worker with its "fake worker" (decision 65). Text only: `page.getTextContent` per page; no `page.render`, no `getOperatorList`. Options include `isOffscreenCanvasSupported: false` and "no wasm" (comment at `read.ts` line 10) |
| Pages | `read.ts` line 304 | Page count checked against `LIMITS.documentPages` (300) before reading, message `tooManyPages` |
| Story | `layout.ts` | Lines, reading order, paragraphs, one story across pages and columns, headers and footers (decisions 73 to 76, 88). Every card has "Page N" (decision 78) |
| Notice | `layout.ts` line 314, `compare.ts` lines 163 to 179, `model/messages.ts` line 53, `apps/web/src/Result.tsx` `INFO_NOTICES` | Every PDF result carries the flag `pdfPicturesAndLayout` and shows "Pictures and page layout in PDF files aren't compared yet, so changes to them will not appear in this list." (decisions 77, 83). TEMPORARY, removed in Stage 6. The second flag, `pdfPagesWithoutText`, stays until Stage 7 |
| Pages today | decision 77 | A whole new page shows as its paragraphs added, not one Page added; a reordered page shows as moved paragraphs, not Page moved |
| pdf.js extras on disk | `node_modules/pdfjs-dist/wasm/` | `openjpeg.wasm`, `jbig2.wasm`, `qcms_bg.wasm`, `quickjs-eval.wasm`, and the plain-JavaScript `openjpeg_nowasm_fallback.js` and `jbig2_nowasm_fallback.js`. None is served today |

### 1.2 Word (DOCX)

| What | Where | State |
| --- | --- | --- |
| Reader | `packages/engine/src/readers/docx/` (`read.ts`, `body.ts`, `headers.ts`, `package.ts`, `opc.ts`, `xml.ts`, ...) | Text, formatting, lists, tables, headers, footers, sections, page boundaries, properties (Stage 4) |
| Pictures | `body.ts` lines 112 to 207, `headers.ts` line 58 | Only detected: `hasPicture` is set for a `w:drawing` picture or a VML `v:imagedata`. The picture bytes are not read and no image block is made |
| Notice | `read.ts` line 54, `compare.ts` line 167, message `wordPicturesNotCompared` | "Pictures inside Word files aren't compared yet, so a changed picture will not appear in this list." TEMPORARY (decision 64), removed in Stage 6. The notes notice is permanent (decision 52) |
| Model | `model/document.ts` line 77 | `DocumentImage { kind: 'image', bytes, size in points, placement }` is defined and is a `Block`, but no reader makes one |
| Layout | `body.ts` | Sections are read (`w:sectPr`, type, header and footer references) and page boundaries are counted (decision 45). Page size and orientation (`w:pgSz`) are not read |

### 1.3 SVG

| What | Where | State |
| --- | --- | --- |
| Reader | `packages/engine/src/readers/svg/` | Empty: only `.gitkeep`. **There is no SVG reader** |
| Front desk | `intake/detect.ts` line 46, `intake/intake.ts` line 41 | Detects SVG from the bytes; the size limit is `LIMITS.svgBytes` (10 MB) |
| Not built yet | `compare.ts` line 61 | `NOT_BUILT_YET = { svg: 'Stage 6' }`; message `MESSAGES.notBuiltYet` |
| Model | `model/picture.ts` lines 18 to 31; `model/change.ts` line 51; `model/result.ts` line 13 | `SvgModel { kind: 'svg', root: SvgElement }`, `SvgElement` with children; an SVG change detail of kind attribute, style or geometry; `ComparisonResult.pictureView.areas` (SVG only, never counted, SPEC 3.9) |
| Library choice | `packages/engine/README.md` | "`dompurify` (SVG profile) then `DOMParser`; drawn via canvas". Not installed. See decision 7: neither `DOMParser` nor DOMPurify works inside a Web Worker |

### 1.4 The picture engine (Stage 5)

| What | Where |
| --- | --- |
| Comparison, file-type free | `compare/pictures/compare.ts`: `comparePictures(old: Raster, new: Raster, options)` gives `findings`, `differenceMap`, `frame`, `alignment`; `regroupPictures` for the slider; `comparisonFrame` |
| Alignment | `compare/pictures/align.ts` (decisions 107, 108, 129), `fft.ts` (plain JavaScript) |
| Measure, tolerance, edge band | `compare/pictures/measure.ts` (decisions 95, 97, 100, 102, 129) |
| Different sizes | `compare/pictures/match.ts` (decision 124) |
| Grouping, crops | `compare/pictures/group.ts` (decision 96), `crop.ts` |
| Thresholds | `compare/pictures/settings.ts` (`SENSITIVITY` 0.1235, decision 112) |
| Cards | `compare/image.ts` (Area and move cards), `compare/picture.ts` (file facts) |
| Worker | `worker/compare.worker.ts`, `worker/pictures.ts` (the move for the views), `worker/handler.ts` (regroup) |
| Views | `apps/web/src/PictureView.tsx`, `pictureGeometry.ts`, `pictureSources.ts`: two `PictureSource`s (blob URL or upright `Raster`), a move, a box list. The header comment says Stage 6 can hand it PDF pages and SVG drawings |

### 1.5 Answer key for this stage

Eleven pairs exist and are listed "Not scored yet, Stage 6" by `npm run eval`:

| Pair | Expected (from its `expected.json`) |
| --- | --- |
| `pdf-04-page-added` | Page added, Page 3, "Appendix: weather log" (old 3 pages, new 4) |
| `pdf-05-pages-reordered` | Page moved, Page 4 to Page 2, "Bearings" (one card) |
| `pdf-06-image-swapped` | Image changed, Page 2 |
| `pdf-07-layout-shifted` | Page layout changed, Page 1 (a paragraph drawn 36 pt further right) |
| `docx-05-image-swapped` | Image changed, Under "Monthly chart" |
| `svg-01-colour-changed` | Element changed `g#logo › rect#badge`, fill; picture area Area 1 · top left |
| `svg-02-shape-added` | Element added `g#logo › ellipse`; picture area Area added · middle right |
| `svg-03-source-reordered` | Element moved `circle#dot` (child 2 to child 4); `pictureAreas: []` (looks identical) |
| `svg-04-text-edited` | Text changed `text#caption` "Version 1" to "Version 2"; picture area bottom right |
| `svg-05-shape-moved` | Element moved `circle#dot` (cx=300 cy=80 to cy=160); picture side unscored (OQ-14) |
| `unsafe-04-svg-with-script` | No change; `mustStrip`: the script element and the `onload` attribute; `mustRender: true` |

---

## 2. Scope

In the ROADMAP order. Exactly the ROADMAP scope.

**(i) PDF pages as pictures.** Each page is also drawn as a picture, which
catches what the text misses:
- a page added or removed (Page added, Page removed, SPEC 3.5);
- pages in a different order, as Page moved, not as everything changing;
- an image swapped (Image changed, "Page 7");
- content shifted on the page (Page layout changed).

The notice "Pictures and page layout in PDF files aren't compared yet" is
removed. The five image views work page by page (VIEW-13).

**(ii) Word images and structural layout.** Pictures inside Word files are
compared, and the picture notice is removed (decision 64). Structural layout
(breaks, page orientation, tables) is compared. Exact Word page layout stays
out: it needs the server helper (ROADMAP Stage 10).

**(iii) SVG both ways.** Cleaning first (SVG-1), then the inside-the-file
comparison (SVG-2, SPEC 3.9), then the visual comparison through the picture
engine (SVG-3), shown as a view that is never counted, with a source view
(SVG-4, VIEW-11). SVG leaves `NOT_BUILT_YET`; the temporary message, the
table and its test are deleted (CLAUDE.md).

**Done when** (ROADMAP): all 8 formats work, and the eleven Stage 6 pairs are
scored at 0 missed and 0 false alarms with every scored pair still at 0 / 0.

**Proposed, needs approval (not scope):**
- P1. PDF Image added, Image removed, Image moved and Image resized. SPEC 3.4
  and DOC-6 list them for documents; the ROADMAP's PDF list names only "an
  image swapped". The same image-rectangle work (Part D) finds them at little
  extra cost. Recommended: approve (see decision 5).
- P2. Word Image moved and Image resized (same reason, Part G).
- P3. A page picker that also lists which pages changed (VIEW-13 says only
  "one page at a time").
- P4. PDF page rotation (decision 70 says a rotated page is not corrected
  for). Drawing respects `/Rotate`, so a rotation-only change would show as
  Page layout changed. Recommended: leave as a known limit.

---

## 3. Browser limits and risks

### 3.1 Drawing a PDF page to pixels

- **Library:** pdf.js 6.4.299 (already pinned, decision 65), `page.render`
  into a canvas, then `getImageData`. No new dependency.
- **Where:** in the comparison worker with an `OffscreenCanvas` (decision 1).
  Today the reader passes `isOffscreenCanvasSupported: false`; drawing needs a
  canvas factory for `OffscreenCanvas`. The readback guard of Stage 5 plan 3.1
  (a browser that alters canvas data) applies here too.
- **WebAssembly:** none is allowed. pdf.js needs `openjpeg.wasm` for JPEG 2000
  images and `jbig2.wasm` for JBIG2 scans; it ships plain-JavaScript fallbacks
  (`openjpeg_nowasm_fallback.js`, `jbig2_nowasm_fallback.js`) and `qcms` for
  colour profiles. Checked in Part B, in Chromium with our policy: with
  decision 65's settings as they are (`useWasm: false`, no `wasmUrl`), a
  JPEG 2000 and a JBIG2 image are drawn blank (0 non-white pixels). With
  `wasmUrl` pointing at our own copy of `pdfjs-dist/wasm/`, pdf.js uses the
  plain-JavaScript fallbacks and both match the Flate reference (23,886 of
  23,886 dark pixels). The fallbacks hold no `eval` or `new Function`; no
  `.wasm` file is needed (SPEC decision 131).
- **Factories and files (SPEC decision 131):** pdf.js in a worker needs three
  factories of our own (an `OffscreenCanvas` canvas factory, a no-op filter
  factory, a binary-data factory using plain `fetch`), the standard fonts
  served with `standardFontDataUrl`, and the two fallback files served with
  `wasmUrl`. The readback is exact (0 bytes differ on a random pattern).
- **Size of one page:** A4 at 150 dpi (scale 2.0833) is 1240 x 1755 = 2.2 MP;
  US Letter 1275 x 1650 = 2.1 MP, 8.4 MB of RGBA.
- **Speed and memory, Node, 300 pages** (`pdf-real-01`'s two pages repeated
  to 300, US Letter, text only; `render.mjs`):

  | scale | page size | total | median per page | slowest page | peak RSS |
  | --- | --- | --- | --- | --- | --- |
  | 1 (72 dpi) | 612 x 792 | 7.4 s | 24 ms | 126 ms | 182 MB |
  | 2.0833 (150 dpi) | 1275 x 1650 | 9.7 s | 31 ms | 152 ms | 227 MB |
  | 1, all 300 pages kept | 612 x 792 | 8.9 s | 26 ms | 141 ms | 785 MB |

  These figures are for one 300-page file. A comparison has two files, so
  the worst case is about twice that: about 15 s at 72 dpi to draw both
  files, plus the 150 dpi redraws of every pair of pages that differs (up to
  about 19 s more if every page differs), plus the picture comparisons.

  So pages must not all be kept: at 150 dpi, 300 kept pages would be about
  2.5 GB. Plan: draw, take what is needed (a small fingerprint for matching,
  section 3.2), and let the pixels go; draw again at 150 dpi only for pairs
  of matched pages whose fingerprints differ, and on demand for the views.
  These numbers are text pages in Node with Skia.

  **Chromium, in the worker** (Part B, the same 300-page file, standard
  fonts served): 10.5 s at 72 dpi and 22.6 s at 150 dpi (2.3 times Node at
  150 dpi), renderer peak 298 MB. Fingerprints of a pair of 300-page files
  (72 dpi draw, text hash, image hashes, 32 x 32 thumbnail, pages released):
  13.6 s and 11.3 s in the worker, about 25 s, renderer peak 338 MB; about
  94 MB from the first file had not been returned when the second started.

  **Worst case with the compares** (computed from those figures; the
  compares are the Node figure of 3.3, 0.5 to 0.9 s per changed page, not
  timed in the browser): a 300-page text pair with every page changed, no
  cap: about 25 s of fingerprints, 2 x 22.6 s of 150 dpi redraws and 150
  to 270 s of compares, about 220 to 340 s (4 to 6 minutes). With the cap
  of SPEC decision 141 (at most 50 changed pages drawn): about 25 s, plus
  100 page redraws at about 75 ms each (about 7.5 s), plus 25 to 45 s of
  compares, about 58 to 78 s.

  **Image-heavy scans** (Part C0, `review-shots/s6c0.md`; SPEC decisions
  142 to 145). Part B2 measured 228 s for the fingerprints of a 300-page
  pair of full-page grey JPEGs; C0 found why: pdf.js decoded every image
  twice (`getOperatorList` and `render` use different cache keys), and
  SHA-256 of the full decoded pixels took about a fifth of the time. With
  one render per page (images read from `page.objs`, decision 142), a fast
  64-bit hash (decision 143) and several workers (decision 144), time in
  the workers for a 300-page pair (median of 3):

  | pair | workers | time | renderer peak |
  | --- | --- | --- | --- |
  | grey scan, US Letter, 1700 x 2200 JPEG a page (A300) | 4 | 49 s | 731 MB |
  | colour scan, A4, 2480 x 3508 JPEG a page (C300) | 4 | 53 s | 1.26 GB |
  | colour scan (C300) | 2 | 61 s | 917 MB |

  Part C2 (2026-11-02, the built service, the files given as disk-backed
  Files, so each page worker reads its own bytes; `review-shots/s6c2.md`).
  That the page and the comparison worker hold none during page reading is
  true for the check page only: the real app's page keeps the file bytes it
  read when the files were chosen (about 84 MB for the C300 pair), so its
  peak is higher than these figures by about that much:

  | pair | workers | time (min / median / max) | renderer peak |
  | --- | --- | --- | --- |
  | A300 | 4 (the rule) | 60.5 / 66.8 / 79.8 s | 665 to 675 MB |
  | A300 | 1 | 126.0 / 130.4 / 180.9 s | 285 to 289 MB |
  | A300, Part C0's own flow, same session | 4 | 63.2 / 67.5 / 86.2 s | 738 to 763 MB |
  | C300 | 2 (the rule) | 96.7 / 109.2 / 115.9 s, machine loaded | 838 to 905 MB |
  | text300 against itself | 1 | 21.4 / 23.5 / 29.5 s | 297 to 302 MB |
  | text300 against itself | 4 | 11.9 / 18.0 / 18.7 s | 429 to 444 MB |

  So colour scans use 2 workers, which keeps the renderer at 838 to 905 MB. These are the page
  reads only; the 150 dpi redraws and the picture compares come on top
  (decision 145: a worst case of about 2 minutes, an estimate, not
  measured). Phones, Firefox and Safari were not measured (ROADMAP
  Stage 10).
- **Fonts:** a PDF that does not embed its fonts is drawn with pdf.js's
  standard fonts. The same on both sides, so not a false change, but the
  picture can differ from the user's PDF viewer.

### 3.2 Matching pages, and moved pages

The rule (decision 3):
1. Each page gets a text fingerprint (its normalised words, from the text the
   reader already has) and a picture fingerprint (a small grey thumbnail,
   for example 32 x 32 of the 72 dpi drawing).
2. Pages are paired in order by the longest common run of equal
   fingerprints, as the text comparer pairs paragraphs (decision 1 of
   ROADMAP Stage 1: a move is Modified, "Moved").
3. A page that pairs out of order is Page moved, with old and new page
   linked. A page with no partner is Page added or Page removed, one card,
   its own paragraphs not listed (SPEC 3.5).
4. Paired pages are compared by text (as today) and by picture (3.3).

Measured on the answer key (`pages.mjs`, 150 dpi, `comparePictures` at the
default): `pdf-04` old page 3 against new page 4 (the same page pushed down
by the insert): 0 areas; `pdf-05` old page 4 against new page 2 (the moved
page): 0 areas; `pdf-05` old page 2 against new page 2 (different pages): 6
areas. So the picture alone separates same from different on these pairs,
and the text fingerprint makes the pairing exact.

Risk: two identical pages (blank pages, repeated forms). The later copy is
reported, as decision 12 does for paragraphs.

Risk: a small picture changes but the thumbnail does not. A 32 x 32
thumbnail of a whole page can look the same when only a small logo or
figure was swapped. So the fingerprint also holds a hash of the bytes of
every image the page draws (decision 2).

Risk: an edited page has no equal partner. If the fingerprints are only
equal or not equal, a page with one edited sentence has no match and would
be reported as Page removed plus Page added. So pages left unpaired inside
a gap between matched runs are paired by how alike they are (their word
shingles first, then the picture), and only a page with no alike partner is
added or removed (decision 3).

### 3.3 A page picture through the picture engine without false areas

What protects us:
- Same renderer, same settings, same size on both sides: the two drawings
  of an unchanged page are identical pixels. Measured: `pdf-01` page 1 drawn
  twice, 0 areas; `pdf-04` page 1 old against new, 0 areas.
- Same-size pairs are compared pixel to pixel with no tolerance (decision
  102), and decisions 92, 95, 111, 124 and 129 handle size and moves. Two
  pages of different paper size are a different-size pair (decision 124,
  edge band of 129), and the page size change itself is Page layout changed,
  not areas.
- A page's areas are never shown as Area cards. They are turned into:
  - Image changed (or the proposed Image added, removed, moved or resized)
    when they fall on an image rectangle from `getOperatorList` (decision 5);
  - Page layout changed when the page's text is the same words in the same
    order but the pixels differ (decision 4);
  - nothing extra when the text comparer already reported a text change on
    that page (the text card is the change; the picture is evidence).

Measured: `pdf-06` page 2 (image swapped) gives 6 areas, the largest
60 x 281 px, all inside the picture; `pdf-07` page 1 (one paragraph 36 pt
right) gives 3 areas and no whole-page move (the move is local). So areas
must be gathered into one card per image and one per page, never counted
one by one. Time per changed page: 0.5 to 0.9 s at 2.2 MP; unchanged pages
0.1 to 0.2 s. At 300 changed pages that would be minutes, so only pages
whose fingerprints differ are compared at 150 dpi (decision 2).

Risk: anti-aliasing differs when the same text is drawn at a sub-pixel
offset (decision 124's finding on re-rendered text, `doc-pdf-2x`: 215 false
areas). Inside one PDF engine at one scale this cannot happen for unchanged
content, but a paragraph that moved by a fraction of a point will speckle.
Decision 4 makes that one Page layout changed card, not areas.

Risk: page numbers change the picture. When a page is inserted, every later
page's "Page N of M" footer is drawn differently, although the text comparer
treats the page number as a field (decision 75). Without care, every later
page would be Page layout changed. So the header and footer bands (the
bands decision 75 finds) are left out of the picture comparison (decision 4).

### 3.4 SVG cleaning (SVG-1)

- **Where:** in the comparison worker, as a plain allow-list over our own
  XML parser (decision 7). `readers/docx/xml.ts` already enforces decision
  48: no DOCTYPE (so no entities, no billion laughs), depth at most 256
  (`LIMITS.xmlMaxDepth`). The rules live in `readers/xml.ts`, which the Word
  reader and the SVG reader share. **Changed in Part I (SPEC decision 151),
  for SVG files only:** a DOCTYPE with no internal subset (no `[ ... ]`) is
  accepted and ignored, because a real SVG file often names the SVG 1.1 DTD
  and nothing is ever fetched; a DOCTYPE with an internal subset is still
  refused as unsafe. The Word reader is unchanged: any DOCTYPE in a Word part
  is still unsafe.
- **What is stripped, before anything else:** every element not on the SVG
  allow-list (`script`, `foreignObject`, `iframe`, `object`, `embed`, `audio`,
  `video`, `animate*`, `set`, `handler`, `listener`); every `on*` attribute;
  `href` and `xlink:href` that are not `#fragment` or a `data:image/png`,
  `jpeg` or `webp` URL; `style` and `<style>` content with `url(` other than
  `#fragment`, `@import`, `expression(`; processing instructions; external
  `use`, `image`, `feImage`, fonts and CSS.
- **How it is drawn:** the cleaned text, never the user's file, becomes a
  blob URL drawn by the page in an `<img>` (decision 7). An SVG drawn as an
  image runs no script and fetches nothing, a second wall behind the
  cleaner. `img-src 'self' data: blob:` already allows it; the CSP does not
  change.
- **Tests:** `unsafe-04-svg-with-script` must strip the `script` element and
  the `onload` attribute, render, and report no change. Unit tests for each
  stripped item, and new safety pairs (section 5: external reference, entity
  bomb, huge canvas, `foreignObject`). A test that the drawn result makes no
  network request (Chromium, Part K).

### 3.5 Limits (decision 5)

| Limit | Where checked | Stage 6 effect |
| --- | --- | --- |
| Any file 50 MB | `intake/intake.ts` | Unchanged |
| PDF and Word 300 pages | `readers/pdf/read.ts` line 304, `readers/docx/read.ts` lines 37, 46 | Unchanged. Chromium (3.1): fingerprints of a 300-page text pair about 25 s (Part C2: 12 to 19 s with 4 workers), 150 dpi 22.6 s per file. Worst case with compares, every page changed: about 4 to 6 minutes with no cap, about 58 to 78 s with the 50-page cap (SPEC decision 141). An image-heavy 300-page scan pair: 60 to 80 s (grey, 4 workers) and 56 to 116 s (colour, 2 workers, depending on machine load) for the page reads alone (Part C2; SPEC decisions 142 to 145; Part B2 measured 228 s before) |
| SVG 10 MB | `intake/intake.ts` line 41 | Unchanged; the cleaner and parser also stop at depth 256 and a cap on element count (decision 8) |
| Images 50 MP | Stage 5 readers | Word pictures go through the same readers, so the limit and the 120 MP ceiling (decision 94) apply to each embedded picture |
| Phone warning 100 pages | not built (ROADMAP Stage 10) | Unchanged |

---

## 4. Parts

Order: B (spike), C, D, E, F, G, H, I, J, K. C to F are PDF, G and H Word,
I to K SVG. G to K do not depend on C to F, except that F's page views are
reused by K. Every part keeps all 108 scored pairs at 0 missed and 0 false
alarms, keeps every `expected.json` unchanged, and runs `npm run eval:slow`
before sign-off when engine code changed.

### Part B: spike, PDF pages in the browser (riskiest, first)

**Done (2026-10-29, `review-shots/s6b.md`), with Part B2
(`review-shots/s6b2.md`).** Drawing in the worker works under our policy
with three own factories, served fonts and fallback files (SPEC decision
131). Trigger 2 fired (Node and Chromium pixels differ) and was settled by
the test strategy of SPEC decision 139. Part B2 found that the policy
reached the worker only as an HTTP header, and made the host send it (SPEC
decision 140). What Part B planned:

**Goal:** prove in Chromium on the production build, with our CSP, that the
comparison worker can draw PDF pages with pdf.js into an `OffscreenCanvas`,
read them back, and get the same pixels as Node.

**Files likely touched:** scratch only, plus a throw-away branch of
`readers/pdf/read.ts` in a scratch copy. No repo change.

**Measure:** per page time and peak memory for 1, 50 and 300 pages at 72
and 150 dpi; the readback guard; Node against Chromium pixel parity on
`pdf-01` to `pdf-08` (count of differing pixels, largest byte); a PDF with
a JPEG 2000 image and one with JBIG2 (built in scratch) with WebAssembly off;
Firefox if available.

**Done when:** a written report with those numbers.

**What would change the plan:**
- Chromium refuses to draw in the worker with our CSP, or pdf.js needs
  WebAssembly with no working fallback: pages are drawn on the page's main
  thread instead (decision 1, other choice), or such images are a known
  limit.
- Node and Chromium pixels differ on unchanged pages: tests must run in the
  browser, or a tolerance is needed (a new SPEC decision).
- 300 pages take over about 60 s or 1 GB in Chromium: fingerprints come from
  the text only, and pictures are drawn only for paired pages whose text
  differs or that hold images.

**Model: Opus.**

### Part C: PDF pages added, removed and moved

**Goal:** page fingerprints and matching (3.2, SPEC decisions 132, 133);
Page added, Page removed and Page moved cards; the paragraphs of an added or
removed page not listed.

Part C is done in two parts (2026-10-31):
- **C1, the page-reading service.** Records SPEC decisions 142 to 145 from
  Part C0. One service, used in the comparison worker and in Node tests,
  that opens a PDF with decision 65/131's options and reads each page with
  one 72 dpi render (decision 142): page size, text hash and normalised
  text (without the header and footer bands of decision 75, whose
  rectangles are kept for later), a 32 x 32 thumbnail, the images
  (place, size, the fast hash of decision 143; an image mask looked up in
  `page.objs` by its id, never hashed as pixels) and a "slow path used"
  flag; the slow path where decision 142 says. Several workers
  (decision 144), with progress ("Reading page N of M") and Cancel. A
  Chromium check in `tools/browser-checks/`. No pairing, no cards, no
  views, no 150 dpi redraw.
- **C2, the pairing and the cards.** Pairing (decision 133), Page added,
  Page removed and Page moved, the paragraphs of unpaired pages left out,
  `pdf-04` and `pdf-05` scored. Step 0 first (2026-11-02): the page
  reading takes Blobs (each page worker reads its own bytes; the
  comparison worker holds no file during page reading, though the real
  app's page keeps the file bytes, about 84 MB for C300; a worker closes a
  file before it opens the other), a file changed on disk gives
  `MESSAGES.fileUnreadable`, the large-image rule samples the first,
  middle and last pages, and the JPEG 2000 and JBIG2 fallbacks are drawn
  in the Chromium check. The pairing is `compare/pages.ts`.

**Also in scope (from Part B and B2):**
- Page drawing in the worker by SPEC decision 131: the three factories
  (an `OffscreenCanvas` canvas factory, a no-op filter factory, a
  binary-data factory using plain `fetch`); pdf.js's standard fonts
  (`pdfjs-dist/standard_fonts/`) served from our own site and passed as
  `standardFontDataUrl`; the two no-WebAssembly fallback files
  (`openjpeg_nowasm_fallback.js`, `jbig2_nowasm_fallback.js`) served from
  our own site and found through `wasmUrl`. Decision 65's option list
  changes as decision 131 says.
- The test strategy of SPEC decision 139: Node tests assert areas, cards,
  pairing and same-run hashes only, never exact pixels or thumbnail values,
  never a Node drawing against a stored browser drawing; plus a short
  Chromium check in `tools/browser-checks/` before sign-off.
- The image-heavy scan result of Part B2 (3.1): fingerprints of a 300-page
  pair of full-page JPEGs took 228 s in the worker. Settled by Part C0 and
  SPEC decisions 142 to 145 (one render per page, a fast hash, 2 to 4
  workers), built in C1; measured again in C2 (SPEC decisions 144 and 145).
- In the first engine commit of Stage 6: fix the stale comment at
  `compare/pictures/compare.ts` line 47 ("Kept for the slider and the
  difference view"), which still mentions the Difference view removed by
  SPEC decision 130.

**Files touched:** C1: `readers/pdf/pages.ts`, `pagePool.ts`, `hash.ts`,
`factories.ts`, `worker/pages.worker.ts`, the `pages` request,
`apps/web/vite.config.ts` (the fonts and fallback files served from our own
site), `tools/browser-checks/pdf-pages*`. C2: `readers/pdf/pagePool.ts`,
`worker/`, `model/messages.ts`, a new `compare/pages.ts`, wired into
`compare.ts`, `compare/text.ts` (the paragraphs of added and removed pages
left out) and `apps/web/src/Home.tsx` (the Files to the worker, "Reading page
N of M", `pageProgress.ts`); `readers/pdf/layout.ts` (decision 76 joining) and
`read.ts` (each line's largest size, the shared warning listener).

**Tests:** fingerprint and matching unit tests (insert, delete, swap,
duplicate pages, two moves), by decision 139; `pdf-04`, `pdf-05` scored; a
Chromium check of the PDF pairs.

**Done when:** `pdf-04` and `pdf-05` at 0 / 0; `pdf-01` to `pdf-03`,
`pdf-08`, `pdf-real-01`, `pdf-real-02`, `unsafe-01`, `unsafe-05` unchanged.

**Model: Opus.**

### Part D: PDF images

**Goal:** image rectangles from `page.getOperatorList` (paint-image
operators and their transform), a picture comparison of paired pages, and
Image changed on a page; with approval (P1), Image added, removed, moved and
resized.

Settled in Part C2 (2026-11-02): SPEC decision 135 now says what decision
142 does: an image's place is its drawn box on the 72 dpi page, not the
operator list's transform matrix. Only pages that fall back to the slow
path have the operator list.

**Files likely touched:** `readers/pdf/read.ts`, a new `compare/pageImages.ts`,
`compare/pictures/` used as is.

**Tests:** rectangle extraction on generated PDFs; areas inside one
rectangle make one card; `pdf-06` scored.

**Done when:** `pdf-06` at 0 / 0, and every PDF pair of Part C still 0 / 0.

**Model: Opus.**

### Part E: PDF page layout, and the notice removed

**Goal:** Page layout changed (decision 4) on a paired page whose text is
unchanged but whose drawing differs; the `pdfPicturesAndLayout` flag, its
message and its `INFO_NOTICES` entry removed (decisions 77, 83).

**Files likely touched:** `compare/pages.ts`, `readers/pdf/layout.ts`,
`model/document.ts`, `model/messages.ts`, `compare.ts`,
`apps/web/src/Result.tsx`, their tests.

**Tests:** a paragraph moved sideways, a page size change, an unchanged
re-save; `pdf-07` scored.

**Note from Part C2:** decision 134 masks only page-number lines, so an
edited header or footer would give a false "Page layout changed" card on
every page. Mask every header and footer band line (the rectangles kept by
`pageFingerprints`), not only the page-number ones.

**Measure:** the 150 dpi redraw and picture-compare time on the 300-page
scan pairs of Part C0 (grey and colour, every page changed, up to the cap
of SPEC decision 141), in Chromium, and replace the 2-minute estimate of
SPEC decision 145 with the measured figure.

**Also in scope (owner decision, 2026-11-05, after Part D):**
- Build SPEC decision 145's early page cards: Page added, Page removed and
  Page moved are shown before the picture compares finish (SPEC 146 (i)).
- Measure the Part D worst case with no redraw cap in Chromium (SPEC 146
  (h)): 300 text pages with every picture re-encoded, the small chart and a
  full-page picture on each page. If the total is over 3 minutes, bring the
  owner options (a cap, or faster cut-out compares); do not choose one.

**Done when:** `pdf-07` at 0 / 0; no PDF result shows the notice; all PDF
pairs 0 / 0.

**Model: Opus.**

### Part F: PDF page views

**Goal:** a PDF result gets the five picture views for one page at a time
(VIEW-13), next to Side by Side and Redline for the text, with a page
picker; a page is drawn when it is shown and let go afterwards (PRV-6).

**Files likely touched:** `apps/web/src/Result.tsx`, `PictureView.tsx` (no
change expected: it already takes two sources, a move and boxes), a new
`apps/web/src/PagePicker.tsx`, `worker/` (draw a page on request),
`tools/browser-checks/`.

**Tests:** screen tests for the tab row of a PDF result and the picker;
a browser check that each of the five views renders page 2 of `pdf-06`.

**Done when:** browser check passes with no page or console errors, and the
memory after opening 20 pages in turn is within 100 MB of the first.

**Built (2026-11-06, SPEC decision 148):** as planned, with these changes: the
worker also sends each PDF result's page list and the box of each image card
beside the cards (`pdfPages`), because a card has no box; `PictureView.tsx`
got one small change (an optional missing side, for a page only one file has).
Browser check `tools/browser-checks/page-views.mjs`.

**Model: Opus.**

### Part G: Word pictures

**Goal:** read picture bytes (`a:blip r:embed` and `v:imagedata r:id`
through the package relationships), make `DocumentImage` blocks with their
display size, compare them by the Stage 5 readers and `comparePictures`;
Image added, Image removed, Image changed (and with approval P2, moved and
resized); remove the picture notice (decision 64). Pictures in headers and
footers are compared in their band.

**Files likely touched:** `readers/docx/body.ts`, `headers.ts`, `read.ts`,
`opc.ts`, `compare/text.ts` (image blocks in the story), a new
`compare/docImages.ts`, `model/messages.ts`, `compare.ts`, `Result.tsx`.

**Tests:** pictures in body, header, table cell; EMF or WMF pictures (not
readable: decision 6); identical bytes are equal without decoding;
`docx-05` scored.

**Done when:** `docx-05` at 0 / 0 and every other docx pair (`docx-01` to
`docx-10`, `unsafe-03`, `unsafe-06`, `unsafe-07`) unchanged.

**Built (2026-11-06, SPEC decision 149):** with decision 5's Image moved and
Image resized. The owner chose the four design options and approved ten
defaults on 2026-11-06 (decision 149). Changes from the plan: the reader
fetches picture bytes in a new `readers/docx/pictures.ts`, not `opc.ts`
(which only keeps a link's target now); the text comparer takes the picture
cards through a new `extra` argument instead of lining images up itself;
`view/word.ts` shows each picture as a placeholder row; the catalogue lets
the Image labels use the table-row, header and footer forms. `docx-05` and
the new `docx-11` to `docx-14` scored. Browser check
`tools/browser-checks/word-pictures.mjs`.

**Model: Opus.**

### Part H: Word structural layout

**Goal:** breaks and page orientation and size per section, by the labels
decision 6 approves; tables already compare (Stage 4), so "tables" here is
only a table's own layout if decision 6 says so.

**Files likely touched:** `readers/docx/body.ts` (`w:pgSz`, `w:pgMar`,
`w:orient`), `compare/` (a section layout comparer).

**Tests:** portrait to landscape, a page break added, unchanged files with
different section XML order.

**Done when:** the new pairs of section 5 for this part at 0 / 0; every
docx pair unchanged.

**Built (2026-11-06, SPEC decision 150):** as planned, with the owner's six
design answers (all the recommended options, 2026-11-06). `w:pgSz`,
`w:orient` and `w:pgMar` are read per section with bounded numbers in
`readers/docx/body.ts` and put on `DocumentModel.sections` (`SectionLayout`);
`compare/sectionLayout.ts` emits one Page layout changed card per paired
section whose canonical page (exact twips, orientation from width vs height)
differs, at the new "Section N" location (SPEC section 5). Only orientation and
size count: margins and columns are read but not compared, a section added or
removed is paired by order with no card, a page or section break added or
removed gives no card (Stage 4 decisions 42 and 45 cover it), and Side by Side
and Redline draw no mark (the card jumps nowhere, NAV-1, like a whole-file
card). The same layout in a different XML order, or with `w:orient` present or
absent, gives no card. Follow-up (2026-11-07): a section with a valid page size
in only one file is now one Page layout changed card with "not set" for the
side that sets none, while a section with no valid size in either file gives no
card. `docx-15-orientation` and the new `docx-16-page-size`,
`docx-17-layout-reordered`, `docx-18-layout-invalid` (both sides without a
valid size) and `docx-19-page-size-not-set` (only one side with a valid size)
scored at 0 / 0; every earlier docx pair unchanged. Engine tests in
`compare/sectionLayout.test.ts`, screen tests in `apps/web/src/Result.test.tsx`,
browser check `tools/browser-checks/word-layout.mjs`. Real Word files were not
checked (hand-built only, as in Part G).

**Model: Opus.**

### Part I: SVG cleaning and reading

**Goal:** the SVG reader: parse with our XML rules, clean (3.4), build the
`SvgModel`; refuse what is unsafe with the existing message.

**Files likely touched:** new `readers/svg/read.ts`, `clean.ts`;
`readers/docx/xml.ts` moved or shared; `compare.ts` reader table (SVG stays
in `NOT_BUILT_YET` until Part K).

**Tests:** one unit test per stripped item; `unsafe-04` cleaned text has no
script and no handler; the new safety pairs of section 5.

**Done when:** all SVG unit tests pass; `unsafe-04` scored through
`compareWithUnfinishedReaders`.

**Built (2026-11-09, SPEC decision 151):** as planned, with the owner's eleven
design answers (all the recommended options, 2026-11-09). The XML rules are
now shared in a new `readers/xml.ts` (no DOCTYPE, depth at most 256, damaged
XML), which `readers/docx/xml.ts` uses as it did; the SVG reader is
`readers/svg/read.ts` with the cleaner in `readers/svg/clean.ts`. A DOCTYPE
with no internal subset is accepted and ignored for SVG files only (nothing
is fetched, and the cleaned file has no DOCTYPE in it); a DOCTYPE with an
internal subset is still refused as unsafe, and the Word reader is exactly as
it was (any DOCTYPE in a Word part is unsafe). The cleaner
is an allow-list of elements and attributes: an element that is not on the
list is dropped with its children, an attribute that is not on the list is
dropped, every `on...` attribute is dropped, a `href` outside the file is
dropped (the element stays), a `style` attribute and a `<style>` element keep
their CSS without the declarations that point outside the file or run code,
and comments, processing instructions and `<metadata>` are dropped while
`<title>` and `<desc>` stay. New limit: at most 100,000 elements in a file
(`LIMITS.svgMaxElements`), more is refused as unsafe. A file that is not
well-formed XML is damaged; a DOCTYPE with an internal subset, too deep a
nesting or too many elements are unsafe. `SvgModel` keeps its element tree as it was and
gains `cleaned` (the text Part K draws) and `size` (the SVG's own size);
`picture` is optional until Part K. `compare.ts` gets an SVG branch that
reads and cleans both files and returns no cards (Part J compares them);
SVG stays in `NOT_BUILT_YET`, so the site does not offer it. The front desk
now recognises an SVG whose DOCTYPE has an internal subset, so the entity
bomb reaches the reader and is refused as unsafe. `unsafe-04` is scored;
`unsafe-11` and `unsafe-13` are scored; `unsafe-10` and `unsafe-12` are made
but wait for Part K.

**Model: Opus.**

### Part J: SVG inside the file

**Goal:** Element added, removed, changed, moved and Text changed (SPEC 3.9)
by matching elements (id first, then path of tag and position, then content).

**Files likely touched:** new `compare/svg.ts`, `model/location.ts` (the
`g#logo › rect#badge` form is already in SPEC 5; confirm the writer).

**Tests:** `svg-01` to `svg-05` source side scored.

**Done when:** the source side of `svg-01` to `svg-05` at 0 / 0.

**Built (2026-11-09, SPEC decision 152):** as planned, with the owner's
fifteen design answers (all the recommended options, 2026-11-09) and the
matching order the owner refined and approved afterwards. The comparer is a
new `compare/svg.ts`: the two cleaned trees are compared element by element.
Elements are matched by id, then by their exact content, then by their place
in the file, and last by how alike they are (never two elements of a
different tag); the two leftover steps pair only elements that are the same
element (alike, or with a different own text), so two unrelated elements of
the same tag are one removed and one added (the owner's follow-up). **The plan puts path before content; the built order matches
exact content before path, because an element inserted before an unchanged
sibling would otherwise give a false Element changed plus a wrong Element
added.** The owner approved that reading; decision 152 (b) says it plainly.
The cards are the five of SPEC 3.9: Element added, Element removed, Element
changed (naming every property that differs, the attributes and the style
declarations read as one list, so `fill="red"` against `style="fill:red"` is
not a change, decision 138), Element moved (on the canvas: "cx=300 cy=80" to
"cx=300 cy=160"; in the file: "child 2 of g#logo" to "child 4 of g#logo") and
Text changed. A whole group is one card, its children are not listed again.
The elements are compared by their local name and the namespace declarations
are never compared. The root `svg` is compared like any other element, at
"svg". The work grows with the number of elements and not with its square
(hash maps and a longest increasing run, never a table over all the pairs), a
gap of more than 200 unmatched children is not paired by similarity, and the
cancel signal is checked between every element and every level. Measured: two
files of 100,000 elements are read in about 1.9 s each and compared in about
1.5 s. `model/location.ts` already wrote the `g#logo › rect#badge` form (and
the `path (2nd)` of SPEC section 5), so it was not changed. The source side
of `svg-01` to `svg-05` and the two new pairs `svg-06-reformatted` and
`svg-07-style-vs-attribute` are scored; the picture side waits for Part K.
SVG stays in `NOT_BUILT_YET`, so the site does not offer it. Engine tests in
`compare/svg.test.ts` (25 tests).

**Model: Opus.**

### Part K: SVG as a picture, the source view, and SVG on the site

**Goal:** the page draws both cleaned SVGs (decision 7) at the size of
decision 8, sends the pixels to the worker, `comparePictures` gives the
`pictureView.areas`, never counted; the five views and a source view
(VIEW-11); the "looks identical" or "N areas look different" line (SPEC
3.9); SVG leaves `NOT_BUILT_YET`, and the temporary message, the table and
its test are deleted.

**Files likely touched:** `apps/web/src/` (drawing, the source view),
`worker/`, `compare.ts`, `model/messages.ts`, `Home.tsx` message text,
`tools/browser-checks/`.

**Tests:** `svg-01` to `svg-04` picture areas scored, `svg-05` source only;
browser check: no network request while an SVG is shown.

**Done when:** all eleven Stage 6 pairs at 0 / 0 in `npm run eval`, all 8
formats on the production site, browser check passes.

**Built (K1, 2026-11-09, SPEC decision 153):** the owner split Part K into K1
(the engine and the drawing) and K2 (the views, the source view, and SVG on the
site), and answered the eight design questions in one go. K1 is built: the
drawing rules and the picture comparison of two drawings
(`packages/engine/src/compare/svgPictures.ts`), the drawing request in the
result (`pictureDraw`), the `svg-pictures` request in the worker, the page's
drawing (`apps/web/src/svgDrawing.ts`), and the Node drawing the answer key
uses (`readers/svg/draw.node.ts`, sharp). The size is decision 8 with the
owner's reading: the **longer side at most 4,000 px and at least 512 px**, so
400 x 300 is drawn at 512 x 384, and both sides are drawn at the **old file's**
canvas. The areas are in the file's own units, never counted, and the
plain-words line ("These look identical." / "N areas look different.") is a
MESSAGES entry in the engine. The cleaner now drops an element that can only
draw what it references (`image`, `use`, `feImage`) whole when its reference
points outside the file, which changes decision 151 (a). The picture areas of
`svg-01` to `svg-04` are scored, `svg-05`'s picture side stays unscored
(OQ-14), and `unsafe-10` and `unsafe-12` are scored (`unsafe-12`'s
expected.json is the one that changed: the canvas size is a change in the
file). SVG stayed in `NOT_BUILT_YET`, so the site did not offer it and **no
browser check of the site was run**; that is K2's. The drawing itself was
checked in Chromium on its own (`tools/browser-checks/svg-drawing.mjs`): the
browser's areas are the same as Node's in number, label and place, and no
request leaves the page.

**Built (K2, 2026-11-10, SPEC decision 154):** the owner answered the ten
design questions in one go (all the recommended options) and K2 is built: the
source view (VIEW-11), the picture views of the two drawings, the card clicks,
and SVG on the site. The engine's comparer now gives the source view with the
cards (`compare/svg.ts`, `model/svgView.ts`), so the view can never disagree
with the change list; the site has the source view
(`apps/web/src/SvgSourceView.tsx`), the drawing and the area boxes
(`apps/web/src/svgViews.ts`), the tab row and the card click (`Result.tsx`) and
a picture box that can be picked (`PictureView.tsx`). **SVG leaves
`NOT_BUILT_YET`:** the table in `compare.ts`, `MESSAGES.notBuiltYet` and its
test are deleted, and `compareWithUnfinishedReaders` goes with them. The browser
check of the site (`tools/browser-checks/svg-site.mjs`) puts every SVG pair of
the answer key through the built site: the right cards, the picture areas where
the answer key says, no script and no request outside our origin, the card
click on the right element, 390 px with no sideways scroll, and dark mode.

**Model: Opus.**

---

## 5. New answer-key pairs needed

Listed: 29 pairs. Created in Part C2 (2026-11-04) and scored: `pdf-12`, `pdf-13`, `pdf-14`, `pdf-15`, `pdf-21` and `pdf-23`; added in Part C2 round 2 and scored from round 3 (decision 76 joining, 2026-11-05): `pdf-24` and `pdf-25`; created in Part D (2026-11-05) and scored: `pdf-16`, `pdf-17`, `pdf-18`, `pdf-19` and `pdf-22` (SPEC decision 146); created in Part E: `pdf-20`; created in Part G (2026-11-06) and scored: `docx-11` to `docx-14` (SPEC decision 149); created in Part H (2026-11-06) and scored: `docx-15-orientation`, `docx-16-page-size`, `docx-17-layout-reordered` and `docx-18-layout-invalid` (SPEC decision 150), and `docx-19-page-size-not-set` added in the Part H follow-up (2026-11-07); created in Part I (2026-11-09): `unsafe-10-svg-external-reference`, `unsafe-11-svg-entity-bomb`, `unsafe-12-svg-huge-canvas` and `unsafe-13-svg-foreign-object` (SPEC decision 151), of which `unsafe-11` and `unsafe-13` are scored; created in Part J (2026-11-09): `svg-06-reformatted` and `svg-07-style-vs-attribute` (SPEC decision 152), both made and scored; the source side of the SVG pairs (`svg-01` to `svg-05`) is scored in Part J and their picture side waits for Part K. Synthetic (generated by
`tools/answer-key/generate.py`) or CC0; no people. Each is counted in
`index.json` and the pair-count wording updated when it is made.

| Pair | Files | Expected | Part |
| --- | --- | --- | --- |
| `pdf-12-page-removed` | 4 pages, then the same without page 2 | Page removed, Page 2 (old) | C |
| `pdf-13-two-pages-swapped` | Pages 2 and 3 swapped | One Page moved (the later copy, decision 12 style), not two | C |
| `pdf-14-resaved-same` | Same content, objects reordered by a re-save | Nothing (leave-alone) | C |
| `pdf-15-blank-page-added` | A blank page inserted | Page added, Page N | C |
| `pdf-16-image-added` | A picture added on page 1 | Image added, Page 1 (if P1 approved; else unscored) | D |
| `pdf-17-image-moved` | The same picture 100 pt lower | Image moved, Page 1 (P1) | D |
| `pdf-18-image-resized` | The same picture at 150% | Image resized, Page 1 (P1) | D |
| `pdf-19-image-recompressed` | The same picture re-encoded as JPEG at quality 90 | Nothing at the default sensitivity (leave-alone) | D |
| `pdf-20-page-size-changed` | A4 to US Letter, same text | Page layout changed on every page, or per decision 4 | E |
| `pdf-21-page-numbers-insert` | Footer "Page N of M" on every page; a page inserted (4 pages "of 4", then 5 pages "of 5") | One Page added (Page 3) and one Footer changed (the total changed, SPEC decision 75; at Footer, page 1, running throughout); no Page layout changed on the later pages (Part E) | C, E |
| `pdf-22-small-logo-swapped` | A 40 x 40 px logo on a US Letter page with a text body, swapped for another | Image changed, Page 1 | D |
| `pdf-23-edited-page-in-run` | One page edited between equal pages | Text changed on that page, not Page added plus Page removed | C |
| `pdf-24-slides-edit-and-insert` | 12 slides of 8 to 10 words; slide 5 edited, a slide inserted after slide 8 | One Text changed (slide 5) and one Page added (slide 9, its own heading) | C |
| `pdf-25-slides-edit-next-to-insert` | The same slides; slide 8 edited, a slide inserted right after it | One Text changed (slide 8, paired by shared words) and one Page added (slide 9) | C |
| `docx-11-image-added` | A picture added under a heading | Image added | G |
| `docx-12-image-removed` | A picture removed | Image removed | G |
| `docx-13-image-same-bytes-new-name` | Same picture, renamed media part | Nothing (leave-alone) | G |
| `docx-14-image-resized` | Same picture, display size 150% | Image resized (P2) | G |
| `docx-15-orientation` | One section portrait to landscape | Page layout changed, Section 1, "Portrait → Landscape" | H |
| `docx-16-page-size` | One section A4 to US Letter | Page layout changed, Section 1, "A4 → US Letter" | H |
| `docx-17-layout-reordered` | Same landscape layout, XML order and w:orient written two ways | Nothing (leave-alone) | H |
| `docx-18-layout-invalid` | Negative and absurd w:pgSz / w:pgMar in both files | Nothing (leave-alone), no crash | H |
| `docx-19-page-size-not-set` | Only one file sets w:pgSz | Page layout changed, Section 1, "A4 Portrait → not set" | H |
| `svg-06-reformatted` | Whitespace, attribute order, quotes changed | Nothing in the source, `pictureAreas: []` (leave-alone). Made and scored in Part J | J |
| `svg-07-style-vs-attribute` | `fill="red"` becomes `style="fill:red"` | Per decision 8 (recommended: nothing). Made and scored in Part J | J |
| `unsafe-10-svg-external-reference` | `<image href="https://...">` and `<use href="other.svg#a">` | Stripped whole, drawn, no network request, no change | I (drawn and scored in K1) |
| `unsafe-11-svg-entity-bomb` | A DOCTYPE with nested entities | "This file couldn't be opened safely, so DiffDoc stopped." | I (scored) |
| `unsafe-12-svg-huge-canvas` | `width="100000" height="100000"` | The canvas size is a change in the file; drawn at the size decision 8 sets | I (drawn and scored in K1) |
| `unsafe-13-svg-foreign-object` | `<foreignObject>` with HTML and a `javascript:` link | Stripped, no change | I (scored) |

---

## 6. Decisions (approved 2026-10-29)

The owner approved all eight on 2026-10-29, each with the recommended
answer, and amended decisions 2, 3 and 4 as written under them. Decision 1
is approved subject to the Part B spike.

1. **Where are PDF pages drawn?** (a) In the comparison worker, with an
   `OffscreenCanvas`. (b) On the page's main thread. **Recommended: (a)**:
   the page never freezes and the files stay in one place. Cost of (b): the
   page can stall for seconds on a 300-page file, and pixels cross to the
   worker. Part B confirms (a) works with our CSP.
   **Approved 2026-10-29: (a), subject to the Part B spike.**

2. **At what size are pages compared?** (a) Every page at 72 dpi for
   matching, then 150 dpi only for paired pages whose fingerprints differ.
   (b) Every page at 150 dpi. **Recommended: (a).** Cost of (b): about 2.2 MP
   per page, up to 0.9 s per changed page, so a 300-page file would take
   minutes. Cost of (a): a change smaller than about 2 px at 72 dpi can be
   missed in matching, but the text comparer still catches text changes.
   **Approved 2026-10-29: (a).** Amended: fingerprints also include a hash
   of every image's bytes from the operator list, because a 32 x 32
   thumbnail can look identical when only a small logo or figure changes.

3. **How are pages matched?** (a) Text fingerprint first, picture
   fingerprint for pages with no text, in order by the longest common run;
   an out-of-order pair is Page moved. (b) Picture fingerprint only.
   **Recommended: (a).** Cost of (b): an edited page could pair with the
   wrong page, and a moved page with a small edit could be missed.
   **Approved 2026-10-29: (a).** Amended: pages with no equal fingerprint
   inside a gap between matched runs are paired by similarity (text
   shingles, then picture), so an edited page is not reported as Page
   removed plus Page added.

4. **What is one Page layout changed?** (a) One card per page whose text is
   the same words in the same order but whose drawing differs outside image
   rectangles. (b) One card per moved block. **Recommended: (a)**, as
   `pdf-07` expects one card on Page 1. Cost of (b): a new location form and
   more cards for one change.
   **Approved 2026-10-29: (a).** Amended: the header and footer bands
   (found as decision 75 says, and taken out of the story by decision 76)
   are ignored in the picture comparison, so a changing page number or
   "Page N of M" is not a layout change.

5. **PDF and Word Image added, removed, moved and resized (P1, P2).** (a)
   Include them in Stage 6. (b) Only Image changed, as the ROADMAP names.
   **Recommended: (a)**: SPEC 3.4 and DOC-6 already ask for them, and the
   rectangles are there. Cost of (b): DOC-6 stays partly open, and an added
   picture in a PDF shows nothing.
   **Approved 2026-10-29: (a).**

6. **Word structural layout labels.** Section 3 has no label for a page
   orientation or size change in Word. (a) Use Page layout changed with the
   section's location ("Section 2") and the values ("Portrait → Landscape").
   (b) Do not report it; add it to the About-page limits. **Recommended:
   (a)**; needs a SPEC decision for the Word location. Cost of (b): a real
   change is silently missing. Also: Word pictures the readers cannot open
   (EMF, WMF, TIFF): compared by bytes only, Image changed when the bytes
   differ, and a known limit. Recommended.
   **Approved 2026-10-29: (a), and the bytes-only rule for EMF, WMF and
   TIFF.** Built in Part H: SPEC decision 150 adds the "Section N" location,
   fixes exact twips and the pairing by order, and records that margins, columns
   and breaks are not reported.

7. **How is an SVG cleaned and drawn?** (a) Our own allow-list over our own
   XML parser in the worker (the Stage 4 safety rules), and drawn by the page
   in an `<img>` from a blob of the cleaned text. (b) DOMPurify and
   `DOMParser` on the page's main thread, as the engine README chose. Neither
   runs in a Web Worker. **Recommended: (a)**; the engine README line is
   updated. Cost of (b): a new dependency, parsing the user's file on the
   page, and the comparison split across page and worker.
   **Approved 2026-10-29: (a).**

8. **SVG drawing size and same-looking source.** (a) Drawn at its own size
   (viewBox or width and height), with the longer side capped at 4,000 px and
   at least 512 px, white behind transparent parts, the same size for both
   sides; and a style property that equals the attribute it replaces
   (`fill="red"` against `style="fill:red"`) is not a change. (b) Drawn at its
   stated size with no cap, and every source difference reported.
   **Recommended: (a).** Cost of (b): a 100000 x 100000 SVG would hit the
   picture ceiling, and harmless rewrites become Element changed.
   **Approved 2026-10-29: (a).**

The answers are recorded as SPEC Stage 6 decisions (2026-10-29): 131 (plan
decision 1, drawing in the worker; changes decision 65's option list), 132
(decision 2), 133 (decision 3), 134 (decision 4), 135 (decision 5), 136
(decision 6), 137 (decision 7), 138 (decision 8), and from Part B and B2:
139 (the test strategy), 140 (the security policy as an HTTP header) and
141 (at most 50 changed pages drawn per pair). From Part C0 (2026-10-31):
142 (one render per page, images from `page.objs`, the slow path as a
fallback, pdf.js pinned exactly), 143 (a fast 64-bit image hash), 144
(2 to 4 workers) and 145 (the time promise for big PDFs, progress and
Cancel). Part E updates decisions 77
and 83 when it removes the PDF notice, Part G decision 64.

---

## 7. Known limits expected (for the About page)

- PDF: a page is compared as pdf.js draws it; fonts that are not embedded
  are drawn with standard fonts, so the picture can differ from the user's
  viewer (the same on both sides, so no false change).
- PDF: JPEG 2000 and JBIG2 images depend on pdf.js's plain-JavaScript
  fallbacks (no WebAssembly, SPEC decision 131). Part B drew both, and the
  Part C2 Chromium check draws both through the built site's `/pdfjs/wasm/`. JBIG2 was
  tested only with an MMR generic region (symbol and text regions, the
  common case in scans, were not tried). JPEG 2000 matched the reference in
  dark-pixel count (23,886), which is lossy, not byte-exact.
- PDF: Firefox and Safari were not checked (not on the development
  machine); only Chromium was.
- PDF: Node against Chromium parity was checked on 37 answer-key pages only
  (`pdf-01` to `pdf-08`); no real PDF was checked for parity.
- PDF: the shingle pairing margin (SPEC decision 133, 0.764 against 0.424)
  is thin and was tested on synthetic text with a small vocabulary.
- PDF: a 300-page scan pair takes about 60 to 80 s (grey) and 56 to 116 s
  (colour) to read in Chromium on a 4-core laptop (39 s and 72 s on the real app
  in Part E); scan pages are never drawn again; the worst text case measured,
  300 pages each with a re-encoded full-page picture, took 80 to 86 s (SPEC
  decisions 145 and 147).
- PDF: a page with more than one image, and every page after the first that
  shares an image with another page (a logo), takes the slow path: about
  1.05 to 1.12 times the time for a small logo (Part C2). Phones, Firefox and Safari were
  not measured.
- PDF: image hashes are fast, not cryptographic (SPEC decision 143): two
  images crafted on purpose to clash would hide a change.
- PDF: at most 50 changed pages per pair are drawn and compared as pictures
  (SPEC decision 141); the rest are listed "changed, not drawn".
- PDF: text inside pictures is not read until Stage 7 (OCR).
- PDF: a page rotation change shows as Page layout changed (decision 70).
- PDF: two identical pages (blank pages, repeated forms) may be paired with
  the other copy; the later copy is reported.
- Word: exact page layout (where lines and pages fall) is not compared; that
  needs the server helper (ROADMAP Stage 10).
- Word: pictures DiffDoc cannot open (EMF, WMF, TIFF) are compared by their
  bytes only (decision 6).
- Word: only the PNG copy of an SVG picture is compared, so a change to the
  SVG part alone is not seen (SPEC decision 149).
- Word: crop and recolour settings on a picture are not compared (decision 149).
- Word: charts, SmartArt, drawn shapes, and pictures in text boxes,
  footnotes, endnotes and comments are not compared (decision 149).
- SVG: drawn by the browser, so text uses the browser's fonts, and filters
  and blend modes can differ slightly between browsers.
- SVG: scripts, animation, outside images, outside fonts and embedded HTML
  are removed before anything else, so they are never compared.
- SVG: the picture areas are a view and never counted; an SVG that looks the
  same but is written differently shows source changes and no picture areas
  (SPEC 3.9).
- SVG: only the position attributes (`x`, `y`, `cx`, `cy`, `x1`, `y1`, `x2`,
  `y2`, `dx`, `dy`, `points`) and the `translate()` of a `transform` count as
  the place on the canvas, so an element whose position is carried only by its
  `d` attribute (a path) or by a rotate or a scale, and that moves, is
  reported as Element changed, not as Element moved (SPEC decision 152).
- SVG: an element or an attribute the cleaner does not know is removed
  before the file is read, so it is never compared (SPEC decision 151).
- SVG: an outside `href` or `xlink:href` is removed before the file is read,
  so a link that changes from one outside address to another is not seen: both
  sides end up with no `href` at all, and an `image`, a `use` or an `feImage`
  that pointed outside the file is gone altogether (SPEC decisions 151 and
  153).
- SVG: an `image`, a `use` or an `feImage` whose reference points outside the
  file is removed whole, **so adding or removing one is not reported**
  (SPEC decision 153).
- SVG: the picture is drawn by the browser, so its text uses the browser's
  fonts; the answer key draws with librsvg in Node, so an area's box can move
  a little between the two (SPEC decision 153).
