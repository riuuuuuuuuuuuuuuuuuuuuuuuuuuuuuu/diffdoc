# Stage 8 plan: make the results smart and easy to move through

**State (2026-11-15): Part B, Part C1, Part C2 and Part C3 are on master (`40874e0`); Part D1 is built on
branch `claude/s8-part-d1` (report `review-shots/s8d1.md`): the switches on the screen, with the hidden line
(SPEC decision 171). Part D2 is built on branch `claude/s8-part-d2` (report `review-shots/s8d2.md`): the
progress line and Cancel for a comparison again, and the image slider's hidden line (SPEC decision 172).
Part E is built on branch `claude/s8-part-e` (report `review-shots/s8e.md`): the filters (SPEC decision 173), the row of a repeated swap (174) and Raw Changes (175). Part F is built on branch `claude/s8-part-f` (report `review-shots/s8f.md`): Text View (SPEC decision 176) and the search (177), with the fix that keeps a swap card's place in the views. Part G is built on branch `claude/s8-part-g` (report `review-shots/s8g.md`): the `/` key, the four open fixes, every view jumping and the walk check (SPEC decision 178). Stage 8 is done (SPEC decision 179, 2026-11-15).** The plan was written on branch `claude/s8-plan` from master (`57cd131`). The owner answered the design questions on
2026-11-14; the answers are section 6, and the report of the plan is `review-shots/s8-plan.md`.

This plan follows `docs/ROADMAP.md` Stage 8 and the SPEC. Where it changes a SPEC rule, the
owner decided it (section 6) and the part that builds it writes the SPEC decision (167 and on).
Anything the ROADMAP scope does not settle and this plan would add is listed as "open, to the
owner", never as scope. Stage 8 does not take the work of Stage 9 (exports), Stage 10 (speed,
privacy, safety, the Stage 10 polish list) or Stage 11 (About page, browsers and phones,
screen reader pass, mockup polish).

---

## 1. What already exists

Checked in the code on 2026-11-14. None of it is rebuilt.

| Stage 8 item | What exists | Where |
| --- | --- | --- |
| Text View tab | Not built. Document tabs are Side by Side and Redline | `apps/web/src/Result.tsx:35` |
| Raw Changes tab | Not built | none |
| Tabs of the other results | PDF: Side by Side, Redline, Pages, Overlay, Slider, Fade, Flicker. Images: the five picture views. SVG: Source and the five picture views | `Result.tsx:37`, `:45`, `:50` |
| Clear labels | Every SPEC section 3 label is a typed card; the list adds a line for Style, Formatting, move amounts, Metadata fields; markers as words | `packages/engine/src/model/catalogue.ts`, `model/change.ts`, `Result.tsx:59-95`, `:143` |
| Groups (engine) | A move and its Style changed; a table row moved and changed; an SVG element moved and changed; all Metadata changed; a PDF page size | `compare/text.ts:752`, `:796`; `compare/tables.ts:163`; `compare/svg.ts:621`; `compare/picture.ts:53`; `compare/pageImages.ts:222` |
| Groups (list) | Any group is one row with a count that opens and closes; Previous and Next open it | `Result.tsx:460-520` (`listRows`, `ChangeGroup`), SPEC decision 128 (c) |
| Repeated-replacement group | Not built | none |
| Filters by type and content | Not built. Every card has `type` and `contentType`; `summarize()` counts whatever list it is given | `model/change.ts:113-117`, `model/result.ts:58` |
| Ignore spacing, capitals, punctuation | In the engine: the options drop the change at compare time; scored by `text-04` and `text-05`. No switch on screen: the site always passes `{}` | `compare/options.ts:9-30`, `compare/words.ts`, `compare/text.ts`; `apps/web/src/Home.tsx:197`, `:230` |
| Significance | Every text-bearing card is Major or Minor (Minor: only spacing, capitals and punctuation differ, all three together); Formatting changed and Metadata changed are Minor | `compare/options.ts:43`, `compare/text.ts:558`, `:655`, `compare/picture.ts:53` |
| Ignore formatting-only | Not built | none |
| Ignore tiny pixel noise | The sensitivity slider, image files only, regrouped in the worker without decoding again | `Result.tsx:182-201`, `worker/handler.ts:258`, decisions 112, 113, 115 |
| Search | Not built | none |
| Click to jump | Built, also into PDF pages and the SVG source view | `Result.tsx:609-647`, decisions 148, 154 |
| Previous and Next | Built | `Result.tsx:787-800` |
| Keyboard | N and P (not while typing or with Ctrl, Alt, Cmd); arrows, Home, End in the tab row; "Keys: P previous, N next" | `Result.tsx:649-671`, decision 15 |
| Synced scrolling | Side by Side and the SVG source view are one grid of rows (both sides scroll as one); picture views share one zoom and pan; PDF pages one page pair at a time | `Result.tsx:324`, `SvgSourceView.tsx`, `PictureView.tsx`, `PagePicker.tsx` |
| Known issue, slider focus | The slider is drawn in two places, so it is a new element when the result switches between them | `Result.tsx:764`, `:773` |
| Known issue, labels at Low | G2 scratch pairs, not in the answer key | `review-shots/g2.md` |

---

## 2. Scope

**In Stage 8:**
- Text View and Raw Changes tabs for PDF, Word, TXT and MD (decision 1).
- The repeated-replacement group in the engine, and its row in the list (decisions 2, 3).
- Filters by type and by content (decision 4).
- The ignore switches on document and SVG results (only those that apply to the format), and the image slider as the pixel-noise control,
  with the "hidden" line (decisions 5 to 8).
- Search over the changes and the document text (decision 9).
- Navigation: `/` and Esc, jumps in the new views, the 100-change walk (decision 10).
- The slider focus fix (decision 11).
- Twelve new answer-key pairs (section 5).

**Not in Stage 8:** the exports (Stage 9; EXP-7 will read the same filter state); the change-marker
strip (NAV-9, Nice) and a custom ignore list (NAV-10, Nice); the type labels at Low (moved to
Stage 10, decision 11); Firefox, Safari and phones (Stage 11); speed of long lists beyond what the
100-change walk needs (PERF-3 is Stage 10).

---

## 3. Risks

- **Text View against Redline.** Today Side by Side and Redline already show plain wording (no
  heading sizes, no bold; decision 36), so a Text View "with no formatting" is close to Redline.
  What makes it its own view is in decision 1; Part F starts by showing the owner one screenshot
  of each before building further.
- **Re-compare cost.** A switch re-runs the comparison from the files the worker already read.
  For a 300-page Word pair the compare is about 6 s (ROADMAP Stage 10), so a switch can take
  seconds; the screen shows the progress line and keeps the old result until the new one arrives.
  The "hidden by X" counts need one extra compare per switch that is on (decision 7). Measured
  in Part C.
- **Memory of kept files.** Keeping the read documents in the worker for the switches holds them
  until the next comparison or New Comparison (the image slider already keeps its difference map).
  PRV-6: released when the result closes. Measured in Part C on the 300-page pairs.
- **Punctuation between digits.** `normalizeText` drops every `\p{P}` today, so with the switch on
  "1.5" and "15" are the same. Decision 6 changes that; `text-04`, `text-05` and every scored pair
  must stay at 0 / 0.
- **Search in long documents.** Highlighting every hit in a 300-page view; matches are counted in
  the worker-built view rows, and only the visible rows are marked.

---

## 4. Parts

Rules for every part (owner, 2026-11-14): each part is its own branch from the last accepted
one, its own commits through the pre-commit hook, its own report in `review-shots/`. It runs
`npm run check` and the browser checks for what it touched, runs the sync command, and stops.
No part starts the next. New pairs go into `FOR_LATER` in `scripts/eval.mjs` until the part that
builds their feature scores them; that part moves them to `answer-key/scored.json`. The check
passes at every commit without bending anything. No existing `expected.json` changes.

### Part B: the slider focus fix and the answer-key pairs

**Goal:** the known issue closed, and every pair the stage needs exists before the features.

- Draw the sensitivity slider in one place that stays mounted whether the result has changes or
  not; a web test moves it on `img-04` from 0 to 29 cards and back, and focus stays on it.
- Move the "type labels at Low" issue to the ROADMAP's Stage 10 engine weaknesses.
- Check every new pair id is free (checked 2026-11-14: `text-07` to `text-13`, `md-04`,
  `docx-20`, `docx-21`, `pdf-33`, `img-35` are free) and make the pairs of section 5 in
  `tools/answer-key/generate.py`, each in `FOR_LATER` with the part that scores it.
- Add the two optional `expected.json` fields to `answer-key/README.md` and to `scripts/eval.mjs`:
  `group` on an expected card (cards that must share one group get the same name; a pair with no
  `group` field is scored exactly as before) and the new option `ignoreFormatting`.

**Files touched:** `apps/web/src/Result.tsx`, `Result.test.tsx`, `tools/answer-key/generate.py`,
`answer-key/`, `scripts/eval.mjs`, `docs/ROADMAP.md`.

**Done when:** the focus test passes, the pairs exist and are listed in `FOR_LATER`, `npm run
check` is at 117 scored, 0 missed and 0 false alarms.

### Part C: the engine

**Goal:** the engine side of every switch and of the new group.

- **Repeated-replacement group** (decision 2): a last pass in `compare.ts` over the cards.
- **`ignoreFormatting`** (decision 5): Formatting changed cards are not reported.
- **Spacing, capitals, punctuation** already exist in the engine (`compare/options.ts:9-30`);
  Part C checks each reaches every text-bearing comparer (body, headers and footers, table cells,
  SVG text, scanned text) and fixes any that does not, with a test each.
- **Punctuation between digits** (decision 6): `normalizeText` keeps a `.` or `,` that sits
  between two digits.
- **Pixel noise** is the slider's `sensitivity` (decision 8): nothing new in the engine; Part C
  scores `img-35` at the default.
- **Re-compare from kept files** (decision 7): the worker keeps the read documents after a
  document comparison and answers a "recompare with these options" request without reading or
  OCR again, the way `onRegroup` does for pictures (`compare.ts:56`, `worker/handler.ts:258`);
  it also answers with the per-switch hidden counts. Released on the next comparison, on Cancel
  and on New Comparison (PRV-6). Time and memory measured on the 300-page Word and PDF pairs.

**Files touched:** `compare.ts`, `compare/options.ts`, the comparers named above,
`worker/handler.ts`, `worker/protocol.ts`, `worker/client.ts`, engine tests,
`answer-key/scored.json`, `scripts/eval.mjs`.

**Done when:** `text-07`, `text-08`, `text-09`, `text-10`, `text-11`, `text-12`, `text-13`,
`md-04`, `docx-20`, `docx-21`, `pdf-33` and `img-35` are scored at 0 / 0, every other scored pair
still is, and the re-compare is measured.

### Part D: the switches on screen and the "hidden" line

**Goal:** the user can turn noise off, and always sees what a switch hid.

**Part D1 is done** (branch `claude/s8-part-d1`, report `review-shots/s8d1.md`, SPEC decision 171): the
Ignore row, the comparison again from the kept files, the hidden line and the keyboard. **Part D2 is
done** (branch `claude/s8-part-d2`, report `review-shots/s8d2.md`, SPEC decision 172): the progress line
and Cancel for a comparison again, the image slider's hidden line (decision 8) and the browser check
(`tools/browser-checks/switches.mjs`).

- The Ignore row under "Changes" (decision 12), with only the switches that apply to the format
  (decision 5): TXT and PDF spacing, capitals, punctuation; MD and Word those three and
  formatting-only; SVG capitals and punctuation, acting only on its Text changed cards (its
  picture areas are never counted); images the slider.
- Every switch off at the start of every comparison.
- A switch on stays visibly on, and the line "3 changes hidden by Ignore capitals · Show them"
  shows, one entry per switch that is on, with its count; "Show them" turns those switches off.
  A switch that hides nothing says "Ignore capitals hides nothing here." For images the line
  compares against the default cut-off (decision 8).
- The summary follows the switches and the slider (decision 4).
- **An empty list with something hidden is not "no differences"** (SPEC decision 172 (i)): no tick and
  no "No differences found.", but "No changes shown at this sensitivity." (an image) or "No changes
  shown with these switches on." (a document or an SVG). The tick and the verdict are shown only when
  nothing is hidden.
- One web test for an SVG result's switches: they show, and they change only its Text changed
  cards.

**Files touched:** `apps/web/src/Result.tsx`, `App.tsx`, `Home.tsx`, `comparer.ts`, `styles.css`,
`model/messages.ts`, web tests, a browser check.

**Done when:** on `text-10` and `text-12` the real edit is still in the list with the switch on,
the hidden line names the switch and its count, every switch is off on a new comparison, and the
web tests (the SVG one too) and browser check pass.

### Part E: filters and Raw Changes

**Goal:** a long list cut down to what the user wants, and a plain table of it.

- The three type toggles and the Content menu (decision 4).
- The summary at the top never changes with a filter; the list, "Change N of M", Previous, Next
  and Raw Changes follow it; "Showing 12 of 40 changes · Show all" whenever a filter is on;
  filters reset for every new comparison.
- The repeated-replacement group row (decision 3), with the markers of any card inside it.
- The Raw Changes tab (decision 1) for PDF, Word, TXT, MD.

**Files touched:** `apps/web/src/Result.tsx` (or a new `ChangeFilters.tsx` and `RawChanges.tsx`),
`styles.css`, `model/messages.ts`, web tests, a browser check.

**Done when:** on `text-07` every filter combination gives the right list and Raw Changes rows,
the summary does not move, the group rows of `text-08`, `docx-20` and `pdf-33` show and open, and
the tests pass.

### Part F: Text View and search

**Goal:** the plain wording, and finding anything in it or in the changes.

- Start: one screenshot of Text View against Redline on `docx-20` to the owner (risk in section 3).
- The Text View tab (decision 1) for PDF, Word, TXT, MD.
- The search box (decision 9) on every result, with Enter, Shift+Enter and Esc.

**Files touched:** `apps/web/src/Result.tsx` (or new `TextView.tsx` and `Search.tsx`), the view
builders in `packages/engine/src/view/` if Text View needs its own rows, `styles.css`, tests.

**Done when:** a search for "Q1" on `text-08` finds the twelve changes and every place in the
text, a search inside a Page added card's text finds it (`pdf-03`), Text View jumps to every
change of `text-07`, and the tests pass.

### Part G: navigation, the 100-change walk, the stage done

**Goal:** a file with 100 changes is easy to work through, and the stage is signed off.

- `/` to the search box, Esc out of it; the "Keys" hint names them. N, P and `/` never fire
  while the cursor is in a text box; a web test types "n" and "p" into the search and checks
  nothing jumps (decision 10).
- Every view, the new ones too, jumps to the current change and keeps it when the tab changes.
- A browser check walks all 100 changes of `text-07` with N in every document view, with a
  filter on and a switch on, and on one pair of each format.
- The docs: SPEC decisions, ROADMAP Stage 8 done, this state line, CLAUDE.md.
- `npm run eval:slow` passes.

**Done when:** the ROADMAP's "done when" holds: the 100-change file is walked end to end in
every view, and no switch hides a real change by accident (`text-10`, `text-12`, `text-13`,
`img-35` at 0 / 0 with their switches, and the hidden line on screen for each).

**Model for each part:** chosen by the owner when the part starts.

---

## 5. New answer-key pairs

Made in Part B by `tools/answer-key/generate.py`; each waits in `FOR_LATER` until the part named
scores it. None of the existing `expected.json` files changes; `group` and `ignoreFormatting`
are new optional fields used only by these pairs.

| Pair | Files | Expected | Scored in |
| --- | --- | --- | --- |
| `text-07-hundred-changes` | A TXT pair with 100 changes of every kind (added, removed, changed, moved) | The 100 cards; the file the Stage 8 "done when" is walked on | C |
| `text-08-repeated-swap` | "Q4" became "Q1" in twelve places, nothing else | Twelve Text changed cards sharing one `group` | C |
| `docx-20-repeated-swap` | The same swap in the body, a table cell and the header | The Text changed, Table row changed and Header changed cards, all sharing one `group` (decision 2) | C |
| `pdf-33-repeated-swap` | The same swap across three pages | Each card, sharing one group | C |
| `text-11-lookalike-swaps` | "Q4" to "Q1" in some places, "q4" to "Q1" and "Q4" to "Q2" in others | Only the exact "Q4" to "Q1" cards share a group | C |
| `text-09-punctuation-only` | Only punctuation differs | Nothing, with `ignorePunctuation` (leave-alone) | C |
| `md-04-formatting-only` | Only bold and italic differ | Nothing, with `ignoreFormatting` (leave-alone) | C |
| `docx-21-formatting-only` | Only font, size, colour differ | Nothing, with `ignoreFormatting` (leave-alone) | C |
| `text-10-spacing-and-real-edit` | Spacing noise in many lines, one real word change | The one Text changed, with `ignoreSpacing` on | C |
| `text-12-capitals-and-real-edit` | Capitals differ in many lines, one real word change | The one Text changed, with `ignoreCapitals` on | C |
| `text-13-punctuation-between-digits` | "1.5" to "15", "1,000" to "1000", and plain punctuation noise | The two digit changes, with `ignorePunctuation` on | C |
| `img-35-noise-and-small-edit` | A JPEG saved again (noise everywhere) with one small real edit | One Area changed at the default cut-off (`options: {}`) | C |

Every switch has a pair with a real change that must still be found (`text-10`, `text-12`,
`text-13`, `img-35`) and the new switch has leave-alone pairs (`md-04`, `docx-21`).

---

## 6. Decisions (approved 2026-11-14)

The owner answered the questions on 2026-11-14; the answers are as written here.

1. **Text View and Raw Changes: documents only** (PDF, Word, TXT, MD, as VIEW-3, VIEW-4 and SPEC
   decision 63 say). Images and SVG keep the tabs they have. **Text View:** one column of the new
   file's plain wording, no formatting, changed words marked as in Redline, page or line numbers
   kept. **Raw Changes:** a plain table, one row per change: symbol and type, label, location,
   content type, old value, new value, markers; it shows exactly the changes the filters and
   switches leave, in list order; a row click jumps to the change.
   *Open, to the owner at the start of Part F:* how a wholly removed paragraph shows in Text View
   (recommended: one struck line "− removed: old line 12" in its place, so its card can be jumped
   to), and whether tables, headers and footers are in it (recommended: table rows as lines of
   cells, headers and footers left out, pictures left out).
2. **What is a repeated change:** two or more Modified text cards whose whole change is the same
   words removed and the same words added (exact, case-sensitive, spacing evened out). Every
   text-bearing card: Text, Heading, List item, Header and Footer changed, Table row changed
   cells, SVG Text changed, scanned pages. A card already in a group keeps that group. Set in the
   engine, so the Stage 9 exports carry it. The summary still counts every card.
3. **The group row:** like the Metadata rows (decision 128 (c)): "~ Text changed · 12 places",
   the swap in words ("Q4" → "Q1"), the first location; it opens and closes; Previous, Next, N
   and P walk every place and open it; a click on the closed row jumps to the first place. **If
   any card in the group is marked "Read from a scan" or "Unsure", the closed row shows that
   marker too**, so it is never hidden inside a closed group.
4. **Filters:** three toggles "+ Added", "− Removed", "~ Modified" (all on) and a "Content" menu
   of checkboxes listing only the content types this result has, each with its count. **The
   summary at the top always shows the full totals and never changes with a filter.** The list,
   "Change N of M", Previous, Next and Raw Changes follow the filters, and "Showing 12 of 40
   changes · Show all" shows whenever a filter is on. The document views still draw every mark;
   the current change is only ever one that is shown. Filters reset to all on for every new
   comparison. **The summary does follow the switches and the image slider**, because a switch
   changes what was compared, as the slider does today (decision 113). This rewords NAV-8 and
   SPEC section 4 ("Filters do change the numbers"); Part E writes the SPEC decision.
5. **The switches:** Ignore spacing, Ignore capitals, Ignore punctuation, Ignore formatting-only
   **all off at the start of every comparison**. Only the switches that make sense for the
   format are shown: **TXT and PDF** show Ignore spacing, capitals and punctuation; **MD and
   Word** show those three plus formatting-only. PDF has no formatting switch: it never reports
   Formatting changed (SPEC decision 74), and a PDF font or size change is Page layout changed
   (decision 147 (h)), so the switch would always hide nothing. **SVG** shows Ignore capitals
   and Ignore punctuation, and they act only on SVG Text changed cards (the picture areas are
   never counted). **SVG has no Ignore spacing switch** (the owner's change of 2026-11-15, SPEC
   decision 172 (f)): its reader already makes the runs of whitespace in a text one space, so the
   switch would always hide nothing. Formatting-only drops
   Formatting changed cards only; Style changed stays (it is Major). The new engine option is
   `ignoreFormatting`; the existing names stay (`ignoreSpacing`, `ignoreCapitals`,
   `ignorePunctuation`). The switch is called **"Ignore formatting"** on the screen.
6. **Punctuation between digits is never ignored:** "1.5" against "15" and "1,000" against
   "1000" are still changes with Ignore punctuation on (the same idea as the OCR dot and comma
   rule).
7. **How a switch works: re-compare from kept files.** Turning a switch on re-runs the comparison
   in the worker from the files it already read (no reading again, no OCR again), exactly as the
   answer key scores `text-04` and `text-05`. **No switch hides a real change by accident:**
   while any switch is on it stays visibly on in the row, and the line "3 changes hidden by
   Ignore capitals · Show them" shows, naming each switch and its count; a switch that hides
   nothing says so. A switch that is on is never tucked away.
8. **Pixel noise is the slider.** No separate switch. The Ignore row of an image result holds the
   existing slider, labelled "Ignore tiny pixel noise". `img-35` is scored at the default cut-off,
   and the browser check proves the edit is found at the default and hidden only by moving the
   slider to Low, with the hidden line saying so; the hidden line compares against the default.
   No new pixel switch for PDF pages, Word pictures or SVG (decisions 101 and 103 stand).
9. **Search:** one box above the change list, on every result. Plain text, not case-sensitive, no
   patterns. It finds changes whose label, location, old or new value, words, cells, property or
   element name match, and places in the document text of both files, including a Page added
   card's page text (SPEC 3.5), Word headers and footers, scanned-page text and the SVG source.
   It shows "3 changes · 7 places in the text"; the list shows only the matching changes (the
   summary untouched); matches are highlighted in the open view; Enter and Shift+Enter go to the
   next and previous place; Esc clears it.
10. **Navigation:** N and P stay. `/` puts the cursor in the search box and Esc leaves and clears
    it; the Keys hint names them. **N, P and `/` never fire while the cursor is in a text box**
    (the search box or any input), so typing "n" or "p" in the search never jumps; a web test
    for that. Text View and Raw Changes jump to the current change and keep it across tabs.
    Side by Side, the SVG source and the picture views are already in step; the new views are one
    column.
11. **The known issues:** the slider focus is fixed in Stage 8 (Part B). The type labels at Low
    move to the ROADMAP's Stage 10 engine weaknesses: they are the picture engine's plain-region
    rule (decision 117) on scratch pairs not in the answer key.
12. **Placement:** in the change-list column, under "Changes": the search box, the type toggles
    and Content menu, the Ignore row, then the list. The same order above the list on a phone.
    Nothing is added to the header or the tab row.
13. **Pairs:** the twelve of section 5; no existing `expected.json` changes; the new fields are
    optional and only the new pairs use them; each id checked free before use.
14. **Parts:** six, B to G, with the rules at the top of section 4.

---

## 7. Known limits expected

- Grouping is by the exact same whole change only: "Q4" to "Q1" and "q4" to "Q1" are two groups.
  A card that has the swap among other edits is not grouped with the plain swaps, but two cards
  with exactly the same whole change (the swap and the same other edit) are grouped together.
- A card that is already in a group (a move and its style change) is not also in a swap group.
- The search is plain text: no patterns, no whole-word option, not across a page break inside a
  PDF paragraph that the reader did not join.
- A switch takes as long as a compare (seconds on a 300-page pair) because it compares again.
- A switch on a 300-page Word file re-compares in about the time of the first comparison, plus one
  comparison per switch that is on for the hidden counts (Part C3 measured 20 to 54 s in Node). Part D2
  shows progress and Cancel for a re-compare; Stage 10 makes it faster.
- An older re-compare runs to its end in the worker: a newer one, or Cancel, only stops waiting for its
  answer (which is never used), so its time is still spent.
- While a comparison again runs, the switches on screen are the ones of the result still on screen
  (SPEC decision 172 (b)); the request that is running is named in the progress line.
- The image slider's hidden line says how many changes the cut-off hides, against the default one
  (SPEC decision 172 (g)); the count is the engine's, and the screen never counts.
- The filters do not hide marks in the document views; only the list, the counts under it, the
  stepping and Raw Changes follow them.
- Pixel noise on PDF pages, Word pictures and SVG drawings has no control; only image files have
  the slider.
- A font or size change in a PDF is Page layout changed (decision 147 h) and no switch hides it.
- Checked in Chromium only, as every stage before (Firefox, Safari and phones are Stage 11).
