# DiffDoc: the master roadmap

## What DiffDoc is

DiffDoc is a simple website that answers one question: **what changed between two versions of a file?**

You upload the **old** file, upload the **new** file, click **Compare Files**, and DiffDoc shows exactly what changed:

- 🟢 **Green = Added.** Something new was put in.
- 🔴 **Red = Removed.** Something was taken out.
- 🟡 **Yellow = Modified.** Something that was already there was changed.

**V1 supports 8 formats:** Stage 12 added the Text & Code family (decision 206).
- Documents: PDF, DOCX, TXT, MD
- Images: PNG/JPG/JPEG, WEBP
- Vector: SVG

**More formats come before the launch (the owner's decision of 2026-11-24).** Stage 12 adds
**Text & Code** (plain text and writing, Markdown and prompts, programming, web and markup, data
and settings, shell and project files, and "Paste text"); Stage 13 adds **ODT, RTF and DOC**;
Stage 14 adds **XLSX, XLS, ODS, CSV and TSV**; Stage 15 adds **PPTX and ODP**. The site's four
cards are **Documents, Text & Code, Images and Vector**. **Images and Vector stay exactly as they
are.** Only formats DiffDoc really compares are ever shown: nothing is marked "coming soon".

**Our principle:** simple outside, powerful inside. The website stays clean and easy. The hard work happens out of sight, in the comparison engine.

**Our privacy promise:** files are compared on your own device. No upload, no account, no tracking. A server is only used when a browser genuinely can't do the job, and only if you agree.

---

## What we learned from existing tools

We studied Diffchecker, Draftable, Adobe Acrobat, Litera Compare, FileDuel, FileDiffs, Beyond Compare, WinMerge and doff. We are not copying them. We took only the ideas that make comparing easier, and every one fits inside our existing plan.

**Ideas we're taking:**
- **Moved content shown as one move**, not as something deleted in one place and added in another (Diffchecker, Litera).
- **Pages put in a different order shown as "Page moved"**, not as everything changing (Adobe, Diffchecker).
- **Scanned files detected automatically**, so the user never has to choose a "scan mode" (Adobe).
- **Image changes listed as numbered areas, each with a small crop from the old and new image** (Diffchecker).
- **Filters by type of change and by type of content**: text, formatting, image, table, page (Draftable, Adobe).
- **A simple switch to hide formatting-only changes** (Adobe, Litera).
- **A summary page at the start of the PDF report**, linking to the first change (Adobe).
- **Document details**: document properties (title, author and so on) are compared. File name, size, format and pages are only shown in File details, never compared (Diffchecker; SPEC 3.11).
- **Accuracy as the main promise:** no missed changes and no false alarms (Litera).
- **The privacy promise in plain words**: no upload, no account, no tracking (FileDuel, FileDiffs, doff).

**Smaller extras for later in V1 if time allows:**
- A change-marker strip beside the scrollbar (Draftable).
- Minor image noise shown faintly and real changes shown strongly (Beyond Compare).
- Manual nudging when automatic image alignment is slightly off (Diffchecker, Beyond Compare).
- A custom ignore list for words, dates or codes the user doesn't care about (Diffchecker, FileDuel).

**What we're deliberately not taking:**
- Extra formats (PowerPoint, Excel, CSV, folders, emails).
- Word tracked-changes or CSV exports.
- Bulk comparing, AI analysis, desktop apps, integrations.

Accounts, saved comparisons and share links stay in "Later".

**Where DiffDoc stands:** each of those tools is strong in one area. None combines documents, images and SVG (compared both visually and inside the file) in one simple tool that runs entirely on your device. That combination is DiffDoc's angle.

---

## How DiffDoc works on the inside

Picture DiffDoc as a small office with four desks:

1. **The front desk** takes the two files, checks they're real and the same kind, and passes them on.
2. **The translators** turn every file into the same simple internal language. A PDF, a Word file and a text file all come out as an ordered list of headings, paragraphs, tables, images and pages. Each piece notes where it sits and what kind of content it is.
3. **The comparers** look at the old and new translations side by side and write a short card for every difference: *what changed, where, what kind of content it was, and how* (added, removed or modified).
4. **The display** turns those cards into what you see: the counts, the change list, the comparison views, the navigation and the exports.

**The key idea:** the comparers and the display only ever see the shared language, never the original file. Adding a new format means writing one new translator. Everything else is built once.

That decides the build order. We build a simple version of all four desks first, then add the harder file types one at a time.

---

## Stage 1. Plan on paper

**What we do**
- Write down the full product: every feature, every change label ("Text changed — Page 4", "Image changed — Page 7", "Page moved — Page 3"), and the V1 limits.
- Write down the locked V1 decisions below, so nobody re-opens them mid-build.
- Collect real example file pairs for every format, each with a note of exactly what *should* be detected. This is our **answer key**. It must include tricky cases:
  - text that flows onto the next page
  - reordered pages
  - scanned PDFs
  - re-saved JPGs that look identical
  - rotated and resized images
  - SVGs that look the same but are written differently inside
  - deliberately broken or harmful files

**Why**
If these decisions change later, built work has to be redone. The answer key is how we keep the accuracy promise: no missed changes and no false alarms.

**Done when:** the decisions below are written into the project and every format has example pairs with expected answers.

### Locked V1 decisions

These are final for V1. They change only if real testing proves one of them wrong.

**1. Moved content.** Counts as **Modified** (yellow), labelled "Moved", with its old and new positions linked.

**2. Formats.** V1 supports only the 8 formats. The mockup's format cards are cut down to match. The extra formats it shows (PSD, RAW, EPUB…) are not in V1. Stage 12 added the Text & Code family (decision 206).

**3. Mockup tabs.** The "Text View" and "Raw Changes" tabs are kept as V1 views.

**4. OCR language: English only.** The OCR step is built so the language is a setting, not something hard-wired. Adding Hindi or any other language later means adding that language's file, with no changes to the rest of DiffDoc.

**5. File and page limits.** Everything runs inside the user's browser, which has limited memory, especially on phones. These limits keep comparisons fast and stop the browser tab from crashing:

- **Any file:** up to **50 MB**.
- **PDF and Word:** up to **300 pages** per document.
- **Scanned pages (OCR):** up to **50 scanned pages** per document. Reading a scanned page takes a few seconds, so 50 pages is already a few minutes of work.
- **Images:** up to **50 megapixels** (roughly 8000 × 6000). Anything larger is compared at a reduced size, and DiffDoc says so. Above **120 megapixels** the file is refused before a pixel is decoded.
- **TXT:** up to **2 MB** of text (the owner's answer of 2026-12-02, 12.35; it was 10 MB).
- **Markdown:** up to **1 MB**, and the reading of one Markdown file may take up to **60 seconds** (Stage 10 decision 188).
- **SVG:** up to **10 MB**, at most **100,000 elements** in one file and at most **256 levels** of nesting.
- **On phones:** DiffDoc warns before starting a very heavy comparison (above about 100 pages or 25 megapixels).

If a file is over a limit, DiffDoc says so clearly before starting, instead of failing halfway. All limits live in one settings file, so they can be raised after real-world testing.

**6. What can be compared with what.** The V1 rules:
- **ANY two Text & Code files may be compared** (.txt with .py, .md with .js). **RULE: when both files use the same reader, that reader is used; when the two files would use DIFFERENT readers (for example .txt = the TXT reader and .py = the line reader, or .md = the Markdown reader and .txt), BOTH files are read by the line reader.** So a `.txt` with a `.py`, a `.md` with a `.txt` and a `.json` with a `.txt` are all read by the line reader on both sides; a `.py` with a `.js` keeps the line reader; a `.txt` with a `.rst` keeps the TXT reader; a `.md` with a `.markdown` keeps the Markdown reader. PDF is compared with PDF and Word with Word (changed in Stage 12, decision 206; the owner's answer 12.1 of 2026-11-24).
- **Raster images can be compared with each other** (PNG, JPG/JPEG, WEBP in any mix), because they all become plain pixels inside DiffDoc. This is reliable and adds no complexity. A format switch is simply reported as "Format changed".
- SVG is compared with SVG.
- **Word ↔ PDF is not in V1.** A PDF and a Word file describe the same content very differently, so the comparison would show many false changes. That breaks our accuracy promise. It moves to "Later".

**7. Server helper.** V1 is **browser-first and local-first**. Every must-have feature works entirely on the user's device. The optional server helper is built only after all must-haves are done. It is used only when the browser genuinely can't do the job, and only after the user agrees each time.

---

## Stage 2. Design the shared language and set up the workshop

**What we do**
- Define exactly what the shared language looks like (how a document, an image and an SVG are described).
- Define exactly what goes on a change card:
  - added, removed or modified
  - the label ("Paragraph added")
  - the location (page, area or SVG element)
  - the content type (text, formatting, image, table, page, metadata, SVG element)
  - the old and new values
- Choose the tools: one modern website framework, plus ready-made libraries that read PDFs, read Word files and read text out of scans. We don't reinvent those.
- Set up the project so every commit is checked against the answer key by a local pre-commit hook. The preview link, the deploy and the check on every change in CI move to Stage 11.

**Why**
Every later step plugs into this. Recording the content type now is what makes the content filters in Stage 8 possible.

**Done when:** the shared language and change card are written down, and an empty project runs and is checked on every commit.

---

## Stage 3. The first tiny version that works (plain text only)

**What we do**
- Build the home page from the mockup: two upload boxes (Old and New), drag and drop, the Compare Files button, and the V1 format cards.
- Build the front desk:
  - checks the real file type, not just the name
  - makes sure the two files can be compared with each other (locked decision 6)
  - checks the size and page limits before starting (locked decision 5)
  - shows clear, friendly errors
- Make the comparing happen in the background, so the page never freezes. Add progress and a cancel option.
- Build the core text comparer:
  - lines up the paragraphs of both files and finds what was added or removed
  - for edited paragraphs, finds the exact words that changed ("world" removed, "everyone" added)
  - shows **moved paragraphs as one "Moved" change** that links the old spot and the new spot
- Build the first result page:
  - the summary (*27 changes detected · 12 added · 8 removed · 7 modified*)
  - the change list
  - the side-by-side view and the redline view
  - click a change to jump to it, and previous/next buttons
  - old and new scrolling together

**Why plain text first?**
It's the simplest format. It proves the whole journey (upload → compare → result) before taking on harder files. Every later format reuses this comparer and this result page.

**Done when:** you can compare two text files and move through every change comfortably.

---

## Stage 4. Teach it real documents (Markdown, Word, PDF)

Now we add translators. The comparer and result page from Stage 3 stay the same.

**Markdown.** The easiest. It also teaches DiffDoc to notice **formatting changes** (something became bold, a heading became a paragraph).

**Word (DOCX).** Read:
- text and formatting (bold, size, colour…)
- headings, lists and tables
- **headers and footers**, kept separate from the main text
- page and section breaks

Word text, formatting, tables, headers, footers and sections are compared. Word pictures showed only a notice until Stage 6 (answer-key pair docx-05); they are compared since Stage 6 Part G (SPEC decision 149).

**PDF.** The hardest. A PDF only knows "these letters sit at this spot on the page", so DiffDoc has to rebuild sentences, paragraphs, reading order and columns. It also has to work out which repeated lines are headers and footers. We compare the whole document as one continuous story, so text that simply flowed onto the next page isn't reported as a change. Every change still remembers its page number.

**Document details.** The File details panel (spec 3.11) shows file name, size, format, and pages for Word and PDF only, side by side; none of it is compared. Document properties (title, author and so on) are compared.

**Basic safety arrives with each reader.** A damaged file gets the damaged-file message, and a zip is refused if it has too many files, unpacks to too much data, or is compressed suspiciously well. Nothing may crash the page. Stage 10 hardens and tests this further.

**Why this order?** Each one is harder than the last and builds on what the previous one taught.

**Done when:** Markdown, Word and PDF work on the website and pass the answer-key pairs scored for them (`npm run eval`), with page, location and content type on every change. Pictures in Word and PDF are not compared until Stage 6.

---

## Stage 5. Teach it to see (images)

Documents are about words. Images need eyes. We build this once and reuse it later for PDF pages and SVG.

**What we do**
- **Open the images properly:** PNG, JPG/JPEG and WEBP, turning phone photos the right way up and making colours consistent.
- **Compare metadata** such as size, resolution and camera info, and report what changed.
- **Compare pixels and find areas.** Group the changed pixels into **numbered areas**, so DiffDoc can say "this exact area changed" and draw a box around it. Each area is marked added, removed or modified. In the change list, each area shows **a small crop from the old and new image**, so you can see the change without hunting for it.
- **Handle movement automatically.** Detect whether the new image is **shifted, scaled or rotated**, report that, and line the images up so only real content changes are highlighted. Without this, a slightly moved image would look 100% different.
- **Add sensitivity:** a slider to ignore tiny pixel noise, such as JPG compression.
- **Build the viewing modes:**
  - side-by-side
  - overlay
  - slider
  - fade
  - flicker

  All of them zoom and move in sync. (A sixth view, difference, was built in Part F2 and removed by SPEC decision 130.)

**Done when:** image pairs show the right areas, moves, rotations and metadata changes, and every view works.

---

## Stage 6. Reuse the eyes everywhere

With the eyes built, we connect them to the other formats.

**PDF pages and layout.** DiffDoc now also looks at each page as a picture, which catches what the text alone misses (and the PDF notice that pictures and page layout are not compared is removed):
- a page added or removed
- **pages put in a different order**, shown as "Page moved", not as everything changing
- an image swapped ("Image changed — Page 7")
- content shifted on the page (a layout change)

All five image views (side by side, overlay, slider, fade, flicker; SPEC decision 130 removed difference) work page by page too.

**Word images and layout.** Compare images inside Word files, plus structural layout (breaks, page orientation, tables), and remove the picture notice when Word pictures are compared (decision 64). Pictures: built in Part G (SPEC decision 149, `review-shots/s6g.md`): Image added, removed, changed, moved and resized, in the body, table cells, headers and footers; the notice is removed. Structural layout: built in Part H (SPEC decision 150, `review-shots/s6h.md`): a section's page orientation and size, as Page layout changed at "Section N" with the old and new values; breaks, margins, columns and tables are covered or out of scope as decision 150 records. Exact Word page layout (where lines and pages fall) needs the file turned into pages, which a browser can't do faithfully; that goes to the optional server helper in Stage 10.

**SVG, both ways.** Before anything else, we clean the SVG, because SVG files can hide harmful code.
- **Inside the file:** which elements, attributes, styles, positions and text changed.
- **Visually:** draw the SVG as a picture and run it through the eyes.

Cleaning and reading are built in Part I (`review-shots/s6i.md`, SPEC decision 151): the SVG is cleaned in the comparison worker by our own allow-list over our own XML parser (no DOMPurify, no `DOMParser`: neither runs in a worker), and the reader gives the cleaned element tree Part J compares and the cleaned text Part K draws. A script, a handler, an outside reference, an animation, HTML inside the file and a DOCTYPE are all gone before anything else happens to the file.

The inside of the file is compared in Part J (`review-shots/s6j.md`, SPEC decision 152): Element added, removed, changed and moved, and Text changed (SPEC 3.9). The elements are matched by id, then by their exact content, then by their place in the file, and last by how alike they are; a whole group is one card; the source side of `svg-01` to `svg-05` and the two new pairs `svg-06-reformatted` and `svg-07-style-vs-attribute` are scored.

The picture is Part K, which the owner split into K1 (the engine and the drawing) and K2 (the views, the source view, and SVG on the site). K1 is built (`review-shots/s6k1.md`, SPEC decision 153): the page draws the cleaned text of each side in an `<img>` at the size decision 8 sets (the longer side at most 4,000 px and at least 512 px), both sides at the old file's canvas, and the worker compares the two drawings with the picture engine. The areas are a view onto the source changes: they are never counted, they are in the file's own units, and the picture view says in plain words whether the two look identical. The answer key draws with librsvg in Node, where there is no `<img>`, and checks the areas by box overlap and grid position. The picture areas of `svg-01` to `svg-04` are scored, and `unsafe-10` and `unsafe-12` are scored.

K2 is built too (`review-shots/s6k2.md`, SPEC decision 154), so **SVG is on the site**. A result has six tabs: **Source** first (the elements of both files, one per line, with the changed ones marked: the old value struck through in red, the new value highlighted in green), then the five picture views of the two drawings. A card opens the source view on the element it names; the picture areas are numbered boxes on the drawing, and the picture view says in plain words whether the two look identical. SVG leaves `NOT_BUILT_YET`: the temporary message, the table and its test are gone.

**Done when:** all 8 formats work. **Done (2026-11-10):** all eight formats are on the site, and every pair of the answer key that has been compared is at 0 missed changes and 0 false alarms. The three scanned-page pairs (`pdf-09`, `pdf-10` and `pdf-11`) have never been compared: they wait for Stage 7. Stage 12 added the Text & Code family (decision 206).

---

## Stage 7. Read scanned pages (OCR)

Some PDFs are just photos of paper, with no real text inside. OCR means **reading the text out of a picture**.

**What we do**
- **Detect scanned pages automatically.** The user never has to choose a "scan mode".
- Read their text in **English** (locked decision 4), keeping where each word sits on the page and how confident the reading is.
- Stay within the **50 scanned pages** limit (locked decision 5), with a progress bar while pages are read.
- Feed that text into the same comparer from Stage 3.
- Make sure small reading mistakes don't show up as fake changes, and mark changes the reader was unsure about.
- Support a scanned file on one side and a normal digital file on the other.
- Remove the PDF notice about pages with no readable text, once those pages are read.

**Why now?** OCR needs both the page pictures (Stage 6) and the text comparer (Stage 3), so it can only come after them.

**Plan:** `docs/STAGE7_PLAN.md` (written 2026-11-10, branch `claude/s7-plan`). The reading runs in the browser, on the user's device, with Tesseract.js and the English model served from our own site (about 15 MB, on demand); no file ever leaves the device. A page is a scan when it has no text at all; a page with both text and a picture is not read, but its picture is still compared as a picture (an Image changed card), so a mixed page gives one Text changed and one Image changed. Words under 40% confidence are dropped and words under 70% are kept and marked "Unsure" (40 and 70 are starting values, tuned in Part D), and a word read two ways that differs only in letters a reader confuses (`O`/`0`, `l`/`1`/`I`, `S`/`5`, `B`/`8`, `rn`/`m`, `cl`/`d`, a missing or extra dot or comma) is not a change when both sides came from a scan. The limit is 50 scanned pages per file; a file with more is refused before anything is read. The stage is in five parts: B spike, C the engine, D the reading mistakes, E the site, F the limits and the refusal.

**Done (2026-11-13, branch `claude/s7-part-f`; the report is `review-shots/s7f.md`, the SPEC decisions 155 to 163).** All five parts are built. The reading runs in the page worker at 300 dpi in grey, one engine for the whole pool (decision 9), and the site's own copy of the engine and the English model (about 15 MB) come from our own site on demand; nothing is fetched from a CDN and no file leaves the device. The count of the scanned pages is found by a quick pass (each page is asked whether it has text of its own, and nothing else), so the site can say **how long the reading may take** ("Reading 4 scanned pages may take about 1 minute.") and **count the pages** it reads ("Reading pages: 2 of 7"), and **Cancel always works**. A file with more than 50 scanned pages is **refused before any page is read** ("This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages."), so no reading engine is even asked for its files. The temporary notice about pages without text is **gone from the site and from the engine** (decision 162): the only `expected.json` that changed is `pdf-15`'s, by removing that one notice. The markers **"Read from a scan"** and **"Unsure"** are shown as words on the cards and in the views, and a card marked "Unsure" says why in one short line. The known limits of reading scanned pages are on the site's About section, in plain words (decision 163).

**Polish (2026-11-14, branch `claude/s7-polish`; the SPEC decisions 164 to 166).** Three small fixes. The About section's heading is now **"Known limits"**, and the two internal notes (Firefox and Safari, phones) are off the site and in Stage 10 (below): they are notes for us, not things a user can act on (decision 164). After a **refusal of the whole pair** (for example "This PDF has 51 scanned pages…") the **Compare Files button is off** until a file is removed or changed, as after the 50 MB refusal (decision 166). And the **lines of a scanned page are grouped by the words, not by the gap**: the reader gives the height of the ink, not the size of the font, so the step of a scan is about twice the size the layout works with and every line break looked like a paragraph gap; a line that does not end a sentence and the next line that starts in lower case are one paragraph now (decision 165). A digital page is unchanged.

**The answer key (Stage 7):** 119 pairs, **117 scored**, **0 missed changes and 0 false alarms**. Nine pairs of the stage: `pdf-09` (scanned, text edited), `pdf-10` (scanned twice, nothing changed), `pdf-11` (scanned against digital), `pdf-26` (a page with digital text and a scan), `pdf-27` (a blurred scan with one change, marked "Unsure"), `pdf-28` (51 scanned pages: the refusal), `pdf-29` (a scan turned 90 degrees), `pdf-30` (a page added to a scan) and `pdf-32` (a scan with a hidden text layer). **One pair is not scored:** `pdf-31` (a noisy scan, nothing changed), which gives one card marked "Unsure" that the owner has accepted as the right answer but has not put in the key yet.

**Done when:** scanned examples compare correctly without a flood of false changes. **Done (2026-11-13).**

---

## Stage 8. Make the results smart and easy to move through

Now every format produces changes. This stage makes 100 changes feel manageable.

- **Text View and Raw Changes tabs**, for every document format; Raw Changes obeys the filters (locked decision 3, VIEW-3, VIEW-4).
- **Clear labels** for every change across all formats.
- **Group related changes.** If "Q4" became "Q1" in twelve places, show one group, not twelve lines.
- **Filters**, two ways:
  - by type of change: added, removed, modified
  - by type of content: text, formatting, image, table, page, metadata, SVG element
- **Ignore minor differences**, each with its own switch:
  - spaces, capital letters and punctuation
  - **formatting-only changes**
  - tiny pixel noise
- **Search** across the changes and the document text.
- **Navigation everywhere:** click to jump, previous/next, keyboard shortcuts, synced scrolling in every view.

**Known issue, slider focus (Stage 5 Part F2 review).** The image sensitivity slider loses keyboard focus when a result switches between the "no differences" block and the change list (`img-04`, 0 to 29 cards, moving the slider to High); keep the slider mounted. **Fixed in Stage 8 Part B** (branch `claude/s8-part-b`): a picture result with the slider keeps its two columns with no card too (the verdict sits where the list was), so the slider is one element that never moves; a web test on the real `img-04` moves it from 0 cards to 29, 39 and back, and focus stays on it.

**Moved to Stage 10 (decision 11 of the Stage 8 plan): the type labels at Low.** It is the picture engine's plain-region rule, so it is listed with the engine weaknesses found in G2 in Stage 10.

**Plan:** `docs/STAGE8_PLAN.md` (written 2026-11-14, branch `claude/s8-plan`; the owner's answers are its section 6). Six parts: B the slider focus fix and the new pairs, C the engine (the repeated-swap group, `ignoreFormatting`, punctuation between digits kept, re-compare from kept files), D the switches on screen and the "hidden" line, E filters and Raw Changes, F Text View and search, G navigation and the 100-change walk. The type labels at Low move to Stage 10.

**Done when:** a file with 100 changes is easy to work through and no switch hides a real change by accident.

**Done (2026-11-15).** Parts B to G are built (SPEC decisions 167 to 179; the last part's report is `review-shots/s8g.md`, branch `claude/s8-part-g`). The 100-change file (`text-07`) is walked end to end with N and P in Side by Side, Redline, Text View and Raw Changes, with a filter on and with a switch on, and one pair of each format in every tab, on a desktop and a phone (`tools/browser-checks/walk.mjs`, 450 checks, 0 failed). No switch hides a real change by accident: `text-10`, `text-12`, `text-13` and `img-35` are at 0 / 0 with their switch, with the hidden line on screen for each. Final counts: 129 pairs scored, 0 missed changes, 0 false alarms; `npm run eval:slow` passes. What is not fully done is listed in the report and in the plan's section 7 (among them: the filters do not hide marks in the views; Firefox, Safari and real phones are Stage 11; a switch on a 300-page file takes as long as a comparison, Stage 10).

---

## Stage 9. Exports

Turn the result into files people can keep or send:

1. **JSON** (data for other tools; easiest, so first)
2. **HTML result** (opens in any browser)
3. **PNG visual diff** (a picture of old, new and the differences)
4. **PDF report:**
   - **starts with a summary page:** files compared, date, total changes and counts by category, and a link to the first change
   - then every change with its location, plus thumbnails

All created on the user's device.

**Plan:** `docs/STAGE9_PLAN.md` (written 2026-11-15, branch `claude/s9-plan`; the owner's answers are its section 6). Five parts: B the export model, JSON, and the Export Report button and menu in the result head; C HTML (one file, no script); D PNG; E the PDF report (E1 jsPDF 4.2.1 and the font, accepted by the owner first; E2 the report); F big files, the export walk and the stage done. Every export holds what the list shows, with a "Left out of this export" block at its top. EXP-1 and EXP-5 were reworded with the plan (its decision 13).

**Done when:** all four match what's on screen.

**Done (2026-11-16).** Parts B to F are built (SPEC decisions 180 to 185; the last part's report is
`review-shots/s9f.md`, branch `claude/s9-part-f`). All four exports are made from one export model
built from the screen's own state, so they cannot disagree with the screen or with each other, and
each one holds what the list shows, with the "Left out of this export" block at its top. The walk
over every format (`tools/browser-checks/exports.mjs`): one pair of each format (TXT, MD, Word, PDF,
a scanned PDF, PNG, JPG, WEBP and SVG, with real photographs where the answer key has them) and the
four exports of each, in three states (nothing left out, a filter on, a switch or the slider on), on
a desktop (1400 px) and a phone (390 px), in light and in dark: every export matches the screen, no
request leaves our origin and no policy is broken. Final counts: 129 pairs scored, 0 missed changes,
0 false alarms; `npm run eval:slow` passes. The measured worst cases are in SPEC decision 185 (b):
the slowest is the PDF report of a 300-page pair at 23.1 s (it holds the same 50 page pictures as
the HTML export; the page pictures are JPEG, so jsPDF only copies the bytes), and the
50-megapixel picture pair is over the 1 GB line because the comparison holds about 1 GB before any
export (the owner's acceptance of 2026-11-16). What is not
fully done is listed in the report and in the plan's section 7 (among them: a Word picture card has
no picture in the PDF report; text in a script the PDF's font lacks is a picture in the report;
Firefox, Safari and real phones are Stage 11).

**At this point DiffDoc V1 does everything in the plan.**

---

## Stage 10. Make it private, safe and fast

**Plan:** `docs/STAGE10_PLAN.md` (written 2026-11-17, branch `claude/s10-plan`; the owner's answers
are its section 6). The list of everything waiting for this stage is `review-shots/s10-plan.md`.
**Five parts:** B the privacy proof (the request check for every format and every export, and the
offline proof: with the network off after the page has loaded, a comparison and an export of each
format still work), C the safety suite (scored `unsafe-*` answer-key pairs, one per format, plus a
hand-run stress suite for the release checklist), D the speed (the switch re-compare on a long
document, an older re-compare that must stop, and the picture engine's misses), E the memory (the
memory after a Cancel, the 50-megapixel pair, the cap on a drawn PDF page), F the wrong image
labels at Low, the new lines in the site's Known limits section, the wording and the docs. **The
optional server helper is not built in V1** (the owner's decision of 2026-11-17); its three cases
(exact Word page layout, files above the limits, heavy OCR on a slow phone) are said in plain words
in the Known limits section instead. The other engine accuracy misses (the G2 false areas, the G3
missed edit, the moved-pictures sharpness case) stay as known limits and each is listed on the
home page, so a user is told, not surprised.

**Done (2026-11-20).** All five parts are built (SPEC decisions 186 to 195; the last part's report is
`review-shots/s10-f2.md`, branch `claude/s10-f2`). What the stage did:
- **B, the privacy proof** (decision 186): no request leaves our origin during a comparison or an
  export of any format; with the network off every step ends in one clear message; the "How to
  check this yourself" text is final and waits for Stage 11's Privacy page.
- **C, the safety suite** (decisions 187 to 189): 33 scored hostile pairs (one per format and one
  per known failure), the Markdown limits (1 MB, and 60 seconds of reading), the browser safety
  check (41 pairs, 0 failed) and the hand-run stress suite.
- **D, the speed** (decisions 190 and 191): the switch re-compare costs at most what the first
  comparison costs, and the picture engine is quicker with the same answers. **The owner's decision
  of 2026-11-19: the times are accepted as measured** (a 12 MP pair about 4 to 5 s, a 50 MP pair
  about 18 to 28 s), **no new decoder is built in V1**, and the times are checked again on a phone
  in Stage 11.
- **E, the memory** (decisions 192 and 193): the page no longer keeps a PDF pair's bytes (88 MB
  less after the forced collection), and a drawn page is at most 4,000 px on its longer side, with
  the page saying so when it was drawn smaller. **The owner's decision of 2026-11-19: the memory
  after a Cancel is the browser's own memory**, and the bound was not lowered.
- **F, the labels at Low, the Known limits and the wording** (decisions 194 and 195): a small area
  (its box at most 2% of the picture) keeps the label it has at the default sensitivity, the nine
  new Known limits lines are on the home page, and a page drawn smaller says so.

**The owner's decisions of 2026-11-20.** The rule of decision 194 is approved: a small area keeps
the label it has at the default sensitivity, and a big area keeps the plain-region rule. **The
limit stays at 2%**, and the big recoloured rectangles of `img-01`, `img-08`, `img-18` and
`img-22` that read Area removed at the Low end of the slider **stay as they are** (raising the
limit above 7.8% would fix them and would take the rule's own case, the clear sky, with it).

**Privacy.** Prove that files never leave the user's device:
- nothing is uploaded
- every tool DiffDoc needs loads from our own website
- no tracking of file contents

Add a visible "Processed on your device" message and a plain-language privacy page: no upload, no account, no tracking.

**Optional server helper (locked decision 7).** V1 launches fully browser-based. The helper is added afterwards, only for the few cases a browser genuinely can't handle:
- exact Word page layout: Stage 6 Part H (SPEC decision 150) compares only structural layout (a section's orientation and size) in the browser; where lines and pages fall still needs the helper
- files above the V1 limits
- heavy OCR on slow phones

It only runs if the user agrees, every time. Files are processed and deleted straight away, and nothing is stored. Without the helper, those cases get a clear message instead of a broken result.

**Speed.** Show the first changes quickly, keep long lists smooth, load heavy tools only when needed, and set clear limits for phones. Before a heavy job on a phone (above about 100 pages or 25 megapixels; locked decision 5), show a warning with Continue and Cancel (spec section 8). **Removed in Stage 11 Part G3 (SPEC decision 204): the warning was never shown, and the owner removed it from the shared language and from the spec.** Comparing two 300-page Word files with about 15,000 blocks takes about 6 seconds on the development machine; make it faster and check it on a phone. Serve pdf.js character maps from our own site if needed, and check the PDF reader in the browser worker in Firefox and Safari.

A switch on a 300-page Word file re-compares in about the time of the first comparison, plus one comparison per switch that is on (Stage 8 Part C3 measured 20 to 54 s); an older re-compare runs to its end. Part D shows progress and Cancel for a re-compare; Stage 10 makes it faster.

**Speed, pictures (Stage 5 Part C known miss).** Reading a 50 megapixel PNG takes about 10 s in Node (decode about 5.9 s, reduction about 4.5 s), so a 50 megapixel pair takes about 23 s against the 12 s of the Stage 5 plan (section 3.13); make PNG decoding and reduction faster.

**Speed, pictures (Stage 5 Part D known miss).** Alignment takes about 1 to 2.5 s for a 12 MP pair against the 0.5 s of the Stage 5 plan (section 3.13); make it faster.

**Speed, pictures (Stage 5 Part E known misses).** (a) A 12 MP pair takes 4.4 to 7.0 s from file drop to result in the production build, against the 3 s of the Stage 5 plan (section 3.13). (b) `img-22` (two 50 MP pictures) took 35.6 s in Part D, 60.7 s in Part E and 33.1 s when re-run on 2026-10-24 in `npm run eval:slow`, against the 12 s of the plan; the time varies with machine load and shows no slowdown. (c) The sensitivity slider stops at 0.05 because regrouping a 12 MP pair below that took 1.4 to 10.9 s; once regrouping is faster, the slider could go below 0.05.

**Speed and memory, pictures of different sizes (SPEC decision 124, known miss).** The area average and sharpness matching run only when the canvas sizes differ and no move is accepted; same-size pairs are unchanged. Added time on the development machine (median of interleaved runs, 2026-10-24 and 25): Node, whole picture comparison: an AI-upscaled portrait (0.67 MP frame, new 10.7 MP) +0.66 to 0.77 s; the same pair swapped (10.7 MP frame) +1.0 to 1.6 s; new 12 MP against old 3 MP +0.24 to 0.61 s; old 12 MP against new 3 MP +0.36 to 1.90 s; old 12 MP against new 48 MP -0.36 to +1.72 s (run-to-run noise is up to about 1 s); 50 MP pairs +0.9 to 2.1 s (the 50 MP frame is over the ceiling, so only the fit and noise are left). Production build in Chromium, file drop to result: the portrait +0.93 to 0.98 s; 12 MP pairs +1.0 to 1.5 s (new 12 MP), +2.0 to 2.5 s (old 12 MP, new 3 MP), +2.7 to 4.9 s (old 12 MP, new 48 MP). The cost is building the frame copy (0.5 to 2 s at 12 MP) and the blur (0.5 to 2.5 s); a full-frame pass costs about 200 ms per 12 MP on this machine. Memory, Node, peak over idle, the old side blurred (the worst case, two copies kept for the slider): 283 MB at a 12 MP frame (163 MB before), 384 to 448 MB at 25 MP, 605 to 679 MB at 36 MP, 742 MB at 40 MP; so the ceiling `SHARPEN_MAX_FRAME_PIXELS` is 36,000,000, and larger frames keep the old path. Make the copy and the blur faster (or skip the blur where no pixel differs) and the ceiling can rise.

**Memory, a 50-megapixel picture pair (Stage 9 Part D, 2026-11-16).** A 50-megapixel picture pair holds about 1 GB in the browser before any export; the PNG export adds about 150 MiB (Stage 9 Part D). The comparison is what holds the memory (the engine keeps both decoded pictures for the slider); the export's own share is the browser decoding the picture a second time. The owner accepted this on 2026-11-16 (SPEC decision 182 (g)).

**Word picture cards carry no pixels to the page (Stage 9 Part E2a, 2026-11-16).** The PDF report shows a Word picture card's words, but not the picture: the engine does not give the page the picture's pixels, and Part E2a changed no engine. The report says so in words on the card, so a reader is never left guessing (SPEC decision 184 (b)). The worker could send the old and the new picture as it sends the area crops, and then the report would hold the picture too.

**Moved pictures of different sharpness (SPEC decision 124 limit d).** A picture brought down through an accepted move is still sampled bilinearly, not area-averaged, and not sharpness-matched: a sharp 4x upscale of a soft portrait, also turned 2°, gives 36 Area cards. An area average through the move (reduce the new picture by a whole factor first, then sample) and a fit on the moved frame would cover it.

**Alignment, wrong move at 35 MP (found 2026-10-25, not investigated).** A 7246 x 4830 sharpened photo against its 3623 x 2415 soft copy (the same content, canvas exactly halved) was given a move of scale 82% and shift 2003, 1609 (Image shifted, Image scaled and an Area changed reported). The same build at 36 and 40 MP gave no move. Scratch pair, not in the answer key.

**Polish, SVG source view and the answer key's photographs (Stage 6 Part K2 and Part R).**
- **Done (2026-11-14, the SVG source view polish):** on a phone the source view is **one column, the old side above the new side**, so each side has the whole width; a word is never broken in the middle to fit (`overflow-wrap: break-word` for the words, `anywhere` for the attributes, so a long attribute value still wraps), and there is no sideways scroll. An element with nothing in it is written the short way, as `<rect id="background" .../>`.
- The six Part R photographs are stored twice: once in `tools/answer-key/real/<id>/photo.jpg` and once as the pair's `old.jpg` in `answer-key/pairs/<id>/`, about 5 MB each time (5,174,921 bytes in all, so about 10 MB of the repository). The generator wipes `answer-key/pairs/` and rebuilds it, so the original has to live outside that folder; it reads it from `tools/answer-key/real/` and writes the pair's `old.jpg` from the same bytes.


**PDF pages (Stage 6 Parts B and B2, `review-shots/s6b.md`, `s6b2.md`).** (a) Speed for large PDF pairs: a 300-page text pair with every page changed would take about 4 to 6 minutes (fingerprints about 25 s in the worker, 150 dpi redraws 2 x 22.6 s, picture compares 0.5 to 0.9 s per page in Node), so SPEC decision 141 draws at most 50 changed pages; make it faster and the cap can rise. (b) Image-heavy scan speed: fingerprints of a synthetic 300-page pair of full-page JPEGs took 228 s in Chromium (125 s for one file), renderer peak 341 MB; where the time goes was not measured. (c) Firefox and Safari: the PDF page drawing in the worker was checked in Chromium only. (d) Parity on more real PDFs: Node against Chromium was checked on 37 answer-key pages only.

**PDF page reading (Stage 6 Part C0, `review-shots/s6c0.md`; SPEC decisions 142 to 145).** (b) above is settled: one render per page, a fast hash and 2 to 4 workers read a 300-page scan pair in 60 to 80 s (grey, 4 workers, Part C2) and 56 to 116 s (colour, 2 workers, depending on machine load) on the development machine (SPEC decisions 144 and 145). Still open:
- **Phones:** not measured. Fewer, slower cores and less memory; on the laptop a colour scan pair peaked at 838 to 905 MB with 2 workers and 1.26 GB with 4 (Part C0, before the files were passed as Blobs), which a phone may not have.
- **Firefox and Safari:** not measured. pdf.js uses the browser JPEG decoder (`ImageDecoder`) for colour JPEGs, and the colour hash reads the decoder's frame with `VideoFrame.copyTo`; where either is missing, colour scans could be about 2 times slower (C0: 143 s against 65 s for 100 colour pages without `ImageDecoder`).
- **Real scans:** only synthetic files were measured. Real scans add noise, progressive JPEG, CMYK, EXIF, OCR text layers and layered (MRC) scans with masks; for some of these pdf.js does not use the browser decoder.
- **JBIG2 and JPEG 2000 scans:** not measured; both decode through pdf.js's plain-JavaScript fallbacks (SPEC decision 131) and are likely slower than the 1-bit CCITT scan that was measured.
- **pdf.js internal names:** the one-render flow relies on pdf.js's internal image id prefixes (`img_`, `mask_`), which are not public API. `pdfjs-dist` is pinned exactly and a test fails if they change; any pdf.js update must re-check them.
- **Pages with more than one image** take the slow path (`getOperatorList`, a second decode), because drawn boxes and decoded images cannot be matched one to one (SPEC decision 142).
- **Shared images** (a logo on every page): pdf.js keeps an image used by two pages for the whole document, so every page after the first that uses it takes the slow path, in each worker. Measured (Part C2, 300 text pages with a 64 x 64 logo against the same pages without it, Chromium, median of 3): 1 worker 45.6 s against 40.6 s (1.12 times), 4 workers 26.4 s against 25.2 s (1.05 times). A larger shared image costs more; not measured.
- **Nested workers:** page workers are started from the comparison worker. Browsers without workers inside workers fall back to reading in that worker; this fallback was not checked in a browser.
- **The fast hash:** image hashes are a fast 64-bit non-cryptographic hash (decision 143). A pair of images crafted on purpose could share a hash and hide a change; an accidental clash is about 1 in 10^19. A cryptographic hash costs about 18% more time.
- **The renderer's memory after a Cancel** during a long page read does not come back to where it was (measured 2026-11-14, `tools/browser-checks/pdf-pages.mjs`, Chromium on the development machine, the 300-page text pair of `make-pdfs.ts`): **102 MB before the read, 327 MB at the peak, 187 MB 3 s after the cancel and 187 MB 15 s after it**, against the check's bound of 162 MB (a second run the same day: 326 MB at the peak and 191 MB at both 3 s and 15 s). The reading at 3 s and at 15 s is the same, so the memory has settled and is not still falling, and the check's line stays failing. The same behaviour was measured on the colour scan pair on 2026-11-05 (about 500 MiB above the starting point 15 s after a cancel).

**PDF text, known misses (Stage 6 Part C2, 2026-11-05).**
- A drop cap garbles the lines of its page (SPEC decisions 73 and 88; not the size rule of decision 76).
- A footnote at the foot of a page stops a body paragraph from joining across the page break.
- Done in Part D (SPEC decision 146): the position tolerance of PDF Image moved and Image resized is 2 pt, above 1 point, because Chromium gives image corners as Float16 (up to 0.3 pt in place, 0.4 pt in size).
- Polish: "Comparing your files…" shows for up to 1.2 s before the first "Reading page" label; consider a start label from MESSAGES.
- Memory: the real-app peak at 300 pages with 2 workers is about 1000 MiB. The first fix is to stop the page keeping the PDF bytes it read when the files were chosen (`readChosen` and `Chosen.input.bytes`): expected peak about 890 MiB, no time cost. Part F (SPEC decision 148) adds no new holder: the page views keep only the Files and the worker reads them for each page shown, so this fix is not blocked. The identical-files check then compares sizes first and reads in 1 MB chunks only when the sizes are equal.
- A real two-PDF page-card check with the owner's own Word or LibreOffice reports was not done.
- Same-page memory: the peak rose 1003, 1013 and 1020 MiB over 3 runs in one page, and 10 full runs of the colour scan pair in one page (2026-11-05) peaked at 1003, 1041, 1021, 993, 1005, 1015, 1044, 1016, 1016 and 1016 MiB, a straight-line slope of +0.48 MiB per run (r = 0.09), with 710 to 733 MiB 15 s after each result; no leak, the run-to-run spread is about 50 MiB.

**PDF images, known misses (Stage 6 Part D, 2026-11-05; SPEC decision 146).**
- A lossless picture of flat graphics re-encoded as JPEG gives one false Image changed (the answer-key bar chart, Flate against JPEG quality 90: 17 one-pixel seams at the bar edges). The same weakness as the Stage 5 flat-graphics recompression above; a fix there fixes this.
- Pages without text (scans, picture-only pages) get no image cards, and their words are read instead (Stage 7): a scanned page read by OCR gives **text cards** (Text changed, Page added), and **its own picture still gives no Image changed card** (one edit in a scanned page is one card, not two). A page that is half text and half picture is not read: its text gives a Text changed card and its picture an Image changed card.
- A re-encoded picture that also moved away from its old box is Image removed plus Image added: pictures are matched apart only by equal hashes.
- An image under or over text is cut out with that text, so a text edit on a picture can also give Image changed.
- A real move or resize of 2 pt or less is not reported (the 2 pt place tolerance, SPEC decision 146).
- Measured in Chromium in Part E (SPEC decision 147 (g)): the full-page-picture case took 80 to 86 s in all on the real app (renderer peak about 1046 MiB), the chart case 48 to 53 s (about 732 MiB): inside 3 minutes, so no cap or faster cut-out compare was needed. Before: no redraw cap in Part D (owner decision). Worst case measured in Node only: 300 text pages, every small chart re-encoded, Part D step 42 to 58 s after 18.6 s of page reading. Chromium not measured; estimated 1.5 to 2.5 minutes in all, inside decision 145. With a full-page picture on each of 300 pages the Part D step alone is estimated at 2.5 to 4.5 minutes, which would break decision 145's "about 2 to 3 minutes". Part E measures it in Chromium, the full-page-picture case included (owner decision, 2026-11-05); if the total is over 3 minutes, the options (a cap, or faster cut-out compares) go to the owner, who decides.
- Done in Part E (SPEC decision 147): SPEC decision 145's "page cards shown before the picture compares finish" is built; the result so far shows with a progress line, and the image and Page layout changed cards join when the pages are drawn.

**PDF page layout, known misses (Stage 6 Part E, 2026-11-05; SPEC decision 147).**
- A font or size change with the same words is Page layout changed on that page (owner decision, 2026-11-05: kept, it is a visible change nothing else reports); decision 74 still reports no Formatting changed. Limit: a document re-saved by another PDF maker can draw its text differently and give cards.
- SPEC decision 141's cap is not built: after Part E nothing redraws a text-changed page. Part F revisits it.
- An edited header or footer, or changed "Page N of M" totals, can make many pages need drawing at 150 dpi (103 of 300 in the measured case) (no card, but up to about 50 to 85 s on 300 pages); a cheaper pre-check that leaves out the band cells of the thumbnail was not built.
- A layout change inside a masked strip (beside a header or footer line across the page, or under an image box) is not seen; a page size change of 2 pt or less is not reported.
- A page with a story card on it gets no layout card, even if a paragraph also moved.
- Memory against the plan's 1 GB line (Stage 6 plan, Part B; renderer peak in Chromium, MiB, SPEC decision 147 (g) and (n)): 300 text pages each with a re-encoded full-page picture 1045 to 1046, over it; the colour scan pair C300 1018 (about 1000 since Part C2), over it; 300 text pages each with a re-encoded chart 731 to 732; the same with one page inserted 783 to 784 (the 110 MiB more is the 300-page Side by Side view on screen while the pages are drawn); with a "Page N of 300" footer and the charts unchanged 654; nothing to draw 574 to 577; grey scan pair A300 798. The first insert-pair figure, 1373 MiB, was the measuring harness's full-page screenshot of a 110,824 px result page, not the app.
- Done in Part F (SPEC decision 148): the Page layout changed and image cards jump to their page in the page views, an image card to its box.

**PDF page views, known misses (Stage 6 Part F, 2026-11-06; SPEC decision 148).**
- Memory: on the colour scan pair C300 one of 20 readings while pages were shown reached 1016 MiB (the others 868 to 950), over the plan's 1 GB line; the page views add the two 150 dpi pages shown (about 17 MB of pixels) on top of the result.
- Speed: a scan page takes 0.4 to 0.9 s to appear in Chromium (C300), because each entry reads, opens and closes both Files (owner decision: no bytes kept). A text page takes 0.1 to 0.25 s.
- No cap on the size of a drawn page (checked 2026-11-06): the 150 dpi drawing of the page views, and the redraws of SPEC decisions 146 and 147, make a canvas of the whole page. An A0 page (2384 x 3370 pt) would be 4967 x 7022 px, 34.9 MP, about 140 MB of pixels a side; a much larger page could fail to draw. Not measured. A cap on the longer side was not chosen or built in Part F; decide it in Stage 10.
- A text card selects its page but no box: text has no boxes on the drawn page.
- SPEC decision 141's cap is still not built: Part F draws one page pair at a time on request, so it needed none.
- Firefox, Safari and phones: the page views were checked in Chromium only (390 px emulated).

**Word pictures, known misses (Stage 6 Part G, 2026-11-06; SPEC decision 149).**
- Speed: every picture changed, measured in Chromium on the built site: 23 JPEG pictures of about 2 MB each (45.7 MB files) took 37 to 41 s, 50 of about 0.9 MB each (46.1 MB files) 58 to 84 s; renderer peak 521 to 569 MiB. Where the time goes (decode, reduce, compare) was not measured. Make it faster, for example by decoding at reduced size.
- 50 pictures of about 2 MB each cannot be compared at all: the Word file is about 99 MB, over the 50 MB file limit (locked decision 5).
- Not compared: crop and recolour settings; charts, SmartArt and drawn shapes; pictures in text boxes, footnotes, endnotes and comments; the SVG part of an SVG picture (only its PNG copy); a floating picture's position offset; a picture in a drawing group gets the group's size.
- A changed picture is compared at its display size at 150 dpi: a change smaller than one display pixel at 150 dpi is missed.
- The same weaknesses as the picture engine on flat graphics re-encoded (G2): a lossless chart re-encoded as JPEG can give a false Image changed.
- Firefox, Safari and phones: checked in Chromium only (390 px emulated).
- Pictures left over in one gap are paired in order, so a picture inserted before a changed one can pair with the wrong one (the count is right, the location is wrong).
- When a header or footer's text changed, its band shows the word diff but not its picture placeholder rows; the card still jumps to the band.
- Progress during the picture step (done in the Part G follow-up, SPEC decision 149 (o)): the line "Comparing pictures: N of M done" and a bar that moves one step per compared pair from 20% to 30%; before, it looked frozen at 20% for 37 to 41 s on the 23-picture pair. Cancel works throughout.
- Real Word files were not checked: LibreOffice is not installed on the development machine (WSL), and every fixture is hand-built.
- To do, PDF image step (decision 146): give it the same rule as Word 149 (c), a content move the alignment accepts counts as Image changed; needs a pair and a re-check of pdf-19 and the other scored PDF pairs.

**Word structural layout, known misses (Stage 6 Part H, 2026-11-06; SPEC decision 150).** Only a section's page orientation and size are compared; margins and columns are read but not compared, breaks produce no new card (Stage 4 covers them), and exact page layout stays with the optional server helper. (a) Orientation is derived from `w:pgSz`'s width and height, so a `w:orient` that contradicts the dimensions (for example "landscape" with portrait dimensions) is read as portrait; a known limit. (b) A section whose `w:pgSz` is absent or has unreadable (negative, absurd, non-numeric) values has no valid page size: when only one file has a valid size it is one Page layout changed card with "not set" for the other side, and when neither has one there is no card (nothing to compare). The earlier silent skip of the one-valid case was a silent miss, fixed in the Part H follow-up. (c) Pages are compared as exact integer twips, so a re-save that writes the same paper at slightly different twips is a real change. (d) Only hand-built Word files were checked: LibreOffice is not installed on the development machine (WSL), as in Part G. Firefox, Safari and real phones were not checked (Chromium at 390 px emulated).

**SVG cleaning, known misses (Stage 6 Part I, 2026-11-09; SPEC decision 151).** The cleaner is an allow-list, so anything it does not know is gone. (a) It knows the elements and attributes of SVG 1.1 and the common SVG 2 ones; an SVG that uses an element outside that list loses it, and with it whatever is inside it. (b) An element that is not on the list takes its children with it, so an unknown wrapper around the drawing loses the drawing too; the elements that hold other elements (`g`, `defs`, `symbol`, `use`, `switch`, `a`) are on the list for that reason. (c) A `href` outside the file is dropped, and an element that can only draw what it references (`image`, `use`, `feImage`) is dropped whole as well (decision 153), so the picture is not drawn where it was; the same for a `url(` in a style. A link that changes from one outside address to another is not seen at all: both sides end up with no `href`. (d) Only UTF-8 files are read: a UTF-16 SVG is refused by the front desk, and a file that is not well-formed XML is called damaged. (e) A file of more than 100,000 elements, or nested deeper than 256 levels, is refused as unsafe. (f) The cleaned text is written out again, so a file that is well-formed but unusual (an unusual namespace, an unusual attribute) loses what the allow-list does not name. (g) The pictures are drawn in Part K1 (decision 153): the cleaned text of each side is drawn at the size decision 8 sets, both sides at the old file's canvas. Both are done: the browser check of `unsafe-10` (that no request leaves the page) and the site itself, which is Part K2.

**SVG inside the file, known misses (Stage 6 Part J, 2026-11-09; SPEC decision 152).** The comparison sees the cleaned tree, so the cleaner's limits are its limits too (decision 151 above). (a) The place of an element on the canvas is read from the position attributes (`x`, `y`, `cx`, `cy`, `x1`, `y1`, `x2`, `y2`, `dx`, `dy`, `points`) and from the `translate()` of a `transform`; a change in the rest of a `transform` (a rotation, a scale) is an ordinary Element changed, and a `transform` that changes in both its translate and its rotation is reported as one move, so the rotation is not named separately. So an element whose position is carried only by its `d` attribute (a path) or by a rotate or a scale, and that moves, is reported as Element changed, not as Element moved. (b) The style of an element is read as its declarations, not as a cascade: a `<style>` element's CSS is compared as the text of that element, and the rules in it are never applied to the elements they select, so a change in a stylesheet is a Text changed card at the style element and not a change on the elements it paints. (c) The text of an element is the text the reader made (runs of whitespace one space), so a file that changes only the whitespace of its text is not a change; the `xml:space="preserve"` elements keep their spaces. (d) The matching is by id, then by exact content, then by place, then by how alike two elements are (decision 152 (b)): two elements left over are the same element when they have the same tag and either they are alike (at least half of the attributes of the element with fewer attributes named the same and holding the same value, the place attributes and the transform left out) or their own text differs. So two unrelated elements of the same tag whose attributes are all different are one removed and one added, and a text change is never a removal and an addition; but two elements that are alike (the same shape with a different fill) can still be reported as one changed element when they were meant to be one removed and one added. An element that changed in every way and also moved may be reported as an Element changed rather than as a move. (e) The comparison of two files of 100,000 elements (the reader's cap) takes about 1.5 s after the about 3.8 s of reading, in Node on the development machine; a browser may be slower. (f) Nothing was drawn and nothing was shown in Part J: the site still refuses SVG (it stays in `NOT_BUILT_YET` until Part K2), so no browser check was run and the change list has never shown an SVG card.

**SVG as a picture, known misses (Stage 6 Part K1, 2026-11-09; SPEC decision 153).** The drawing is the picture the browser makes of the cleaned text, so it inherits the cleaner's limits (decision 151 above). (a) The picture is drawn by the browser, so text uses the browser's fonts and the drawing can differ between browsers; the answer key draws with librsvg in Node, so an area's box can move a little between the two. (b) Both sides are drawn at the old file's canvas, so a change of the canvas size is a change in the file and not in the picture: the two drawings are the same picture (SPEC 3.9 allows the two answers to disagree). (c) The drawing is at most 4,000 px on its longer side, so a very large SVG is drawn smaller than it asks for. (d) The areas are never counted: what is counted is the source comparison. (e) The drawing was checked in Chromium on its own (`tools/browser-checks/svg-drawing.mjs`): the browser's areas are the same as Node's in number, label and place, and no request leaves the page. (The site was checked in Part K2, below.) (f) **An `image`, a `use` or an `feImage` whose reference points outside the file is removed whole, so adding or removing one is not reported** (decision 153): the file without it and the file with it are the same file after the cleaning, so the change is not seen at all.
**SVG on the site, known misses (Stage 6 Part K2, 2026-11-10; SPEC decision 154).** (a) The picture on screen is the browser's drawing of the cleaned file, so it inherits the cleaner's limits (decision 151 above) and the browser's fonts: the answer key's drawing (librsvg) puts a text area's box a little elsewhere, so the browser's box is checked by overlap (decision 139). (b) The source view shows the **cleaned** tree, so an element the cleaner does not know is not in it, and the rows are the elements of the two files as the comparer matched them: an element that was matched by how alike it is (and not by its id) may be paired with an element the user would call a different one. (c) A card opens the source view, and the picture views are not touched by it: no engine mapping says which picture area belongs to which element. (d) The picture views were checked in Chromium only (Firefox and Safari were not checked, as in the other parts of Stage 6). (e) **A big SVG holds the memory while it is compared:** a pair drawn at 4,000 x 4,000 (16 megapixels a side) needs about 430 MiB more in the renderer (121 MiB before the comparison, about 553 MiB with the picture drawn, measured in Chromium on 2026-11-10); the source answer is on screen after about 1.7 s and the picture after about 2.7 s, and the pixels are let go as soon as the comparison is done. (f) The areas are never counted, so an SVG result has no sensitivity slider: the slider changes what an image comparison counts.

**Real photographs with spot-the-difference edits (Part R, 2026-11-10).** Six real photographs (a street, a room, a kitchen table, a landscape, a shop sign, a market stall), all CC0 files from Wikimedia Commons, were added to the answer key with the edits made by code in `tools/answer-key/generate.py` (see `answer-key/CREDITS.md` and `review-shots/real-photos.md`). The engine found every edit and reported no false alarm on any of the six (0 missed, 0 false alarms); the engine was not touched. The labels follow the plain-region rule of SPEC 3.8 (decision 117), so an edit on a textured surface reads as Area changed and not as Area added: the copied egg on the grained table and the copied price card on the fish are Area changed. A removed object reads as Area removed only when its place is filled with the main colour of the ring around it (the removed cup, the removed "66" and the removed price card are). Nothing is known to be missed on these six, but they are six pictures: a street, a room, a table, a lake, a sign and a fish stall, and no other real photograph has been through the picture comparison.

**Reading scanned pages, known misses (Stage 7, `review-shots/s7f.md`).** These two notes were on the site's About section and were taken off it on 2026-11-14 (SPEC decision 164): they are notes for us, not things a user of the site can act on.
- **Firefox and Safari:** the reading of the scanned pages was checked in Chromium only, as in every other stage.
- **Phones:** not measured. A phone reads the pages more slowly than a laptop, and how much slower was not measured.

**Polish, wording on the site (found 2026-11-14).**
- **File sizes:** the site shows file sizes with 1 KB = 1,000 bytes, while Windows Explorer and macOS's Finder use 1,024, so the same file shows 710 KB on the site and 694 KB in Windows Explorer.
- **The last About line** said "the page workers take turns", which is developer language. **Done (2026-11-21, SPEC decision 199 (f)):** it now says "Only one scanned page is read at a time." The About section was rewritten in the same part.

**Slow web test (flaky-test risk, found 2026-11-05).** The web test "picture views ..." (the older picture-view test in `apps/web`) ran 23 to 29 s against its 60 s limit and timed out once under load (84 s on a slow machine). It is a flaky-test risk like the 5 s timing test before it (`compare/pages.property.test.ts`). The limit is not changed yet.

**Closed by decision 130 (Difference view removed).** The known issues that were only about the Difference view: its memory after the first open of a 12 MP pair, its faint pixels against the engine on a JPEG pair (`img-04`), its speckle on pictures of different sizes, and its slow first open (G2).

**Engine weaknesses found in G2 (not fixed)** (Stage 5 Part G2, real-world pictures, `review-shots/g2.md`). Counts are areas (file-fact and move cards left out). "Node" is the G4 and G4b Node harness (`g4b/out-base.json` before G4b, `g4b/out-new.json` after); where both agree, one figure is given:
- False areas on re-rendered or upscaled text and UI: `doc-pdf-2x` 215 at the default, 279 at High, 0 at Low (Node and Chromium). The G2 browser High figure of 215 was read before the regroup finished. `app-retina-2x` 32 at the default, 21 at High, 0 at Low (the 21 is the G2 browser table, row 18, High column; Node gives the same). `logo-gradient-4x` 0 at the default, 0 at Low, and at High 22 before G4b and 20 after (Node).
- False areas from recompression on flat graphics: `graphic-meme-deepfried` 32 at the default, 63 at High, 0 at Low (Node). `logo-alpha-webp` 9 at the default, of which 6 are 1 x 1 px and all 9 are 1 px tall; 1 at High (one 398 x 373 area); 0 at Low (Node; the G2 browser boxes agree; G2 correction 5 said 7 of 1 x 1, which was a miscount).
- A correct move plus noise leaves residual areas: `doc-form-scan-skew` 30 at the default, 28 at High, 0 at Low (Node; the G2 browser High figure of 30 was an early read, and the S6A browser re-check gives 28). `other-night-shake-v2` 13 at the default, 9 at High, 0 at Low (Node). Also rotated or re-shot pairs.
- Early reads in the G2 browser run, re-checked in S6A in Chromium, now matching Node: `nature-greek-noise` High 0 to 1, `nature-lake-webp` High 0 to 1, `people-group-burst` Low 1 to 45, `people-portrait-messaging` High 0 to 5, `text-lincoln-50` High 0 to 6. All are false areas at High on leave-alone pairs, except the burst pair, which is real change.
- A recolour to a colour of the same brightness is missed at the default sensitivity and at Low, and found at High (`logo-flat-recolour`).
- **Type labels at Low** (**fixed for a small area in Stage 10 Part F, SPEC decision 194**; moved here from Stage 8 by decision 11 of `docs/STAGE8_PLAN.md`; was the Stage 8 "known issue, type labels at Low"). At the Low end of the sensitivity slider (cut-off 0.5), three real edits in the G2 scratch pairs keep their one area in the right place but get the wrong type label. Each truth is one Area changed, and at the default and at High each is one Area changed: `people-group-retouch` (a Gaussian blur, sigma 2.5, inside one 160 x 160 box) reads **Area removed** at Low; `nature-waterfall-removed` (a 240 x 200 box replaced by clone stamp with the texture 400 px to its left) reads **Area added** at Low; `other-map-road` (a red road edited on a 1906 USGS map, 2415 x 2948) reads **Area added** at Low (beside its five Metadata changed cards, which are right). Cause: the plain-region rule of SPEC 3.8 and decision 117. An area is Area added or Area removed when one side of it counts as plain (at least 95% of its pixels inside the area match the ring's main colour within the cut-off), and at a cut-off of 0.5 almost any side of a small area is within the cut-off of its ring's colour, so one side reads as plain. The box is right; only the label is wrong. Not fixed; the rule was not changed. **Stage 10 Part F (SPEC decision 194): a small area (its box at most 2% of the picture) now keeps the label it has at the default sensitivity, so all three read Area changed at Low, and a big region keeps the plain-region rule as before.** These are scratch pairs (`/home/kawai/scratch-realworld`, truth in its `truth.md`), not in the answer key, so `npm run eval` does not see them. **They are in the answer key now, as `img-36-real-group-retouch`, `img-37-real-waterfall-clone` and `img-38-real-map-road`, scored at Low.** Source: `review-shots/g2.md` (table rows 4, 8 and 31, the Low column, "type (1)") and its `g2/out/<pair>.json` (`levels.low`).
- Compare time 10 to 22 s on 7 to 10 MP photos.

**Engine weaknesses found in G3 (two fixed in G4b, SPEC decision 129)** (Stage 5 Part G3, three spot-the-difference photo pairs, each with five known differences, files 1 to 3 px apart in size, `review-shots/g3.md`):
- Fixed in G4b (SPEC 129): a small crop shift that is not a whole pixel (1.5 px right, 1 px down, `pair2`) was not accepted as a move. Cause found in G4: the aligner found the move within 0.04 px, but the 3 x 3 tolerance (decision 102) already hid most of the offset, so the share with it fell only to 0.74 of its unaligned value, against 0.5 (decision 107); without the tolerance it fell to 0.215. A move is now also accepted when the share without the tolerance halves. `pair2` is now read through the move: false areas 14 to 0 at the default and 10 to 0 at Low; at High no full-height strip is left (before, two strips 193 and 98 px wide spanned four differences; now 5 of 5 found, 75 small false areas, 2,774 pixels against 2,793); Difference 42,489 to 9,443 non-black pixels, 83% to 24% outside the five differences.
- Fixed in G4b (SPEC 129): thin false areas along the picture's edge after a crop. Cause: light frame lines 1 to 3 px wide in the files themselves (`pair2` both sides, `pair3` the old last column). With different canvas sizes a 4 px band along both pictures' edges is no longer compared: `pair3` 16 to 8 false areas at the default. What remains: the 8 `pair3` rib specks (1 px cactus ribs softened by bilinear sampling at almost half a pixel), and an edit lying wholly inside the band of a pair of different sizes is not reported.
- A small real edit (44 changed pixels, `pair4` difference 3) is missed at the default and found at High. `pair2` at Low also misses difference 3 (found 4 of 5, unchanged by G4b).
- At High, 44 to 55 false areas per pair (texture edges after resampling; after G4b 75, 31 and 37, small specks with no full-height strip); at Low, `pair3` and `pair4` find none of their five differences.

**Safety.** Protect against broken or harmful files: fake file types, booby-trapped Word files, SVGs with hidden code. Files DiffDoc can't open — damaged files and password-protected PDFs and Word files, which are out of scope for V1 — get a clear message naming the reason.

**Done when:** no file data leaves the device, harmful test files are handled safely, and speed targets are met.

---

## Stage 11. Test, polish and launch

**The order changed on 2026-11-24 (the owner's decision).** **Part H2 (the live checks) and Part
I (the launch) move to after Stage 15**, and so do **the owner's phone test and the owner's NVDA
test**. **Netlify IS connected** (diffdocs.netlify.app, built from master, set to **Private**): it
stays private until the launch and is **never made public before then**. The new formats are
built **before** the launch. **Part H1 is built** (the deploy build, the check in CI and the
guide for the owner; SPEC decision 205), but **the "Check" workflow failed on its first run**
(commit `7bad643`, after 1 min 38 s, an early step and not a test timeout): **Stage 12 Part B
reads that log, finds the cause, fixes it and shows the run green before anything else in Stage
12 starts.**

**Three open items for Stage 11's Part H2 (which now comes after Stage 15):**
- **Netlify serves `netlify.toml` as a public file.** It is a file of the repository and the host
  publishes it; the owner decides what happens with it.
- **Netlify's dashboard showed errors on 3 of 18 requests.** Which three, and why, is read when
  Part H2 runs the live checks.
- **The GitHub token expires on 23 December 2026** (the owner renews it). **No token is ever asked
  for, written down or pasted into a chat by the agent.**

**The plan is written** (2026-11-20, branch `claude/s11-plan`): `docs/STAGE11_PLAN.md`. The plan
has nine parts (A the baseline and the release checklist, B the Known limits and the one limits
line, C the About and Privacy pages, D the exports check that hangs, E the browsers and the
phones, F the keyboard, the screen reader and the colours, G the polish, H the preview link, the
deploy and the CI, I the launch) and nine questions for the owner.

**Parts A, B, C, D and E are built** (SPEC decisions 196, 198, 199, 197 and 200). **Part B (2026-11-21):** the Known
limits are **four openable groups** (**Scanned pages**, **Pictures**, **Files and sizes**,
**Word**), each one a native `<details>`, closed by default, and the limits are said in **one
line** that holds every number. **A picture over the 120 megapixel ceiling** is refused with the
owner's message ("This picture is X megapixels. DiffDoc opens pictures up to 120 megapixels."), and
not with the unsafe message (decision 198 (c)). **Part C (2026-11-21):** the **Privacy section
exists** (the top bar's Privacy link went nowhere before), it shows the **"How to check this
yourself"** text word for word, lists the four tools the site loads from its own site with the nine
licences served beside them, and says that DiffDoc needs the internet to load its tools and never
sends your files; the **About section** says what DiffDoc does, the eight formats and what it
costs, and holds the Known limits of Part B. Stage 12 added the Text & Code family (decision 206).
The one developer sentence ("the page workers take turns") is gone (decision 199). **Part E
(2026-11-21):** **seven browser checks take `--browser
chromium|firefox|webkit`** and every difference is written down (`review-shots/s11-e.md`), line for
line. **The two real bugs are fixed**: in **WebKit** a drag in a picture pane started a text selection
that ran on into the text outside the pane, so the default of the pointer down is prevented there
and the pane is focused by hand (decision 200 (c)); and with an **SVG result** the **Export Report
button was briefly on while the picture on screen was still the old drawing**, so the picture and
the draw it came from are now kept together and the export stays off until the new drawings are
ready (decision 200 (c2)). **Two differences are the tools' or the
browser's doing, not the site's**: Playwright's own screenshot helper inserts an inline `<style>`
element and WebKit reports it against our policy while Chromium and Firefox do not, and Firefox
asks every page for a favicon, which the HTML export's own strict policy refuses. **The two phone
fixes are in**: `-webkit-touch-callout: none` on the picture panes (**not tested on a real
iPhone**: the owner has none and no Mac, so no real Safari and no real iPhone is ever run), and
**a phone's result page has ONE scroll** (the change list is part of the page under 1024 px), with
a check line that runs in all three browsers. **The owner's phone test is written down**
(`docs/PHONE_TEST.md`); the stopwatch figures are the owner's and are not measured here.

**What Stage 10 hands to Stage 11** (SPEC decision 195 (h)):
- **The phone stopwatch test** (the plan's section 8.2, `docs/STAGE10_PLAN.md`): on the owner's
  own Android phone, with a stopwatch, each timed twice and both figures written down: a **12 MP
  photo pair** (against the target of 3 s on the development machine), a **switch re-compare on a
  long document** (a 300-page Word file, against the target of under 10 s), a **1 MB Markdown
  file** (against the reading limit of SPEC decision 188: **well under 60 s**; the file is
  `answer-key/pairs/md-08-one-mb/old.md`, built by `scripts/build-hostile-files.mjs`), and the
  **reading of a scan**. The phone's browser and version are written down with the figures.
- **The "How to check this yourself" text** (`MESSAGES.howToCheckYourself`): it is final and it is
  shown nowhere yet. Stage 11 builds the **Privacy page** that shows it. It makes no promise about
  working offline (there is no offline cache in V1).
- **`node scripts/fetch-pdf-font.mjs`** in the launch steps: the PDF report's Noto Sans font is
  not in the repository, so a release needs it fetched (with its SHA-256 check) and its licence
  served beside it.
- **The stress suite before a release**: `node tools/stress/run.mjs --mode node` and `--mode
  browser` (the seed is printed with every run). It is **not** part of `npm run check`, so it is a
  line of the release checklist.
- **The after-Cancel memory reading** (`tools/browser-checks/pdf-pages.mjs`): the owner accepted it
  as the browser's own memory (SPEC decision 192 (f')), and **if it fails once, it is run again**.
  The bound is never raised and the check is never skipped.

- **Testing:**
  - Run the full answer key and measure accuracy: missed changes and false alarms.
  - Try every major browser and phone.
  - Check it works with a keyboard and a screen reader.
  - Show changes with a symbol as well as colour, for colour-blind users.
- **Polish:** match the mockup, finish dark mode, and add friendly loading, empty and error screens plus About and Privacy pages.
- **Launch:**
  - Put it online and run a beta with real users.
  - Collect feedback, then open it to everyone.
  - Lead the launch message with the privacy promise and the all-in-one angle.
- **Preview link, deploy and CI:** every change gets a preview link and is checked in CI. Needs a GitHub remote; until then the local pre-commit hook does the check.
- **The security header (SPEC decision 140):** the host must send the Content-Security-Policy as an HTTP header on every response, from `apps/web/public/_headers` (copied into `dist/`). A meta tag alone does not reach the comparison worker. A host that cannot send the header is not allowed.
- **About page:** lists what DiffDoc does not compare yet (the known limits in decisions 43, 54-56, 70, 72, 74, 79, 80, 88, 97, 102 (an edit thinner than 3 pixels is not found in a resized picture), 106 (in a JPEG pair, a colour-only change smaller than 2 × 2 pixels is weakened), 111 (after a move, a few tiny extra changed areas may appear; a very sparse picture can be read as a turn), 117 (an edit over a smooth area, such as clear sky, may be shown as Area added or Area removed instead of Area changed), 124 (on pictures of different sizes, a blur or sharpening of one region is not reported, and a sharper picture that was also moved can still show many tiny areas), 123(c) (an animated WebP shows one still frame), 129 (on pictures of different sizes, an edit lying wholly within 4 pixels of the edge is not reported) and 149(k) (in Word: only the PNG copy of an SVG picture is compared, so a change to the SVG part alone is not seen; crop and recolour settings are not compared; charts, SmartArt, drawn shapes, and pictures in text boxes, footnotes, endnotes and comments are not compared)). No new result-screen notices.

**Known issues, pictures (Stage 5 Parts F and G).** (a) At some fractional ratios between the two pictures' sizes, 1 to 2 stray tiles appear. **Traced and mostly fixed in Stage 11 Part G2 (decision 203).** The cause was the sharpness fit's search (decision 124): its score is the median over the voting tiles, and when the softening of the resampling shows in only some of them the median sits at exactly 1, so the search stopped before the sigma that clears the tiles. **The search now goes over the whole range** (the measured pair: **13 tiles before, 0 after**; `npm run eval` 163 pairs at 0 / 0 and `node scripts/check-picture-identical.mjs` 1084 comparisons with 0 differences). **Still open: at small sizes two tiles are reported**, and their cause is different: a sharp line lands between two frame pixels, so the resampling moved it by half a pixel, and no blur removes that. Removing it would mean changing the picture comparison's core (decisions 95 and 102), which is the owner's call. (b) **The iOS long-press callout: fixed, not tested on a real iPhone.** The fix is in Stage 11 Part E (decision 200 (d): `-webkit-touch-callout: none` on the picture panes and on the pictures in them). The owner has no iPhone and no Mac, so **no real Safari and no real iPhone is ever run**, and the fix is not tested on a real iPhone. (c) **The nested scroll on a phone: fixed (Part E).** A TXT result on a phone had a scroll box inside the scrolling page; under 1024 px the change list is now part of the page, so a phone's result page has one scroll (decision 200 (e)).

**Wording, pictures (Stage 5 Part G2).** (a) A crop shows only "Dimensions changed" (decision 92), so a user who cut part of the picture away sees no word about the cut. **Not in V1** (the owner's answer of 2026-11-20): it is in **the "Later" list below**, with the reason. (b) A warm colour grade under the cut-off shows "No differences found.", although a user may expect "colours changed". **Not in V1** (the owner's answer of 2026-11-20): it is in **the "Later" list below**, with the reason.

**Known issue, forced-colours mode (Stage 5 Part F2 review).** Focus rings are drawn with `box-shadow`, which Windows forced-colours (high contrast) mode removes. **Fixed in Stage 11 Part G** (decision 202): in that mode every focused control draws its ring with an `outline` in the system's own highlight colour, and the check `tools/browser-checks/forced-colours.mjs` fails when a control has no ring.

**Known gap, browsers and touch (Stage 5 Part F2 review).** Firefox, Safari and real phone touch for the five picture views (slider drag, pinch) were never run.

---

## Stage 12. Text & Code

**The plan is written** (2026-11-24, branch `claude/s12-plan`): `docs/STAGE12_PLAN.md`. **PLAN
ONLY: no product code, no test change, no answer-key change.** The plan has twelve parts (A the
plan, **B the red GitHub check first and then the measurement**, C the recognition rules, D the
line reader, E the views and the syntax colours, F Paste text, G the homepage, H the limits and
the wording, I the answer key, J the safety, K the exports and the checks, L the SPEC and the
ROADMAP) and **seven questions for the owner, all answered on 2026-11-24** (the answers are in
the plan's section 1a).

**What it is.** The Text & Code family: plain text and writing, Markdown and prompts and
instructions, programming, web and markup, data and settings and API, and shell and project
files. **Prompts are not a file format:** a prompt is compared as the file type it is in. The
family is read as text and **nothing in it is ever run** (no `eval`, no `new Function`, no
`innerHTML` anywhere in the engine or the site; the security policy forbids them in the browser
too). **"Paste text" is part of Stage 12:** two boxes on the home screen, the old text and the
new text, compared without any file.

**What today's text engine does (measured on 2026-11-24, the probes are in the plan).** The
plain-text reader drops the blank lines (a paragraph is a run of non-blank lines), keeps the
leading spaces, the tabs and the trailing spaces, and makes CRLF and LF and a missing final
newline the same file. A change of indentation, of a tab or of the trailing spaces **is** a
change card (Minor, and the Ignore spacing switch hides it). A change of **one blank line** is
**two** cards (a Paragraph added and a Text changed), because the blank line splits the
paragraph. A code file read as text gives **one card for the whole paragraph**, so Stage 12
builds **a line reader**: one block per line, so a change names its line.

**The catalogue** (every ending and every name, each exactly once, in the plan's section 4): the
**prose** endings (`txt`, `text`, `rst`, `adoc`, `asciidoc`, `org`, `tex`, `bib`) keep the reader
they have; **everything else that is not Markdown gets the line reader**, so `log`, `out`, `err`,
`diff` and `patch` get it too (a log has no blank lines, so the paragraph rule would make one
paragraph of the whole file); Markdown keeps the CommonMark reader; `mdx` is read as plain text;
**HTML is read line by line** and is **never parsed and never drawn**; the JSON path engine and
the XML element engine are **not** in Stage 12 (they are in "Later").

**The owner's answers of 2026-11-24** (word for word in the plan's section 1a): **any two Text &
Code files may be compared** (`.txt` with `.py`, `.md` with `.js`); when both files use the same
reader that reader is used, and when they would use **different** readers **both** are read by
the **line reader**. The changed **words** inside a line are marked, as they are today. The code
family gets **three new labels: "Line added", "Line removed", "Line changed"**. JSON and XML
stay as **lines** for now. The owner **wants** the syntax colours but must **see** them first:
**there is no new "Code" tab**, the colours go inside the existing views, and **Part E
takes the real screenshots first** (a real `.js` file of at least 40 lines and a real `.py` file,
with and without the colours, light and dark, 1400 px and 390 px) and **stops there until the
owner picks**. **"Paste text instead"** is a small disclosure under the two upload boxes: **10
MB, read as plain text through the TXT reader**.

**Done (2026-12-07).** All twelve parts are built (SPEC decision 206; the stage report is
`review-shots/s12.md`). **A** the plan; **B** the two red GitHub workflows made green (the layout
test's helper and the answer key's runner now pass pdf.js's standard fonts, and the nightly makes
the oversized PDF, the mockup pair and the two export pairs on demand) and the probes of the plan's
section 3 moved into the repository as `tools/probe-text.mjs` (**15 of 15 probe runs match**);
**C** the catalogue of 156 endings and names, each exactly once, in six groups (126 endings, 28
whole names, 2 name patterns; 11 of class (1), 9 of class (2), 136 of class (3)); **D** the line
reader, one block per line, with the four labels "Line added", "Line removed", "Line changed" and
"Line moved"; **E** the syntax colours inside the views that already exist (refractor 5.0.0, every
grammar, a chunk of its own, drawn only when both files of the pair are 100 KB or less) and the
code family's limit of 1 MB; **F** Paste text; **G** the homepage's four cards; **H** the limits
and the wording; **I** 25 new scored pairs; **J** 4 new scored safety pairs, the windowed list and
the long-line cut; **K** the four exports and the checks for the code family; **L** this decision.
**Final counts:** the answer key is **196 pairs** (116 find-it, 32 leave-alone, 48 safety), **192
scored** at **0 missed changes and 0 false alarms** and **3 more** by `npm run eval:slow`; the
engine's own tests **896, 896 pass, 0 fail**; the web tests **34 files, 473 tests**; the export
check **8,629 checks, all passed**; the walk **569 checks**; the privacy proof **157 checks**; the
keyboard walk **126 checks in each of the three browsers**; the names and colours **48 checks in
each**; the home screen **269 checks**; the code view **85 checks**; the dark mode **162 checks**;
the states **30 of 30**; the safety check passed. **What stays open:** a table cell over
`LIMITS.longLineChars` is not cut (it is in the "Later" list below). **Stage 11's Part H2 (the live
checks) is still open**, and so are Part I (the launch), the owner's phone test and the owner's NVDA
test; they all come after Stage 15.

---

## Stage 13. More Documents

**ODT and RTF first, then DOC.** The same family as today's Word documents, with the same page
and size limits (300 pages, 50 MB). The pairing rule stays: a document is compared with the same
format. This stage is **not planned in detail yet**: the plan is written when the stage starts,
after Stage 12's own parts are done.

**The plan is written (2026-12-08): `docs/STAGE13_PLAN.md`, on branch `claude/s13-plan`; it is a plan only, the owner has answered all its questions (13.1 to 13.17), and Part B is next.**

**Done (2026-12-16, SPEC decision 208).** All the parts are built; the stage report is
`review-shots/s13.md`, and the owner's answers are 13.1 to 13.37 in the plan. DiffDoc compares **ODT
with ODT, RTF with RTF and DOC with DOC**, each with its own format only, with three readers of our own
(DOC on `cfb` 1.2.2, the one new dependency) and the labels and views of a Word file. **Final counts:**
the answer key is **283 pairs** (153 find-it, 45 leave-alone, 85 safety; 87 of them new), **279
scored** at **0 missed changes and 0 false alarms** and **3 more** by `npm run eval:slow`; **1,016
engine and script tests**, all pass; **34 web test files, 473 web tests**, all pass. **What stays
open** is in the "Later" list below and in SPEC decision 208 (k).

---

## Stage 14. Spreadsheets

**XLSX, XLS, ODS, CSV and TSV, with a cell-by-cell engine.** A spreadsheet is compared cell by
cell: the cells that changed, where they are, what they held and what they hold now. CSV and TSV
are **not** in Stage 12 for this reason. The plan is written when the stage starts.

---

## Stage 15. Presentations

**PPTX and ODP.** A slide is compared as a slide: the text that changed, the pictures that
changed, the slides that came and went. The plan is written when the stage starts.

---

## What the finished product feels like

A user opens DiffDoc and sees **"Compare your files"** with two boxes. They drop in the old file and the new file and click **Compare Files**. Nothing is uploaded; it all happens on their device. If a file is scanned, DiffDoc notices and reads it automatically.

A few seconds later they see:

> **27 changes detected · 🟢 12 added · 🔴 8 removed · 🟡 7 modified**

Below that:
- **A change list** where each entry shows its location ("Text changed — Page 4", "Page moved — Page 3"). Image changes show small crops of before and after.
- **View tabs:**
  - documents: side-by-side, redline/unified, text view and raw changes
  - images, PDF pages and SVG: side-by-side, overlay, slider, fade and flicker
  - SVG: a source view of what changed inside the file
- **Previous/next, search, filters by change and by content type, groups**, a **hide formatting changes** switch, **ignore minor differences** switches and an **image sensitivity** slider.
- **Export** as a PDF report (with a summary page first), PNG, HTML or JSON.

Simple outside. Powerful inside.

---

## What's in V1 and what's later

**V1 must-have:**
- All 8 formats: documents compared with the same format, raster images (PNG, JPG/JPEG, WEBP) with each other, SVG with SVG. Stage 12 added the Text & Code family (decision 206).
- Clear file and page limits, checked before comparing.
- **Documents:**
  - text, formatting, images, layout, pages
  - page reordering
  - moved content
  - headers and footers
  - document details
  - OCR (English), with scans detected automatically
- **Images:**
  - numbered change areas with before/after crops
  - pixel changes
  - automatic alignment (shift, scale, rotation)
  - metadata
- **SVG:** visual comparison and inside-the-file comparison.
- **Views:** side-by-side, overlay, slider, fade, flicker and redline, plus text view and raw changes from the mockup.
- **Navigation:**
  - change list, jump to change, previous/next
  - search
  - filters by change type and content type
  - grouping
  - ignore minor differences (including formatting-only), image sensitivity
  - synced scrolling
- Summary counts and locations.
- **Exports:** PDF report with a summary page, PNG, HTML, JSON.
- Fully browser-based (local-first) processing and the privacy promise, plus security, speed and dark mode.

**V1 nice-to-have:**
- The optional server helper (exact Word layout, files above the limits, heavy OCR), built only after every must-have is done.
- Offline install.
- A change-marker strip beside the scrollbar.
- Minor image noise shown faintly, real changes strongly.
- Manual nudging of image alignment.
- A custom ignore list for words, dates or codes.

**Later:**
- Saved comparisons and private share links.
- Merge and review, comments, accept/reject.
- Three-way comparison.
- API and collaboration.
- The extra formats shown in the mockup.
- More OCR languages (the OCR step is already built for this).
- Comparing a Word file with a PDF.
- **The formats that come after Stage 15, if they ever come** (the owner's decision of
  2026-11-24): **EPUB, EML, MSG and XPS**. They are "later, maybe", not planned work.
- **A JSON reader with one card per value and its path** ("settings.timeout") and **an XML reader
  with one card per element** (Stage 12, plan question 12.4). Stage 12 reads JSON, YAML, XML,
  HTML and the settings files as **lines**, which finds every change but does not name the value
  that changed in a structure. A path engine is more work and needs its own parser that keeps the
  line of every value.
- **A crop that shows only "Dimensions changed"** (decision 92, the ROADMAP's "Wording, pictures" (a)):
  a user who cut part of a picture away sees no word about the cut, and the picture's own size is
  all that is reported. **Why it is not in V1** (the owner's answer of 2026-11-20, the plan's section 10
  item 6): the cut is a change of the picture's own metadata and not of its pixels, so the engine has
  nothing to compare; saying more would need a new change label and a new card, and V1 has one label
  per kind of change. It comes after V1, with the label and the card.
- **A warm colour grade under the cut-off that shows "No differences found."**: a picture whose
  colours are all a little warmer reads as unchanged, although a user may expect "colours changed".
  **Why it is not in V1** (the owner's answer of 2026-11-20, the plan's section 10 item 6): the
  slider's cut-off is the user's own setting, and a colour change under it is a change the user has
  asked not to see. Saying "colours changed" for it would be a new verdict beside "No differences
  found.", and the verdict must stay the one the accuracy promise is about. It comes after V1, with
  the wording.
- **A table cell over `LIMITS.longLineChars` is not cut** (Stage 12 Part K, round 5): a table cell
  is still drawn whole, in every view, although a line over the limit is drawn shorter. **Why it is
  not in V1:** a cell is not a line, and the owner's answers 12.32, 12.42 and 12.44 speak of lines;
  cutting cells would need a rule of its own. It comes after V1, with that rule.
  **Still open after Stage 13**: the tables of ODT, RTF and DOC files are drawn the same way.
- **The four answer-key pairs made with LibreOffice** (Stage 13, 13.16: `real-01-odt-from-libreoffice`,
  `real-02-rtf-from-libreoffice`, `real-03-doc-from-libreoffice` and `real-04-odt-resaved`). **Why they
  are not made:** LibreOffice is not installed on the owner's PC, and the owner installs it himself.
  `soffice --version` on 2026-12-16 prints: `/bin/bash: line 2: soffice: command not found`. Until they
  are made, the three readers are checked only on files our own generator writes.
- **The `npm audit` advisory of `dompurify`**, an optional extra of jsPDF. **Why it waits:** the build
  check (`scripts/check-build.mjs`, run by `npm run build`) proves that `dompurify` is not in the built
  site ("The site carries none of jsPDF's optional extras: html2canvas, dompurify, canvg, core-js."), so
  the advisory does not reach a user; changing a dependency is the owner's call. The output on
  2026-12-16 (only its blank lines are left out), which also names `semver` (it comes with `sharp`, which only the development tools use,
  and the same check proves that `sharp` is not in the site):

  ```
  $ npm audit
  # npm audit report
  dompurify  <3.5.0
  Severity: high
  DOMPurify SAFE_FOR_TEMPLATES bypass: nested <form> makes a template expression reassemble when sanitized output is reparsed - https://github.com/advisories/GHSA-hrxw-jjj6-2g2j
  fix available via `npm audit fix`
  node_modules/dompurify
  semver  7.0.0 - 7.8.5
  Severity: moderate
  node-semver has Regular Expression Denial of Service (ReDoS) in range parsing - https://github.com/advisories/GHSA-rfgr-cjwv-66j6
  fix available via `npm audit fix`
  node_modules/semver
  2 vulnerabilities (1 moderate, 1 high)
  To address all issues, run:
    npm audit fix
  ```

- **The docs' references to old commit numbers** (the history was rewritten on 2026-12-16; the plan of
  Stage 13, section 1b): every commit number written before that day points to the private archive
  `diffdoc-old`. **Why they are not rewritten:** they are a historical record and they still exist in
  the archive; the map from the old numbers to the new ones is kept by the reviewer.

**Not planned** (the owner's decision of 2026-11-24): **PST, INDD, PUB, PAGES, KEY, NUMBERS, MOBI
and AZW3.** These are in no stage, and no stage is planned for them. A format only comes back if
the owner asks for it.

---

## How this fits CloudCLI

- Each stage becomes a set of small, clear tasks, and each task has a "done when" check.
- The answer key from Stage 1 lets CloudCLI test its own work automatically, including accuracy.
- This roadmap, the decisions and the shared-language description sit in the project, so every build session starts from the same blueprint.
- V1 nice-to-haves are built as optional switches, so they never hold up the must-haves.
