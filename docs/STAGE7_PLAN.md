# Stage 7 plan: read scanned pages (OCR)

**State (2026-11-13): Stage 7 is done.** All five parts are built, and the last one (Part F:
the limits, the refusal and the known limits) is on branch `claude/s7-part-f` (the report is
`review-shots/s7f.md`, the SPEC decisions 155 to 163). Part E is on branch `claude/s7-part-e`
(the report is `review-shots/s7e.md`); Part C, step C2b (the reading in the browser) and Part D
are built too. Part B is built on branch `claude/s7-part-b` and accepted (`7d5d692`); the report
is `review-shots/s7b.md`. The plan was written on branch `claude/s7-plan` from master
(`f3ddc5d`). The owner answered the design questions on 2026-11-10; the answers are section 6,
and the report of the plan is `review-shots/s7-plan.md`.

**What Part F built:** the limit of 50 scanned pages a file, checked before any page is drawn
or read, with the wording the owner approved ("This PDF has 51 scanned pages. DiffDoc reads up
to 50 scanned pages."), and the answer key's `pdf-28` (51 scanned pages) scored; the temporary
notice of decision 83 gone from the engine as well as from the site (the answer key's `pdf-15`
changes by removing that one notice, and nothing else changes); the known limits of section 7
on the site's About section, in plain words, through `MESSAGES.knownLimits`; and the docs (the
SPEC decisions 159 to 163, the OCR rows of SPEC section 10, the ROADMAP and this state line).

**What Part E changed in the engine:** the count of the scanned pages is found by a **quick
pass** before the pages are read: each page is asked whether it has text of its own, and
nothing else (no drawing, no fingerprint). Then the pages are read as they always were
(Part C2b): a page with no text of its own is read from a picture of itself, in the page
worker, at 300 dpi in grey, and the pool's one engine reads the pictures one at a time
(decision 9), so the reading overlaps the reading of the pages. The bar follows the reading
(SPEC decision 157 (a)).

Part D step D0 measured every word the engine reads from the seven scanned
pairs (`review-shots/s7d-words.md`) and the owner decided the rules on
2026-11-13 (decisions 15 to 21 and the Part D section). The one thing still
open is `pdf-31`: with the decided rules it gives one card (the four words
the new side did not read), marked "Unsure", where its `expected.json` says
nothing changed.

Part B measured the reading in the browser: it runs under our own policy, in
Chromium and in Firefox, and the numbers are in the report. Two numbers go
to the owner: a dense page takes more than about 5 s to read (so dropping
to 200 dpi does not help, and the limit of 50 scanned pages goes to the
owner), and the worst case the limit allows — two files of 50 scanned pages —
takes about 22 minutes.

This plan follows `docs/ROADMAP.md` Stage 7 and the SPEC. It changes no SPEC
decision. Where it needs one, the question was asked and the answer is in
section 6. Anything the ROADMAP scope does not settle and this plan would add
is listed as "proposed, needs approval", never as scope.

The numbers in section 3 were taken on 2026-11-10 from the npm registry and the
upstream packages (file sizes, licences, the default paths), not from a run of
the engine inside DiffDoc. Every speed and memory figure is an **estimate**;
Part B measures the real ones.

---

## 1. What already exists

Checked in the code on 2026-11-10. None of it is rebuilt.

### 1.1 PDF

| What | Where | State |
| --- | --- | --- |
| Reader | `packages/engine/src/readers/pdf/read.ts` | Text only: `page.getTextContent` per page |
| Page reading | `readers/pdf/pages.ts` | One 72 dpi render per page (SPEC decision 142): page size, text hash, 32 x 32 thumbnail, image boxes and hashes; a 150 dpi redraw for suspects (`drawPage`) |
| Layout | `readers/pdf/layout.ts`, `readers/pdf/thresholds.ts` | Lines, reading order, paragraphs, one story, headers and footers (decisions 73 to 76, 88) |
| A page with no text | `readers/pdf/layout.ts:335` | `PageInfo.scanned` is true when `p.lines.length === 0`; the same test sets the flag `pdfPagesWithoutText` (line 338) |
| The temporary notice | `model/messages.ts:45`, `compare.ts:264`, `apps/web/src/Result.tsx:137` | "Some pages in these files have no text to read, so they may be scans. Those pages aren't compared yet." TEMPORARY, removed in Stage 7 (decision 83) |
| The scan notice | `model/messages.ts:55` | "This file is a scan. DiffDoc read the text from the pages, so a few changes may be reading errors." Exists, never shown yet |
| Pages are read by workers | `worker/pages.worker.ts`, `readers/pdf/pagePool.ts` | 2 to 4 workers (decision 144), progress "Reading page N of M (old file)", Cancel |

### 1.2 The shared language already has the OCR fields, and nothing uses them

| What | Where |
| --- | --- |
| `TextRun.box` | `model/document.ts:28`: "Where the words sit on the page (PDF and scans, OCR-2)" |
| `TextRun.confidence` | `model/document.ts:30`: 0 to 1, "Low values become the 'Unsure' marker" |
| `Placement.readFromScan` | `model/document.ts:57` |
| `Marker` | `model/change.ts:18`: `'Read from a scan' \| 'Unsure'` |
| `LIMITS.scannedPages` | `model/limits.ts`: 50, never used |
| The word comparison | `compare/words.ts`: `tokenize`, `diffWords` | the place the look-alike rule goes |

A grep on 2026-11-10 finds `confidence` and `readFromScan` only in
`model/document.ts`: the fields were laid down for this stage and are still
unused.

### 1.3 The text comparer (Stage 3)

`compare/text.ts` (`compareText`) and `compare/words.ts` (`tokenize`,
`diffWords`) compare the blocks of a document. `compare/pages.ts` pairs the
pages and gives every card its "Page N" location. The scanned pages are meant
to come in as ordinary blocks, so nothing in this comparer is rebuilt: the
reading produces blocks, and the comparer sees what it always saw.

### 1.4 The site

`apps/web/src/Home.tsx` shows the progress line and the Cancel button while
the comparison runs (`pageProgress.ts`); `apps/web/src/Result.tsx` shows the
quiet notices (`INFO_NOTICES`, line 137) and the change cards. A change card
already carries a `markers` field (`model/change.ts:115`), so "Read from a
scan" and "Unsure" have a place to be shown.

### 1.5 The answer key for this stage

Three pairs exist and are not scored; `scripts/eval.mjs:144` lists them as
"Stage 7":

| Pair | Expected (from its `expected.json`) |
| --- | --- |
| `pdf-09-scanned-text-edited` | Text changed, Page 1, "Tuesday" to "Thursday", marker "Read from a scan" |
| `pdf-10-scanned-unchanged` | Nothing: the same text scanned twice with different skew, blur and speckles (leave-alone) |
| `pdf-11-scanned-vs-digital` | Text changed, Page 1, the digital old file against the scanned new file, marker "Read from a scan" |

The generator already draws a page as a picture of text with skew, blur and
speckles (`tools/answer-key/generate.py`, `scan_page`).

### 1.6 Serving our own files

`apps/web/vite.config.ts` copies pdf.js's standard fonts and its two plain
JavaScript fallbacks into `dist/pdfjs/` and serves them from our own site
(SPEC decision 131); the same plugin shape serves the OCR engine's files.
`apps/web/csp.ts` holds the one policy text, and
`scripts/csp-header.test.mjs` fails if the meta tag, the header and
`public/_headers` differ.

---

## 2. Scope

In the ROADMAP order. Exactly the ROADMAP scope.

**(i) Detect scanned pages automatically (OCR-1).** A page of a PDF with no
text at all is a scanned page. The user never chooses a mode, and there is no
setting.

**(ii) Read them in English (OCR-2, locked decision 4).** The words come out
of the picture with the place each word sits on the page and how confident the
reading is.

**(iii) Feed the text into the same comparer (OCR-3).** The read words are
grouped into lines and paragraphs with the PDF layout code, so a scanned page
compares exactly like a digital one: Text changed, paragraphs, "Page N".

**(iv) Keep reading mistakes out of the change list (OCR-4) and mark the
unsure ones (OCR-5).** "Read from a scan" on every change that came from a
reading; "Unsure" on a change whose word was read with low confidence or
differs by one letter.

**(v) A scanned file against a digital one (OCR-6).**

**(vi) The 50-page limit, the progress line and Cancel.** 50 scanned pages per
file.

**(vii) The temporary notice goes.** "Some pages in these files have no text to
read, so they may be scans. Those pages aren't compared yet." is removed
(decision 83), and the scan notice takes its place.

**Out of scope for this stage** (decisions in section 6):

- The **words** on a page that has both text and a picture (a half text, half
  scan page). The page is not read, so the words on the picture part are never
  compared as words. The picture itself is still compared as a picture by the
  Stage 6 image comparer (SPEC decision 146), so a change in it is one **Image
  changed** card, and the page's own digital text gives **Text changed**
  cards. One edit is one card; the picture's words are simply not read.
- A scan inside a Word file.
- A PDF page that already has a text layer (many real scans come with one).
  Its text is used as it is, the page is not read again, and its changes carry
  no "Read from a scan" marker.
- Handwriting, and every language but English (SPEC section 9).
- Any server or cloud OCR: the file never leaves the device (PRV-1 to PRV-3).

**Done when** (ROADMAP): scanned examples compare correctly without a flood of
false changes, the three existing Stage 7 pairs and the seven new ones
(section 5) are scored, and the temporary notice is gone.

---

## 3. Browser limits and risks

### 3.1 The engine, the licence and the files we serve

The owner chose **Tesseract.js** (2026-11-10). What is in the package, taken
from the npm registry on 2026-11-10:

| What | Size | Note |
| --- | --- | --- |
| `tesseract.js` 7.0.0 | Apache-2.0 | The wrapper |
| `tesseract.min.js` | 62,961 bytes | The part we bundle into our worker |
| `worker.min.js` | 111,307 bytes | Loaded at run time; we serve it from our own site |
| `tesseract.js-core` 7.0.0 | Apache-2.0 | The WebAssembly build of Tesseract |
| `tesseract-core-simd-lstm.wasm.js` | 3,899,472 bytes | The build a browser with SIMD loads |
| `tesseract-core-relaxedsimd-lstm.wasm.js` | 3,905,767 bytes | The build a browser with relaxed SIMD loads |
| `tesseract-core-lstm.wasm.js` | 3,896,484 bytes | The build a browser without SIMD loads |
| `eng.traineddata.gz` (standard) | 10,923,060 bytes | The English model, from the Tesseract project's tessdata |
| `eng.traineddata.gz` ("fast") | 1,984,273 bytes | Not used: the owner chose the standard model |

So a user's first scanned comparison downloads about **15 MB** from our own
site: one core build (about 3.9 MB) and the English model (about 10.9 MB).
Nothing is fetched from a CDN: tesseract.js's defaults point at jsDelivr
(`src/worker/browser/defaultOptions.js` and `src/worker-script/browser/getCore.js`),
so the plan sets `corePath`, `workerPath` and `langPath` to our own paths, and
the build copies the files into `dist/tesseract/` the way it copies pdf.js's
fonts today. `workerBlobURL` stays true (the default), so a blob worker is
made; our policy already allows `worker-src 'self' blob:`.

The core is loaded with `importScripts` inside the worker and the core build is
picked by the browser's SIMD support, so all three LSTM builds are served.

The model is fetched as `eng.traineddata.gz` and inflated by the library
itself (`gzip` is true by default), so our host serves the `.gz` file as it is.

**Licences.** `tesseract.js` and `tesseract.js-core` are Apache-2.0 (npm
metadata, checked 2026-11-10). The English model comes from the Tesseract
project's tessdata and is Apache-2.0 as well. **Approved by the owner
(2026-11-10):** Part B checks the licence file that comes with the model,
**serves it next to the model from our own site**, and records the exact texts
in the plan. Nothing else is added to the repository.

**Not chosen, and why:** OCRAD.js is MIT and about 150 KB, but it gives no
confidence at all (OCR-2 and OCR-5 need one) and reads real scans poorly.
Compiling Tesseract to WebAssembly ourselves is the same engine with weeks of
work and no extra accuracy. Any cloud OCR (an API of any kind) uploads the
file and is out, whatever it is called.

### 3.2 The security policy and WebAssembly

A browser refuses to compile WebAssembly under a policy that does not allow
it. Our policy (`apps/web/csp.ts`) has no `script-src`, so it falls back to
`default-src 'self'`, which does not allow WebAssembly. The owner chose
(2026-11-10) to add:

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; ...
```

`'wasm-unsafe-eval'` allows WebAssembly only, not `eval`. Everything still
comes from our own origin, and no file content leaves the device, so the
privacy promise (PRV-1 to PRV-3) and the "Processed on your device" message
stay true. The policy text lives in one place and
`scripts/csp-header.test.mjs` keeps the three copies equal.

**Risk:** Part B must show the built site (policy as a header) actually
compiles the core. If a browser refuses anyway, the reading cannot happen in
the browser and the owner decides what happens next (section 6, decision 12).

### 3.3 Speed and memory

**Estimates, to be measured in Part B.** Without `SharedArrayBuffer` (our host
sends no COOP or COEP headers) tesseract.js runs single-threaded: about 1 to
3 s for an A4 page at 300 dpi on an ordinary laptop. With the 50-page limit
per file, a pair of scanned files is 50 to 100 pages, so about 1 to 5 minutes.
That is over the "about 2 to 3 minutes" figure of SPEC decision 145 for a
300-page PDF, but a 300-page scanned PDF is refused by the 50-page limit, so
the two rules never meet. The phone warning (locked decision 5, above about
100 pages) does not fire for a 50-page scan, but a phone is far slower than a
laptop; **Part B measures a phone if one is available, and the phone case goes
to the owner**.

Memory: one page is drawn at 300 dpi in grey (about 8.7 MP for A4, so about
8.7 MB of pixels) and read; then it is let go before the next page. The
comparison worker never holds a drawn page, because the reading happens in the
page worker (section 3.4). The Stage 6 memory line was about 1 GB for a
300-page pair; a 50-page scan pair should stay well under it.

**Only one engine at a time (decision 9).** The page pool runs up to 4 workers
(SPEC decision 144), but **only one OCR engine runs at a time across all of
them**: the engine is a single shared instance and the workers take turns with
it. Four engines at once would mean four copies of the core and the model in
memory for no gain, because the reading itself is single-threaded anyway. Each
300 dpi page picture is let go the moment it has been read, so at most one
drawn page is alive at a time. **Part B measures the memory this way.**

### 3.4 Where the reading happens

The owner chose (2026-11-10): **in the page-reading worker**, right after the
page is drawn, at 300 dpi in grey. The page worker already opens the PDF and
draws the page; it draws the scanned page once more at 300 dpi and reads it
there. The comparison worker never holds OCR data, and the drawn pixels never
cross a thread boundary twice.

**Risks:** the page worker is already the busiest part of a scan pair (SPEC
decisions 144 and 145), so the reading makes it slower; and tesseract.js makes
its own worker, which is a worker inside our worker. Chromium and Firefox
support that; **Part B checks it, and Safari is not on the development
machine** (as for every other stage, Safari and Firefox are known limits
until they are checked).

### 3.5 The answer key in Node

`npm run eval` runs the engine in Node, so the reading must work in Node too
(tesseract.js does). The English model must be on the machine before the
answer key runs, and it is 10.9 MB, too big to keep in the repository.

**Approved by the owner (2026-11-10):** a script
`scripts/fetch-ocr-model.mjs`, in the shape of
`scripts/build-oversized-pdf.mjs`, fetches `eng.traineddata.gz` into
`answer-key/.cache/` (gitignored) and checks its SHA-256 against the value
recorded in the script. `scripts/eval.mjs` runs it first, as it does for the
oversized PDF. The model never enters the repository, and the answer key
still runs offline once the model is there.

### 3.6 Reading quality

A scan is read at 300 dpi in grey. The answer key's scans are skewed (about
0.3 degrees), blurred and speckled, and Tesseract reads skewed text well but
not perfectly.

- A page turned 90 degrees: Tesseract has its own handling. **Approved by the
  owner (2026-11-10): if Part C finds it is not enough, the page is read in
  the four orientations and the reading with the best confidence is kept.** The
  extra reading is built only if it is needed.
- Confidence: every word comes back with a confidence from 0 to 100. The plan
  uses 0 to 1 in the model (`TextRun.confidence`).
- The reading of a scanned page is never better than the scan itself: a real
  scan of a bad photocopy reads badly, and that is a known limit for the
  About page.

---

## 4. Parts

Order: B (spike), C (the engine), D (reading mistakes), E (the site), F (the
limits and the answer key). Every part keeps every scored pair at 0 missed
changes and 0 false alarms, keeps every existing `expected.json` unchanged
except where the plan says so, and runs `npm run eval:slow` before sign-off
when engine code changed.

### Part B: spike, the engine in the browser (riskiest, first)

**Goal:** prove that the reading can run inside the browser under our own
policy, with the files served from our own site, and measure what it costs.

**Files likely touched:** scratch first, then `apps/web/vite.config.ts` (a
`tesseractFiles` plugin, in the shape of `pdfjsFiles`), `apps/web/csp.ts`, and
`package.json` (the dependency). No reader code yet.

**Measure:**

- The core compiles under our policy in Chromium on the built site (the policy
  as a header), and the reading runs in the page worker.
- Time per page at 200, 250 and 300 dpi, on the answer key's scanned page
  (`pdf-09`), and on a page with 300 words.
- Peak memory of the renderer while reading 1, 10 and 50 pages, **with only
  one engine running at a time across the page pool** (decision 9), each
  300 dpi page picture let go right after it is read.
- **The worst case: two files of 50 scanned pages each.** The time to the
  result and the renderer's peak memory, measured on the built site with the
  policy header on. This is the case the 50-page limit allows, so it is the
  number the owner needs.
- The nested worker: Chromium and, if it can be installed, Firefox.
- The model loads from our own site only: no request leaves our origin (the
  browser check reads the network log).
- The licences of the files we ship (the two packages and the model), recorded
  in the plan, and the model's licence file served next to the model
  (approved 2026-11-10).

**Done when:** a written report with those numbers, and the engine either runs
under our policy or the owner has decided what happens instead.

**What would change the plan:**

- The policy refuses the WebAssembly: the owner decides between the policy
  change (the owner's choice so far) and not doing browser OCR.
- A page takes more than about 5 s: the reading drops to 200 dpi, or the
  limit of 50 pages goes to the owner.
- The nested worker fails in a browser we care about: the core runs on the
  page's main thread instead, and the page can stall.

**Model: MiniMax M3.1 Flash.**

### Part C: the engine, a scanned page becomes text

**Goal:** OCR-1 to OCR-3 end to end in the engine: a page with no text is
detected, drawn at 300 dpi in grey, read, and its words grouped into lines and
paragraphs by the PDF layout code, so the comparer sees ordinary blocks.

**How the reading runs (decision 9).**

- **One engine at a time.** The page pool runs up to 4 workers (SPEC
  decision 144), but **only one OCR engine runs at a time across all of
  them**: a single shared instance, and the workers take turns with it. Four
  engines at once would mean four copies of the core and the model in memory
  for no gain, since the reading is single-threaded anyway.
- **One page picture alive at a time.** Each page is drawn at 300 dpi in grey,
  read, and **let go the moment it has been read**, so at most one drawn page
  is in memory at any moment. Part B measures the memory this way.
- **The boxes are turned into points.** The reader gives every word a box in
  **pixels at 300 dpi**; the layout code works in points, so each box is
  turned into points (**x 72 / 300**, and the same for y and the size) before
  the words are grouped into lines and paragraphs.

**A page that was read gives text cards only.** A page read by OCR gives
**Text changed** (and the other text) cards, and **never an Image changed
card for its own scan picture**: one edit in a scanned page is one card, not
two. This settles the ROADMAP's Stage 10 line "Pages without text (scans,
picture-only pages) get no image cards until Stage 7": the picture still gives
no card (SPEC decision 146 (b) stands), and the page's words now give text
cards instead. The ROADMAP line is updated in Part F to say exactly that.

**A page that already has a text layer is not read again.** Many real scans
come with a hidden text layer. That layer is used as it is: the page is never
drawn for the reading, the change comes from the text layer, it carries **no
"Read from a scan" marker**, and the words are not doubled (the reading and
the text layer are never both used for one page).

**The new pairs are built here.** Part C makes and scores the six new pairs
**before** the tuning in Part D: `pdf-26`, `pdf-27`, `pdf-29`, `pdf-30`,
`pdf-31` and `pdf-32`. Only `pdf-28` (51 scanned pages, the refusal) stays
for Part F.

**Files touched:** `readers/pdf/pages.ts` (the 300 dpi grey draw), a new
`readers/pdf/ocr.ts` (the reading, the confidence, the word boxes and their
turn into points), the page worker's message (`worker/pages.worker.ts`,
`worker/protocol.ts`), the shared engine and its turn-taking between the page
workers, the reading's result in the page fingerprint, `readers/pdf/layout.ts`
(the scanned page's blocks join the story), `compare/text.ts` and
`compare/words.ts` (the markers ride along with the words),
`model/limits.ts` and `model/messages.ts` (the limit and its message), and
`tools/answer-key/generate.py` (the six new pairs).

**Tests:** the reading of a scanned page in Node (the answer key's scans);
`pdf-09`, `pdf-10` and `pdf-11` scored; a unit test that a digital page is
never read; a unit test that the word boxes are turned from 300 dpi pixels
into points; a unit test that a page with a text layer is not read again and
its words are not doubled; a unit test that a page read by OCR gives no Image
changed card for its own picture; the six new pairs scored.

**Done when:** `pdf-09`, `pdf-10` and `pdf-11` are scored, the digital pairs
are untouched, a scanned page's blocks compare like a digital page's, the six
new pairs are made and scored, and every scored pair in the repository is at
0 missed and 0 false alarms.

**Model: MiniMax M3.1 Flash.**

### Part D: reading mistakes, the markers and the look-alike rule

**Goal:** OCR-4 and OCR-5.

**Step D0 (done, 2026-11-13): the measurement.** Every word the engine reads
from every scanned page of `pdf-09`, `pdf-10`, `pdf-11`, `pdf-27`, `pdf-29`,
`pdf-30` and `pdf-31`, old side and new side, with its confidence, its box in
pixels at 300 dpi, the height of the tallest real word of its line and
whether it has a letter or a digit, marked **REAL** (a word printed on the
page) or **SPECK** (not printed). The report is `review-shots/s7d-words.md`.
The 17 pages read the right way up give **689 real words and 30 specks**:

| Measure | Real words | Specks |
| --- | --- | --- |
| Confidence % | 0 to 97 | 0 to 96 (ten of the thirty are at 70 % or above) |
| Box width px | 15 to 707 | 1 to 107 |
| Box height px | 23 to 94 | 2 to 68 |
| With a letter or a digit | 689 of 689 | 3 of 30 |

The smallest real word is 23 px high and 15 px wide (`a`); the biggest speck
that is not a smear is 2 x 2 px. The three specks that are not tiny are a
blot smear read as `hee` (4 %, 107 x 56 px), a dash read as `-` (0 %, 44 x 68
px) and a smear read as `a` (96 %, 24 x 30 px). A confidence alone cannot
tell a speck from a word; a size can.

**The rules the owner decided on 2026-11-13** (each one measured, with the
numbers in `review-shots/s7d-words.md`):

1. **A speck** is a word that is **not printed** on the page. A word is a
   speck **only when all three are true**: its box is **under 8 px high** and
   **under 8 px wide** (at 300 dpi), and it has **no letter or digit**. A
   word with a letter or a digit is never dropped as a speck, and a wide mark
   (a dash, a minus sign) is never dropped as a speck. Measured: 26 of the
   30 specks of the seven pairs are caught and **no real word is dropped**.
2. **The drop.** A word read **under 40 %** confidence is dropped from the
   text, **but only after the words are grouped into lines and paragraphs**:
   it keeps its place in the layout (so it can never split a paragraph) and
   is left out of the text that is compared. A word under **70 %** is kept,
   and any change that touches it carries **"Unsure"**; so does any change
   that touches a place where a word was dropped, on either side. A word that
   one side read and the other did not is **a change, marked "Unsure"** (plan
   decision 3 stands).
3. **The letters rule.** Two paragraphs (or the words inside a change) whose
   letters are the same and only the spaces differ are the same. **Only when
   at least one of the two sides was read from a scan**: digital text against
   digital text compares exactly as today, and a real "note book" against
   "notebook" is still reported there.
4. **A paragraph one side splits.** One paragraph is also compared with
   itself and the next one joined, when the letters of the two joined are
   exactly the letters of the one. The same limit as the letters rule.
5. **The look-alike list.** `O`/`0`, `l`/`1`/`I`, `S`/`5`, `B`/`8`, and a
   missing or an extra dot or comma. **A dot or a comma between two digits is
   never a look-alike** (1.50 against 150, or 1,500 against 1500, is always
   reported) and **a change from one digit to another digit is never
   hidden**. `rn`/`m` and `cl`/`d` are off the list: they are real word pairs
   (morning, cold against cord). The rule applies only when both sides were
   read from a scan.
6. **The pages of two scans are paired by their read text, not by their
   picture** (the gap found in Stage 7 Part C, step C3b: two scans of one
   page have two fingerprints, so `pdf-30`'s pages do not pair and its text
   change and its added page are both missed). The owner's rules:
   - only for scanned pages; digital pages are paired exactly as today;
   - the pages are paired **in order** (an alignment, like paragraphs), so a
     page added or removed in the middle does not shift the rest;
   - two pages pair only when they **share at least half of their words**
     (measured on `pdf-30`: the right pairs score 0.90 to 1.00 on shared
     words, the wrong pairs 0.10 to 0.40);
   - a scanned page with almost no text (under 10 words, a photo or a blank
     page) is paired by its place in that order, not by its text;
   - when two pages tie (a form whose pages are almost the same), the one in
     the same order wins.
7. **A turned page** is read as it lies; if the **median confidence of its
   words is under 70 %**, it is read again in the other three orientations
   and the reading with the highest median wins. Measured: the sixteen pages
   read the right way up have a median of 95 or 96, the turned page of
   `pdf-29` has 47 and its three other readings 40 to 43. The page's own
   `/Rotate` is applied before reading, as today.
8. "Read from a scan" on every change that came from a reading.

**The measured result of these rules** (step D0, the rules applied to the
words the engine reads, the engine then doing the layout, the pairing and the
comparison as usual, the cards scored with the eval's own scoring):

| Pair | Cards | Result |
| --- | --- | --- |
| `pdf-09` | 1 (the right change) | 0 missed, 0 false alarms |
| `pdf-10` | 0 | 0 / 0 |
| `pdf-11` | 1 (the right change) | 0 / 0 |
| `pdf-27` | 1 (the right change, with "Unsure") | 0 / 0 once the marker is on |
| `pdf-29` | 0 until the page is read in the best of the four orientations, then the right change | 0 / 0 with rule 7 |
| `pdf-30` | 2 (the right text change on page 2 and the added page 4) | 0 / 0 |
| `pdf-31` | **1**: the four words the new side did not read, marked "Unsure" | **0 missed, 1 false alarm** |

**`pdf-31` is the one thing left.** The new side of `pdf-31` did not read
"broken main is replaced." at all (the old side read it at 59 to 96 %), so
the text comparer sees four words missing, and by decision 3 of the plan
(e2, 2026-11-13) that is a change, marked "Unsure". The answer key's
`pdf-31` expects nothing changed, so the pair is at 0 missed and 1 false
alarm until the owner says what should happen: the card is accepted (the
`expected.json` of `pdf-31` changes) or the change is not reported (a word
one side read and the other did not is not a change when that side was unsure
on that line; the new side's line ends in a 0 % speck exactly where the
words are missing).

**Files touched:** `compare/words.ts` (the look-alike rule and the letters
rule), `model/change.ts` (the markers), `compare/text.ts` (the markers on the
cards and the dropped word), `compare/pages.ts` (the pages of two scans are
paired by their read text), `readers/pdf/ocr.ts` (the speck rule, the drop
after the layout, the four orientations), `readers/pdf/layout.ts` (the size
of a scanned page, if the joined-paragraph rule needs it),
`docs/SPEC.md` (the final cut-offs, the look-alike list, the speck rule, the
page pairing and the measured numbers).

**Tests:** the look-alike pairs are a unit test, one for each pair on the
list, and one for the digits that are never hidden; a test that digital text
is not affected by the letters rule or the joined-paragraph rule; **a unit
test that a word dropped under the cut-off on one side only gives a change
marked "Unsure" and never a plain Text removed or Text added**; a test that
a dropped word keeps its place in the layout and never splits a paragraph; a
test that a speck is a speck (a word with a letter or a digit is never
dropped as one); `pdf-09`, `pdf-10`, `pdf-11`, `pdf-27`, `pdf-29`, `pdf-30`
and `pdf-31` at 0 / 0.

**Done when:** the two scans of `pdf-10` give no changes, `pdf-09` gives one
Text changed with "Read from a scan", `pdf-11` gives one Text changed with
the digital side and the scan side compared, `pdf-27`'s change is marked
"Unsure", `pdf-29`'s page is read in the orientation that reads best, so its
change is found, `pdf-30`'s pages are paired by their read text, so its text
change and its added page are found, `pdf-31` gives nothing (or the owner has
decided what its one card means), and the tuned cut-offs, the speck rule, the
look-alike list and the measured numbers are in the SPEC decision.

**Model: MiniMax M3.1 Flash.**

### Part E: the site, the progress line, the notices

**Goal:** the reading is a step the user can see and stop.

- The progress line: "Reading pages: N of M" (M is the number of scanned pages
  to read), in the style of "Reading page N of M (old file)". It counts the
  pages.
- Cancel ends the reading at once, like the other steps. It always works.
- Before the reading starts, the site tells the user how long it may take
  (decision 14), for example "Reading 50 scanned pages may take about 20
  minutes.", from a measured seconds-per-page figure.
- The temporary notice is removed (decision 83) and the scan notice is shown
  when a file has scanned pages that were read: "This file is a scan. DiffDoc
  read the text from the pages, so a few changes may be reading errors."
- The markers on the change cards: "Read from a scan" and "Unsure", shown as
  words, never as colour alone (UI-5).

**Files touched:** `apps/web/src/Home.tsx` (the progress line), `apps/web/src/Result.tsx`
(the notice and the markers), `model/messages.ts` (the new text), `compare.ts`
(the notices).

**Tests:** the web test for the notice (`Result.test.tsx` line 51 knows the
old text); a browser check of the site with a scanned pair.

**Done when:** the site shows the reading step, Cancel works, the temporary
notice is gone, the scan notice appears, and the cards carry their markers.

**Model: MiniMax M3.1 Flash.**

### Part F: the limits, the refusal and the known limits

**Goal:** the 50-page limit, the refusal, and the known limits for the About
page.

- The limit is checked **before** any page is read: a file with more than 50
  scanned pages is refused with a new message: "This PDF has 82 scanned pages.
  DiffDoc reads up to 50 scanned pages." (the shape of the other limit
  messages in SPEC section 8). **The wording is approved by the owner
  (2026-11-10).**
- **The one new pair that belongs here is `pdf-28`** (51 scanned pages, the
  refusal). The other six new pairs are made and scored in Part C, before the
  tuning in Part D.
- The ROADMAP's Stage 10 line "Pages without text (scans, picture-only pages)
  get no image cards until Stage 7" is updated to say what Stage 7 settles: a
  scanned page read by OCR gives text cards, and its own picture still gives
  no Image changed card.
- The known limits are written for the About page (section 7 of this plan).

**Files touched:** `model/limits.ts` (the rule), `model/messages.ts` (the
message), `tools/answer-key/generate.py` (`pdf-28`),
`answer-key/scored.json`, `scripts/eval.mjs`, `docs/SPEC.md` (the Stage 7
decisions), `docs/ROADMAP.md`.

**Done when:** the limit refuses a file with more than 50 scanned pages
before reading anything, `pdf-28` is scored, every scored pair in the
repository is at 0 missed and 0 false alarms, and the SPEC has the Stage 7
decisions.

**Model: MiniMax M3.1 Flash.**

---

## 5. New answer-key pairs needed

The three Stage 7 pairs exist and are not scored. Seven more are needed (the
owner's choice, 2026-11-10: six, plus `pdf-32` for a scan that already has a
text layer). All are made by `tools/answer-key/generate.py`, as real
scanned-looking pages, with the generator's own `scan_page` (skew, blur,
speckles). No people. **Six of them are made and scored in Part C, before the
tuning in Part D; only `pdf-28` is made in Part F.**

| Pair | Files | Expected | Part |
| --- | --- | --- | --- |
| `pdf-09-scanned-text-edited` (exists) | One word changed between two scans | One Text changed, Page 1, marker "Read from a scan" | C, D |
| `pdf-10-scanned-unchanged` (exists) | The same text scanned twice, different skew, blur and speckles | Nothing (leave-alone) | C, D |
| `pdf-11-scanned-vs-digital` (exists) | A digital old file against a scanned new file, one word changed | One Text changed, Page 1, marker "Read from a scan" | C, D |
| `pdf-26-mixed-page` | A page with digital text and a scanned picture; the digital text changed and the scanned picture changed too | **One Text changed (the digital text) and one Image changed (the picture).** The picture is compared as a picture by the Stage 6 image comparer (SPEC decision 146); its words are not read, so they are not compared as words | C |
| `pdf-27-low-confidence` | A blurred, speckled scan with one real word change, the changed word under a blot | One Text changed, marked "Unsure" as well as "Read from a scan": the changed word is read with 48 per cent confidence on the old side and 59 on the new one, both under the cut-off (measured with the real engine, Stage 7 Part C step C3b) | C (tuned in D) |
| `pdf-28-too-many-scanned-pages` | 51 scanned pages | The refusal: "This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages." and nothing else | F |
| `pdf-29-scanned-page-turned` | The same scan turned 90 degrees on one side | The change is found; the page is read in the orientation that reads best | C |
| `pdf-30-scanned-pages-added` | Three scanned pages, one added on the new side; every page in both files is its own scan, like a rescan | Page added, and the text change on the page that changed. The pages are paired by their read text, not by their picture fingerprint (Part D) | C |
| `pdf-31-scanned-noise-only` | The same text scanned twice with heavier noise than `pdf-10` | Nothing (leave-alone). The tuning pair for the look-alike list | C (tuned in D) |
| `pdf-32-scan-with-text-layer` | A scanned page that already has a hidden text layer on both sides, one word changed | **One Text changed, taken from the text layer. Not marked "Read from a scan".** The page is not read again (no second reading) and the words are not doubled | C |

---

## 6. Decisions (approved 2026-11-10 and 2026-11-11)

The owner answered the questions on 2026-11-10; the answers are as written
here.

1. **The OCR engine.** Tesseract.js 7.0.0 with the standard English model
   (`eng.traineddata.gz`, 10.9 MB). Apache-2.0. The core and the model are
   served from our own site, never a CDN. Word positions and a confidence come
   with every word (OCR-2). No cloud or server OCR of any kind.

2. **How a scanned page is detected (OCR-1).** Only a page with no text at all
   is a scanned page. A page that has both text and a picture is not read:
   its text is compared as text, and the picture part is compared as a
   **picture** by the Stage 6 image comparer (SPEC decision 146), so a change
   in it is an **Image changed** card; its words are not read. The user never
   chooses a mode.

3. **The confidence.** Words under **40%** confidence are dropped from the
   text; words under **70%** are kept, and a change that touches one is
   marked "Unsure". **A word dropped on one side only never gives a plain
   Text removed or Text added: any change that touches a dropped word is
   marked "Unsure".** 40 and 70 are starting values: they are tuned in Part D
   on `pdf-10`, `pdf-27` and `pdf-31`, and the final values go into the SPEC
   decision.

4. **A scan against a digital file (OCR-6).** The two texts are compared and
   only the real difference becomes a card, marked "Read from a scan" (and
   "Unsure" when the changed word was read with low confidence). The reading
   noise alone never makes a card.

5. **The 50-page limit.** 50 scanned pages **per file** (so a pair of scans is
   up to 100 pages read). A file with more is refused with a clear message,
   before any page is read, so no page is silently skipped. One page is read
   at a time and let go.

6. **The new answer-key pairs.** Seven, beyond `pdf-09` to `pdf-11`
   (section 5): `pdf-26`, `pdf-27`, `pdf-28`, `pdf-29`, `pdf-30`, `pdf-31` and
   `pdf-32`.

7. **The parts.** Five: B spike, C the engine, D the reading mistakes, E the
   site, F the limits and the refusal.

8. **The security policy.** `script-src 'self' 'wasm-unsafe-eval'` is added.
   The policy stays in one place, everything still comes from our own origin,
   and no file content leaves the device.

9. **Where the reading runs.** In the page-reading worker, at 300 dpi in grey.
   The comparison worker never holds the reading. **Only one OCR engine runs
   at a time across the page pool** (the pool has up to 4 workers), and each
   300 dpi page picture is let go right after it is read. The word boxes come
   in pixels at 300 dpi and are turned into points (x 72 / 300) before the
   PDF layout code groups them.

10. **How the text enters the comparer (OCR-3).** The words are grouped into
    lines and paragraphs with the existing PDF layout code, so a scanned page
    compares exactly like a digital page. **A page that was read gives text
    cards only, never an Image changed card for its own scan picture** (one
    edit, one card). **A page that already has a text layer is not read
    again**: its text layer is used as it is, with no "Read from a scan"
    marker and no doubled words.

11. **The scope.** PDF only. A PDF page that already has a text layer is not
    read again. A scan inside a Word file is out of scope.

12. **A word read two ways.** When both sides of a word difference were read
    from a scan, a difference made only of characters a reader commonly
    confuses is not reported: `O`/`0`, `l`/`1`/`I`, `S`/`5`, `B`/`8`,
    `rn`/`m`, `cl`/`d`, a missing or an extra dot or comma. Every other
    difference is a card, marked "Read from a scan", and "Unsure" when it is a
    one-letter difference or the word is below the cut-off. A changed digit
    that is not a look-alike (1500 to 1600) is always reported. Digital text
    compares exactly as before. The list goes into the SPEC so it can be
    tuned on `pdf-10` and `pdf-31`.

13. **Approved by the owner (2026-11-10).** `scripts/fetch-ocr-model.mjs`
    (the model for Node, gitignored, fetched on demand); the wording of the
    refusal ("This PDF has 82 scanned pages. DiffDoc reads up to 50 scanned
    pages."); the four-orientation reading for a turned page, built **only if
    Part C finds it is needed**; and serving the model's licence file next to
    the model from our own site.

14. **Approved by the owner (2026-11-11).** **Part B is accepted**
    (`7d5d692`). **The limit of 50 scanned pages stays** (decision 5): a page
    of 300 words takes about 8.5 s to read at 300 dpi, so the limit does not
    fall and the reading does not drop to 200 dpi (it saves only 13%, because
    the time goes with the number of words, not with the pixels). **Before the
    reading starts, the site tells the user how long it may take**, for
    example "Reading 50 scanned pages may take about 20 minutes.", worked out
    from a **measured seconds-per-page figure**; **the progress line counts
    the pages**, and **Cancel always works**. That notice and the progress
    line are **Part E's work** (see Part E). **`wasm-feature-detect` is
    pinned to 1.9.0** with an npm override in the root `package.json`,
    because 1.10.0 uses `import.source`, which is a syntax error in Node 22
    and stops `npm run eval` from reading the scans (`review-shots/s7b.md`).
    The browser is not affected: it never loads that package.

15. **Approved by the owner (2026-11-13, Part D step D0).** The
    **speck rule**: a word is a speck (a mark of the scan, not a word) only
    when **all three** are true: its box is **under 8 px high** and **under
    8 px wide** at 300 dpi, and it has **no letter or digit**. A word with a
    letter or a digit is never dropped as a speck, and a wide mark (a dash, a
    minus sign) is never dropped as one. Measured on the seven pairs
    (`review-shots/s7d-words.md`): 26 of the 30 specks are caught and none of
    the 689 real words is dropped; the smallest real word is 23 px high and
    15 px wide, the biggest speck that is not a smear is 2 x 2 px; the specks
    are read with 0 to 96 % confidence and the real words with 0 to 97 %, so a
    confidence alone cannot tell them apart. The numbers go into the SPEC.

16. **Approved by the owner (2026-11-13).** The **cut-offs stay at 40 % and
    70 %**, with one change: a word read under 40 % is dropped **after** the
    words are grouped into lines and paragraphs. It keeps its place in the
    layout, so it can never split a paragraph, and it is left out of the text
    that is compared. Any change that touches a word under 70 %, or a place
    where a word was dropped on either side, is marked **"Unsure"**. A word
    that one side read and the other did not is **a change, marked "Unsure"**
    (plan decision 3 stands).

17. **Approved by the owner (2026-11-13).** The **letters rule**: two
    paragraphs (or the words inside a change) whose letters are the same and
    only the spaces differ are the same. **Only when at least one of the two
    sides was read from a scan**: digital text against digital text compares
    exactly as today. The known limit is recorded in the SPEC and in section 7
    of this plan: *in scanned text, a change of spacing only is not reported*.

18. **Approved by the owner (2026-11-13).** A **paragraph one side splits**
    and the other does not is the same paragraph: one paragraph is also
    compared with itself and the next one joined, when the letters of the two
    joined are exactly the letters of the one. The same limit as the letters
    rule (a scanned side). The known limit is recorded in the SPEC and in
    section 7: *in scanned text, a paragraph split or joined without any other
    change is not reported*. The cause, measured on `pdf-30` page 1: the
    layout works out the size of a scanned page differently on the two sides
    (12.24 pt against 9.12 pt) because one tall word box changes it, and the
    thresholds of the layout scale with that size.

19. **Approved by the owner (2026-11-13).** The **look-alike list** is cut to
    single characters: `O`/`0`, `l`/`1`/`I`, `S`/`5`, `B`/`8`, and a missing
    or an extra dot or comma. `rn`/`m` and `cl`/`d` are off the list (they
    are real word pairs). **A dot or a comma between two digits is never a
    look-alike** (1.50 against 150, or 1,500 against 1500, is always
    reported) and **a change from one digit to another digit is never
    hidden**. The final list goes into the SPEC.

20. **Approved by the owner (2026-11-13).** The **pages of two scans are
    paired by their read text**, not by their picture fingerprint, with these
    rules: only for scanned pages (digital pages are paired exactly as
    today); the pages are paired **in order** (an alignment, like
    paragraphs), so a page added or removed in the middle does not shift the
    rest; two pages pair only when they **share at least half of their
    words** (measured on `pdf-30`: the right pairs score 0.90 to 1.00, the
    wrong pairs 0.10 to 0.40); a scanned page with under 10 words is paired
    by its place in that order, not by its text; when two pages tie, the one
    in the same order wins. The measured scores go into the SPEC.

21. **Approved by the owner (2026-11-13).** A **turned page** is read as it
    lies, and if the **median confidence of its words is under 70 %** it is
    read again in the other three orientations; the reading with the highest
    median wins. Measured: the sixteen pages read the right way up have a
    median of 95 or 96, the turned page of `pdf-29` has 47 and its three
    other readings 40 to 43. The page's own `/Rotate` is applied before
    reading, as today. The measured numbers go into the SPEC.

**To be recorded as SPEC Stage 7 decisions** (numbered on from 154): the
engine and its licence, the detection rule, the confidence cut-offs,
the look-alike list, the limit and its refusal message, the progress line,
the removal of the temporary notice, the markers on the cards, and the policy
change.

---

## 7. Known limits expected (for the About page)

- A scanned page is read at 300 dpi in grey, in English only (locked
  decision 4). Another language needs another model, which the step is built
  for but V1 does not have.
- A page with both text and a picture is not read: the picture part is
  compared as a **picture** (an Image changed card, SPEC decision 146), and
  its words are never compared as words.
- A PDF page that already has a text layer is not read again, so a scan with a
  bad text layer stays a bad text layer. Its changes carry no "Read from a
  scan" marker, because they did not come from a reading.
- A scan inside a Word file is not read.
- Handwriting is not read (SPEC section 9).
- The reading is only as good as the scan: a bad photocopy reads badly, and
  the changes it makes are marked "Unsure" or dropped.
- The look-alike rule (decision 12, cut down by decision 19) hides a
  difference made only of letters that look alike, when both sides came from a
  scan. A real change between two such letters is not reported. A digit
  against another digit is never hidden, and a dot or a comma between two
  digits is never a look-alike.
- In scanned text, **a change of spacing only is not reported** (decision 17):
  two paragraphs whose letters are the same and only the spaces differ are
  the same. Digital text is not affected.
- In scanned text, **a paragraph split or joined without any other change is
  not reported** (decision 18). Digital text is not affected.
- A word the reader dropped (under the cut-off) is not a change of its own:
  the change it makes is marked "Unsure" instead of being a plain Text added
  or Text removed.
- A word that one side read and the other did not is a change, marked
  "Unsure" (decision 16): the reader may simply have missed it.
- A file with more than 50 scanned pages is refused, not compared.
- The engine and the English model (about 15 MB) are downloaded from our own
  site the first time a scanned page is read, and kept by the browser for
  next time.
- The reading is single-threaded (our host sends no COOP or COEP headers), so
  it is slower than a server-side reading would be. Only one engine runs at a
  time, so the workers take turns with it.
- Firefox and Safari are not checked yet (as for every other stage).
- A phone is slower than a laptop: Part B measures it, and the number goes to
  the owner.

---

## 8. Appendix: the licences of the files we ship, in full

Part B ships three groups of files, all served from our own site under
`/tesseract/`, and each of them comes with its licence:

| What | Licence | The licence file we serve |
| --- | --- | --- |
| tesseract.js (the wrapper) | Apache-2.0 | `/tesseract/LICENSE.tesseract.js.md` |
| tesseract.js-core (the WebAssembly build) | Apache-2.0 | `/tesseract/LICENSE.tesseract.js-core` |
| The English model (the Tesseract project's tessdata) | Apache-2.0 | `/tesseract/LICENSE.tessdata` |

The three texts, in full, as they are served:

### tesseract.js (the wrapper)

Served as `/tesseract/LICENSE.tesseract.js.md`.

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "{}"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright {yyyy} {name of copyright owner}

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

### tesseract.js-core (the WebAssembly build)

Served as `/tesseract/LICENSE.tesseract.js-core`.

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "{}"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright {yyyy} {name of copyright owner}

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

```

### The English model (the Tesseract project's tessdata)

Served as `/tesseract/LICENSE.tessdata`.

```text
This repository contains language data for Tesseract Open Source
OCR Engine. All data in the repository are licensed under the Apache 
License:

** Licensed under the Apache License, Version 2.0 (the "License");
** you may not use this file except in compliance with the License.
** You may obtain a copy of the License at
** http://www.apache.org/licenses/LICENSE-2.0
** Unless required by applicable law or agreed to in writing, software
** distributed under the License is distributed on an "AS IS" BASIS,
** WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
** See the License for the specific language governing permissions and
** limitations under the License.

```

