# Stage 11 plan: test it, polish it, launch it

**State (2026-11-20: the plan is written. No part is built.** Branch `claude/s11-plan` from master
(`62a9264`). **PLAN ONLY: no code, no answer-key change.** The owner answers the questions of
section 9; the answers become section 10. The parts are A to I, one small part each, one session
each: **A** the baseline and the release checklist, **B** the Known limits, grouped, and the one
limits line, **C** the About page and the Privacy page, **D** the exports check that hangs, **E**
the browsers and the phones, **F** the keyboard, the screen reader and the colours, **G** the
polish: the mockup, the dark mode and the known gaps, **H** the preview link, the deploy and the
check on every change in CI, **I** the launch. Nothing of Stage 10 is rebuilt; Stage 10 is done
(SPEC decision 195) and the **163 scored pairs are at 0 / 0**.

This plan follows `docs/ROADMAP.md` Stage 11 and the SPEC (PRV-1 to PRV-8, PERF-1 to PERF-5, UI-7,
the security policy of decision 140, and decisions 163, 164 and 180 to 195). Where it changes a
SPEC line, the owner decides it (section 9); **no SPEC decision is written by this plan.** The
three SPEC lines that have to be reworded are in section 12, with their exact wording, for the
owner's approval before they are written.

---

## 1. What already exists

Checked in the code on 2026-11-20. None of it is rebuilt; Stage 11 proves it, polishes it and puts
it online.

| Stage 11 item | What exists | Where |
| --- | --- | --- |
| The privacy promise | The request check watches every request of a comparison and of all four exports, for one pair of every format, and the cold offline proof runs with the network off right after the first page load | `tools/browser-checks/privacy.mjs`, decision 186 |
| The visible message | "Processed on your device" under the Export Report button, on every result | `apps/web/src/Result.tsx`, decision 180 (g) |
| The "How to check this yourself" text | `MESSAGES.howToCheckYourself`, final, **shown nowhere yet** | `packages/engine/src/model/messages.ts:342`, decision 195 (h) 2 |
| The About section | The home page's `#about` section, headed "Known limits", with the 23 lines of `MESSAGES.knownLimits` | `apps/web/src/Home.tsx:415-420` |
| The Privacy link | A link to `#privacy` in the top bar, and **no `#privacy` section anywhere**: the link goes nowhere | `apps/web/src/App.tsx:102` |
| The known limits | 23 lines, one short line each, no line written twice, every number read from `LIMITS` | `packages/engine/src/model/messages.ts:354-391`, decision 195 (d) |
| The limits | One file: `LIMITS` (any file 50 MB, PDF and Word 300 pages, scans 50 pages, a picture 50 MP and refused over 120 MP, text 10 MB, Markdown 1 MB and a reading of 60 s, SVG 10 MB and 100,000 elements, the phone warning at 100 pages or 25 MP, the XML and Markdown depth 256) | `packages/engine/src/model/limits.ts` |
| The safety suite | **40 hostile pairs** (`unsafe-01` to `unsafe-40`), all of them scored, **41 pairs** in the browser safety check (the 40 and `pdf-28`), and the hand-run stress suite (168 fixed cases, a seed printed with every run) | `tools/browser-checks/safety.mjs`, `tools/stress/run.mjs`, decisions 187 to 189 |
| The after-Cancel memory | The check reads the renderer's memory before the read, at the peak, 3 s and 15 s after a Cancel, with the garbage collection forced and without it, against the bound `base + max(60, 0.2 x (peak - base))` | `tools/browser-checks/pdf-pages.mjs`, decision 192 |
| The exports | The JSON export, the HTML export, the PNG export and the PDF report, all from one export model | `apps/web/src/export/`, decisions 180 to 185 |
| The exports check | One pair of each format through the real site, on a desktop and a phone, in light and dark: **7,046 checks in Part F1, all passed** | `tools/browser-checks/exports.mjs`, `review-shots/s10-f1.md` |
| The report's font | Fetched on demand with a SHA-256 check, served from our own origin with its OFL licence beside it; **not in the repository** | `scripts/fetch-pdf-font.mjs`, `apps/web/vite.config.ts` |
| The reading model | Fetched on demand with a SHA-256 check into the build, served from our own origin with its licence beside it; **not in the repository** | `scripts/fetch-ocr-model.mjs` |
| The security header | One text: a meta tag and an HTTP header, a test that fails if they differ, and a browser check that proves the worker is covered | `apps/web/csp.ts`, `apps/web/public/_headers`, `scripts/csp-header.test.mjs`, `tools/browser-checks/csp-header.mjs`, decision 140 |
| The dark mode | A toggle in the top bar, kept in `localStorage`, and every browser check runs its pair in dark as well | `apps/web/src/App.tsx:11-20` |
| The keyboard | The Keys hint, N and P and `/`, a real checkbox for every switch, and a focus ring | `apps/web/src/Result.tsx`, `review-shots/s8g.md` |
| The GitHub remote | `origin` is `github.com/riuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu/diffdoc`. There is **no CI workflow** and no preview link today | `.git/config`, ROADMAP Stage 2 line 137 |
| The pre-commit hook | `npm run check` (the typecheck, the engine and web tests, and the answer key) on every commit; it has never been bypassed | `.githooks/pre-commit` |

---

## 2. Scope

### 2.1 The ROADMAP's Stage 11, item by item

| # | The ROADMAP's item | Where it comes from | The part |
| --- | --- | --- | --- |
| 11.1 | Run the full answer key and measure accuracy: missed changes and false alarms | ROADMAP Stage 11 (Testing) | A |
| 11.2 | Try every major browser and phone | ROADMAP Stage 11 (Testing) | E |
| 11.3 | Check it works with a keyboard and a screen reader | ROADMAP Stage 11 (Testing) | F |
| 11.4 | Show changes with a symbol as well as colour, for colour-blind users | ROADMAP Stage 11 (Testing) | F |
| 11.5 | Match the mockup | ROADMAP Stage 11 (Polish) | G |
| 11.6 | Finish dark mode | ROADMAP Stage 11 (Polish) | G |
| 11.7 | Add friendly loading, empty and error screens | ROADMAP Stage 11 (Polish) | G |
| 11.8 | Add About and Privacy pages | ROADMAP Stage 11 (Polish) | C |
| 11.9 | Put it online and run a beta with real users | ROADMAP Stage 11 (Launch) | I |
| 11.10 | Collect feedback, then open it to everyone | ROADMAP Stage 11 (Launch) | I |
| 11.11 | Lead the launch message with the privacy promise and the all-in-one angle | ROADMAP Stage 11 (Launch) | I |
| 11.12 | Every change gets a preview link and is checked in CI | ROADMAP Stage 11 (Preview link, deploy and CI), Stage 2 line 137 | H |
| 11.13 | The host must send the Content-Security-Policy as an HTTP header on every response; a host that cannot is not allowed | ROADMAP Stage 11 (the security header), decision 140 | H |
| 11.14 | The About page lists what DiffDoc does not compare yet | ROADMAP Stage 11 (About page) | C (with B) |
| 11.15 | The known issues of the pictures: 1 to 2 stray tiles at some fractional ratios; the iOS long-press callout; the nested scroll on a phone | ROADMAP Stage 11 (Known issues, pictures) | G |
| 11.16 | A crop shows only "Dimensions changed"; a warm colour grade under the cut-off shows "No differences found." | ROADMAP Stage 11 (Wording, pictures) | G (B for the wording) |
| 11.17 | The forced-colours mode's focus rings | ROADMAP Stage 11 (Known issue, forced-colours mode) | G (F for the keyboard) |
| 11.18 | Firefox, Safari and real phone touch for the five picture views | ROADMAP Stage 11 (Known gap, browsers and touch) | E |

### 2.2 Everything Stage 10 handed over (SPEC decision 195 (h))

| # | What was handed over | The part |
| --- | --- | --- |
| 1 | **The phone stopwatch test**: on the owner's own Android phone, with a stopwatch, each timed twice and both figures written down: a **12 MP photo pair** (against the target of 3 s on the development machine), a **switch re-compare on a long document** (a 300-page Word file, against the target of under 10 s), a **1 MB Markdown file** (**well under 60 s**, the reading limit of decision 188) and **the reading of a scan**. The phone's browser and version are written down with the figures | E (the sheet in section 2.3, the figures in the report) |
| 2 | **The "How to check this yourself" text** (`MESSAGES.howToCheckYourself`): final and shown nowhere yet. Stage 11 builds the **Privacy page** that shows it. It makes no promise about working offline (there is no offline cache in V1) | C |
| 3 | **`node scripts/fetch-pdf-font.mjs`** in the launch steps: the report's Noto Sans font is not in the repository, so a release needs it fetched (with its SHA-256 check) and its licence served beside it | A (the checklist), H (the release build), I (the launch) |
| 4 | **The stress suite before a release**: `node tools/stress/run.mjs --mode node` and `--mode browser` (the seed is printed with every run). It is **not** part of `npm run check`, so it is a line of the release checklist | A (the checklist) |
| 5 | **The after-Cancel memory reading** (`tools/browser-checks/pdf-pages.mjs`): the owner accepted it as the browser's own memory (decision 192 (f')), and **if it fails once, it is run again**. The bound is never raised and the check is never skipped | A (the checklist and the baseline) |

**A finding of this plan, for the checklist (Part A).** The release needs **two** fetched files, not
one. The ROADMAP names `node scripts/fetch-pdf-font.mjs`; the **reading model** is needed as well
(`node scripts/fetch-ocr-model.mjs`, about 11 MB). **The build only warns** when either is
missing (`apps/web/vite.config.ts`: "The OCR model is missing: run node scripts/fetch-ocr-model.mjs
before the build"), and `scripts/check-build.mjs` does **not** check for either. So a release built
without them ships a site whose **reading of scanned pages and whose PDF report do not work**, and
nothing says so at build time. **PROPOSED:** the release step fetches both, and a release check
asserts that `dist/tesseract/eng.traineddata.gz`, `dist/tesseract/LICENSE.tessdata`,
`dist/fonts/NotoSans-Regular.ttf` and `dist/fonts/OFL-NotoSans.txt` are in the built site (the
licences beside the files they cover, as decisions 159 and 183 require).

### 2.3 The owner's phone test, as a sheet

The sheet is prepared in Part E and run by the owner, by hand, with a stopwatch, on his own
Android phone. The figures go into Part E's report. **The phone's browser and its version are
written down with the figures**, and the phone figures are never promised on the site before they
are measured (decision 191 (k)).

| What | How | The target to compare against |
| --- | --- | --- |
| A 12 MP photo pair | Drop both files in, time from the drop to the result | 3 s on the development machine (the ROADMAP's Stage 10 target); **measured on the site: about 4 to 5 s** (decision 191 (k)) |
| A switch re-compare on a long document | Compare a 300-page Word file, then turn one Ignore switch on and time from the click to the new result | under 10 s on the development machine (Part D's target); **measured: 7.6 s with one switch, 11.4 s with the three text switches** (decision 190 (c)) |
| **A 1 MB Markdown file** | Drop it in against a small Markdown file, time from the drop to the result | **well under 60 s**, the reading limit of decision 188. On the development machine the reading takes about 9 s (9,220 ms measured on the built site, decision 188 (f)). The file is `answer-key/pairs/md-08-one-mb/old.md`, built by `scripts/build-hostile-files.mjs` |
| **The reading of a scan** | Drop a scanned PDF pair in, time from the drop to the result, and time the reading itself (the line "Reading pages: N of M") | **PROPOSED:** no target is in any file for the phone; the reading engine's own measured time is **13.5 s a page** (`SECONDS_PER_SCANNED_PAGE`, `messages.ts:402`), the dense case, so the site's own line ("Reading 2 scanned pages may take about 1 minute.") is the reference |
| The same pair again | A second run of each, so the first run's warm-up is not read as the time | The faster of the two runs, with both written down |

### 2.4 Not in Stage 11

- **The optional server helper** (locked decision 7): not built in V1 (plan decision 2 of Stage 10).
  Its three cases (the exact Word page layout, files above the limits, heavy OCR on a slow phone)
  stay as Known limits.
- **The engine's accuracy misses** of G2, G3 and decision 124: they stay as Known limits, and each
  is said plainly on the site (decision 195 (d)).
- **The speed targets** of Stage 10: accepted as measured by the owner on 2026-11-19 (decisions 190
  (c) and 191 (k)). The phone test **checks** the picture times again; it does not try to make them
  faster.
- **The picture times below the slider's floor of 0.05**: how far below the floor the slider should
  go is in no file, so it is the owner's decision (decision 191 (h)); Stage 11 does not change it.
- **The answer key's pairs**: Stage 11 rebuilds none of them and changes no `expected.json`. If a
  fix in a part changes a result, **the part stops and tells the owner** which pair and why (the
  same rule as Stage 10, decision 7).

---

## 3. Risks

- **A release checklist that is a list of wishes.** A command on a list that nobody has run is a
  wish. Part A runs **every** line of the checklist and writes the result next to it, so the list
  holds only commands that have run and said what they said. A command that fails is written down
  as it failed.
- **A check that passes because it was skipped.** The answer key's slow pairs (`md-06`, `md-07`)
  are **not** in `npm run eval`; they are in `npm run eval:slow`, and the browser safety check does
  **not** cover them (decision 189 (e)). The stress suite is not part of `npm run check` at all. A
  release that runs only `npm run check` has proved much less than it looks. The checklist names
  each of them.
- **A flaky check that hides a real fault.** The exports check hangs on `md-03-bold-added` on some
  runs and passes on others (Part F1: 7,046 checks, all passed; Part F2: the MD pair hangs). A
  check that hangs on some runs is a broken check **and** a possible fault in the site; it is not
  "just flaky" and it is not papered over. Part D finds the cause. **The check is never weakened
  and no wait is raised.**
- **The after-Cancel memory reading that fails once.** The reading varies (152, 148 and 162 MB
  against the 161 to 162 MB bound, and 175 MB on one run of an earlier series, `review-shots/s10-e2.md`
  section 9 item 3). The owner's rule is exact: **if it fails once, it is run again**; the bound is
  never raised and the check is never skipped.
- **A privacy page that promises more than the proof.** The proof covers the formats and the
  exports the check runs (decision 186, `review-shots/s10-b.md`); a format or an export that is not
  in the check is not proved by it. The Privacy page says what is true: every request goes to
  DiffDoc's own site, only to load its tools; none of them sends your file; **there is no offline
  cache in V1**, so the tools must be fetched once and the browser keeps them.
- **A phone that is slower than the development machine.** Every number in the files was measured
  in Chromium on the development machine, and the machine's own speed changes by a factor of two
  between sessions (decision 191 (e), `review-shots/s10-d2.md` section 7 item 5). The phone
  figures are written down as they are, with the phone and the browser named, and are never
  compared to a number from another session.
- **A Known limits section that grows while it is being shortened.** The 23 lines are the ones the
  owner named (decision 195 (d)), 14 of them about scanned pages. A grouping changes how the
  section is **drawn**, not which lines are in it: **no line is lost and none is written twice**.
  Every number still comes from `LIMITS` (locked decision 5), so raising a limit changes the line
  with it.
- **A deploy that breaks the security header.** The policy must reach the **comparison worker**, so
  a meta tag alone is not enough (decision 140): the host must send the header on every response.
  **A host that cannot is not allowed.** Part H proves the header on the live site, not only in
  the preview.
- **A launch with a broken feature that nobody looked at.** The PDF report and the reading of
  scanned pages are the two features that depend on a fetched file (§2.2). The launch checks both
  **on the deployed site**, with a real pair, and not only in the build.

---

## 4. The parts

Rules for every part (as in Stages 8, 9 and 10): each part is its own branch from the last
accepted one, its own commits through the pre-commit hook, its own report in `review-shots/`. It
runs `npm run check` and the browser checks for what it touched, runs the sync command, and stops.
**No part starts the next.** **No existing `expected.json` changes**; if a part's fix would change
one, the part stops and tells the owner which pair and why. A part that cannot meet its done-when
stops and tells the owner rather than lowering a bound or weakening a check. **Model for each
part:** chosen by the owner when the part starts.

### Part A: the baseline and the release checklist

**Goal:** one list of what a release needs, with every line of it already run once and its result
written down, and a measured picture of the site today.

- **The checklist** (`docs/RELEASE_CHECKLIST.md`, new): every command a release needs, in the order
  it needs them, with what each one must say. The list is built from the commands that exist today
  and nothing is invented:
  - `npm run check` (the typecheck, the engine and web tests, the answer key);
  - `npm run eval:slow` (**the slow pairs**: `md-06`, `md-07` and `img-22`);
  - `node scripts/fetch-pdf-font.mjs` and `node scripts/fetch-ocr-model.mjs` (**both**, §2.2);
  - `npm run build` and the release check for the four fetched files (§2.2);
  - the browser checks: `safety.mjs`, `privacy.mjs`, `exports.mjs`, `svg-site.mjs`,
    `ocr-site.mjs`, `walk.mjs`, `filters.mjs`, `text-view-search.mjs`, `switches.mjs`,
    `page-views.mjs`, `word-pictures.mjs`, `word-layout.mjs`, `picture-drag.mjs`,
    `slider-focus.mjs`, `csp-header.mjs`, `markdown-limit.mjs`, `svg-drawing.mjs`,
    `decoders.mjs`;
  - the **stress suite**: `node tools/stress/run.mjs --mode node` and `--mode browser` (the seed is
    printed with every run);
  - the **after-Cancel memory reading**: `node tools/browser-checks/pdf-pages.mjs` (**if it fails
    once, it is run again**; the bound is never raised and the check is never skipped);
  - the owner's phone test (section 2.3).
- **The baseline**: every command is run once, on an idle machine, with the **load written next to
  every number** (the lesson of Stage 10, decision 191 (e)), and the result is written in the
  table: the command, the time, the result, and what it says. The answer key's figures (**163
  pairs, 0 missed changes, 0 false alarms**) are in it.
- **The exports check on `md-03-bold-added`**: the pair is run **ten times** on master and ten times
  on the branch, so the hang's rate is a number and not a story (**PROPOSED:** ten runs each, the
  load written down; the number is the owner's to change). The rate goes into Part D's brief.
- **The release check for the fetched files** (§2.2): a small check that says the built site has the
  report's font, the reading model and both licences beside them. **PROPOSED:** a new
  `scripts/check-release.mjs`, run by hand and not part of `npm run check`, so a developer who has
  not fetched the files is not blocked.

**Files touched:** `docs/RELEASE_CHECKLIST.md` (new), `scripts/check-release.mjs` (new),
`tools/browser-checks/README.md` (the checklist is named there), the plan, the SPEC and the report.

**Done when:** the checklist exists and **every line of it has been run at least once**, with the
result written next to it; the answer key is at 0 / 0 and `npm run eval:slow` passes; the stress
suite runs in both modes with its seed; the after-Cancel memory reading is written down with the
forced collection's number and the unforced one, and if it failed once it was run again; the
exports check's hang rate on `md-03-bold-added` is a number; the release check says the four
fetched files are in the built site.

### Part B: the Known limits, grouped, and the one limits line

**Goal:** the Known limits section is not a wall of text, and the limits are said in one clear line
that holds every number.

- **The grouping** (section 6): the 23 lines are drawn under short headings the user can open. The
  three sketches are in section 6; **the owner's answer picks one**. **No line is lost and none is
  written twice**; every number still comes from `LIMITS`.
- **The shape in the shared language**: the lines live in the engine, so the grouping is a shape
  there too: `MESSAGES.knownLimitGroups` (a list of `{ heading, lines }`), and `knownLimits` is
  **derived** from it, so the test that says "no line is written twice" and the test that says
  "every number comes from `LIMITS`" keep running unchanged.
- **The one limits line** (section 7): the current line reads badly and puts "text up to 10 MB"
  next to the separate "Markdown files are compared up to 1 MB." line. **One** line holds every
  limit, every number comes from `LIMITS`, and the owner's sentence "Markdown files are compared
  up to 1 MB." is kept if it can be. **The owner's answer picks the wording.**
- **The wording that is missing** (the owner's review of 2026-11-20 and the open items of Stage 10):
  - **the 4,000 px cap**: `review-shots/s10-e2.md` section 9 item 2 says the cap's price "may be
    said in one line": the A0 pair's proof is a change of **about 2% of the page's width**, and a
    smaller one on a page that size may be missed at the cap. **PROPOSED:** one line in the
    "Pictures" group, or in a "PDF pages" group. **The owner's call** (question 9.6).
  - **a picture over 120 megapixels**: it is refused with the **unsafe** message
    ("This file couldn't be opened safely, so DiffDoc stopped.",
    `packages/engine/src/readers/raster/size.ts:21`), which blames the user's own photo. The SPEC
    says a message must be "Plain, specific, and never blaming the user" (section 8). **PROPOSED:**
    a message of the size pattern, e.g. **"This picture is 200 megapixels. DiffDoc opens pictures up
    to 120 megapixels."** and the size refusal carries it instead of the unsafe one. **The owner's
    call** (question 9.6).
- **The count of the lines** is a number in the SPEC (decision 164's last sentence: "23 lines at
  this decision"), so it changes with the lines. The new sentence is in section 12.

**Files touched:** `packages/engine/src/model/messages.ts` (the groups and the limits line),
`packages/engine/src/model/messages.test.ts` (the groups, the numbers, no line twice),
`apps/web/src/Home.tsx` (the drawing), `apps/web/src/Home.test.tsx`,
`packages/engine/src/readers/raster/size.ts` and its test (the 120 MP message, if the owner
approves it), `docs/SPEC.md`, `docs/ROADMAP.md`, `docs/STAGE11_PLAN.md`, `CLAUDE.md`.

**Done when:** the 23 lines are on the page under the chosen headings, **every one of them still
there and none of them twice**, every number read from `LIMITS` (the test raises every limit and
says the lines change with them), the limits are said in **one** line that holds every limit, and
the phone shows the section in the chosen form with the height written down (today: 1,417 px on a
desktop of 1400 px and 2,151 px on a phone of 390 px, `review-shots/s10-f2.md` section 3.3).

### Part C: the About page and the Privacy page

**Goal:** the site tells a user what DiffDoc is, what it does not do, and what happens to their
files, in plain words, on pages that exist.

- **The About page**: the ROADMAP sends the whole About rewrite here, and the current section
  carries a developer sentence ("the page workers take turns with it",
  `packages/engine/src/model/messages.ts:369`), which is not a thing a user can act on. The page
  says **what DiffDoc does**, **what it does not do yet** (the Known limits, grouped, from Part B)
  and **what it costs** (nothing: no account, no upload, no tracking).
- **The Privacy page**: it **does not exist** today: the top bar links to `#privacy`
  (`apps/web/src/App.tsx:102`) and there is no such section, so the link goes nowhere. The page
  carries:
  - the promise in plain words (nothing is uploaded; the comparison happens on your own device);
  - **"How to check this yourself"** (`MESSAGES.howToCheckYourself`, final, decision 195 (h) 2):
    > **How to check this yourself.** Open your browser's Network tab (in the developer tools) and
    > compare two files. Every request goes to DiffDoc's own site, only to load its tools; none of
    > them sends your file.
  - what is fetched from our own site and what it is for (pdf.js and its worker module, the
    standard fonts, the wasm fallbacks, the reading engine and its English model, the report's
    font), each with its licence beside it in the served files (decisions 131, 159, 183);
  - **that there is no offline cache in V1**: the tools are fetched once and the browser keeps
    them; **the page must not promise that it works offline** (the owner's decision of 2026-11-17).
- **No result screen changes** (decision 164): the Known limits are information, never a change,
  never counted and never on a result screen.
- **The pages are ours to draw**: the mockup shows only the two screens (the home screen and the
  result screen), so the About and Privacy pages follow **the site's own look** (the same cards,
  the same type, the same dark mode). **PROPOSED:** they are sections of the home screen, like the
  current `#about`, so there is no router and no new page to keep.

**Files touched:** `apps/web/src/Home.tsx` (the two sections), `apps/web/src/App.tsx` (the links),
`apps/web/src/Home.test.tsx`, the CSS, `packages/engine/src/model/messages.ts` (the words of the
pages), `docs/SPEC.md`, `docs/ROADMAP.md`, `docs/STAGE11_PLAN.md`, `CLAUDE.md`.

**Done when:** the About link and the Privacy link both go to a section that exists; the Privacy
page shows the "How to check this yourself" text **word for word** and makes no promise about
working offline; the About page says what DiffDoc does not compare yet (the grouped Known limits,
no line lost and none twice) and no developer sentence is left in the user's words; both pages are
readable in the dark mode and on a phone; no result screen changed.

### Part D: the exports check that hangs

**Goal:** the exports check finishes on `md-03-bold-added` **every** time, and the cause is known.

- **What is known** (section 8): the check hangs in its own step after the PNG export, where it
  clicks the **Side by Side** tab and waits for a **picture pane**; a document result has none, so
  the wait can only end in its timeout. On some runs the page stops answering and the wait never
  ends. **It is intermittent**: the same check passed all **7,046** checks in Part F1
  (`review-shots/s10-f1.md` section 6) and hung on this pair in Part F2
  (`review-shots/s10-f2.md` section 7.3 and 8.1), on master as well.
- **What the part does:**
  1. **Measure the rate**: Part A's ten runs each (master and the branch) say how often it hangs.
  2. **Find the cause**: the check's step is `tools/browser-checks/exports.mjs:482-491` (the
     `screenBoxes` fallback that opens the `pages` or `side` tab and waits for
     `.pv__panes .pv__pane`). The part writes down **which** of the two it is: the site not
     answering after the tab click, or the check waiting for something a document result cannot
     have. A copy of the check may be made to find it, **and the copy is deleted** (as Part F2 did).
  3. **Fix it**, in the place the cause is: in the **site** if the page stops answering; in the
     **check** if it waits for a picture pane that a document result never has, in which case the
     check waits for the thing that **is** there (the document's own Side by Side view) and says so.
- **The rules (the owner's):** **the check is never weakened** (no assertion is removed, no check
  is dropped, the number of checks the pair runs does not go down) and **no wait is raised** (no
  timeout is lengthened to make it pass). If the cause cannot be found, **the part stops and tells
  the owner what was tried**, and the check stays as it is.

**Files touched:** `tools/browser-checks/exports.mjs` (only if the cause is in the check),
`apps/web/src/` (only if the cause is in the site), the plan, the SPEC and the report.

**Done when:** the exports check finishes on `md-03-bold-added` in **ten runs in a row**, with the
load written down; every other pair still passes (the whole check, all the pairs, 0 failed); the
cause is written down in the report in one sentence, with the file and the line it is in; the check
has no assertion fewer than before and no wait longer than before.

### Part E: the browsers and the phones

**Goal:** the site is tried in Firefox, in Safari and on real phones, and the phone times are
measured by the owner with a stopwatch.

- **The browsers.** Every check so far ran in Chromium. The gaps the ROADMAP names: the PDF
  reader in the worker (Stage 10 item 8.9), the reading of the scanned pages, the SVG drawing (the
  browser's own fonts, decision 153 (a)), and the five picture views' touch. **PROPOSED:** the
  browser checks take a `--browser` option (`chromium`, `firefox`, `webkit`), the way
  `tools/browser-checks/ocr-spike.mjs` already takes one, and a **subset** of the checks runs in
  all three: the walk (`walk.mjs`), the exports (`exports.mjs`), the switches (`switches.mjs`),
  the SVG site (`svg-site.mjs`), the reading (`ocr-site.mjs`) and the picture views
  (`picture-drag.mjs`, `slider-focus.mjs`). The result of each run is written down, **including the
  differences**, and nothing is "fixed" for a browser that is not the one the owner uses.
- **The phones.** The owner's own Android phone, with the stopwatch (section 2.3). The touch gaps:
  the **iOS long-press callout** on a picture pane (`-webkit-touch-callout`, ROADMAP Stage 11
  "Known issues, pictures"), and the **nested scroll** on a phone (a TXT result has a scroll box
  inside the scrolling page). **PROPOSED:** `-webkit-touch-callout: none` on the picture panes and
  a check that a phone's result page has **one** scroll, not two. An iPhone is needed for the
  callout; the owner's answer says whether one is available (question 9.5).
- **The figures are written down as they are.** The phone's browser and its version are named with
  every figure, and the figures are never promised on the site before they are measured.

**Files touched:** `tools/browser-checks/*.mjs` (the `--browser` option and the phone checks),
`apps/web/src/` (the CSS of the touch gaps, if the cause is there), the plan, the SPEC and the
report.

**Done when:** the subset of the checks runs in Firefox and in WebKit, and every difference is
written down; the owner's phone test is done, **each item timed twice**, with the phone and its
browser named; the five picture views work with a finger (drag and pinch) on the phone; the iOS
callout and the nested scroll are either fixed or written down as open.

### Part F: the keyboard, the screen reader and the colours

**Goal:** the whole site works with a keyboard alone and with a screen reader, and no change is
told by colour alone.

- **The keyboard.** Every control is reachable with Tab, in a sensible order, with a visible focus
  ring, and nothing traps the focus. The site already has the Keys hint, N and P and `/`, and
  every switch is a real checkbox (decision 172, Stage 8 Part G). The part walks the home screen
  and a result screen (a document, a picture and an SVG) with the keyboard alone and writes down
  every place where the focus is lost, is hidden or is not visible.
- **The screen reader.** The part reads the home screen, a result screen, the change list, the
  filters and the export menu with the owner's reader (question 9.4: **VoiceOver** on macOS or iOS
  is the recommended one, with **NVDA** on Windows if the owner has a Windows machine). What is
  checked: every control has a name, the summary is announced, the change list says what each
  change is, the progress and the "Unsure" markers are announced, and the live regions (the
  summary counts, the progress line, the hidden-changes line) do not interrupt what is being read.
- **The colours.** The rule of the project is that colour is never the only signal (CLAUDE.md, and
  the SPEC's section 2: "Red and green inside the document, yellow only in the counts"). The
  summary already names every count ("12 added", "4 removed", "2 modified") beside its dot, and
  the document view marks the old words with a **strike-through** and the new words with a
  **highlight**, which are shapes and not only colours. The part **proves** it and finds the
  places where it is not true (the picture views' boxes are colour-only, for instance: a change
  area in a picture is drawn with its colour and has no symbol inside it). **PROPOSED:** the
  picture views' boxes get a symbol (the same "+", "-", "~" the counts use) or a shape that tells
  them apart, so a colour-blind user can read a picture result. **The owner's call** (question 9.4).
- **The forced-colours mode.** The focus rings are drawn with `box-shadow`, which Windows
  forced-colours (high contrast) mode removes (ROADMAP Stage 11, "Known issue, forced-colours
  mode"). Part G fixes the rings; this part writes down every control that loses its ring.

**Files touched:** `apps/web/src/*.tsx` (the names, the roles, the live regions), the CSS (the
focus ring), `apps/web/src/*.test.tsx`, the plan, the SPEC and the report.

**Done when:** the whole site can be used with the keyboard alone, with nothing lost and nothing
hidden; the screen reader names every control and reads the summary, the change list and the
notices; no change is told by colour alone, or the place where it is gets a symbol; every control
that loses its focus ring in the forced-colours mode is listed.

### Part G: the polish: the mockup, the dark mode and the known gaps

**Goal:** the site looks like the mockup, the dark mode is finished, and the known issues of the
ROADMAP's Stage 11 are either fixed or written down.

- **The mockup** (`docs/mockup.jpg`): the home screen and the result screen are already built to
  it (the format cards are cut to the eight formats, the tagline is changed, and the one
  "Export Report" button holds every export; SPEC section 12). The part compares the **built
  site** with the mockup, side by side, and writes down every difference. **PROPOSED:** the
  differences that are worth fixing are the ones the owner names; nothing is redesigned.
- **The dark mode**: the toggle is there and every browser check runs its pair in dark. The part
  walks every screen in the dark mode (the home screen, the result screen, the change list, the
  four views of a document, the five views of a picture, the SVG source view, the page views, the
  export menu, the About and Privacy sections) and writes down every place where a colour is too
  dark, too light or not a colour of ours.
- **The known gaps of the ROADMAP's Stage 11** (each one: fixed, or written down as open):
  - **1 to 2 stray tiles at some fractional ratios** between two pictures' sizes: **not traced**
    (ROADMAP Stage 11, "Known issues, pictures"). The part traces it if it can, in one session;
    if it cannot, it stays a Known limit.
  - **the iOS long-press callout** (Part E);
  - **the nested scroll on a phone** (Part E);
  - **a crop shows only "Dimensions changed"** (decision 92): a user who cut part of a picture away
    sees no word about the cut. **PROPOSED:** the card's words say what was cut. **The owner's
    words are needed** (question 9.6).
  - **a warm colour grade under the cut-off shows "No differences found."**: a user may expect
    "colours changed". **PROPOSED:** the verdict under the cut-off names what was under it.
    **The owner's words are needed** (question 9.6).
  - **the forced-colours mode's focus rings** (Part F).
- **The friendly loading, empty and error screens** (ROADMAP Stage 11, Polish): the site has the
  progress line, the cancel, the clear messages of the SPEC's section 8 and the "Nothing matches"
  and "No changes match the filters" lines. The part walks **every** state the SPEC's section 8
  names and writes down the screen it gives, so the launch knows what a user sees.

**Files touched:** `apps/web/src/*.tsx`, the CSS, `packages/engine/src/model/messages.ts` (the
words), the tests, the plan, the SPEC and the report.

**Done when:** the built site and the mockup are compared side by side and every difference is
either fixed or written down as a choice; every screen is walked in the dark mode and every
colour that is wrong is fixed; each of the ROADMAP's known gaps is fixed or written down as open
with the reason; every state of the SPEC's section 8 has its screen written down.

### Part H: the preview link, the deploy and the check on every change in CI

**Goal:** every change is checked automatically and can be seen online, and the site is deployed
where the security header is really sent.

- **The check on every change in CI.** A GitHub Actions workflow on the remote that exists
  (`origin`, `github.com/riuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu/diffdoc`), running `npm run check` on
  every push and every pull request. **PROPOSED:** the **browser checks** and the **stress suite**
  run on a **schedule** (nightly) and not on every push, because they take about 20 minutes each
  (the stress suite's own figure) and the browser checks need Playwright's browser. The
  **answer key** runs on every change, as the hook runs it now. **The owner's call** (question
  9.2).
- **The preview link.** Every change (or every pull request) gets a link where the change can be
  seen. **PROPOSED:** the host's own preview (Netlify deploy previews), which needs the host of
  question 9.1. If the host has no previews, **PROPOSED:** a workflow that builds the site and
  publishes it under a path named after the branch, which is a second thing to keep working.
- **The deploy.** The site is deployed to the host, and **the security header is proved on the
  live site**: the Content-Security-Policy is sent as an HTTP header on every response, because a
  meta tag alone does not reach the comparison worker (decision 140). **A host that cannot send
  the header is not allowed.** The check `tools/browser-checks/csp-header.mjs` is run against the
  live site, not only against `vite preview`.
- **The release build** (Part A's checklist): the two fetched files are fetched, the build is made,
  and the release check says the four files are in it.
- **The content security policy in production**: the built site carries the policy as a meta tag
  and the host sends the same text as a header. The test `scripts/csp-header.test.mjs` (part of
  `npm run check`) says the two are the same; the live check says the host sends it.

**Files touched:** `.github/workflows/` (new), the deploy configuration for the host (new),
`docs/RELEASE_CHECKLIST.md`, `tools/browser-checks/README.md`, the plan, the SPEC and the report.

**Done when:** every push runs `npm run check` in CI and the run is green on the branch; every
change has a link where it can be seen; the site is deployed and **the live site's header is the
policy** (proved by the check against the live site); the deployed site compares a pair and makes
all four exports, and the reading of a scanned page works there.

### Part I: the launch

**Goal:** the site is online, a few people try it, the feedback is read, and it opens to everyone.

- **The launch message**: it leads with **the privacy promise** and the **all-in-one angle** (the
  ROADMAP's Stage 11, Launch). The part drafts it, **the owner approves the words**, and the
  message says only what is true: nothing is uploaded, everything happens on the user's own
  device, and DiffDoc compares PDF, Word, TXT, Markdown, PNG, JPG, WEBP and SVG in one place.
- **The beta**: a **private** beta with a few people the owner picks (question 9.3), with the
  privacy promise at the top. What is asked of them: the format they use it for, what they
  expected, what confused them, and whether they would use it again.
- **The feedback**: it is collected in one place (a document, a form, an email) and read. Every
  piece of feedback is either **done**, **a Known limit** (with a line on the site), or **not for
  V1** (with the reason). Nothing is lost.
- **The release, one last time**: the whole checklist of Part A, run on the day, with the results.
- **What is not in the launch**: nothing is promised that is not measured (the phone figures are
  not promised on the site; the picture times are the ones that were measured).

**Files touched:** the launch message (a new document), the feedback document, `docs/ROADMAP.md`
(Stage 11 done), `docs/SPEC.md` (the decisions of the parts), `docs/STAGE11_PLAN.md`, `CLAUDE.md`.

**Done when:** the site is online and the live site's header is the policy; the launch message is
the owner's and leads with the privacy promise; the beta's feedback is read and every piece of it
is answered in one of the three ways above; the whole release checklist has been run on the day,
with the results written down; the ROADMAP's Stage 11 says what was done.

---

## 5. Test files, and the checks that failed or were skipped in Stage 10

**No `expected.json` changes** (decisions 4, 7 and 195 (f)). Stage 11 rebuilds no pair and adds
none, unless a part's fix would change a result, and then the part stops and tells the owner.

| What | Where | Made or checked in |
| --- | --- | --- |
| The release checklist and its baseline | `docs/RELEASE_CHECKLIST.md`, `review-shots/s11-a.md` | A |
| The release check for the fetched files | `scripts/check-release.mjs` | A |
| The Known limits groups and the one limits line | `packages/engine/src/model/messages.ts`, `apps/web/src/Home.tsx` | B |
| The About and Privacy sections | `apps/web/src/Home.tsx`, `apps/web/src/App.tsx` | C |
| The exports check on `md-03-bold-added`, ten times | `tools/browser-checks/exports.mjs` | A (the rate), D (the fix) |
| The browser runs (Firefox, WebKit) and the phone runs | `tools/browser-checks/*.mjs` | E |
| The CI workflow | `.github/workflows/` | H |

### 5.1 Every check that failed, hung or was skipped in Stage 10, and what will be done

| # | What | Where it is written down | What Stage 11 does |
| --- | --- | --- | --- |
| 1 | **The exports check hangs on `md-03-bold-added`** after the PNG export, when it clicks Side by Side and waits for a picture pane a document result never has. **Intermittent**: 7,046 checks all passed in Part F1; the pair hangs in Part F2, on master too | `review-shots/s10-f2.md` section 7.3 and 8.1 | **Part D**: the rate is measured (Part A), the cause is found, the fix is in the site or in the check. **The check is never weakened and no wait is raised** |
| 2 | **The stress suite's browser run had one FAIL** (552 cases; the Node run's 515 cases had none). The cause was pdf.js's first load (about 75 MiB), not the file | `review-shots/s10-c4.md` section 1 and section 4 item 1; fixed by decision 190 (g) | **Part A**: the stress suite runs in both modes again, with the seed printed, and the result is in the baseline. A FAIL is written down as a FAIL, with the case kept |
| 3 | **The after-Cancel memory reading varies**: 152, 148 and 162 MB against the 161 to 162 MB bound, and 175 MB on one run of an earlier series (exit 1) | `review-shots/s10-e2.md` section 9 item 3; `review-shots/s10-e1.md` section 8 item 2 | **Part A**: the reading is run, with the forced collection's number and the unforced one both written down. **If it fails once, it is run again.** The bound is never raised and the check is never skipped |
| 4 | **The SVG site check's screenshot step failed on master** in Part D2 (the picture area's box is "not enabled" when it is clicked) | `review-shots/s10-d2.md` section 6 and section 7 item 3 | **Part A**: the check runs and its result is in the baseline. Part E2's own run says the whole check is **151 ok, 0 failed**, so this is **PROPOSED as closed**; Part A confirms it |
| 5 | **`tools/browser-checks/pdf-pages.mjs` could not run at all** until Part E1 gave the check its own harness page | `review-shots/s10-e1.md` section 8 item 6; fixed by decision 192 (f) | **Part A**: the check runs, and the after-Cancel reading is in the baseline (item 3) |
| 6 | **The slow pairs are not in `npm run eval`**: `md-06` and `md-07` are in `scored-slow.json`, and `img-22` with them | `answer-key/scored-slow.json` | **Part A**: `npm run eval:slow` is a line of the checklist, and it passes before a release |
| 7 | **The browser safety check does not cover the Markdown pairs**: the memory of a stopped Markdown reading is 714 MiB, over the line of a small refusal | decision 189 (e); `tools/browser-checks/markdown-limit.mjs` measures it | **Part A**: `markdown-limit.mjs` is a line of the checklist, next to the safety check. The gap is written down, not hidden |
| 8 | **The worst allowed Markdown file** (256 levels deep, about 10 MB) does not finish inside the 120 s of the Node time limit; the owner decides the fix | decision 187 (e); `review-shots/s10-c1b.md` section 7 | **The question for the owner** (9.7): the 1 MB size limit and the 60 s reading limit now bound what a user can reach, so the options are to leave it as a Known limit or to look for a cheap count. **Part A** writes down what the site's own limits do today |
| 9 | **The build only warns** when the report's font or the reading model is missing, and the build check does not look for either | `apps/web/vite.config.ts`, `scripts/check-build.mjs` | **Part A** (the release check, §2.2) and **Part H** (the release build). A release without the two files ships a site whose reading and report do not work |
| 10 | **The top bar's Privacy link goes nowhere** (`#privacy`, no such section) | `apps/web/src/App.tsx:102` | **Part C**: the Privacy page is built |
| 11 | **The Known limits section is 23 lines**, about 46 lines of text on a phone (2,151 px) | `review-shots/s10-f2.md` section 3.3 and section 8 item 2 | **Part B**: the grouping (section 6) and the owner's answer |
| 12 | **The limits line reads badly** and puts "text up to 10 MB" next to the separate Markdown line | `packages/engine/src/model/messages.ts:381-383` | **Part B**: the one line (section 7) and the owner's answer |
| 13 | **The picture over 120 megapixels is refused with the unsafe message**, which blames the user's own photo | `packages/engine/src/readers/raster/size.ts:21` | **Part B**: the message, if the owner approves it (question 9.6) |
| 14 | **The 4,000 px cap's price is not said anywhere in the Known limits** (the A0 pair's proof is a change of about 2% of the page's width) | `review-shots/s10-e2.md` section 9 item 2 | **Part B**: one line, if the owner approves it (question 9.6) |
| 15 | **The machine's speed changes by a factor of two between sessions**, so the numbers of two reports are not comparable | decision 191 (e); `review-shots/s10-d2.md` section 7 item 5 | **Every part**: the load is written next to every number, and a before and an after are measured in the same session |
| 16 | **The four photographs of Part F1 are the 1920-pixel thumbnails** (Wikimedia refused the originals with "429 Too Many Requests" on 2026-11-19) | `review-shots/s10-f1.md` section 7 item 3 | **Nothing to do**: the pictures are checked against the SHA-1 in `answer-key/CREDITS.md` and the answer key's width is 1920 anyway. Fetching the originals again is the owner's call and changes nothing |

---

## 6. The Known limits section: how to group it

**The owner's review of 2026-11-20.** The section is **23 lines** (the 14 of the reading of scanned
pages from Stage 7 and the nine of Part F2), of which **14 are about scanned pages**. On a phone
it is about **46 lines of text** over **2,151 px** (on a desktop of 1400 px, 1,417 px). It is a
wall of text, and the project's rule is that the UI stays simple. **The rules the grouping keeps:
no line is lost and none is written twice; every number still comes from `LIMITS`; the lines stay
information, never a change, never counted and never on a result screen.**

The four groups the 23 lines fall into:

| The group | The lines | How many |
| --- | --- | --- |
| **Scanned pages** | the 14 of Stage 7 (English only; a page with text and a picture; a text layer that is not read again; a scan inside a Word file; handwriting; the quality of the scan; the letters that look alike; spacing; a paragraph split or joined; "Unsure"; a word read on one side only; the 50-page limit; the download of the engine and the model; one page at a time) **and** "Reading a scanned page on a phone is slow…" | 15 |
| **Pictures** | the false areas after a save; the small real change the slider finds; the many small areas after a move of a different sharpness | 3 |
| **Files and sizes** | the limits line; the Markdown limit; the UTF-8 reading; the 1 KB = 1,000 bytes line | 4 |
| **Word** | "DiffDoc does not show where the lines and pages fall in a Word file." | 1 |

### Option A: four short headings, each one openable (PROPOSED: the recommendation)

```
Known limits

▸ Scanned pages
▸ Pictures
▸ Files and sizes
▸ Word
```

Each heading is a native `<details>`/`<summary>`, so it works with the keyboard and with a screen
reader, and it opens to show the lines under it. **The phone shows four lines instead of about
46**, and every one of the 23 lines is one click away. **No line is lost and none is written
twice.**

### Option B: the same four headings, always open

```
Known limits

Scanned pages
  • Scanned pages are read in English only. …
  • A page with both text and a picture is not read. …
  …

Pictures
  • A picture that was saved again can show areas …

Files and sizes
  • Files over the limits are not compared: …

Word
  • DiffDoc does not show where the lines and pages fall in a Word file.
```

The section is as tall as it is today (1,417 px on a desktop, 2,151 px on a phone), but it reads as
four short lists instead of one wall. **Nothing is hidden**, which is its own kind of honesty: a
user sees everything without clicking.

### Option C: a short list on the home screen, the whole list on the About page

The home page keeps **four lines** (the four groups, each naming how many things are under it, with
a link), and the About page carries the whole grouped list, always open. The home page gets
short; the About page becomes a real page. **This is Option A plus Option B**, and it is the only
one that makes the home page short **and** keeps everything visible in one place.

### The recommendation

**Option A.** It is the only one of the three that makes the phone short, which is what the owner
named as the problem, and it needs no second page. A user who wants to know "does DiffDoc read
handwriting?" opens **Scanned pages** and reads the answer; a user who never opens anything sees
four short headings and knows there are limits. It is also the smallest change: the headings are
four new words and a `<details>` around each group, and the model holds the groups so the numbers
still come from `LIMITS`.

**Option C** is the one to choose if the owner would rather the home page carried almost nothing:
it is Option A with the lines also on the About page, and the cost is a second place where the
same lines live (and the rule "no line written twice" then has to mean "no line written twice on
the same page").

**Option B** is the one to choose if the owner thinks a hidden limit is a hidden fault. It costs
nothing but the height, and the height is the thing the owner complained about.

---

## 7. The limits line: one line that holds every limit

**The problem.** The line today reads:

> Files over the limits are not compared: a file up to 50 MB, a PDF or Word file up to 300 pages, a
> picture up to 50 megapixels, text up to 10 MB and SVG up to 10 MB.

and the next line says:

> Markdown files are compared up to 1 MB.

So the section says "text up to 10 MB" and then says Markdown is 1 MB, with nothing to say which
one a Markdown file gets, and the list runs the rule and its exception in the wrong order.

### Proposal (PROPOSED; the owner's answer picks the wording)

> **Files over the limits are not compared: any file up to 50 MB, a PDF or Word file up to 300
> pages, a picture up to 50 megapixels, a plain text file up to 10 MB and an SVG file up to 10 MB.
> Markdown files are compared up to 1 MB.**

- **One line** (one bullet, two sentences), and **every number comes from `LIMITS`**:
  `anyFileBytes` (50 MB), `documentPages` (300), `imageMegapixels` (50), `textBytes` (10 MB),
  `svgBytes` (10 MB), `mdBytes` (1 MB).
- **The owner's sentence is kept word for word**: "Markdown files are compared up to 1 MB."
- **"a plain text file"** instead of "text file": that is what stops the line contradicting the
  Markdown sentence, because a Markdown file is not a plain text file in the reader's sense.
- **The separate Markdown line goes away** (it becomes the second sentence of this one), so the
  section has **22 lines** instead of 23, and the number in the SPEC (decision 164's last sentence)
  changes with it (section 12).

### The alternative (PROPOSED)

> **Files over the limits are not compared: any file up to 50 MB, a PDF or Word file up to 300
> pages, a picture up to 50 megapixels, a plain text file up to 10 MB (Markdown up to 1 MB) and an
> SVG file up to 10 MB.**

One sentence, the owner's words not kept, and the Markdown limit sits in its place in the list.
Shorter, and the order is the order of the formats.

### What the line does not carry, and why

- **The 120 megapixel ceiling** (a picture over it is refused before a pixel is decoded): it is a
  different kind of limit from the others (a refusal, not a comparison), and the line would get
  long. **PROPOSED:** the **message** says it instead (question 9.6), and the line stays short.
- **The SVG's own limits** (100,000 elements and 256 levels of nesting) and the **phone warning**
  (about 100 pages or 25 megapixels): they are the limits of one format and of one kind of device.
  They are not in the line today either, and **this plan does not add them**. If the owner wants
  them, they are a separate line (question 9.6).
- **The Markdown reading limit of 60 seconds**: it is a time, not a size, and the site says it when
  it happens ("This Markdown file is too complex for DiffDoc to read, so DiffDoc stopped.",
  decision 188 (c)).

---

## 8. The exports check that hangs

**What is known.**

- **It hangs in the check's own step after the PNG export**: the check clicks the **Side by Side**
  tab and waits for a **picture pane** (`tools/browser-checks/exports.mjs:482-491`, the
  `screenBoxes` fallback that opens the `pages` or `side` tab and waits for
  `.pv__panes .pv__pane`). A **document** result has no picture pane, so that wait can only end in
  its 60-second timeout; **on some runs the page stops answering and the wait never ends**
  (`review-shots/s10-f2.md` section 8.1).
- **It is intermittent, not always.** Part F1's run of the same check passed **all 7,046 checks**
  (`review-shots/s10-f1.md` section 6). Part F2's run passed 14 pairs (**6,594 checks**) and hung
  on `md-03-bold-added` (`review-shots/s10-f2.md` section 7.3). On **master** (`41f7823`) the same
  pair hangs in the same step, in a different mode and a different run, so it is **pre-existing**
  and not from Stage 10.
- **The page itself is not stuck in a loop**: a probe that opens the same pair and clicks the same
  tab says the page is alive and the view is drawn. The check's own PNG export of that pair is
  small and good (1,600 x 393 px, 48 KB), so the hang is not in the export.
- **Nothing was changed** in the check (the copy used to pin it down was deleted).

**What Part D does:** the rate (Part A's ten runs each), the cause (the site or the check), and the
fix, with the rules: **the check is never weakened and no wait is raised**. If the cause is in the
site, the site is fixed. If the cause is that the check waits for something a document result
cannot have, the check waits for the thing that **is** there (the document's own Side by Side
view) and the check's assertions stay exactly as many as they are.

---

## 9. Questions for the owner

Each question has the options and the recommendation. The answers become section 10, and the parts
start after they are in.

### 9.1 The host for the deploy

The site must be deployed where **the Content-Security-Policy is sent as an HTTP header on every
response**, because a meta tag alone does not reach the comparison worker (decision 140). **A host
that cannot send the header is not allowed.** The file `apps/web/public/_headers` is already in
Netlify's format.

1. **Netlify** (**recommended**): the `_headers` file is already in its format, and it has deploy
   previews (the preview link of Part H comes free).
2. **Cloudflare Pages**: it also reads `_headers`, and it is very fast; the previews exist too, but
   the setup is a little more work.
3. **GitHub Pages**: it **cannot** send the header, so it is **not allowed** by decision 140.
4. **Another host** the owner already has.

**What the answer needs:** which host, and whether an account exists for it.

### 9.2 The check on every change in CI

1. **`npm run check` on every push and every pull request, and the browser checks and the stress
   suite on a nightly schedule** (**recommended**): the fast check on every change, the slow ones
   where there is time for them. The answer key runs on every change, as the hook runs it now.
2. **Everything on every change**: the slowest and the strictest, but every push waits about an
   hour and the browser checks need Playwright's browser in CI.
3. **Only the answer key on every change**: the fastest, and the least.

### 9.3 The beta

1. **A private beta with a few people the owner picks** (**recommended**): the feedback is read
   and the fixes land before the site opens to everyone.
2. **A public beta**: more feedback, and the fixes land after some users have seen the rough edges.
3. **No beta**: open to everyone at once.

### 9.4 The keyboard, the screen reader and the colours

1. **The screen reader: VoiceOver (the owner's own Mac or iPhone), with a keyboard-only pass, and
   the picture views' boxes given a symbol** (**recommended**): one reader, done properly, and the
   one place where colour really is the only signal gets a shape as well.
2. **VoiceOver and NVDA** (if the owner has a Windows machine): more readers, more time.
3. **The keyboard and the colours only, no screen reader**: the least, and the ROADMAP's item 11.3
   is not covered.

### 9.5 The phones

1. **The owner's own Android phone for the stopwatch test, plus an iPhone for the iOS callout if
   one is available** (**recommended**): the stopwatch test is what the files name (section 2.3),
   and the iPhone is the only way to check the long-press callout.
2. **The Android phone only**: the stopwatch test, and the iOS callout stays an open item.
3. **An Android phone and an iPhone, both for the stopwatch test**: more figures, and the target
   for a phone is not in any file anyway.

### 9.6 The wording that is missing (Part B and Part G)

Four small pieces of wording, each with a proposal. The owner can approve each one, change it or
leave it out.

1. **The 120 megapixel refusal** (**recommended**): a picture over 120 MP is refused with "This
   file couldn't be opened safely, so DiffDoc stopped.", which blames the user's own photo. The
   proposal, in the pattern of the size messages of the SPEC's section 8:
   > **This picture is 200 megapixels. DiffDoc opens pictures up to 120 megapixels.**
2. **The 4,000 px cap** (**recommended**, one line in the Known limits): the A0 pair's proof is a
   change of about 2% of the page's width, and a smaller one on a page that size may be missed at
   the cap. The proposal:
   > A very large PDF page is drawn smaller, so a change smaller than about 2% of its width may not
   > show.
3. **The crop that says only "Dimensions changed"** (decision 92): the proposal is a card's words
   that say what was cut. The exact words are the owner's.
4. **The warm colour grade under the cut-off that says "No differences found."**: the proposal is a
   verdict under the cut-off that names what was under it. The exact words are the owner's.

### 9.7 The worst allowed Markdown file

Decision 187 (e) says the worst **allowed** file (256 levels deep, about 10 MB) does not finish
inside the 120 s of the Node time limit, and that the owner decides the fix. The 1 MB size limit
and the 60 s reading limit of decision 188 now bound what a **user** can reach, so the file a user
cannot reach any more.

1. **Leave it as a Known limit** (**recommended**): the limits of decisions 187 and 188 already
   stop it, and one line of the Known limits says the Markdown limit. **The SPEC's sentence is
   reworded to say that the limits settle it**, and no new work is started.
2. **Look for a cheap count before the parser**, as the SVG's element count does (decision 189
   (c)): real work, and it would remove the last open item of Stage 10's Part C.

### 9.8 The Known limits section (section 6) and the limits line (section 7)

1. **Option A (the four openable headings)** and **the proposal of section 7** (**recommended**).
2. **Option B** (the four headings, always open) and the proposal of section 7.
3. **Option C** (a short list on the home page, the whole list on the About page) and the proposal
   of section 7.
4. **Option A and the alternative wording** of section 7 (one sentence, with "Markdown up to 1 MB"
   in the list).

### 9.9 The launch message

1. **The part drafts it and the owner approves the words** (**recommended**): the ROADMAP says the
   message leads with the privacy promise and the all-in-one angle, and those are the owner's
   words to own.
2. **The owner writes it alone**: no draft to react to.

---

## 10. Decisions (the owner's answers, to be written here)

**Empty until the owner answers section 9.** Each answer is written here as it is given, with its
date, and the parts that depend on it are named. (Stage 10's answers are in
`docs/STAGE10_PLAN.md` section 6, in the same way.)

1. **The Known limits section.** (question 9.8)
2. **The limits line.** (question 9.8)
3. **The host for the deploy.** (question 9.1)
4. **The check on every change in CI.** (question 9.2)
5. **The beta.** (question 9.3)
6. **The keyboard, the screen reader and the colours.** (question 9.4)
7. **The phones.** (question 9.5)
8. **The wording that is missing.** (question 9.6)
9. **The worst allowed Markdown file.** (question 9.7)
10. **The launch message.** (question 9.9)

---

## 11. Known limits expected

- The privacy proof covers the formats and the exports the check runs; a format or an export that
  is not in the check is not proved by it.
- The stress suite is run by hand before a release; it is not part of `npm run check`.
- The browser checks and the stress suite run in CI on a schedule, not on every change (unless the
  owner chooses otherwise, question 9.2), so a push is not proved by the slow checks.
- The picture times are the ones that were measured (a 12 MP pair about 4 to 5 s on the site, a
  50 MP pair about 18 to 28 s); the phone figures are the ones the owner's stopwatch gives, and
  they are not promised on the site before they are measured.
- The slider's floor stays at 0.05; how far below it the slider should go is in no file.
- The plain-region rule still decides a big region's label, so an edit over a smooth region can
  still read as Area added or Area removed (decision 117).
- The false areas of G2 stay, and a recolour to a colour of the same brightness is still missed at
  the default sensitivity. The small real edit missed at the default stays missed. The moved
  pictures of a different sharpness still show many small areas. All three are said on the site.
- The 50-megapixel picture pair still holds about 1 GB in the browser (the owner's acceptance of
  2026-11-16).
- A PDF's pages are drawn at 150 dpi for the picture comparison, and a page bigger than 4,000 px is
  drawn smaller.
- The Word layout is not shown, and the files above the V1 limits are not compared; both are said
  on the site.
- The Firefox, Safari and phone runs cover a **subset** of the checks; a browser that is not run
  is not proved by them.
- The 1 to 2 stray tiles at some fractional ratios are not traced, unless Part G traces them.
- The keyboard and the screen reader pass is one reader (or two), not every reader.
- The worst allowed Markdown file does not finish inside the Node time limit, unless the owner
  chooses the fix (question 9.7).

---

## 12. The SPEC lines to be reworded, for the owner's approval

**No SPEC decision is written by this plan**: each part writes its own decision when it is built,
as Stages 8, 9 and 10 did. These are the lines that have to change with the answers, and they
are written **only after** the owner has approved them.

### 12.1 Decision 164's last sentence (the number of the lines)

Today (after decision 195 (e)):

> The known limits are a list of plain lines (**23 lines** at this decision); the numbers in them
> come from `LIMITS` (locked decision 5). They are information, never a change, never counted and
> never on a result screen.

**PROPOSED** (if the grouping of section 6 and the one line of section 7 are approved; the number
depends on the answers):

> The known limits are a list of groups of plain lines (**N lines in M groups** at this decision);
> the numbers in them come from `LIMITS` (locked decision 5). They are information, never a
> change, never counted and never on a result screen.

Why: the number of lines changes with the answers, and the sentence must be true when it is read
(the same kind of number as the "14 lines" it replaced). **The exact number is written when the
part is built.**

### 12.2 The ROADMAP's Stage 11 section

When the stage is done, the ROADMAP's Stage 11 gets a **Done (date)** block, as Stage 10's does:
what each part did, the owner's answers of section 10, the figures of the phone test and the
browsers, and what was **not** finished.

### 12.3 The CLAUDE.md's "Current stage"

It says what is done and what is next, in the way Stage 10's does: the parts that are built, the
answer key's count, and the next part.

---

**What Stage 11 hands on.** Nothing: it is the last stage of V1. What it leaves is the **launch**
itself (Part I), the **Known limits** as they then stand, and the **feedback** of the beta.
