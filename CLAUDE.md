# DiffDoc

DiffDoc is a website that answers one question: what changed between two
versions of a file? The user drops in an old file and a new file, clicks
"Compare Files", and sees every change as Added, Removed or Modified, with
its location. Simple outside, powerful inside.

Colour rule (SPEC section 2): in the change list, the summary counts and the
exports, Added is green (+), Removed is red (-) and Modified is yellow (~).
Inside the document, a modification is drawn as the mockup draws it: old
wording struck through in red on the old side, new wording highlighted in
green on the new side. Yellow is never painted over body text. Colour is
never the only signal.

## Source of truth

- `docs/ROADMAP.md`: build order, stage by stage, and the locked V1 decisions.
- `docs/SPEC.md`: exact V1 scope. Change labels (section 3), change card
  fields (4), location forms (5), the 95 numbered requirements (6), limits
  (7), user messages (8), out of scope (9), answer key (10), accuracy (11),
  mockup conflicts settled (12).
- `docs/mockup.jpg`: the approved UI, and the source of truth for every
  interface. It shows the upload screen and the results screen. Open it
  before building or changing any screen, and match it. SPEC section 12
  says where the mockup wins and where the spec wins. Anything it does not
  settle goes to the user.

The product is planned and the decisions are locked. Do not redesign, add
features or change scope. If something looks wrong or missing, ask the user
instead of deciding.

## Current stage

**Stage 6 Part K1 is built, waiting for sign-off (report `review-shots/s6k1.md`, branch `claude/s6-part-k`, SPEC decision 153): SVG drawn as a picture and compared. The page draws the cleaned text of each side in an `<img>` from a blob URL (never the user's file), at the size decision 8 sets with the owner's reading: **the longer side at most 4,000 px and at least 512 px**, so 400 x 300 is drawn at 512 x 384; **both sides are drawn at the old file's canvas**, so a change of the canvas size is a change in the file and not in the picture; white is behind the transparent parts. The two steps: the comparison returns the source result and the drawing the page has to make (`pictureDraw`), the page draws both sides and sends the pixels to the worker, and the worker compares them with the picture engine and answers with the areas. The areas are in the **file's own units** (the viewBox's units), are **never counted** (the count comes from the source, SPEC 3.9), and the plain-words line ("These look identical." or "N areas look different.") is a MESSAGES entry in the engine (`MESSAGES.svgLooksIdentical`, `MESSAGES.svgAreasDiffer`). A side that cannot be drawn leaves the source cards alone and says "This picture couldn't be drawn.". The answer key runs in Node, where there is no `<img>`, so it draws with **sharp** (`readers/svg/draw-node.ts`) and checks the areas by box overlap and grid position, never by exact pixels (decision 139). The cleaner now drops an element that can only draw what it references (`image`, `use`, `feImage`) **whole** when its reference points outside the file (this changes decision 151 (a)); any other element keeps its contents and loses the reference. The picture areas of `svg-01` to `svg-04` are scored, `svg-05`'s picture side stays unscored (OQ-14), and `unsafe-10` and `unsafe-12` are scored (`unsafe-12`'s expected.json is the one that changed: the canvas size is a change in the file). Part K is split by the owner: **K1** is the engine and the drawing, **K2** is the views, the source view and SVG on the site. **SVG stays in `NOT_BUILT_YET` until K2**, so the site does not offer it and no browser check of the site was run; the drawing itself was checked in Chromium on its own (`tools/browser-checks/svg-drawing.mjs`: the browser's areas are the same as Node's, and no request leaves the page). Before it: Stage 6 Part J is built (report `review-shots/s6j.md`, branch `claude/s6-part-j`, SPEC decision 152): SVG inside the file. The two cleaned element trees are compared element by element and the cards of SPEC 3.9 are written: Element added, removed, changed and moved, and Text changed. The elements are matched by id, then by their exact content, then by their place in the file, and last by how alike they are (never two elements of a different tag); the two leftover steps pair only elements that are the same element (alike, meaning at least half of the attributes of the element with fewer attributes named the same and holding the same value, the place attributes and the transform left out, or with a different own text), so two unrelated elements of the same tag are one removed and one added; **the plan puts path before content, but the built order matches exact content before path, because an element inserted before an unchanged sibling would otherwise give a false Element changed plus a wrong Element added** (the owner's approved reading, in decision 152 (b) and in the report's "unsure" section). An Element changed card names every property that differs, and the properties of an element are its attributes and its style declarations read as one list, so `fill="red"` against `style="fill:red"` is not a change (decision 138) and the order the attributes are written in is not a change. An Element moved card is either a move on the canvas ("cx=300 cy=80" to "cx=300 cy=160") or a move in the file ("child 2 of g#logo" to "child 4 of g#logo"); a move and a change of the same element are two cards in one group. A whole group is one card and its children are not listed again. The elements are compared by their local name and the namespace declarations are never compared, so a change of prefix alone is not a change. The root `svg` is compared like any other element, at "svg". The work grows with the number of elements and not with its square (hash maps and a longest increasing run, never a table over all the pairs), a gap of more than 200 unmatched children is not paired by similarity, and the cancel signal is checked between every element and every level; two files of 100,000 elements are read in about 1.9 s each and compared in about 1.5 s. The source side of `svg-01` to `svg-05` and the two new pairs `svg-06-reformatted` and `svg-07-style-vs-attribute` are scored; the picture side waits for Part K. SVG stays in `NOT_BUILT_YET` until Part K, so the site does not offer it and no browser check was run. Before it: Stage 6 Part H was built and merged (report `review-shots/s6h.md`, branch `claude/s6-part-h`, SPEC decision 150): Word structural layout. A section's page orientation and size are compared as Page layout changed at "Section N" (exact twips, orientation derived from the dimensions, sections paired by order); breaks, margins, columns and tables produce no new card, and Side by Side and Redline draw no mark (NAV-1: the card jumps nowhere). `compare/sectionLayout.ts`, `SectionLayout` in `model/document.ts`, `w:pgSz`/`w:pgMar` in `readers/docx/body.ts`. Browser check `tools/browser-checks/word-layout.mjs`. Real Word files were not checked (hand-built only). Before it: Stage 6 Part G was built and merged (report `review-shots/s6g.md`, branch `claude/s6-part-g`, SPEC decision 149): Word pictures. Pictures in the body, table cells, headers and footers are read (`readers/docx/pictures.ts`) and compared in story order with the text (`compare/docImages.ts`): Image added, removed, changed, moved and resized; the same bytes are never decoded; different PNG, JPEG or WebP pictures are compared at their display size at 150 dpi; EMF, WMF, TIFF and links by bytes only; the picture notice is removed. Side by Side and Redline show a placeholder row per picture. Browser check `tools/browser-checks/word-pictures.mjs`. Before it: Stage 6 Part F was built and merged (549ff0c, report `review-shots/s6f.md`, SPEC decision 148): PDF page views. A PDF result has one tab row (Side by Side, Redline, Pages, Overlay, Slider, Fade, Flicker), a page picker (`apps/web/src/PagePicker.tsx`), and one page pair drawn at 150 dpi in the comparison worker on request from the Files the user chose (`ComparisonWorker.drawPages`, `apps/web/src/pdfPages.ts`); the worker sends the page list and image boxes beside the cards (`pdfPages`); cards jump to their page and box. Browser check `tools/browser-checks/page-views.mjs`. Before it: Stage 6 Part E was built (report `review-shots/s6e.md`, branch `claude/s6-part-e`, SPEC decision 147): PDF Page layout changed (`packages/engine/src/compare/pageLayout.ts`, one card per paired page with the same text and a different drawing, every header and footer line and image box masked, 2 pt tolerance), the pictures-and-layout notice removed, early page cards with "Checking pictures and page layout" on the result screen, and the Chromium measurements in decisions 145 and 147; `pdf-07` and the new `pdf-20` scored. Before it: Stage 6 Part D was built (report `review-shots/s6d.md`, branch `claude/s6-part-d`, SPEC decision 146): PDF Image added, removed, changed, moved and resized on paired pages with text, a 2 pt place tolerance, suspect images compared as 150 dpi cut-outs in the comparison worker; `pdf-06`, `pdf-16` to `pdf-19` and `pdf-22` scored. Before it: Stage 6 Part C2 (report `review-shots/s6c2.md`): Step 0 is done (the page reading takes the dropped files as Blobs, so each page worker reads its own bytes and the comparison worker holds none; a worker closes a file before opening the other; `MESSAGES.fileUnreadable` for a file changed on disk; the large-image rule samples the first, middle and last pages; JPEG 2000 and JBIG2 fixtures in the Chromium check; SPEC decisions 135, 144 and 145 updated with the measured figures). Steps C to G are done on branch `claude/c2-continue` (2026-11-04): the page pairing (`packages/engine/src/compare/pages.ts`, SPEC decision 133, owner-approved: gaps of equal size paired in order, otherwise 3-word shingle containment at 0.5 for pages of 15 words or more; a blank page added is Page added) is wired into the comparison, with Page added, Page removed and Page moved cards and "Reading page N of M"; `pdf-04`, `pdf-05`, `pdf-12` to `pdf-15`, `pdf-21` and `pdf-23` scored; SPEC decision 145 says about 2 to 3 minutes. Round 2 (T1 to T5, 2026-11-04): short pages in a gap of unequal size are paired by shared words (decision 133); the slide pairs `pdf-24` and `pdf-25`; property tests for the pairing (`compare/pages.property.test.ts`); fixes for the text order of an unpaired reflowed page, the progress bar going back (`apps/web/src/pageProgress.ts`) and the place of a removed-page card. Round 3 (2026-11-05): decision 76 changed by the owner (option 5, merged from `claude/d76-joining`): across a page or column break two paragraphs are never joined when both the main and the largest font sizes of the two lines differ by more than 10%, or before a list marker such as "b)", so `pdf-24` and `pdf-25` are scored; identical PDFs skip the page workers; the page reading applies the text reader's character cap and decision 72 and stops early; shared words ignore punctuation at word ends; a page worker failure shows MESSAGES.unsafe, and `ComparisonWorker.compare` takes Files only with the PDF options. Still to do on the owner's PC: the real-app memory measurement with C300, cancel during page reading, the progress bar, the page cards with a real PDF pair and a 300-page identical-files comparison, all in Chromium with the header on. Before C2: Part C1 (report `review-shots/s6c1.md`, signed off): the PDF page-reading service (one 72 dpi render per page, a fast image hash, 2 to 4 workers, progress and Cancel), from the Part C0 measurements (`review-shots/s6c0.md`) recorded as SPEC decisions 142 to 145. Before C1: Part B2 (report `review-shots/s6b2.md`): the security policy is also sent as an HTTP header (`apps/web/csp.ts`, `apps/web/public/_headers`, `vite preview`; SPEC decision 140), because a meta tag does not reach the comparison worker, and SPEC Stage 6 decisions 131 to 141 are recorded. Before it: Part B, the PDF page-drawing spike (`review-shots/s6b.md`), and Part A (`review-shots/s6a.md`): G4b clean-ups, the Difference view removed (SPEC decision 130: five picture views), and the Stage 6 plan, whose eight decisions the owner approved on 2026-10-29. Stage 5 (images) before it: Part G4b (report `review-shots/g4b.md`): an engine fix for crop-shifted pictures, SPEC decision 129: a move is also accepted when the changed share without the 3 x 3 tolerance halves, and with different canvas sizes a 4 px band along the edges is not compared. Part G3 (SPEC decision 128: the Difference note for different sizes, move amounts and sizes on the cards, Metadata changed as one row; the puzzle-photo test `review-shots/g3.md`) and Part G4 (the causes, `review-shots/g4.md`) came before it. Parts F2 and G1 (SPEC decision 127, no text selection in a picture pane; checked by `tools/browser-checks/picture-drag.mjs`) are signed off.** The plan is
`docs/STAGE5_PLAN.md`; its decisions are `docs/SPEC.md` "Stage 5 decisions" 89
to 126. Part F is split: F1 (done) is the picture view's first half, F2 (done) is the other five views. Done so far: the PNG, JPEG and
WebP readers (Part B1); the file-fact cards and the image branch in `compare.ts`
(Part B2); the pixel comparison, Area cards with crops (Part C); the alignment
and the Image shifted, scaled and rotated cards (Part D); the sensitivity
slider, the default 0.1235, the real photos `img-real-01` and `img-real-02`, and
images on the production site (Part E); Part F1: Side by Side for pictures
(`apps/web/src/PictureView.tsx`, `pictureGeometry.ts`: two sources, a move, a
box list), one shared zoom and pan, selecting a change, no Redline tab for
pictures, upright canvases for oriented files, blob URLs released when the
result closes (`pictureSources.ts`), and the tall empty page fixed for picture
results. The development `?pictures` switch is gone. `npm run eval:slow` scores
`img-22`; run it before a part is signed off. The production result screen for
an image has the change list, the slider and five views (Side by Side, Overlay,
Slider, Fade, Flicker; no Redline; Part F2, SPEC decision 126; the Difference view was removed in Stage 6 Part A, SPEC decision 130). Known miss recorded in Part E: the 12 MP end-to-end time
(about 4.4 to 7 s against 3 s). The slider stops at a cut-off of 0.05, because
regrouping below that took 1.4 to 10.9 s (SPEC decision 115). After F1, an engine fix
(SPEC decision 124): pictures of different sizes with no move are compared
through an area average and sharpness matching (`compare/pictures/match.ts`),
so a sharp upscale of a soft picture is not hundreds of tiny areas; same-size
pairs are untouched, and its speed and memory misses are in ROADMAP Stage 10. Stages 1 to 4 are done. Decisions the answer key makes where the spec is
silent are listed in `answer-key/README.md`. Decisions made during Stages 3 to
6 are in `docs/SPEC.md` under "Stage 3 decisions", "Stage 4 decisions",
"Stage 5 decisions" and "Stage 6 decisions" (131 to 151 so far).

**TEMPORARY:** formats not built yet get the message "This format isn't
supported in this early version yet. Only TXT, MD, DOCX, PDF, PNG, JPG and
WEBP files can be compared right now." (`MESSAGES.notBuiltYet`,
`NOT_BUILT_YET` in `packages/engine/src/compare.ts`). Each stage deletes its
formats' entries and names the new format in the message: MD, DOCX and PDF
(done in Stage 4); PNG, JPG and WEBP (done at the end of Stage 5 Part E); SVG
in Stage 6, which also deletes the message, the table and its test.

## Locked V1 decisions (ROADMAP.md, Stage 1)

1. Moved content is Modified, labelled "Moved", old and new positions linked.
   Never an add plus a remove.
2. Only the 8 formats below. The mockup's extra format cards are cut.
3. The mockup's "Text View" and "Raw Changes" tabs are V1 views.
4. OCR is English only. The language is a setting, not hard-wired.
5. Limits, all in one settings file, checked before comparing: any file
   50 MB; PDF and Word 300 pages; OCR 50 scanned pages; images 50 megapixels
   (larger compared at reduced size, with a notice); TXT and MD 10 MB; SVG
   10 MB; phone warning above about 100 pages or 25 megapixels.
6. Pairing: PDF with PDF, DOCX with DOCX, TXT with TXT, MD with MD; PNG, JPG
   and WEBP with each other in any mix ("Format changed"); SVG with SVG.
   No Word against PDF in V1.
7. Browser-first. The optional server helper comes only after every Must
   requirement is done, and runs only when the user agrees each time.

## The 8 formats

Documents: PDF, DOCX, TXT, MD. Images: PNG, JPG/JPEG, WEBP. Vector: SVG.

## Everything runs in the browser

Files are compared on the user's own device. No upload, no account, no
tracking. Every library DiffDoc needs is served from our own site. No file
content ever leaves the device in V1 (PRV-1 to PRV-3).

## Layout

- `packages/engine/`: the comparison engine, its own package with no UI code.
  `src/intake` (front desk), `src/model` (shared language), `src/readers/<format>`
  (one reader per format), `src/compare` (comparers).
- `apps/web/`: the website. Only sees change cards from the engine.
  A small set of screen tests (vitest + jsdom) is in `apps/web/src/Result.test.tsx`; `npm test` runs it.
- `answer-key/`: the 104 test pairs from SPEC section 10, 71 find-it, 20 leave-alone and 13 safety (49, plus unsafe-06, docx-09, docx-10, unsafe-07, pdf-real-01 and pdf-real-02 added in Stage 4, and img-13 to img-25, unsafe-08, unsafe-09, img-real-01, img-real-02 and img-26 to img-28 added in Stage 5, and pdf-12, pdf-13, pdf-14, pdf-15, pdf-21, pdf-23, pdf-24 and pdf-25 added in Stage 6 Part C2, and pdf-16 to pdf-19 and pdf-22 added in Stage 6 Part D, and pdf-20 added in Stage 6 Part E, and docx-11 to docx-14 added in Stage 6 Part G, and docx-15 to docx-19 added in Stage 6 Part H, and unsafe-10 to unsafe-13 added in Stage 6 Part I, and svg-06 and svg-07 added in Stage 6 Part J, and unsafe-10 and unsafe-12 scored in Stage 6 Part K1). 100 pairs are scored. Format in its README.
- `tools/answer-key/generate.py`: builds every answer-key file. Edit this, not
  the generated files.
- `scripts/eval.mjs`: `npm run eval`. Checks the answer key, runs the engine
  on every pair it can handle, and reports missed changes and false alarms per
  pair. `answer-key/scored.json` lists the pairs it must score; that list only grows.
  `npm run eval:slow` scores only the pairs in `answer-key/scored-slow.json`
  (too slow for every commit: img-22); it must pass before a part is signed off.
- `tools/browser-checks/`: real-page checks of the built site in Chromium
  (Playwright, not a repo dependency). Slow, so not in `npm run check`; run
  by hand as its README says.
- `scripts/build-oversized-pdf.mjs`: builds the one answer-key file too big
  to keep in the repo (the 53 MB, 412-page PDF). Eval runs it first.

## Toolchain

- npm workspaces, TypeScript 7 (strict, `exactOptionalPropertyTypes`),
  Node 22.18+ (runs `.ts` tests directly with `node --test`).
- Node 22 is the reference runtime. The image box test in
  `packages/engine/src/readers/pdf/pages.test.ts` allows 0.5 point, because
  pdf.js stores image corners as Float16 where Float16Array exists (Chromium, Node 24+).
- `apps/web`: Vite + React, built to static files. No server, no CDN: the
  production build sets a Content-Security-Policy allowing only our own origin.
- The shared language lives in `packages/engine/src/model/`. Build every
  reader and comparer on those types; never add a label, field or location
  form the spec does not describe.
- Reader libraries are chosen in `packages/engine/README.md` and installed
  when their stage starts.
- A pre-commit hook (`.githooks/pre-commit`, enabled by `npm install`) runs
  `npm run check` and blocks the commit if it fails. Do not bypass it.

## Commands

- `npm run dev`: local dev server for the website.
- `npm run build`: static build in `apps/web/dist/`.
- `npm run check`: typecheck, engine tests and answer key. Runs on every commit.
- `npm run typecheck`, `npm test`, `npm run eval`: the three parts on their own.
- `npm run eval:slow`: scores the slow pairs in `answer-key/scored-slow.json`
  (`img-22`). Not part of `npm run check`; must pass before a part is signed off.
- Regenerate the answer key:
  `python3 -m venv tools/answer-key/.venv && tools/answer-key/.venv/bin/pip install -r tools/answer-key/requirements.txt && tools/answer-key/.venv/bin/python tools/answer-key/generate.py`
