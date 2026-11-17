# Stage 9 plan: exports

**State (2026-11-16: the plan is written; Parts B, C, D, E1, E2a and F are built (branches
`claude/s9-part-b` to `claude/s9-part-f`, stacked, nothing merged).** The plan was written on
branch `claude/s9-plan` from master (`19175a1`). The owner answered the design questions on
2026-11-15; the answers are section 6 (decision 14 holds the answers to section 8), and the report
of the plan is `review-shots/s9-plan.md`. **Part E1 is done** (the maker, the font and the sample
report; SPEC decision 183; report `review-shots/s9e1.md`): the owner accepts the sample report
before Part E2 (the report itself) is built. **Part E2a is done** (the report itself, the menu
entry, the progress line and the Cancel, the four fixes of the E1 sample, and the E1 spike is
gone; SPEC decision 184; report `review-shots/s9e2a.md`). **Part F is done** (the progress and the
Cancel of every export, the measurements of the big files, the memory after a Cancel, the walk over
every format in three states on four screens, and the stage done; SPEC decision 185; report
`review-shots/s9f.md`). **The stage is done**: the four exports match what is on screen.

This plan follows `docs/ROADMAP.md` Stage 9 and the SPEC (EXP-1 to EXP-7, the PRV rules, the
security policy of decisions 140 and 159, and decisions 167 to 179). Where it changes a SPEC line,
the owner decided it (section 6): EXP-1 and EXP-5 are reworded in this plan's commit (decision 13);
every other SPEC decision is written by the part that builds it (180 and on). Anything the ROADMAP
scope does not settle and this plan would add is listed as "open, to the owner", never as scope.
Stage 9 does not take the work of Stage 10 (the privacy page, speed, the server helper) or Stage 11
(Firefox, Safari and real phones, the screen reader pass, mockup polish).

---

## 1. What already exists

Checked in the code on 2026-11-15. None of it is rebuilt; the exports reuse it.

| Stage 9 item | What exists | Where |
| --- | --- | --- |
| Export control | Not built. The result head has the back button, the file name, the summary and "Processed on your device" | `apps/web/src/Result.tsx:1343-1352` |
| Export code | None. No export, download or save code anywhere in the site | none |
| The change card | Every SPEC section 4 field is typed: type, label, location, content type, old and new value, significance, group, markers; a move carries its old location; label detail (words, cells, properties, area box and crops) | `packages/engine/src/model/change.ts:112-123` |
| The result | Changes, file details, notices, the SVG picture areas and source view; `notCompared` is "kept as data for the Stage 9 exports" | `packages/engine/src/model/result.ts:10-38` |
| The summary | `summarize()` and `summaryLine()` (RES-1 wording) | `model/result.ts:62`, `:68`; `Result.tsx:210` |
| Locations | `formatLocation()` writes SPEC section 5; `cardWhere()` adds a move's old place and "runs throughout". The list already shows this full form | `model/location.ts:57`, `view/where.ts:10` |
| Card wording on screen | The symbols (`+`, `−`, `~`), `explain()` (Style and Formatting), `amount()` (shift, scale, rotation, dimensions, page size), the markers and the "Unsure" reason line | `Result.tsx:63`, `:69`, `:82`, `:150`; `MESSAGES.unsureReason` (`model/messages.ts:113`) |
| Groups | Set in the engine; the swap group is named "swap: Q4 → Q1"; `isSwapGroup()` and `swapOf()` are exported for the screen | `compare/repeated.ts:46`, `:92`; SPEC decisions 167, 174 |
| What is on screen | List order (`listRows`, `listOrder`), filters (`Filters`, `passes`), the switches that are on and their hidden counts, the slider position and its hidden count, the search text and its counts | `Result.tsx:686`, `:761`, `:309-313`, `:889`, `:899`, `:1053`; decisions 171 to 178 |
| A plain table of the changes | Raw Changes: one row per change in list order, every field, following the filters, switches and search | `Result.tsx:775`, SPEC decision 175 |
| Pictures | Area crops drawn into canvases; the image pair from blob URLs; PDF pages drawn one pair at a time on request; the SVG drawings | `Result.tsx:120-139`, `pictureSources.ts:15`, `pdfPages.ts:111`, `svgDrawing.ts` |
| Location data in a picture | A Metadata changed card names its field; the GPS field is "GPS position" | `readers/raster/facts.ts:235` |
| The security policy | One text: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data: blob:; ...`, as a meta tag and an HTTP header; a test fails if they differ | `apps/web/csp.ts`, `apps/web/public/_headers`, `scripts/csp-header.test.mjs`, decision 140 |
| Build check | Fails if the built site carries Node code | `scripts/check-build.mjs` |
| Serving a third-party file with its licence | The OCR engine, its core and model, each with its licence file, from our own site | `apps/web/vite.config.ts:56-109`, decision 159 |
| Reading a PDF back | pdf.js 6.4.299 is already a dependency of the engine | `packages/engine/package.json` |

---

## 2. Scope

**In Stage 9:**
- One export model, made from the result on screen and the screen's state, that all four exports
  are drawn from (decision 11).
- The **Export Report** button and its menu in the result head (decision 2), the privacy line
  (decision 9).
- **JSON** (decision 4), **HTML** (decision 5), **PNG** (decision 6) and the **PDF report**
  (decisions 7 and 8), all made on the user's device (EXP-6).
- The "Left out of this export" block at the top of every export (decision 1).
- Progress and Cancel for a slow export, and the time and memory of the worst cases (decision 10).
- The golden export files, the HTML safety test and the export browser check (decision 11).

**Not in Stage 9:** the mockup's download icons on the two panes (decision 3); share links and
saved comparisons (SPEC section 9); the privacy page and "no file data leaves the device" proofs
of Stage 10 beyond what each export part checks; Firefox, Safari, real phones and the screen reader
pass (Stage 11); any change to the engine's cards, counts or the answer key.

---

## 3. Risks

- **The exports and the screen drifting apart.** Four writers and one screen. All four are drawn
  from one export model built from the screen's own state (list order, filters, search, switches,
  slider), and the wording of a card (symbol, label, location, detail line, markers) moves out of
  `Result.tsx` into one module both use (Part B), so the screen and the exports cannot word a card
  differently.
- **jsPDF's optional extras.** `jspdf@4.2.1` lists `html2canvas`, `dompurify`, `canvg` and
  `core-js` as optional dependencies, and its ES build has `import('html2canvas')`,
  `import('dompurify')` and `import('canvg')` (checked 2026-11-15). npm installs them by default and
  Vite may build them into chunks. Part E1 proves none of them is in the built site (decision 7).
- **Text in any language in the PDF.** jsPDF embeds a subset of a TTF we serve; one font cannot
  hold every script, and jsPDF does not shape Indic or CJK text. Text the font lacks is drawn by
  the browser as a picture (decision 7). Part E1 shows the owner one sample report first.
- **The PDF report's page thumbnails.** A PDF page card's thumbnail needs the page drawn; the page
  views draw one page pair at a time at 150 dpi (decision 148). A 300-page pair with every page
  changed would draw up to 300 page pairs. Measured in Part E2 (decision 10).
- **Size of a self-contained HTML file.** Pictures are inside it as PNG data (about a third bigger
  than the bytes), and a 300-page Side by Side is long. Measured in Part C.
- **Canvas limits for the PNG.** Phone browsers refuse very large canvases; the PNG stays within
  16 megapixels (decision 6).
- **Memory.** Making an export holds the result, the drawn pictures and the file being made at
  once. Every part measures the browser's peak memory for its worst cases, and the memory after
  Cancel (decision 10).
- **The user's file names and file text inside an exported HTML file.** Escaped, never markup
  (decision 5), proven by the safety test (decision 11).

---

## 4. Parts

Rules for every part (as in Stage 8): each part is its own branch from the last accepted one, its
own commits through the pre-commit hook, its own report in `review-shots/`. It runs `npm run check`
and the browser checks for what it touched, runs the sync command, and stops. No part starts the
next. No `expected.json` changes and no answer-key pair is added. A golden export file, once the
owner accepted it, is never rewritten to make a test pass without the owner's explicit approval
(decision 11). **Model for each part:** chosen by the owner when the part starts.

### Part B: the export model, JSON, the button and the menu

**Goal:** the first export works end to end, and the shape every other export is drawn from exists.

- Start: the two open points of section 8 for Part B go to the owner.
- Move the card wording out of `Result.tsx` (the symbols, `explain`, `amount`, the markers and the
  "Unsure" line) into one module (`apps/web/src/cardText.ts`) that the screen and the exports both
  use. Nothing on the screen changes; every web test passes unchanged.
- The export model (`apps/web/src/export/model.ts`): from the result on screen, the list order,
  the filters, the search, the switches and their hidden counts, the slider and its hidden count,
  and the clock, it makes one plain object: the files, the "Left out of this export" block, the
  date, the settings, the summary (the full totals, as on screen), "Showing 12 of 40 changes", the
  notices, `notCompared`, every change the list shows in list order with all its fields, and the
  groups (decisions 1 and 4).
- The JSON writer (`export/json.ts`) and the save step (`export/save.ts`: a Blob, a link with
  `download`, the URL released after; the file names of decision 9).
- The **Export Report** button and its menu in the result head (decision 2), only the exports that
  are built listed; the privacy line and the GPS line (decision 9); off, with the reason in words,
  while a comparison again runs or a PDF's pages are still drawn.
- The wording in `model/messages.ts` (the button's reason, the privacy line, the GPS line, the
  "Left out" block's lines).
- Golden JSON files (decision 11) for `text-07-hundred-changes` (also with Modified off and with a
  search), `md-03-bold-added`, `docx-20-repeated-swap`, `pdf-06-image-swapped`,
  `pdf-09-scanned-text-edited`, `img-02-several-areas-edited`, `img-12-camera-data-edited` and
  `svg-08-moved-and-changed`, each checked by hand against the screen when first written; the
  report says how.
- `tools/browser-checks/exports.mjs` started: the JSON of one pair of each format saved in
  Chromium on the built site with the policy header, its counts equal to the summary on screen.
- SPEC decision 180, and a row in SPEC section 12 for the panes' download icons (decision 3).

**Files touched:** `apps/web/src/Result.tsx`, new `cardText.ts`, new `export/` (`model.ts`,
`json.ts`, `save.ts`, the golden files, tests), new `ExportMenu.tsx` (or inside `Result.tsx`),
`styles.css`, `packages/engine/src/model/messages.ts`, `tools/browser-checks/exports.mjs`,
`docs/SPEC.md`.

**Done when:** every golden JSON matches and was checked by hand against the screen; the button and
menu work on a desktop and at 390 px, in light and dark, by mouse and keyboard; the button is off
while a comparison again runs; the privacy line shows, and the GPS line shows for a result with a
"GPS position" Metadata changed card (a web test); the browser check saves the JSON of each format
with no request outside our origin; `npm run check` passes with 129 pairs scored at 0 / 0.

### Part C: HTML

**Goal:** one file that opens in any browser, shows what the screen shows, and can run nothing.

- `export/html.ts`: from the export model and the views the result already has, one file
  (decision 5): the "Left out" block, the summary, the change list (crops for areas, a group as an
  open `details` row), then the one view of its format. Every change in the list is a plain `#`
  link to its place in the view.
- Safety (decision 5): the policy inside the file, no script, one escape function for every piece
  of file text and every file name, pictures re-drawn as PNG data at most 2,000 px on the longer
  side (a PDF's page pictures at most 1,200 px: decision 15).
- Light and dark inside the file (the colour rule of SPEC section 2: green, red, yellow only in the
  list and counts; symbols always).
- The HTML safety test (decision 11): fixtures under `apps/web/src/export/fixtures/` (a TXT and an
  MD pair holding `<script>alert(1)</script>`, an `onerror` attribute and a `javascript:` link, and
  an SVG pair with a script inside and one real change), plus the answer key's
  `unsafe-04-svg-with-script` read only.
- Web tests: the HTML's list text equals the screen list's text, with a filter and a search on.
- The browser check opens each saved HTML file: no request, no script run, no dialog, no console
  error.
- Time, size and peak memory measured on `text-07`, a 300-page pair and a 200-area picture pair.

**Files touched:** new `export/html.ts`, `export/pictures.ts` (canvas to PNG data), the fixtures and
tests, `ExportMenu.tsx`, `tools/browser-checks/exports.mjs`, `docs/SPEC.md` (decision 181).

**Done when:** the HTML of every golden pair matches the screen list (web tests); the safety test
passes in jsdom and in Chromium (the markup shows as text or is dropped, no script runs, no request
is made); the measured worst cases are under 30 s and 1 GB, or went to the owner (decision 10).

### Part D: PNG

**Goal:** a picture of old, new and the differences that can be pasted anywhere.

- `export/png.ts` (decision 6): images and SVG, old and new side by side with the numbered boxes
  as on screen and a key under them; a PDF, the page pair open in a page view, otherwise the
  changed places; TXT, MD and Word, the changed places side by side, drawn by our own code. The
  "Left out" block at the top, and the cut-off line at the top as well as at the foot.
- The limits: pictures at most 4,000 px on the longer side, the whole PNG at most 16 megapixels.
- Drawn off the page's main thread where the browser allows it (an `OffscreenCanvas` in a worker).
- Tests: the layout (which lines and boxes are drawn) against the export model; the browser check
  decodes each saved PNG and checks its size and box places against the screen.
- Time and peak memory measured on `text-07`, a 300-page pair, a 200-area picture pair and a
  50-megapixel pair.

**Files touched:** new `export/png.ts`, tests, `ExportMenu.tsx`, `tools/browser-checks/exports.mjs`,
`docs/SPEC.md` (decision 182).

**Done when:** the PNG of each golden pair is within the limits, its boxes are where the screen
draws them, its key and its "Left out" block match the export model; the cut-off line is at the top
and foot of a picture that was cut (`text-07`); the measured worst cases are under 30 s and 1 GB, or
went to the owner.

### Part E: the PDF report

**E1, the maker and the font (a spike, accepted by the owner before E2).**
- Start: the font point of section 8 goes to the owner.
- Install `jspdf` at exactly `4.2.1` (no range) in `apps/web`, loaded only when the PDF report is
  chosen (PERF-4).
- The three checks of decision 7, pasted in the report: the build check (extended
  `scripts/check-build.mjs`) proves `html2canvas`, `dompurify`, `canvg` and `core-js` are not in
  the built site; `npm audit` shows no known issue for `jspdf` and its dependencies; a browser check
  proves the PDF is made under the policy unchanged, with no `eval` (a policy violation listener,
  and Chromium's `allowUnsafeEvalBlockedByCSP` off, as decision 140 found), and no request outside
  our origin.
- The font, served from our own site, with its licence (OFL) in full next to it, as the OCR model's
  licence is (`vite.config.ts`). Its size and the size it adds to a report are measured.
- Text in a script the font lacks is drawn by the browser into a picture.
- One sample report to the owner: lines in Latin, Greek, Cyrillic, Chinese, Japanese, Arabic and
  Hindi, a change of each kind, a picture card.

**E2, the report.** E2a is the report itself and the menu entry; E2b measures the big files.

**E2a, the report (done: branch `claude/s9-part-e2a`, SPEC decision 184, report
`review-shots/s9e2a.md`).**
- `export/pdf.ts` (the maker and the report's drawing), `export/pdfReport.ts` (the plan of the
  report: what it holds, as plain data), `export/pdfViews.ts` (the words and the pictures it needs
  from the result on screen).
- The summary page, then every change the list shows, in list order, with its words and a thumbnail
  where a picture of the change exists (decision 8).
- "PDF report" in the Export Report menu, with the progress line and the Cancel (decision 10).
- The four fixes of the E1 sample (the owner's list of 2026-11-16).
- The E1 spike is gone: the page, its build entry, the sample and its check.
- The tests: the plan of the report in Node, and the browser check reads the saved PDF back with
  pdf.js.

**E2b, the measurements (done in Part F: branch `claude/s9-part-f`, SPEC decision 185, report
`review-shots/s9f.md`).**
- Start: nothing is open.
- The time and the browser's peak memory of the worst cases (decision 10): `text-07`, a 300-page
  pair with every page changed, the 300-page scan pair and a 200-area picture pair, and the memory
  after Cancel. **Done in Part F: all four exports, every worst case, and the memory 3 s and 15 s
  after a Cancel.**

- Start: the "totals by category" point of section 8 goes to the owner (answered: decision 14 (d)).
- `export/pdf.ts` (decisions 1, 7, 8): the summary page (the files compared, the date, the totals,
  the "Left out" block, and a link to the first change), then every change the list shows, in list
  order, with its location, markers, the "Unsure" line, its words, and a thumbnail where a picture
  of the change exists. **Built in E2a.**
- Page thumbnails drawn for the report at a low resolution, through the existing page drawing.
  **Built in E2a.**
- Tests: the browser check reads the saved PDF back with pdf.js and compares its text, in order,
  with the screen list, the summary page's totals with the summary, and checks the link to the
  first change points at its entry. **Built in E2a.**
- Time and peak memory measured on `text-07`, a 300-page pair with every page changed, the
  300-page scan pair and a 200-area picture pair, and the memory after Cancel. **Done in Part F.**

**Files touched:** `apps/web/package.json`, `package-lock.json`, new `export/pdf.ts`,
`export/fonts.ts`, the font and its licence, `vite.config.ts`, `scripts/check-build.mjs`, tests,
`ExportMenu.tsx`, `tools/browser-checks/exports.mjs`, `docs/SPEC.md` (decisions 183 and 184).

**Done when (E1):** the three checks pass and are pasted; the owner accepts the sample report.
**Done when (E2):** the PDF of every golden pair reads back as the screen list; the summary page
matches the summary and links to the first change; the measured worst cases are under 30 s and
1 GB, or went to the owner.

### Part F: big files, the walk, the stage done

**Goal:** the ROADMAP's "done when": all four match what's on screen.

**Done (branch `claude/s9-part-f`, SPEC decision 185, report `review-shots/s9f.md`).**

- Progress and Cancel finished for every export (decision 10): the line "Making the PDF report:
  40 of 100 changes" after about 1 s, Cancel saves nothing and frees the memory.
- The worst cases measured again for all four exports together: time, browser peak memory, and the
  memory after Cancel.
- The export browser check over one pair of each format (PDF, Word, TXT, MD, PNG, JPG, WEBP, SVG)
  and a scanned PDF, each with and without a filter and with a switch on, on a desktop and at
  390 px, in light and dark: the four files saved and compared with the screen, no request outside
  our origin, no policy violation.
- The docs: the SPEC decision of the stage, ROADMAP Stage 9 done, this state line, CLAUDE.md.
- `npm run eval:slow` passes.

**Files touched:** `export/` (progress and Cancel), `ExportMenu.tsx`, `tools/browser-checks/exports.mjs`,
`docs/SPEC.md`, `docs/ROADMAP.md`, `docs/STAGE9_PLAN.md`, `CLAUDE.md`.

**Done when:** every export of every checked pair matches the screen, the "Left out" block is at
the top of each and names what the screen hides, no export is over 30 s or 1 GB without the owner's
decision, and Cancel frees the memory.

---

## 5. Test files

No answer-key pair is added and no `expected.json` changes (decision 11). The answer key scores
the engine; the exports are checked by:

| What | Where | Made in |
| --- | --- | --- |
| Golden JSON files of eight pairs, one with a filter and a search | `apps/web/src/export/golden/` | B |
| The HTML safety fixtures (TXT, MD and SVG pairs holding markup and a script) | `apps/web/src/export/fixtures/` | C |
| `unsafe-04-svg-with-script` | the answer key, read only | C |
| The export browser check | `tools/browser-checks/exports.mjs` | B, grown in C, D, E, F |

---

## 6. Decisions (approved 2026-11-15, and again on 2026-11-16 for Part C)

The owner answered the questions on 2026-11-15; the answers are as written here. Decisions 15 and
16 are the owner's answers and acceptances of 2026-11-16 (Part C).

1. **What an export holds: what the list shows** (EXP-7). The changes the filters and the search
   leave, in list order (decision 178 (b): a group's cards together); the summary with the full
   totals, as on screen (decision 173: the summary never follows a filter); the line "Showing 12
   of 40 changes"; the notices as on screen. The switches and the slider apply, because they change
   the result itself. **The "Left out of this export" block** names each filter that is on, the
   search text, each switch that is on with its hidden count, the slider cut-off with its hidden
   count, and the PNG's cut-off line (decision 6); with nothing left out it says "Every change is
   included." **It sits at the top of every export, never at the end**, so a reader sees it before
   the changes: in the PDF on the summary page, in the HTML above the list, in the JSON as a
   top-level field, on the PNG in its key at the top.
2. **Placement: the result head, at the right, as the mockup draws it.** One "Export Report" button
   (SPEC section 12); "Processed on your device" moves under it. It opens a short menu, a
   disclosure list reachable by keyboard, of the four exports. On a phone the head stacks: the
   button full width under the summary, and the menu opens as a list under it, pushing the content
   down (no floating popup). It is on every result, "No differences found" too. It is off, with the
   reason in words, while a comparison again runs or a PDF's pages are still drawn.
3. **The mockup's download icons on the Old Version and New Version panes are left out.** They are
   not in the SPEC, the two files are already on the user's device, and SPEC section 12 keeps one
   Export Report button for every export. Part B records it as a row of SPEC section 12.
4. **JSON: a versioned envelope with every field, and no pixels.** In this order: `format`
   ("diffdoc-result"), `version` (1), `files` (both files' details), then **`leftOut`** (the block
   of decision 1, right after the version and the files), then the date, `settings` (switches,
   slider, filters, search), `summary` (the full totals), `shown` (count and of), the hidden counts,
   `notices`, `notCompared`, `changes` and `groups`. Each change: its number in the list, symbol,
   type, label, location (its parts and its written form), old location for a move, content type,
   old and new value, significance, group, markers ("Read from a scan", "Unsure") and its detail.
   **Every change's markers and its group are kept in its fields.** An area's crops are left out;
   its box is kept.
5. **HTML: the list and one fixed view, with no script.** The "Left out" block, the summary, the
   change list (crops for areas), then one view per format: Side by Side for TXT, MD, Word and a
   PDF's text; the old and new pictures with numbered boxes for images and changed PDF pages; the
   Source rows and the two drawings for SVG. Every change is a plain `#` link to its place, so
   jumping works with no script. Safety: a policy inside the file (`default-src 'none'; img-src
   data:; style-src 'unsafe-inline'`), no JavaScript at all, every piece of file text written as
   escaped text and never as markup, pictures re-drawn as PNG (never the user's original bytes, so
   no hidden metadata rides along).
6. **PNG: the pairs with a key; documents: the changed places.** Images and SVG: old and new side
   by side with the numbered boxes as on screen, and a key (symbol, label, location of each shown
   change). A PDF: the page pair open in a page view, otherwise as a document. TXT, MD and Word: the
   changed places side by side (old words struck through in red, new words highlighted in green),
   drawn by our own code. Limits: pictures at most 4,000 px on the longer side (decision 153's
   figure), the whole PNG at most 16 megapixels. A document picture that would be taller stops and
   says "and 37 more changes: see the PDF or HTML export"; **that line also goes in the "Left out"
   block at the top of the PNG**, not only at the foot.
7. **The PDF report is made by jsPDF 4.2.1, pinned exactly, with our own served font.** MIT,
   released 2026-03-17, ES build 344 KB minified, no `eval` or `new Function` in its bundle
   (checked 2026-11-15), loaded only when the PDF report is chosen. It embeds a subset of a TTF we
   serve; the font is one wide-coverage OFL font of the Noto Sans family, for Latin, Greek and
   Cyrillic; text in a script the font lacks is drawn by the browser into a small picture, so it
   stays readable. **Three checks in the part that builds it:** (a) the build check proves
   `html2canvas`, `dompurify`, `canvg` and `core-js` are not in the shipped site, and `npm audit`
   shows no known issue for jsPDF and its dependencies; both are pasted in the report. (b) A
   browser check proves the PDF is made under our policy unchanged, with no `eval`, and no request
   outside our origin. (c) A known limit is recorded: text in a script the font lacks is a picture
   in the PDF, so it cannot be selected or searched there; the HTML export keeps it as real text.
   **The font's licence (OFL) is kept in full next to the font**, as the OCR model's licence is.
8. **Thumbnails only where a picture of the change exists.** An image area: its old and new crop,
   as in the list. A PDF page, picture or page layout card: a small picture of the old and new
   page with the box. A Word picture card: the old and new picture. An SVG area: a crop of the two
   drawings. A text, table, header, footer, property or SVG source card: no picture; its words
   instead (old struck through in red, new highlighted in green, as on screen). The summary page
   links to the first change's entry.
9. **Privacy: one line at the menu's foot, no extra step.** "Exports hold the words and pictures of
   your files. They are made on your device." **When the result has a Metadata changed card with
   location (GPS) data** (its field "GPS position"), the line adds "This export includes location
   data from your pictures." Saved with the browser's own download. File names:
   `diffdoc-<new file name>-2026-11-15.json` (and `.html`, `.png`, `.pdf`): the new file's name
   without its extension, cut to 60 characters, any character unsafe in a file name made "-".
10. **Big files: no cap; progress, Cancel, and measuring.** Nothing is cut except the PNG's size
    limit (decision 6). The heavy work runs off the page's main thread where it can, so the page
    never freezes (PERF-1). Above about 1 s a progress line ("Making the PDF report: 40 of 100
    changes") with Cancel; Cancel stops it and saves nothing. Pictures inside the HTML export and
    the PDF report are at most 2,000 px on the longer side; the PNG export follows decision 6
    (pictures up to 4,000 px, the whole PNG up to 16 megapixels) (reworded by decision 14 (e)).
    **Each part measures the time and the browser's peak memory of its
    worst cases** (`text-07`, a 300-page pair with every page changed, a 200-area picture pair, the
    300-page scan pair). **Any export over 30 s or over 1 GB of memory goes to the owner with
    options before the part is signed off.** Cancel must also free that memory, measured after
    Cancel.
11. **Tests: one export model, golden files, the browser check.** All four exports are made from
    one export model built from the screen's own state, so they cannot disagree. Unit tests: the
    model of about eight answer-key pairs (one per format, `text-07`, a scan, a swap group) against
    golden JSON files kept beside the tests; no answer-key or `expected.json` change. Web tests: the
    HTML's list text equals the screen list's text, with a filter and a search on. The browser check
    (`tools/browser-checks/exports.mjs`): one pair of each format, with and without a filter, saves
    all four; the JSON's counts equal the summary; the HTML is opened under a strict policy with no
    request and no script; the PDF is read back with pdf.js and its text compared with the list; the
    PNG is decoded and its size and box places checked. **Two rules:** (a) the golden export files
    get the same protection as `expected.json`: once a part has written one and the owner accepted
    it, it is never rewritten to make a test pass without the owner's explicit approval; a golden
    file is checked by hand against the screen when first written, and the report says how.
    (b) **An HTML safety test:** a pair whose text holds `<script>alert(1)</script>`, an `onerror`
    attribute and a `javascript:` link, and an SVG with a script inside. The exported HTML must show
    them as plain text or drop them, run no script and make no request, checked in the browser. The
    pairs are test fixtures made beside the export tests, and the SVG also uses the answer key's
    `unsafe-04-svg-with-script`, read only; the answer key is untouched.
12. **Parts: five, B to F**, with the rules at the top of section 4: B the export model, JSON, the
    button and the menu; C HTML; D PNG; E the PDF report (E1 the maker and the font, accepted by
    the owner before E2; E2 the report); F big files, the walk and the stage done.
13. **Two SPEC lines are reworded in this plan's commit** (the owner's choice, the exact text shown
    first): EXP-1 "JSON: every change with all its fields" becomes "JSON: every change the export
    holds (EXP-7), with all its fields"; EXP-5 "The PDF report then lists every change with its
    location, plus thumbnails" becomes "The PDF report then lists every change with its location,
    plus a thumbnail where a picture of the change exists (an image area, a PDF page, a Word
    picture, an SVG drawing); a text change shows its words".
14. **The owner's answers to the open points of section 8 (2026-11-15, given for the overnight run
    of Parts B, C, D and E1).** (a) **The date:** an export carries the time the export was made;
    if the comparison on screen was made at a different time, it also carries "Compared at" with
    that time. Both in local time with the UTC offset. (b) **The GPS line** shows only when the
    export actually holds a Metadata changed card with "GPS position", after the filters and the
    search; when a filter or the search hides that card, there is no line. Web tests for both
    cases. (c) **Part E1, the font:** downloaded with a SHA-256 check, as the OCR model is
    (`scripts/fetch-ocr-model.mjs`), served by our own site, with its OFL licence in full beside
    it. (d) **Part E2 (not in the overnight run):** the PDF summary's totals by change type and by
    content type. (e) **Size rule:** the PNG export follows decision 6 (pictures up to 4,000 px,
    the whole PNG up to 16 megapixels); the 2,000 px of decision 10 is for pictures inside the HTML
    export and the PDF report only. Decision 10 is reworded to say so.
15. **The owner's answers of 2026-11-16 (Part C, the STOP of the overnight run).** (a) **A PDF's
    page pictures inside the HTML export are at most 1,200 px on the longer side** (the other
    pictures of an export keep the 2,000 px of decision 10). (b) **One HTML file holds at most 50
    page pairs with pictures: the first 50 changed pages in list order.** The pages that are left
    out **keep their changes in the list, with their location**, and the "Left out" block at the
    top says how many are without a picture: "Page pictures are shown for the first 50 changed
    pages; the other N are listed without a picture." (N is the real count.) **Part E2's PDF report
    thumbnails follow the same rule, unless its own measurements show it needs less.**
16. **The owner's acceptances of 2026-11-16.** (a) **The ten golden JSON files** in
   `apps/web/src/export/golden/` are **accepted**, and are now protected like an `expected.json`
   (decision 11 (a)): they are never rewritten to make a test pass without the owner's explicit
   approval. (b) **The decisions taken without the owner in Parts B and C** (the ones listed in
   `review-shots/s9-overnight.md`) are **accepted as written**.
17. **The owner's answer for Part E1, the font (2026-11-16).** The font of the PDF report is
   **Noto Sans Regular**: one TTF file (the static TrueType instance of NotoSans v2.015, 431,364
   bytes; Latin, Greek and Cyrillic), from the **official Noto fonts release on GitHub** (the
   notofonts organisation, `notofonts/latin-greek-cyrillic`, the `NotoSans-v2.015` release), under
   the **SIL Open Font License**. It is fetched by `scripts/fetch-pdf-font.mjs`, which checks the
   SHA-256 of the release and of both files it takes out of it; it is **not in the repository**;
   the site serves it from **our own origin** (`/fonts/NotoSans-Regular.ttf`), and its **OFL
   licence is served in full next to it** (`/fonts/OFL-NotoSans.txt`), as the OCR model's licence
   is. Text in a script the font lacks (Chinese, Japanese, Arabic, Hindi) is drawn by the browser
   into a small picture and put in the PDF, so it stays readable (decision 7 (c)).
18. **The owner's answers for Part E2a (2026-11-16).** (a) **The E1 sample report is accepted**
   (`review-shots/s9e1/sample.pdf`), and Part E2a may replace the spike with the report itself.
   (b) **A Word picture card has no picture in the PDF report in Part E2a**, and no engine change
   is made for it: the engine does not give the page the picture's pixels. **The report says so in
   words on the card**, so a reader is never left guessing: "The picture is not shown in this
   report; open the comparison in DiffDoc to see it." It is a known limit in SPEC decision 184, and
   the ROADMAP's Stage 10 holds one line: the worker could send the picture as it sends the area
   crops. (c) **An SVG pair shows the two drawings once, after the list of the changes**: the
   SVG's picture areas are not change cards (they are never in the list and never counted, SPEC
   3.9), so there is no change to attach a crop to.

19. **The owner's answers for Part F's PDF report (2026-11-17).** (a) **The page pictures of the PDF
    report are JPEG at quality 0.85, made by the browser's own canvas**, so jsPDF only copies the
    bytes: the time was measured first, picture by picture (of the 179.6 s the report of the 300
    changed pages pair took, 130.6 s was jsPDF's `addImage`, 7.2 s the browser's PNG encoding and
    7.0 s the drawing of the page). **The area crops and the SVG drawings stay PNG** (they are few
    and small, and their lines stay sharp). The pictures are the same size and the same place.
    (b) **The report lets the page breathe between the pictures** (it waits for the next frame, at
    most 50 ms), so **the line and the Cancel appear after about a second** (measured: 1.4 s) and
    the page is never held for long at a time. (c) **The line while the report is made says
    "Making the PDF report…"** (not "Making the PDF report export…"). (d) The PDF report of the 300
    changed pages pair is made by the browser check again, with the waits the check already had.

---

## 7. Known limits expected

- Text in a script the PDF font lacks (Chinese, Japanese, Arabic, Indic) is a picture in the PDF
  report, so it cannot be selected or searched there; the HTML export keeps it as real text
  (decision 7 (c)).
- The HTML export has no script, so it has no Previous and Next, no search and no filters; a change
  is reached by its link.
- The views in an export are not filtered, as on screen (decision 173 (d)); only the list is.
- A long document's PNG is cut at 16 megapixels; the cut is said at the top and at the foot.
- Pictures inside the HTML and PDF are at most 2,000 px on their longer side (a PDF's page pictures
  at most 1,200 px, decision 15), and in the PNG at most 4,000 px, so a very small detail of a large
  picture may be hard to see.
- The HTML export holds at most 50 page pairs with pictures (decision 15): the pages that are left
  out keep their changes in the list, with their location, but have no picture.
- The exports hold the files' own words and pictures, and the values of Metadata changed cards; the
  site cannot know where the user saves them.
- An export is not possible while a comparison again runs or a PDF's pages are still drawn.
- Checked in Chromium only, as every stage before; Firefox, Safari, real phones and how each saves
  a download are Stage 11.

---

## 8. Open, to the owner (at the start of the part named)

All four were answered by the owner on 2026-11-15: decision 14 in section 6.

- **Part B, the date.** Which date an export carries: the time the export is made (recommended:
  it is never ambiguous after a comparison again) or the time the result on screen was made.
- **Part B, the GPS line with a filter on.** Decision 9 shows the line when the result has a "GPS
  position" card. When the filters or the search hide that card, the export does not hold it: the
  line can stay (recommended: as the owner worded it, it never under-warns) or follow what the
  export holds.
- **Part E1, the font files.** Which Noto Sans files exactly (the weights, the scripts), and whether
  they live in the repository or are fetched with a SHA-256 check as the OCR model is.
  **Answered on 2026-11-16: decision 17** (Noto Sans Regular, one TTF, fetched with a SHA-256
  check, not in the repository, served by our own site with its OFL licence beside it).
- **Part E2, "totals by category".** EXP-4 asks for the totals by category: by change type only (the
  summary line), or by change type and by content type (recommended: both, as the summary and the
  Content menu show them).
