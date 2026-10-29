# Stage 5 plan: images (PNG, JPG, WEBP)

**State (2026-10-29): Stage 5 is followed by Stage 6 Part A (`review-shots/s6a.md`), which removed the Difference view (SPEC decision 130: five picture views; every Difference item below is history) and wrote `docs/STAGE6_PLAN.md`; tests after it: 422 engine and script, 87 web. Earlier: Parts F2 and G1 signed off. Part G4b done, waiting for review (SPEC decision 129: a move is also accepted when the share without the tolerance halves; with different canvas sizes a 4 px edge band is not compared; `review-shots/g4b.md`). Before it, Part G3 (SPEC decision 128: the Difference note for different sizes, move amounts and sizes on the cards, Metadata changed as one row; and a puzzle-photo test, `review-shots/g3.md`) and Part G4 (the causes, `review-shots/g4.md`). Tests after G4b: 422 engine and script, 106 web. G1 (SPEC decision 127): a mouse drag in a picture pane no longer starts a text selection, so it never turns into the browser's own drag of the picture (the reported Overlay glitch). Before G1: Part F2 done and its review fix-up done (SPEC decision 126): Overlay, Slider, Fade, Flicker and Difference, one shared view, six tabs. Part F1 done and reviewed (decision 125).**
Part F is split in two. **F1** (done): the picture view, first half: Side by Side
with fit to pane, one shared zoom and pan (wheel, drag, pinch, keys, buttons),
numbered boxes, selecting a change (card, Previous, Next), no Redline for
pictures, upright pixels for oriented files, memory (PRV-6), the page-height fix
for picture results, the development `?pictures` switch and worker entry
removed. SPEC decisions 118 to 123. **F2** (done, decision 126): Overlay, slider, fade,
flicker and difference, built on the F1 view (two sources, a move, a box list). Difference is built in the web app, not from an engine picture (126h). Tests after F2 and its fix-up: 415 engine and script, 96 web (counted from the runner).
Tests after F1: 405 engine and script, 42 web. After the review fixes (decision 125: selection at the fit, label placement,
page scroll, phone layout, the tall page of documents): 59 web.
Engine fix after F1 (2026-10-25, SPEC decision 124): pictures of different sizes
with no accepted move are matched before the difference map: a larger new
picture comes into the old frame by an area average (`measure.ts framedCopy`),
and the softness difference is fitted on full-resolution tiles and the sharper
side's brightness blurred once (`match.ts`). Same-size pairs and moved pictures
are untouched; frames over 36 MP keep the old path. The answer key gained
`img-26` to `img-28`: 75 pairs (53 find-it, 13 leave-alone, 9 safety), 60
scored by `npm run eval`, 0 missed, 0 false alarms. Tests: 415 engine and
script, 42 web. Known misses (speed and memory on different-size pairs; moved
pictures not covered) in ROADMAP Stage 10.

State before F1 (2026-10-23): Part E done, waiting for review.
Part E added `CompareOptions.sensitivity`; the worker keeps the last image
comparison's pictures and difference map and regroups for the slider
(`regroupPictures`, `ComparisonWorker.regroup` and `release`); the sensitivity
slider above the change list (the mockup shows none: Rivon chose the place);
two real CC0 photos as `img-real-01` and `img-real-02`; the default
sensitivity 0.1235 (SPEC decision 112); images on the website (decision 116).
SPEC decisions 112 to 117 (Part F1: 118 to 123). 72 pairs in the key (50 find-it, 13 leave-alone, 9
safety); 57 scored by `npm run eval`, 0 missed, 0 false alarms; `img-22`
scored by `npm run eval:slow` (35.6 s in Part D, 60.7 s in Part E and 33.1 s when re-run on 2026-10-24: the time varies with machine load and shows no slowdown). Tests: 400 engine and
script, 22 web. **Miss recorded in Part E:** the 12 MP end-to-end time (4.4
to 7.0 s in the production build against 3 s) (see 3.13). The slider regroup miss
below a cut-off of about 0.05 was removed in the review: the slider stops at
0.05 (SPEC decision 115), where the 12 MP regroup took 122 to 269 ms in the
production build.

Before Part E (state of 2026-10-18): Part D done, waiting for review.
Part D added the alignment (`src/compare/pictures/align.ts`, `fft.ts`):
Fourier-Mellin estimate, trimmed Gauss-Newton refinement on a pyramid, the
canvas-ratio and crop starting frames, accept or reject; the comparison
through the accepted move (strips only one picture covers not compared,
the 3 × 3 tolerance applied); Image shifted, Image scaled and Image rotated
cards; the move passed to `onPictures`; SPEC decisions 107 to 111. Fixed on
the way: the generator's `shifted()` squared the transparency of `img-05`
and `img-08` (answer-key README, 2026-10-16). 70 pairs in the key (49
find-it, 12 leave-alone, 9 safety); 55 scored by `npm run eval`, 0 missed,
0 false alarms; `img-22` scored by `npm run eval:slow` (35.6 s). Every pair
Part C scored gives exactly the cards it gave before (labels, locations,
boxes, values). Tests: 389 engine, 8 script and 18 web.

Alignment (`align`) on the development machine, which ran about twice as
slow on 2026-10-18 as on 2026-10-15 (the same step 1 code: 12 MP pair 0.47
to 0.69 s then, 0.84 to 1.5 s now): a 1 MP pair (1152 × 864, shift and 3°
turn), 1.68 to 1.74 s cold, 0.98 to 1.85 s warm; a 12 MP pair (4000 × 3000,
noise, copies 0.75 MP), 1.88 to 2.54 s cold, 1.11 to 2.32 s warm. Budget 0.5
s (3.13): **missed**, see 3.13. Corner accuracy of the sweep (3.8), in
old-picture pixels: shifts 0.000; scales 50% 0.512 (**missed**, by 0.012),
80% 0.226, 125% 0.157, 200% 0.043; turns 1° 0.023, 5° 0.080, 15° 0.187, 45°
0.051, 90° and 180° 0.000.

Before Part D:
Part C added the picture comparison (`src/compare/pictures/`: same frame,
difference map, changed pixels, areas, crops), the area cards with crops, and
numbered boxes on the development-only side-by-side; SPEC decisions 102 to
106. 69 pairs in the key (48 find-it, 12 leave-alone, 9 safety); 50 scored by
`npm run eval`, 0 missed, 0 false alarms; `img-22` scored by
`npm run eval:slow` (31.7 s, see the known miss in 3.13). Tests: 362 engine,
7 script and 18 web. Browser checks pass: the decoder check (default run) and
the side-by-side with boxes on `img-02` (light), `img-03` (dark) and `img-01`
(phone width).

Compare and group (`comparePictures`, no crops) on a 12 MP pair (4000 × 3000,
an edit of 300 × 200), development machine, against 0.5 s (3.13): a noisy pair
(gradient plus ±3 levels of noise everywhere) compared pixel to pixel, 0.42 to
0.49 s cold (first run in a new process), 0.25 to 0.36 s warm: within. A
smooth pair (gradient and flat shapes), 0.17 to 0.18 s cold, 0.12 to 0.15 s
warm: within. The noisy pair with a JPEG involved (colour in 2 × 2 blocks,
decision 106), 0.72 to 0.74 s cold, 0.58 to 0.67 s warm: **missed**, by about
0.1 to 0.25 s.

Before Part C:
Section 6 is answered: the answers are `docs/SPEC.md` "Stage 5 decisions" 89
to 101 (SPEC decision 96 says 300 areas, not 100). Decision 101: Format,
Dimensions and Resolution changed are Major; Metadata changed is Minor. `jpeg-js` missed the 3.13
budget (decode both 12 MP files in 1.5 s), so Rivon chose the browser decoder
for JPEG as well as WebP (SPEC decision 89); `jpeg-js` is not used. Done:
shared picture functions (`readers/raster/`), the PNG reader, the browser
decoder with its self-test (`raster/browser.ts`), the JPEG and WebP readers, a
faster reduction, and the browser check (`tools/browser-checks/decoders.mjs`).

Part B2 added the four file-fact cards (Format, Dimensions, Resolution and
Metadata changed), the image branch in `compare.ts` with the `onPictures`
hook, the Dimensions and Resolution rows in File details, and a
development-only side-by-side picture view (`?pictures` on the dev server).
Metadata and DPI are read by our own parsers (`readers/raster/facts.ts`), not
`exifr`. Six new scored pairs (img-09, img-11, img-12, img-14, unsafe-08,
unsafe-09), 35 scored in all; 58 pairs in the key (41 find-it, 8 leave-alone,
9 safety). Tests: 335 engine and 15 web. The browser-check parity run took
about 22 minutes with every pair file in it; it now runs by default in about 10 s (110 s with the speed section) on one representative file per format and feature, and `--full --no-timing` runs every file of every pair in 37 s.

Browser check, Chromium 151: every lossless picture equals Node exactly, and
every lossy one too (the budget allows 2 levels); the self-test passes, and
fails with one level of injected noise; cut-off JPEG and WebP files give the
damaged message. Found on the way: Chromium's `ImageDecoder` gives a JPEG with
subsampled colour and a lossy WebP as YUV frames, and its conversion of those
to RGB is up to 71 levels off; so `ImageDecoder` is used only when it gives RGB
frames, and the canvas path otherwise. Chromium also turns a JPEG by its
orientation tag even when asked not to, so the readers hand it a copy with the
tag set to upright. Partial transparency: through `ImageDecoder` (lossless and
lossy WebP with alpha both come as RGB frames) equal to Node; through the
canvas path the stored colour of a pixel with low alpha is up to 127 levels
off (the canvas keeps colour premultiplied), which is at most 1 level once
blended over white or black (decision 97), so small. CMYK JPEG: the browser
and sharp convert differently (up to 136 levels); not fixed.

Times, development machine (Intel i5-9300H; this machine runs a trivial
JavaScript loop step in about 2.5 ns), best of 2 runs, one file:

| File | 12 MP (4000 × 3000) | 50 MP (8660 × 5773) |
| --- | --- | --- |
| JPEG, Chromium, `decodeInBrowser` (`ImageDecoder` tried, then canvas) | 0.64 s | 3.5 s |
| JPEG, Chromium, canvas path only | 0.62 s | 2.3 s |
| WebP lossy, Chromium, `decodeInBrowser` | 0.58 s | 4.6 s |
| WebP lossy, Chromium, canvas path only | 0.58 s | 4.0 s |
| JPEG, `jpeg-js` 0.4.4, baseline, quality 90 (not used) | 2.6 s | 10.1 s |
| JPEG, `jpeg-js`, progressive (not used) | 3.6 s | 13.1 s |
| PNG, `readPng` (`fast-png` 8.0.0), 32 to 35 MB / 41 MB | 1.4 to 1.7 s | 5.9 s |

A 12 MP JPEG pair decodes in about 1.3 s and a WebP pair in about 1.2 s,
within the 1.5 s budget. A 50 MP JPEG costs about 1.2 s more than it needs,
because Chromium's `ImageDecoder` decodes it to YUV first and the canvas path
decodes it again.

Reduction of a 63 MP picture (9720 × 6480) to 50 MP: was 9.4 s in Node; now
4.5 s in Node and 3.5 s in Chromium. The target was under 1.5 s: missed. A 50
MP camera (8688 × 5792 = 50.3 MP) is just over the limit, so it is reduced.

Sources read for this plan: ROADMAP Stages 5, 6 and 10; SPEC 3.4, 3.8, 3.11,
4, 5, 7, 8, IMG-1 to IMG-8, VIEW-5 to VIEW-14, PRV-6 to PRV-8, PERF-1 to
PERF-5, locked decisions 5 and 6, Stage 3 and 4 decisions 9, 26, 81 and 84,
the section 10 Images table; `packages/engine/README.md`; `src/model/`; the
plug-in part of `src/compare.ts`; the 12 `img-*` expected files; the image part
of `tools/answer-key/generate.py`. Also checked: the answer-key README matching
rules (lines 94 to 112), where the CSP is set (`apps/web/vite.config.ts`, a
`<meta>` tag), and package facts on the npm registry on 2026-10-14.

This plan does not disagree with the spec. It does depart from one Stage 2
choice in `packages/engine/README.md` (how images are decoded); that is
decision 1 in section 6, not a spec change.

---

## 1. What already exists

Later parts reuse these. None of them is rebuilt.

| What | Where | State |
| --- | --- | --- |
| Front desk | `src/intake/` (`checkFiles`, called first in `compare.ts`) | Finds the real type from the bytes, applies pairing (locked decision 6: PNG, JPG and WEBP pair in any mix), checks the 50 MB any-file limit. Per the engine README, the megapixel limit is **not** checked here; "page and megapixel limits are checked by the readers". Part B re-reads `intake.ts` before wiring, to confirm |
| Limits | `src/model/limits.ts` | `imageMegapixels: 50`, `phoneWarningMegapixels: 25`, `anyFileBytes: 50_000_000`, and the 120 MP ceiling `imageCeilingMegapixels` (SPEC decision 94) |
| Messages | `src/model/messages.ts` | `reducedSize` (section 8 wording, reads `LIMITS.imageMegapixels`, decision 26), `damaged`, `unsafe`, `cannotPair`, `identical`, `noDifferences`, `cancelled`, and the picture-data message `browserAltersPictures` (decision 89); `unsupportedFormat` already lists PNG, JPG and WEBP. `reducedSize` is already a `NoticeMessage` |
| Not built yet | `src/compare.ts` `NOT_BUILT_YET` | `png`, `jpg`, `webp`: 'Stage 5'; `svg`: 'Stage 6' (decision 9, now worded by decision 81). Message: "Only TXT, MD, DOCX and PDF files can be compared right now." |
| Unfinished-reader path | `compareWithUnfinishedReaders` in `compare.ts` | Lets the answer key reach a reader that is still off the site (Stage 4 decision 51). Since B2 it also reaches `IMAGE_READERS` (PNG, JPG, WEBP); the production path still stops them at `NOT_BUILT_YET` |
| Formats and pixels | `src/model/file.ts` | `RASTER_FORMATS = ['png','jpg','webp']`; `Raster` (RGBA `Uint8ClampedArray`, ImageData layout, transferable); `Box`; `Size`; `FileDetails.dimensions` and `FileDetails.resolution {x, y}` in DPI |
| Image model | `src/model/picture.ts` | `ImageModel { format, details, pixels (already upright), metadata: Record<string,string> (orientation never listed), reducedFrom?: Size }` |
| Labels | `src/model/catalogue.ts` | All ten SPEC 3.8 labels with type, content type and location: Area added/removed/changed (Image, `area`); Image shifted/scaled/rotated (Image, `wholeFile`); Dimensions/Resolution/Format/Metadata changed (Metadata, `wholeFile`). `AreaLabel` type |
| Card detail | `src/model/change.ts` | `AreaDetail { box, crops: { old: Raster, new: Raster } }` (box in new-image pixels, old-image pixels for Area removed); `Image shifted { dx, dy }` (positive right and down); `Image scaled { percent }`; `Image rotated { degrees, direction }`; `Metadata changed { property }`; `AreaCard` for SVG picture views |
| Locations | `src/model/location.ts` | `AREA_POSITIONS` (the 3 by 3 grid), `AreaLocation`, `formatLocation` writes "Area 3 · top right" and "Whole file" |
| Result | `src/model/result.ts` | `ComparisonResult.fileDetails` old and new; `pictureView` (SVG only, never counted); `summarize` |
| Worker | `src/worker/` `ComparisonWorker` | Runs `compareFiles` off the page with progress and cancel (Stage 3). `CompareHooks { onProgress, signal, onDocuments, onPictures }`; B2 adds a development-only worker entry (`dev-pictures.worker.ts`) that reads pictures |
| File details panel | `apps/web` (decision 84) | Name, size, format, pages; since B2 also Dimensions and Resolution for pictures (decision 84) |
| CSP | `apps/web/vite.config.ts`, `<meta>` tag | Seven entries, unchanged by this stage. `img-src 'self' data: blob:` already lets the page show the user's own files from blob URLs. No `script-src`, so `default-src 'self'` governs scripts and WebAssembly is **not** allowed |
| Library choice | `packages/engine/README.md` | Stage 2 chose browser `createImageBitmap` + canvas for decoding and `exifr` for metadata. B2 did not use `exifr` (own parsers, `readers/raster/facts.ts`). Section 3.1 below re-tests the first half |
| Answer key | `answer-key/pairs/img-01` to `img-25`, `index.json` | 70 pairs in the key. Scored from B2: img-09, img-11, img-12, img-14, unsafe-08, unsafe-09; from C: img-01 to img-04, img-10, img-13, img-15 to img-23, img-25; from D: img-05 to img-08, img-24 |
| Generator | `tools/answer-key/generate.py` `gen_images()` | Pillow 12.3.0. Helpers: `scene()`, `shape_box()`, `content_layer()`, `on_bg()`, `shifted()`, `scaled()`, `splice_exif()` (writes EXIF over APP0 without re-encoding), `area()` with `area_position()` (box centre in thirds), tag ids `MAKE`, `MODEL`, `ORIENTATION`, `DATETIME`. Canvas 800 × 600, background (244, 241, 234) |
| Matching rules | `answer-key/README.md` | An area matches when the reported box overlaps the expected box; areas numbered top to bottom, then left to right; removed content points into the old file |

---

## 2. Parts

Rivon's suggested split (B to F) is kept, with five changes, each explained:

1. **Part C also brings both pictures to one frame when the canvas size
   differs** (scaling by the canvas ratio). Without it, `img-11` (same picture
   at half size) would show areas everywhere in Part C, and `img-10` could not
   be compared. This is not alignment; it is the "resized with the canvas" case
   that SPEC 3.8 says is fully explained by Dimensions changed.
2. **Part C scores `img-04` (re-saved JPG).** Pixel comparison cannot run
   without some default, so Part C ships a provisional one. Part E builds the
   slider and settles the default; it must keep `img-04` green.
3. **Part E also tunes on real photos** (as Stage 4 Part E did with
   `pdf-real-01`), so it has real work beyond a slider.
4. **Images go on the website at the end of Part E** (decision 2, answered as
   SPEC decision 90), once the slider has settled the default sensitivity.
   Until then, Parts B2 to E wire the screen behind a development-only switch
   that the production build removes.
5. **Part B is split in two.** B1 opens the pictures; B2 reports the file
   facts and wires them in. Each part adds its own new answer-key pairs (the
   "Scores" line of each part), not all in B.

Order: B1, B2, C, D, E, F. F depends on C (boxes) and D (alignment
transform). E and F do not depend on each other.

### Part B1: open the pictures

**Scope**
- Readers `src/readers/png/`, `src/readers/jpg/`, `src/readers/webp/` (one
  folder per format, per the engine README), sharing `src/readers/raster/` for
  header sizes, orientation, colour and size reduction.
- Read the size from the file header first (PNG IHDR, JPEG SOF, WebP
  VP8/VP8L/VP8X). Refuse above the pixel ceiling (SPEC decision 94) before
  decoding.
- Decode behind one interface (section 3.1), bytes in, RGBA out: `fast-png`
  for PNG, and the browser for JPEG and WebP with the self-test (SPEC
  decision 89).
- Orientation tags 1 to 8 applied, including the mirrored ones (3.3). A small
  parser of our own reads the orientation tag only; B2 may replace it.
- Colour made consistent (3.2): 16-bit, grayscale, palette with transparency,
  and matrix-and-curve ICC profiles converted to sRGB (CMYK JPEG: the browser
  converts it).
- Over 50 megapixels: reduce, with `reducedFrom` set to the real size (3.4).
- Animated PNG and WebP: the first frame, and an "animated" flag for B2.

**Scores:** no pairs. Nothing is wired into `compare.ts` yet.

**Model: Opus.**

**Done when**
- `npm run check` green.
- Unit tests: all eight orientations on a 3 × 2 test picture; each conversion;
  ICC conversion; reduction maths; header sizes; a truncated PNG gives the
  damaged message; a 1-bit 20000 × 20000 PNG is refused by the ceiling
  without decoding; lossless WebP equals the same picture as PNG.
- Browser check (`tools/browser-checks/`): decoder parity in Chromium
  (lossless equal to Node, lossy within 2 levels per channel), the self-test
  passes, and fails when noise is injected.
- Decode times for 12 MP and 50 MP files of each format recorded in this
  plan's state line.

**Must not touch:** `compare.ts`, the front desk, `NOT_BUILT_YET`, the web
app, File details, SVG, document code, the generator's pairs, any
`expected.json`, the CSP, `LIMITS` values (it adds the ceiling only).

### Part B2: report the file facts

**Scope**
- Metadata and DPI read (3.9). Cards: Format changed, Dimensions changed,
  Resolution changed, Metadata changed. Order of whole-file cards: Format,
  Dimensions, Resolution, then Metadata by property name.
- `compare.ts`: an `IMAGE_READERS` table, an image branch next to the document
  branch, `compareWithUnfinishedReaders` reaching it, byte-identical files
  getting "These two files are identical." without decoding, a new
  `CompareHooks.onPictures` (both pictures and, from Part D, the alignment) so
  the views need not decode again. Hooks are not part of the model, so the
  model gains nothing.
- File details rows: Dimensions ("800 × 600", after orientation) and Resolution
  ("300 DPI", "300 × 150 DPI" when x and y differ, "Unknown" when a file stores
  none; the row is hidden when neither file stores one).
- A plain side-by-side picture of the two files from blob URLs, fitted to the
  pane, no zoom. Behind the development-only switch.
- Animated files: the first-frame notice (SPEC decision 91) when B1's
  "animated" flag is set on either side.
- The over-50-megapixel notice (`reducedSize`) when either side has
  `reducedFrom`.
- Significance: every Metadata changed card is minor and they share one group
  (SPEC decision 93). For the other image cards, Part B2 reads how the
  existing "ignore minor differences" switches decide Major and Minor. If no
  rule covers them, it asks Rivon rather than inventing one.
- Generator: adds B2's own pairs below (expected files only become scored
  when their part is done).

**Scores:** `img-09`, `img-11`, `img-12`, plus new `img-14` (resolution),
`unsafe-08` (pixel ceiling, SPEC decision 94), `unsafe-09` (damaged image).

**Model: Sonnet.** Library glue, byte-level chunk parsing, and fixed rules,
all checkable by unit tests and the answer key. No open-ended judgment.

**Done when**
- `npm run check` green; `scored.json` gains the pairs above.
- Unit tests: DPI from PNG pHYs, JPEG JFIF, JPEG EXIF, WebP EXIF; metadata
  allow-list.
- Browser check: the production build still refuses images with the not-built
  message; the development switch shows the two pictures and the new File
  details rows, light and dark, phone width.
- Browser check: B1's decoder parity check on every image pair.

**Must not touch:** document readers and comparers, SVG, the CSP, `NOT_BUILT_YET`
in the production path, `LIMITS` values, change-card shapes and labels, B1's
decoding (bug fixes only, with a test).

### Part C: pixel comparison, numbered areas, crops

**Scope**
- First: an image result with no card currently says "No differences found."
  even when the pixels differ (images are off the site until Part E). Part C
  must make that impossible.
- `src/compare/pictures/`, a format-free module: pixels in, findings out
  (section 3.14).
- Same-frame step (change 1 above).
- Changed-pixel measure with the transparency rule and a 3 × 3 neighbourhood
  tolerance (3.6); provisional default sensitivity.
- Grouping, minimum size, Added/Removed/Changed rule, reading-order numbering,
  grid position, boxes (3.7).
- Crops (3.11) and the image comparer that turns findings into Area cards.
- Screen: crops in each area card, numbered boxes on the static side-by-side
  (new-image boxes on the new side, old-image boxes on the old side), card
  click highlights its box. Colours and styling from `docs/mockup.jpg`, each
  box carrying its number so colour is never the only signal.

**Scores:** `img-01`, `img-02`, `img-03`, `img-04`, `img-10`, and new `img-13`,
`img-15`, `img-16`, `img-17`, `img-18`, `img-19`, `img-20`, `img-21`,
`img-22`, `img-23`, and `img-25-thin-line-added` (asked for by Rivon in Part C,
SPEC decision 102). `img-22` is scored by `npm run eval:slow`.

**Model: Opus.** The false-alarm and missed-change trade-offs live here
(threshold, neighbourhood tolerance, merge distance, plain-region rule) and
need judgment, not just code.

**Done when**
- `npm run check` green with the pairs above scored, and `img-09`, `img-11`
  still green (no stray areas).
- `img-05` to `img-08` are still unscored; eval shows them failing, as
  expected before Part D.
- Speed of the comparison step on a 12 MP pair within section 3.13.
- Screen tests for an area card with crops; browser check of boxes on the
  side-by-side.

**Must not touch:** readers (bug fixes only, with a test), alignment, slider,
view modes, document code.

### Part D: shift, scale and rotation

**Scope**
- Alignment in `src/compare/pictures/align.ts` (section 3.8): estimate,
  accept or reject, report Image shifted / scaled / rotated, compare the new
  picture through the found transform.
- Canvas-ratio and crop hypotheses (decision 4), so Image scaled never repeats
  Dimensions changed (SPEC 3.8).
- Strips revealed by the move are handled by decision 7.
- `onPictures` passes the alignment so Part F can line the views up.

**Scores:** `img-05`, `img-06`, `img-07`, `img-08`, and new `img-24` (crop).

**As built (2026-10-18).** All five scored. `align.ts` makes brightness
copies of at most 1 MP (whole blocks of the old picture), estimates with
Fourier-Mellin on a 128 × 128 grid (the three highest turn-and-scale peaks,
each with its half-turn twin and the shift's cyclic twins), scores every
candidate on the coarsest level and refines the two best with Gauss-Newton on
a pyramid, leaving out the worst 20% of the old copy's edge points at every
step. The side showing the content larger is smoothed more, by the scale, so
both are equally soft. No move is a candidate too (SPEC decision 107). The
frames and what is reported are SPEC decisions 108 and 109. A crop of the same
height was read with the wrong row width before (frame scale 1, sizes
different); pictures of different sizes are now always compared as
resampled. The sweep tests are in `align.test.ts` on pictures drawn by
`drawn.test.ts`. Known limits: SPEC decision 111.

**Model: Opus.** Hardest maths in the stage, and a wrong acceptance rule causes
both kinds of error at once.

**Done when**
- `npm run check` green with the pairs above scored; every pair Part C scored
  still reports no shift, scale or rotation.
- Sweep tests on generated pictures: shifts of 1, 7 and 200 px; scales of 50,
  80, 125 and 200%; rotations of 1, 5, 15, 45, 90 and 180 degrees; each
  reported within the accuracy of 3.8, and unchanged pictures reporting nothing.

**Must not touch:** grouping and classification rules (only their input
changes), slider, views, document code.

### Part E: sensitivity slider, its default, real photos, then go live

**Scope**
- `CompareOptions.sensitivity` in `src/compare/options.ts`.
- The worker keeps the last image comparison's difference map, so moving the
  slider regroups in the worker without decoding or aligning again (3.12).
  Released per PRV-6 (3.5).
- The slider on the result screen, placed and styled as the mockup shows. If
  the mockup does not show it, Part E asks Rivon where it goes.
- Default settled by the rule in 3.6, measured on every image pair plus real
  photos: two to four real phone or camera JPEGs, each paired with itself
  re-saved by two common tools, and one real edit. Real files come from Rivon
  or a public-domain source with the licence recorded, added as
  `img-real-01`, `img-real-02`.
- Summary counts update with the slider (they are filters on what is shown,
  SPEC section 4).
- Go live, last (SPEC decision 90): delete `png`, `jpg`, `webp` from
  `NOT_BUILT_YET`; the temporary message becomes "Only TXT, MD, DOCX, PDF,
  PNG, JPG and WEBP files can be compared right now."; update its test, the
  CLAUDE.md TEMPORARY note and the decision list in SPEC.

**Scores:** `img-real-01`, `img-real-02` (if the files are supplied).

**Model: Sonnet.** UI plus a calibration rule already written down here.

**Done when:** `npm run check` green; every scored image pair green at the new
default; regroup on a 12 MP pair within 3.13; screen test of the slider
changing the count; browser check of the slider; browser check that the
production build compares images, a PNG against a WEBP works, the old message
no longer appears for images and SVG still gets it.

**Must not touch:** readers, alignment, the distance formula (only its
threshold), views.

### Part F: picture views

Split in two (2026-10-24). **F1 (done)**: Side by Side, zoom and pan, selecting
a change, no Redline, oriented files, memory, the tall-page fix (SPEC 118 to
123). **F2 (done, SPEC 126)**: overlay, slider, fade, flicker, difference, and
their browser checks; they reuse the F1 view and its shared zoom state.

**Scope**
- VIEW-5 to VIEW-10 and VIEW-12 for images: side by side (now with zoom),
  overlay, slider, fade, flicker, difference. One zoom and pan state shared by
  both sides (3.10).
- Overlay, slider, fade, flicker and difference show the new picture through
  the alignment from Part D, so content lines up.
- Difference view, built in the web app from the two aligned pictures (3.10, SPEC 126(h)).
- VIEW-14: offered only for images now; built on two picture sources, a
  transform and a box list, so Stage 6 plugs in PDF pages and SVG.
- Keyboard, mouse wheel, pinch on phones, dark mode, phone width, per the mockup.
- A file with an orientation tag is shown as a picture made by DiffDoc from
  its upright pixels, not as the original file, because browsers differ in how
  they apply the tag (this replaces the `<img>` reasoning of 3.3 and 3.10 for
  those files).
- The Redline tab means nothing for pictures (it is a one-column text view).
  Part F decides what it shows; recommended: not offered for pictures.
- Until Part F, the production result screen for an image shows the Side by
  Side and Redline tabs over an empty pane (Part E put images on the site
  without a picture view). Part F fills it.

**Scores:** none (no answer-key change). Covered by screen tests and browser
checks.

**Model: Sonnet.** Well-known UI patterns; the engine already supplies every
number.

**Done when:** screen tests for each view switch; browser checks that zoom and
pan stay in step in every view on desktop and phone width; flicker respects
reduced-motion settings; no engine result changes.

**Must not touch:** engine results, readers, slider logic, SVG and PDF code.

---

## 3. Technical approach

Each item: options, trade-off, recommendation. In this plan a bare number such
as (3.6) points to a part of this section; spec sections are written "SPEC 3.8".

### 3.1 Decoding

The interface Rivon proposed is kept: `decodeRaster(bytes, format) → Raster`
plus the stored size, nothing else. The question is what sits behind it.

**Testing Rivon's idea (browser decoder in the app, a development-only decoder
in Node tests, a browser check that both agree).** It holds as an interface. It
fails as stated in three places:

1. **"Matching" can only mean "within a tolerance" for JPEG and lossy WebP.**
   Decoders differ in IDCT rounding and chroma upsampling, so the same JPEG
   gives values a few levels apart in Chrome, Safari and a Node library. PNG
   and lossless WebP can match exactly; JPEG cannot.
2. **The browser path has failures a Chromium check cannot see.** Reading
   pixels back from a canvas (`getImageData`) is deliberately randomised by
   anti-fingerprinting in some browsers and modes (Safari's fingerprinting
   protection, Brave, Firefox with resist-fingerprinting). For a diff tool that
   means every image differs everywhere. iOS Safari also caps canvas area
   (about 16.7 million pixels per canvas, to confirm on a real iPhone in Part B), below the 50 megapixel limit. And
   each browser applies colour profiles its own way.
3. **`npm run eval` would score pixels that users never get.** The leave-alone
   pairs (`img-04`, `img-10`) are exactly where decoder differences show up.

**Options**

| Option | Speed | 50 MP memory | Colour | Same pixels in browser and Node | PRV-2, CSP |
| --- | --- | --- | --- | --- | --- |
| A. Browser decoder for all three (the Stage 2 choice), dev decoder in tests | Fastest (native) | Bitmap + canvas + readback copy, about 3 × 200 MB; blocked on iOS above 16.7 MP without tiling | Browser-dependent; can be switched off with `colorSpaceConversion: 'none'` | No (see above) | Fine |
| B. Bundled pure-JS decoders for PNG (`fast-png` 8.0.0, MIT) and JPEG (`jpeg-js` 0.4.4, BSD-3-Clause); browser decoder only for WebP, with `sharp` 0.35.5 as a dev-only WebP decoder in Node | PNG fine; JPEG slower than native, to be measured | One output buffer plus decoder planes, no canvas limit | Ours, identical everywhere | Yes for PNG and JPEG; WebP within tolerance | Fine (plain JS) |
| C. WebAssembly builds of libpng, libjpeg-turbo and libwebp (`@jsquash/*`) everywhere | Near native | Good | Ours | Yes | **Needs `'wasm-unsafe-eval'`**, which the seven-entry policy does not allow. Out unless the policy changes |

No maintained pure-JS WebP decoder was found, which is why option B keeps the
browser for WebP only.

**Recommendation: B**, with two guards and one fallback rule.
- Guard 1, a self-test: once per worker, just before the first JPEG or WebP is decoded, decode a tiny embedded lossless WebP
  with known pixels through the browser path. If the pixels come back altered,
  the browser is tampering with readback; a WebP comparison then stops with a
  message instead of reporting false changes (wording is part of decision 1).
  Where `ImageDecoder` (WebCodecs) exists it gives pixels without a canvas;
  `ImageDecoder` is used only when it gives RGB frames.
- Guard 2, the parity browser check Rivon proposed, run on every image pair:
  lossless pixels identical, lossy within 2 levels per channel, Node result
  equal to browser result.
- **Final choice (SPEC decision 89):** `jpeg-js` missed the 3.13 decode
  budget, so JPEG uses the browser path with the same two guards, and the
  self-test decodes a tiny JPEG as well as the WebP. PNG stays on `fast-png`.
  `jpeg-js` is not used. The browser is asked for stored values (no
  orientation, no colour conversion, no premultiplied alpha); orientation and
  colour are ours.
- Done in B2: exifr not used, own parsers.

### 3.2 Colour and transparency

**Colour options:** (a) compare stored values as they are; (b) let the browser
convert to sRGB; (c) convert ourselves with the embedded profile.

**Recommendation: (c) for matrix-and-curve RGB profiles** (sRGB, Display P3,
Adobe RGB: three curves and a 3 × 3 matrix, read with our own parser),
then compare in sRGB. Other profiles (lookup-table and CMYK profiles) are
compared as stored. Grayscale becomes RGB by copying; palette expands with its
transparency; 16-bit becomes 8-bit by rounding (`(v * 255 + 32767) / 65535`);
a CMYK JPEG is converted by the browser's decoder, not by us (SPEC decision 97). The
roadmap asks for "making colours consistent"; (c) does it the same way in
every browser and in Node, (b) does not, and (a) would mark a P3 photo and its
sRGB export as changed everywhere.

**Transparency options:** (a) compare RGBA channels directly; (b) flatten on
white; (c) blend over white and over black and take the larger difference.

**Recommendation: (c).** Fully transparent pixels compare equal whatever colour
they hide (editors leave junk there); an alpha change shows against at least
one background; nothing depends on a chosen page colour. A fully transparent
region counts as "plain" for Area added and removed.

### 3.3 Orientation

Read the EXIF Orientation (JPEG APP1; PNG `eXIf`; WebP `EXIF` chunk) and apply
all eight cases (rotate 90/180/270, mirror, mirror plus rotate) to the decoded
pixels before anything else. Dimensions in File details, Dimensions changed,
box coordinates and the views all use the upright picture. Orientation is
consumed: never in `metadata`, never a Metadata changed (SPEC 3.8). The views show
the original files through `<img>`, which browsers already turn upright
(`image-orientation: from-image` is the CSS default), so screen and engine
agree (files with an orientation tag: see Part F). `img-10` checks it; unit tests cover all eight.

### 3.4 Reducing very large images

**Options:** (a) decode at full size, then shrink with an area average;
(b) decode at reduced size where the decoder allows (JPEG DCT scaling,
browser `createImageBitmap` resize options); (c) refuse.

**Recommendation: (a)**, because it gives the same pixels everywhere and the
pure-JS decoders do not scale while decoding; bounded by the ceiling of
decision 6 so the full-size step cannot exhaust memory. Scale factor
`sqrt(50,000,000 / (width × height))`, applied to each file on its own, area
average (box filter), done in row bands so the full-size and reduced buffers
are the only two alive.

**Trigger:** the reader sets `reducedFrom` when `width × height` is strictly
more than `LIMITS.imageMegapixels × 1,000,000` (a megapixel is 1,000,000
pixels, matching MB in section 7). `compare.ts` adds `MESSAGES.reducedSize`
once if either side has `reducedFrom`. File details and Dimensions changed
keep the real size. Boxes and crops are drawn in the reduced picture and scaled
back to real pixel coordinates.

### 3.5 Memory

A 50 MP picture is 200 MB as RGBA. Budget for a 50 MP pair, desktop: under
about 700 MB at peak. Phones: the 25 MP warning is Stage 10's; Stage 5 makes
sure nothing makes it worse.

- Decode one file, free the decoder's temporary planes, then the other.
- Never hold a warped copy: the comparison samples the new picture through the
  transform as it goes.
- Difference map: one byte per pixel (50 MB at 50 MP).
- Alignment works on small grayscale copies (at most 1 MP).
- Crops are small copies (3.11), so the big buffers are not pinned by cards.
- The views never touch decoded buffers: they show the original files from blob
  URLs (files with an orientation tag: see Part F). The engine makes no
  difference picture; Difference is built in the web app (SPEC 126(h)).
- **PRV-6:** the worker keeps the decoded pictures and the difference map only
  for the slider (Part E). They are dropped when a new comparison starts, when
  the result is closed, and on cancel; image comparisons run in a worker that
  is terminated afterwards, which is the only release a browser guarantees.
  Part B checks how `ComparisonWorker` handles its lifetime today and keeps
  Stage 3's behaviour for documents.
- Browser check: a 50 MP pair compares without the page crashing, and memory
  falls back after the result is closed (Chromium's performance memory reading).

### 3.6 Changed-pixel measure and the default sensitivity

**Options:** (a) largest per-channel difference; (b) straight RGB distance;
(c) a brightness-weighted distance in the YIQ colour space (the formula
`pixelmatch` uses: weights 0.5053, 0.299, 0.1957); (d) CIEDE2000.

**Recommendation: (c).** Close to what people notice, cheap (no powers or
roots per pixel), and well tested in screenshot tools. (d) is better but about
ten times slower on 12 MP. Each pixel's value is normalised so 0 is identical
and 1 is black against white, after the transparency rule of 3.2.

**Neighbourhood tolerance (as built in Part C, SPEC decision 102):** only when
the new picture was resampled (the same-frame step; in Part D, the alignment
transform), a pixel counts as changed only if, both ways, it differs from every
pixel in the 3 × 3 neighbourhood of the matching place in the other picture.
This removes the one-pixel seams that resampling leaves along every edge after
a resize, scale or rotation, but it also hides an edit thinner than 3 pixels
in a resampled picture (known limit). Two pictures of the same size are
compared pixel to pixel with no tolerance, so a line one pixel wide is found.
When either picture is a JPEG, colour is compared over 2 × 2 blocks (SPEC
decision 106).

**Default:** the difference map stores this value as a byte. The slider sets
the cut-off. What the default means, in plain words: "a pixel counts as changed
when its colour has moved more than about a tenth of the way from black to
white". Started at 0.10 (pixelmatch's default); Part E settled 0.1235 (SPEC decision 112). The rule: the default
is the lowest cut-off that gives zero changes on every leave-alone image pair
and every real-photo re-save, multiplied by 1.5 for margin, and it must still
find every find-it pair. One named constant.

### 3.7 Grouping changed pixels into areas

- **Merge distance:** changed pixels closer than `max(4 px, 1% of the shorter
  side)` belong to one area (dilate, then connected components with 8
  neighbours, then merge boxes that overlap or touch). On the 800 × 600 key
  this is 6 px; the shapes in `img-02` are more than 100 px apart.
- **Minimum size:** an area needs at least `max(1, round(width × height ×
  0.000005))` changed pixels (2 on 800 × 600, 60 on 12 MP). A 1 × 1 image can
  still have one area (`img-16`). Both numbers are named constants Part C
  tunes on the key.
- **Box:** bounding box of the area's changed pixels, in new-image pixels;
  Area removed uses the old-image box (the transform from Part D maps it).
- **Added, Removed or Changed (SPEC 3.8):** take a ring of unchanged pixels around
  the box (width = merge distance). A side is **plain** when at least 95% of
  its pixels inside the area match the ring's main colour within the cut-off,
  or are fully transparent. Old plain, new not: Area added. New plain, old
  not: Area removed. Otherwise Area changed. Using the ring, not the area's own
  flatness, matters: in `img-01` the old blue rectangle is perfectly flat but
  is content, not background.
- **Numbering:** reading order by box top, then box left (answer-key README),
  all areas placed in the new picture's frame so removed and added interleave
  correctly.
- **Position:** the ninth of the picture holding the box centre, the same rule
  as `area_position()` in the generator.

### 3.8 Alignment

**Options:**
(a) Fourier-Mellin: phase correlation on a log-polar transform for rotation
and scale, then phase correlation for shift. Whole-picture, unaffected by
local edits, deterministic, pure JS (an FFT on 512 × 512).
(b) Feature points plus RANSAC (ORB-like). Copes with large changes and partial
overlap, but the good libraries are WebAssembly (blocked by the CSP) or old.
(c) Coarse-to-fine search over shift, scale and angle on an image pyramid.
Simple, but slow over three parameters and can lock onto a wrong minimum.

**Recommendation: (a) to estimate, then a small (c)-style refinement** on the
pyramid to sub-pixel accuracy, scored by a trimmed difference that ignores the
worst 20% of pixels (so a real edit does not pull the estimate). Range: any
rotation, scale 50% to 200%, shift up to half the picture.

**Accept or reject:** a transform is used only if, at the provisional cut-off,
it cuts the count of changed pixels in the overlap by at least half compared
with no transform. Otherwise there is no move, and the differences are areas.
This stops a single big edit being "explained" as a shift.

**Accuracy and reporting:** shift to the nearest whole pixel; scale to the
nearest whole percent; rotation to the nearest whole degree. A card is made
only when the rounded value is not zero (shift), not 100 (scale), not 0
(rotation). Internally the estimate must be within 0.5 px at the picture
corners, so the neighbourhood tolerance hides what is left. Part D first checks
how `scripts/eval.mjs` compares `dx`, `dy`, `percent` and `degrees`.

**Image scaled stays apart from Dimensions changed:** before estimating, two
starting frames are tried. (1) The content was resized with the canvas: scale
new by the canvas ratio. (2) The canvas was cut or extended and the content
was not scaled (decision 4). The better fit wins. Image scaled is reported only
for scale left over **after** the winning frame, so `img-11` (resized with the
canvas) is Dimensions changed only and `img-06` (canvas unchanged) is Image
scaled 125%. When the two sides have different aspect ratios, frame (1) uses
the smaller of the two ratios.

**As built (Part D).** The accept rule compares the share of the overlap's
pixels that count as changed, not the count written above: a count let a big
move shrink the overlap and "halve" an ordinary edit (SPEC decision 107). SPEC
decision 108 sets which frame wins and what each frame reports; SPEC decision
110 describes the refinement as built.

### 3.9 Metadata

**Counts as Metadata changed** (recommended allow-list, decision 5), named by
their standard tag names because `img-12` expects `Model`:
`Make`, `Model`, `LensModel`, `DateTimeOriginal` (date taken), `Software`,
`ImageDescription`, `Artist`, `Copyright`, `ExposureTime`, `FNumber`, `ISO`,
`FocalLength`, `GPS position` (latitude and longitude as one value), XMP
title, description and creator, and PNG text keys `Title`, `Author`,
`Description`, `Copyright`, `Comment`. One card per property.

**Never counts:** `Orientation` (consumed, SPEC 3.8), thumbnails, maker notes and
other binary blobs, `DateTime` (the modify date, rewritten by editors on every
save), width and height tags (Dimensions covers them), resolution tags
(Resolution covers them), colour profile (colours are converted, 3.2), bit
depth, compression, quality, JFIF version, file system dates (not in the file
at all).

**DPI, by format:** JPEG: EXIF `XResolution`/`YResolution` with
`ResolutionUnit` (2 inch, 3 cm), else JFIF density with units 1 (inch) or 2
(cm); JFIF units 0 means no DPI. PNG: `pHYs` with unit 1 (metre), times
0.0254, rounded to a whole number (2835 per metre is 72 DPI). WebP: only an
EXIF chunk's resolution tags; otherwise none. Values rounded to whole DPI.

**One side only:** for an allow-listed field, recommended: a change (the
camera data was stripped, or added), with only the old or only the new value
filled. For DPI: not a change when either side stores none; File details shows
"Unknown". This keeps a PNG against a WebP of the same picture at Format
changed only.

**Format changed:** values `PNG`, `JPG`, `WEBP` (as `img-09`).
**Dimensions changed:** values like `800 × 600` (as `img-11`).
**Resolution changed:** `72 DPI` to `300 DPI`.

### 3.10 Views

**Options:** (a) one `<canvas>` per side, redrawn on every zoom and pan;
(b) `<img>` elements in a shared CSS-transformed container; (c) WebGL.

**Recommendation: (b).** The browser decodes, colour-manages and turns the
original files upright on the GPU (files with an orientation tag: see Part F); zoom and pan are a CSS `transform`, smooth
on phones, and no pixels are read back (Difference reads the two pictures back once, to make its map). Overlay is opacity; slider is a
`clip-path` that follows the handle; fade is opacity on a range input; flicker
swaps visibility on a timer (paused under reduced motion); difference shows the
difference picture, which the web app builds from the two aligned pictures (SPEC 126(h):
no engine picture; a map of at most about 4 MP, drawn into one canvas).
Boxes are one SVG layer inside the same transformed container, so they move
with the picture.

**Keeping zoom and pan in step:** one state `{ scale, x, y }` in the new
picture's pixel coordinates, owned by the view. Wheel, drag, pinch and keys
change only that state. The new side applies it directly; the old side applies
it combined with the alignment transform (in the aligned views) or the
canvas-ratio frame (side by side), so the same content point sits under the
pointer in both.

### 3.11 Crops

In the worker, after grouping: the area box plus 8 px padding, cut from the
old picture (through the inverse transform) and from the new picture, then
shrunk with an area average to at most 96 px on the longest side. Each crop is
at most 36 KB and costs one pass over its own pixels. Crop buffers are
transferred to the page, not copied. Because they are copies, the large
pictures can be released (3.5). The cost grows with the number of areas, not
the picture; the area count question is decision 8.

### 3.12 Where the work runs

All decoding, alignment, comparison, grouping and crops run in the existing
comparison worker (PERF-1). Image decoders load only when an image pair
arrives (dynamic import, PERF-4). The page transfers both files' bytes; the
worker transfers back the result (cards with crop buffers) and the alignment; it makes no
difference picture, Difference is built in the web app (SPEC 126(h)). Progress, using Stage 3's hook: front desk 0 to 0.05,
read old 0.05 to 0.3, read new 0.3 to 0.55, align 0.55 to 0.75, compare and
group 0.75 to 0.95, crops 0.95 to 1. Cancel is checked between steps and every
few hundred rows inside long loops, through the same `signal`, and ends with
"Comparison cancelled. Nothing was uploaded." Part E adds one message: regroup
at a new sensitivity, using the kept difference map.

### 3.13 Speed

Target for a normal 12 MP pair (4000 × 3000 JPEGs), development machine:

| Step | Budget |
| --- | --- |
| Decode both | 1.5 s |
| Orientation, colour | 0.2 s |
| Alignment (on 1 MP copies) | 0.5 s |
| Compare and group | 0.5 s |
| Crops | 0.1 s |
| **Total, file drop to result** | **under 3 s** |
| Slider regroup | under 0.3 s |

Mid-range phone: under 10 s total. A 50 MP pair: under 12 s on the
development machine. Part B records the measured decode times.

PNG is decoded in plain JavaScript (`fast-png`), measured at 1.4 to 1.7 s per
12 MP file, so a 12 MP PNG pair may take up to 3.5 s to decode, over the
1.5 s above. The 1.5 s decode budget stands for JPEG and WebP.

**Known miss (Part D): alignment time.** The 0.5 s alignment budget is
missed: 1.1 to 2.5 s for a 12 MP pair and 1.0 to 1.9 s for a 1 MP pair on
2026-10-18 (state line). Most of it is smoothing the copies for the
refinement, making the copies, and the edge points. One speed-up was tried
(one pyramid per scale, shared by the refined candidates) and showed no
clear gain against the machine's noise, so it was reverted. A Stage 10 speed
item, with the PNG one below.

**Known miss (Part D): accuracy at 50%.** In the sweep, a picture scaled to
50% is aligned within 0.512 old-picture pixels at the corners, against 0.5
(0.256 px in the new picture's own pixels). It is still found and reported
as 50%.

**Measured (Part E): slider regroup, 12 MP, in Node, 2026-10-23.** A 4000 ×
3000 JPEG pair (synthetic noisy gradient, one 400 × 300 patch changed; the
photos of step 5 come after), the kept difference map regrouped at each
cut-off: 0.5 to 0.03 took 130 to 260 ms (the first call after the comparison
is the slowest), within the 0.3 s budget. **Miss:** at 0.02 it took 0.7 to 0.9
s, at 0.015 0.7 s and at 0.01 1.6 to 1.9 s, because on a noisy picture most of
the 12 million pixels then count as changed and the mask and the grouping
visit all of them. The browser time is in the Part E browser check below.

**Measured (Part E): a real photo moved, 2026-10-23.** The phone photo of
`img-real-01` (4000 x 2252), each copy saved by Pillow at quality 90 with its
camera data, compared at the default sensitivity. Rotated 1 degree (canvas
kept, black corners): 0 Area cards, "Image rotated 1" only. Rotated 5
degrees: 0 Area cards, "Image rotated 5". Scaled to 80% (3200 x 1802): 0 Area
cards, "Dimensions changed" only (the canvas ratio explains the scale, as in
decision 108). Shifted 7 px right (black strip left): 0 Area cards, "Image
shifted 7,0". Each took 6 to 8 s in Node. Scratch files outside the repo; no
pair added.

**Measured (Part E): the browser check, 2026-10-23.** Chromium (headless,
Playwright) on the Vite dev server with `?pictures` (images are off the
production build until go-live), a 4000 x 3000 JPEG pair (a real photo, one
600 x 400 patch brightened by 45 levels), through the real worker. The slider
works in light, dark and 390 px phone width: it sits above the change list
inside the screen, the summary and list follow it, and at the lowest
sensitivity the "No differences found." screen keeps the slider. **End to
end, file drop to result: cold 6.0 to 6.6 s, warm (second comparison, same
page) 5.5 to 9.1 s, against the 3 s budget. A miss** (dev server, so
unminified code; the production figure is recorded at go-live below).
Slider round trip through the worker: 0.5 to 0.059: 106 to 385 ms (the first
call after a comparison is the slowest; over 0.3 s in some runs, so the 0.3 s
budget is met only most of the time); 0.049: 321 ms; 0.039: 584 ms; 0.035:
1.4 s; 0.010: 10.9 s. **Misses** below about 0.05, as in Node.

**Measured (Part E): go live, the production build, 2026-10-23.** The same
12 MP pair on `vite preview` of the production build (Chromium): file drop to
result, cold 4.4 to 4.9 s, warm 4.9 to 7.0 s (phone width the slower runs),
against the 3 s budget: **a miss**, about 1.5 times the budget. Slider round
trip through the worker 100 to 266 ms from 0.5 down to 0.039 (within 0.3 s).
A PNG against a WEBP compares ("Format changed"); `img-real-02` finds its one
Area changed; an SVG pair still gets the not-built message, now naming PNG,
JPG and WEBP; nothing was fetched from outside the origin, no policy
violation, no console error, no `.wasm` file in the build, and the policy is
unchanged.

**Measured (Part E review): slider limited to 0.05, 2026-10-23.** The slider's
High end moved from 0.01 to 0.05, because the regroup took 1.4 to 10.9 s below
about 0.05 (above). Production build, Chromium, the 12 MP pair, three fresh
pages: at 0.5 the first regroup after the comparison took 102 to 121 ms and
later ones 74 to 106 ms; at 0.05 the first took 186 to 269 ms and later ones
122 to 173 ms. All within the 0.3 s budget; the first call at 0.05 came
within 31 ms of it.

**Known miss (Part C).** Reading a 50 MP PNG takes about 10 s in Node (decode
5.9 s + reduction 4.5 s, as measured in B1), so a 50 MP pair takes about 23 s
against the 12 s above (`img-22`: 31.7 s in `npm run eval:slow`, compare,
group and crops 3.3 s of it). Not fixed in Part C; a Stage 10 speed item in
`docs/ROADMAP.md`. `img-22` is scored by `npm run eval:slow`
(`answer-key/scored-slow.json`), not by `npm run check`.

### 3.14 Reuse in Stage 6

The picture module knows nothing about file types:

```
comparePictures(old: Raster, new: Raster, options) → {
  transform,            // shift, scale, rotation, frame; or none
  findings,             // areas: kind, box, old box, crops
  differenceMap,        // kept for regroup only; the Difference view is built in the web app (SPEC 126(h))
}
regroup(differenceMap, sensitivity) → findings
fingerprint(raster) → small signature, for matching pictures quickly
```

- **Image files (Stage 5):** findings become Area cards; the transform becomes
  Image shifted / scaled / rotated.
- **PDF pages (Stage 6):** pdf.js draws each page to a `Raster`; `fingerprint`
  pairs pages, so a reordered page is Page moved, not everything changed; a
  page's transform with no content findings is Page layout changed; findings on
  an embedded picture's rectangle become Image changed on that page. The views
  of 3.10 take two picture sources, a transform and boxes, so VIEW-13 is a
  page picker in front of them. Note for Stage 6: drawing pages needs a canvas
  readback, so the guard of 3.1 applies there too.
- **SVG pictures (Stage 6):** the cleaned SVG is drawn to a `Raster`;
  findings become `pictureView.areas` (`AreaCard`), never counted (SPEC 3.9).
- **Word pictures (Stage 6):** the embedded picture's bytes go through the
  same readers, then `comparePictures` decides Image changed.

---

## 4. Answer key

### 4.1 The 12 pairs

| Pair | Expected | Scored by |
| --- | --- | --- |
| `img-01-one-area-edited` | One Area changed, Area 1 · top right | C |
| `img-02-several-areas-edited` | Three Area changed, numbered in reading order | C |
| `img-03-object-removed` | One Area removed, bottom left | C |
| `img-04-resaved-jpg` | Nothing, at the default sensitivity | C (kept green by E) |
| `img-05-shifted` | Image shifted 40, 25 (right and down) | D |
| `img-06-scaled` | Image scaled 125% | D |
| `img-07-rotated` | Image rotated 15° clockwise | D |
| `img-08-shifted-with-edit` | Image shifted −30, 20 plus one Area changed | D |
| `img-09-png-vs-webp` | Format changed PNG to WEBP only | B2 |
| `img-10-orientation` | Nothing | C |
| `img-11-different-size` | Dimensions changed 800 × 600 to 400 × 300 only | B2 |
| `img-12-camera-data-edited` | Metadata changed, Model | B2 |

### 4.2 Proposed extra pairs (gaps)

The key has no pair for Area added, Resolution changed, transparency, unusual
pixel formats, very large or damaged images. Each new pair is made by
`gen_images()` (or `gen_unsafe_extra()`), counted in `index.json`, and the "55
pairs" wording in CLAUDE.md and the answer-key README updated.

| Pair | Files | Expected | Part |
| --- | --- | --- | --- |
| `img-13-area-added` | A new shape on plain background | One Area added | C |
| `img-14-resolution-changed` | Same pixels, PNG `pHYs` 72 DPI and 300 DPI | Resolution changed, 72 DPI to 300 DPI | B2 |
| `img-15-transparent-png` | RGBA PNG, transparent background; one shape recoloured; the hidden colour under fully transparent pixels differs everywhere | One Area changed only | C |
| `img-16-one-pixel` | 1 × 1 PNG, colour changes | One Area changed, Area 1 · centre, box 0, 0, 1, 1 | C |
| `img-17-animated-webp` | Two animated WebPs, same first frame, different second frame | Per decision 3 (recommended: no changes, plus the first-frame notice) | C |
| `img-18-cmyk-jpeg` | CMYK JPEG pair, one shape recoloured | One Area changed | C |
| `img-19-16bit-png` | 16-bit RGB PNG against the 8-bit PNG of the same picture | Nothing | C |
| `img-20-grayscale` | Grayscale PNG against the same picture as RGB | Nothing | C |
| `img-21-colour-profile` | Same picture: sRGB values, no profile, against Display P3 values with a P3 profile | Nothing (colours converted, 3.2) | C |
| `img-22-over-50mp` | 8200 × 6200 PNGs (50.84 MP), flat background, one large shape recoloured; small file, as flat areas compress | One Area changed, the reduced-size notice, File details 8200 × 6200 | C |
| `img-23-jpg-vs-png` | Same picture, JPG quality 95 against PNG | Format changed JPG to PNG only | C |
| `img-24-cropped` | 800 × 600 against its left 600 × 600 | Per decision 4 (recommended: Dimensions changed only) | D |
| `img-25-thin-line-added` | Plain background against the same with a dark line 2 px wide and 400 tall | One Area added (SPEC decision 102) | C |
| `unsafe-08-pixel-bomb` | 1-bit PNG, 20000 × 20000 (well under 1 MB) | Per decision 6 (recommended: "This file couldn't be opened safely, so DiffDoc stopped.") | B2 |
| `unsafe-09-damaged-image` | PNG with the image data cut off | "This file is damaged and couldn't be opened." | B2 |
| `img-real-01`, `img-real-02` | Real photos, re-saved and edited (Part E) | Nothing for the re-saves; the real edit as areas | E |

**Generator needs:** no new Python package. Pillow 12.3.0 already in
`requirements.txt` covers RGBA, grayscale, palette, 1-bit, CMYK JPEG, PNG
`dpi=`, lossless and animated WebP (`save_all=True`; Part B checks the
build's WebP animation support with `PIL.features`), and the sRGB profile
through `ImageCms`. Two things are written by hand with `struct` and `zlib`,
as `build_pdf` already does: the 16-bit RGB PNG (if Pillow cannot write 48-bit
PNG) and a small Display P3 ICC profile (matrix and curves). The two large
pairs set `Image.MAX_IMAGE_PIXELS = None` locally. Real photos are added as
files, not generated.

---

## 5. Risks

The five most likely ways Stage 5 gets the answer wrong:

| # | Risk | Effect | Guard |
| --- | --- | --- | --- |
| 1 | Different pixels from different decoders, or tampered canvas readback, or colour handling that differs by browser | False alarms on leave-alone pairs, in some browsers only | B: one decoder in browser and Node for PNG and JPEG, colour conversion done by us, readback self-test, parity browser check. E: default set with margin over measured noise |
| 2 | Alignment wrong: a move missed, or an edit "explained" as a move | A moved picture shows as 100% changed, or a real edit disappears | D: accept only if it halves the changed pixels; trimmed scoring; sweep tests; every Part C pair must still report no move |
| 3 | Edge seams after resize, scale or rotation | Dozens of thin false areas along every edge (`img-06`, `img-07`, `img-11`) | C: 3 × 3 neighbourhood tolerance only when resampled, minimum area size, compare in one frame; D: sub-pixel refinement |
| 4 | Wrong grouping or classification | One edit split into many areas, two edits merged, a recoloured shape called Area added, wrong numbering | C: ring-based plain rule, merge distance from picture size, `img-01` to `img-03`, `img-13`, `img-15`, ordered checks |
| 5 | Metadata noise and one-sided fields | Every re-save reports Metadata changed (modify date, software), or PNG against WebP reports Resolution changed | B: allow-list, `DateTime` excluded, DPI one-sided is not a change, `img-09`, `img-14`, `img-23` |

Also watched, not top five: reduction hiding a small change in a huge picture
(the notice says so, section 8); memory on phones (3.5); two unrelated
pictures producing hundreds of areas (decision 8).

---

## 6. Decisions needed from Rivon (answered: SPEC decisions 89 to 111; Part F1 decisions are 118 to 123)

Plan decision to SPEC number: 1 → 89, 2 → 90, 3 → 91, 4 → 92, 5 → 93,
6 → 94, 7 → 95, 8 → 96.

1. **How are images decoded?**
   (a) The browser's own decoder for all three formats (the Stage 2 choice):
   fastest, but results can differ by browser and some privacy modes add noise.
   (b) Our own bundled decoders for PNG and JPEG, the browser for WebP only,
   with a self-test: same results in every browser and in our tests; JPEG
   somewhat slower; a little more to download (Part B measures both). (c) WebAssembly decoders:
   needs a change to the security policy, which is fixed.
   **Recommended: (b).** Sub-question: when a browser is found to alter
   picture data, what does the user see? Recommended: a new one-line message,
   "This browser changes picture data, so these images can't be compared
   reliably here. Try another browser.", added to SPEC section 8.

2. **When do images appear on the website?**
   (a) End of Part D, once moves are handled (no slider and no extra views
   yet). (b) End of Part F, all at once.
   **Recommended: (a).** It follows decision 51: on the site only when the
   answers are right.

3. **Animated WebP (and animated PNG): what is compared?**
   (a) The first frame, with a new notice "Only the first frame of an animated
   image is compared." (b) The first frame, silently. (c) Refused as not
   supported.
   **Recommended: (a).** The notice needs a SPEC section 8 line.

4. **A cropped picture (part of the canvas cut away, content not scaled): what
   is reported?** (a) Dimensions changed only. (b) Dimensions changed plus
   Image shifted when the cut was on the left or top.
   **Recommended: (a)**, the same reasoning as the SPEC 3.8 resize rule: the canvas
   change explains it.

5. **Which stored details count as Metadata changed, and does a detail present
   on one side only count?** Recommended: the allow-list in 3.9 (camera, lens,
   date taken, software, description, author, copyright, exposure, GPS, PNG
   text); never the modify date, thumbnails, orientation or colour profile;
   one card per detail; a listed detail present on one side only **is** a
   change (camera data stripped). DPI on one side only is **not** a change.
   Alternative: count only fields present on both sides.

6. **Is there an upper size beyond which an image is refused?** Spec section 7
   reduces anything above 50 MP, with no ceiling, but a PNG under 1 MB can claim
   400 MP and crash the page (PRV-7).
   (a) Refuse above 120 MP as "This file couldn't be opened safely, so DiffDoc
   stopped." (covers every current camera up to 102 MP). (b) 200 MP. (c) No
   ceiling.
   **Recommended: (a)**, as a new limit in `limits.ts` and a SPEC section 7 line.

7. **After a shift, scale or rotation, are the strips that only one picture
   covers compared?** (a) No: Image shifted (or scaled, rotated) explains them.
   (b) Yes: report them as areas.
   **Recommended: (a)**; otherwise every moved picture also gets edge areas.

8. **Two very different pictures: how many areas?** (a) List every area the
   grouping finds, however many. (b) Above 100 areas, show one Area changed
   covering everything that changed. (c) Above 100 areas, widen the merge
   distance until 100 or fewer remain.
   **Recommended: (b)**: an honest "this is a different picture", fast, and
   it keeps memory for crops bounded.
