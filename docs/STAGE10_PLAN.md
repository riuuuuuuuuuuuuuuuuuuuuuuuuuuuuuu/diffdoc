# Stage 10 plan: make it private, safe and fast

**State (2026-11-20: Stage 10 is done.** All five parts are built: **B** the privacy proof (SPEC
decision 186), **C** the safety suite (187, 188 and 189), **D** the speed (190 and 191), **E** the
memory (192 and 193) and **F** the labels at Low, the Known limits, the wording and the docs (194
and 195). **Part F2** added the quiet line under a page the 4,000 px cap made smaller
(**"This page was drawn smaller, so very small changes may not show."**, the wording approved by
the owner), the **nine new Known limits lines** on the home page (**23 lines** in all, no line
written twice, every number read from `LIMITS`), and the **two SPEC rewordings of section 8.1**
(section 7's paragraph about MB and KB, and decision 164's last sentence). **The owner's decisions
of 2026-11-20: the rule of Part F1 is approved** (a small area, its box at most **2%** of the
compared picture, keeps the label it has at the default sensitivity, and a big area keeps the
plain-region rule), **the limit stays at 2%**, and the big recoloured rectangles that read Area
removed at the Low end stay as they are. **No `expected.json` changed** and the **163 scored pairs
are at 0 / 0**. SPEC decision 195 holds it all, and the report is `review-shots/s10-f2.md`.
**Stage 11 is next.**

**State (2026-11-19: Part F1 is built: the labels of small picture areas at Low.** A small area
(its box at most **2%** of the picture) now **keeps the label it has at the default sensitivity**,
so the slider decides which pixels count as changed and not what a small change is called; a big
area keeps the plain-region rule at the slider's cut-off, so an edit over clear sky still reads Area
added or Area removed (the known limit of decision 117). The size (2%) was measured: the three G2
areas are 0.10%, 0.46% and 1.54% of their picture, and the answer key's own areas that keep the
rule's label at Low are 2.28% and up. **Four new scored pairs** (`img-36` to `img-39`, all at Low)
come from photographs cleared for the repository: the three G2 edits read Area changed (they read
Area removed and Area added before), and the clear sky keeps Area added. **No existing
`expected.json` changed** and the 163 scored pairs are at 0 / 0. The only differences anywhere are
the labels of small areas at slider positions other than the default, and every one of them is
toward the answer key's own label (52 of them; all listed in `review-shots/s10-f1.md`). SPEC decision
194 holds the rule and the numbers, and the report is `review-shots/s10-f1.md`. **Part F2 (the
Known limits lines and the wording) is not started.**

**State (2026-11-17: Part B is built and the privacy proof passes: the request check, the
self-test and the cold offline proof, which is now a clear-message proof. The owner's decision of
2026-11-17: no offline cache in V1, the clear message, and the final text.)** The plan was written
on branch `claude/s10-plan` from master (`129e6a1`). The owner answered the design questions on
2026-11-17; the answers are section 6. The list of everything waiting for Stage 10 is
`review-shots/s10-plan.md`. Part B's report is `review-shots/s10-b.md`, and SPEC decision 186 holds
the proof.

**State (2026-11-19: Part E2 is built: the cap on a drawn page, the A0 pair, and the three small
items.** A PDF page drawn for the views and for the picture comparison is **at most 4,000 px on its
longer side** (decision 11), the same rule the SVG drawing and the PNG export use: the page is drawn
at 150 dpi as before, and a page bigger than that is drawn smaller. **The reading of a scanned page
is not touched**: it draws at 300 dpi, as it always did (a test proves the size). **The A0 pair
(`pdf-a0-small-change`, scored) proves the change is still found at the cap**: one page of A0 size
(841 x 1189 mm) with a small picture change of about 2% of the page's width, and the change is
found (one Image changed card). **The measured effect** (the built site, three runs each): the A0
pair's renderer peak **546, 534, 528 MiB → 301, 305, 301 MiB**, and the comparison **4.5, 3.7, 3.3 s
→ 2.0, 2.6, 2.9 s**; the **300-page PDF pair does not move** (its pages are A4 and are under the
cap). **The three small items:** the owner's decision of 2026-11-19 on the memory after a Cancel is
written into SPEC decision 192; the **SVG site check** now reads a front-desk refusal on the home
screen (the exact message and the button off) and goes on to the next pair (151 ok, 0 failed), and
it still fails when it should; and the **second press** with a file that cannot be read any more
ends in `MESSAGES.fileUnreadable` ("DiffDoc couldn't read a file. It may have been changed or moved.
Please choose it again."), never a crash. **The page view does not say that the page was drawn
smaller**: the SVG drawing has no such wording to copy, so the wording is left to the owner (the
proposal is in `review-shots/s10-e2.md`). SPEC decision 193 holds the numbers and the report is
`review-shots/s10-e2.md`. **Part F is not started.**

**State (2026-11-19: Part E is built: the memory.** The memory after a Cancel is measured with the
garbage collection forced and without it (plan decision 6): **without it the reading is 184 to 190 MB
at 15 s after the Cancel (the bound is 161 to 162 MB); with it, 151 to 164 MB**, so the memory the
browser has not collected yet is about 25 MB and the reading is inside the bound in most runs (one
run of five was 3 MB over it). **The bound was not lowered.** **The owner's decision of 2026-11-19: the memory after a Cancel is accepted as the browser's own memory** (with the forced collection 151 to 164 MB against the 161 to 162 MB bound, four runs of five inside it, one 3 MB over; the page's heap is 0 MB, every worker is gone, and the renderer gives the memory back by itself, about 121 MB at 30 s). **Nothing is changed in the code**, because there is no holder in DiffDoc's code to change. The holder is **not** in DiffDoc's code:
the page's heap after the Cancel holds **nothing** (a heap snapshot: 0 MB of objects), every worker is
gone, Chromium's own purge of the JavaScript memory changes nothing, and the renderer's memory comes
back by itself (181 MB at 15 s, 121 MB at 30 s) and goes away with the page. **The colour scan pair
of 2026-11-05 is refused now** (more than 50 scanned pages a file, decision 161), so the biggest
colour scan pair the site still reads was built (50 colour pages) and measured the same way: **about
520 to 545 MB above the base stays after the Cancel**, with or without the forced collection, and it
is the renderer's own memory again. **The page does not keep a PDF pair's bytes any more** (the
comparison worker reads the files themselves): the page's copy of a 45 MB pair is gone (**88 MB less
after the forced collection: 855 MiB → 767 MiB**), and the comparison takes the same time (24.9 to
28.7 s before, 26.4 to 35.0 s after). **The peak of the 300-page PDF renderer does not change**
(about 1190 MiB both ways): the peak happens while the pages are drawn. **The 50 MP picture pair is
measured again** (the peak 1356 to 1470 MiB, the comparison 20.4 to 21.6 s, about 995 MiB after the
forced collection) and **nothing is changed**: the holder is the engine's two decoded pictures, which
the slider needs (decision 182 (g)). SPEC decision 192 holds the numbers and the report is
`review-shots/s10-e1.md`. **Part F is not started.**

**State (2026-11-19: Part D is done and the owner has decided on the picture times.** The owner
**accepted the picture times as measured (a 12 MP pair about 4 to 5 s on the site, a 50 MP pair about
18 to 28 s); no new decoder is built in V1; the times are checked again in the Stage 11 phone test.**
The six picture items of Part D were measured, one by one, in Node and on the built site, and the safe
fixes that change no result were made: the grouping of the changed areas merges with smaller cells and
skips the blobs that are already one area, the JPEG's difference map and the whole picture engine look
the alpha up instead of dividing it, the colour conversion and the decoded pixels are written through
a plain byte view, and the checksum of a PNG's zlib stream is computed while the stream is unpacked.
**The results are the same: `scripts/check-picture-identical.mjs` says 50 picture pairs, 22 slider
positions each, 974 comparisons, 0 differences.** **Every target is missed and the numbers are in
`review-shots/s10-d2.md`:** the 50 MP PNG (the target: a 50 MP pair under 12 s) is 27.4 s → 25.9 s on
the site, **the alignment (the target: 0.5 s for a 12 MP pair) is 1.03 s → 1.06 s in Node** and does
not change, **the 12 MP pair from the file drop to the result (the target: under 3 s) is 4.0 s → 4.8
s on the site** (the engine's own share is 1.91 s → 1.78 s), **`img-22` (the target: under 12 s) is
27.4 s → 25.9 s on the site**, **the slider's floor of 0.05 is not changed** (the target in the files
is the regroup budget of 0.3 s; how far below 0.05 the slider should go is in no file, so it is the
owner's decision), and **decision 124's area average and sharpness matching is not changed** (the
frame's own cost is 127 to 722 ms a pair; the files name no number). SPEC decision 191 holds the
numbers and the report is `review-shots/s10-d2.md`. **Part E is not started.**

**Part D1 (2026-11-19: the owner's review of the part.** The owner **decided on 2026-11-19: the
target is accepted as measured** (the 300-page Word re-compare is 7.6 s with one switch on, 11.4 s with
the three text switches and 14.3 s with all four; the 300-page PDF re-compare is 2.5 s with all
three) and **the two bigger changes are not to be started** (the formatting switch's comparison is not
counted in the same pass, and the document view is not drawn again only where it changed). The
comparison can now be stopped inside its long loops (the alignment, the text comparer, the tables and
the word diff), which costs nothing when nobody stops it; the worker's one thread cannot read the
stop while a comparison runs, so the old work still ends with the comparison under way (the numbers
are in `review-shots/s10-d1.md`, section 5a) and making the comparers asynchronous is the owner's
call. The shortcut is proved on every pair of the answer key that is text, Markdown, Word or PDF
(78 pairs, 1,248 combinations of the switches, 0 differences).

**Part D1 (2026-11-18: the speed of the comparison again is built.** The hidden counts are computed in
the same pass: a text switch whose two option sets see the documents the same way hides nothing and
costs no second comparison, and the formatting analysis is quicker. An older comparison again stops:
a newer one or a Cancel stops the work in the worker, and the files it kept stay. The flaky picture
views test no longer looks at the same zoom twice. The stress suite measures a PDF case warm (the
owner's decision of 2026-11-18). **The 300-page Word re-compare is 7.6 s with one switch on and
11.4 s with all three text switches (the target of under 10 s is met for the first and missed for the
second, and the reason is measured); a 300-page PDF re-compare is 2.5 s with all three switches on.**
SPEC decision 190 holds the numbers and the report is `review-shots/s10-d1.md`. Part D2 (the picture
speed) is not started.)

**Part C0 (2026-11-17): the safety suite's list and its limits are planned** (`review-shots/s10-c0.md`): 33 hostile pairs, the time and memory limits and how each is measured, what the code already handles, and five questions for the owner. Nothing of Part C is built.

This plan follows `docs/ROADMAP.md` Stage 10 and the SPEC (PRV-1 to PRV-8, PERF-1 to PERF-5, the
security policy of decisions 140 and 159, and decisions 167 to 185). Where it changes a SPEC line,
the owner decided it (section 6); **no SPEC decision is written by this plan.** The two SPEC lines
that have to be reworded are in section 8, with their exact wording, for the owner's approval before
they are written. Stage 10 does not do Stage 11's work (Firefox, Safari, real phones, the screen
reader pass, the mockup polish, the About and Privacy pages themselves), and it does not rebuild the
answer key's existing pairs.

---

## 1. What already exists

Checked in the code on 2026-11-17. None of it is rebuilt; Stage 10 proves it, hardens it and makes
the named misses faster.

| Stage 10 item | What exists | Where |
| --- | --- | --- |
| Nothing is uploaded | The comparison runs in a worker of our own origin; the page never sends a file; the exports are a Blob and a `download` link | `apps/web/src/export/save.ts`, decision 180 (f) |
| The security policy | One text: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data: blob:; ...`, as a meta tag and as an HTTP header; a test fails if they differ, and a browser check proves the worker is covered by the header | `apps/web/csp.ts`, `apps/web/public/_headers`, `scripts/csp-header.test.mjs`, `tools/browser-checks/csp-header.mjs`, decision 140 |
| Every tool from our own site | pdf.js (its own worker module), the standard fonts, the wasm fallbacks, Tesseract.js with its core and the English model, the report's Noto Sans font: each served from our origin, with its licence beside it | `apps/web/vite.config.ts`, decisions 131, 159, 183 |
| The visible message | "Processed on your device" under the Export Report button, on every result | `apps/web/src/Result.tsx`, decision 180 (g) |
| The Known limits section | The home page's About section lists the known limits in plain words, one line each, from `MESSAGES.knownLimits` | `apps/web/src/Home.tsx:346-349`, decisions 163 and 164 |
| The privacy page | A `#privacy` section in the header; the full page is Stage 11's | `apps/web/src/App.tsx:102`, ROADMAP Stage 11 |
| The safety that exists | The zip limits (2,000 files, 200 MB, the 100-to-1 ratio after 20 MB), no DOCTYPE, XML depth 256, the 120 MP image ceiling, the SVG cleaner's allow-list, the password-protected messages, the damaged-file messages | decisions 25, 40, 48, 49, 66, 94, 151 |
| The answer key's safety pairs | 14 `unsafe-*` pairs, 14 of them scored | `answer-key/pairs/`, `answer-key/scored.json` |
| The re-compare | The worker keeps both files as it read them and compares them again with other options; only the latest answer is used; Cancel stops the waiting, not the work | `packages/engine/src/compare.ts` (`onRecompare`), `worker/client.ts`, decisions 170 and 172 |
| The image engine's speed | The picture engine's own settings; the slider's floor at 0.05; the sharpness ceiling of 36,000,000 pixels | `compare/pictures/settings.ts`, decisions 112, 115, 124 |
| The drawn PDF pages | The page worker draws a page at 72 dpi for its fingerprint and at 150 dpi for the picture compare and for the views; there is **no cap on the size of a drawn page** | `readers/pdf/`, decisions 131, 132, 142, 147, 148 |
| The measure tool | A tool that times an export and reads the renderer's peak memory from `/proc` | `tools/browser-checks/export-measure.mjs` |
| The memory check | The PDF page check reads the renderer's memory before, at the peak, and 3 s and 15 s after a Cancel, against a bound of `base + max(60, 0.2 x (peak - base))` (162 MB on the 300-page pair) | `tools/browser-checks/pdf-pages.mjs:222-224` |

---

## 2. Scope

**In Stage 10:**
- **The privacy proof** (decision 3): one browser check that fails if any request leaves our origin
  during a comparison and all four exports, one pair of each format; a **cold offline proof** (the
  network is turned off right after the first page load, before any tool has been loaded, and a
  comparison and an export of each format must still work, or end in a clear message and be reported
  to the owner by name); the "How to check this yourself" text, recorded now as a **draft** for
  Stage 11's Privacy page.
- **The safety suite** (decision 4): scored `unsafe-*` answer-key pairs, one per format, built by a
  script on demand where they are too big to keep; and a hand-run stress suite (random bytes,
  fuzzing) for the release checklist of Stage 11.
- **The speed** (decision 5): the switch re-compare on a long document (20 to 54 s), an older
  re-compare that runs to its end, the picture engine's misses (the 50 MP decode and reduction, the
  alignment, the 12 MP end-to-end time, `img-22`, the slider's floor, decision 124's area average
  and sharpness matching).
- **The memory** (decision 6): the memory after a Cancel of a comparison (187 MB against the
  check's 162 MB bound), the colour scan pair's about 500 MiB, the 50 MP pair's about 1 GB (measured
  again and recorded), the PDF renderer's about 1000 MiB at 300 pages, and the cap on the size of a
  drawn PDF page (decision 11).
- **The wrong image labels at Low** (decision 7): the plain-region rule of decision 117, fixed so a
  small area's label is decided by the two sides' own structure, with scored pairs.
- **The wording and the Known limits** (decisions 9, 10 and 12): the new lines in the site's Known
  limits section (the three accuracy misses, the exact Word page layout, the helper's two other
  cases, the file sizes) and the "How to check this yourself" text.

**Not in Stage 10:** the optional server helper (decision 2: **not built in V1**); the other
engine accuracy misses of G2, G3 and decision 124 (they stay as known limits, and each is now said
plainly on the home page); Firefox, Safari and real phones (Stage 11); the About and Privacy pages
themselves (Stage 11); the mockup polish, the screen reader pass and the deploy (Stage 11).

---

## 3. Risks

- **A privacy proof that proves nothing.** A check that watches for requests can pass because the
  check never loaded a format. Part B runs one pair of every format through a comparison and all
  four exports, and then the same again with the network off, so "no request left" is a statement
  about a run that happened, not about an idle page.
- **A tool that loads only when it is needed, and no offline cache.** The OCR engine and its English
  model (about 15 MB), the pdf.js worker module, the standard fonts, the wasm fallbacks, jsPDF and
  the Noto Sans font are fetched from our own site **the first time a format needs them**, and the
  site keeps **no offline copy of its own**. So a run with the network turned off **right after the
  first page load** is the honest run: a scanned PDF or a PDF export may need a tool that has not
  arrived yet, and no file would leave the device, but the text's promise that it still works
  offline would be false. Part B's offline proof is therefore **cold**, writes down **every raw
  result**, and **if a tool cannot work offline the part stops and the owner chooses the fix**
  (caching the tools, or changing the text). **The "How to check this yourself" text stays a
  draft until the cold proof passes**, so the site never promises something the proof did not show.
- **A hostile file that hangs the page.** A file that never finishes is worse than a file that is
  refused. Every hostile file has a time and a memory limit (decision 4), and the limits are checked
  before the work, not after.
- **Very large hostile files in the repository.** The 50 MB rule and the repository's size make this
  a decision, not an oversight: a file over about 20 MB is built on demand by a script (as
  `scripts/build-oversized-pdf.mjs` does) and never committed.
- **The memory after a Cancel is not a leak but uncollected garbage.** The owner's rule (decision 6)
  is that the check first forces a garbage collection, so a real holder is told apart from memory
  the browser has not collected yet, and both numbers are written down.
- **A faster engine that changes the answers.** Every part of this stage changes code that decides
  what a change is (the picture engine, the plain-region rule). The answer key is the proof: 129
  scored pairs at 0 missed changes and 0 false alarms, and **no existing `expected.json` changes**.
  If one would change, the part stops and tells the owner which pair and why (decision 7).
- **The cap on a drawn page hides a change.** A page drawn at 4,000 px instead of 34.9 MP may hide a
  small picture change. Part E proves it with a scored pair (an A0-size page with a small picture
  change) and stops if it cannot prove it (decision 11).
- **The Known limits section growing into a wall of text.** The section is for a user to act on
  (decision 164). Every new line is short, in plain words, and says what a user would notice.
- **The plan's own targets moving.** The targets are the numbers the files already name (decision 5),
  and the before and after figures are written down with the measurement, so a target that is not met
  is visible.

---

## 4. Parts

Rules for every part (as in Stages 8 and 9): each part is its own branch from the last accepted
one, its own commits through the pre-commit hook, its own report in `review-shots/`. It runs
`npm run check` and the browser checks for what it touched, runs the sync command, and stops. No
part starts the next. **No existing `expected.json` changes** (decisions 4 and 7); new pairs are
added and scored. A part that cannot meet its done-when stops and tells the owner rather than
lowering a bound (decisions 6 and 11). **Model for each part:** chosen by the owner when the part
starts.

### Part B: the privacy proof

**Goal:** the promise is proved, not just stated: nothing leaves the device, every tool comes from
our own site, and no file content is tracked.

- **The request check** (`tools/browser-checks/privacy.mjs`): for one pair of each format (TXT, MD,
  Word, PDF, a scanned PDF, PNG, JPG, WEBP, SVG), a comparison and all four exports, with every
  request watched: **the check fails if any request leaves our origin**, **if any request is not a
  GET or carries a body** (nothing of the user's file goes out), and if a policy violation is
  logged. It also checks the list of origins that were asked for, so the check proves the tools
  came from our own site (pdf.js, the standard fonts, the wasm fallbacks, the OCR engine and its
  model, the report's font).
- **The offline proof, run COLD.** The same run with **the network turned off right after the first
  page load, before any tool has been loaded** (Playwright's `context.setOffline(true)`). The tools
  that load only when they are needed - the OCR engine and its English model, the pdf.js worker
  module, the standard fonts, the wasm fallbacks, jsPDF and the Noto Sans font - are therefore **not
  in the browser's cache**, and the site keeps **no offline copy of its own**: this is the run that
  tells the truth about a first visit. **Every format and every export is tried**, and **the raw
  result of every one is written in the report**: the format, the export, what happened, and the
  error or the message exactly as the tool gave it.
  - **The proof passes only when every step ends either OK or in exactly the clear message**, on
    screen, inside the check's existing limits (the owner's decision of 2026-11-17). It fails on
    any other message, on "the screen said nothing", on a page error and on a hang.
  - **The clear message** (`MESSAGES.partNotLoaded`), found where the tool is loaded and never by
    looking at the user's file: a damaged file still gets the damaged-file message.
  - **Then Part B tells the owner which tools failed**, by name (the OCR engine and its model, the
    pdf.js worker module, the standard fonts, the wasm fallbacks, jsPDF, the Noto Sans font).
- **The check fails when it should.** The check itself is proved: a deliberate request to another
  origin (made inside the test page) must make the check fail.
  - **The "How to check this yourself" text**, recorded now (decision 3) and kept as a MESSAGES entry
    (`MESSAGES.howToCheckYourself`), not shown anywhere until Stage 11 builds the Privacy page. **It
    is final** (the owner's decision of 2026-11-17) and it **makes no promise about working
    offline**: it says that every request goes to DiffDoc's own site, only to load its tools, and
    that none of them sends your file:

  > **How to check this yourself.** Open your browser's Network tab (in the developer tools) and
  > compare two files. Every request goes to DiffDoc's own site, only to load its tools; none of
  > them sends your file.

  - **The clear message** (`MESSAGES.partNotLoaded`), the owner's decision of 2026-11-17: when a
    file of ours cannot be loaded, the network is the problem and not the user's file. The old
    message ("This file couldn't be opened safely, so DiffDoc stopped.") was false, and it is
    gone:

  > **DiffDoc couldn't load a part it needs.** Check your internet connection and try again. Your
  > files were not sent anywhere.

  - **There is no offline cache in V1.** With the network off, every step ends in that message.

  - **No new wording on the screen.** The "Processed on your device" line stays as it is.

**Files touched:** new `tools/browser-checks/privacy.mjs`, `packages/engine/src/model/messages.ts`
(the text and the clear message), the workers and the exports (so a tool that cannot be loaded says
so), and the plan, the SPEC and the report.

**Done when:** the request check passes for every format and every export, and every request of the
run is a GET with no body; the check fails when a request is made to another origin; **the cold
offline run** (network off right after the first page load) compares and exports every format, and
the raw result of every one is in the report; **every step that fails cold ends in the clear
message**, and nothing fails silently; the tools that failed are named in the report; the text is
final and makes no promise about working offline.

### Part C: the safety suite

**Goal:** a hostile file of every format ends in a clear message or a correct result, and never in a
hang, a crash, a frozen page or a script running.

- **The scored answer-key pairs** (decision 4), one per format, in the `unsafe-*` family:
  - a **very large** file over the format's own limit (built on demand by a script, never
    committed, as `scripts/build-oversized-pdf.mjs` does);
  - a **malformed** file (truncated, wrong bytes, a broken container);
  - a **zip bomb** (a Word file that unpacks to more than it declares);
  - a **deeply nested** file (XML deeper than 256 levels, an SVG nested deeper than 256 levels, a
    Markdown file nested deeper than 256 levels, a PDF whose objects are nested thousands of levels
    deep);
  - a **file with a script** (an SVG with a script, and the other formats' equivalents).
  Every one of them is scored like the rest of the key, so the pre-commit hook checks it forever.
- **The rules** (decision 4): (1) a very large hostile file is built on demand, never committed;
  (2) every hostile file ends in a clear message or a correct result **within a set time and memory
  limit**, never a hang, a crash, a frozen page or a script running; (3) **no existing
  `expected.json` changes**.
- **The stress suite**, run by hand before a release (Stage 11's release checklist): random bytes
  and mutations of valid files of every format, in the browser and in Node, with the same rule (a
  clear message or a correct result, within the limits). It is not part of `npm run check`.
- **The release checklist of Stage 11 has one line about it: run the stress suite before a
  release** (`node tools/stress/run.mjs --mode node` and `--mode browser`, the seed is printed with
  every run).

**Files touched:** `tools/answer-key/generate.py`, `answer-key/pairs/unsafe-*`,
`answer-key/scored.json`, a new `scripts/build-hostile-files.mjs`, a new
`tools/stress/` (the fuzzer and its report), `tools/browser-checks/safety.mjs`.

**Done when:** every format has a scored hostile pair that ends in a message or a correct result
inside the limits; the fuzzer runs over every format without a hang, a crash or a script running;
the 129 existing pairs are still at 0 missed changes and 0 false alarms and no existing
`expected.json` changed.

**The owner's answers (2026-11-17).** The five design questions are in `review-shots/s10-c0.md`
section 4, and the list of the hostile pairs with every message, size and limit is the same
report. The answers are as written here.

1. **The Markdown nesting gets a limit of 256**, in `limits.ts` beside the XML one, refused as
   unsafe ("This file couldn't be opened safely, so DiffDoc stopped."). Four conditions: **(a)
   profile where the time goes before choosing the fix** - if DiffDoc's own code is the slow
   part, that code is fixed so it is not quadratic instead of refusing, and the report says so;
   **(b) the refusal is decided by a cheap count BEFORE the parser runs**, so the parser never
   sees the deep file; **(c) prove that the worst allowed file finishes inside the Node time
   limit** (256 levels, repeated up to about 10 MB); **(d) try the other known slow Markdown
   inputs** (thousands of unclosed "[", "*", "`" and "<") **and report their times**.
2. **No product time limit.** A general timeout would also stop good slow files (50 scanned
   pages take about 11 minutes). **Every hang is fixed at its cause.** If a hostile pair cannot
   be made to end inside its limit, **Part C STOPS and tells the owner**.
3. **The pre-commit hook checks the answer only** (the message, the changes). The times and the
   memory are checked by the hand-run suite and by `tools/browser-checks/safety.mjs`.
4. **The 10.1 MB pairs (the TXT, the MD and the SVG) are built by the script**, never committed.
5. **The script-built pairs are scored**, and the answer key builds them before it runs, the way
   it builds `unsafe-05`'s PDF today.

**What the answers add to Part C:** the Markdown reader gets the nesting limit (answer 1) and
the four measurements that go with it; the PDF gets a deep-nesting pair (its objects nested
thousands of levels deep), whose outcome is expected to be the unsafe refusal and which is
**measured in Part C in Node and in the browser**, and whose fix, if it crashes or hangs instead
of being refused, is part of Part C; the TXT gets a pair whose bytes are not valid UTF-8, which
is **compared, not refused** (answer 6), with a Known limits line in Part F. **The memory limit for a refusal is base + 60 MB**
(the rule of `tools/browser-checks/pdf-pages.mjs:222-224`, whose floor it is, because a
refusal's peak is about the base): **if a refusal goes over it, Part C STOPS and reports it, and
the bound is never raised.**

### Part D: the speed

**Goal:** the numbers the files already name (decision 5), with the before and after figures
measured and written down.

- **The switch re-compare on a long document** (20 to 54 s, decision 170 (b)): the hidden counts
  cost one whole comparison per switch that is on. The work is to make the re-compare cost what the
  first comparison costs, at most, instead of once per switch.
- **An older re-compare runs to its end** (decision 170 (e)): a newer request or a Cancel must stop
  the work, not only the waiting.
- **After a Cancel the screen is free at once** (the owner's decision of 2026-11-19): the comparison
  already running in the worker ends on its own (up to about 10 s on a 300-page file), because the
  worker does one job at a time. The owner accepted this on 2026-11-19; **the worker is not
  restarted and the comparers are not rewritten** (SPEC decision 190 (e''')).
- **The picture engine's misses** (the ROADMAP's Stage 10 speed items): the 50 MP PNG decode and
  reduction (about 10 s in Node; a 50 MP pair against the 12 s of the Stage 5 plan), the alignment
  (1 to 2.5 s for a 12 MP pair against 0.5 s), the 12 MP pair end to end (4.4 to 7.0 s against 3 s),
  `img-22` (33.1 to 60.7 s against 12 s), the slider's floor (0.05; regrouping below it took 1.4 to
  10.9 s) and decision 124's area average and sharpness matching (+0.24 to +2.5 s a pair).
- **The owner's decision of 2026-11-19 (the picture times):** the times are **accepted as measured** (a
  12 MP pair about 4 to 5 s on the site, a 50 MP pair about 18 to 28 s), **no new decoder is built in
  V1**, and **the times are checked again in the Stage 11 phone test** (section 8.2).
- **How it is measured:** the same kind of tool as `tools/browser-checks/export-measure.mjs` (the
  renderer's summed VmRSS from `/proc`, the times on an idle machine), with the before and after
  figures for each item, and the same pairs each time.
- **The flaky test:** the "picture views" web test takes 23 to 29 s against its 60 s limit and timed
  out once at 84 s. The limit is not raised to make it pass; the test is made quicker, or the limit
  goes to the owner.

**Files touched:** `packages/engine/src/compare/` (the re-compare and the picture engine),
`packages/engine/src/compare/pictures/`, `apps/web/src/` (the slider's regrouping), a new
`tools/browser-checks/speed-measure.mjs` (or the measure tool extended), the web test.

**Done when:** the re-compare of a 300-page Word pair is under 10 s and an older re-compare stops
when a newer one starts or Cancel is pressed; each picture item is at or under its target, or the
owner has decided; the before and after figures are written down; all 129 pairs are still at 0 / 0.

### Part E: the memory

**Goal:** the memory a comparison leaves behind is found and let go, and the caps that are missing
are set.

- **The memory after a Cancel of a comparison** (187 MB against the check's 162 MB bound): the
  owner's rules (decision 6) are: **(1) measure with the garbage collection forced** (Chromium
  started with `--js-flags=--expose-gc`, `gc()` called before the reading) so a real holder is told
  apart from memory the browser has not collected yet, and **both numbers are written down**;
  **(2) if the holder is not found after a fair search, the part STOPS and tells the owner what was
  tried, with the numbers** - the bound is never lowered to make the check pass. The colour scan
  pair's about 500 MiB is looked at in the same pass, with the same rules.
  **The owner's decision of 2026-11-19: the memory after a Cancel is accepted as the browser's own memory.**
  The bound is **not** changed (it is the check's own, and the check's line is judged on the forced
  reading), and **nothing is changed in the code**: the page's heap after the Cancel holds nothing,
  every worker is gone, Chromium's own purge changes nothing, and the renderer's memory comes back
  by itself (about 121 MB at 30 s). There is no holder in DiffDoc's code to change.
- **The PDF renderer at 300 pages** (about 1000 MiB in the real app): the first fix the ROADMAP
  names is to stop the page keeping the PDF bytes it read when the files were chosen
  (`readChosen`, `Chosen.input.bytes`), with no time cost.
- **The 50 MP picture pair's about 1 GB** (decision 182 (g)): the owner's acceptance of 2026-11-16
  stands - the line is crossed by the comparison and not by the export. The figure is measured again
  and written down; a cheap holder is fixed if one is found, and nothing is promised that is not
  measured.
- **The cap on the size of a drawn PDF page** (decision 11): **at most 4,000 px on the longer
  side**, the same rule the SVG drawing and the PNG export already use, and the page view says the
  page was drawn smaller. The cap applies to **drawing for the views and for the picture
  comparison only**; it does not touch the OCR's 300 dpi reading of a scanned page, which has its
  own 50-page limit.
  **Built in Part E2** (SPEC decision 193): the page is drawn at 150 dpi and made smaller when its
  longer side would be over 4,000 px; the reading of a scanned page is not touched (a test proves
  the size). **The page view does not say that the page was drawn smaller**: the SVG drawing has no
  such wording to copy, so the wording is left to the owner (the proposal is in
  `review-shots/s10-e2.md`, FOR THE OWNER).
- **The A0 pair**: a scored answer-key pair with an A0-size page and a small picture change, to
  prove the change is still found at the cap. **If it is not found, the part stops and tells the
  owner** (decision 11).
  **Built in Part E2**: `pdf-a0-small-change` is in the answer key and in `scored.json`, and the
  change **is** found at the cap.

**Files touched:** `packages/engine/src/readers/pdf/` (the page drawing and the cap),
`packages/engine/src/worker/` (the page workers), `tools/browser-checks/pdf-pages.mjs` (the forced
garbage collection), `tools/answer-key/generate.py` and `answer-key/pairs/` (the A0 pair), the
measure tool.

**Done when:** the memory after a Cancel is back inside the check's bound, with the forced
collection's number and the unforced number both written down, or the part has stopped and told the
owner what was tried; a drawn page is at most 4,000 px on its longer side and the A0 pair's change is
still found; the 300-page pair's peak is measured and written down; the 129 pairs are still at
0 / 0.

### Part F: the labels at Low, the Known limits, the wording and the docs

**Goal:** a small area's label is right at Low, the user is told plainly what is still not right,
and the docs hold it all.

- **The plain-region rule** (decision 7): the rule of SPEC 3.8 and decision 117 **keeps deciding the
  label for a big region** (clear sky, a smooth slope, where the rule is right) and **stops
  deciding it for a small area**: the two sides' own structure decides. The size that counts as
  "small" is **written in the SPEC decision with the reason**, not guessed.
- **The scored pairs** (decision 7): the three G2 pairs at Low with their truth (**Area changed**),
  and the clear-sky case with its own truth (Area added or removed). The three G2 pairs are scratch
  pairs today (`/home/kawai/scratch-realworld`); they are made in the answer key, and **their
  sources must be cleared for the repository** (CC0, or our own photographs), as Part R's were.
- **The answer key** (decision 7): every one of the 129 scored pairs stays at 0 missed changes and 0
  false alarms, and **no existing `expected.json` changes**. If one would change, the part stops and
  tells the owner which pair and why.
- **The new Known limits lines** (decisions 10 and 12), each short and in plain words, on the home
  page's Known limits section:
  - the false areas on re-rendered text and on recompressed flat graphics;
  - the small real edit that is missed at the default sensitivity;
  - the many tiny areas on a moved picture of a different sharpness;
  - the exact Word page layout (DiffDoc does not show where the lines and pages fall in a Word
    file) - **written once**;
  - files over the V1 limits are not compared;
  - **"Markdown files are compared up to 1 MB."** (the limit of SPEC decision 188: a text file
    is still compared up to 10 MB);
  - reading a scanned page on a phone is slow;
  - **the file sizes, in the owner's words:** "Sizes use 1 KB = 1,000 bytes, as macOS, Android and
    iPhone do. Windows counts 1 KB as 1,024 bytes, so it shows a slightly smaller number for the
    same file." (No number changes: KB is 1,000 bytes and MB is 1,000,000 bytes in the sizes on
    screen, in the limits and in every message.)
- **The docs:** the SPEC decisions of the parts, the ROADMAP's Stage 10 done, this plan's state
  line, CLAUDE.md.
- `npm run eval:slow` passes.

**Files touched:** `packages/engine/src/compare/pictures/` (the plain-region rule),
`packages/engine/src/model/messages.ts` (the Known limits lines),
`tools/answer-key/generate.py` and `answer-key/pairs/` (the Low-label pairs),
`apps/web/src/Home.tsx` (the Known limits list), `docs/SPEC.md`, `docs/ROADMAP.md`,
`docs/STAGE10_PLAN.md`, `CLAUDE.md`.

**Done when:** the three G2 pairs read Area changed at Low and the clear-sky pair keeps its label;
the 129 pairs are still at 0 / 0 and no existing `expected.json` changed; the new Known limits lines
are on the home page, short and in plain words, with no line written twice; the SPEC lines of
section 8 are reworded as the owner approves them.

**Built in Part F2 (2026-11-20, SPEC decision 195).** The rule of Part F1 is in (decision 194),
the nine new Known limits lines are on the home page (23 lines in all), the quiet line under a page
drawn smaller is on the page views, and the two SPEC lines of section 8.1 are reworded. **The
owner's decisions of 2026-11-20:**

1. **The rule of F1 is approved.** A small area (its box at most **2%** of the compared picture)
   keeps the label it has at the default sensitivity, and a big area keeps the plain-region rule
   at the slider's cut-off (decision 194).
2. **The limit stays at 2%.** The big recoloured rectangles of `img-01`, `img-08`, `img-18` and
   `img-22` (2.28% to 7.8% of their pictures) that read **Area removed** at the Low end of the
   slider **stay as they are**, and the answer key expects that. Raising the limit above 7.8%
   would fix those four and would take the rule's own case (the clear sky, which reads Area added)
   with it.
3. **The page says when it was drawn smaller**, in the wording proposed in `review-shots/s10-e2.md`
   section 9 item 1: **"This page was drawn smaller, so very small changes may not show."** The
   engine says which page it was (the drawing of a page carries it), and the page view shows the
   line under the page, in the same quiet style as `MESSAGES.pagesWaiting`.
4. **The Known limits lines** are the nine of F2, each one short line in plain words, **no line
   written twice**, and **every number read from `LIMITS`** (locked decision 5).

---

## 5. Test files

No existing `expected.json` changes (decisions 4 and 7). New pairs are added and scored:

| What | Where | Made in |
| --- | --- | --- |
| `unsafe-*` pairs, one per format: very large (built on demand), malformed, zip bomb, deep nesting, a script | `answer-key/pairs/unsafe-*`, scored in `answer-key/scored.json` | C |
| The three G2 pairs at Low (Area changed), and the clear-sky pair | `answer-key/pairs/`, made by `tools/answer-key/generate.py`; their sources cleared for the repository | F |
| The A0-size page with a small picture change | `answer-key/pairs/`, made by `tools/answer-key/generate.py` | E |
| The stress suite (random bytes, mutations) | `tools/stress/`, run by hand | C |
| The privacy request check and the cold offline proof | `tools/browser-checks/privacy.mjs` | B |
| The speed measurements | `tools/browser-checks/speed-measure.mjs` (or the measure tool extended) | D |
| The memory after a Cancel, with the forced collection | `tools/browser-checks/pdf-pages.mjs` | E |

---

## 6. Decisions (approved 2026-11-17)

The owner answered the design questions on 2026-11-17; the answers are as written here.

1. **What Stage 10 takes on.** The privacy and safety proof, and the speed and memory wins, **plus
   one engine accuracy item: the wrong image labels at Low** (the plain-region rule, decision 117,
   `review-shots/g2.md`). That one was moved to Stage 10 by name in Stage 8 (the owner's answer to
   Stage 8's question 7), and a wrong label tells the user something false, so it is fixed here,
   with answer-key pairs that score it. **The other accuracy misses (the G2 false areas, the G3
   missed edit, the moved-pictures sharpness case) stay as known limits**, and each must be listed
   plainly in the site's "Known limits" section on the home page, so a user is told, not surprised.
2. **The optional server helper is not built in V1.** The roadmap records it as later. Its three
   cases (exact Word page layout, files above the V1 limits, heavy OCR on a slow phone) get a clear
   message instead of a broken result, said in the Known limits section (decision 10). Without the
   helper, those cases are not quietly broken.
3. **The privacy checks.** The automated check: it fails if any request leaves our origin during
   every comparison and all four exports, for one pair of each format, and if any request is not a
   GET or carries a body. **Plus an offline proof that runs COLD:** the network goes off **right
   after the first page load, before any tool has been loaded** (the OCR engine and its English
   model, the pdf.js worker module, the standard fonts, the wasm fallbacks, jsPDF and the Noto Sans
   font are fetched only when a format needs them, and the site has no offline cache of its own).
   **Every format and every export is tried, and the raw result of every one is written in the
   report.** **If anything fails cold, it must end in a clear message**, never a hang or a frozen
   page; **Part B then STOPS and tells the owner which tools failed, and the owner chooses the fix**
   (for example caching the tools for offline use, or changing the text). **Part B does not choose
   the fix.** **On the screen, no new wording:** the "Processed on your device" line stays as it is.
   Instead, a short "How to check this yourself" text is written for the About/Privacy page, which
   Stage 11 builds; **the text is recorded in this plan now** (it is in Part B above) and **it is a
   draft until the cold offline proof passes: it must not promise anything the proof did not show.**
   **The owner's decision of 2026-11-17, after the cold proof was run: CLEAR MESSAGE + REWORD.
   DiffDoc does not get an offline cache in V1.** With the network off, every step ends in the
   clear message ("DiffDoc couldn't load a part it needs. Check your internet connection and try
   again. Your files were not sent anywhere."), and the "How to check this yourself" text is
   **final** and makes **no promise about working offline**: it says that every request goes to
   DiffDoc's own site, only to load its tools, and that none of them sends your file.
4. **The safety checks.** Both: the scored answer-key pairs (the `unsafe-*` family, one per format)
   for the promise, checked by the hook forever, **and** a hand-run stress suite (random bytes,
   fuzzing) run before each release (Stage 11's release checklist). The rules: (1) very large
   hostile files are **built by a script on demand** (like `scripts/build-oversized-pdf.mjs`),
   never committed to the repository; (2) every hostile file must end in a clear message or a
   correct result **within a set time and memory limit**, never a hang, a crash, a frozen page or a
    script running; (3) **no existing `expected.json` changes**. **The owner's answers of
    2026-11-17 to the five design questions are in Part C** (the Markdown nesting limit of 256
    and its four conditions, no product time limit, the hook checks the answer only, the 10.1 MB
    pairs built by the script, and the script-built pairs scored).
5. **The speed and memory targets, and how they are measured.** The targets stay the numbers the
   files already name, and they are measured with an `export-measure.mjs` style tool (the renderer's
   summed VmRSS from `/proc`, the times on an idle machine), with the before and after figures
   written down. **The phone target is not measured here: real phones are Stage 11.** A short phone
   test is written in the plan for the owner to do by hand in Stage 11 on his own Android phone: a
   12 MP photo pair, and a switch re-compare on a long document, timed with a stopwatch, with the
   result written in the report and the target numbers to compare against (section 8).
6. **The memory after a Cancel** (187 MB against the check's 162 MB bound): **find and fix what
   holds the memory; the 162 MB bound stays.** Two rules: (1) **first measure with the garbage
   collection forced** (Chromium started with `--js-flags=--expose-gc`, `gc()` called before the
   reading), to tell a real holder apart from memory the browser simply has not collected yet, and
   **paste both numbers**; (2) **if the holder is not found after a fair search, STOP and tell the
   owner what was tried, with the numbers** - never lower the bound to make the check pass. The
   colour scan pair's about 500 MiB is looked at in the same pass, with the same rules.
7. **The wrong image labels at Low.** The plain-region rule **keeps deciding the label for a big
   region** (clear sky, a smooth slope) and **stops deciding it for a small area**: the two sides'
   own structure decides, so an area whose box is right is Area changed. The rules: (1) the size
   that counts as "small" is **written in the SPEC decision with the reason**, not guessed; (2) the
   three G2 pairs are scored at Low with their truth (Area changed), and the clear-sky case keeps
   its label, all as scored answer-key pairs; (3) **every one of the 129 scored pairs stays at 0
   missed / 0 false alarms and no existing `expected.json` changes** - if one would change, STOP and
   tell the owner which and why.
8. **The split into parts.** Five parts: **B** the privacy proof, **C** the safety suite, **D** the
   speed, **E** the memory, **F** the labels at Low, the Known limits lines, the wording and the
   docs.
9. **The file sizes.** Keep **1,000 everywhere**: KB = 1,000 bytes and MB = 1,000,000 bytes, in the
   sizes on screen, in the limits and in every message. **No number changes.** One plain line goes
   into the site's Known limits section, in the owner's words: "Sizes use 1 KB = 1,000 bytes, as
   macOS, Android and iPhone do. Windows counts 1 KB as 1,024 bytes, so it shows a slightly smaller
   number for the same file." (The owner's correction: macOS Finder has used 1,000 since 2009; mixing
   KB = 1,024 with MB = 1,000,000 would match neither system and would make sizes jump oddly around
   1 MB.)
10. **The Known limits lines on the home page.** The three accuracy misses the owner named (the
    false areas on re-rendered text and on recompressed flat graphics, the small real edit missed at
    the default sensitivity, the many tiny areas on a moved picture of a different sharpness),
    **plus the exact Word page layout**. The notes for us (Firefox, Safari, real scans) stay
    internal.
11. **The cap on a drawn PDF page.** **At most 4,000 px on the longer side**, the same rule the SVG
    drawing and the PNG export already use, and **the page view says the page was drawn smaller**.
    Two rules: (1) the picture comparison of PDF pages runs on the drawn page, so a smaller drawing
    could hide a tiny change: **add one scored answer-key pair with an A0-size page and a small
    picture change, and prove it is still found at the cap; if it is not, STOP and tell the owner**;
    (2) **the cap applies to drawing for the views and the picture comparison only**; it does not
    change the OCR's 300 dpi reading of a scanned page (that has its own 50-page limit), and the
    SPEC decision says so.
12. **The helper's cases.** The three cases (exact Word page layout, files over the V1 limits, heavy
    OCR on a slow phone) are in the **Known limits section**; the over-the-limit and reading-time
    messages stay as they are. **No duplicate lines:** the Word layout line is the same one from
    decision 10, written once. Each line is short and in plain words.

---

## 7. Known limits expected

- The plain-region rule still decides a big region's label by its ring's colour (decision 117), so an
  edit over a smooth region can still read as Area added or Area removed; the rule's own case is
  scored, so a change to it is caught.
- A picture of different sizes that was moved is still sampled bilinearly, not area-averaged and not
  sharpness-matched (decision 124 limit d): a sharp 4x upscale of a soft portrait, also turned 2
  degrees, still gives many tiny areas. It is said on the home page.
- The false areas of G2 stay (re-rendered text and UI, recompression on flat graphics, residual
  areas after a correct move), and a recolour to a colour of the same brightness is still missed at
  the default sensitivity. They are said on the home page.
- The small real edit that is missed at the default sensitivity stays missed (G3). It is said on the
  home page.
- The 50-megapixel picture pair still holds about 1 GB in the browser (the owner's acceptance of
  2026-11-16): the comparison holds both decoded pictures for the slider.
- A PDF's pages are drawn at 150 dpi for the picture comparison, so a change smaller than that
  resolution is not found on a page.
- The cap of 4,000 px on a drawn page is a cap: a page bigger than that is drawn smaller, and the
  page view says so.
- The privacy proof covers the formats and the exports the check runs; a format or an export that is
  not in the check is not proved by it.
- The stress suite is run by hand before a release; it is not part of `npm run check`.
- The phone figures are not measured here (Stage 11).
- Firefox, Safari and real phones are Stage 11, as every stage before.

---

## 8. The SPEC lines to be reworded, and the phone test

### 8.1 The two SPEC lines to be reworded (approved by the owner; **written in Stage 10 Part F2**, SPEC decision 195 (e))

**(a) SPEC section 7, the last paragraph.** Today:

> **MB means 1,000,000 bytes** everywhere in DiffDoc, in the limits and in every message. The 50 MB
> limit is 50,000,000 bytes.

Proposed:

> **MB means 1,000,000 bytes and KB means 1,000 bytes** everywhere in DiffDoc, in the limits and in
> every message. The 50 MB limit is 50,000,000 bytes. Windows counts 1 KB as 1,024 bytes, so a
> file's size there reads slightly smaller than it does here; the site's Known limits section says
> so in one line.

Why: the decision of 9 keeps 1,000 everywhere (no number changes), and the Known limits line says
so to the user. The SPEC should say that KB is 1,000 too, so the rule is in one place.

**(b) SPEC decision 164, the last sentence** (the plan says 163, but the sentence is in decision
164). Today:

> The known limits are **14 lines**; the numbers in them come from `LIMITS` (locked decision 5).
> They are information, never a change, never counted and never on a result screen.

Proposed:

> The known limits are a list of plain lines (Stage 10 adds more); the numbers in them come from
> `LIMITS` (locked decision 5). They are information, never a change, never counted and never on a
> result screen.

Why: decision 10 adds lines, so the number of lines would be false.

No other SPEC line is reworded by this plan, and **no SPEC decision is written by this plan**: each
part writes its own decision when it is built, as Stages 8 and 9 did.

### 8.2 The phone test (for the owner, by hand, in Stage 11)

On the owner's own Android phone, with a stopwatch, and the result written in the report:

| What | How | The target to compare against |
| --- | --- | --- |
| A 12 MP photo pair | Drop both files in, time from the drop to the result | 3 s on the development machine (the ROADMAP's Stage 10 target for a 12 MP pair) |
| A switch re-compare on a long document | Compare a 300-page Word file, then turn one Ignore switch on and time from the click to the new result | under 10 s on the development machine (Part D's target) |
| **A 1 MB Markdown file** | Drop it in against a small Markdown file, time from the drop to the result | **well under 60 s**, the reading limit of SPEC decision 188 (the file is `answer-key/pairs/md-08-one-mb/old.md`, built by `scripts/build-hostile-files.mjs`; on the development machine the reading takes about 9 s) |
| The same pair again | A second run of each, so the first run's warm-up is not read as the time | The faster of the two runs, with both written down |

The phone's browser and version are written down with the figures. The phone figures are never
promised on the site before they are measured.

---
