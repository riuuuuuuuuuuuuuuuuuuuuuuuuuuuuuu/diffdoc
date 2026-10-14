# Stage 4 plan: Word (Part B) and PDF (Part C)

**State (2026-10-13): Stage 4 is done.** Parts A (Markdown), B (Word),
C (PDF) and D (File details panel, final checks, cleanup) are done. Word and
PDF work on the website. Every Word pair in the answer key
passes and is scored (docx-01 to 04, 06 to 10, unsafe-03, unsafe-06,
unsafe-07); docx-05 (images in Word) stays with Stage 6. The decisions Part B
made are SPEC Stage 4 decisions 45 to 61.

Library facts below were checked against the npm registry and the published
packages on 2026-10-11. Sizes are the package's own files, before our build
removes what we do not use.

---

## 0. Answer-key checks (done)

**Fixed (commit "Answer key: fix docx generator escaping").** `w_para` in the
generator escaped ready-made run XML into visible text in `docx-01`, `docx-02`
and `docx-07`. The generator is fixed and the six files regenerated; checked
with python-docx: docx-02's new file has "estimates" in red (FF0000) and the
old file has no colour; docx-07's footer has real PAGE and NUMPAGES fields,
cached "Page 1 of 3" (old) and "Page 3 of 3" (new). Expected answers are
unchanged. Note in `answer-key/README.md`.

**Also done:**

- The `files.*.bytes` sizes in those three `expected.json` files now match
  the regenerated files (commit 8b24ab9, approved: a size is a fact about the
  file, not an answer).
- `pdf-11-scanned-vs-digital`: the digital old file now has the same title as
  the scanned new file, "Scanned document", so no accidental Document property
  changed can appear (commit 635e413). Every Word and PDF pair was checked for
  differences in title, subject, author, keywords, description and category;
  none remain in a pair that is compared.

Every other docx and PDF pair was checked with python-docx and pdfminer.six
and matches what its expected.json relies on (see the report of 2026-10-11).

---

## 1. Word

### 1.1 The constraint

The comparison runs in a web worker (IN-9, PERF-1). A worker has no
`DOMParser` and no `document`, so any library that needs the DOM is out, and
the Stage 2 choice of "fflate + the browser's DOMParser" has to change its XML
half.

### 1.2 Options compared

| | A. fflate + saxes, our own WordprocessingML reader (recommended) | B. mammoth | C. docx-preview |
| --- | --- | --- | --- |
| What it is | fflate 0.8.3 unzips; saxes 6.0.0 is a streaming XML parser; we read the parts we need ourselves | Converts .docx to HTML or plain text | Renders .docx into the page's DOM |
| Size (package) | fflate 797 KB, saxes 164 KB (+ xmlchars). Bundled, we use a small part of each | 1.67 MB, plus jszip, @xmldom/xmldom, underscore, lop and others | 978 KB plus jszip |
| Runs in a worker | Yes: pure JavaScript, no DOM | Yes (uses @xmldom/xmldom, not the browser DOM) | **No**: it builds DOM elements |
| Licence | MIT, ISC | BSD-2-Clause; its jszip is MIT or GPL-3.0 | Apache-2.0 |
| Security | We control every limit: entries are inflated in small chunks and counted, so a zip bomb is stopped after a few MB, whatever its headers claim. saxes never fetches external entities or DTDs | jszip inflates whole entries with no size limit, so the zip-bomb pair would be inflated in full before anything can refuse it | Renders untrusted content into the page; ruled out anyway |
| Formatting (bold, italic, underline, font, size, colour) | Yes, from run properties, character styles, paragraph styles and document defaults | No: by design it keeps meaning, not looks (bold and italic only, as `<strong>`/`<em>`) | Yes, as CSS |
| Headings | Yes, from paragraph style and outline level | Yes | Yes |
| Lists | Yes, from numbering properties | Yes | Yes |
| Tables | Yes, rows and cells | Yes, as HTML | Yes |
| Images | Yes, the media parts and their display size (Stage 6 compares them) | As data URLs | Yes |
| Headers and footers | Yes, each header/footer part, per section | **No**: its README documents no header or footer support | Yes |
| Document properties | Yes, from `docProps/core.xml` | No | Partly |
| Page breaks | Yes: hard breaks, page-break-before, section breaks, and Word's last-rendered page breaks | No | Drawn, not reported |

**Recommendation: A.** It is the only option that runs in our worker, gives
every fact section 3 needs (headers, footers, formatting, page breaks), and
lets us refuse a zip bomb safely. The cost is writing the reader ourselves,
but WordprocessingML for these needs is a small, well-documented subset.

### 1.3 Where a Word block is (section 5, DOC-12)

Word does not store page numbers; pages exist only when Word lays the file out.
The reader counts pages from what the file does store:

- a hard page break (`<w:br w:type="page"/>`),
- "page break before" on a paragraph or its style,
- a section break that starts a new page,
- Word's own marker of where it last broke the page (`<w:lastRenderedPageBreak/>`),
  which Word writes on every save but generated files usually lack.

Counting follows decision 45: a last-laid-out marker right after another
boundary, with no visible content between, is the same boundary; two hard
breaks in a row are two; page-break-before at the top of a page adds nothing;
a continuous section break is no boundary; the body's final section
properties are no break; headers, footers, text boxes and deleted text never
count. If the file has any boundary, every block gets "Page N" (1 plus the
boundaries before its first visible content). A Word page number therefore means "the page as Word last laid
out the file" (decision 42). If it has none, the page is not known and every
block gets `Under "heading"`: the text of the nearest heading above it, or
"Start of document" when there is no heading above it (decision 39, a small
extension of section 5, added to `location.ts` in Part B). `docx-01` has no
breaks and expects `Under "2. Timeline"`; `docx-07` has two hard breaks and
three pages.

### 1.4 Zip protection

Each check runs twice: first on the sizes the zip's file list declares
(before anything is inflated), then on the real bytes while unpacking. The
declared numbers are never trusted alone: every entry is inflated in chunks of
16 KB and the real output is counted, so the most a single chunk can produce is about 17 MB (deflate's
limit is roughly 1,032 to 1).

Approved (decision 40), and now in `limits.ts`:

| Check | Limit | Why this number |
| --- | --- | --- |
| Files in the zip | 2,000 | A real Word file has 10 to a few hundred parts. Read from the file list at the end, before anything is inflated |
| Total unpacked size | 200 MB | Four times the 50 MB file limit. Images do not compress, so a 50 MB file of pictures unpacks to about 50 MB; text XML for 300 pages is a few tens of MB |
| How well an entry is compressed | Over 100 to 1, once it has unpacked past 20 MB (decision 62; first 1 MB) | Word XML compresses 5 to 30 to 1, rarely 60. The answer-key bomb is about 1,000 to 1 (1 MB to over 1 GiB) |

Decision 49 fixes how: fflate's synchronous streaming `Inflate` only (never
its async functions, which start workers from blob URLs), 4 KB of packed data
at a time, and the unpacked bytes streamed through a `TextDecoder` straight
into saxes, so no part is ever one string. Unpacking stops at the first chunk
over any limit, or over the size the zip declared for that file. Decision 48
adds three refusals for every part read: a DOCTYPE, nesting deeper than 256
levels (`LIMITS.xmlMaxDepth`), and two entries with the same name.

A file named .docx that is a Compound File container with an EncryptedPackage
stream is a password-protected Word file: "This Word file is
password-protected, so DiffDoc can't open it. Remove the password and try
again." (decision 47, pair `unsafe-06`). Without that stream it is damaged.

Only the parts we read are inflated (document, styles, numbering, headers,
footers, relationships, core properties; images in Stage 6). A zip refused by
these checks gets "This file couldn't be opened safely, so DiffDoc stopped."
(`unsafe-03`). A zip that cannot be read at all, or XML that does not parse,
gets "This file is damaged and couldn't be opened." 

### 1.5 Reading the rest

- Every piece of text is read (decision 46): hyperlinks, content controls,
  smart tags, simple fields, inserted and moved-to text, custom XML, and the
  first `mc:Choice` of `mc:AlternateContent` (never `mc:Fallback`). Tracked
  changes read as if accepted; deleted and moved-from text is left out. Field
  codes are never text; field results are. Tabs, line breaks, non-breaking
  and soft hyphens as decision 46 says. Footnotes, endnotes, comments and text
  boxes are not read (decision 52, a known limit).

- Main document: found through `_rels/.rels`, not by name.
- Headings: paragraph style with an outline level, or the built-in `HeadingN`
  styles. Level from the outline level.
- Lists: paragraphs with numbering properties; level from `w:ilvl`, ordered or
  not from the numbering definition.
- Formatting: run properties, over character style, over paragraph style, over
  document defaults. Colour "automatic" when none is set. Card values follow
  decision 37: wording for bold, italic and underline; the property's own old
  and new values for font, size and colour, written as decision 53 says.
  Bold and italic are toggles (paragraph and character style cancel out).
- Lists: a bullet becoming a number, or a change of nesting depth, is not
  reported (decision 43, a known limit).
- What is not compared is said on the result (decision 64): pictures (until
  Stage 6) and notes, comments and text boxes (never, decision 52).
- Tables (decisions 54 and 55): rows and cells in order, merged and tracked
  rows as decision 54 says, nested tables read into their cell. The first row
  names the columns for Table row changed (`docx-03` expects "Revenue (EUR)"
  and its table has no header-row flag). Tables match by shared cells and
  rows by equal cells, as decision 4 matches paragraphs.
- Theme fonts become their real typeface from the theme part (decision 53).
- Fields: PAGE, NUMPAGES and SECTIONPAGES become `PageField` inlines, in the
  body and in headers and footers, so counting up is not a change (3.6,
  `docx-07`). Their cached result is shown, never compared (decision 56).
- Headers and footers (decision 56): the parts each section references, with
  the first and even variants only when the file turns them on, inherited
  from the previous section where a section has none, compared by section,
  kind and variant apart from the body (DOC-8). Location "Header, page N"
  (the section's first page) when pages are known, else plain "Header".
- Page count for the 300-page limit: the larger of `docProps/app.xml`'s count
  and the boundaries counted in 1.3 (decision 50), because app.xml is only the
  file's own claim. If neither gives a count, there is no page check, and
  every other limit still applies. Checked right after unpacking,
  before any comparing. Over 300: "This Word file has 412 pages. DiffDoc
  compares up to 300 pages." (decision 38).
- Document properties: title, subject, author, keywords, description and
  category from `docProps/core.xml`. Never dates, revision numbers or "last
  modified by" (decision 41).

---

## 2. PDF

### 2.1 Options compared

| | A. pdfjs-dist 6.4.299 (recommended) | B. unpdf 1.8.1 | C. mupdf 1.28.1 |
| --- | --- | --- | --- |
| What it is | Mozilla's PDF reader | A wrapper around a pdf.js build for servers and workers | MuPDF compiled to WebAssembly |
| Size | `pdf.min.mjs` 459 KB + `pdf.worker.min.mjs` 1.26 MB (before gzip) | 2.1 MB package, contains pdf.js | 14 MB package |
| Runs in a worker | Yes, see 2.2 | Yes | Yes |
| Licence | Apache-2.0 | MIT (pdf.js inside is Apache-2.0) | **AGPL-3.0**: would oblige us to publish the whole site's source under AGPL. Ruled out |
| Security | Widely used on hostile files (Firefox). Version 6 has no `eval` or `new Function` (checked), so our policy needs no `unsafe-eval` | Same engine, one release behind whenever pdf.js updates | Native code in wasm |
| Text with positions and fonts | Yes: each text item has its string, position, size and font | Same | Yes |
| Page pictures (Stage 6) | Yes, with OffscreenCanvas in a worker | Same | Yes |
| Password and damage errors | Typed: `PasswordException`, `InvalidPDFException` | Same | Yes |

**Recommendation: A**, used directly. unpdf adds little over it and lags it.

### 2.2 Loading pdf.js under our content-security policy

pdf.js normally starts its own worker from a URL. We are already inside our
comparison worker, so we do not need a second one: importing
`pdfjs-dist/build/pdf.worker.mjs` sets `globalThis.pdfjsWorker`, and pdf.js
then runs its parsing in the same thread ("fake worker"; checked in the 6.4.299
source). Both files are bundled by Vite into our own worker file, so the policy
(`default-src 'self'`, `worker-src 'self' blob:`) is unchanged.

Options we set:

- `useWasm: false`. Version 6 ships `openjpeg.wasm` and `jbig2.wasm`, with
  plain JavaScript fallbacks. Compiling wasm would need `'wasm-unsafe-eval'` in
  the policy; Stage 4 reads text only, so we use the fallbacks and keep the
  policy as it is. Stage 6 decides this for page pictures.
- `disableFontFace: true`, `isOffscreenCanvasSupported: false` for text reading.
- No URLs to fetch: the bytes are passed in. If a PDF needs character maps
  (`cmaps/`) or standard fonts to read its text, those folders are copied into
  our build and served from our origin (PRV-2).

We check in the built site that no request leaves our origin.

### 2.3 How each requirement is met

**(a) Paragraphs and reading order, including two columns (DOC-10).** Text
items become lines (same baseline, small gaps), lines become blocks (same
left edge or indent, normal line spacing, same font size). Reading order uses
a recursive cut: find a wide vertical gap that runs the height of a region (a
column gutter) or a wide horizontal gap (between a title and the columns), cut
there, and read top to bottom, left to right. The order the PDF draws text in
is ignored. `pdf-03` draws the right column first on purpose.

**(b) Headers and footers (DOC-8).** A line is a header or footer when it sits
in the top or bottom band of the page (suggested: 10% of page height) **and**
the same line, with its numbers ignored, appears in that band on at least half
the pages. Repeated identical edits are one change located at the first page,
marked as running throughout (3.6, `pdf-08`). A number that equals the page's
own number is a page number and is not compared; any other number, like a
total ("of 3"), is. A one-page PDF has nothing to repeat, so its bands stay in
the body.

**(c) One continuous story (DOC-11).** Body blocks of all pages are joined in
order into one story before comparing. A block that ends a page and the block
that starts the next page are joined into one paragraph when the first does
not end a sentence, or the second starts in lower case, or they share font,
size and left edge. A hyphen at the break is removed when the word continues.
Headers and footers are removed first, so they never sit in the middle of a
joined paragraph. `pdf-02` breaks a paragraph across pages at a different point
in each file and must give no changes.

**(d) A page number on every change (DOC-12).** Every character keeps the page
it came from. A card is located at the page of its first changed word (or the
block's first page for whole-block cards). `pdf-01` expects "Page 2".

**(e) Password-protected PDFs.** pdf.js raises `PasswordException` when a file
needs a password to open. We show "This PDF is password-protected, so DiffDoc
can't open it. Remove the password and try again." We never try passwords. A
PDF with only an owner password (restrictions but readable) opens normally.

**(f) Damaged PDFs.** `InvalidPDFException`, any other parse error, or a file
with no readable pages gives "This file is damaged and couldn't be opened."
(`unsafe-01`). Any unexpected error inside pdf.js is caught in the reader, so
the page never crashes (PRV-7).

**(g) The 300-page limit.** The page count is read when the file is opened
(`numPages`), from the cross-reference table, before any page's content is
parsed. Over 300 gives "This PDF has 412 pages. DiffDoc compares up to 300
pages." (IN-5: before comparing, never halfway). The 50 MB check already ran
earlier, at the front desk. This lives in the PDF reader, the first thing it
does after opening.

Document properties come from the PDF's information dictionary: title, author,
subject and keywords (decision 41; a PDF has no description or category
there). Formatting (bold and italic from font names, size from the
text matrix) is read but treated carefully; see risks.

---

## 3. Risks

| Risk | Where | What catches it |
| --- | --- | --- |
| Text that flows onto the next page is reported as changes, because a joined paragraph is split wrongly or a header lands inside it | PDF | `pdf-02` (leave-alone), plus unit tests with paragraphs split at many points |
| Columns read in the wrong order, or a title taken as part of a column | PDF | `pdf-03` (`ordered: true`) |
| A header or footer missed, or body text taken for one; page numbers compared | PDF | `pdf-08`, and every PDF pair, where a misplaced header would show up as Paragraph added/removed |
| Formatting read from PDF font names gives false Formatting changed cards (subset fonts like `ABCDEF+Arial-Bold`, synthetic bold) | PDF | No answer-key pair covers PDF formatting; every PDF find-it pair would show it as a false alarm. Unit tests on font names |
| Style inheritance done wrong gives false or missed Formatting changed | Word | `docx-02`, and `docx-01`/`docx-08`, which must show no formatting cards |
| Page or heading location wrong | Word | `docx-01`, `docx-05`, `docx-08` locations |
| Fields (PAGE) compared as text | Word | `docx-07` |
| Zip bomb inflated or page frozen | Word | `unsafe-03`, plus a test that the refusal comes after a bounded number of bytes |
| A damaged PDF crashes the worker | PDF | `unsafe-01` |
| pdf.js size slows the first comparison | PDF | Load pdf.js only for PDFs (PERF-4), checked in the build output |

---

## 4. Order

Each step is one commit, with tests, and keeps `npm run check` green.

**Part B, Word (done)**

Commits: d3d5024 (step 1), cd1b343 (2), 0d41491 (3), ac5f2cd (4), b0b921c (5),
81f7d60 (6), 2885dcc (7), d1b0bf1 (8).

1. Safe unzip: install fflate and saxes; chunked, counted inflation with the
   three limits (decisions 40, 49); the XML safety rules (48); the Word
   password check (47). `unsafe-03` and `unsafe-06` pass and are scored.
2. XML and package: read relationships, content types, the main document's
   paragraphs and runs as plain paragraphs with "Page N", "Under heading" or
   "Start of document" locations. DOCX stays in NOT_BUILT_YET until all of
   Part B is done (decision 51); the answer key reads it through
   `compareWithUnfinishedReaders`. `docx-01` passes.
3. Headings and lists from styles and numbering. `docx-08` passes.
4. Formatting from runs, styles and defaults. `docx-02` passes.
5. Tables in the reader and a table comparer (Table added/removed, Table row
   added/removed/changed/moved, cells named by the first row). `docx-03`,
   `docx-04` pass.
6. Headers, footers and page fields, and a header/footer comparer.
   `docx-06`, `docx-07` pass.
7. Document properties from `docProps/core.xml`, the page count and the
   300-page check with the Word message.
8. Word on the result screen: each row shows "p. 4" when its page is known
   and nothing otherwise (decision 44); tables as grids, headers and footers
   as bands (decision 61); DOCX off NOT_BUILT_YET (decision 60).

Large-file timing (step 8): a 300-page Word file, 10.8 MB of XML (0.3 MB
packed), 15,301 blocks including one 5,000-row table, against a copy with one
paragraph and one cell edited: about 0.5 s to read each file, 6.0 s to
compare, 7.0 s in all, 0.1 s to lay out the view.

**Part C, PDF**

PDF stayed off the website until all of Part C was done (decision 69, as
decision 51 did for Word).

- **C1 (done):** pdfjs-dist 6.4.299 (legacy build) in our worker, loaded only
  for PDFs; password, damaged, unsafe and page-limit refusals before any text
  is read; each page's lines of text with positions; properties; the
  character cap; cancel and clean-up. `unsafe-01` passes. Decisions 65 to 71.
- **C2 (done):** a page pdf.js could not fully read refuses the file; lines
  into paragraphs in reading order (columns by recursive cuts); repeated
  headers and footers with page numbers as page fields; one story across
  pages and columns; cards through the normal comparer with "Page N"
  locations; property cards; notice flags as data. pdf-01, pdf-02, pdf-03 and
  pdf-08 pass. pdf.js was proved to run in the built browser worker under the
  real security policy (Chromium; Firefox and Safari are checked in Stage 10).
  Decisions 72 to 79. A 300-page PDF compares in about 4 seconds.
- **C3 (done):** PDF on the website (decision 81), in Side by Side and
  Redline with a page on every row and running-throughout bands (decision
  82), with its two notices (decision 83). Checked through the built page in
  headless Chromium: pdf-01, pdf-02, pdf-03, pdf-08, unsafe-01, a password
  PDF, a 301-page PDF, a PDF with a page without text, and Cancel during a
  large read; TXT, Markdown and Word screens unchanged.

**Part D (done)**

Commits: 5e17d39 (step 1), 74f6e6f (2), e5f82d1 (3), and the docs and
cleanup commit (4).

1. The File details panel (spec 3.11, decision 84): name, size, format, and
   pages for Word and PDF, under the change list and inside "No differences
   found"; never a change and never counted.
2. Word header and footer bands say "(runs throughout)" when their card does
   (decision 85).
3. The real-page browser checks live in `tools/browser-checks/`, with a
   README; they do not run in `npm run check`.
4. Docs and cleanup.
5. Final check: `npm run check` and `npm run eval` (27 pairs scored, 0 missed,
   0 false alarms), and the browser checks through the built page for one
   TXT, one Markdown, one Word and one PDF pair.

**Follow-up after Part D (done)**

Commits: 2d6890e (step 1), 6b24ea7 (2), and the docs commit.

1. Change-list cards say "(runs throughout)" (decision 86), through
   `cardWhere` in `packages/engine/src/view/where.ts`.
2. A one-section Word file with a different first-page header no longer shows
   "(section 1)" on its bands (decision 87); the card already said "Header".
3. The browser checks passed from `tools/browser-checks/`; the one-off
   `~/diffdoc-perf` folder (with the C1 pdf.js probe) was deleted.
4. Docs.

**Part E, real-PDF tuning (done)**

Commits: aabdac3 (step 1), adc0ed7 (2a), ee9a6a0 (2b), 531eb47 (2c), and
the docs commit (step 4).

1. `pdf-real-01`, a ReportLab pair made by someone else, in the answer key
   (its files kept in `tools/answer-key/real/`, copied by the generator).
   Before step 2 it failed: missed 4, false alarms 4 (headings glued to their
   paragraphs, a stray "l" at the end of each bullet).
2. Paragraph building, decision 88: (a) the normal line step per font size;
   (b) a change of font size starts a paragraph; (c) bullets start a
   paragraph and are dropped. The stray "l" was our line grouping, not
   pdf.js's item order. `pdf-real-01` passes and is scored.
3. Safety: 28 pairs scored, 0 missed, 0 false alarms; no existing answer
   changed. The 300-page comparison, timed against the code before step 2
   in the same session: 2.97 and 3.00 s before, 3.20 and 2.95 s after
   (medians of five runs), within 10 percent.
4. Through the built page (`tools/browser-checks/`), `pdf-real-01` in Side
   by Side and Redline: 5 changes, headings on their own, no stray "l".
   Decision 88; decisions 68, 73 and 80 updated; `pdf-real-01` in spec
   section 10.

**Stage 4 is done.**

Part B was split in three: B1 steps 1 to 4, B2 steps 5 and 6, B3 steps 7 and
8 and taking DOCX off NOT_BUILT_YET, which happened at the end of B3
(decisions 51 and 60). PDF left NOT_BUILT_YET at the end of Part C (decisions 69 and 81). `pdf-04` to `pdf-07` (pages and layout) stay Stage 6 and
`pdf-09` to `pdf-11` (scans) Stage 7.

---

## 5. Questions

Answered on 2026-10-11 and recorded as Stage 4 decisions 37 to 44 in
`docs/SPEC.md`: the generator fix (done), Formatting changed values (37), the
Word page message and page count (38), "Start of document" (39), zip limits
(40), document properties (41), Word pages (42), bullets and nesting (43) and
Word rows on the result screen (44).

The two answer-key points raised afterwards (stale file sizes, pdf-11's
title) are done; see section 0. The user's corrections before Part B are
decisions 45 to 52. No question is open.
