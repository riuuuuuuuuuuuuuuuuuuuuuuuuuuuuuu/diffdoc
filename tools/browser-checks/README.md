# Browser checks

Real-page checks: they open the built site in a real browser (Chromium,
through Playwright), drop in each pair, and print what the result screen
says. They are slow, so they are not part of `npm run check`. Run them by
hand before a stage is signed off.

**The release checklist** is `docs/RELEASE_CHECKLIST.md` (Stage 11 Part A): every
command a release needs, in the order it needs them, with what each one must
say to pass. Every check of this folder is a line of it, and so are the stress
suite, the slow pairs and the two fetched files.

**The nightly run** (Stage 11 Part H1, SPEC decision 205) is
`.github/workflows/nightly.yml`: once a night, and by hand from the Actions
tab. It builds the site, installs Playwright's Chromium, runs **the stress
suite in Node mode** and then **the browser checks of the release checklist in
Chromium**, one after another. **No secret is needed** for it.

For each pair the run prints the summary line, the change cards, the quiet
notices and the File details panel, and saves a screenshot of the result
(and of Redline when the pair has one). It also checks that nothing was
fetched from outside our own origin, that the Content-Security-Policy
reported no violation, that the console has no errors, and that the File
details panel fits the screen and is not inside the change list. It exits
with code 1 if any of those fail.

## Setup

Playwright is not a dependency of the repo. Install it once, anywhere, with
its browser:

    npx playwright install chromium

Then either have `playwright` resolvable from this folder, or point
`PLAYWRIGHT` at its `index.mjs`, for example:

    export PLAYWRIGHT=~/.npm/_npx/<hash>/node_modules/playwright/index.mjs

## Run

    npm run build
    node tools/browser-checks/make-pdfs.ts      # only for the generated PDF pairs
    node tools/browser-checks/run.mjs docs/screenshots/part-d \
      answer-key/pairs::text-01-words-edited \
      answer-key/pairs::md-03-bold-added \
      answer-key/pairs::docx-06-header-edited \
      answer-key/pairs::pdf-04-page-added

Each job is `<folder>::<pair>`; the pair folder holds `old.<ext>` and
`new.<ext>` (or names ending `_old.<ext>` and `_new.<ext>`, to test real file
names). Put `cancel:` in front of a job to click Cancel while the files
are read (use `tools/browser-checks/pairs::pdf-large-cancel`).

A PDF pair with pages to draw first shows its result so far with "Checking pictures and page layout" (Stage 6 Part E); the run waits for the whole result and says when the result so far showed first.

Pictures (PNG, JPG, WEBP) are compared by the built site. For an image pair the run also checks that both
pictures are in the Side by Side view, fitted inside their panes, and prints the page height.

Options: `--phone` (a 390 px wide screen), `--dark` (dark colour scheme),
`--label <name>` (added to every screenshot name), `--dist <dir>` (the built
site, default `apps/web/dist`).

## The memory

`pdf-pages.mjs` measures the renderer's memory after a Cancel of a long page
read (the 300-page text pair of `make-pdfs.ts`): before the read, at the peak,
3 s after the Cancel and 15 s after it, against the bound `base + max(60, 0.2 x
(peak - base))`. Chromium is started with `--js-flags=--expose-gc` and `gc()` is
called in the page and in every worker that is still alive before each reading,
so a real holder is told apart from memory the browser has not collected yet
(SPEC decision 192). `--no-gc` runs the same thing with no collection at all
(the "without" number), and `--cancel-runs N` says how many runs to make.

    node tools/browser-checks/pdf-pages.mjs            # everything, three Cancel runs
    node tools/browser-checks/pdf-pages.mjs --no-gc    # the same, with no collection
    node tools/browser-checks/pdf-pages.mjs --cancel-runs 5 --no-big

`memory-probe.mjs` asks where that memory is held: it reads the memory over
time (3 s, 15 s, 30 s, 60 s), asks every isolate to collect, takes a heap
snapshot of the page, asks Chromium to purge its JavaScript memory, and closes
the page at the end. It takes a pair of its own (`--pair`, the folder with
`old.pdf` and `new.pdf`) and `--runs` and `--no-gc`.

    node tools/browser-checks/memory-probe.mjs --pair tools/browser-checks/pairs/pdf-large-cancel
    node tools/browser-checks/memory-probe.mjs --pair <dir> --runs 3 --no-gc

`measure-pdf-bytes.mjs` measures the page's own copy of a pair's bytes: the
renderer's memory empty, with the two files chosen, at the peak of the
comparison, after it, and after the forced collection. It takes the built site
(`--web`, the app's folder) and a pair (`--pair`).

    node tools/browser-checks/measure-pdf-bytes.mjs --web apps/web --pair <dir>

## Picture decoders

`decoders.mjs` checks the browser decoder for JPEG and WebP (SPEC Stage 5
decision 89) in Chromium. It needs no built site: it bundles
`decoders-worker.ts` (the engine's browser decoder, self-test, JPEG and WebP
readers and reduction) with Vite, serves it from `127.0.0.1` (a secure
context, so `ImageDecoder` exists), and runs it in a worker.

    node tools/browser-checks/decoders.mjs              # parity, self-test, times
    node tools/browser-checks/decoders.mjs --no-timing  # parity and self-test only
    node tools/browser-checks/decoders.mjs --full --no-timing  # every orientation and every pair file

By default it also reads one representative file per format and feature: a
PNG, a JPEG, a lossless WebP, a JPEG stored sideways, a 16-bit PNG, alpha,
CMYK, an animated WebP, and the two refused pair files (unsafe-08, unsafe-09).
`--full` reads every orientation tag 1 to 8 and every file of every picture
pair in the answer key (img-* and the unsafe ones). Times on the development
machine: default with `--no-timing` about 10 s, `--full --no-timing` about
37 s, default with the speed section about 110 s. (Before, with every pair
file and pixels sent as arrays of numbers, a run took about 22 minutes.)
It reads test pictures made with sharp through the readers in Chromium (once
with `ImageDecoder`, once with it hidden, so the canvas path is used) and in
Node (sharp standing in), and compares: lossless must be equal, lossy within 2
levels per channel. It checks the self-test passes and fails with injected
noise, that cut-off files give the damaged message, and that JPEG and
WebP files with orientation tags 1 to 8 give the same upright pixels in both. Partial transparency
and CMYK are reported, not judged. With timing it also decodes 12 MP and
50 MP JPEG and WebP files and reduces a 63 MP picture in the worker (about a
minute more). It exits with code 1 if a check fails.

## The SVG result on the site

`svg-site.mjs` (Stage 6 Part K2, SPEC Stage 6 decision 154) serves the built
site with `vite preview` (the policy as a header) and puts **every SVG pair of
the answer key** through the real site: the two files are chosen and Compare
is clicked. Every pair whose two files are SVG files goes through it, the
`svg-*` pairs and the SVG safety pairs among them (`unsafe-04`,
`unsafe-10` to `unsafe-13`): 13 pairs. It checks that the change list holds
the source cards the answer key expects and nothing else; that a group of
changes is one line with a count (SPEC section 4) and the cards it holds open
under it; that the picture areas of `svg-01` to `svg-04`
land where the answer key says (the same number, the same label, and a box
that overlaps: the browser and Node do not draw text alike, so a box can move a
little, decision 139); that the plain-words line says what the answer key says;
that a card click opens the source view on the element it names; that
`unsafe-04` runs no script (no dialog, no console message from it) and
`unsafe-10` makes no request outside our own origin; that `unsafe-11` is
refused with its message and `unsafe-12` is drawn without a crash; that the
home screen lists all eight formats; that a picture area can be picked and is
named; that at 390 px there is no sideways scroll and all six tabs are at least
44 px tall; that dark mode works; and that there is no console or page error
and no policy violation anywhere. Screenshots (the source view, Side by Side,
Overlay, the phone and dark mode) go to `--out` (default `review-shots/s6k2`).

    npm run build
    node tools/browser-checks/svg-site.mjs --out review-shots/s6k2
    node tools/browser-checks/svg-site.mjs --big <dir with old.svg and new.svg>

`--big` measures a pair drawn at the cap (4,000 x 4,000, so 16 megapixels a
side): the time to the source answer, the time to the drawn picture, and the
renderer memory (summed VmRSS of Chromium's renderer processes, MiB) before
the comparison and with the picture drawn.

It exits with code 1 if a check fails.

## The SVG drawing

`svg-drawing.mjs` (Stage 6 Part K1, SPEC Stage 6 decision 153) checks the
drawing of an SVG in Chromium against Node's drawing. It needs no built site: it
bundles `svg-drawing.ts` (the page's own drawing module,
`apps/web/src/svgDrawing.ts`, and the engine's picture comparison) with Vite,
serves it from `127.0.0.1`, and opens it in Chromium.

    node tools/browser-checks/svg-drawing.mjs

It draws every SVG pair of the answer key (`svg-01` to `svg-07`, `unsafe-10`
and `unsafe-12`) in the browser and in Node (sharp standing in) and compares
the areas: the same number, the same labels, the same places on the 3 x 3 grid,
and boxes that overlap. The browser and librsvg do not draw text alike, so a
box may move a little (`svg-04`: the changed digit is at x 357 in Node and at
x 348 in the browser). It also checks that no request leaves the page: the
drawing is of the cleaned text, so nothing is fetched. It exits with code 1 if
a check fails.

## Dragging the pictures

`picture-drag.mjs` (Stage 5 Part G1, SPEC Stage 5 decision 127) drags the
pictures with the mouse in Overlay and in Side by Side of the built site:
small and large drags in four directions, twice. Each drag must move both
pictures by the whole distance, and the pane must see no `selectstart`,
`dragstart` or `pointercancel`, with no picture in the page selection. Before
the fix, a drag selected the stage and a later drag became the browser's own
drag of the selected picture, which stopped the picture after 10 px.

    npm run build
    node tools/browser-checks/picture-drag.mjs      # img-26 and img-02
    node tools/browser-checks/picture-drag.mjs answer-key/pairs::img-05-shifted

It exits with code 1 if a check fails.

## The slider keeps focus

`slider-focus.mjs` (Stage 8 Part B, plan decision 11) serves the built site
with `vite preview` (the Content-Security-Policy as a header), compares the
real `img-04` pair, focuses the sensitivity slider and moves it with the
keyboard (End, ArrowLeft, Home), so the result goes from no card to many and
back: 0 cards at 84 (the default), 29 at 100, 39 at 98, 0 at 84, 29 at 100,
0 at 0. After every move the slider must hold that value, the list that count,
and focus must still be on the same slider element. At 1400 px and at 390 px.
It also checks the policy header, that no request leaves our origin, and that
there is no policy violation and no console or page error. Screenshots go to
`--out` (default `review-shots/s8b`).

    npm run build
    node tools/browser-checks/slider-focus.mjs

It exits with code 1 if a check fails.

## The switches on the screen

`switches.mjs` (Stage 8 Part D2, SPEC decision 172) serves the built site with `vite preview` (the
policy as a header) and puts five pairs through the real site: `text-10` (Ignore spacing),
`text-12` (Ignore capitals), `text-04` (a switch that hides every change), `svg-01` (an SVG
result) and `img-35` (the image slider). It checks that the switches of each format are the right
ones (an SVG has only Ignore capitals and Ignore punctuation), that a switch really hides what it
says ("9 changes hidden by Ignore spacing · Show them"), that "Show them" brings the changes back,
that the image slider at Low says "1 change hidden at this sensitivity" and that "Show them" puts
the slider back to the default. While a comparison again runs, the page watches itself for the
progress line, so the check sees that it names what was asked for ("Comparing again with Ignore
spacing on…").

Where the list is empty because something is hidden (`text-04` and `img-35`), the check says that
too: the list says "No changes shown with these switches on." or "No changes shown at this
sensitivity.", with no tick and no "No differences found.".

It also cancels a comparison again on a pair built for it (3,000 paragraphs, so the comparison takes
long enough to be cancelled): the result on screen and the switches stay as they were, and the
switch works again afterwards.

Every pair is checked on a desktop (1400 px) and on a phone (390 px), in light and in dark, with no
sideways scroll on the phone, no console or page error, no policy violation and no request outside
our origin. Screenshots go to `--out` (default `review-shots/s8d2`).

    npm run build
    node tools/browser-checks/switches.mjs --out review-shots/s8d2

It exits with code 1 if a check fails.

## The security policy as a header

`csp-header.mjs` (Stage 6 Part B2) serves the built site with `vite preview`,
which sends the Content-Security-Policy as an HTTP header on every response,
as the host does from `apps/web/public/_headers`. A meta tag does not reach
the comparison worker; the header does. The check compares a text pair, a
picture pair and a PDF pair, and checks that the page and the worker script
carry the header equal to the meta tag, that there is no console error, no
policy violation and no request outside our origin, and that inside the
comparison worker `eval`, `new Function` and a `fetch` to
another origin (a local server on another port, which must get no request)
are blocked, while **WebAssembly compiles**: the reading engine of the scanned
pages is WebAssembly and the policy allows it (SPEC decision 159).

    npm run build
    node tools/browser-checks/csp-header.mjs

It exits with code 1 if a check fails. The same header is also checked
without a browser by `scripts/csp-header.test.mjs`, part of `npm run check`.

## Reading PDF pages

`pdf-pages.mjs` (Stage 6 Part C1, SPEC Stage 6 decisions 142 to 145) checks
the PDF page-reading service in Chromium. It builds its own small page
(`pdf-pages/`) with the web app's Vite config, so the real comparison
worker, its page workers and the pdf.js fonts and fallbacks under
`/pdfjs/` are built as on the site, and serves it with `vite preview`,
which sends the Content-Security-Policy header. The files are given to
the page as the app gets them: real disk-backed Files in two
`<input type=file>`, set with Playwright's `setInputFiles`. It checks: the fast path
and the slow path give the same fingerprints on every fixture of
`packages/engine/src/readers/pdf/page-fixtures/`, in the same renderer;
the JPEG 2000 and JBIG2 fixtures (`tools/pdf-fixtures/make-jpx-jbig2.py`)
draw through the served no-WebAssembly fallbacks the same as their Flate
reference, and both fallback files load with the header;
the fixed hash vector equals Node's; `pdf-04`, `pdf-05`, `pdf-06` and
`pdf-08` read the same with 1, 4 and the chosen number of page workers;
no console error, no policy violation, no request outside our origin,
every worker script with the header, `eval` blocked in the comparison
worker and in a page worker while WebAssembly compiles (the reading engine
is WebAssembly, SPEC decision 159); Cancel during a long read
stops it, and the renderer's memory is measured 3 s and 15 s after the
cancel (the bound is judged on the 15 s reading; measured on the real app,
2026-11-05, colour scan pair: the renderer's memory does not fully come
back; 15 s after a cancel about
500 MiB stays above the starting point, 704 to 712 against 204 MiB, and
it did not grow over 3 cycles in one page; 3 full runs in one page
peaked at 1003, 1013 and 1020 MiB and settled at 724 to 728 MiB, and a
full run after a cancel peaked at 997 MiB, so the memory is reused, not
leaked); a file changed on disk
after it was chosen ends the run with "DiffDoc couldn't read a file…".
If the big scratch PDFs
of Part C0 exist (`/home/kawai/scratch-realworld/g6a/pdf/p300.pdf`,
`g6b/pdfs/scan300-*.pdf`, `g6b/pdfs/c0-C300-*.pdf`), it also times 3 runs
of each (time, worker count, peak renderer memory, read from `/proc`, so
Linux only); without them it says so and skips them. They are never
committed. **The two 300-page scan pairs are refused by the site** (they are
over the limit of 50 scanned pages a file, SPEC decision 161), so the check
expects the refusal with the approved wording and no `/tesseract/` file
asked for, instead of measuring their reading.

    node tools/browser-checks/pdf-pages.mjs                # all, about 15 minutes with the big PDFs
    node tools/browser-checks/pdf-pages.mjs --no-big       # about 1 minute
    node tools/browser-checks/pdf-pages.mjs --runs 1 --out result.json

It needs no `npm run build`. It exits with code 1 if a check fails.

## Generated files

`make-pdfs.ts` writes four PDF pairs to `tools/browser-checks/pairs/`: a
locked file, a 301-page file, a page with no text, and a 2 MB, 300-page file
for the Cancel check. They are built the same way every time and are
git-ignored, so no large file is committed. Screenshots go under
`docs/screenshots/`, which is git-ignored too.

## PDF page views

`page-views.mjs` (Stage 6 Part F, SPEC Stage 6 decision 148) serves the built
site with `vite preview` (the policy as a header) and compares `pdf-06`. It
opens page 2 in each of the five page views (Pages, Overlay, Slider, Fade,
Flicker) and checks that both pages are drawn (two canvases of page 2 with
non-white pixels) with the Image changed box, that the card opens Pages at its
box from a text view, and that there is no console or page error, no policy
violation and no request outside our origin; then the same at 390 px (no
sideways scroll, every tab 44 px tall) and in dark mode. Screenshots go to
`--out` (default `review-shots/s6f`).

    npm run build
    node tools/browser-checks/page-views.mjs --out review-shots/s6f
    node tools/browser-checks/page-views.mjs --memory <dir with old.pdf and new.pdf>

`--memory` shows 20 different pages in turn and prints the renderer memory
(summed VmRSS of Chromium's renderer processes, MiB) after each; the 20th
must be within 100 MiB of the first. It exits with code 1 if a check fails.

## Word pictures

`word-pictures.mjs` (Stage 6 Part G, SPEC Stage 6 decision 149) serves the
built site with `vite preview` (the policy as a header), builds a synthetic
Word pair with one Image changed, one Image added and one Image removed, and
checks the three cards and their locations, the four picture placeholder rows
in Side by Side, that a card selects its row in Side by Side and Redline, and
that there is no console or page error, no policy violation and no request
outside our origin; then the same at 390 px (no sideways scroll), in dark mode
and in both. Last, it compares a 23-picture pair of about 2 MB pictures,
reads the progress line every 3 s, takes a screenshot in the middle of the
picture step, clicks Cancel at about 18 s, and checks that the start screen is
back with "Comparison cancelled. Nothing was uploaded.", that every worker
ended, that there is no error, and that renderer memory falls back. It needs `sharp` (a repo dev dependency) and imports the engine's
test fixture `buildDocx`. Screenshots go to `--out` (default `review-shots/s6g`).

    npm run build
    node tools/browser-checks/word-pictures.mjs --out review-shots/s6g
    node tools/browser-checks/word-pictures.mjs --measure --out review-shots/s6g

`--measure` builds Word pairs of many JPEG pictures, every picture changed,
and prints the time from Compare Files to the result and the renderer peak
(summed VmRSS, sampled every 200 ms); `--only <text>` runs only the pairs
whose name contains it. The generated files (hundreds of MB) go to the
system temporary folder and are removed at the end. It exits with code 1 if a
check fails.

## Word structural layout

`word-layout.mjs` (Stage 6 Part H, SPEC decision 150) serves the built site
with `vite preview` (the policy as an HTTP header) and compares a hand-built
Word pair with one section changed from A4 portrait to A4 landscape. It checks
that the single Page layout changed card at "Section 1" with "Portrait →
Landscape" is shown, that Word keeps the Side by Side and Redline tabs only
(VIEW-14), and that there is no console or page error, no policy violation and
no request outside our origin, with the worker script carrying the header.
It then checks the same at 390 px (no sideways scroll) and in dark mode.
Screenshots go to `--out` (default `review-shots/s6h`).

    npm run build
    node tools/browser-checks/word-layout.mjs --out review-shots/s6h

It exits with code 1 if a check fails.

## The scanned pages read in the browser

`ocr-site.mjs` (Stage 7 Part C2b, and Part E) serves the built site with `vite preview`
(the policy as an HTTP header) and puts the **scanned pairs of the answer key**
through the real site: `pdf-09`, `pdf-10`, `pdf-11`, `pdf-27`, `pdf-29`,
`pdf-30` and `pdf-32`, and one digital pair (`pdf-01`). It checks that the
change list holds the cards the answer key expects and nothing else, that the
summary counts them, that the scan notice is there (and that the temporary
notice about pages without text is gone), that the OCR engine's files come from
our own site (a pair whose pages are read asks for them; a digital pair and
`pdf-32`, whose pages have a text layer, ask for none), that no request leaves
our origin, that there is no policy violation and no console or page error, and
that Cancel during a scan stops the comparison. It prints the time to the
result, the time the reading of the scanned pages took and the renderer's peak
memory for `pdf-09` and `pdf-30`.

It also checks what Stage 7 Part E added: the **markers** of the cards ("Read from a scan",
"Unsure") are shown as words, in the change list and on the paragraphs in Side by Side and
in Redline, a card marked "Unsure" says why ("This part of the scan was hard to read."),
the site says **how long the reading may take** before it starts ("Reading 2 scanned pages
may take about 1 minute.") and the progress line **counts the pages** ("Reading pages:
1 of 7"). It prints **the bar's percent next to every line of the reading**, and checks that
the bar is never past the half while the first scanned page is being read. The same is
checked at 390 px (no sideways scroll) and in dark mode. Screenshots go to `--out`
(default `review-shots/s7e`).

    npm run build
    node tools/browser-checks/ocr-site.mjs
    node tools/browser-checks/ocr-site.mjs --only pdf-27-low-confidence

With `--only`, only that pair is run (the cancel, phone and dark checks are for the whole
run). It exits with code 1 if a check fails.

## The OCR engine in the browser

`ocr-spike.mjs` (Stage 7 Part B) is the spike that proved the reading runs
in the browser under our own policy. It builds the page in `ocr-spike/` with
the web app's Vite config (so the OCR worker, the worker tesseract.js makes
inside it, and the OCR files served from `/tesseract/` are built as on the
site), serves it with `vite preview` (the policy as an HTTP header) and
measures: the reading at 200, 250 and 300 dpi on the answer key's scanned page
(`pdf-09`) and on a scanned page with 300 words; the renderer's peak memory
while reading 1, 10 and 50 scanned pages (summed VmRSS of Chromium's renderer
processes, so Linux only); the worst case, two files of 50 scanned pages each;
that the model and a core build come from our own site and nothing is fetched
from outside it; and that the browser keeps the model for next time.

    node scripts/fetch-ocr-model.mjs                        # the model, about 11 MB, git-ignored
    tools/answer-key/.venv/bin/python tools/browser-checks/make-ocr-pdfs.py
    node tools/browser-checks/ocr-spike.mjs --browser chromium
    node tools/browser-checks/ocr-spike.mjs --browser firefox

The phases are separate, so a long one can be run on its own (`--phase
read,cache,memory,worst`), and the report file (`--out`) is written after
every phase. It needs no `npm run build`. It exits with code 1 if a check
fails.

`make-ocr-pdfs.py` writes the scratch PDFs the spike measures into
`tools/browser-checks/pairs/ocr-spike/`: a scanned page with 300 words, and
two files of 50 scanned pages each. They are made with the answer key's own
code, so they look like its scanned pages, and they are git-ignored.

## The filters, the swap rows and Raw Changes

`filters.mjs` (Stage 8 Part E, SPEC decisions 173 to 175) serves the built site with `vite preview` (the
Content-Security-Policy as a header) and puts `text-07`, `text-08`, `docx-20` and `pdf-33` through the
real site, on a desktop (1400 px) and a phone (390 px), in light and in dark. It checks the type toggles
and the Content menu, that the summary never moves with a filter, "Showing N of 100 changes · Show all",
the safety line when every change is filtered off (no tick, never "No differences found."), that N
walks only the changes shown, the swap row closed and open and walked with N, and Raw Changes: one row
per change in list order, following the filters, a row click and Enter going back to the view, and on a
phone the table scrolling inside its own box with no sideways page scroll.

    npm run build
    node tools/browser-checks/filters.mjs --out review-shots/s8e

## Text View and the search

`text-view-search.mjs` (Stage 8 Part F, SPEC decisions 176 and 177) serves the built site with `vite preview` (the
policy header on) and checks, on a desktop (1400 px) and a phone (390 px), in light and dark: text-07's Text View
(N walks all 100 changes and each has a marked line; the current change stays across tabs), text-08's search for
"Q1" (twelve changes, every place marked, Enter and Shift+Enter, Esc, typing n and p only types, the safety line),
a search in pdf-03's text and in pdf-04's added page, and docx-20's Text View and header search. Each run also
checks the CSP header, policy violations, console and page errors, requests outside the origin and sideways page
scroll. Screenshots go to `--out`.

    npm run build
    node tools/browser-checks/text-view-search.mjs --out review-shots/s8f

## The walk

`walk.mjs` (Stage 8 Part G, plan decision 10, SPEC decision 178) serves the built site with `vite preview` (the
policy header on), with the motion reduced, on a desktop (1400 px) and a phone (390 px). It walks text-07's 100
changes with N and back with P in Side by Side, Redline, Text View and Raw Changes: at every step "Change N of 100"
counts one on and the current change is marked and on screen. Then the same with a filter on (Modified off, 40
changes) and with a switch on (Ignore spacing). Then one pair of each format end to end in every tab it has: PDF
(pdf-33, the page views show the change's page), Word (docx-20), TXT (text-08), MD (md-01), SVG (svg-08, a step
from a picture view opens Source), PNG (img-02), JPG (img-29), WEBP (img-09) and a scanned PDF (pdf-29, read in
the browser). The code family (Stage 12 Part K) is walked too: code-01 (a .js pair), mix-01 (a .txt against a
.py) and a result over the window's size (3,099 lines, made on demand by `make-export-pairs.ts`), whose views
are drawn as a window. ODT (odt-07), RTF (rtf-05) and DOC (doc-05) are walked too (Stage 13 Part J), each
the answer key's own pair with a table row changed. Last, the Stage 8 "done when": text-10, text-12 and text-13 with their switch keep exactly
the answer key's changes and the hidden line names the switch, and img-35 finds its edit at the default and only
the slider at Low hides it, with the hidden line. Each run also checks the CSP header, policy violations, console
and page errors, requests outside the origin and sideways page scroll. `--only <pair prefix>` runs one part. About
3 minutes.

    npm run build
    node tools/browser-checks/walk.mjs --out review-shots/s8g

## The exports

`exports.mjs` (Stage 9, plan decision 11; started in Part B, SPEC decision 180) serves the built site with `vite
preview` (the policy header on) and puts one pair of each format through it: TXT (text-07), MD (md-03), Word
(docx-20), PDF (pdf-06), a scanned PDF (pdf-09, read in the browser), PNG (img-02), JPG (img-12), WEBP (img-09) and
SVG (svg-08), and text-07 again with Modified off and with the search "tower". The code family (Stage 12 Part K)
goes through it too: code-01 (a .js pair), mix-01 (a .txt against a .py), shell-02 (a Dockerfile), the paste path
(two texts typed into the boxes of "Paste text instead") and a result over the window's size (3,099 lines, made
on demand by `make-export-pairs.ts`); the last two run on the desktop only, as the 300 changed pages below do.
ODT (odt-07), RTF (rtf-05) and DOC (doc-05) go through it too (Stage 13 Part J), each the answer key's own
pair with a table row changed. For
each it opens the Export Report
menu (by keyboard on the desktop in light and on the phone in dark, by mouse otherwise), saves the JSON export with
the browser's own download, and checks the file against the screen: its name, its summary line, its count of
changes and the label and location of every change in the screen's order, the "Left out" block, and, for the pairs
with a golden file (`apps/web/src/export/golden/`), the whole file without its date. Desktop (1400 px) and phone
(390 px), light and dark; each run also checks the CSP header, policy violations, console and page errors, requests
outside the origin, sideways page scroll and that the open menu fits the screen. `--only <pair prefix>` runs one
pair. Screenshots of the open menu go to `--out`.

    npm run build
    node tools/browser-checks/exports.mjs --out review-shots/s9b

## The PDF report's maker

`pdf-maker.mjs` (Stage 9 Part E1, plan decision 7) serves the built site with `vite preview` (the
policy as a header) and opens the spike page (`apps/web/pdf-maker.html`), where the maker, the font
and the sample report live until Part E2 puts the PDF report in the Export Report menu. It puts real
answer-key pairs through the site's own comparison worker (`text-01`, `text-02`, `text-03`,
`docx-20` and the real photograph `img-34`), makes the sample report and checks that the page came
with the policy **unchanged** (the header equals the meta tag equals the one text of
`apps/web/csp.ts`), that **no eval** runs (a probe in the page after a timer, and a DevTools
evaluation with Chromium's `allowUnsafeEvalBlockedByCSP` off, as SPEC decision 140 did), that no
request leaves our origin, that there is no console or page error and no policy violation, that the
font came from our own origin and its licence is served in full beside it, and that the report's
text is what it should be (Latin, Greek and Cyrillic are real text in the PDF; the Chinese,
Japanese, Arabic and Hindi lines are pictures in it; the table row reads "Q4 | 1,400"). The report
is read back with pdf.js (the engine's own PDF library, served by a second server of the check's
own) and every page is saved as a PNG picture. The report and its pictures go to `--out` (default
`review-shots/s9e1`).

    node scripts/fetch-pdf-font.mjs          # the font (about 431 KB), git-ignored
    npm run build
    node tools/browser-checks/pdf-maker.mjs --out review-shots/s9e1

`export-measure.mjs` measures an export's time, file size and the renderer's memory (summed VmRSS from `/proc`:
before, peak while it is made, and 3 s after) for the pairs named, in the answer key or in `pairs/`.
`make-export-pairs.ts` builds the worst cases it is run on (not in the repo): `export-300-pages-text` (one word
changed on each of 300 pages), `export-300-pages-size` (300 pages, A4 against US Letter), `export-200-areas` (200
changed squares), `export-50-megapixels` and `export-big-code` (a code result over the window's size, 3,099 lines).

    node tools/browser-checks/make-export-pairs.ts
    npm run build
    node tools/browser-checks/export-measure.mjs --exports json text-07-hundred-changes export-300-pages-text

## The privacy proof

`privacy.mjs` (Stage 10 Part B, plan decision 3) serves the built site with `vite preview` (the
policy as a header) and does three things.

1. **The request check**: one pair of every format (TXT, MD, Word, PDF, a scanned PDF, PNG, JPG,
   WEBP, SVG and code) goes through a real comparison and all four exports, with every request watched:
   the page's and the workers'. It fails if any request leaves our origin and if the policy
   reports a violation, and it says which tools each format asked for, so a check that never
   loaded a format cannot pass quietly. The list of URLs asked for is printed, grouped by origin.
   The code family (Stage 12 Part K) is in it too, with the syntax colours among the tools: they are
   fetched when a code result is on the screen, and they come from our own site. ODT (odt-07), RTF
   (rtf-05) and DOC (doc-05) are in it too (Stage 13 Part J).
2. **The self-test**: a deliberate request to another origin must make the check fail. The site's
   own policy stops the request and the attempt is reported as a violation; the same detector is
   then run on a context whose policy is switched off, where the request really does leave, so
   the origin rule itself is proved and not only the violation rule.
3. **The cold offline proof**: a fresh context with an empty cache, the network turned off right
   after the first page load and before any comparison, and every format compared and exported.
   Every raw result is printed: the format, the step, OK or FAILED, and the message or the error
   exactly as the tool gave it. A hang is a failure: the wait limits are the ones the other checks
   already use. A second run, with the network down (the server closed) and the site's own worker
   scripts in the cache, names the tools that fail when the tools are the thing that is cold.

    npm run build
    node tools/browser-checks/privacy.mjs --out review-shots/s10-b
    node tools/browser-checks/privacy.mjs --only PDF --part requests   # one format, one part

`--part` is `requests`, `self-test`, `offline` or `all`; `--only` is a format's name. It exits
with code 1 when a check fails.

## The safety check

`safety.mjs` (Stage 10 Part C2, plan decision 4) serves the built site with `vite preview` and puts
every scored `unsafe-*` pair of the answer key, and `pdf-28`, through it. The screen must give the
answer key's answer: the exact message for a pair that must be refused, or the correct result (the
label and the place of every card) for a pair that must be compared. It measures the time (the
result or the message within `COMPARE_WAIT`, 120,000 ms) and the memory (the renderer processes'
summed VmRSS, sampled every 200 ms; a refusal under base + 60 MiB, a comparison under 1 GB), and it
fails on a dialog, a request outside our own origin, a policy violation, a console message, a page
error or a crash. After every pair a small TXT pair is compared in the same context, so the page
must still work. One line per pair: `pair | outcome | message or changes | time ms | peak MB |
limit MB | OK or FAIL`.

    npm run build
    node tools/browser-checks/safety.mjs
    node tools/browser-checks/safety.mjs --pair unsafe-18-md-deep-nesting   # one pair
    node tools/browser-checks/safety.mjs --self-test --pair unsafe-11-svg-entity-bomb   # must fail

`--self-test` expects a message that is deliberately wrong, so the check must fail. It exits with
code 1 when a pair fails.

## The Markdown limit

`markdown-limit.mjs` (Stage 10 Part C4, SPEC decision 188) serves the built site with `vite
preview` and puts two Markdown pairs of the answer key through it:

- `md-08-one-mb`: a megabyte of ordinary Markdown against a megabyte of ordinary Markdown. The
  result must come, and the time and the renderer's peak are printed.
- `md-06-too-complex-links`: a megabyte of "[a]", the worst case of the CommonMark parser. The
  reading never finishes, so the page must end the worker after 60 seconds and show
  `MESSAGES.mdTooComplex`; the peak must stay under 1 GB.

After that a small TXT pair is compared in the same context, so the page must still work. One
line per case: `pair | outcome | message or cards | time ms | peak MB (base) | limit MB`.

    npm run build
    node tools/browser-checks/markdown-limit.mjs

## The keyboard, the names and the colours (Stage 11 Part F)

Four checks, made in Stage 11 Part F (SPEC decision 201). Two of them take
`--browser chromium|firefox|webkit` (chromium is the default), the way the seven of
Part E do.

### `keyboard.mjs`: the walk with Tab and Shift+Tab only

The home screen, three result screens (a document, a picture and an SVG pair) and the
export menu open, on a desktop (1400 px) and on a phone (390 px). For every stop it
prints the element's role, its name and whether its focus ring is visible. The ring is
**measured**: the outline and the box-shadow of the element, of its ancestors, of its
children and of its siblings are read before the walk and again at the stop, and only a
ring the focus itself brought counts.

It fails on a control that Tab never reaches, a focus that goes to something hidden, a
stop with no visible ring and a focus trap.

    npm run build
    node tools/browser-checks/keyboard.mjs --out review-shots/s11-f
    node tools/browser-checks/keyboard.mjs --browser firefox --out review-shots/s11-f
    node tools/browser-checks/keyboard.mjs --browser webkit --out review-shots/s11-f

### `a11y.mjs`: axe-core on the same screens

**axe-core** is a development dependency of the repository and is never part of the
built site: the check reads its file and gives it to the page before the page's own code
runs. Every violation is printed (the rule, how serious it is, and which elements break
it), in the light colour scheme and in the dark one. No rule is turned off.

    npm run build
    node tools/browser-checks/a11y.mjs --out review-shots/s11-f
    node tools/browser-checks/a11y.mjs --browser firefox --out review-shots/s11-f
    node tools/browser-checks/a11y.mjs --browser webkit --out review-shots/s11-f

### `box-symbols.mjs`: the symbol in a picture's change boxes

Every change box carries the symbol of its type ("+", "−", "~"), drawn inside the box,
at most 14 screen pixels and never bigger than the box. The check measures the symbol's
contrast (4.5:1 or more), that it is the symbol of its type and that it is inside its box,
and saves a screenshot of the result. The pair with all three kinds of change is made on
demand by `make-box-pair.mjs` (the answer key has no pair with all three).

    npm run build
    node tools/browser-checks/box-symbols.mjs --out review-shots/s11-f

### `forced-colours.mjs`: Chromium's high contrast mode

With `page.emulateMedia({ forcedColors: 'active' })`, every control is given the focus and
what the mode does to its ring is measured. **The check now fails when a control has no
ring** (Stage 11 Part G1, decision 202: the site draws its rings with an `outline` in the
system's own `Highlight` colour in that mode). The controls **without a border of their
own** are still listed: a link has no border by design, and the mode paints it in the
system's own colours.

    npm run build
    node tools/browser-checks/forced-colours.mjs --out review-shots/s11-g1

## The dark mode walk (Stage 11 Part G1)

### `dark-mode.mjs`: every screen, in the dark colour scheme

Every screen of the site in the dark colour scheme, on a desktop (1400 px) and on a phone
(390 px): the home screen (with each Known limits heading open once), the About and Privacy
sections, a document result (Side by Side, Redline, Text View, Raw Changes), the filters, the
export menu open, a picture result (all five picture tabs), the SVG source view, a PDF's page
views, a refusal and the progress line. Each screen is screenshotted, and **the contrast of
every text colour is measured by the check itself**: the colours are blended through the alpha
of the backgrounds, and a text drawn over a picture is measured against the **worst pixel** of
that picture in the screenshot. The rule is **4.5:1 for text and 3:1 for large text**.

    npm run build
    node tools/browser-checks/dark-mode.mjs --out review-shots/s11-g1
    node tools/browser-checks/dark-mode.mjs --browser firefox --out review-shots/s11-g1
    node tools/browser-checks/dark-mode.mjs --browser webkit --out review-shots/s11-g1
    node tools/browser-checks/dark-mode.mjs --colour light --out review-shots/s11-g1

## The polish (Stage 11 Part G2)

### `mockup.mjs`: the site and the mockup, side by side

The built site at the mockup's own size (1024 px wide), in the light colour scheme, in the
state the mockup shows: the home screen, and a Word result in Side by Side. Each screen is
put beside the mockup's own crop (`docs/mockup.jpg` is 1024 x 1536: the home screen on top,
the result screen below). **The mockup's own document was built for the comparison** by
`make-mockup-pair.py` (the title, the headings, the paragraph, the three bullets, the date
and a real photograph at the foot); the files land in `tools/browser-checks/pairs/mockup-word/`.

    python3 tools/browser-checks/make-mockup-pair.py
    npm run build
    node tools/browser-checks/mockup.mjs --out review-shots/s11-g2

### `states.mjs`: every state the SPEC's section 8 names

Each refusal, each "couldn't", the progress line, the Cancel, "No differences found.",
"No changes shown with these switches on.", "Nothing matches", "No changes match the
filters", the 60 s Markdown stop, the 120 megapixel message, the second press's "couldn't
read a file", the "drawn smaller" line and the "part it needs" message are produced on the
built site, and the check prints **the exact text on screen** for each. The screenshots go
to `review-shots/s11-g2/states/` and the readings to `states.json`. `--only <id>` runs one
state (the slow ones on their own), `--list` lists them.

    npm run build
    node tools/browser-checks/states.mjs --out review-shots/s11-g2/states
    node tools/browser-checks/states.mjs --only 24- --out review-shots/s11-g2/states

#### `home-shots.mjs`: the home screen after the owner's picks (Stage 11 Part G3)

The four shots of the home screen (light and dark, a desktop of 1024 px and a phone of 390 px) and
the measurement of what the owner's picks of Part G3 changed, in the built site and in the real
browser: the two badges (their tints, their ink and the contrast of the two, the rule is 4.5:1),
the Compare Files button (its words on its blue, its opacity, so that it is drawn solid, and its
`disabled` attribute, so that it is still a real disabled button), the headline (its size, its
weight, its stroke, that it is one line and that it fits), and the top bar (the order of its
controls: the moon, then About, then Privacy).

    npm run build
    node tools/browser-checks/home-shots.mjs --shots --out review-shots/s11-g3
    node tools/browser-checks/home-shots.mjs --browser firefox --out review-shots/s11-g3
    node tools/browser-checks/home-shots.mjs --browser webkit --out review-shots/s11-g3

`--shots` writes the four screenshots; a run without it only measures, so a run in another browser
does not write over them. It exits with code 1 when a check fails.

## The stray tiles (the ROADMAP's Stage 11 known issue)

`stray-tiles.mjs` builds the pairs: a **real photograph** at a few sizes, and each resized
copy compared with the photograph itself. Nothing in the photo is changed, so every area the
comparison reports is a tile of the resampling. The ratios that show it are in the report.

`stray-tiles-site.mjs` shows the pair on the built site (the picture result, with the tiles
marked). `stray-tiles-cause.mjs` runs the three ways the two pictures can be compared (the
canvas ratio, the sharpness matching, and through a move) and says which one leaves the
tiles. `stray-tiles-look.mjs` prints the pixels around one of them. `area-average-check.mjs`
checks the area average itself against a hand-computed answer (a step edge, a flat picture,
the energy).

    node tools/browser-checks/stray-tiles.mjs --width 960 --ratios 1.5 --out review-shots/s11-g2/stray-tiles-960
    npm run build
    node tools/browser-checks/stray-tiles-site.mjs --out review-shots/s11-g2/stray-tiles-site-after.png
    node tools/browser-checks/stray-tiles-cause.mjs review-shots/s11-g2/stray-tiles-960/original.png review-shots/s11-g2/stray-tiles-960/ratio-1.5-1440x1080.png

## The nightly run (Stage 11 Part H1)

`.github/workflows/nightly.yml` runs once a night (02:00 IST) and by hand from the
Actions tab. It builds the site, checks the four fetched files, installs Playwright's
Chromium, makes the two files the checks need on demand, and then runs **the stress
suite in Node mode** and **the browser checks below, in Chromium, one after another**:

| The check | The file |
| --- | --- |
| The security policy as a header | `csp-header.mjs` |
| The hostile pairs | `safety.mjs` |
| The Markdown limit | `markdown-limit.mjs` |
| The SVG drawing | `svg-drawing.mjs` |
| The picture decoders | `decoders.mjs` |
| The keyboard | `keyboard.mjs` |
| The names and the colours | `a11y.mjs` |
| The symbols in the change boxes | `box-symbols.mjs` |
| The forced-colours mode | `forced-colours.mjs` |
| The dark mode | `dark-mode.mjs` |
| The home screen after the owner's picks | `home-shots.mjs` |
| The filters, the swap rows and Raw Changes | `filters.mjs` |
| Text View and the search | `text-view-search.mjs` |
| The switches on the screen | `switches.mjs` |
| The PDF page views | `page-views.mjs` |
| Dragging the pictures | `picture-drag.mjs` |
| The slider keeps focus | `slider-focus.mjs` |
| The walk | `walk.mjs` |
| The SVG result on the site | `svg-site.mjs` |
| The scanned pages read in the browser | `ocr-site.mjs` |
| The Word layout | `word-layout.mjs` |
| The Word pictures | `word-pictures.mjs` |
| The exports | `exports.mjs` |
| The privacy proof | `privacy.mjs` |
| Every state the specification's section 8 names | `states.mjs` |

### What the nightly run does NOT run, and why

- **`pdf-pages.mjs` (the after-Cancel memory reading).** Its bound is about **the
  renderer's memory on the machine that runs it**, and the owner's rule is that it is
  judged on the release machine and **run again if it fails once**. A number about a CI
  runner says nothing about the release machine.
- **The Firefox and WebKit (not real Safari) runs** of the nine checks that take
  `--browser`. The release gate is Chromium; the other two browsers are the coverage the
  ROADMAP asks for and are run by hand (WebKit's system libraries are missing on the
  development machine, and the CI runner has no better).
- **The stress suite's browser mode** (`--mode browser`). The Node mode is the nightly's:
  it is every case and needs no browser. The browser mode is a sample and is run by hand
  before a release.
- **`npm run eval:slow`** (the three slow pairs). It is not a browser check, and one of
  the three pairs is over 50 megapixels; it is run by hand before a release.
- **The owner's phone test.** It is the owner's, on his own two Android phones.
- **The measuring tools** (`export-measure.mjs`, `export-cancel-appears.mjs`,
  `memory-probe.mjs`, `measure-pdf-bytes.mjs`, `speed-measure.mjs`, `pdf-samples.mjs`,
  `ocr-spike.mjs`, `mockup.mjs`, `stray-tiles*.mjs`, `area-average-check.mjs`,
  `run.mjs`, `make-box-pair.mjs`). They measure or make things; they are not pass-or-fail
  checks of the site, so there is nothing for a nightly run to fail on.

**The nightly run is not the release gate.** The release gate is
`docs/RELEASE_CHECKLIST.md`, run by hand, on the day, on the release machine.
