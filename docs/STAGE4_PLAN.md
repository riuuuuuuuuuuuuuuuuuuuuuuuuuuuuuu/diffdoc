# Stage 4 plan: Word (Part B) and PDF (Part C)

Part A is done: the shared language can describe headings, list items, tables,
formatting, headers and footers, pages and document properties; the text
comparer handles headings, list items, Style changed and Formatting changed;
Markdown works end to end. This plan covers what is left of Stage 4. No code
for Word or PDF exists yet.

Library facts below were checked against the npm registry and the published
packages on 2026-10-11. Sizes are the package's own files, before our build
removes what we do not use.

---

## 0. Blocking: three Word answer-key pairs are broken

`docx-01-text-edited`, `docx-02-formatting-only` and
`docx-07-footer-page-numbers` contain Word markup written as **visible text**.
In `tools/answer-key/generate.py`, `w_para(content)` wraps any string in
`w_run(...)`, which escapes it. When a caller passes ready-made run XML (also a
string), that XML is escaped and stored inside a `<w:t>`. Word then shows a
paragraph that literally reads
`<w:r><w:t xml:space="preserve">All figures in this plan are estimates…`.

Effect on each pair:

| Pair | What the file really contains | What a correct reader reports | Expected |
| --- | --- | --- | --- |
| docx-01 | The unchanged "estimates" paragraph is markup text, the same on both sides | Text changed (March to May), as expected | Passes; the file is still wrong |
| docx-02 | Old: one markup-text paragraph. New: a different, longer markup-text paragraph. No colour anywhere | One Text changed | Formatting changed, colour, "estimates". **Cannot pass honestly** |
| docx-07 | The footer is markup text containing `<w:t>1</w:t>` in old and `<w:t>3</w:t>` in new. No PAGE field exists | One Footer changed | No changes. **Cannot pass honestly** |

The expected answers are right; the files do not match them. The fix is in the
generator (let `w_para` accept run XML without escaping it), then regenerate.
The `expected.json` files would not change. I have not touched the answer key.
This needs your decision before Part B (question 1).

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

If the file has any of these, every block gets "Page N" (1 plus the breaks
before it). If it has none, the page is not known and every block gets
`Under "heading"`: the text of the nearest heading above it. `docx-01` has no
breaks and expects `Under "2. Timeline"`; `docx-07` has two hard breaks and
three pages. A block above the first heading in a file with no breaks has no
heading to name (question 4).

### 1.4 Zip protection

Done while unpacking, before any XML is read. Nothing trusts the sizes the zip
claims: every entry is inflated in chunks of 16 KB and the real output is
counted, so the most a single chunk can produce is about 17 MB (deflate's
limit is roughly 1,032 to 1).

| Check | Suggested limit | Why this number |
| --- | --- | --- |
| Files in the zip | 2,000 | A real Word file has 10 to a few hundred parts. Read from the file list at the end, before anything is inflated |
| Total unpacked size | 200 MB | Four times the 50 MB file limit. Images do not compress, so a 50 MB file of pictures unpacks to about 50 MB; text XML for 300 pages is a few tens of MB |
| How well an entry is compressed | Over 100 to 1, once it has unpacked past 1 MB | Word XML compresses 5 to 30 to 1, rarely 60. The answer-key bomb is about 1,000 to 1 (1 MB to over 1 GiB) |

Only the parts we read are inflated (document, styles, numbering, headers,
footers, relationships, core properties; images in Stage 6). A zip refused by
these checks gets "This file couldn't be opened safely, so DiffDoc stopped."
(`unsafe-03`). A zip that cannot be read at all, or XML that does not parse,
gets "This file is damaged and couldn't be opened." The limits go in
`limits.ts` with the others (question 5).

### 1.5 Reading the rest

- Main document: found through `_rels/.rels`, not by name.
- Headings: paragraph style with an outline level, or the built-in `HeadingN`
  styles. Level from the outline level.
- Lists: paragraphs with numbering properties; level from `w:ilvl`, ordered or
  not from the numbering definition.
- Formatting: run properties, over character style, over paragraph style, over
  document defaults. Colour "automatic" when none is set.
- Tables: rows and cells in order. The first row names the columns for Table
  row changed (`docx-03` expects "Revenue (EUR)" and its table has no
  header-row flag).
- Fields: PAGE and NUMPAGES become `PageField` inlines, so counting up is not a
  change (3.6, `docx-07`). Their cached result is shown, never compared.
- Headers and footers: compared apart from the body (DOC-8). Location
  "Header, page N" when pages are known, else plain "Header".
- Page count for the 300-page limit: `docProps/app.xml` when Word stored it,
  else the page count from 1.3. Checked right after unpacking, before any
  comparing.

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

Document properties come from the PDF's information dictionary (title, author,
subject, keywords). Formatting (bold and italic from font names, size from the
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
| Fields (PAGE) compared as text | Word | `docx-07` (once its file is fixed) |
| Zip bomb inflated or page frozen | Word | `unsafe-03`, plus a test that the refusal comes after a bounded number of bytes |
| A damaged PDF crashes the worker | PDF | `unsafe-01` |
| pdf.js size slows the first comparison | PDF | Load pdf.js only for PDFs (PERF-4), checked in the build output |

---

## 4. Order

Each step is one commit, with tests, and keeps `npm run check` green.

**Part B, Word**

1. Safe unzip: install fflate; chunked, counted inflation with the three
   limits; bad zip gives damaged, limits give unsafe. `unsafe-03` passes and is
   scored.
2. XML and package: install saxes; read relationships, content types, the main
   document's paragraphs and runs as plain paragraphs with "Under heading" or
   "Page N" locations. Remove DOCX from NOT_BUILT_YET. `docx-01` passes.
3. Headings and lists from styles and numbering. `docx-08` passes.
4. Formatting from runs, styles and defaults. `docx-02` passes once its file is
   fixed.
5. Tables in the reader and a table comparer (Table added/removed, Table row
   added/removed/changed/moved, cells named by the first row). `docx-03`,
   `docx-04` pass.
6. Headers, footers and page fields, and a header/footer comparer.
   `docx-06`, `docx-07` (once fixed) pass.
7. Document properties from `docProps/core.xml`, the page count and the
   300-page check.
8. Word on the result screen (no line numbers; see question 9).

**Part C, PDF**

1. Install pdfjs-dist; open in our worker under the policy; password, damaged
   and 300-page refusals. `unsafe-01` passes. Remove PDF from NOT_BUILT_YET.
2. Lines and paragraphs on a single-column page with page locations.
   `pdf-01` passes.
3. Reading order with column cuts. `pdf-03` passes.
4. Continuous story across pages. `pdf-02` passes.
5. Headers and footers. `pdf-08` passes.
6. Document properties and careful PDF formatting.
7. PDF on the result screen in the document views (picture views are Stage 6).

The temporary message and NOT_BUILT_YET disappear for DOCX and PDF in steps B2
and C1. `pdf-04` to `pdf-07` (pages and layout) stay Stage 6 and
`pdf-09` to `pdf-11` (scans) Stage 7.

---

## 5. Questions

1. **Broken Word answer-key files (section 0).** May I fix `w_para` in the
   generator and regenerate `docx-01`, `docx-02` and `docx-07`? The expected
   answers stay the same; only the files change.
2. **Formatting changed values.** `md-03` gives the block's wording as old and
   new value; `docx-02` gives the property's values ("automatic", "#FF0000").
   Both fit one rule: for on/off properties (bold, italic, underline) the values
   are the wording; for font, size and colour they are the property's old and
   new values, with "automatic" for no colour set. Shall I use that rule?
3. **Too many pages in a Word file.** The section 8 message says "This PDF has
   412 pages." What should a Word file over 300 pages say? Suggestion: "This
   Word file has 412 pages. DiffDoc compares up to 300 pages."
4. **Word location before the first heading** when the page is not known.
   There is no heading to name. Suggestion: "Page 1", since content before any
   page break is on page 1.
5. **Zip limits.** Are 2,000 files, 200 MB unpacked and 100 to 1 (past 1 MB)
   right, and may they go in `limits.ts` beside the section 7 limits?
6. **Which document properties count.** Suggestion: title, subject, author,
   keywords, description and category. Not dates, revision number, "last
   modified by" or the program that made the file, which change on every save
   and would fail leave-alone pairs.
7. **When a Word page is known.** Is it right to count pages from hard breaks,
   page-break-before, new-page section breaks and Word's last-rendered page
   breaks, and to use "Under heading" only when a file has none of them?
8. **Bullets, numbers and nesting.** Markdown and Word list items changing from
   bullets to numbers, or changing depth, are not reported (Stage 4 decision
   29). Should they be a Style changed instead?
9. **Word on the result screen.** Word has no line numbers. Suggestion: the
   same Side by Side and Redline views, each row showing its page ("p. 4") when
   known and nothing otherwise.
