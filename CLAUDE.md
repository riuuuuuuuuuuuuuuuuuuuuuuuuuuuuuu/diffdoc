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

**Stage 9 (exports) is under way: Parts B, C and D are done (branches `claude/s9-part-b`, `claude/s9-part-c` and `claude/s9-part-d`; Parts B and C are in master, Part D is not merged).** Stage 8 is done (2026-11-15, SPEC decision 179): 129 pairs scored at 0 / 0, `npm run eval:slow` passes.

**Stage 9 Part D is done (branch `claude/s9-part-d`, report `review-shots/s9d.md`, SPEC decision 182, plan decisions 6, 10, 11 and 14 (e)): the PNG export.** One picture of the old and the new with the changes marked: the old and the new side by side with the numbered boxes as on screen and a key under them (the symbol, the label and the location of each change) for an image or an SVG, the page pairs of the changes the text views cannot show for a PDF, and the changed places side by side (the old words struck in red, the new words highlighted in green) for TXT, MD and Word, drawn by our own code. The "Left out" block is at the top, and the cut-off line ("and 24 more changes: see the PDF or HTML export") is at the top and at the foot when the picture is too tall. A picture inside it is at most 4,000 px on its longer side and the whole PNG at most 16 megapixels. The layout is plain data (`apps/web/src/export/pngLayout.ts`), so a test can say what the picture would draw; the drawing runs in a worker on an OffscreenCanvas (`export/pngWorker.ts`). Measured worst cases: text-07 0.5 s, 300 text pages 0.9 s, 200 areas 0.5 s, 300 changed pages 1.8 s; the 50-megapixel pair peaks at 1,139 MiB, over the 1 GB line of decision 10 (the result on screen already holds 987 MiB before the export, so the line is crossed by the comparison and not by the export; accepted by the owner on 2026-11-16, and written in the ROADMAP's Stage 10). Web test `export/pngLayout.test.ts`; browser check `tools/browser-checks/exports.mjs` (1,979 checks, 0 failed). Part E (the PDF report) is not started.

**Stage 9 Part C is done (branch `claude/s9-part-c`, report `review-shots/s9c.md`, SPEC decision 181, plan decisions 5, 10, 11 and 15): the HTML export.** One self-contained file (`apps/web/src/export/html.ts`) holds the "Left out" block at the top, the summary, the change list (a group as an open `details` row, an area with its crops) and one view per format: Side by Side for TXT, MD, Word and a PDF's text, the old and new pictures with numbered boxes for an image, the Source rows and the two drawings for an SVG, the changed pages' picture pairs for a PDF. Every change in the list is a plain `#` link to its place in the view. The file can run nothing: the policy inside it (`default-src 'none'; img-src data:; style-src 'unsafe-inline'`), no script at all, one escape function for every piece of file text and file name, and every picture re-drawn by the browser as PNG data. A PDF's page pictures are at most 1,200 px on their longer side and one file holds at most 50 of them (the first 50 changed pages in list order); the pages left out keep their changes in the list, with their location, and the "Left out" block says how many are without a picture (plan decision 15). Measured worst cases: text-07 0.2 s, 300 text pages 0.4 s, 200 areas 0.4 s, 300 changed pages 17.2 s (28.81 MB, 685 MiB peak). Web tests `HtmlExport.test.tsx`, `PagePictures.test.tsx`; browser check `tools/browser-checks/exports.mjs` (1,814 checks, 0 failed).

**Stage 9 Part B is done (branch `claude/s9-part-b`, report `review-shots/s9b.md`, SPEC decision 180): the export model, the JSON export and the Export Report button.** One export model (`apps/web/src/export/model.ts`) is made from the result on screen and the screen's own state: the list order, the filters, the search, the switches with their hidden counts and the slider; every export is drawn from it, so they cannot disagree. The JSON export is the model as it is (EXP-1); the "Export Report" button is at the right of the result head, with "Processed on your device" under it, and opens the exports that are built. The ten golden JSON files in `apps/web/src/export/golden/` are **accepted by the owner (2026-11-16)** and protected like an `expected.json`. Parts E (the PDF report) and F are not started.

**Stage 8 Part G is done (branch `claude/s8-part-g`, report `review-shots/s8g.md`, SPEC decisions 178 and 179): navigation, the open fixes, the walk and the stage done.** `/` puts the cursor in the search box and Esc clears it and leaves it; the Keys hint names P, N and /; N, P and / never fire in any input or with Ctrl, Alt or Cmd. Previous, Next, N, P, "Change N of M" and Raw Changes all follow the order the list shows (a group's cards together). When the filters hide everything only the safety line has "Show all". A current change the search or a filter hides comes back when it is shown again, unless the user picked or stepped meanwhile. A spacing change is visible: changed spaces are drawn as "·", "→", "↵" in the change colours, and a line whose only change is spacing has the tag "Spacing changed" (`words.tsx`, `MESSAGES.spacingChanged`, `spacingWords`). Raw Changes scrolls to the current row; on one column the list scrolls inside its own box so a jump keeps the page on the change. Cards, Text View lines and Side by Side and Redline rows are memo components, redrawn only when they change. Web tests `Keys.test.tsx`, `OpenFixes.test.tsx`, `Views.test.tsx`; browser check `tools/browser-checks/walk.mjs` (450 checks: text-07's 100 changes in four views, with a filter and a switch, one pair of each format, and the "done when" proof).

**Stage 8 Part F is done (branch `claude/s8-part-f`, report `review-shots/s8f.md`, SPEC decisions 176 and 177): Text View and the search.** A document result has **Text View** after Redline (TXT, MD, Word: Side by Side, Redline, Text View, Raw Changes; PDF adds the five page tabs, five tabs to a row): one column of the new file's plain wording in monospace, changed words marked as in Redline, line or page numbers in the gutter; what only the old file has is one struck line with its first words ("− removed (old line 12): The silver tower…"), a moved paragraph's old place says "moved to line 30: …"; table rows are lines of cells, headers and footers are lines, pictures are left out (`apps/web/src/TextView.tsx`). The **search box** sits above the filters on every result with a change list (`apps/web/src/search.ts`, `SearchBox` in `Result.tsx`): plain text, not case-sensitive; it finds changes (label, location, values, detail text, a Page added card by its page's text) and places in the text of both files (headers, footers, SVG source), says "3 changes · 7 places in the text", the list follows search and filters, the summary never moves; places are outlined in blue (never yellow); Enter and Shift+Enter walk them, Esc clears; "Nothing matches “xyz” · Clear" with no tick. Part F0 fixed `compare/repeated.ts`: a swap card's copy now keeps its view place (the docx-20 gap); no card changed (`tools/dump-cards.mjs` before/after). Web tests `TextView.test.tsx`, `Search.test.tsx`; browser check `tools/browser-checks/text-view-search.mjs`. Part G is built (see above).

**Stage 8 Part E is done (branch `claude/s8-part-e`, report `review-shots/s8e.md`, SPEC decisions 173 to 175): the filters, the row of a repeated swap, and Raw Changes.** In the change-list column, under "Changes" and above the Ignore row: three toggles "+ Added", "− Removed", "~ Modified" (buttons with `aria-pressed`) and a "Content" menu listing only the content types the result has, with counts. **The summary never follows a filter** (NAV-8 and SPEC section 4 reworded); the list, "Change N of M", Previous, Next, N and P do, and "Showing 12 of 40 changes · Show all" shows while a filter is on. When the filters hide every change the list says "No changes match the filters · Show all" (no tick, never "No differences found."). A hidden current change moves to the nearest shown one. Filters start all on per comparison, stay across a comparison again, and a content type that leaves keeps its setting. Cards sharing a swap group are one row ("Text changed · 12 places", or each label in list order when they differ, the swap "“Q4” → “Q1”", the first place); a click on the closed row jumps to the first place; markers of any card inside show on the row; with filters, one card left is a plain card. A document result (PDF, Word, TXT, MD) has a **Raw Changes** tab after Redline: a real table, one row per change in list order, following the filters and switches; a row click or Enter jumps to the change and goes back to the view the user was on; on a phone it scrolls inside its own box. The wording is in `MESSAGES.contentFilter`, `contentCount`, `showingChanges`, `showAll`, `noChangesMatchFilters`, `groupPlaces` and `swapWords`. Web tests: `apps/web/src/Filters.test.tsx`, `GroupRow.test.tsx`, `RawChanges.test.tsx`; browser check `tools/browser-checks/filters.mjs`. Part F (Text View and search) is not built.

**Stage 8 Part D2 is done (branch `claude/s8-part-d2`, report `review-shots/s8d2.md`, SPEC decision 172): the progress line and Cancel for a comparison again, and the image slider's hidden line.** While the files are compared again, a line sits above the Ignore row in the change-list column: "Comparing again with Ignore spacing on…", a Cancel button, and "The result is not updated yet." It names what was asked for, so a click is never silent. **The switches always show the state of the result on screen** and change only when the new result comes, with the list, the summary and the hidden line. Fast clicks add up (the request is the result's state plus every change asked for since) and only the latest answer is used; a click on the same switch while it is pending takes that change back out of the request, and if nothing is left asked it is the same as Cancel. Cancel of a comparison again stops the waiting only: the kept files stay, the switches still work and the result on screen stays (SPEC decision 170 (e)). The image slider's hidden line ("N changes hidden at this sensitivity · Show them") shows below the default cut-off, and "Show them" puts the slider back to the default; the count is the engine's, sent by the worker with the regrouped result (`worker/protocol.ts`, `worker/client.ts`, `worker/handler.ts`), and the screen never counts. **An empty list with something hidden is not "no differences":** no tick and no "No differences found.", but "No changes shown at this sensitivity." (an image) or "No changes shown with these switches on." (a document or an SVG); the tick and the verdict are shown only when nothing is hidden. Two small fixes to Part D1: an SVG has no Ignore spacing switch (it would always hide nothing) and the formatting switch is called "Ignore formatting" on the screen (the engine option is still `ignoreFormatting`). The wording is in `MESSAGES.comparingAgain`, `MESSAGES.resultNotUpdated`, `MESSAGES.hiddenAtSensitivity`, `MESSAGES.noChangesAtSensitivity` and `MESSAGES.noChangesWithSwitches` (`model/messages.ts`). The web tests are in `apps/web/src/IgnoreRow.test.tsx` and `apps/web/src/Result.test.tsx`; the browser check is `tools/browser-checks/switches.mjs` (text-10, text-12, text-04, an SVG pair and img-35, on a desktop and a phone, in light and dark). Part E (the filters and Raw Changes) is not built.

**Stage 8 Part D1 is done (branch `claude/s8-part-d1`, report `review-shots/s8d1.md`, SPEC decision 171): the switches on the screen.** The Ignore row sits in the change-list column, under "Changes" and above the list (`apps/web/src/Result.tsx`, `IgnoreRow`): TXT and PDF show Ignore spacing, Ignore capitals and Ignore punctuation, MD and Word those three and Ignore formatting-only, SVG the three text switches, and a picture keeps the slider as it was. Every switch is off at the start of every comparison (the switches belong to one result, so a new result drops them). Turning a switch on or off asks the worker to compare the same files again from what it kept (SPEC decision 170); the screen never reads a file, and the result shown stays until the new one comes. The summary follows the switches. Under the row, one line for each switch that is on: "9 changes hidden by Ignore spacing · Show them", and "Show them" turns that switch off; a switch that hides nothing says "Ignore capitals hides nothing here." The counts are the engine's hidden counts; the screen never counts. Each switch is a real checkbox (Tab reaches it, Space turns it), and the switches stay mounted while the comparison again runs, so the focus never jumps. The wording is in `MESSAGES.switchName`, `MESSAGES.hiddenChanges` and `MESSAGES.switchHidesNothing` (`model/messages.ts`). The web tests are in `apps/web/src/IgnoreRow.test.tsx`. Part D2 is built (see above); it changes the SVG switches and the name of the formatting switch.

**Stage 8 Part C3 is done (branch `claude/s8-part-c3`, report `review-shots/s8c3.md`, SPEC decision 170): the comparison again from the kept files.** After a document or SVG comparison the worker keeps both files as read (`compare.ts`, `onRecompare`), and a `recompare` request (`worker/protocol.ts`, `worker/handler.ts`, `ComparisonWorker.recompare` in `worker/client.ts`) compares them again with other options: nothing is read again, no scanned page is read again, and a Word picture or PDF page pair already decoded or drawn is not decoded or drawn again. The answer is exactly a fresh comparison with those options, and carries the hidden counts (for each switch that is on: change cards with only that switch off, less change cards with the options as given). Only the latest answer is used. The kept files are released on the next comparison, on Cancel of a first comparison and on New Comparison (PRV-6); Cancel of a re-compare only stops waiting for it and keeps the files, so the switches still work. A hidden count is never below 0. The first comparison's result did not change for any scored pair. Part D1 (the switches on screen) and Part D2 (the progress line and Cancel, and the image slider's hidden line) are built.

**Stage 8 Part C2 is done (branch `claude/s8-part-c2`, plan `docs/STAGE8_PLAN.md`, report `review-shots/s8c2.md`, SPEC decisions 168 and 169): the switches are in the engine.** The new engine option is `ignoreFormatting` (`compare/options.ts`): with it on no Formatting changed card is reported, and a Style changed card stays (it is Major). **A dot or a comma between two digits is never ignored**: with Ignore punctuation on, "1.5" against "15" and "1,000" against "1000" are still changes, and they are Major, because the same normalising decides what is Minor. The mark counts in the card's words too, so "1.5" against "1,5" marks the "." gone and the "," new. The spacing, capitals and punctuation switches reach every text-bearing comparer: the body of a document (`compare/text.ts`), the headers and the footers (`compare/headers.ts`), the cells of a table (`compare/tables.ts`), the text of an SVG (`compare/svg.ts`) and the text of a scanned page (`compare/text.ts`, the read words are the page's text); one test each is in `compare/switches.test.ts`. The answer key's seven pairs for the switches (`text-09`, `text-10`, `text-12`, `text-13`, `md-04`, `docx-21` and `img-35`) are scored, so 129 pairs are scored and every one of them is at 0 / 0; no `expected.json` changed and no old pair's cards or significance changed. Part C3 (the re-compare from the kept files) and Part D (the switches on screen) are not built: the site still always passes `{}`.

**Stage 7 is done (branch `claude/s7-part-f`, plan `docs/STAGE7_PLAN.md`, report `review-shots/s7f.md`, SPEC decisions 155 to 163): the site reads scanned pages. A Stage 7 polish (branch `claude/s7-polish`, report `review-shots/s7-polish.md`, SPEC decisions 164 to 166) has three small fixes: the About section's heading is "Known limits" and its two internal notes (Firefox and Safari, phones) are off the site and in the ROADMAP's Stage 10; after a refusal of the whole pair the Compare Files button is off until a file is removed or changed; and the lines of a scanned page are grouped by the words and not by the gap, so a sentence the reading broke over two lines is one paragraph (a digital page is unchanged). No `expected.json` changed and every pair is still at 0 / 0. All five parts are built. Part F (the last) added the 50-scanned-page limit, checked before any page is drawn or read, with the wording the owner approved ("This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages."), so a refused file never asks for the reading engine's files; the answer key's new pair `pdf-28-too-many-scanned-pages` (51 scanned pages) is scored; the temporary notice of decision 83 is gone from the engine as well as from the site (the answer key's `pdf-15` changes by removing that one notice, and no other `expected.json` changed); and the known limits of reading scanned pages are on the site's About section (`#about`), in plain words, through `MESSAGES.knownLimits`. Part E (branch `claude/s7-part-e`, report `review-shots/s7e.md`, SPEC decisions 155 to 158) is what the user sees for a scan. The markers of a card are shown as words ("Read from a scan", "Unsure"), in the change list and in the views, and a card marked "Unsure" says why in one short line. Before the scanned pages are read, the site says how long the reading may take ("Reading 4 scanned pages may take about 1 minute."), from the measured 13.5 s a scanned page (Part B), and the progress line counts the pages ("Reading pages: 2 of 7"). Cancel always works. The temporary notice about pages without text is gone from the screen and from the engine (Part F). For the count to be known before the reading starts, **the count is found by a quick pass**: each page of each file is asked whether it has text of its own, and nothing else (no drawing, no fingerprint); then the pages are read as they always were (a page with no text of its own is read from a picture of itself, in the page worker, at 300 dpi in grey, and the pool's one engine reads the pictures one at a time, decision 9), so the reading overlaps the reading of the pages. **The bar follows the reading**: the quick pass takes 0.05 of it, each scanned page read moves it by an equal share up to 0.95, and the bar is never past the half while the first scanned page is being read. Part D (the reading mistakes, the markers, the look-alike rule) and step C2b (the reading in the browser) are built too. Part B is done and accepted (report `review-shots/s7b.md`, branch `claude/s7-part-b`): the OCR engine in the browser (the spike). The owner's decisions of 2026-11-11 (plan decision 14): Part B is accepted; the 50-scanned-page limit stays; before the reading starts the site tells the user how long it may take (a measured seconds-per-page figure), the progress line counts the pages and Cancel always works (Part E's work, built); and `wasm-feature-detect` is pinned to 1.9.0 with an npm override, because 1.10.0 uses `import.source`, a syntax error in Node 22 that stops `npm run eval` from reading the scans. Stage 6 is done (report `review-shots/s6k2.md`, branch `claude/s6-part-k`, SPEC decision 154): SVG on the site. Stage 6 made the eyes reusable: PDF pages as pictures with their own views (Part F), Word pictures (Part G), Word structural layout (Part H), SVG cleaning and reading (Part I), SVG inside the file (Part J) and SVG drawn as a picture (Part K1). Part K was split by the owner into **K1** (the engine and the drawing) and **K2** (the views, the source view and SVG on the site), and both are built. An SVG result has six tabs: **Source** first, then the five picture views (Side by Side, Overlay, Slider, Fade, Flicker). The source view is the two files' cleaned elements, one per line, with the changed ones marked (the old value struck through in red, the new value highlighted in green; the attribute that changed is marked on its own). The count comes from the source comparison (SPEC 3.9); the picture areas are a view onto it, never counted, and the picture view says in plain words whether the two look identical. A card opens the source view on the element it names. **SVG leaves `NOT_BUILT_YET`:** the temporary message, the table and its test are gone, and `compareWithUnfinishedReaders` with them (every format the front desk accepts has a reader now, so `compareFiles` is the one way in). The browser check of the site is `tools/browser-checks/svg-site.mjs`: it puts every SVG pair of the answer key through the built site. K1 (SPEC decision 153) drew the cleaned text of each side in an `<img>` from a blob URL (never the user's file), at the size decision 8 sets with the owner's reading: **the longer side at most 4,000 px and at least 512 px**, so 400 x 300 is drawn at 512 x 384; **both sides are drawn at the old file's canvas**, so a change of the canvas size is a change in the file and not in the picture; white is behind the transparent parts. The areas are in the **file's own units** (the viewBox's units), are **never counted**, and the plain-words line ("These look identical." or "N areas look different.") is a MESSAGES entry in the engine (`MESSAGES.svgLooksIdentical`, `MESSAGES.svgAreasDiffer`). A side that cannot be drawn leaves the source cards alone and says "This picture couldn't be drawn.". The answer key runs in Node, where there is no `<img>`, so it draws with **sharp** (`readers/svg/draw.node.ts`) and checks the areas by box overlap and grid position, never by exact pixels (decision 139). The cleaner drops an element that can only draw what it references (`image`, `use`, `feImage`) **whole** when its reference points outside the file (this changes decision 151 (a)). The picture areas of `svg-01` to `svg-04` are scored, `svg-05`'s picture side stays unscored (OQ-14), and `unsafe-10` and `unsafe-12` are scored (`unsafe-12`'s expected.json is the one that changed: the canvas size is a change in the file). Before it: Stage 6 Part J is built (report `review-shots/s6j.md`, branch `claude/s6-part-j`, SPEC decision 152): SVG inside the file. The two cleaned element trees are compared element by element and the cards of SPEC 3.9 are written: Element added, removed, changed and moved, and Text changed. The elements are matched by id, then by their exact content, then by their place in the file, and last by how alike they are (never two elements of a different tag); the two leftover steps pair only elements that are the same element (alike, meaning at least half of the attributes of the element with fewer attributes named the same and holding the same value, the place attributes and the transform left out, or with a different own text), so two unrelated elements of the same tag are one removed and one added; **the plan puts path before content, but the built order matches exact content before path, because an element inserted before an unchanged sibling would otherwise give a false Element changed plus a wrong Element added** (the owner's approved reading, in decision 152 (b) and in the report's "unsure" section). An Element changed card names every property that differs, and the properties of an element are its attributes and its style declarations read as one list, so `fill="red"` against `style="fill:red"` is not a change (decision 138) and the order the attributes are written in is not a change. An Element moved card is either a move on the canvas ("cx=300 cy=80" to "cx=300 cy=160") or a move in the file ("child 2 of g#logo" to "child 4 of g#logo"); a move and a change of the same element are two cards in one group. A whole group is one card and its children are not listed again. The elements are compared by their local name and the namespace declarations are never compared, so a change of prefix alone is not a change. The root `svg` is compared like any other element, at "svg". The work grows with the number of elements and not with its square (hash maps and a longest increasing run, never a table over all the pairs), a gap of more than 200 unmatched children is not paired by similarity, and the cancel signal is checked between every element and every level; two files of 100,000 elements are read in about 1.9 s each and compared in about 1.5 s. The source side of `svg-01` to `svg-05` and the two new pairs `svg-06-reformatted` and `svg-07-style-vs-attribute` are scored. The plan is
`docs/STAGE5_PLAN.md`; its decisions are `docs/SPEC.md` "Stage 5 decisions" 89
to 130. Part F is split: F1 (done) is the picture view's first half, F2 (done) is the other five views. Done so far: the PNG, JPEG and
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
"Stage 5 decisions", "Stage 6 decisions" and "Stage 7 decisions" (131 to 163 so far).

**No format is temporary any more.** All eight formats are on the site, so the
table of formats not built yet (`NOT_BUILT_YET`), the temporary message
(`MESSAGES.notBuiltYet`) and its test are gone (Stage 6 Part K2, decision 154),
and with them `compareWithUnfinishedReaders`: every format the front desk
accepts has a reader now, so `compareFiles` is the one way in.

**Part R is done (report `review-shots/real-photos.md`, branch
`claude/real-photos`): six real photographs with spot-the-difference edits in
the answer key.** The pictures of the answer key were mostly drawn shapes;
these six are real photographs (a street, a room, a kitchen table, a landscape,
a shop sign, a market stall), all CC0 files from Wikimedia Commons, credited
in `answer-key/CREDITS.md` and fetched by
`tools/answer-key/fetch-real-photos.py`, which checks the SHA-1 of every
download against the one Commons lists. The edits are made by code in
`tools/answer-key/generate.py`: a recoloured object, a removed object, a
copied object, text taken off a sign, three edits in one picture and one
picture saved again with nothing changed. The engine finds all of them
(0 missed, 0 false alarms) and the labels follow the plain-region rule of
SPEC 3.8 (decision 117), so an edit on a textured surface reads as Area
changed, not Area added. The engine was not touched.

## Locked V1 decisions (ROADMAP.md, Stage 1)

1. Moved content is Modified, labelled "Moved", old and new positions linked.
   Never an add plus a remove.
2. Only the 8 formats below. The mockup's extra format cards are cut.
3. The mockup's "Text View" and "Raw Changes" tabs are V1 views.
4. OCR is English only. The language is a setting, not hard-wired.
5. Limits, all in one settings file, checked before comparing: any file
   50 MB; PDF and Word 300 pages; OCR 50 scanned pages; images 50 megapixels
   (larger compared at reduced size, with a notice) and at most 120 megapixels
   (above that the file is refused before a pixel is decoded); TXT and MD 10 MB;
   SVG 10 MB, at most 100,000 elements in one file and at most 256 levels of
   nesting; phone warning above about 100 pages or 25 megapixels.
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
- `answer-key/`: the 119 test pairs of the answer key, 83 find-it, 22 leave-alone and 14 safety. **79 of them trace to a row of SPEC section 10** (the 49 of Stage 1 and 30 added later that answer a row of it); the other 40 are in no section 10 row. The pairs added after Stage 1 are: unsafe-06, docx-09, docx-10, unsafe-07, pdf-real-01 and pdf-real-02 added in Stage 4, and img-13 to img-25, unsafe-08, unsafe-09, img-real-01, img-real-02 and img-26 to img-28 added in Stage 5, and pdf-12, pdf-13, pdf-14, pdf-15, pdf-21, pdf-23, pdf-24 and pdf-25 added in Stage 6 Part C2, and pdf-16 to pdf-19 and pdf-22 added in Stage 6 Part D, and pdf-20 added in Stage 6 Part E, and docx-11 to docx-14 added in Stage 6 Part G, and docx-15 to docx-19 added in Stage 6 Part H, and unsafe-10 to unsafe-13 added in Stage 6 Part I, and svg-06 and svg-07 added in Stage 6 Part J, and unsafe-10 and unsafe-12 scored in Stage 6 Part K1, and img-29 to img-34 added in Part R: six real photographs with spot-the-difference edits, CC0 photos from Wikimedia Commons, credited in answer-key/CREDITS.md, and text-06-paragraph-moved-and-edited and svg-08-moved-and-changed added in the audit fix of 2026-11-10: a paragraph that moves and is edited, and an SVG element that moves and changes, and pdf-26, pdf-27, pdf-29, pdf-30 and pdf-32 added in Stage 7 Part C, and pdf-28 added in Stage 7 Part F: 51 scanned pages, the refusal, and text-07, text-08, text-11, docx-20 and pdf-33 scored in Stage 8 Part C1: the repeated-replacement group, and text-09, text-10, text-12, text-13, md-04, docx-21 and img-35 scored in Stage 8 Part C2: the switches). 129 pairs are scored. Format in its README.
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
