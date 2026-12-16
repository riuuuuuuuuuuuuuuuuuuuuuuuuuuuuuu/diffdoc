# Stage 13 plan: More Documents (ODT, RTF, DOC)

**State (2026-12-16): Stage 13 is done (SPEC decision 208; what stays open is its item (k)).** All
the parts, A to K, are built, and ODT, RTF and DOC are compared on the site, each with its own format
only. The stage report is `review-shots/s13.md`. The plan was written on `claude/s13-plan` from master
(`41a02ac`). The owner's round-2
correction is in section 1a: the new byte checks run only under `.odt`, `.rtf` and `.doc`, and every
other ending keeps master `85d13d5`'s exact answer. Every probe was run in `/tmp`
(`/tmp/s13-probe`, `/tmp/s13-probe2`, `/tmp/s13-probe3`, `/tmp/s13-probe4`, `/tmp/s13-probe5`,
outside the repository); the raw output is in the sections below and in appendix A.

**Stage 13 is the second of four new-format stages** (the owner's order of 2026-11-24): Stage 12
Text & Code (done, SPEC decision 206), Stage 13 more Documents (ODT and RTF first, then DOC),
Stage 14 spreadsheets (XLSX, XLS, ODS, CSV, TSV) with a cell-by-cell engine, Stage 15 presentations
(PPTX, ODP). **Stage 11's Part H2 (the live checks), Part I (the launch), the owner's phone test
and the owner's NVDA test all come after Stage 15.**

---

## 1. The owner's decisions so far, word for word, with their source

**1.1 The ROADMAP's Stage 13 line** (`docs/ROADMAP.md`, "Stage 13. More Documents"), word for
word:

> **ODT and RTF first, then DOC.** The same family as today's Word documents, with the same page
> and size limits (300 pages, 50 MB). The pairing rule stays: a document is compared with the same
> format. This stage is **not planned in detail yet**: the plan is written when the stage starts,
> after Stage 12's own parts are done.

**1.2 The order of 2026-11-24** (`docs/STAGE12_PLAN.md`, section 1, items 1 to 6), word for word:

> 1. **New formats are built BEFORE the launch.** Stage 11's Part H2 (the live checks), Part I (the
>    launch), the owner's phone test and NVDA test move to after the new formats. Netlify **IS**
>    connected (diffdocs.netlify.app, built from master, set to Private): it stays private until the
>    launch and is never made public before then.
> 2. **Order:** Stage 12 Text & Code; Stage 13 more Documents (ODT and RTF first, then DOC); Stage
>    14 spreadsheets (XLSX, XLS, ODS, CSV, TSV) with a cell-by-cell engine; Stage 15 presentations
>    (PPTX, ODP). Later and only maybe: EPUB, EML, MSG, XPS. NOT planned: PST, INDD, PUB, PAGES,
>    KEY, NUMBERS, MOBI, AZW3.
> 3. **Images and Vector stay exactly as they are.**
> 4. The homepage gets **four cards: Documents, Text & Code, Images, Vector**. Documents and Text &
>    Code each show a few formats and **"and more"**; tapping it shows the groups; tapping a group
>    shows all its formats. **ONLY formats DiffDoc really compares are ever shown. Nothing marked
>    "coming soon". PDF is NOT listed under word-processing.**
> 5. **"Paste text" is part of Stage 12:** paste old text in one box and new text in the other and
>    compare without files.
> 6. **Prompts are not a file format:** a prompt is compared as the file type it is in.

**1.3 What the same decisions settle for Stage 13.** From the ROADMAP's line: ODT and RTF are built
before DOC; the page and size limits are the Word ones (300 pages, 50 MB); **a document is compared
with the same format**, so this stage does not reopen the pairing rule; **Images and Vector are not
touched**; and **nothing is shown on the home page that DiffDoc does not really compare**, so the
Documents card grows by ODT, RTF and DOC only when each one is built.

**1.4 What is still the owner's to decide.** Everything in section 10: the reader of each format,
whether a document may be compared with a document of another format, the page count when a file
has no page boundaries we can count, the limits on top of 300 pages and 50 MB, the wording, how the
answer key's files are made, and whether LibreOffice is installed. **The owner answered 13.1 to 13.17
on 2026-12-08 (section 1a); no question is open.**

---

## 1a. The owner's answers of 2026-12-08

Word for word, as the owner gave them:

- 13.1: Option A. Same format only: ODT with ODT, RTF with RTF, DOC with DOC. The sub-question too: the bytes decide the format, and the pair is refused unless both real formats pair. **The detection part is corrected for names outside the three new endings below.**
- 13.2: ODT: Option A, our own reader. RTF: Option A, our own reader. DOC: Option B, OUR OWN READER on cfb 1.2.2 (SheetJS), NOT doc-codec.
- 13.3: Option A. The built site is grepped for new Function, Function(, eval( and innerHTML, and the grep goes into scripts/check-release.mjs.
- 13.4 to 13.14: Option A each, as the plan recommends.
- 13.15: Option A, but for cfb 1.2.2 ONLY, pinned exactly, with its Apache-2.0 licence served from our own site and named in the Privacy section, and npm audit clean. No other new dependency.
- 13.16: Option A. The owner will install LibreOffice himself. Never ask for or type a password for it.
- 13.17: Option C. generate.py writes the CFB container's bytes itself (the header, the FAT, the directory and the mini-FAT), with no new tool, no Node step and no new Python package. Reason: the DOC reader uses cfb, so files written by cfb would be checked by the same library that wrote them; bytes written by the generator are an independent check, and they are also the only way to make the hostile containers (the FAT cycle, too many streams, no WordDocument).

**The owner's correction of 2026-12-09 (round 2).** This supersedes the "bytes decide" part of
13.1's sub-question for every name outside the three new endings:

- a file ending in `.odt`, `.rtf` or `.doc` runs Stage 13's byte checks;
- a file with any other ending, or with no ending, gets master `85d13d5`'s exact answer, word for
  word;
- a hybrid zip holding both `word/document.xml` and an ODT `mimetype` is Word under every name, as
  it is on master;
- the hybrid refusal, and letting the bytes decide a misnamed file, wait for the part that turns the
  reader on and are open for the owner in Part F.

The rule was proved by running the same 29-file, 841-ordered-pair matrix against master and the
working tree: the whole output is identical. `packages/engine/src/intake/misnamedFiles.test.ts`
holds those master answers, and `review-shots/s13-r2/` holds the raw outputs.

**What the answers settle.** The three readers are our own code: ODT on the package reader and XML
parser we already ship, RTF on our own byte lexer, and **DOC on `cfb` 1.2.2 (SheetJS) and our own
code on top of it**. The only new dependency of the stage is `cfb` 1.2.2, pinned exactly, with its
Apache-2.0 licence served from our own site and named in the Privacy section, and `npm audit` clean.
The pairing rule is "same format only"; the detection rule is the round-2 correction above. The release check greps the
built site for `new Function`, `Function(`, `eval(` and `innerHTML`. LibreOffice is installed by the
owner himself; nothing in this stage installs it, and no password is ever asked for or typed. **The
answer key's DOC files are written by `generate.py` itself, byte by byte, with no new tool: no Node
step and no new Python package**, so the files the reader is checked on are independent of `cfb`, and
the hostile containers (the FAT cycle, too many streams, no `WordDocument`) can be made. **All of
13.1 to 13.17 are answered; no question is open.**

**What the answers change in this plan.** Section 4.3's recommendation is now the owner's answer
(our own reader on `cfb`, not `doc-codec`); section 4.3 and Part E say which streams the DOC reader
reads and what it must read, what is left out as a Known limits line, and that our own code checks
the container on the raw bytes before the bytes are given to `cfb` at all; section 9 says how
`generate.py` writes a DOC container and which pairs come from LibreOffice; section 11 carries the
new risk of a young package; and the three tables of section 4 carry "first release", "versions" and
"maintainers" for every candidate.

---

## 1b. The owner's answers of 2026-12-12

Word for word, as the owner gave them:

- 13.18 The "it compares" sentence (COMPARES in messages.ts, used by every unsupported-format message):
  "It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files."

- 13.19 The pairing refusal (cannotPair):
  "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images, or two SVG files."

- 13.20 The new formats are named ODT, RTF and DOC in the password and page-limit messages. The existing PDF and Word (DOCX) messages do not change:
  "This ODT file is password-protected, so DiffDoc can't open it. Remove the password and try again."
  "This DOC file is password-protected, so DiffDoc can't open it. Remove the password and try again."
  "This ODT file has N pages. DiffDoc compares up to 300 pages."
  "This RTF file has N pages. DiffDoc compares up to 300 pages."
  "This DOC file has N pages. DiffDoc compares up to 300 pages."
  (N is the file's own count, and 300 is read from LIMITS. RTF has no password feature of its own: write down what the reader does with a file that claims one, and add no message for it.)

- 13.21 The About sentence (aboutFormats):
  "It compares PDF and Word (DOCX and DOC) files, ODT and RTF files, text and code files (plain text, Markdown, and many kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files."

- 13.22 The notes notice, one sentence for every document format (DOCX, DOC, ODT and RTF). It replaces "...inside Word files...":
  "Notes, comments and text boxes inside document files aren't compared."

- 13.23 The Known limits line, in the Word group:
  "In a DOC file, list numbers, merged table cells, text boxes, floating objects, embedded objects and macros are not compared."
  And in the Privacy section's tools list: "cfb, which opens DOC files (Apache-2.0)", with cfb's licence served from our own site like the other licences.
  If the ODT or RTF reader leaves something out, add a matching line for it, worded the same way ("In an ODT file, ... are not compared." / "In an RTF file, ... are not compared."), and quote it in your report for the owner.

- 13.24 Misnamed files: keep today's answer. The ending decides, as now (the round-2 rule). The 25 misnamed pairs keep today's answers.

- 13.25 The hybrid zip (a file that is both a Word file and an ODT package) is refused as unsafe, with the existing MESSAGES.unsafe, under EVERY name and ending. It is the only change to the misnamed matrix: update ONLY the hybrid lines of misnamedFiles.test.ts, and show the diff.

### The owner's answers of 2026-12-13 (round 2)

Word for word, as the owner gave them:

- 13.26 A file whose ending is .odt, .rtf or .doc but whose bytes are something else (for example an RTF named report.doc) is refused with the existing MESSAGES.damaged: "This file is damaged and couldn't be opened." That is the message a misnamed .docx already gets. It replaces the self-contradicting "DiffDoc doesn't support .doc files. It compares ... DOC ..." for these cases. The misnamed matrix test changes ONLY on those lines; show the diff, and say exactly how many of the 25 misnamed cases change (the owner was told 3).

- 13.27 The one limits line: replace "a PDF or Word file up to 300 pages" with "a PDF, Word (DOCX or DOC), ODT or RTF file up to 300 pages". Every other word of the line stays as it is, and the number is still read from LIMITS.

- 13.28 The home screen's Documents card line: remove "and more", so it reads "PDF DOCX ODT RTF DOC". Change Home.test.tsx and home-shots.mjs only where they quote the old line.

- 13.29 Approved, word for word, in the Known limits:
  "In an ODT file, embedded objects and macros are not compared."
  "In an RTF file, list numbers and embedded objects are not compared."

### The owner's answer of 2026-12-13 (round 3)

Word for word, as the owner gave it:

- 13.30 An RTF file (bytes and ending both RTF) that nests deeper than LIMITS.rtfMaxDepth (256) is refused with the existing MESSAGES.unsafe: "This file couldn't be opened safely, so DiffDoc stopped." It is what a too-deep SVG, JSON or XML file already gets, and what the RTF reader itself says. It replaces "DiffDoc doesn't support .rtf files. It compares ...".

### The owner's answers of 2026-12-13 (round 4)

Word for word, as the owner gave them:

- 13.31 The one path your search found: a Text & Code file whose bytes start with the zip signature PK\x03\x04 and hold no NUL byte in the first 8,192 bytes is refused with the existing MESSAGES.damaged: "This file is damaged and couldn't be opened." That is what a binary file named .py already gets (unsafe-41). It replaces "DiffDoc doesn't support .X files" and "DiffDoc doesn't support this kind of file" on that path.
  - Update unsupportedPaths.test.ts so it holds the new answer. It must then find ZERO paths where a compared ending or a Text & Code name gets the unsupported message.
  - The misnamed matrix must not change; show the diff against 63b9a23.

- 13.32 In apps/web/src/IgnoreRow.test.tsx ONLY, every wait that uses the 1-second default (waitFor or findBy with no timeout of its own) gets an explicit timeout of 10,000 ms. The owner approved this change to a wait. Nothing else in the file changes: no assertion, no step, no test name, and no other file's test. The three tests the hook leaves out by name (decision 207) STAY left out. GitHub's Check and the Nightly still run everything.
  - Add one line about 13.32 to SPEC decision 207, saying the IgnoreRow waits are 10 s since 13.32.
  - Show the diff of IgnoreRow.test.tsx whole, so the reviewer can see that only the timeouts changed.
  - Then run that file 5 times in a row on its own, and paste each result.

### The owner's answer of 2026-12-13 (round 5)

Word for word, as the owner gave it:

- 13.33 A file named .doc whose container's sector chain cycles, or whose directory holds more entries than LIMITS.cfbEntries, is refused with the existing MESSAGES.unsafe: "This file couldn't be opened safely, so DiffDoc stopped." It is what the too-deep RTF, SVG, JSON and XML files get. A container with no WordDocument stream stays MESSAGES.damaged.
  unsafe-57 and unsafe-58 then expect MESSAGES.unsafe; unsafe-59 stays damaged. Under any ending other than .doc, these files keep today's answer (13.24).

**The reviewer's finding of the same day (Stage 13 Part H round 2), and the owner's instruction.** A
DOCX named `.odt` was compared as Word, and the pair `unsafe-51-odt-renamed` expected that. But
13.26 says: "A file whose ending is .odt, .rtf or .doc but whose bytes are something else ... is
refused with the existing MESSAGES.damaged." A DOCX named `.odt` is exactly that case; the round-3
search did not see it, because the file is accepted and not answered "doesn't support". The engine
was changed, not the pair: **under the endings `.odt`, `.rtf` and `.doc`, a file whose bytes are not
that format is refused with `MESSAGES.damaged`**, with the exceptions the owner already gave (the
hybrid zip, 13.25, unsafe; an RTF over the nesting limit, 13.30, unsafe; and the two hostile
containers of 13.33). `unsafe-51` then expects `MESSAGES.damaged`, and
`packages/engine/src/intake/unsupportedPaths.test.ts` states the answer of the front desk for each
of the three endings and each of the 28 kinds of bytes of its search, and fails when a kind that is
not the ending's own format is ever accepted.

**The reviewer's fix of the same day for `unsafe-55-rtf-huge-bin`.** At 50 MB the file was refused
for its size and never read, so it never tested what it is for: binary data inside an RTF must
never become text. The pair now holds a `\binN` group of 1,000,000 bytes (NUL bytes and the bytes of
a word that is also real text) inside an otherwise small RTF, with one real text change outside the
`\bin`; it is read under every limit, and its expected answer is that one text change only. The
file is about 1 MB, so it is stored in the repository and needs no on-demand builder.

### The owner's answers of 2026-12-14 (Stage 13 Part I2)

Word for word, as the owner gave them:

- 13.34 The 13.3 rule is enforced as "fail on anything new". The release check (scripts/check-release.mjs) greps the BUILT site for new Function, Function(, eval( and innerHTML. Today's 26 matches are written down in the check as an allow-list: each of the seven library files (by its stable name, not its hash) with its exact count. The check FAILS if a match appears in any other file (above all DiffDoc's own code), or if any library file's count grows. The site's security policy (no 'unsafe-eval') stays as it is.
  - The deploy build and the Nightly already run the release check, so this protects every deploy.
  - Prove it three ways, in a /tmp copy of the built site:
    - it passes on today's build;
    - it fails when one eval( is added to the site's own main chunk;
    - it fails when one more innerHTML is added to an allowed library file.
  - In the plan, record that the reviewer's Part I prompt wrongly said the release check already grepped the site; Part F had not added it.

- 13.35 The WebKit window bug is fixed now. On a result drawn as a window (more than LIMITS.windowRows = 3,000 rows; 12.30, 12.37), in WebKit only, jumping to a change far down (change 7 of 7, Line 3001, in Part I's probe) leaves the page at its greatest scroll, with the change's mark off-screen (-3,285 px in Side by Side, -2,699 px in Redline, -1,418 px in Text View). Chromium and Firefox are right.
  - First FIND THE CAUSE, and write it in plain words with the measurement that proves it. (For example: does the window draw the target rows before the scroll? does WebKit's scrollIntoView run before the spacer's height is right? Measure; do not guess.)
  - Then fix the site's code so the mark is on screen after the jump in all three browsers, in Side by Side, Redline and Text View, on a desktop and a phone.
  - Chromium and Firefox must behave exactly as before.
  - Add a check line to walk.mjs (or a test) that FAILS on the old code in WebKit and passes on the new: show both runs.

**The record 13.34 asks for.** The reviewer's prompt for Part I said that the release check already
grepped the built site for the four strings of 13.3. It did not: Part F had not added the grep, and
Part I found the release check without it (`review-shots/s13-i/s13-i.md`, "Waiting for the owner",
item 1). The grep is added by Part I2, as 13.34 words it: `scripts/check-release.mjs` holds the
allow-list of the 26 matches of 2026-12-14 (seven files by their stable names, each with its count
of each string), and fails on a match in any other file or on a count that grew. The proofs are in
`review-shots/s13-i2/release-check-*.txt`.

**What Part I2 found for 13.35 (measured; the probes' outputs are in `review-shots/s13-i2/`).** Two
faults of the window, both in the site's own code:

1. **The spacers were set after the layout was read.** When a jump moves the screen, the window
   draws a new set of rows. React puts the new rows in the page first, and the window's layout effect
   then measured where its box is (`getBoundingClientRect`) **before** a second layout effect gave the
   two spacers their new height. That measurement made the browser lay out a page that held the new
   rows and the OLD spacer: a page about 21,000 px shorter than it should be (Side by Side on a
   desktop: 109,858 px instead of 130,847). WebKit moves the scroll right then to the greatest scroll
   of that short page (126,046 to 108,858), and the scroll does not come back when the spacer grows a
   moment later; Chromium and Firefox keep the scroll (Chromium reads 105,048 at that moment and ends
   with the mark on screen). The fix (`apps/web/src/window.tsx`): the window's one layout effect gives
   the spacers the height of the new window **first**, and only then reads the layout, so no browser
   ever lays out the short page.
2. **Redline never measured its rows.** Redline asked the window for its rows with the selector
   `.redline > *`, but in a window the rows are the children of the window's own box, not of
   `.redline`, so no row was found and the height of a row stayed the first guess of 26 px (the
   spacer of 74,880 px is 2,880 rows of exactly 26 px), while a drawn row is about 30 px. Each new
   window then changed the page's height (by 4,730 px on the jump to change 7 on a desktop), and
   WebKit left the scroll where the shorter page ends. The fix (`apps/web/src/Result.tsx`): the rows
   are found from the window's own box (`:scope > :not(.window__space)`), as Side by Side
   (`.sbs__row`) and Text View (`.text-view__line`) already found theirs.

After the two fixes the mark of change 7 is on screen in all three browsers, in the three views, on
a desktop and a phone (`review-shots/s13-i2/probe-table-before-after.md`). In Chromium and Firefox,
Side by Side and Text View give exactly the numbers they gave before (the mark's place and the
scroll). In Redline the mark is at the same place on the screen as before, but the page is taller
(on a desktop 93,734 px of scroll instead of 82,214), because the height of its rows is now
measured instead of guessed: that is the second fix itself, and it is written down for the owner.

### The owner's answers of 2026-12-16 (Stage 13 Part K)

Word for word, as the owner gave them:

- 13.36 Redline's measured row height (Part I2) is accepted. On a result drawn as a window, Redline now measures its rows as Side by Side and Text View do, so in Chromium and Firefox the page is taller than before (82,214 -> 93,734 px of scroll on a desktop, 87,720 -> 156,840 px on a phone) while the change lands at the same place on the screen. No browser-specific path is added.

- 13.37 The slider test (Result.test.tsx, "sits above the change list, and moving it changes the summary counts and the list", a 1 s wait) and the picture views test ("at the fit the selected change has its number on both sides, and the labels stay clear at every zoom", 60 s) each timed out once on the owner's PC in Part I2. They are left as they are. They are acted on only if they block a commit or fail on GitHub's Check.

**The repository of 2026-12-16.** GitHub Actions stopped from 14 December, because the private
repository's free monthly minutes were used up; the Actions budget was $0, with no card on file.
The owner chose to make the repository public, where GitHub's standard runners are free, and to make
his GitHub profile private. Before that, the history was rewritten to remove one personal email
address from the commit authors: only the author and committer email changed, and the files, the
messages and the dates are the same. Every commit number changed with it. The old repository is the
private archive `diffdoc-old`, and every commit number written before 2026-12-16 refers to it.
GitHub's Check then passed on `claude/s13-i2` (`d7ed6f8`) in the public repository (the run is on the
branch `ci/s13-i2-check`, which is the same commit).

### The owner's answers of 2026-12-16 (Stage 13 Part K, round 2)

Word for word, as the owner gave them:

- 13.38 npm audit is made clean, as 13.15 asks: `npm audit fix` (never --force) updates dompurify (an optional extra of jsPDF) and semver (it comes with sharp, a development tool) in the lockfile. Neither is in the built site. No package.json range changes, and no other dependency is added.

- 13.39 The older lines of the SPEC, the ROADMAP, CLAUDE.md, the plan and the engine's README that name only the formats of their own day are brought up to date with decision 208. A line that records history (what a stage did on its day) stays as it is.

### The owner's answers of 2026-12-16 (Stage 13 Part K, round 3)

Word for word, as the owner gave them:

- 13.40 The condition of 13.37 has happened: the slider test of Result.test.tsx ("sits above the change list, and moving it changes the summary counts and the list") and the Text View test "text-07: the view follows a switch, and the current line is still marked" each blocked a commit on their 1 s wait. Every waitFor in those two tests gets { timeout: 10_000 }, as 13.32 did for IgnoreRow.test.tsx. Nothing else in them changes: no assertion, no step, no other timeout. The picture views test (60 s) is left as it is.

- 13.41 Three stale doc lines are brought up to date: tools/browser-checks/README.md no longer describes pdf-maker.mjs (removed in Stage 9 Part E2a); locked decision 5 in the ROADMAP and in CLAUDE.md no longer promises the phone warning (removed by decision 204); and packages/engine/README.md's comparers row no longer says tables, headers and images come later (they are built).

---

## 2. What exists today, checked in the code (2026-12-08)

### 2.1 How a DOCX file is read

| Step | What it does | Where |
| --- | --- | --- |
| The one entry point | `compareFiles(oldFile, newFile, options, hooks)` | `packages/engine/src/compare.ts:446` |
| The front desk | the size check first, then the type from the bytes, then the pairing | `packages/engine/src/intake/intake.ts:96`, `:220` |
| The type from the bytes | the signature of each binary format, then the ending for text; a zip is told apart from its file list at the end | `packages/engine/src/intake/detect.ts:41`; `packages/engine/src/intake/zip.ts:33`, `:123` |
| "Is this zip a Word file?" | the file list must hold `word/document.xml` | `packages/engine/src/intake/zip.ts:123` |
| The readers of a document | `DOCUMENT_READERS`: `txt`, `md`, `docx`, `code` | `packages/engine/src/compare.ts:373`-`:379` |
| The Word reader | `readDocx(bytes, name)` | `packages/engine/src/readers/docx/read.ts:31` |
| The package (the zip) | `openPackage`: the file list first, the three zip limits before anything is unpacked, fflate's synchronous streaming `Inflate`, 4,096 packed bytes at a time, every unpacked byte counted | `packages/engine/src/readers/docx/package.ts:44`, `:27`, `:50`-`:56`, `:91` |
| The main document | found through the package relationships, never by its name; its type checked in `[Content_Types].xml` | `packages/engine/src/readers/docx/opc.ts:65`, `:15` |
| One XML part | unpacked straight into `saxes` through a streaming `TextDecoder`; no part is ever held as one string | `packages/engine/src/readers/docx/xml.ts:22`; `packages/engine/src/readers/xml.ts:50` |
| The XML safety rules | a DOCTYPE is refused as unsafe, nesting over `LIMITS.xmlMaxDepth` (256) is refused as unsafe, XML that is not well-formed is damaged | `packages/engine/src/readers/xml.ts:53`-`:62` |
| The body | one pass over SAX events, never recursive | `packages/engine/src/readers/docx/body.ts:207`, `:281` |

**Which library reads it.** Two, both already installed (`packages/engine/package.json`): `fflate`
(only its synchronous streaming `Inflate`; its async functions are never used, because they start
workers from blob URLs) and `saxes` (streaming XML, no DOM). The reader reads WordprocessingML
directly. `packages/engine/README.md:42` says why mammoth was not chosen: it drops headers, footers
and most formatting (DOC-4, DOC-8).

### 2.2 What the Word reader gives

| What | What the reader gives | Where |
| --- | --- | --- |
| Blocks | heading (level 1 to 9 from `w:outlineLvl` or a built-in "heading N" style), list item (ordered or not, with its level), paragraph | `packages/engine/src/readers/docx/body.ts:521`-`:526`; `packages/engine/src/readers/docx/styles.ts:151` |
| Runs and formats | a run is a stretch of text with one format: bold, italic, underline, font, size in points, colour `#RRGGBB`; resolved as Word resolves it (document defaults, the paragraph's style chain, the run's character style chain, the run's own properties; bold and italic are toggles) | `packages/engine/src/readers/docx/format.ts:76`; `packages/engine/src/model/document.ts:11` |
| Tabs, breaks, symbols | `w:tab` is a tab, `w:br` with no type is a line break, `w:cr` a line break, `w:noBreakHyphen` is a hyphen, `w:softHyphen` is nothing, `w:sym` is its code point | `packages/engine/src/readers/docx/body.ts:400`-`:414` |
| Fields | a field's code is never text; its result is. `PAGE`, `NUMPAGES` and `SECTIONPAGES` become page fields, whose cached result is shown and never compared | `packages/engine/src/readers/docx/body.ts:59`-`:61`, `:256`; `packages/engine/src/model/document.ts:43` |
| Tracked changes | read as if accepted: deleted and moved-from text is skipped | `packages/engine/src/readers/docx/body.ts:53`-`:57` |
| Tables | a top-level `w:tbl` is one table block, `w:tr` its rows, `w:tc` its cells; a cell's text is its paragraphs joined by line breaks; a gridSpan cell is one cell; a vertical-merge continuation cell is empty; a nested table is read into its cell's text | `packages/engine/src/readers/docx/body.ts:25`-`:31`, `:335`-`:345`, `:466`-`:483` |
| Headers and footers | per section, per variant (`default`, `first`, `even`); a section with no reference of its own inherits the previous section's; each part is read like the body | `packages/engine/src/readers/docx/headers.ts:57`, `:85`-`:101` |
| Pictures | every `a:blip` of a `w:drawing` and every VML `v:imagedata` outside a text box and outside `mc:Fallback`, with its display size in points; PNG, JPEG and WebP are compared as pictures, anything else by its bytes only; a linked picture is never fetched (its link's text stands in for its bytes) | `packages/engine/src/readers/docx/body.ts:17`-`:23`, `:298`-`:314`; `packages/engine/src/readers/docx/pictures.ts:28`, `:52`-`:84` |
| Sections | every section's page width, height, orientation and margins, in twips; margins are read but not compared | `packages/engine/src/readers/docx/body.ts:348`-`:375`, `:484`-`:492`; `packages/engine/src/model/document.ts:141` |
| Pages | worked out after the walk from marks left in document order: visible content, hard breaks, page-break-before, section ends and Word's last-laid-out page markers | `packages/engine/src/readers/docx/body.ts:585` |
| Document properties | title, subject, author, keywords, description and category from `docProps/core.xml`; dates, revision numbers and "last modified by" are never read | `packages/engine/src/readers/docx/properties.ts:22`, `:15`-`:18` |
| The page limit | the larger of the pages `docProps/app.xml` claims and the pages counted in the document; over `LIMITS.documentPages` (300) the file is refused | `packages/engine/src/readers/docx/read.ts:36`-`:48`; `packages/engine/src/readers/docx/properties.ts:45` |
| What is not compared | text boxes, footnotes, endnotes and comments: never compared, and the result says so | `packages/engine/src/readers/docx/notes.ts:43`; `packages/engine/src/readers/docx/read.ts:57`-`:58` |
| The shared language | `DocumentModel`: `story` (the blocks in reading order), `headers`, `footers`, `pages`, `sections`, `properties`, `details`, `notCompared` | `packages/engine/src/model/document.ts:155` |

### 2.3 The labels the Word path uses

Every label comes from `CATALOGUE` (`packages/engine/src/model/catalogue.ts:37`). The comparers that
write them:

| Labels | Written by |
| --- | --- |
| Paragraph added / removed / changed / moved, Heading added / removed / changed / moved, List item added / removed / changed / moved, Text changed, Style changed, Formatting changed, Table added, Table removed | `packages/engine/src/compare/text.ts:572`-`:937` |
| Table row added / removed / changed / moved | `packages/engine/src/compare/tables.ts:129`-`:190` |
| Header added / removed / changed, Footer added / removed / changed | `packages/engine/src/compare/headers.ts:70`-`:78` |
| Image added / removed / changed / moved / resized | `packages/engine/src/compare/docImages.ts:259` |
| Page layout changed (at "Section N", with the old and new values) | `packages/engine/src/compare/sectionLayout.ts:86` |
| Document property changed (at Whole file) | `packages/engine/src/compare/properties.ts:19` |

The location forms a Word file can carry (`packages/engine/src/model/catalogue.ts:30`-`:35`, and
SPEC section 5): `page` ("Page 4"), `underHeading` (Under "2. Timeline"), `startOfDocument` ("Start
of document"), `header` and `footer` ("Header, page 4" or "Header"), `tableRow` ("Table 2, row 5"),
`section` ("Section 2"), `wholeFile` ("Whole file").

**Measured on the answer key's own DOCX pairs** (`node /tmp/s13-probe/probe-docx-labels.mjs
docx-01-text-edited docx-02-formatting-only docx-03-table-row-edited docx-06-header-edited
docx-09-properties docx-11-image-added docx-15-orientation`, run in `/tmp/s13-probe`):

```
=== docx-01-text-edited ===
notices: []
  [Modified] Text changed (Text, Major) @ {"kind":"underHeading","heading":"2. Timeline"} old="The first release is planned for March, " new="The first release is planned for May, fo"
summary: null

=== docx-02-formatting-only ===
notices: []
  [Modified] Formatting changed (Formatting, Minor) @ {"kind":"underHeading","heading":"1. Introduction"} old="automatic" new="#FF0000"
summary: null

=== docx-03-table-row-edited ===
notices: []
  [Modified] Table row changed (Table, Major) @ {"kind":"tableRow","table":1,"row":3} old="Q2 | 1,100 | 13,200" new="Q2 | 1,100 | 13,750"
summary: null

=== docx-06-header-edited ===
notices: []
  [Modified] Header changed (Text, Major) @ {"kind":"header"} old="Acme Corp | Draft" new="Acme Corp | Final"
summary: null

=== docx-09-properties ===
notices: []
  [Modified] Document property changed (Metadata, Major) @ {"kind":"wholeFile"} old="Ann Lee" new="Bo Chan"
  [Modified] Document property changed (Metadata, Major) @ {"kind":"wholeFile"} old="Visitor centre plan" new="Visitor centre plan, second draft"
summary: null

=== docx-11-image-added ===
notices: []
  [Added] Image added (Image, Major) @ {"kind":"underHeading","heading":"Site photos"}
summary: null

=== docx-15-orientation ===
notices: []
  [Modified] Page layout changed (Page, Major) @ {"kind":"section","section":1} old="Portrait" new="Landscape"
summary: null
```

### 2.4 What the site does with a Word result

| What | Where |
| --- | --- |
| The tabs of a document result: Side by Side, Redline, Text View, Raw Changes | `apps/web/src/Result.tsx:63`-`:64`, `:1080` |
| The Ignore row of a Word result: spacing, capitals, punctuation, formatting | `apps/web/src/Result.tsx:226`-`:229` |
| The document view the worker builds for Word and PDF (`buildWordView`), and for every other document (`buildDocumentView`) | `packages/engine/src/worker/handler.ts:93`-`:95`; `packages/engine/src/view/word.ts:120` |
| The name shown for a file in the upload box, the File details panel and the HTML export | `packages/engine/src/intake/displayName.ts:28` |
| The PDF report's note that a Word picture card holds no picture | `apps/web/src/export/pdfReport.ts:240` |
| The four cards of the home screen; Documents lists PDF and DOCX | `apps/web/src/Home.tsx:88`-`:103` |
| The formats the model knows | `packages/engine/src/model/file.ts:8` (`DOCUMENT_FORMATS = ['pdf', 'docx', 'txt', 'md', 'code']`) |
| The endings the front desk accepts, and the pairing rule | `packages/engine/src/intake/intake.ts:34`-`:43` |
| The limits, in one file | `packages/engine/src/model/limits.ts:4` |
| The wording: the "it compares" sentence, the pairing refusal, the unsupported-format message, the Word page message, the Word password message, the notes notice | `packages/engine/src/model/messages.ts:17`, `:162`, `:165`, `:154`, `:170`, `:195` |
| The About section's format sentence, and the Privacy section's list of tools with their licences | `packages/engine/src/model/messages.ts:501`, `:531` |
| The Known limits, in four groups; the Word group holds one line | `packages/engine/src/model/messages.ts:64`-`:133`, `:126`-`:131` |

### 2.5 What the front desk does today with the three new formats (measured)

```
$ node /tmp/s13-probe/probe-odt.mjs
bytes: 2149 | first 4 bytes: 50 4b 3 4
looksBinary(first 8 KB): true

--- detectFormat(bytes, "probe.odt") ---
{"supported":false}

--- checkFiles(probe.odt, probe.odt) ---
{"kind":"refused","file":"old","message":"DiffDoc doesn't support .odt files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files."}
```

```
$ node /tmp/s13-probe/probe-rtf2.mjs        (the front-desk part)
=== 8. our own front desk on the RTF ===
first 6 bytes: "{\rtf1"
looksBinary(first 8 KB): false
detectFormat(bytes, "probe.rtf"): {"supported":false}
checkFiles(probe.rtf, probe.rtf): {"kind":"refused","file":"old","message":"DiffDoc doesn't support .rtf files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files."}
```

```
$ node /tmp/s13-probe/probe-doc.mjs        (the front-desk part)
=== 3. our own container check and front desk ===
isCompoundFile: true
hasEncryptedPackage: false
detectFormat(bytes, "probe.doc"): {"supported":false}
checkFiles(probe.doc, probe.doc): {"kind":"refused","file":"old","message":"DiffDoc doesn't support .doc files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files."}
checkFiles(probe.doc named .docx, .docx): {"kind":"refused","file":"old","message":"This file is damaged and couldn't be opened."}
```

So today all three are refused as unsupported, and a `.doc` renamed `.docx` is refused as damaged
(the rule of SPEC Stage 4 decision 47, `packages/engine/src/intake/intake.ts:81`-`:88`).

---

## 3. Each format

### 3.1 ODT (OpenDocument Text)

**What the file is inside.** A zip (an ODF package). The first entry is `mimetype`, stored
uncompressed, holding `application/vnd.oasis.opendocument.text`; `META-INF/manifest.xml` lists the
parts; `content.xml` holds the body (headings, paragraphs, lists, tables, frames and images);
`styles.xml` holds the named styles, the page layouts and the master pages, and a master page holds
the header and the footer; `meta.xml` holds the document properties; pictures are separate parts
(`Pictures/...`). **Measured on the file this plan built** (`/tmp/s13-probe/build-odt.py`):

```
$ cd /tmp/s13-probe && python3 build-odt.py /tmp/s13-probe/probe.odt && python3 list-odt.py /tmp/s13-probe/probe.odt
wrote /tmp/s13-probe/probe.odt
mimetype                  method=0 packed=    39 unpacked=    39
META-INF/manifest.xml     method=8 packed=   221 unpacked=   657
content.xml               method=8 packed=   587 unpacked=  1750
styles.xml                method=8 packed=   357 unpacked=   986
meta.xml                  method=8 packed=   255 unpacked=   524
Pictures/pic.png          method=8 packed=    64 unpacked=    69
first entry: mimetype | mimetype: application/vnd.oasis.opendocument.text
total unpacked: 4025
```

**How it would be read.** With what is already installed: the same package reader the Word reader
uses (`openPackage`, `packages/engine/src/readers/docx/package.ts:44`, with the same three zip
limits) and the same XML parser (`parsePart`, `packages/engine/src/readers/docx/xml.ts:22`, with the
same rules: no DOCTYPE, at most 256 levels, damaged when not well-formed). A new reader
(`packages/engine/src/readers/odt/read.ts`) would walk `content.xml` with its own handlers, as
`body.ts` walks `w:body`, and read `styles.xml` for the master pages' headers and footers and the
page layouts. **Measured: our own package reader and our own XML parser already read the file's
parts and its elements** (appendix A.2). What is not reusable as it stands is `mainDocument`, which
looks for a Word relationship and a `[Content_Types].xml`:

```
--- mainDocument(pkg) (the DOCX opener) ---
threw: ReadRefusal | This file is damaged and couldn't be opened.
```

**What it can carry that DOCX carries, and what it cannot.**

| What | ODT | How it shows in the file (measured on our own probe file, or read from a library that reads it) |
| --- | --- | --- |
| Text, paragraphs | yes | `text:p` |
| Headings | yes | `text:h` with `text:outline-level`; odf.js read our probe's heading as `styleId: "Heading1"`, `headingLevel: 1` |
| Runs and formats | yes | `text:span` with a style (`fo:font-weight`, `fo:font-style`, and the rest); odf.js read our probe's runs as `bold: true` and `italic: true` |
| Lists | yes | `text:list` and `text:list-item`; odf.js read ours as `list: { numId: "list1", level: 0 }` |
| Tables | yes | `table:table`, `table:table-row`, `table:table-cell`; odf.js read ours as one row of two cells |
| Headers and footers | yes | `style:master-page` with `style:header` and `style:footer` in `styles.xml`; odf.js read ours as two `headerFooterParts`, each `variant: "default"`, `masterPage: "Standard"` |
| Pictures | yes | `draw:frame` and `draw:image` with `xlink:href` to a part; odf.js read ours as an image block with `format: "png"`, its bytes in base64, and `widthPt` and `heightPt` |
| Page layout | yes | `style:page-layout-properties` (`fo:page-width`, `fo:page-height`, `style:print-orientation`, the margins); odf.js read ours as 595.28 x 841.89 pt with 56.69 pt margins |
| Document properties | yes | `meta.xml`: `dc:title`, `dc:subject`, `dc:creator` and the dates; odf.js read ours as `{"title":"Probe","subject":"Probe subject","creator":"probe","createdIso":"2026-12-08T00:00:00Z"}` |
| Sections | yes, as master pages and page layouts | `sectionMasterPages: ["Standard"]` in odf.js's answer |
| Page boundaries | page breaks are explicit in the content; **the page count the file itself stores is not verified in this plan** (below) | |
| Macros | an ODT can hold scripts; **where they sit in the package is not verified in this plan** (section 5) | |
| Password protection | an encrypted ODT exists (officeparser's own README names "Encrypted PDF, OOXML (docx/xlsx/pptx) and ODF (odt/ods/odp/odg)" password-protected documents); **how it looks inside the file is not verified here** | |

**How its page count is found or estimated for the 300-page limit.** Today the Word reader takes the
larger of what `docProps/app.xml` claims and the pages it counts from the document's own boundaries
(`packages/engine/src/readers/docx/read.ts:36`-`:48`; `resolvePages`,
`packages/engine/src/readers/docx/body.ts:585`). For ODT, the pages counted from explicit page
breaks in `content.xml` are the part that is certain in this plan. **An ODT's own stored page count
was not verified**: officeparser 8.9.0's own files contain no `document-statistic` (the grep is in
appendix A.4), so no library in the probes reads one, and no real ODT from an office program was
available on this machine. **Part C reads the ODF specification for the element and attribute that
hold it, or measures it on a file from a real office program, and then the reader takes the larger
of the two, as the Word reader does.** Until then the count is an estimate; 13.4's answer (Option A)
says an estimate may refuse a file, as the Word reader does.

**How the front desk knows the real type from the bytes, not the name.** The file is a zip, so the
front desk must tell an ODT from a DOCX and from any other zip. The owner's round-2 correction
settles when the ODT check runs, in the order the front desk already works
(`packages/engine/src/intake/intake.ts:96`-`:118`, `packages/engine/src/intake/detect.ts:46`-`:50`):

1. the first four bytes are a zip signature (`isZip`, `packages/engine/src/intake/detect.ts:39`);
2. the file list at the end of the zip is read;
3. a list holding `word/document.xml` is a DOCX under every name, as on master;
4. only a name ending in `.odt`, `.rtf` or `.doc` may then read the first entry's `mimetype`:
   `application/vnd.oasis.opendocument.text` is an ODT;
5. every other name keeps master's rule: Word or not Word, with no ODT check.

The `mimetype` part is stored first and uncompressed in an ODF package, so it can be read from the
head bytes as well as from the list. A zip that holds both `word/document.xml` and an ODT
`mimetype` is Word for now; refusing that hybrid, and letting the bytes decide a misnamed file, are
open for the owner in Part F.

### 3.2 RTF (Rich Text Format)

**What the file is inside.** Plain text: groups in braces, control words (`\b`, `\fs32`, `\par`),
control symbols (`\*`, `\'hh`, `\\`, `\{`, `\}`) and destinations (`\fonttbl`, `\colortbl`,
`\info`, `\header`, `\footer`, `\pict`, `\object`, `\field`). It is a byte format: `\'hh` names a
raw byte decoded through the code page the document declares, and `\binN` is followed by N
arbitrary bytes. **Measured:** our probe file begins `{\rtf1`; a probe file with a picture written
as `\bin69` holds 22 NUL bytes (appendix A.6), so an RTF **can contain NUL bytes** and the front
desk's text check (`looksBinary`, `packages/engine/src/intake/detect.ts:29`) would call it "not
text".

**How it would be read.** One of two ways: **our own reader** (a byte lexer and a destination state
machine, like the SVG cleaner's own allow-list, `packages/engine/src/readers/svg/read.ts`), or a
library (section 4). Either way the reader must be bounded: a nesting limit and the file limit,
checked before the body is parsed.

**What it can carry that DOCX carries, and what it cannot** (measured on our probe file; the raw
output is in appendix A.5 to A.8):

| What | RTF | Measured |
| --- | --- | --- |
| Text, paragraphs | yes | `\par` |
| Headings | as a paragraph with a style (`\s1`) and bigger bold text; there is no "heading" of its own | rtf-codec read ours as a paragraph with `styleId`, `headingLevel` and a run with `bold: true`; officeparser read it as a `heading` node |
| Runs and formats | yes (`\b`, `\i`, `\ul`, `\fN`, `\fsN`, `\cfN`) | every reader read the bold run and the italic run |
| Lists | yes (a list table, or the old `\pntext\bullet`) | officeparser read ours as a `list` node; rtf-codec read it as a plain paragraph (our file uses the old bullet, with no list table) |
| Tables | yes (`\trowd`, `\cellxN`, `\cell`, `\row`) | officeparser and rtf-codec read ours as a table; rtf-parser and rtf-parser-wasm read the cells as text |
| Headers and footers | yes (`{\header ...}`, `{\footer ...}`) | officeparser keeps them apart (`auxiliary.headers`, `auxiliary.footers`); rtf-parser, rtf-parser-wasm and @jonahschulte/rtf-toolkit mix them into the body; **rtf-codec drops them** with a diagnostic (13.6 answered Option A: our own reader keeps them apart) |
| Pictures | yes (`{\pict\pngblip ...}` with hex, or `\binN`) | officeparser and rtf-codec read ours as an image; **rtf-parser and rtf-parser-wasm turn the picture's hex into text** (a picture change would then be a text change) |
| Page layout | yes (`\paperwN`, `\paperhN`, `\marglN` and the rest) | officeparser and rtf-codec read ours as 595.3 x 841.9 pt with 72 pt margins |
| Document properties | yes (`{\info{\title ...}{\author ...}{\subject ...}}`) | rtf-codec read ours as `{"title":"Probe","author":"DiffDoc","subject":"Probe subject"}`; officeparser read none; rtf-parser drops the whole `\info` group |
| Sections | yes (`\sect`, `\sectd`) | not probed |
| Page count | **no page count stored in the file was verified in this plan**; only explicit breaks (`\page`, `\sect`) can be counted | not probed |
| Embedded objects | yes (`{\object\objemb{\*\objdata ...}}`) | rtf-codec drops the object with a diagnostic and keeps the `\result` text; rtf-parser leaves an empty paragraph; officeparser keeps no object data in the text |
| Fields and links | yes (`{\field{\*\fldinst HYPERLINK "..."}{\fldrslt ...}}`) | rtf-codec and officeparser keep the result text (`link text`) and the address is in no text; rtf-parser keeps the result text |
| Macros | RTF has no macros of its own | |

**How its page count is found or estimated for the 300-page limit.** Only explicit page breaks and
section breaks can be counted, so the count is a **lower bound**; a document that flows over many
pages without a break counts as one page. The same is true today for a Word file with no page
boundaries: `resolvePages` returns `known: false` and the locations fall back to "under the
heading" (`packages/engine/src/readers/docx/body.ts:585`-`:607`, `:552`-`:554`). **13.4 answered
Option A: the same rule as Word.**

**How the front desk knows the real type from the bytes, not the name.** The first five bytes are
`{\rtf` (measured: `first 6 bytes: "{\rtf1"`). Under `.odt`, `.rtf` or `.doc`, **the signature is
checked before the text-byte check**, because an RTF with `\bin` data holds NUL bytes (measured:
`looksBinary(first 8 KB): true` for `bin.rtf`). Under every other ending the RTF check does not run:
a plain RTF named `.txt`, `.md`, `.py` or `.json` keeps master's text or code answer, and an RTF
with NUL bytes under one of those names keeps master's damaged answer. Letting the bytes decide a
misnamed RTF after the RTF reader is on is open for the owner in Part F.

### 3.3 DOC (Word 97-2003, the binary format)

**What the file is inside.** A Microsoft Compound File container (the signature
`D0 CF 11 E0 A1 B1 1A E1`, `packages/engine/src/intake/cfb.ts:14`) holding streams. The main stream
is `WordDocument`; it starts with the File Information Block (FIB), whose first two bytes are
`0xA5EC`. A flag in the FIB says whether the table stream is `1Table` or `0Table`. The text is not
stored contiguously: the table stream holds a piece table (the `Clx`) that maps character positions
to byte offsets in `WordDocument`, and the text may be UTF-16 (2 bytes a character) or compressed
8-bit (1 byte a character). Character and paragraph formatting are sparse exceptions on 512-byte
pages (`ChpxFkp`, `PapxFkp`) reached through two bin tables; headers and footers are stories after
the main text, listed by a story table (`Plcfhdd`); sections are listed by `PlcfSed`; pictures are
inline characters whose bytes sit in a `Data` stream; document properties sit in a
`\x05SummaryInformation` stream. **All of this was read from files, not from memory**:
`word-extractor` 1.0.4's `lib/word-ole-extractor.js` (the offsets it reads: `0x0A` for the flags
with `0x0200` for `1Table`, `0x4C` for `ccpText`, `0x54` for `ccpHdd`, `0xF2` for `fcPlcfhdd`,
`0xFA` for `fcPlcfbteChpx`, `0x102` for `fcPlcfbtePapx`, `0x1A2` for `fcClx`, the piece table's
shape and the `0x40000000` compressed bit) and `doc-codec` 6.1.30's own README (the same structures,
plus the style sheet, tables, sections, notes, header and footer stories, inline pictures and
`isDocBytes`).

**How it would be read.** With 13.2's answer: **our own reader on `cfb` 1.2.2** (the container reader),
with our own code reading the FIB, the piece table, the paragraph and character formats, the section,
the header and footer stories and the pictures (section 4.3 and Part E). `doc-codec` 6.1.30 was the
alternative and is not used.

**What it can carry that DOCX carries, and what it cannot** (measured on the hand-built
`probe3.doc`; appendix A.9 and A.10):

| What | DOC | Measured |
| --- | --- | --- |
| Text, paragraphs | yes | every reader read the three paragraphs |
| Headings | as a paragraph with a style index (`istd` 1 to 9); doc-codec's README says `headingLevelFromIstd` applies that rule | not probed (our file has no style sheet) |
| Runs and formats | yes, as sparse exceptions (`sprmCFBold`, `sprmCItalic`, `sprmCKul`, `sprmCHps`, `sprmCIco`, `sprmCCv`, `sprmCRgFtc0`; doc-codec's table of what it converts) | not probed (our file has no character formatting) |
| Lists | yes (numbering tables) | not probed |
| Tables | yes, including nested tables (doc-codec's README) | not probed |
| Headers and footers | yes, six fixed slots a section (`evenHeader`, `oddHeader`, `evenFooter`, `oddFooter`, `firstHeader`, `firstFooter`) | doc-codec read our file's `oddHeader` and `oddFooter`; word-extractor read both as text; **@mdgate/doc drops them** (its output is Markdown) |
| Pictures | inline JPEG and PNG (doc-codec's README); floating objects, text boxes and every other picture format are not read | not probed |
| Page layout | every section's page size and margins (doc-codec's README) | doc-codec read our file as 612 x 792 pt with 72 pt margins, its own documented default for a file with no `PlcfSed` |
| Document properties | from a `\x05SummaryInformation` stream (doc-codec's README); the extended and user-defined properties are not read | our file has none: `metadata: {}` |
| Sections | yes (`PlcfSed`) | our file has one section |
| Page count | **not verified in this plan**: no page count was found in the structures the probes read; explicit page breaks (the character `0x0C`) and section ends can be counted, which is a lower bound | not probed |
| Macros, OLE objects | a `.doc` can hold macros and embedded OLE objects; **which storage or stream holds them is not verified in this plan** | not probed |
| Password protection | a `.doc` can be encrypted; **which FIB field says so is not verified in this plan** (word-extractor reads only `0x0200` from the flags) | not probed |

**How its page count is found or estimated for the 300-page limit.** As for RTF: explicit page
breaks and section ends give a lower bound, and no stored page count was verified. **13.4 answered
Option A: the same rule as Word.**

**How the front desk knows the real type from the bytes, not the name.** Under `.odt`, `.rtf` or
`.doc`, three checks run in order:

1. the container signature (`isCompoundFile`, `packages/engine/src/intake/cfb.ts:21`);
2. a stream named `WordDocument` must exist (doc-codec's `isDocBytes` "distinguishes a `.doc` from
   the `.xls`, `.ppt` and OLE embeddings that share its container, by looking for a `WordDocument`
   stream carrying `FibBase.wIdent`"); **measured: `isDocBytes(probe.doc)` is `true`, and
   `isDocBytes(cycle.doc)` and `isDocBytes(many.doc)` are `false`**;
3. the first two bytes of that stream are `0xA5EC` (word-extractor's own check: "This does not seem
   to be a Word document: Invalid magic number").

Under every other ending these checks do not run, so a container named `.docx` keeps master's
damaged answer and a container named `.txt` keeps master's damaged answer. A container without
`WordDocument` is not a Word file. Letting the bytes decide a misnamed DOC after the DOC reader is
on is open for the owner in Part F.

---

## 4. The libraries

Every candidate below was probed in `/tmp` on a file this plan built itself: `probe.odt`
(`/tmp/s13-probe/build-odt.py`), `probe.rtf`, `bin.rtf`, `deep.rtf` and `big.rtf`
(`/tmp/s13-probe/build-rtf.mjs`), and `probe.doc`, `probe2.doc`, `probe3.doc`, `cycle.doc`,
`many.doc`, `many2.doc` and `big.doc` (`/tmp/s13-probe/build-doc.mjs`, `build-doc2.mjs`,
`build-doc3.mjs`, `build-doc-hostile.mjs`, `build-doc-big.mjs`). The raw output is in appendix A.

**How each column was measured.** "Version", "licence", "unpacked size" and "last release" come
from `npm view <package> version license dist.unpackedSize` and `npm view <package> time --json`
(the date of the latest version). **"First release", "versions" and "maintainers" come from
`npm view <package> time.created time.modified maintainers repository.url` and from the number of
keys in `npm view <package> time --json` minus the two keys `created` and `modified` (the raw output
is in appendix A.14, run on 2026-12-08).** "In a worker" is what the probe showed: a library that
needs `document`, `window`, Node's `fs` or `child_process`, or Node's streams, cannot run in our
comparison worker. "`eval` / `new Function`" counts `eval(`, `new Function` and `innerHTML` in the
package's own files, and the "In a worker?" column counts `document.` and `window.` the same way:
over **every** `.js`, `.mjs` and `.cjs` file of the package's `dist` (or `lib`) folder, which is why
a package that ships many files shows larger numbers than a scan of one entry file (appendix A.12);
and, for the three codecs, in a bundle made with the repository's own bundler (rolldown 1.2.13,
`--format esm --minify --platform browser`, appendix A.11). Our policy forbids `eval`,
`new Function` and `innerHTML` in the engine and the site, and the browser's policy
(`script-src 'self' 'wasm-unsafe-eval'`, `apps/web/csp.ts:15`) blocks them at run time. A call of
`Function(` is counted separately, because a minified bundle can hold one without the words
`new Function` (the `odf.js` and `rtf-codec` bundles hold one each, appendix A.11).

**What the three new columns say.** The four packages of the codec family are months old and have
many versions from one maintainer: `odf.js` since 2026-07-31 with 235 versions, `doc-codec` and
`rtf-codec` since 2026-09-03 with 91 and 83, `document-schema.js` since 2026-08-01 with 134. `cfb`
is thirteen years old, has 44 versions, one maintainer (SheetJS) and no release since 2022-06-13.
That is a risk in both directions (section 11): a young package with one maintainer can change or
vanish, and an old package with no release for years is unmaintained. **The owner's answer of
2026-12-08 (13.2) reads the DOC file with our own code on `cfb` 1.2.2, so no package of the young
family is a dependency of this stage.**

### 4.1 ODT

| Candidate | Version | Licence | Unpacked size | First release | Versions | Maintainers | Last release | In a worker? | `eval` / `new Function` / `innerHTML` | What the probe showed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **No new library: our own reader** on the package reader and XML parser we already ship (`fflate` 0.8.3, `saxes` 6.0.0) | already installed | already served | 0 new bytes | n/a (our own code) | n/a (our own code) | n/a (our own code) | n/a | yes (they are what the Word reader uses) | 0 / 0 / 0 (our own code) | reads every part, counts every element, reads the text (appendix A.2) |
| `odf.js` | 11.2.11 | MIT | 1,335,066 bytes (its own `dist` is 958,081 bytes in 170 files) | 2026-07-31 | 235 | `jmearman <joseph@mearman.co.uk>` (one) | 2026-12-03 | not proved: 150 `document.` in its own `dist`; the bundle has 1 `document.` and 3 `window.`; it ran in Node, where neither exists | own files 0 / 0 / 0; **bundle 0 / 0 / 0, and one `Function("")` call** (zod's own check for whether code can be generated, inside a `try`/`catch`; with code generation from strings forbidden the bundle still reads the file, appendix A.11); its dependencies' own files hold `new Function` (zod 4.6.6: 8; document-schema.js 7.16.6: 2) | read our ODT fully: metadata, page size and margins, a heading with its level, runs with bold and italic, a list, a table, an image with its bytes, and two header and footer parts (appendix A.8) |
| `officeparser` | 8.9.0 | MIT | 37,891,196 bytes (its browser bundle is 6,329,195 bytes) | 2019-04-15 | 85 | `harshankur <harshankur@outlook.com>` (one) | 2026-11-18 | not proved: its browser bundle has 419 `document.`, 154 `window.`, 56 `fetch(` and 1 `importScripts`; it asks for Node 22.23.4 or newer and this machine has 22.23.2 | 0 / 0 / 0 in its own files | read our ODT and our RTF (heading, paragraph, list, table, image, and headers and footers in `auxiliary`), and **refused our `.doc`**: "Sorry, OfficeParser currently supports docx, pptx, xlsx, odt, odp, ods, odg, pdf, rtf, md, html, csv, epub, tex files only." It sets `allowRemoteAssets: true` by default, and its default config names three CDN addresses (`pdfWorkerSrc`, `pdfCMapUrl`, `pdfDecoderUrl` on `cdn.jsdelivr.net`, appendix A.4) |
| `webodf` | 0.5.10 | **AGPL-3.0** | not measured | 2016-09-26 | 2 | `vandenoever <jos@vandenoever.info>` (one) | 2016-09-26 | not probed (not installed) | not measured | **not a candidate**: the licence is AGPL-3.0 and it is a DOM editor |
| `word-extractor` | 1.0.4 | MIT | 74,207 bytes | 2016-01-14 | 13 | `morungos <stuart@morungos.com>` (one) | 2021-07-26 | no (see 4.3) | 0 / 0 / 0 in its own files | **does not read ODT**: "Invalid Open Office XML: missing content types" (its "Open Office" reader is an OOXML reader) |
| `mammoth` | 1.13.1 | BSD-2-Clause | 1,672,817 bytes | 2013-05-06 | 103 | `mwilliamson <mike@zwobble.org>` (one) | 2026-12-05 | n/a | n/a | **not a candidate**: its own description is "Convert Word documents from docx to simple HTML and Markdown" |

**Recommended for ODT: no new library; our own reader on the package reader and the XML parser we
already ship.** The probe shows the parts and the elements are already readable with them, the same
three zip limits and the same XML rules apply, nothing new is fetched or served, and no new licence
has to be served. `odf.js` 11.2.11 is the alternative that would save writing the walker: it read
our file completely, including the header and footer parts and the picture's bytes, and its bundle
is **308,367 bytes** with **0** `new Function` and **one `Function("")` call** (zod's own check for
whether code can be generated, inside a `try`/`catch`; measured: with code generation from strings
forbidden the bundle still reads the file, appendix A.11); and its own dependency files contain
`new Function` (zod 4.6.6: 8; document-schema.js 7.16.6: 2), which our rule forbids in the engine and
the site (question 13.3, answered Option A), and its publisher marks the family "under active
development".
**Answered (13.2, 2026-12-08): Option A, our own reader.** The row above is the recommendation the
owner took; `odf.js` is not a dependency of this stage.

### 4.2 RTF

| Candidate | Version | Licence | Unpacked size | First release | Versions | Maintainers | Last release | In a worker? | `eval` / `new Function` / `innerHTML` | What the probe showed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **No new library: our own reader** | n/a | n/a | 0 new bytes | n/a (our own code) | n/a (our own code) | n/a (our own code) | n/a | yes, if it is a byte lexer with a nesting limit and no streams | 0 / 0 / 0 (our own code) | not built; the probes below show what it must do better than the libraries |
| `rtf-codec` | 8.1.31 | MIT | 1,505,104 bytes (its own `dist` is 1,110,457 bytes in 74 files) | 2026-09-03 | 83 | `jmearman <joseph@mearman.co.uk>` (one) | 2026-12-03 | not proved: 18 `document.` in its own `dist`; the bundle has 0 | own files 0 / 0 / 0; **bundle 0 / 0 / 0, and one `Function("")` call** as for odf.js; dependencies as for odf.js | read our RTF in 13.1 ms: a heading with style and level, bold and italic runs, a table, an image with its bytes, `pageSize`, and the `\info` properties; **it drops the header and the footer** and **drops the `\object`** (both with a diagnostic); it keeps a field's result text and no address; it **refused `deep.rtf`**: "group nesting exceeded the 256-level limit" in 14.5 ms. Its own limits: `DEFAULT_MAX_GROUP_DEPTH` 256, `DEFAULT_MAX_INPUT_BYTES` 67,108,864. Bundle: **591,184 bytes** |
| `rtf-parser` | 1.3.3 | ISC | 27,687 bytes | 2017-01-15 | 12 | `iarna <me@re-becca.org>` (one) | 2019-10-23 | no: it is Node streams (`readable-stream`) and `iconv-lite` | 0 / 0 / 0 in its own files | paragraphs and spans with styles, but **the picture's hex becomes text**, the table is two spans, **the header and the footer are ordinary paragraphs**, the list is a plain paragraph, `\info` is dropped, and **an unbalanced file threw an uncaught `TypeError` from inside its stream** (appendix A.5). A 10,000-deep file took **2,924.7 ms** and 83 MB; a 5 MB file 1,407.6 ms and 323 MB |
| `rtf-parser-fixes` | 1.3.4 | ISC | 24,689 bytes | 2025-02-27 | 1 | `pivotdude <egor.corostin@gmail.com>` (one) | 2025-02-27 | no (the same dependencies as `rtf-parser`) | not measured | not probed (a fork of `rtf-parser` with the same dependencies) |
| `@bacali/rtf-parser` | 1.0.1 | ISC | 89,250 bytes | 2020-07-17 | 2 | `bacali <nasreddine.bacali95@gmail.com>` (one) | 2020-07-17 | no (the same dependencies) | not measured | not probed (a fork of `rtf-parser` with the same dependencies) |
| `@kenyog/rtf-parser` | 1.2.2 | ISC | 60,696 bytes | 2018-05-21 | 4 | `kenyog <kenyog.it@gmail.com>` (one) | 2018-05-21 | no (the same dependencies) | not measured | not probed (a fork of `rtf-parser` with the same dependencies) |
| `rtf2text` | 1.0.1 | ISC | 107,618 bytes | 2018-05-25 | 2 | `haakon <haakon.nessjoen@gmail.com>` (one) | 2018-05-25 | no (it uses `rtf-parser`) | 0 / 0 / 0 in its own files | plain text only, **with the picture's hex in it** |
| `@iarna/rtf-to-html` | 1.1.0 | ISC | 12,466 bytes | 2017-01-15 | 5 | `iarna <me@re-becca.org>` (one) | 2018-07-07 | no (it uses `rtf-parser`) | 0 / 0 / 0 in its own files | **HTML with inline `style` attributes**, which our policy forbids in parsed HTML; not a reader for us |
| `rtf-parse` | 0.1.0 | MIT | not measured | 2017-02-26 | 1 | `mlewand <npm@mlewandowski.com>` (one) | 2017-02-26 | no: it depends on `fs-promise` | not measured | a token tree only (`Document`, `Group`, `Command`, `Text`), with no styles and no document model |
| `rtf-stream-parser` | 4.0.0 | MIT | 139,431 bytes | 2017-04-10 | 24 | `rossj <ross@mazira.com>` (one) | 2026-08-10 | not probed | 0 / 0 / 0 in its own files (64 files) | **not a reader for RTF documents**: it de-encapsulates RTF mail bodies; on our file it threw "Not encapsulated HTML or text file" |
| `rtf-parser-wasm` | 0.4.3 | MIT | 243,427 bytes (its `.wasm` is 198,718 bytes) | 2024-09-15 | 5 | `dorianb <dorian.beauchesne@icloud.com>` (one) | 2026-06-11 | yes in Node with `initSync`; its glue has 0 `document.` and 1 `fetch(` (the `init()` path) | 0 / 0 / 0 in its own files | parsed our RTF in 4.1 ms with a `Painter` a block (bold, italic, size, font), but **`\info`, the header and the footer are one block of text**, **the picture's hex is text**, tables and lists are text, `to_text()` returned an empty string, and it parsed the 10,000-deep file in 15.1 ms with **no nesting limit** |
| `@jonahschulte/rtf-toolkit` | 0.5.0 | MIT | 171,598 bytes | 2025-12-31 | 5 | `jonahschulte <jonah@jonahschulte.com>` (one) | 2026-01-02 | not proved: 8 `document.` in its own files (11 files); 0 `fetch(`, 0 `fs` | 0 / 0 / 0 in its own files | a document with `fontTable`, `colorTable`, `stylesheetTable`, `revisionTable` and paragraphs of text nodes with formatting, but **`\info`, the header and the footer are text nodes of the first paragraph**; it **refused `deep.rtf`**: "Maximum group nesting depth (100) exceeded." in 42.5 ms; it also converts to HTML and reads track changes |
| `rtf.js` | 3.0.9 | MIT | 11,451,978 bytes | 2015-01-02 | 21 | `zoehneto <tom@zoehner.net>`, `tbluemel <thomas@reactsoft.com>` (two) | 2022-07-16 | **no** | not measured | it needs a DOM: `render()` threw `ReferenceError: document is not defined` in Node (its `metadata()` did read our `\info`); its package entry `require('rtf.js')` fails in Node ("Cannot find module .../dist/RTFJS.bundle") |
| `unrtf` | 0.2.1 | MIT | not measured | 2014-08-18 | 3 | `walling <bwp@bwp.dk>` (one) | 2014-08-19 | **no** | not measured | **it runs a program**: it spawns `python` with `rtf2html.py`; on this machine "Error: spawn python ENOENT". Disqualified by section 5 |

**Recommended for RTF: our own reader** (a byte lexer, a destination state machine, a nesting
limit of 256 groups and no streams), because every library that runs in a worker either **drops the
headers and footers** (`rtf-codec`, the best of them), or **turns the picture's bytes into text and
mixes the header, the footer and the properties into the body** (`rtf-parser-wasm`,
`@jonahschulte/rtf-toolkit`, `rtf-parser`), and the one that keeps everything apart
(`officeparser`) is a 6.3 MB bundle with 419 `document.` references that fetches by default.
`rtf-codec` 8.1.31 is the alternative: it read everything else our file holds, it refused the
10,000-deep file in 14.5 ms with its own 256-level limit, and its bundle is 591,184 bytes with 0
`new Function` and one `Function("")` call (appendix A.11), but **it discards the header and the
footer**, which SPEC 3.6 and DOC-8 require us to compare. **Answered (13.2 and 13.6, 2026-12-08):
Option A, our own reader, and the reader keeps headers and footers apart.** `rtf-codec` is not a
dependency of this stage.

### 4.3 DOC

| Candidate | Version | Licence | Unpacked size | First release | Versions | Maintainers | Last release | In a worker? | `eval` / `new Function` / `innerHTML` | What the probe showed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Our own reader on `cfb` (the owner's answer of 2026-12-08, 13.2 option B)** | our own code; `cfb` 1.2.2 pinned exactly | Apache-2.0 (`cfb`) | 0 new bytes of our own code, plus `cfb`'s 370,889 bytes | `cfb`: 2013-09-05 | `cfb`: 44 | `cfb`: `sheetjs <dev@sheetjs.com>` (one) | `cfb`: 2022-06-13 | `cfb` is built for browsers (its `browser` field maps `node`, `process` and `fs` to false) | 0 / 0 / 0 in `cfb`'s own files (5 files, 279,837 bytes) | `cfb` read all the containers (4 entries in 2.70 ms and 0.61 ms; 2,004 entries in 53.23 ms; 40,004 entries in 279.0 ms). Our own `cfb.ts` walk: 0.58 ms, 0.09 ms and 8.30 ms on the first three. **The reader on top of it is not built; Part E says what it must read** |
| `doc-codec` | 6.1.30 | MIT | 908,622 bytes (its own `dist` is 529,163 bytes in 86 files) | 2026-09-03 | 91 | `jmearman <joseph@mearman.co.uk>` (one) | 2026-12-03 | not proved: 59 `document.` and 4 `window.` in its own `dist`; the bundle has 0 and 0 | own files 0 / 0 / 0; **bundle 0 / 0 / 0**; dependencies as for odf.js | read our hand-built `.doc` (`probe3.doc`): 1 section, 3 paragraphs with runs, and **`headerFooterStories` with `oddHeader` and `oddFooter`**; `isDocBytes` true; it **refused `cycle.doc`** ("a FAT chain visits more sectors than the file holds, so it must cycle", 27 ms) and **`many.doc`** ("a mini-FAT chain steps to mini sector 521, which is outside the mini stream's 0 mini sectors", 75 ms). Its README says it reads the FIB, the piece table, character and paragraph formatting, the style sheet, tables (nested too), every section's page size and margins, footnotes, endnotes and comments, header and footer stories, inline JPEG and PNG pictures and the `\x05SummaryInformation` properties; it does not read floating objects, text boxes or other picture formats. Bundle: **99,727 bytes**. **Not chosen (13.2): it is three months old, has 91 versions and one maintainer** |
| `word-extractor` | 1.0.4 | MIT | 74,207 bytes | 2016-01-14 | 13 | `morungos <stuart@morungos.com>` (one) | 2021-07-26 | **no**: it requires Node's `buffer`, `stream`, `path` and `fs`, and `yauzl` | 0 / 0 / 0 in its own files | it read our `.doc` (body, headers and footers as plain text; no formatting, no tables, no pictures), but **a 3 KB file with a two-sector FAT cycle made the process die of memory** (SIGABRT after 3.6 s at a 512 MB heap cap), and a 2,000-stream container made it throw a `RangeError` in 18 ms |
| `@mdgate/doc` | 0.6.26 | MIT | 31,623 bytes | 2026-08-17 | 38 | `asiones <asionesjia@gmail.com>` (one) | 2026-11-16 | not proved (its own files are clean; its five scoped `@mdgate` dependencies were not scanned) | 0 / 0 / 0 in its own files | it converts to **Markdown**: our file gave "Heading one", "Hello bold and italic words." and "List item one" as three paragraphs (no headers, no footers, no format marks in this file); on `cycle.doc` it threw "document is encrypted" in 5 ms, which is not the real reason (that file carries no encryption) |
| `officeparser` | 8.9.0 | MIT | 37,891,196 bytes | 2019-04-15 | 85 | `harshankur <harshankur@outlook.com>` (one) | 2026-11-18 | see 4.1 | 0 / 0 / 0 | **does not read `.doc`** (the message is quoted in 4.1) |
| `textract` | 2.5.0 | MIT | 118,700 bytes | 2013-04-26 | 46 | `dbashford <dbashford@hotmail.com>` (one) | 2023-08-09 | **no** | not measured | **not a candidate**: its own README says "DOC extraction requires antiword be installed, unless on OSX in which case textutil (installed by default) is used" and "Some extractors (dxf) use node's exec functionality" |
| `officecrypto-tool` | 0.0.19 | MIT | 140,584 bytes | 2023-05-27 | 19 | `zurmokeeper <3382272560@qq.com>` (one) | 2025-08-20 | not probed | not measured | **not a candidate**: it decrypts and encrypts, and DiffDoc never decrypts (SPEC section 9: a password-protected file gets a clear message) |
| `@file-viewer/renderer-word` | 3.4.0 | Apache-2.0 | 121,767 bytes | 2026-06-23 | 64 | `wybaby168 <wybaby168@gmail.com>` (one) | 2026-12-08 | not probed | not measured | not probed: it is a **renderer** (it draws the file), which is not what a reader does |

**The DOC reader, as the owner answered (13.2, 2026-12-08): Option B, our own reader on `cfb` 1.2.2
(SheetJS), NOT `doc-codec`.** `cfb` 1.2.2 is the only new dependency of the stage (13.15): it is
pinned exactly, its Apache-2.0 licence is served from our own site and named in the Privacy section,
and `npm audit` must be clean. It is thirteen years old, has 44 versions and one maintainer, and has
had no release since 2022-06-13; it does one thing only, and everything above it is our own code.
The young codec family (`doc-codec` 6.1.30: three months old, 91 versions, one maintainer) is **not**
a dependency.

**What our reader reads from the container.** Four streams, and nothing else:

1. `WordDocument`: the text, the FIB, and the inline picture bytes that sit in the stream;
2. the table stream the FIB names, `1Table` or `0Table`: the piece table, the paragraph and character
   formatting, the section table, the header and footer table and the style sheet;
3. `Data`: the bytes of pictures and of other inline data the FIB points at;
4. `\x05SummaryInformation` (and `\x05DocumentSummaryInformation` when it is there): the document
   properties.

Every other stream and storage is counted for `LIMITS.cfbEntries` and is never read: a macro storage
(`Macros`, `_VBA_PROJECT_CUR`), an OLE object's storage, an embedded package. **Nothing in the
container is ever run** (section 5).

**What it must read from those streams.**

- **The FIB**: where the text is, where the tables are, whether the text is compressed 8-bit or
  UTF-16, which table stream to use, and the counts of characters in the body and in each story.
- **The piece table** (the CLX): the pieces of text and where each one starts and ends, so a moved
  paragraph can be told from a deleted one.
- **The paragraph and character formats** (the PAPX and CHPX bins and their FKP pages): bold, italic,
  underline, font, size, colour, alignment, indentation and spacing, as the Word reader resolves them
  today (`packages/engine/src/readers/docx/format.ts:76`).
- **The section** (the PlcfSed and its SEPX): the page size, the margins and which header and footer
  stories belong to which section.
- **The header and footer stories** (the Plcfhdd and the story texts), kept apart from the body, as
  SPEC 3.6 and DOC-8 require.
- **The pictures**: the inline shapes, compared as pictures when they are PNG, JPEG or WebP, and by
  their bytes only when they are anything else, exactly as the Word reader does
  (`packages/engine/src/readers/docx/pictures.ts:28`).

**What is left out, as a Known limits line** (one line in the site's About section, drawn from
`MESSAGES.knownLimitGroups`, in the owner's wording at build time; the wording proposed here is a
proposal; 13.13's answer is Option A):

> In a Word 97-2003 file, floating objects, text boxes, embedded objects and macros are not compared.

**What the bounds must do, and what was measured.** `cfb` 1.2.2 lists 2,004 entries in 53.23 ms and
40,004 entries in 279.0 ms, and **it read `cycle.doc` without refusing it** (4 entries in 0.61 ms,
`WordDocument` content 1,024 bytes for a two-sector cycle), where `doc-codec` refused the same file in
27 ms. So the bounds cannot be left to `cfb`, and they cannot wait until `cfb` has opened the
container either, because a worse container could hurt `cfb` itself: **our own code checks the
header, counts the directory's entries against `LIMITS.cfbEntries` and walks every sector chain with
the step cut-off, on the raw bytes, and only a container that passes is handed to `cfb`.** The step
cut-off is the one `packages/engine/src/intake/cfb.ts:59`-`:61` already uses for the directory. A test
must prove that `cfb` is never called on a container that fails the check (Part E). `word-extractor`
1.0.4 is **not safe** for a hostile file: a two-sector FAT cycle in a 3 KB container made it allocate
until the process died (measured). **Part E builds this reader and says when it is done.**

### 4.4 What the codecs' family brings with it (odf.js, rtf-codec, doc-codec)

The three come from one publisher and share `document-schema.js` 7.16.6, `byte-codec` 2.1.2 and
`archive-codec` 1.11.31; `odf.js` adds `fast-xml-parser` 5.12.1; all three add `zod` 4.6.6. The
measured sizes of those packages on disk: `document-schema.js` 3.8 MB, `byte-codec` 832 KB,
`archive-codec` 500 KB, `fast-xml-parser` 1.4 MB, `zod` 8.1 MB, `fflate` 828 KB (the version we
already ship is `^0.8.3`). **Measured facts the owner weighed (question 13.3, answered Option A):**

- `document-schema.js`'s own published files contain `new Function("exports", snapshotContents)(data)`
  inside bundled Vitest snapshot code, and strings about `child_process` and `vi.useFakeTimers`
  (measured over its 78 `.js`/`.mjs`/`.cjs` files: 2 `new Function`, 4 `child_process`);
  `zod`'s own files contain 8 `new Function` occurrences (measured over its 248 files), all in its
  optional compile path, which its own comments say a `jitless` setting avoids.
- **In a bundle made with the repository's own bundler, none of the three readers carries
  `new Function`, `eval(`, `innerHTML`, `fetch(`, `child_process` or `vitest`** (appendix A.11),
  and the three bundles read our probe files correctly. **The `odf.js` and `rtf-codec` bundles do
  carry one `Function("")` call each** (zod's own check for whether code can be generated, inside a
  `try`/`catch`); measured with Node's `--disallow-code-generation-from-strings` (what the site's
  policy does in a browser), all three bundles still read their probe files (appendix A.11).
- The packages say they are "under active development" (doc-codec, rtf-codec).
- **How old the family is** (measured 2026-12-08, appendix A.14): `odf.js` first released 2026-07-31
  with 235 versions, `document-schema.js` 2026-08-01 with 134, `byte-codec` 2026-08-05 with 59,
  `archive-codec` 2026-08-17 with 71, `doc-codec` and `rtf-codec` 2026-09-03 with 91 and 83. All
  six come from one maintainer (`jmearman <joseph@mearman.co.uk>`) and one repository
  (`git+https://github.com/ExaDev/documents.js.git`). Their older dependencies are not young:
  `fast-xml-parser` since 2017-01-28 with 203 versions, `zod` since 2020-03-07 with 1,013. **The
  owner's answer of 2026-12-08 (13.2 and 13.15) takes none of them: the stage's only new dependency
  is `cfb` 1.2.2.**

---

## 5. Nothing is ever run

**The rule, as Stage 12 wrote it** (`docs/STAGE12_PLAN.md`, section 6): a file is read and nothing
else; it is never executed, never evaluated, never imported and never drawn as markup; no `eval`,
no `new Function`, no `innerHTML` anywhere in the engine or the site; and the security policy
forbids them in the browser too.

**What each format can carry, and how it is kept from running.**

| What | Where it lives | How it is kept from running | How a test proves it |
| --- | --- | --- | --- |
| **Macros in an ODT** | **not verified in this plan** (which part of the package holds them) | the reader walks `content.xml` and `styles.xml` only, as the Word reader walks the parts it asks for (`packages/engine/src/readers/docx/package.ts:73`); a script part is never unpacked and never parsed | a hostile pair whose package holds a script part: the expected answer is the text changes only, and a test asserts that no part outside the reader's list was read (the reader can count the parts it unpacked, as `Package.unpacked` does today) |
| **Macros in a DOC** | **not verified in this plan** (which storage or stream holds them) | the reader asks the container for `WordDocument`, the table stream and, for pictures and properties, `Data` and `\x05SummaryInformation` only; every other stream and storage is never read | the same: a hostile pair with a macro storage, and a test that the reader read only the streams it names |
| **An embedded object in an RTF** (`\object`, `\objdata`) | a destination group in the file | the destination is skipped, as the Word reader skips `w:txbxContent` (`packages/engine/src/readers/docx/body.ts:53`-`:57`); **measured: rtf-codec drops it with the diagnostic "an \object destination's \objdata is not a payload this reader produced ... so the object is dropped; its \result fallback content, if any, is read in its place"** | a hostile pair whose `\objdata` is a real OLE container: the expected answer has no card for the object, and the marker test below proves nothing ran |
| **An embedded OLE object in a DOC** | **not verified in this plan** (which storage holds it) | the reader never opens a storage it does not name (above) | the same |
| **An embedded object in an ODT** | a `draw:object` frame pointing at a sub-document part | the frame is read as a picture placeholder or skipped; the sub-document part is never unpacked | the same |
| **A field** (`\field` in RTF, `w:fldSimple` and `w:fldChar` in DOCX) | a destination or a run | the field's **code is never text and the address is never fetched**: the Word reader keeps the result and drops the code (`packages/engine/src/readers/docx/body.ts:254`-`:262`); **measured: on our RTF every reader kept the result text `link text` and no text holds `http://example.com`** | a hostile pair with a `HYPERLINK` field to an outside address: the privacy check (`tools/browser-checks/privacy.mjs`) watches every request and fails when one leaves our origin |
| **An outside link in a picture** | a linked picture | the Word reader never fetches a linked picture: "its link's text stands in for its bytes" (`packages/engine/src/readers/docx/pictures.ts:14`-`:15`, `:58`); the same rule for ODT and RTF | the same privacy check |
| **A macro or a script in a document property, a comment or a note** | text in a part | it is text: it is compared as words and never run | the same |

**The marker-file proof** (the precedent is `unsafe-45-script-file`,
`docs/STAGE12_PLAN.md` section 6, item 1): for each of the three formats, one safety pair holds a
**harmless** payload whose only effect, if it were ever run, would be to create a marker file with a
unique name. The test looks for that file after the comparison and fails if it is there. Nothing is
deleted and nothing is changed by the payload.

**The proof from the code, to be re-run in the part:**

```
$ grep -rn "\beval(\|new Function\|innerHTML\|dangerouslySetInnerHTML\|child_process\|execSync" \
    packages/engine/src apps/web/src --include=*.ts --include=*.tsx | grep -v "\.test\."
```

(the same grep as `docs/STAGE12_PLAN.md` section 6; on master it prints nothing). If a library is
chosen, the same grep is run over the **built site** (`apps/web/dist`) and the release check
(`scripts/check-release.mjs`) grows a line for it. **Measured on the three codec bundles: 0
occurrences of `new Function`, `eval(` and `innerHTML`, and one `Function(` call in the `odf.js` and
the `rtf-codec` bundle (appendix A.11); 0 in `doc-codec`'s bundle.**

---

## 6. The pairing

**What the locked rule says today** (locked decision 6 as Stage 12 changed it, SPEC decision 206
(b)): PDF is compared with PDF and Word with Word; raster images with each other in any mix; SVG
with SVG; no Word against PDF; and any two Text & Code files with each other. The ROADMAP's Stage 13
line says: "The pairing rule stays: a document is compared with the same format."

**What that means for the three formats if nothing else changes:** ODT with ODT, RTF with RTF, DOC
with DOC; each pair is read by its own reader and compared by the same comparers as Word
(`compareDocuments`, `packages/engine/src/compare.ts:502`). The front desk's `canPair`
(`packages/engine/src/intake/intake.ts:40`) already refuses anything else, and the refusal message
(`MESSAGES.cannotPair`, `packages/engine/src/model/messages.ts:162`) names the pairs the engine
really compares, so it must be reworded when the new formats exist.

**The questions the rule left, and the owner's answers of 2026-12-08:**

- **13.1** May an ODT be compared with a DOCX, an RTF with a DOCX, a DOC with a DOCX? They are all
  "Word documents" to a user, and the Word reader, the ODT reader and the RTF reader all produce the
  same shared language; but a pair read by two different readers can differ in ways that show as
  false changes (a heading read as a heading on one side and as a bold paragraph on the other),
  which is the very reason "Word against PDF" is not in V1. **Answered: no. Same format only: ODT
  with ODT, RTF with RTF, DOC with DOC.**
- **13.1** May a file whose **name** is `.doc` but whose **bytes** are an RTF or a zip be compared
  with a `.doc`? **Answered on 2026-12-08: the bytes decide the format, and the pair is refused
  unless both real formats pair. Corrected on 2026-12-09:** this byte decision runs only under
  `.odt`, `.rtf` and `.doc`; every other ending keeps master's exact answer, and the wider
  bytes-decide rule waits for the part that turns the reader on.
- **13.7** Does a cross-format document pair need a new label (the image family has "Format
  changed" for a PNG that became a WEBP, SPEC 3.8)? **Answered: no new label; with 13.1's answer no
  such pair is ever compared.**

**What this settles for the parts:** the pairing rule is one function, `canPair`, and it refuses every
pair whose two detected formats differ (Part B). Only the three new endings may detect ODT, RTF or
DOC; every other ending keeps master `85d13d5`'s detection and pairing answer. No new label is
added, and the refusal message is reworded to name the new formats when they are turned on.

---

## 7. The views, the labels, the exports and the homepage card

### 7.1 What stays the same

- **The views.** A document result has Side by Side, Redline, Text View and Raw Changes
  (`apps/web/src/Result.tsx:63`-`:64`); the tabs are chosen by the format
  (`apps/web/src/Result.tsx:1080`), so a new document format gets them with no new tab. There is no
  picture view for a document without drawn pages (VIEW-14).
- **The labels.** The Word labels of section 2.3 are reused as they are: **no new label is
  proposed**.
- **The comparers.** `compareDocuments` and everything under `packages/engine/src/compare/` work on
  the shared language, so they are untouched: text, tables, headers and footers, pictures inside
  documents, section layout, properties, the repeated-swap group, the switches and the hidden
  counts.
- **The four exports.** JSON, HTML, PNG and the PDF report are drawn from the export model
  (`apps/web/src/export/model.ts`), which is built from the result and the screen's state, so they
  carry the new formats with no change of shape.
- **Images and Vector.** Untouched (the owner's decision 3 of 2026-11-24).

### 7.2 What changes

| What | The change | Where |
| --- | --- | --- |
| The model | `DOCUMENT_FORMATS` grows by the new formats | `packages/engine/src/model/file.ts:8` |
| The front desk | the three types from the bytes (section 3), the endings, the pairing, the limits | `packages/engine/src/intake/intake.ts:34`-`:43`, `:96`-`:118`; `packages/engine/src/intake/detect.ts:41` |
| The readers | one new folder per format under `packages/engine/src/readers/` | `packages/engine/README.md:15` |
| The worker | `viewOf` builds the Word view for `docx` and `pdf` today; the new formats must be added there to get the Word-style view (bands for headers and footers, picture rows) | `packages/engine/src/worker/handler.ts:93`-`:95` |
| The Ignore row | a row per new format, as the Word row (spacing, capitals, punctuation, formatting) | `apps/web/src/Result.tsx:226`-`:229` |
| The File details panel | the name shown for a file (`displayNameOf`) and the page count when the reader knows it | `packages/engine/src/intake/displayName.ts:28`; `packages/engine/src/model/file.ts:26` |
| The PDF report | its note that a Word picture card holds no picture is written for `format === 'docx'`; it must cover the new formats that carry pictures (13.10 answered Option A) | `apps/web/src/export/pdfReport.ts:240` |
| The home screen | the Documents card's "Word documents" group grows by ODT, RTF and DOC **when each is built**, and the card's summary line with it; nothing says "coming soon" | `apps/web/src/Home.tsx:88`-`:103` |
| The wording | the "it compares" sentence, the pairing refusal, the unsupported-format message, the About section's format sentence, the page-limit message (today "This Word file has N pages..."), the password message, the notes notice, the Known limits | `packages/engine/src/model/messages.ts:17`, `:162`, `:165`, `:501`, `:154`, `:170`, `:195`, `:64`-`:133` |
| The Privacy section | every new tool the site ships has its licence served beside it and is named in the list; the release check grows a line | `packages/engine/src/model/messages.ts:531`; `scripts/check-release.mjs` |
| The browser checks | the walk, the exports check, the privacy proof, the states check and the safety check learn the new formats | `tools/browser-checks/` |

**No new label is proposed, and with the answers of 2026-12-08 none is added.** The two things that
could have asked for one are both answered: a cross-format document pair (13.7, Option A, and with
13.1's answer no such pair is ever compared) and a card for "this file has a macro or an embedded
object" (13.12, Option A: such things stay a notice, as `MESSAGES.wordNotesNotCompared` is today).

---

## 8. The limits

**The limits that already hold for every file** (`packages/engine/src/model/limits.ts:4`): any file
`LIMITS.anyFileBytes` = 50,000,000 bytes; a document `LIMITS.documentPages` = 300 pages. The
ROADMAP's Stage 13 line says the new formats have "the same page and size limits (300 pages, 50
MB)".

| Format | What it needs on top | Proposed number | Measured |
| --- | --- | --- | --- |
| **ODT** | nothing new: it is a zip, so the three zip limits and the XML depth already in `LIMITS` apply (`zipEntries` 2,000; `zipUnpackedBytes` 200,000,000; `zipCompressionRatio` 100 once past `zipRatioAfterBytes` 20,000,000; `xmlMaxDepth` 256) | no new limit | a zip declaring 250,000,000 unpacked bytes (243,123 bytes on disk) was **refused in 1.0 ms** with "This file couldn't be opened safely, so DiffDoc stopped."; a zip with 2,500 entries (255,302 bytes) was **refused in 3.4 ms** with the same message (appendix A.6) |
| **RTF** | a **nesting limit**, checked before the body is parsed | **`LIMITS.rtfMaxDepth` = 256 groups** (the same number as `xmlMaxDepth`, and the number `rtf-codec` 8.1.31 uses by default) | a 10,000-deep file (40,011 bytes): `rtf-codec` refused it in **14.5 ms** ("group nesting exceeded the 256-level limit"); `@jonahschulte/rtf-toolkit` refused it in **42.5 ms** ("Maximum group nesting depth (100) exceeded"); `rtf-parser` took **2,924.7 ms** and 83 MB; `rtf-parser-wasm` parsed it in 15.1 ms with no limit; **a plain depth scan of the same bytes took 1.56 ms** |
| **RTF** | the bytes | the 50 MB file limit, as for every file | a 5,000,045-byte RTF of ordinary paragraphs: `rtf-parser` read it in **1,407.6 ms** with **323 MB** of memory and 84,934 paragraphs |
| **DOC** | a **bound on the container's directory** (streams and storages) | **`LIMITS.cfbEntries` = 2,000** (the same number as `zipEntries`; a real `.doc` holds a handful: `WordDocument`, `1Table` or `0Table`, `Data`, `\x05SummaryInformation`, and whatever storages a file happens to carry) | our own directory walk (`hasEncryptedPackage`, `packages/engine/src/intake/cfb.ts:30`): **0.58 ms** on `probe.doc`, **0.09 ms** on `cycle.doc`, **8.30 ms** on a 2,000-stream container (1,291,264 bytes); `doc-codec` refused the 2,000-stream container in **75 ms**; `cfb` listed 2,004 entries in **53.23 ms** and 40,004 entries (25,801,216 bytes) in **279.0 ms**; `word-extractor` threw a `RangeError` in 18 ms and in 64 ms on the two |
| **DOC** | a bound on every sector chain, so a cycle cannot loop | every chain is cut off after as many steps as the file has sectors, as `cfb.ts:59`-`:61` already does for the directory | **a 3,072-byte container with a two-sector cycle made `word-extractor` 1.0.4 allocate until the process died** (SIGABRT after 3.6 s at a 512 MB heap cap, appendix A.9); our own walk answered in 0.09 ms; `doc-codec` refused it in 27 ms; **`cfb` 1.2.2 did not refuse it** (4 entries in 0.61 ms, `WordDocument` content 1,024 bytes), so with 13.2's answer the bound must be our own code on the raw bytes, before the bytes are given to `cfb` at all |
| **all three** | the page limit | 300 pages, as for Word: the larger of what the file claims and what the reader counts | **no stored page count was verified for any of the three** (section 3); what can be counted is a lower bound (explicit breaks and section ends). 13.4 answered Option A |

**The numbers proposed here are proposals.** `LIMITS.rtfMaxDepth` and `LIMITS.cfbEntries` are new
constants in `packages/engine/src/model/limits.ts`, each read by the message that names it, as every
other limit is (`packages/engine/src/model/messages.ts:3`). **Answered (13.5, 2026-12-08): Option A,
as the plan proposes.**

---

## 9. The answer key

**Every existing pair stays at 0 missed changes and 0 false alarms, and no existing `expected.json`
changes.** The Word path is not touched by the new readers, and the prose path stays protected by
`packages/engine/src/compare/txt-golden.json`.

**The pairs proposed** (the names follow the answer key's own convention; 13.9 answered Option A, so
the list below is the list):

| Format | Find-it | Leave-alone | Safety |
| --- | --- | --- | --- |
| **ODT** | `odt-01-text-edited` (a word changed in a paragraph), `odt-02-heading-changed`, `odt-03-paragraph-added`, `odt-04-paragraph-moved`, `odt-05-bold-added` (Formatting changed), `odt-06-heading-became-paragraph` (Style changed), `odt-07-table-row-changed`, `odt-08-table-row-added`, `odt-09-header-edited`, `odt-10-footer-edited`, `odt-11-image-added`, `odt-12-image-swapped`, `odt-13-properties` (title and author), `odt-14-page-layout` (page size or orientation), `odt-15-list-item-changed` | `odt-16-same-content-new-zip` (the same parts packed again, in another order and another compression: no changes), `odt-17-footer-page-numbers` (a page number that counts up), `odt-18-properties-ignored` (only dates differ) | `unsafe-46-odt-zip-bomb` (declares more than `zipUnpackedBytes`), `unsafe-47-odt-too-many-entries`, `unsafe-48-odt-doctype` (a DOCTYPE in `content.xml`), `unsafe-49-odt-deep-xml` (nesting over 256), `unsafe-50-odt-script-part` (a script part in the package, with the marker-file proof), `unsafe-51-odt-renamed` (a DOCX named `.odt`: refused as damaged, 13.26) |
| **RTF** | `rtf-01-text-edited`, `rtf-02-bold-added`, `rtf-03-paragraph-added`, `rtf-04-paragraph-moved`, `rtf-05-table-row-changed`, `rtf-06-header-edited`, `rtf-07-footer-edited`, `rtf-08-image-swapped`, `rtf-09-properties` (`\info` title and author), `rtf-10-page-layout` (`\paperw` and `\paperh`), `rtf-11-unicode-escape` (`\uN` against the code-page byte) | `rtf-12-same-text-other-codepage` (`\ansicpg1252` against `\ansicpg1251` with the same words), `rtf-13-crlf-vs-lf` (the same RTF with other line endings), `rtf-14-ignorable-destination` (an added `{\*\...}` group: no change) | `unsafe-52-rtf-deep-groups` (10,000 nested groups: refused by the nesting limit), `unsafe-53-rtf-unbalanced` (one `}` too many), `unsafe-54-rtf-object` (an `\object` with `\objdata` and the marker-file proof), `unsafe-55-rtf-huge-bin` (a `\binN` group of 1,000,000 bytes holding NUL bytes and the bytes of a word that is also real text: read, and the answer is the one text change only), `unsafe-56-rtf-named-doc` (an RTF named `.doc`) |
| **DOC** | `doc-01-text-edited`, `doc-02-bold-added`, `doc-03-paragraph-added`, `doc-04-paragraph-moved`, `doc-05-table-row-changed`, `doc-06-header-edited`, `doc-07-footer-edited`, `doc-08-image-swapped`, `doc-09-properties` (SummaryInformation title and author), `doc-10-page-layout` (a section's page size), `doc-11-compressed-piece` (8-bit text against UTF-16 text with the same words) | `doc-12-same-content-new-container` (the same streams packed again), `doc-13-footer-page-numbers`, `doc-14-properties-ignored` (only dates differ) | `unsafe-57-doc-fat-cycle` (a two-sector cycle: refused as unsafe, 13.33), `unsafe-58-doc-many-streams` (over `LIMITS.cfbEntries`: refused as unsafe, 13.33), `unsafe-59-doc-not-word` (a container with no `WordDocument`: refused as damaged), `unsafe-60-doc-macro-storage` (with the marker-file proof), `unsafe-61-doc-encrypted` (the password message) |

**The round-2 misnamed matrix pairs (25, built in Part H).** Each pair holds the same bytes on both
sides. An accepted pair uses a file the reader can read and expects no changes; a refused pair
expects the exact front-desk refusal. The four own-ending controls (`rtf-no-nul.rtf`, `rtf-bin.rtf`,
`odt.odt`, `doc.doc`) are not misnamed cases.

The column below is **today's answer** (the matrix test at `e07ee2c` with the owner's answers
13.25, 13.26 and 13.33), not master `85d13d5`'s: the five lines marked changed are the ones those
answers moved (`misnamed-06`, `misnamed-13` and `misnamed-24` by 13.26, and the two hybrid lines by
13.25).

| Pair | Bytes under another name | Today's answer |
| --- | --- | --- |
| `misnamed-01-rtf-no-nul-txt` | RTF without NUL bytes named `.txt` | accepted as TXT |
| `misnamed-02-rtf-no-nul-md` | RTF without NUL bytes named `.md` | accepted as Markdown |
| `misnamed-03-rtf-no-nul-py` | RTF without NUL bytes named `.py` | accepted as code |
| `misnamed-04-rtf-no-nul-json` | RTF without NUL bytes named `.json` | accepted as code |
| `misnamed-05-rtf-no-nul-docx` | RTF without NUL bytes named `.docx` | damaged |
| `misnamed-06-rtf-no-nul-doc` | RTF without NUL bytes named `.doc` | damaged (changed by 13.26; master `85d13d5` said unsupported `.doc`) |
| `misnamed-07-rtf-no-nul-no-ending` | RTF without NUL bytes with no ending | unsupported kind |
| `misnamed-08-rtf-bin-txt` | RTF with a `\bin` group named `.txt` | damaged |
| `misnamed-09-rtf-bin-md` | RTF with a `\bin` group named `.md` | damaged |
| `misnamed-10-rtf-bin-py` | RTF with a `\bin` group named `.py` | damaged |
| `misnamed-11-rtf-bin-json` | RTF with a `\bin` group named `.json` | damaged |
| `misnamed-12-rtf-bin-docx` | RTF with a `\bin` group named `.docx` | damaged |
| `misnamed-13-rtf-bin-doc` | RTF with a `\bin` group named `.doc` | damaged (changed by 13.26; master `85d13d5` said unsupported `.doc`) |
| `misnamed-14-rtf-bin-no-ending` | RTF with a `\bin` group and no ending | unsupported kind |
| `misnamed-15-odt-docx` | ODT named `.docx` | damaged |
| `misnamed-16-odt-zip` | ODT named `.zip` | unsupported `.zip` |
| `misnamed-17-odt-txt` | ODT named `.txt` | damaged |
| `misnamed-18-doc-docx` | DOC named `.docx` | damaged |
| `misnamed-19-doc-xls` | DOC named `.xls` | unsupported `.xls` |
| `misnamed-20-doc-txt` | DOC named `.txt` | damaged |
| `misnamed-21-doc-no-ending` | DOC with no ending | unsupported kind |
| `misnamed-22-hybrid-docx` | valid Word package with an ODT `mimetype`, named `.docx` | refused as unsafe (changed by 13.25; master `85d13d5` accepted it as DOCX) |
| `misnamed-23-hybrid-odt` | valid Word package with an ODT `mimetype`, named `.odt` | refused as unsafe (changed by 13.25; master `85d13d5` accepted it as DOCX) |
| `misnamed-24-no-word-document-doc` | container without `WordDocument`, named `.doc` | damaged (changed by 13.26; master `85d13d5` said unsupported `.doc`; 13.33 keeps it damaged) |
| `misnamed-25-no-word-document-docx` | container without `WordDocument`, named `.docx` | damaged |

**How the files will be made.** Three ways (13.9 answered Option A, and 13.16 answered Option A):

1. **By code in `tools/answer-key/generate.py`**, as every other pair is made today. This plan built
   one file of each format by hand in `/tmp` (`build-odt.py`, `build-rtf.mjs`, `build-doc3.mjs`), so
   the generator can do it: an ODT is a zip of XML parts written by the generator; an RTF is text; a
   DOC is a container whose streams the generator writes.

   **How the generator writes a DOC container (13.17 answered Option C).** A `.doc` is a CFB container:
   a header, a FAT, a directory of stream entries, and a mini-FAT for the streams that are smaller than
   512 bytes. **`generate.py` writes those bytes itself: the header, the FAT, the directory and the
   mini-FAT, with no new tool, no Node step and no new Python package.** The owner's reason, word for
   word: "the DOC reader uses cfb, so files written by cfb would be checked by the same library that
   wrote them; bytes written by the generator are an independent check, and they are also the only way
   to make the hostile containers (the FAT cycle, too many streams, no WordDocument)."

   The generator must write the four streams the reader reads (`WordDocument`, `1Table`, `Data`,
   `\x05SummaryInformation`) with the FIB, the piece table, the paragraph and character formatting
   bins, the section table and the header and footer table that the reader of section 4.3 expects, and
   it must be able to write the hostile shapes as well: a FAT that cycles (`unsafe-57-doc-fat-cycle`),
   a directory with more entries than `LIMITS.cfbEntries` (`unsafe-58-doc-many-streams`) and a
   container with no `WordDocument` stream (`unsafe-59-doc-not-word`). This plan's probes built all of
   them by hand (`/tmp/s13-probe/build-doc3.mjs`, `build-doc-hostile.mjs`, `build-doc-big.mjs`,
   appendix A.1 and A.9), so the generator's writer is a re-implementation in Python of what those
   scripts did, and the part must prove the two agree by comparing the generator's container with the
   probe's byte for byte.

2. **By a real office program: LibreOffice, which the owner installs himself** (13.16 answered Option
   A; the developers do not install it and do not run it, and no password is ever asked for or typed).
   It is not installed on this machine today (measured: `which libreoffice soffice` prints nothing).
   **The command, run by the owner or by the part once it is installed:**

   ```
   soffice --headless --convert-to odt --outdir <the pair's folder> <the source document>
   soffice --headless --convert-to rtf --outdir <the pair's folder> <the source document>
   soffice --headless --convert-to doc:"MS Word 97" --outdir <the pair's folder> <the source document>
   ```

   The first argument after `--convert-to` is the format; for a `.doc` the filter name is written in
   quotes (`doc:"MS Word 97"`), and **the part must run each command once and write down the filter
   name LibreOffice accepts**, because this plan could not run it here. **Which pairs come from it:**
   a handful of "real producer" pairs, so that the readers are checked on what an office program
   really writes and not only on hand-built files:

   | Pair | Made by | What it proves |
   | --- | --- | --- |
   | `real-01-odt-from-libreoffice` (find-it) | two source documents converted with `--convert-to odt` | a real ODT's master page, automatic styles and manifest are read |
   | `real-02-rtf-from-libreoffice` (find-it) | two source documents converted with `--convert-to rtf` | a real RTF's list table, stylesheet and `{\*\...}` destinations are read |
   | `real-03-doc-from-libreoffice` (find-it) | two source documents converted with `--convert-to doc:"MS Word 97"` | a real DOC's `ChpxFkp` and `PapxFkp` pages, `Plcfhdd` and style sheet are read |
   | `real-04-odt-resaved` (leave-alone) | one ODT converted to ODT again | a re-save that changes only the zip and the metadata's dates is not a change |

   **The files LibreOffice writes are committed as files** in `answer-key/pairs/<pair>/old` and
   `.../new`, exactly as the other pairs' files are; `generate.py` does not call LibreOffice, so the
   answer key stays re-runnable on a machine that has no office program. The expected cards of these
   four pairs are written by hand from what the two files really contain, and the generator does not
   regenerate the files.

3. **By a library's writer** (`doc-codec`'s `writeDocContent` writes genuine `.doc` bytes, and its
   README says LibreOffice opens its output). That gives rich `.doc` fixtures without an office
   program, but a file written by the same family that reads it is not an independent check, and with
   13.2's answer that family is not a dependency of the stage.

**The recommendation (13.9 answered Option A):** both (1) and (2): the generator builds the pairs the
plan needs so that they are re-runnable on every commit, and the four "real producer" pairs of the
table above are added to the answer key as files. `answer-key/scored.json` grows by the new names,
and `scripts/eval.mjs`'s own list of formats grows with them, so the pairs are scored and not left
"not scored yet". **The DOC pairs of (1) are made by `generate.py` itself (13.17 answered Option C),
so nothing waits.**

---

## 10. Questions for the owner

Each question has options and a recommendation. **Nothing is decided in this plan.** The owner's
answers of 2026-12-08 (section 1a) are written under each question: **13.1 to 13.17 are all answered,
and no question is open.**

**13.1 The pairing of the new document formats.** The ROADMAP says "a document is compared with the
same format". May a document be compared with a document of another format?

- **Option A (recommended): the same format only**, as the ROADMAP says: ODT with ODT, RTF with RTF,
  DOC with DOC. A pair read by two different readers can show false changes (a heading read as a
  heading on one side and as a bold paragraph on the other), which is why "Word against PDF" is not
  in V1.
- Option B: the **Word family together** (DOCX, ODT, RTF and DOC with each other). One rule for the
  user, but the accuracy promise is at risk until it is measured; it would also change locked
  decision 6 and the pairing refusal.
- Option C: **ODT with DOCX only** (the two a user is most likely to mix), RTF and DOC alone.
- And a sub-question: a file named `.doc` whose bytes are an RTF or a zip. **Recommended:** the
  bytes decide the format (as today for every other file), and the pair is refused unless both
  files' real formats pair under the rule above.

**Answered (2026-12-08): Option A, and the sub-question as recommended.** Same format only: ODT with
ODT, RTF with RTF, DOC with DOC. **Corrected on 2026-12-09:** the new byte checks run only under
`.odt`, `.rtf` and `.doc`; every other ending keeps master `85d13d5`'s exact answer. The wider
bytes-decide rule and the hybrid refusal are open for the owner in Part F.

**13.2 The reader of each format.**

- **ODT. Option A (recommended): our own reader** on the package reader and XML parser we already
  ship (nothing new to fetch, serve or licence). Option B: `odf.js` 11.2.11 (MIT; it read our file
  completely; bundle 308,367 bytes with one `Function("")` call; its dependency files hold
  `new Function`, see 13.3).
- **RTF. Option A (recommended): our own reader** (a byte lexer with a nesting limit; the libraries
  that run in a worker either drop the headers and footers or turn a picture's bytes into text).
  Option B: `rtf-codec` 8.1.31 (MIT; read everything else; bundle 591,184 bytes with one
  `Function("")` call; **drops the header and the footer**). Option C: `rtf-parser-wasm` 0.4.3 (MIT;
  a 198,718-byte `.wasm`; mixes the header, the footer and the properties into the body and has no
  nesting limit).
- **DOC. Option A: `doc-codec` 6.1.30** (MIT; read our file's paragraphs, section and both header and
  footer stories; refused both hostile containers; bundle 99,727 bytes; three months old, 91 versions,
  one maintainer). **Option B (the owner's answer): our own reader on `cfb` 1.2.2** (Apache-2.0; a
  container reader only, thirteen years old, 44 versions, no release since 2022-06-13; everything
  above it is our own code). Option C: **DOC is not built in this stage** (the ROADMAP says "ODT and
  RTF first, then DOC"; see 13.14).

**Answered (2026-12-08): ODT Option A, RTF Option A, DOC Option B.** ODT: our own reader. RTF: our own
reader. DOC: **our own reader on `cfb` 1.2.2 (SheetJS), not `doc-codec`.** Section 4.3 says which
streams the reader reads and what it must read.

**13.3 A library whose own files contain `new Function`.** `odf.js`, `rtf-codec` and `doc-codec`
depend on `zod` 4.6.6 (8 `new Function` in its optional compile path) and `document-schema.js`
7.16.6 (2, one inside bundled Vitest snapshot code). **In a bundle made with the repository's own
bundler none of the three readers carries `new Function`, `eval(` or `innerHTML`** (measured), but
the `odf.js` and `rtf-codec` bundles carry **one `Function("")` call each** (zod's own check for
whether code can be generated, inside a `try`/`catch`; with code generation from strings forbidden
the three bundles still read their probe files, appendix A.11), and the rule says "no `eval`, no
`new Function` ... anywhere in the engine or the site".

- **Option A (recommended): the rule is about what the built site carries.** The part that installs
  a library greps `apps/web/dist` for `new Function`, `Function(`, `eval(` and `innerHTML`, adds
  that grep to `scripts/check-release.mjs`, and the stage stops if any of them is found. If the
  owner picks a codec whose bundle holds the one `Function("")` call, the release check would stop
  the stage, so this option only works with a library whose bundle holds none of them (as
  `doc-codec`'s does), or with our own readers.
- Option B: the rule is about the source of every dependency too, so the three codecs are not used at
  all (then ODT and RTF are read by our own readers, and DOC by 13.2's option B or C).
- Option C: the owner allows it for these packages only, in writing, with the release check.

**Answered (2026-12-08): Option A.** The built site is grepped for `new Function`, `Function(`,
`eval(` and `innerHTML`, and the grep goes into `scripts/check-release.mjs`. With the owner's answer
to 13.2 the stage's only new dependency is `cfb` 1.2.2, whose own files hold none of the four
(appendix A.12), so the grep is a guard for the future rather than a present problem.

**13.4 The page count when a file has no page count we can trust.** Today the Word reader takes the
larger of what `docProps/app.xml` claims and the pages it counts, and refuses over 300. For ODT, RTF
and DOC no stored page count was verified in this plan, and what can be counted (explicit breaks,
section ends) is a lower bound.

- **Option A (recommended): the same rule as Word**: the reader counts what it can, takes the larger
  of that and any count the file stores (once the part has verified where it is stored), and refuses
  over 300 with the Word wording changed to name the format. When the file has no boundaries at all,
  the pages are "not known" and the locations fall back to "under the heading", as Word does today.
- Option B: a document of these formats is refused unless its page count can be found, because a
  wrong count could let a 400-page file through or refuse a 20-page one.
- Option C: no page limit for these formats at all (the file limit of 50 MB still holds).

**Answered (2026-12-08): Option A, as the plan recommends.**

**13.5 The limits on top of 300 pages and 50 MB.**

- **Option A (recommended): `LIMITS.rtfMaxDepth` = 256 groups** (the number `xmlMaxDepth` and
  `rtf-codec` already use; measured: a 10,000-deep file is refused in 14.5 ms by `rtf-codec`, and a
  plain depth scan costs 1.56 ms) **and `LIMITS.cfbEntries` = 2,000** (the number `zipEntries`
  already uses; measured: our own directory walk costs 8.30 ms at 2,000 entries, `cfb` 53.23 ms),
  and no new limit for ODT (the zip limits and the XML depth already apply; measured refusals in
  1.0 ms and 3.4 ms).
- Option B: other numbers (the owner names them).
- Option C: no new limits; the 50 MB file limit and the reader's own bounds are all there is.

**Answered (2026-12-08): Option A, as the plan recommends.** `LIMITS.rtfMaxDepth` = 256 and
`LIMITS.cfbEntries` = 2,000, and no new limit for ODT.

**13.6 RTF headers and footers.** SPEC 3.6 and DOC-8 require headers and footers to be compared apart
from the body. `rtf-codec` drops them (measured, with a diagnostic); `officeparser` keeps them apart;
the other worker-capable libraries mix them into the body.

- **Option A (recommended): the RTF reader keeps headers and footers apart**, which means our own
  reader (13.2's option A) or a reader built on the shape `officeparser` gives.
- Option B: `rtf-codec` is used and the result carries a notice that headers and footers in RTF
  files are not compared (new wording, the owner's).

**Answered (2026-12-08): Option A, as the plan recommends.** The RTF reader keeps headers and footers
apart.

**13.7 A cross-format document pair, and its label.** If 13.1 allows a pair of two document formats,
does it get a card?

- **Option A (recommended): no new label**; the pair is compared like any other and the File details
  panel shows each file's own format (as it does for a mixed Text & Code pair today).
- Option B: a new label "Format changed" for a document pair of two formats (the image family has it,
  SPEC 3.8).

**Answered (2026-12-08): Option A, as the plan recommends.** With 13.1's answer no cross-format
document pair is ever compared, so no new label is needed.

**13.8 The home screen and the wording.** The Documents card's "Word documents" group lists DOCX
today (`apps/web/src/Home.tsx:88`-`:89`).

- **Option A (recommended): the group grows to DOCX, ODT, RTF and DOC as each is built** (never
  before), the card's summary line with it, and the "it compares" sentence, the pairing refusal, the
  unsupported-format message and the About sentence are reworded in the same part; the owner approves
  the exact words before they go on the site (the Stage 12 way).
- Option B: a new group "Other documents" beside "Word documents".
- Option C: the formats are shown only in the About section.

**Answered (2026-12-08): Option A, as the plan recommends.**

**13.9 The answer key: how many pairs and how the files are made.**

- **Option A (recommended): the pairs of section 9** (15 find-it, 3 leave-alone and 6 safety for ODT;
  11, 3 and 5 for RTF; 11, 3 and 5 for DOC), the files made by the generator, plus the four pairs from
  LibreOffice that 13.16's answer brings.
- Option B: fewer pairs (the owner names which of section 9 to keep).
- Option C: more pairs, including every Word pair's ODT twin.

**Answered (2026-12-08): Option A, as the plan recommends.** The pairs of section 9, the files made by
the generator, plus the four real-producer pairs of section 9 (13.16).

**13.10 The PDF report's note for a picture card.** Today the report says a Word picture card holds no
picture (`apps/web/src/export/pdfReport.ts:240`, `format === 'docx'`).

- **Option A (recommended): the note covers every document format that can carry pictures** (the new
  formats included), because the engine gives the page no pixels for a document picture.
- Option B: the note stays for DOCX only, and the new formats' picture cards are drawn the same way
  without a note.

**Answered (2026-12-08): Option A, as the plan recommends.**

**13.11 A password-protected file of the three formats.**

- **Option A (recommended): refused with a message that names the format**, in the words of the Word
  one ("This Word file is password-protected, so DiffDoc can't open it. Remove the password and try
  again."), and the owner approves the three new sentences.
- Option B: the existing Word message is reused word for word for all three.
- Option C: the generic damaged message.

**Answered (2026-12-08): Option A, as the plan recommends.**

**13.12 What is not compared, and how it is said.** Macros, embedded objects, notes, comments and text
boxes are never compared. Today the notice says "Notes, comments and text boxes inside Word files
aren't compared." (`MESSAGES.wordNotesNotCompared`).

- **Option A (recommended): one notice per format, in the owner's words** (the existing Word one kept
  as it is), and a Known limits line for the new formats where the reader really leaves something out
  (for example a floating object or a text box in a DOC).
- Option B: the existing notice is widened to name Word, ODT, RTF and DOC files.
- Option C: no notice for the new formats.

**Answered (2026-12-08): Option A, as the plan recommends.**

**13.13 The Known limits.** The Word group holds one line: "DiffDoc does not show where the lines and
pages fall in a Word file." (`packages/engine/src/model/messages.ts:126`-`:131`).

- **Option A (recommended): one line of the same kind for the new formats**, in the owner's words,
  each in exactly one place and none written twice, and the one limits line keeps reading its numbers
  from `LIMITS`.
- Option B: no new lines.

**Answered (2026-12-08): Option A, as the plan recommends.**

**13.14 The order of the parts.** The ROADMAP says "ODT and RTF first, then DOC".

- **Option A (recommended): ODT, then RTF, then DOC**, each its own part with its own branch and
  report, and the site shows each format only when it is built.
- Option B: ODT and RTF together in one part, DOC in another.
- Option C: DOC is not built in this stage (13.2's option C).

**Answered (2026-12-08): Option A, as the plan recommends.** ODT, then RTF, then DOC, each its own
part with its own branch and report.

**13.15 May the engine take a new dependency?** This plan adds none. If 13.2 chooses a library, the
stage adds it to `packages/engine/package.json` pinned exactly, with its licence served from our own
site and named in the Privacy section, and `npm audit` clean.

- **Option A (recommended): yes, for the reader the owner picks, pinned exactly.**
- Option B: no new dependency at all; our own readers only (13.2's option A for ODT and RTF, and B or
  C for DOC).

**Answered (2026-12-08): Option A, but for `cfb` 1.2.2 ONLY**, pinned exactly, with its Apache-2.0
licence served from our own site and named in the Privacy section, and `npm audit` clean. **No other
new dependency.**

**13.16 LibreOffice.** It is not installed on this machine (measured). Should it be installed, so that
some answer-key files come from a real office program?

- **Option A (recommended): yes**, if the owner can install it: a few pairs from a real producer are
  the only way to know the readers handle what Word and LibreOffice really write. Nothing in the
  repository would depend on it; the pairs it makes would be committed as files.
- Option B: no; every pair is made by the generator, and the readers are checked only on hand-built
  files (the risk is in section 11).

**Answered (2026-12-08): Option A.** **The owner installs LibreOffice himself. Never ask for or type a
password for it.** The developers do not install it and do not run it; section 9 and Part H say how
the pairs are made once it is there.

**13.17 The tool that writes a DOC container for the answer key** (asked in round 2, answered in round
3). With 13.2's answer the DOC reader is our own code on `cfb` 1.2.2, and the answer key needs `.doc`
files to read. `tools/answer-key/generate.py` writes every other pair today; this plan's probes wrote
their containers with `cfb` 1.2.2 in Node (`/tmp/s13-probe/build-doc3.mjs`), so a tool may be needed in
the generator's environment.

- Option A: a **Node script** under `tools/answer-key/` that writes the container with `cfb` 1.2.2
  (the package the engine already pins), called by `generate.py`.
- Option B: a **Python package** that writes CFB containers, added to
  `tools/answer-key/requirements.txt` (the owner names it).
- Option C: **no tool**: `generate.py` writes the container's bytes itself (the header, the FAT, the
  directory and the mini-FAT), as this plan's probes did by hand.
- Option D: the DOC pairs are **not** made by the generator at all; they come only from LibreOffice
  (13.16) or from a real producer.

**Answered (2026-12-08): Option C.** `generate.py` writes the CFB container's bytes itself (the
header, the FAT, the directory and the mini-FAT), with no new tool, no Node step and no new Python
package. The owner's reason, word for word: "the DOC reader uses cfb, so files written by cfb would be
checked by the same library that wrote them; bytes written by the generator are an independent check,
and they are also the only way to make the hostile containers (the FAT cycle, too many streams, no
WordDocument)." Section 9 and Part H are written to match.

---

## 11. Risks

- **No real file from a real producer was measured.** Every probe file was built by this plan in
  `/tmp`. A real Word 97 file writes `ChpxFkp` and `PapxFkp` pages, a style sheet, a `PlcfSed`, a
  `Plcfhdd` with six stories a section and a `\x05SummaryInformation` stream; a real RTF has a list
  table, a stylesheet and `{\*\...}` destinations a hand-written file does not; a real ODT has
  automatic styles, master pages and a manifest a hand-written file only imitates. **The first thing
  each reader part must do is read a file from a real producer; with 13.16's answer the owner
  installs LibreOffice himself, and section 9 says which four pairs come from it.**
- **A library that carries `new Function` in its own files** (zod 4.6.6: 8; document-schema.js
  7.16.6: 2), measured as absent from the bundles, and **one `Function("")` call in the `odf.js` and
  `rtf-codec` bundles** (zod's own check for whether code can be generated; with code generation
  forbidden the bundles still read their files, appendix A.11): question 13.3, answered Option A.
- **A package that is months old, has many versions and has one maintainer is a supply-chain and
  stability risk for a reader of hostile files** (measured 2026-12-08, appendix A.14). `doc-codec`
  was first released 2026-09-03 and has 91 versions; `rtf-codec` 2026-09-03 with 83; `odf.js`
  2026-07-31 with 235; `document-schema.js` 2026-08-01 with 134; all from one maintainer
  (`jmearman <joseph@mearman.co.uk>`) and one repository. A reader of hostile files must be
  predictable: many versions in a few months mean the code the answer key was measured on can be
  replaced within days, and one maintainer means the package can change hands or vanish. **The
  owner's answer of 2026-12-08 (13.2, 13.15) takes none of them; the stage's only new dependency is
  `cfb` 1.2.2.** The other half of the same risk is the opposite one: `cfb` is thirteen years old
  (first release 2013-09-05, 44 versions, maintainer `sheetjs <dev@sheetjs.com>`) and has had no
  release since 2022-06-13, so it must be pinned exactly, its own files must be scanned for the four
  patterns the release check greps for, and a test must fail when the pinned version changes.
- **A library that is "under active development"** (doc-codec and rtf-codec say so in their own
  READMEs): a version bump can change what a reader accepts; the versions must be pinned exactly and
  a test must fail when the pinned version changes.
- **`word-extractor` is not safe on a hostile container** (measured: a two-sector FAT cycle in a 3 KB
  file made it allocate until the process died). The same shape must be refused by whatever reads
  DOC, and the refusal must be a test.
- **A library that fetches by default** (`officeparser` 8.9.0: `allowRemoteAssets: true`, and three
  CDN addresses in its default config, appendix A.4). DiffDoc never fetches anything outside its own
  site (PRV-1 to PRV-3); a library that does must not be used, or must be used only with every
  remote setting turned off and a test that proves no request leaves the origin.
- **RTF headers and footers**: the best RTF library drops them (measured), so choosing it silently
  loses a whole class of changes (SPEC 3.6).
- **A picture's bytes can become text**: `rtf-parser` and `rtf-parser-wasm` turn a `\pict` hex block
  into text (measured), so a changed picture would be a text change and a changed hex would be a
  false alarm. A reader must keep the picture's bytes out of the text.
- **The page count is an estimate** for all three formats (section 8): a file can pass the 300-page
  limit without being laid out. The same is true today for a Word file with no boundaries; the Known
  limits must say so.
- **The pairing question** (13.1) can change locked decision 6 and the refusal message, and one
  answer-key pair's expected message (`unsafe-02-wrong-extension` was changed by Stage 12 for the
  same reason, and the owner approved it then).
- **The bundle size**: the three codecs measured 308,367, 591,184 and 99,727 bytes minified. Each
  reader should be a chunk of its own, fetched only when its format is compared (PERF-4), as the
  syntax colours are.
- **A licence to serve**: every tool the site ships has its licence beside it and is named in the
  Privacy section; a new reader without its licence breaks the site's own promise.
- **The answer key's files made by the generator** may not look like real files, so 0 / 0 on them does
  not prove the reader is right on a real document.
- **The local pre-commit hook leaves three time-bound web tests out** (SPEC decision 207); they
  always pass on GitHub. If one of them blocks a Stage 13 commit, the rule of this stage is the same
  as Stage 12's: retry on an idle machine and report it; never change a test, a timeout, a wait or a
  bound.

---

## 12. The parts

Rules for every part (as in Stages 8 to 12): its own branch from the last accepted one, its own
commits through the pre-commit hook, its own report in `review-shots/`. It runs `npm run check` and
the browser checks for what it touched, runs the sync command, and stops. **No part starts the next.
No existing `expected.json` changes. A part that cannot meet its done-when stops and tells the owner
rather than lowering a bound or weakening a check.** **No part after A starts before the owner has
answered section 10.**

### Part A: the plan (this document)

**Goal:** the plan for Stage 13, with every fact measured.

**Files touched:** `docs/STAGE13_PLAN.md` (new), `docs/ROADMAP.md` (one line).

**Done when:** the plan exists; the owner's decisions of section 1 are in it word for word with their
source; every probe is in it with its raw output; **the questions of section 10 are answered by the
owner** and the answers are written into the plan as a section 1a, as Stage 12's plan does.
**Round 2 (2026-12-08) did this:** 13.1 to 13.16 were answered and written in section 1a, the three
tables of section 4 carry "first release", "versions" and "maintainers" with their raw output in
appendix A.14, section 11 carries the risk of a young package, and 13.17 was asked. **Round 3
(2026-12-08) did this:** 13.17 is answered (Option C: `generate.py` writes the CFB container's bytes
itself, with no new tool), section 4.3 and Part E say that our own code checks the container on the
raw bytes before the bytes are given to `cfb` at all, and a test must prove that `cfb` is never called
on a container that fails the check. **All of 13.1 to 13.17 are answered; Part B and Part C are
built, and Part D is next.**

### Part B: the front desk and the shared language

**Goal:** DiffDoc knows the three formats from their bytes, and the model can name them.

- The three types from the bytes (section 3): ODT by the `mimetype` part of the zip, RTF by the
  `{\rtf` signature before the text check, DOC by the container signature, the `WordDocument` stream
  and the `0xA5EC` magic.
- `DOCUMENT_FORMATS` (`packages/engine/src/model/file.ts:8`), the endings
  (`packages/engine/src/intake/intake.ts:34`), the pairing rule of 13.1's answer (the same format
  only), the round-2 ending rule for detection, the limits of 13.5's answer.
- The wording of 13.8 and 13.11, approved by the owner before it goes on the site.
- The tests: a file of each format is recognised under `.odt`, `.rtf` or `.doc`; every other ending
  keeps master `85d13d5`'s exact answer; the hybrid stays Word under every name; the 29-file,
  841-ordered-pair master matrix is a repo test; no existing pair's answer changes.

**Files touched:** `packages/engine/src/intake/detect.ts`, `intake.ts`, `zip.ts`, `cfb.ts`,
`packages/engine/src/model/file.ts`, `messages.ts` and their tests.

**Done when:** each of the three formats is recognised from its bytes and refused when its bytes are
another format; the pairing rule of 13.1 is in one function; the new limits are in `LIMITS`; no
existing `expected.json` changed; `npm run check` is green.

### Part C: the ODT reader

**Goal:** an ODT pair is read into the shared language and compared like a Word pair.

- The reader of 13.2's answer (our own reader), in `packages/engine/src/readers/odt/`: the package
  reader and XML parser already shipped, `content.xml` for the story, `styles.xml` for
  the master pages' headers and footers and the page layouts, `meta.xml` for the properties, and the
  pictures from their parts.
- The page count of section 3.1, with the ODF specification read for the file's own count (or
  measured on a real file).
- The tests: the probe file of this plan and its answers; the zip limits; the XML rules; a script
  part is never unpacked; a picture is a picture and its bytes are never text.

**Files touched:** `packages/engine/src/readers/odt/**` (new), `packages/engine/src/compare.ts`,
`packages/engine/src/worker/handler.ts`, the tests.

**Done when:** an ODT pair gives the same kinds of card as a Word pair (text, formatting, tables,
headers and footers, pictures, page layout, properties) with the Word labels and locations; the page
limit works; `npm run check` is green; no existing `expected.json` changed.

### Part D: the RTF reader

**Goal:** an RTF pair is read into the shared language and compared like a Word pair.

- The reader of 13.2's answer (our own reader), in `packages/engine/src/readers/rtf/`: bytes in, the code page the file
  declares, `\uN` and `\'hh`, the destinations the reader keeps (text, formatting, lists, tables,
  headers and footers, pictures, properties, page layout) and the ones it skips (`\object`,
  `\objdata`, a field's code, `{\*\...}` groups it does not know).
- The nesting limit of 13.5, checked before the body is parsed.
- The tests: the probe files of this plan; a picture's bytes are never text; headers and footers are
  apart from the body (13.6 answered Option A); an unbalanced file and a 10,000-deep file are refused
  or read within a measured time; `\binN` data with NUL bytes is read.

**Files touched:** `packages/engine/src/readers/rtf/**` (new), `packages/engine/src/compare.ts`,
`packages/engine/src/worker/handler.ts`, `packages/engine/src/model/limits.ts`, the tests.

**Done when:** an RTF pair gives the Word cards and locations; the headers and footers are compared
apart (or the notice of 13.6 option B is shown); the nesting limit refuses the 10,000-deep file in a
measured time; nothing is run (section 5); `npm run check` is green.

### Part E: the DOC reader

**Goal:** a DOC pair is read into the shared language and compared like a Word pair, by **our own
code on `cfb` 1.2.2** (the owner's answer to 13.2; section 4.3 says what the reader reads).

- The reader, in `packages/engine/src/readers/doc/`: `cfb` 1.2.2 opens the container and our own code
  reads the four streams `WordDocument`, the table stream the FIB names (`1Table` or `0Table`),
  `Data` and `\x05SummaryInformation`. **The streams it does not name are never read**: a macro
  storage, an OLE object's storage and an embedded package are counted for the limit and skipped.
- What it must read: the FIB; the piece table; the paragraph and character formats; the section (page
  size, margins, and which header and footer stories belong to it); the header and footer stories,
  kept apart from the body; and the pictures (PNG, JPEG and WebP compared as pictures, anything else
  by its bytes only, as the Word reader does).
- The bounds of 13.5, in our own code and **before the bytes are given to `cfb` at all (before
  `CFB.read` is called)**: our own code checks the header, counts the directory's entries against
  `LIMITS.cfbEntries` and walks every sector chain with the step cut-off, on the raw bytes, and only a
  container that passes is handed to `cfb`. `cfb` itself does not refuse a cycle (measured: it read
  `cycle.doc` in 0.61 ms), so the bounds cannot be left to it, and a worse container could hurt `cfb`
  itself.
- The password message of 13.11 (once the part has verified which FIB field says a file is
  encrypted).
- The Known limits line of section 4.3 for what is left out (floating objects, text boxes, embedded
  objects and macros), in the owner's wording, added to `MESSAGES.knownLimitGroups`.
- `cfb` 1.2.2 pinned exactly in `packages/engine/package.json`, its Apache-2.0 licence served from
  our own site (`apps/web/public/`) and named in the Privacy section, `npm audit` clean, and a test
  that fails when the pinned version changes.
- The tests: the probe files of this plan (`probe3.doc` for the structure, and `cycle.doc` and
  `many.doc`, which must be refused in a measured time); **a test proves that `cfb` is never called on
  a container that fails the check** (the check runs on the raw bytes and refuses before `CFB.read`,
  so the test watches the call itself); a container with no `WordDocument` is refused; a macro storage
  is never read; a picture's bytes are never text.

**Files touched:** `packages/engine/src/readers/doc/**` (new), `packages/engine/package.json`,
`packages/engine/src/compare.ts`, `packages/engine/src/worker/handler.ts`,
`packages/engine/src/model/limits.ts`, `packages/engine/src/model/messages.ts`, `apps/web/public/`,
the tests.

**Done when:** a DOC pair read by our own code on `cfb` gives the Word cards and locations (text,
formatting, tables, headers and footers apart from the body, pictures, page layout, properties); both
hostile containers are refused in a measured time with no hang and no memory growth; **a test proves
that `cfb` is never called on a container that fails the check** (our own code checks the header,
counts the directory's entries against `LIMITS.cfbEntries` and walks every sector chain with the step
cut-off, on the raw bytes, and only a container that passes is handed to `cfb`); the four streams are
the only ones ever read; nothing is run (section 5); the Known limits line is on the site and the
`cfb` licence is served and named; `npm run check` is green; no existing `expected.json` changed.

### Part F: the views, the exports and the home screen

**Goal:** a result of the new formats looks and exports like a Word result, and the home screen names
the formats DiffDoc really compares.

- The Word view for the new formats (`packages/engine/src/worker/handler.ts:93`), the Ignore row
  (`apps/web/src/Result.tsx:226`), the File details panel's name and page count, the PDF report's
  picture note (13.10), the four exports.
- The home screen's Documents card (13.8), drawn in the mockup's own style; the difference from the
  mockup written down for the owner.
- The browser checks: the walk, the exports check, the states check, the keyboard walk, the names
  check and the dark mode over one pair of each new format, on a desktop and a phone.
- **Open, to the owner at the start of Part F:** once the readers are on, should a hybrid zip holding
  both `word/document.xml` and an ODT `mimetype` be refused, and should the bytes decide a misnamed
  file? Until the owner answers, the Word listing wins under every name and every ending outside
  `.odt`, `.rtf` and `.doc` keeps master `85d13d5`'s exact answer.

**Files touched:** `apps/web/src/Home.tsx`, `apps/web/src/Result.tsx`, `apps/web/src/export/*`,
`apps/web/src/styles.css`, the tests and the browser checks.

**Done when:** a result of each new format has the four document tabs, the Ignore row, the File
details panel and the four exports, and they match the screen in the export check; the home screen
lists only formats that are built; the keyboard walk and the names check pass.

### Part G: the limits and the wording

**Goal:** every limit and every sentence is true.

- The one limits line and the Known limits groups
  (`packages/engine/src/model/messages.ts:64`-`:133`) with the owner's words (13.12 and 13.13, both
  answered Option A), every number read from `LIMITS`, no line written twice.
- The About sentence, the "it compares" sentence, the pairing refusal, the unsupported-format
  message, the page message, the password message, the notices.
- The Privacy section's list of tools, with the licence of every new tool served from our own site
  (`apps/web/public/`), and the release check (`scripts/check-release.mjs`) grown for it.
- SPEC section 7 and section 8 updated with the owner's approval.

**Files touched:** `packages/engine/src/model/messages.ts` and its test, `apps/web/public/`,
`scripts/check-release.mjs`, `docs/SPEC.md`.

**Done when:** every number in the Known limits comes from `LIMITS` (the test that raises every limit
still passes), no line is written twice, every sentence names only formats DiffDoc really compares,
and the release check fails when a new tool's licence is missing.

### Part H: the answer key

**Goal:** the new pairs are scored, and every old pair stays at 0 / 0.

- The 25 round-2 misnamed matrix pairs of section 9, written by `tools/answer-key/generate.py`;
  the repo test `packages/engine/src/intake/misnamedFiles.test.ts` holds the same 29-file,
  841-ordered-pair front-desk matrix, and Part H must keep the generated pairs' front-desk answers
  equal to it.
  - **Correction (Stage 13 Part H, 2026-12-13).** The line above used to say that the expected
    answers are "copied from master `85d13d5`". That is out of date: the owner's answer **13.26**
    changed three of the 25 lines to `MESSAGES.damaged` (`misnamed-06-rtf-no-nul-doc`,
    `misnamed-13-rtf-bin-doc` and `misnamed-24-no-word-document-doc`, which master answered
    "unsupported `.doc`"), and the owner's answer **13.25** changed the two hybrid lines to
    `MESSAGES.unsafe` (`misnamed-22-hybrid-docx` and `misnamed-23-hybrid-odt`, which master
    accepted as DOCX). **The expected answers of the 25 pairs come from TODAY'S misnamed matrix
    test at `e07ee2c`** (`packages/engine/src/intake/misnamedFiles.test.ts`), not from master
    `85d13d5`, and the generated pairs must agree with it, line for line: `npm run eval` reads the
    test's own `NAMES`, `EXPECTED_READS` and `EXPECTED_PAIRS` out of its source and fails when a
    generated pair's front-desk answer is not the one that line says. The table of section 9 was
    corrected to today's answers in round 2 (the five lines above are marked there).
- The pairs of section 9 (13.9 answered Option A), written by `tools/answer-key/generate.py`;
  `answer-key/scored.json` grows; `scripts/eval.mjs`'s list of formats grows. **The DOC pairs are
  written by `generate.py` itself (13.17 answered Option C): it writes the CFB container's bytes (the
  header, the FAT, the directory and the mini-FAT) with no new tool, no Node step and no new Python
  package, and it writes the hostile shapes too (a FAT that cycles, a directory over
  `LIMITS.cfbEntries`, a container with no `WordDocument`). The part must prove the generator's writer
  agrees with this plan's probe containers byte for byte.**
- **The four "real producer" pairs of section 9** (`real-01-odt-from-libreoffice`,
  `real-02-rtf-from-libreoffice`, `real-03-doc-from-libreoffice`, `real-04-odt-resaved`), made by
  **LibreOffice, which the owner installs himself** (13.16): the owner or the part runs
  `soffice --headless --convert-to odt|rtf|doc:"MS Word 97" --outdir <the pair's folder> <the source
  document>`, **the output files are committed as files** in `answer-key/pairs/<pair>/old` and
  `.../new`, and their expected cards are written by hand from what the two files really contain.
  `generate.py` never calls LibreOffice, so the answer key stays re-runnable without an office
  program. **The developers do not install LibreOffice and do not run it before the owner has
  installed it, and no password is ever asked for or typed.**
- **No existing `expected.json` changes.** The 25 round-2 pairs are new; they do not change a file
  already in the answer key.

**Files touched:** `tools/answer-key/generate.py`, `answer-key/scored.json`, `answer-key/pairs/**`,
`scripts/eval.mjs`.

**Done when:** `npm run eval` reports 0 missed changes and 0 false alarms for every scored pair, the
new pairs and the four real-producer pairs included; `npm run eval:slow` passes; no existing
`expected.json` changed.

### Part I: the safety

**Goal:** a hostile file of the three formats cannot hurt the site.

- The hostile pairs of section 9, including the marker-file proof (section 5).
- The safety check (`tools/browser-checks/safety.mjs`) and the stress suite
  (`tools/stress/run.mjs`) cover them.
- The proof that nothing is run: the grep of section 5 over the engine, the site and the built site.

**Files touched:** `tools/answer-key/generate.py`, `answer-key/pairs/**`,
`tools/browser-checks/safety.mjs`, `tools/stress/run.mjs`, `scripts/check-release.mjs`.

**Done when:** every hostile pair is refused or read safely in a measured time; the stress suite
passes; the marker files the payloads would have created do not exist after the comparisons; the
built site carries no `eval`, no `new Function` and no `innerHTML`.

### Part J: the exports and the checks

**Goal:** a result of the new formats exports like every other result, and the checks know them.

- The four exports for one pair of each new format; the privacy check watches every request of a
  comparison and of the four exports and fails when one leaves our origin.
- The browser checks that walk every format are extended with one pair of each new format.

**Files touched:** `apps/web/src/export/`, `tools/browser-checks/exports.mjs`,
`tools/browser-checks/privacy.mjs`, `tools/browser-checks/walk.mjs`.

**Done when:** the four exports of each new format match the screen (the export check), and the
privacy check proves that nothing leaves the device.

### Part K: the SPEC, the ROADMAP, CLAUDE.md and the report

**Goal:** the decisions are written down where the next stage will find them.

- The SPEC decision for Stage 13: the formats, the readers, the pairing, the labels (none new unless
  the owner asked for one), the limits, the wording.
- The ROADMAP: Stage 13 done; the open items of section 13.
- `CLAUDE.md`: the new formats and the new commands.
- The report: `review-shots/s13.md`.

**Done when:** the SPEC holds the decision, the ROADMAP holds the stage, and the report holds the
measurements.

---

## 13. The open items carried into Stage 13

1. **A table cell over `LIMITS.longLineChars` is not cut** (Stage 12 Part K, round 5; the ROADMAP's
   "Later" list): a table cell is still drawn whole in every view, although a line over the limit is
   drawn shorter. A cell is not a line, and the owner's answers 12.32, 12.42 and 12.44 speak of
   lines. **Stage 13's tables (ODT, RTF, DOC) inherit the same behaviour; nothing in this stage
   changes it.**
2. **Stage 11 Part H2 (the live checks), Part I (the launch), the owner's phone test and the owner's
   NVDA test all come after Stage 15** (the owner's decision of 2026-11-24). Three items wait for
   Part H2: Netlify serves `netlify.toml` as a public file; its dashboard showed errors on 3 of 18
   requests; and the GitHub token expires on 23 December 2026 (the owner renews it; no token is ever
   asked for, written down or pasted by the agent).
3. **The IgnoreRow one-second waits** (SPEC decision 207): the local pre-commit hook leaves out three
   time-bound web tests by their full names, because they failed on 11 of 12 local attempts in Stage
   12 Part L round 2 and always pass on GitHub. **They are only looked at again if they keep blocking
   a Stage 13 commit**; the tests, their timeouts and their waits are not changed, and GitHub's Check
   and the Nightly still run all three.
4. **The engine accuracy misses that stay as known limits** (the ROADMAP's Stage 10 list) are not
   touched by this stage.

---

## 14. What is NOT in Stage 13

- **XLSX, XLS, ODS, CSV and TSV** are Stage 14 (with the cell-by-cell engine). **PPTX and ODP** are
  Stage 15.
- **EPUB, EML, MSG and XPS** are "later, maybe". **PST, INDD, PUB, PAGES, KEY, NUMBERS, MOBI and
  AZW3** are not planned.
- **Images and Vector stay exactly as they are** (the owner's decision 3 of 2026-11-24).
- **A Word file compared with a PDF** stays out (locked decision 6).
- **The optional server helper** stays out (locked decision 7).
- **The JSON path engine and the XML element engine** stay in "Later".
- **No new label** unless the owner answers 13.7 or 13.12 with one.
- **No existing `expected.json` changes**, and **the protected files never change**
  (`packages/engine/src/compare/txt-golden.json`, `apps/web/src/export/golden`, `apps/web/csp.ts`,
  `apps/web/public/_headers`, `apps/web/vite.config.ts`).
- **No change to any test, timeout, wait or bound** to make a check pass.
- **Exact page layout** (where the lines and pages fall) stays out for every document format, as it
  is for Word (SPEC section 9).

---

## Appendix A: the raw output of every probe

Every command was run on the development machine on 2026-12-08, in `/tmp` (the folders
`/tmp/s13-probe`, `/tmp/s13-probe2`, `/tmp/s13-probe3`, `/tmp/s13-probe4` and `/tmp/s13-probe5`,
outside the repository). The load average while the probes ran was between 0.09 and 0.26 (`uptime`).

### A.1 The files this plan built

```
$ cd /tmp/s13-probe && python3 build-odt.py /tmp/s13-probe/probe.odt && ls -l probe.odt
wrote /tmp/s13-probe/probe.odt
-rw-rw-r-- 1 kawai kawai 2149 Dec  8 15:06 probe.odt

$ node build-rtf.mjs 10000 && ls -l probe.rtf deep.rtf
png hex length: 138 ( 69 bytes )
wrote /tmp/s13-probe/probe.rtf, 1141 bytes
wrote /tmp/s13-probe/deep.rtf, depth 10000 , 40011 bytes
-rw-rw-r-- 1 kawai kawai 40011 Dec  8 15:08 deep.rtf
-rw-rw-r-- 1 kawai kawai  1141 Dec  8 15:08 probe.rtf

$ node build-doc.mjs && ls -l probe.doc
FIB size: 898 | text at 2048 | text bytes: 158
ccpText: 55 | ccpHdd: 24 | pieces: 1
WordDocument stream: 2206 bytes | 1Table stream: 65 bytes
CLX: 21 bytes at 0 | Plcfhdd: 44 bytes at 21
wrote /tmp/s13-probe/probe.doc: 4608 bytes
first 8 bytes: d0 cf 11 e0 a1 b1 1a e1
-rw-rw-r-- 1 kawai kawai 4608 Dec  8 15:14 probe.doc

$ node build-doc3.mjs
wrote probe3.doc: 4608 bytes | 1Table 81 bytes | ccpText 55 | ccpHdd 24

$ node build-doc-hostile.mjs 2000 && ls -l cycle.doc many.doc
wrote cycle.doc: 3072 bytes (FAT[2]=3, FAT[3]=2: a two-sector cycle)
wrote many.doc: 1291264 bytes, 2000 streams, 501 directory sectors, 20 FAT sectors
-rw-rw-r-- 1 kawai kawai    3072 Dec  8 15:15 cycle.doc
-rw-rw-r-- 1 kawai kawai 1291264 Dec  8 15:15 many.doc

$ node build-doc-big.mjs 40000 && ls -l big.doc many2.doc
wrote big.doc: 4842496 bytes | ccpText 2400014 chars | WordDocument 4802076 bytes
wrote many2.doc: 25801216 bytes, 40000 streams, 10001 directory sectors
-rw-rw-r-- 1 kawai kawai  4842496 Dec  8 15:16 big.doc
-rw-rw-r-- 1 kawai kawai 25801216 Dec  8 15:16 many2.doc
```

The two probe RTF files are balanced (`final depth 0`); the first version of `probe.rtf` had one `}`
too many, which is how the unbalanced-file behaviour of `rtf-parser` in A.5 was found:

```
$ cd /tmp/s13-probe && node -e "
const fs=require('fs');
for (const f of ['probe.rtf','deep.rtf']) {
  const s=fs.readFileSync(f).toString('latin1');
  let d=0,min=0,max=0; for(const c of s){ if(c==='{'){d++; if(d>max)max=d;} else if(c==='}'){d--; if(d<min)min=d;} }
  console.log(f, 'bytes', s.length, '| final depth', d, '| lowest', min, '| deepest', max);
}
"
probe.rtf bytes 1141 | final depth 0 | lowest 0 | deepest 4
deep.rtf bytes 40011 | final depth 0 | lowest 0 | deepest 10001
```

### A.2 The ODT through our own package reader and XML parser (`node probe-odt.mjs`)

```
$ node /tmp/s13-probe/probe-odt.mjs
bytes: 2149 | first 4 bytes: 50 4b 3 4
looksBinary(first 8 KB): true

--- detectFormat(bytes, "probe.odt") ---
{"supported":false}

--- checkFiles(probe.odt, probe.odt) ---
{"kind":"refused","file":"old","message":"DiffDoc doesn't support .odt files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files."}

--- checkFiles(probe.odt, probe.docx) ---
{"kind":"refused","file":"old","message":"DiffDoc doesn't support .odt files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files."}

--- our own package reader (fflate Inflate, the zip limits of LIMITS) ---
has(mimetype) = true
has(META-INF/manifest.xml) = true
has(content.xml) = true
has(styles.xml) = true
has(meta.xml) = true
has(Pictures/pic.png) = true
has(word/document.xml) = false
content.xml unpacked bytes: 1750 | pkg.unpacked: 1750

--- our own XML parser (saxes, readers/xml.ts rules) over content.xml ---
elements: {"1.0 document-content":1,"1.0 automatic-styles":1,"1.0 style":2,"1.0 text-properties":2,"1.0 body":1,"1.0 text":1,"1.0 h":1,"1.0 p":5,"1.0 span":2,"1.0 list":1,"1.0 list-item":1,"1.0 table":1,"1.0 table-column":1,"1.0 table-row":1,"1.0 table-cell":2,"1.0 frame":1,"1.0 image":1}
text: ["Heading one","Hello","bold","and","italic","words.","List item one","Cell one","Cell two"]

--- mainDocument(pkg) (the DOCX opener) ---
threw: ReadRefusal | This file is damaged and couldn't be opened.
```

### A.3 word-extractor on the ODT (`node probe-odt-word-extractor.mjs`)

```
$ node /tmp/s13-probe/probe-odt-word-extractor.mjs
threw: Error | Invalid Open Office XML: missing content types
```

### A.4 officeparser 8.9.0 on the ODT and the RTF (`node probe-odt-officeparser.mjs`, `node probe-odt-ast.mjs`, `node probe-odt-auxiliary.mjs`, `node probe-officeparser-rtf-doc.mjs`)

The `odf.js` 11.2.11 output on the same ODT is in A.8.

```
$ node /tmp/s13-probe/probe-odt-officeparser.mjs
officeparser version: 8.9.0
node: v22.23.2

--- Node entry: OfficeParser.parseOffice(buffer) ---
text: "Heading one\nHello bold and italic words.\nList item one\n\n| Cell one | Cell two | \n\n[Image: pic.png]"
metadata: {"nativeProperties":{"dc:title":"Probe","dc:subject":"Probe subject","dc:creator":"DiffDoc","meta:creation-date":"2026-12-08T00:00:00Z","meta:generator":"probe"},"title":"Probe","author":"DiffDoc","subject":"Probe subject","created":"2026-12-08T00:00:00Z","pageSetup":{"pageNumberFormat":"decimal","width":595.28,"height":841.89,"margin":{"top":56.69,"right":56.69,"bottom":56.69,"left":56.69},"headerDistance":56.69,"footerDistance":56.69},"styleMap":{"T1":{"formatting":{"bold":true}},"T2":{"formatting":{"italic":true}}}}
content nodes: [{"type":"heading","text":"Heading one"},{"type":"paragraph","text":"Hello bold and italic words."},{"type":"paragraph","text":"List item one"},{"type":"table"},{"type":"paragraph","text":""}]

--- browser bundle (dist/officeparser.browser.mjs) imported in Node, where document and window do not exist ---
text: "Heading one\nHello bold and italic words.\nList item one\n\n| Cell one | Cell two | \n\n[Image: pic.png]"
```

```
$ node /tmp/s13-probe/probe-odt-ast.mjs
node types and metadata keys seen: [["heading",1],["text",9],["metadata.level",1],["paragraph",5],["table",1],["row",1],["cell",2],["metadata.row",2],["metadata.col",2],["metadata.anchorIds",1],["image",1],["metadata.attachmentName",1]]
ast keys: config, type, metadata, content, attachments, auxiliary, warnings, to
metadata keys: nativeProperties, title, author, subject, created, pageSetup, styleMap
pageSetup: {"pageNumberFormat":"decimal","width":595.28,"height":841.89,"margin":{"top":56.69,"right":56.69,"bottom":56.69,"left":56.69},"headerDistance":56.69,"footerDistance":56.69}
pageCount in metadata: none
headers/footers in metadata: {"header":null,"footer":null,"headers":null,"footers":null}
text holds "Header text"? false | holds "Footer text"? false

--- which ODF names officeparser 8.9.0 reads (grep of its own files) ---
page-count: dist/officeparser.browser.slim.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.native-pdf.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.slim.iife.js
document-statistic: no match
master-page: dist/officeparser.browser.slim.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.native-pdf.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.slim.iife.js
style:header: dist/officeparser.browser.slim.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.native-pdf.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.slim.iife.js
style:footer: dist/officeparser.browser.slim.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.native-pdf.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.slim.iife.js
print-orientation: dist/officeparser.browser.slim.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.native-pdf.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.mjs
/tmp/s13-probe3/node_modules/officeparser/dist/officeparser.browser.slim.iife.js
```

The ODT's header and footer are in `ast.auxiliary`, which the first probe above did not print:

```
$ node /tmp/s13-probe/probe-odt-auxiliary.mjs
type: odt
auxiliary: {"headers":[{"type":"header","text":"Header text","children":[{"type":"paragraph","text":"Header text","children":[{"type":"text","text":"Header text","formatting":{}}]}],"metadata":{"type":"default"}}],"footers":[{"type":"footer","text":"Footer text","children":[{"type":"paragraph","text":"Footer text","children":[{"type":"text","text":"Footer text","formatting":{}}]}],"metadata":{"type":"default"}}]}
warnings: []
attachments: []
config: {"password":"","maxPasswordAttempts":3,"allowRemoteAssets":true,"newlineDelimiter":"\n","ignoreNotes":false,"ignoreComments":false,"ignoreHeadersAndFooters":false,"ignoreSlideMasters":false,"extractAttachments":false,"includeRawContent":false,"ocr":false,"ocrConfig":{"language":"eng","workerPath":"","corePath":"","langPath":"","cacheMethod":"write","preserveLayout":true,"timeout":{"autoTerminate":10000,"workerLoad":60000,"recognition":30000},"abortSignal":null},"abortSignal":null,"serializeRawContent":true,"preserveXmlWhitespace":false,"pdfWorkerSrc":"https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.min.mjs","pdfCMapUrl":"https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/cmaps/","pdfDecoderUrl":"https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/wasm/","includeBreakNodes":false,"ignoreInternalLinks":false,"ignorePageGeometry":false,"fileType":"odt","csvDelimiter":"auto","decompressionLimits":{"maxUncompressedBytes":536870912,"maxZipEntries":10000,"maxTableCells":1000000,"maxXmlElements":2000000,"maxRawContentLength":67108864,"maxRepeatedContent":16777216},"htmlParserConfig":{"preserveAttributes":false,"preserveIframes":false,"preserveComments":false,"embedFolkForms":false},"pdfParserConfig":{"useTags":true,"detectColumns":true,"mergeHyphenatedWords":true,"lineToleranceFactor":0.35,"spaceToleranceFactor":0.25,"headingDetection":"auto","pageRange":"","normalizeText":true,"extractTextColor":true,"keepHeadersAndFootersInPages":false,"maxTextItems":20000,"maxOperators":250000,"maxAnnotations":10000,"maxTimeMs":5000,"maxImagePixels":40000000,"separateProcess":true,"processMemoryMb":1024},"texParserConfig":{"today":""}}
```

And on the RTF and the DOC:

```
$ node /tmp/s13-probe/probe-officeparser-rtf-doc.mjs
RTF type: rtf
RTF auxiliary: {"headers":[{"type":"header","text":"Header text","children":[{"type":"paragraph","text":"Header text","children":[{"type":"text","text":"Header text","formatting":{"bold":false,"italic":false,"underline":false,"strikethrough":false,"subscript":false,"superscript":false}}],"metadata":{}}],"metadata":{"type":"default"}}],"footers":[{"type":"footer","text":"Footer text","children":[{"type":"paragraph","text":"Footer text","children":[{"type":"text","text":"Footer text","formatting":{"bold":false,"italic":false,"underline":false,"strikethrough":false,"subscript":false,"superscript":false}}],"metadata":{}}],"metadata":{"type":"default"}}]}
RTF metadata keys: pageSetup
RTF metadata: {"pageSetup":{"pageNumberFormat":"decimal","width":595.3,"height":841.9,"margin":{"top":72,"right":72,"bottom":72,"left":72},"headerDistance":36,"footerDistance":36}}
RTF text: "Heading one\nHello bold and italic words.\n- List item one\n\n| Cell one | Cell two | \n\nlink text"
RTF content nodes: [{"type":"heading","text":"Heading one"},{"type":"paragraph","text":"Hello bold and italic words."},{"type":"list","text":"List item one"},{"type":"table","text":"Cell one\nCell two"},{"type":"paragraph","text":"link text"}]
DOC threw: Error | [OfficeParser]: Sorry, OfficeParser currently supports docx, pptx, xlsx, odt, odp, ods, odg, pdf, rtf, md, html, csv, epub, tex files only. Create a ticket in Issues on github to add support for cfb files. Stay tuned for further updates.
```

### A.5 The RTF candidates, first round (`node probe-rtf.mjs` and `node probe-rtfjs.mjs`)

```
$ node /tmp/s13-probe/probe-rtf.mjs
probe.rtf bytes: 1141 | first 6 bytes: "{\\rtf1"

=== 1. rtf-parser 1.3.3: parse.string ===
charset: CP1252 | fonts: [{"family":"nil","charset":"ASCII","name":"Arial","pitch":0},{"family":"nil","charset":"ASCII","name":"Times New Roman","pitch":0}] | colors: [{"red":0,"blue":0,"green":0},{"red":0,"blue":0,"green":0},{"red":255,"blue":0,"green":0}]
top-level content kinds: RTFParagraph, RTFParagraph, RTFParagraph, RTFParagraph, RTFParagraph, RTFParagraph, RTFParagraph, RTFParagraph, RTFParagraph
tree (first 60 lines):
RTFDocument style={}
  RTFParagraph style={"font":{"family":"nil","charset":"ASCII","name":"Arial","pitch":0},"fontSize":24,"bold":false,"italic":false,"underline":false,"strikethrough":false,"firstLineIndent":0,"indent":0,"align":"left","valign":"normal"}
    RTFSpan value="Header text"
  RTFParagraph style={"font":{"family":"nil","charset":"ASCII","name":"Arial","pitch":0},"fontSize":24,"bold":false,"italic":false,"underline":false,"strikethrough":false,"firstLineIndent":0,"indent":0,"align":"left","valign":"normal"}
    RTFSpan value="Footer text"
  RTFParagraph style={"fontSize":32,"bold":true}
    RTFSpan value="Heading one"
  RTFParagraph style={}
    RTFSpan value="Hello "
    RTFSpan value="bold"
    RTFSpan value=" and "
    RTFSpan value="italic"
    RTFSpan value=" words."
  RTFParagraph style={}
    RTFSpan value="List item one"
  RTFParagraph style={}
    RTFSpan value="Cell one"
    RTFSpan value="Cell two"
    RTFSpan value="89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc0000003010100c9fe92ef0000000049454e44ae426082"
  RTFParagraph style={}
  RTFParagraph style={}
    RTFSpan value="link text"
  RTFParagraph style={}
all text values: ["Header text","Footer text","Heading one","Hello ","bold"," and ","italic"," words.","List item one","Cell one","Cell two","89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc0000003010100c9fe92ef0000000049454e44ae426082","link text"]

=== 2. rtf2text 1.0.1 ===
text: "Header text\nFooter text\nHeading one\nHello bold and italic words.\nList item one\nCell oneCell two89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc0000003010100c9fe92ef0000000049454e44ae426082\n\nlink text\n\n"

=== 3. @iarna/rtf-to-html 1.1.0 (fromString) ===
html: "<!DOCTYPE html>\n<html>\n  <head>\n    <meta charset=\"UTF-8\">\n    <style>\n    body {\n      margin-left: 72pt;\n      margin-right: 72pt;\n      margin-top: 72pt;\n      margin-bottom: 72pt;\n      font-size: 12pt;\n      text-indent: 0pt;\n    }\n    </style>\n  </head>\n  <body>\n    <p style=\"font-family: Arial\">Header text</p>\n    \n<p style=\"font-family: Arial\">Footer text</p>\n\n<p style=\"font-size: 16pt;\"><strong>Heading one</strong></p>\n\n<p>Hello <strong>bold</strong> and <em>italic</em> words.</p>\n\n<p>List item one</p>\n\n<p>Cell oneCell two89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc0000003010100c9fe92ef0000000049454e44ae426082</p>\n\n<p>link text</p>\n  </body>\n</html>\n"

=== 4. rtf.js 3.0.9 in Node (no document, no window) ===
threw: Error | Cannot find module '/tmp/s13-probe2/node_modules/rtf.js/dist/RTFJS.bundle' imported from /tmp/s13-probe2/node_modules/rtf.js/index.js

=== 5. rtf-parse 0.1.0 ===
exports: _events, _eventsCount, _maxListeners, model
source of src/index.js (first 40 lines):
( function() {
	'use strict';

	const Parser = require( './Parser' );

	module.exports = new Parser();

	module.exports.model = require( './rtf/model' );
} )();

=== 6. unrtf 0.2.1 ===
exports: defaultEngine
out: undefined
node:events:497
      throw er; // Unhandled 'error' event
      ^

Error: spawn python ENOENT
    at ChildProcess._handle.onexit (node:internal/child_process:285:19)
    at onErrorNT (node:internal/process/task_queues:483:16)
    at process.processTicksAndRejections (node:internal/process/task_queues:89:21)
Emitted 'error' event on ChildProcess instance at:
    at ChildProcess._handle.onexit (node:internal/child_process:291:12)
    at onErrorNT (node:internal/process/task_queues:483:16)
    at process.processTicksAndRejections (node:internal/process/task_queues:89:21) {
  errno: -2,
  code: 'ENOENT',
  syscall: 'spawn python',
  path: 'python',
  spawnargs: [ '/tmp/s13-probe/node_modules/unrtf/rtf2html.py' ]
}

Node.js v22.23.2
```

```
$ node /tmp/s13-probe/probe-rtfjs.mjs
=== rtf.js 3.0.9, the guide's own input (ArrayBuffer), in Node (no document, no window) ===
metadata: {"title":"Probe","author":"DiffDoc","subject":"Probe subject","generator":"probe 1.0;"}
threw: RTFJSError | ReferenceError: document is not defined
stack head: Error: ReferenceError: document is not defined |     at new RTFJSError (/tmp/s13-probe2/node_modules/rtf.js/dist/RTFJS.bundle.js:5410:28) |     at /tmp/s13-probe2/node_modules/rtf.js/dist/RTFJS.bundle.js:5343:19 |     at async file:///tmp/s13-probe/probe-rtfjs.mjs:16:16
```

**The unbalanced file** (`/tmp/s13-probe/unbalanced.rtf`: `probe.rtf` with one `}` too many, made by
`probe-rtf-unbalanced.mjs`):

```
$ node /tmp/s13-probe/probe-rtf-unbalanced.mjs
unbalanced.rtf bytes: 1142 | final depth (0 = balanced): -1

--- rtf-parser 1.3.3: parse.string on the unbalanced file ---
threw (uncaught): TypeError | Cannot read properties of undefined (reading 'type')
the interpreter's last 16 events:
cmd$ignorable      stack=1 group=group
cmd$controlWord    stack=1 group=group value="objclass"
cmd$text           stack=1 group=group value="Word.Document.8"
cmd$groupEnd       stack=1 group=group
cmd$groupStart     stack=0 group=doc
cmd$ignorable      stack=1 group=group
cmd$controlWord    stack=1 group=group value="objname"
cmd$text           stack=1 group=group value="evil"
cmd$groupEnd       stack=1 group=group
cmd$groupEnd       stack=0 group=doc
cmd$groupStart     stack=0 group=UNDEFINED
cmd$ignorable      stack=0 group=group
cmd$controlWord    stack=0 group=group value="result"
cmd$text           stack=0 group=group value="Nothing"
cmd$groupEnd       stack=0 group=group
cmd$controlWord    stack=0 group=UNDEFINED value="par"
```

The exception is thrown from inside the library's stream and is not passed to its callback, so a
reader built on it must catch it or lose the worker.

### A.6 An RTF with `\bin` data, and the zip limits (`node probe-limits.mjs`)

```
$ node /tmp/s13-probe/probe-limits.mjs
=== (a) an RTF with \bin binary data (a real RTF can hold NUL bytes) ===
bin.rtf bytes: 151 | NUL bytes in it: 22
looksBinary(first 8 KB): true
detectFormat(bytes, "bin.rtf"): {"supported":false}
checkFiles(bin.rtf, bin.rtf): {"kind":"refused","file":"old","message":"DiffDoc doesn't support .rtf files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files."}
first 6 bytes: "{\\rtf1"

=== (b) a zip whose declared sizes break the zip limits (the same reader an ODT would use) ===
LIMITS.zipEntries: 2000 | zipUnpackedBytes: 200000000 | zipCompressionRatio: 100 | zipRatioAfterBytes: 20000000
declared unpacked size over the limit: 243123 bytes on disk -> refused: ReadRefusal | This file couldn't be opened safely, so DiffDoc stopped. | 1.0 ms
more entries than the limit: 255302 bytes on disk -> refused: ReadRefusal | This file couldn't be opened safely, so DiffDoc stopped. | 3.4 ms
```

### A.7 rtf-parser-wasm, @jonahschulte/rtf-toolkit and rtf-stream-parser (`node probe-rtf-more.mjs`)

```
$ node /tmp/s13-probe/probe-rtf-more.mjs
=== rtf-parser-wasm 0.4.3 (initSync with the package's own .wasm) ===
wasm bytes: 198718
parsed in 4.1 ms
header keys: character_set, font_table, color_table, stylesheet
character_set: "Ansi"
body blocks: 7
  block 0: text="ProbeDiffDocProbe subjectHeader textFooter text" bold=false italic=false size=12 font=0
  block 1: text="Heading one" bold=true italic=false size=32 font=0
  block 2: text="Hello " bold=false italic=false size=12 font=0
  block 3: text="bold" bold=true italic=false size=12 font=0
  block 4: text=" and " bold=false italic=false size=12 font=0
  block 5: text="italic" bold=false italic=true size=12 font=0
  block 6: text=" words.•List item oneCell oneCell two89504e470d0a1a0a0000000d494844520" bold=false italic=false size=12 font=0
to_text (first 300): ""
deep.rtf (10,000 nested groups): parsed in 15.1 ms, body blocks 0

=== @jonahschulte/rtf-toolkit 0.5.0: parseRTF ===
exports: acceptAllChanges, acceptChange, convertHTMLToRTF, getTrackChangeMetadata, getTrackChanges, parseRTF, rejectAllChanges, rejectChange, toHTML
parsed in 8.5 ms | top-level keys: type, rtfVersion, charset, fontTable, colorTable, stylesheetTable, revisionTable, content, defaultFont
JSON (first 900 chars): {"type":"document","rtfVersion":1,"charset":"ansi","fontTable":[{"index":0,"family":"charset","name":"Arial"},{"index":1,"family":"charset","name":"Times New Roman"}],"colorTable":[{"r":0,"g":0,"b":0},{"r":0,"g":0,"b":0},{"r":255,"g":0,"b":0}],"stylesheetTable":[],"revisionTable":[],"content":[{"type":"paragraph","content":[{"type":"text","content":"\r\n","formatting":{}},{"type":"text","content":"\r\n","formatting":{}},{"type":"text","content":"\r\n","formatting":{}},{"type":"text","content":"Probe","formatting":{}},{"type":"text","content":"DiffDoc","formatting":{}},{"type":"text","content":"Probe subject","formatting":{}},{"type":"text","content":"\r\n","formatting":{}},{"type":"text","content":"\r\n","formatting":{}},{"type":"text","content":"Header text","formatting":{}},{"type":"text","content":"\r\n","formatting":{}},{"type":"text","content":"Footer text","formatting":{}},{"type":
deep.rtf threw: Error | Maximum group nesting depth (100) exceeded. This may indicate a malicious or malformed RTF document. | 42.5 ms

=== rtf-stream-parser 4.0.0: deEncapsulateSync (its purpose is RTF-encapsulated mail bodies) ===
exports: DeEncapsulate, Tokenize, __esModule, deEncapsulateStream, deEncapsulateSync, default
threw: Error | Not encapsulated HTML or text file
```

### A.8 odf.js 11.2.11 and rtf-codec 8.1.31 (`node probe-codecs.mjs`, `node probe-odf-detail.mjs`, `node probe-rtf-codec-runs.mjs`)

```
$ node /tmp/s13-probe/probe-codecs.mjs
=== odf.js 11.2.11 on probe.odt ===
parsePackage keys: parts
readMimetype: "application/vnd.oasis.opendocument.text"
metadata: {"title":"Probe","subject":"Probe subject","creator":"probe","createdIso":"2026-12-08T00:00:00Z"}
sections: 1
  section 0: keys pageSize, margins, blocks | pageSize {"widthPt":595.275590551181,"heightPt":841.8897637795275} | margins {"topPt":56.69291338582677,"rightPt":56.69291338582677,"bottomPt":56.69291338582677,"leftPt":56.69291338582677} | blocks 6
    block kind=paragraph text="" runs=[{"t":"Heading one"}]
    block kind=paragraph text="" runs=[{"t":"Hello "},{"t":"bold","b":true},{"t":" and "},{"t":"italic","i":true},{"t":" words."}]
    block kind=paragraph text="" runs=[{"t":"List item one"}]
    block kind=table text="" runs=[]
    block kind=paragraph text="" runs=[]
    block kind=image text="" runs=[]
headerFooterParts: [{"masterPage":"Standard","kind":"header","variant":"default","blocks":[{"kind":"paragraph"}]},{"masterPage":"Standard","kind":"footer","variant":"default","blocks":[{"kind":"paragraph"}]}]
sectionMasterPages: ["Standard"]

=== rtf-codec 8.1.31 ===
DEFAULT_MAX_GROUP_DEPTH: 256 | DEFAULT_MAX_INPUT_BYTES: 67108864

/tmp/s13-probe/probe.rtf: read in 13.1 ms | diagnostics 3
  document keys: kind, metadata, sections
  sections: 1
  section 0: pageSize {"widthPt":595.3,"heightPt":841.9} | blocks 9
    block kind=paragraph text=""
    block kind=paragraph text=""
    block kind=paragraph text=""
    block kind=image text=""
    block kind=table text=""
    block kind=paragraph text=""
    block kind=paragraph text=""
    block kind=paragraph text=""
    block kind=paragraph text=""
  metadata: {"title":"Probe","author":"DiffDoc","subject":"Probe subject"}
  headerFooterStories: null
  diagnostics (first 5): [{"code":"rtf/content-destination-skipped","severity":"warning","message":"the \\header destination's content is discarded: no ContentDocument position carries it"},{"code":"rtf/content-destination-skipped","severity":"warning","message":"the \\footer destination's content is discarded: no ContentDocument position carries it"},{"code":"rtf/embedded-object-unreadable","severity":"warning","message":"an \\object destination's \\objdata is not a payload this reader produced (a real OLE object's OLESaveToStream data has no decoder here), so the object is dropped; its \\result fallback content, if any, is read in its place"}]

/tmp/s13-probe/bin.rtf: read in 0.4 ms | diagnostics 1
  document keys: kind, metadata, sections
  sections: 1
  section 0: pageSize {"widthPt":612,"heightPt":792} | blocks 1
    block kind=paragraph text=""
  metadata: {}
  headerFooterStories: null
  diagnostics (first 5): [{"code":"rtf/picture-size-unstated","severity":"warning","message":"a \\pict destination stated neither \\picwgoalN/\\pichgoalN nor \\picwN/\\pichN, so its rendered size is unknown and the picture is dropped; decoding the payload's own intrinsic size would need an image decoder this package deliberately does not carry"}]

/tmp/s13-probe/deep.rtf: threw RtfNestingLimitExceededError | group nesting exceeded the 256-level limit | 14.5 ms
```

The fields of the ODT blocks that section 4.1 names (the style id, the heading level, the list, the
table's cells, the picture's bytes and the header and footer text):

```
$ node /tmp/s13-probe/probe-odf-detail.mjs
block 0 kind=paragraph keys=kind,runs,styleId,alignment,spacingBeforePt,spacingAfterPt,lineSpacing,indentLeftPt,indentFirstLinePt,pageBreakBefore,pageBreakAfter,headingLevel runs=[{"t":"Heading one"}] extra={"styleId":"Heading1","headingLevel":1}
block 1 kind=paragraph keys=kind,runs,styleId,alignment,spacingBeforePt,spacingAfterPt,lineSpacing,indentLeftPt,indentFirstLinePt,pageBreakBefore,pageBreakAfter runs=[{"t":"Hello "},{"t":"bold","b":true},{"t":" and "},{"t":"italic","i":true},{"t":" words."}] extra={}
block 2 kind=paragraph keys=kind,runs,styleId,alignment,spacingBeforePt,spacingAfterPt,lineSpacing,indentLeftPt,indentFirstLinePt,pageBreakBefore,pageBreakAfter,list runs=[{"t":"List item one"}] extra={"list":{"numId":"list1","level":0}}
block 3 kind=table keys=kind,rows,columns runs=[] extra={"rows":[{"cells":[{"blocks":[{"kind":"paragraph","runs":[{"text":"Cell one"}]}]},{"blocks":[{"kind":"paragraph","runs":[{"text":"Cell two"}]}]}]}],"columns":[{"widthPt":0}]}
block 4 kind=paragraph keys=kind,runs,styleId,alignment,spacingBeforePt,spacingAfterPt,lineSpacing,indentLeftPt,indentFirstLinePt,pageBreakBefore,pageBreakAfter runs=[] extra={}
block 5 kind=image keys=kind,format,base64,widthPt,heightPt runs=[] extra={"format":"png","base64":"92 chars","widthPt":56.69291338582677,"heightPt":28.346456692913385}
headerFooterPart masterPage=Standard kind=header variant=default blocks=[{"kind":"paragraph","runs":["Header text"]}]
headerFooterPart masterPage=Standard kind=footer variant=default blocks=[{"kind":"paragraph","runs":["Footer text"]}]
```

```
$ node /tmp/s13-probe/probe-rtf-codec-runs.mjs
block 0 kind=paragraph keys=kind,runs,styleId,headingLevel,alignment,direction runs=[{"t":"Heading one","bold":true}] 
block 1 kind=paragraph keys=kind,runs,headingLevel,alignment,direction runs=[{"t":"Hello "},{"t":"bold","bold":true},{"t":" and "},{"t":"italic","italic":true},{"t":" words."}] 
block 2 kind=paragraph keys=kind,runs,headingLevel,alignment,direction runs=[{"t":"List item one"}] 
block 3 kind=image keys=kind,format,base64,widthPt,heightPt runs=[] imageKeys=kind,format,base64,widthPt,heightPt
block 4 kind=table keys=kind,rows,columns runs=[] 
block 5 kind=paragraph keys=kind,runs,headingLevel,alignment,direction runs=[] 
block 6 kind=paragraph keys=kind,runs,headingLevel,alignment,direction runs=[] 
block 7 kind=paragraph keys=kind,runs,headingLevel,alignment,direction runs=[{"t":"link text"}] 
block 8 kind=paragraph keys=kind,runs,headingLevel,alignment,direction runs=[] 
diagnostics: [
 {
  "code": "rtf/content-destination-skipped",
  "severity": "warning",
  "message": "the \\header destination's content is discarded: no ContentDocument position carries it"
 },
 {
  "code": "rtf/content-destination-skipped",
  "severity": "warning",
  "message": "the \\footer destination's content is discarded: no ContentDocument position carries it"
 },
 {
  "code": "rtf/embedded-object-unreadable",
  "severity": "warning",
  "message": "an \\object destination's \\objdata is not a payload this reader produced (a real OLE object's OLESaveToStream data has no decoder here), so the object is dropped; its \\result fallback content, if any, is read in its place"
 }
]
```

### A.9 The `.doc` containers: word-extractor 1.0.4, `cfb` 1.2.2 and our own `cfb.ts` (`node probe-doc.mjs`, `node probe-doc-hostile.mjs`, `node probe-doc-big.mjs`)

```
$ node /tmp/s13-probe/probe-doc.mjs
probe.doc bytes: 4608

=== 1. word-extractor 1.0.4: extract(buffer) ===
body: "Heading one\nHello bold and italic words.\nList item one\n"
headers: "Header text\n"
footers: "Footer text\n"
footnotes: ""
endnotes: ""
annotations: ""
textboxes: "\n"
raw body (filterUnicode: false): "Heading one\nHello bold and italic words.\nList item one\n"

=== 2. cfb 1.2.2 (SheetJS): read the container ===
entries: Root Entry/ | Root Entry/1Table | Root Entry/Sh33tJ5 | Root Entry/WordDocument
  1Table: type=2 size=65 content bytes=65
  Sh33tJ5: type=2 size=4 content bytes=4
  WordDocument: type=2 size=2206 content bytes=2206

=== 3. our own container check and front desk ===
isCompoundFile: true
hasEncryptedPackage: false
detectFormat(bytes, "probe.doc"): {"supported":false}
checkFiles(probe.doc, probe.doc): {"kind":"refused","file":"old","message":"DiffDoc doesn't support .doc files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files."}
checkFiles(probe.doc named .docx, .docx): {"kind":"refused","file":"old","message":"This file is damaged and couldn't be opened."}
```

```
$ node /tmp/s13-probe/probe-doc-hostile.mjs
=== word-extractor 1.0.4 on the hostile containers (child process, 512 MB heap cap, 25 s kill) ===
--- cycle.doc (a two-sector FAT cycle on the WordDocument stream) (/tmp/s13-probe/cycle.doc) ---
exit status: null | signal: SIGABRT | seconds: 3.6
stderr (first 6 lines): <--- Last few GCs --->

[136864:0x193ef000]     2213 ms: Mark-Compact 641.8 (674.7) -> 386.8 (419.4) MB, pooled: 0 MB, 160.29 / 0.00 ms  (average mu = 0.783, current mu = 0.784) allocation failure; scavenge might not succeed
[136864:0x193ef000]     3519 ms: Mark-Compact 960.6 (993.2) -> 577.3 (610.7) MB, pooled: 0 MB, 187.23 / 0.00 ms  (average mu = 0.834, current mu = 0.857) allocation failure; scavenge might not succeed


--- many.doc (2,000 streams) (/tmp/s13-probe/many.doc) ---
exit status: 0 | signal: null | seconds: 0.1
stdout: threw: RangeError | Attempt to access memory outside buffer bounds | ms: 18

=== our own container check (intake/cfb.ts) ===
/tmp/s13-probe/probe.doc: isCompoundFile=true hasEncryptedPackage=false in 0.58 ms (4608 bytes)
/tmp/s13-probe/cycle.doc: isCompoundFile=true hasEncryptedPackage=false in 0.09 ms (3072 bytes)
/tmp/s13-probe/many.doc: isCompoundFile=true hasEncryptedPackage=false in 8.30 ms (1291264 bytes)

=== cfb 1.2.2 (SheetJS) on the same containers ===
/tmp/s13-probe/probe.doc: 4 entries in 2.70 ms | WordDocument content bytes: 2206
/tmp/s13-probe/cycle.doc: 4 entries in 0.61 ms | WordDocument content bytes: 1024
/tmp/s13-probe/many.doc: 2004 entries in 53.23 ms | WordDocument content bytes: none
```

```
$ node /tmp/s13-probe/probe-doc-big.mjs
=== word-extractor 1.0.4 on big.doc (4.8 MB, 2,400,014 characters) ===
--- big.doc ---
exit status: 0 | signal: null | seconds: 0.3
stdout: body length: 2400014 | lines: 60279 | ms: 161 | rss MB: 100

=== word-extractor 1.0.4 on many2.doc (40,000 streams, 25.8 MB) ===
--- many2.doc ---
exit status: 0 | signal: null | seconds: 0.2
stdout: threw: RangeError | Attempt to access memory outside buffer bounds | ms: 64

=== our own container check (intake/cfb.ts) ===
/tmp/s13-probe/big.doc: hasEncryptedPackage=false in 0.70 ms (4842496 bytes)
/tmp/s13-probe/many2.doc: hasEncryptedPackage=undefined in 0.08 ms (25801216 bytes)

=== cfb 1.2.2 (SheetJS) ===
/tmp/s13-probe/big.doc: 4 entries in 23.0 ms | WordDocument content bytes: 4802076
/tmp/s13-probe/many2.doc: 40004 entries in 279.0 ms | WordDocument content bytes: none
```

`many2.doc` answers `undefined` from our own check because the hand-built container lists only the
first 109 FAT sectors in its DIFAT (a limit of this plan's builder, not of the reader), so our own
`cfb.ts` says the directory cannot be read; `cfb` 1.2.2 reads all 40,004 entries.

### A.10 doc-codec 6.1.30 and @mdgate/doc 0.6.26 (`node probe-doc-codecs.mjs`, `node probe-doc3.mjs`)

```
$ node /tmp/s13-probe/probe-doc-codecs.mjs
=== odf.js 11.2.11: every key of every block of probe.odt ===
block 0: {"kind":"paragraph","runs":"[1 items]","styleId":"Heading1","headingLevel":1}
block 1: {"kind":"paragraph","runs":"[5 items]"}
block 2: {"kind":"paragraph","runs":"[1 items]","list":{"numId":"list1","level":0}}
block 3: {"kind":"table","rows":"[1 items]","columns":"[1 items]"}
block 4: {"kind":"paragraph","runs":"[0 items]"}
block 5: {"kind":"image","format":"png","base64":"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQ","widthPt":56.69291338582677,"heightPt":28.346456692913385}
header block keys: [["kind","runs","styleId","alignment","spacingBeforePt","spacingAfterPt","lineSpacing","indentLeftPt","indentFirstLinePt","pageBreakBefore","pageBreakAfter"]]
header block runs: [{"text":"Header text"}]
image block keys: ["kind","format","base64","widthPt","heightPt"]
image block: {"kind":"image","format":"png","base64":"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC","widthPt":56.69291338582677,"heightPt":28.346456692913385}
table block keys: ["kind","rows","columns"] | rows: [[[["Cell one"]],[["Cell two"]]]]

=== doc-codec 6.1.30 and @mdgate/doc 0.6.26 (each in a child process, 1 GB heap cap, 30 s kill) ===
--- doc-codec on /tmp/s13-probe/probe.doc ---
exit status: 0 | signal: null | seconds: 1.0
isDocBytes: true
readDocStreams keys: wordDocument, table, fib, metadata, data
threw: DocFormatError | PlcBteChpx is 0 bytes, too short to hold even the single terminating CP every PLC ends with | ms: 35
--- doc-codec on /tmp/s13-probe/cycle.doc ---
exit status: 0 | signal: null | seconds: 0.8
isDocBytes: false
threw: CompoundFileFormatError | a FAT chain visits more sectors than the file holds, so it must cycle | ms: 27
--- doc-codec on /tmp/s13-probe/many.doc ---
exit status: 0 | signal: null | seconds: 0.9
isDocBytes: false
threw: CompoundFileFormatError | a mini-FAT chain steps to mini sector 521, which is outside the mini stream's 0 mini sectors | ms: 75
--- doc-codec on /tmp/s13-probe/big.doc ---
exit status: 0 | signal: null | seconds: 1.4
isDocBytes: true
readDocStreams keys: wordDocument, table, fib, metadata, data
threw: DocFormatError | PlcBteChpx is 0 bytes, too short to hold even the single terminating CP every PLC ends with | ms: 145
--- @mdgate/doc on /tmp/s13-probe/probe.doc ---
exit status: 0 | signal: null | seconds: 0.4
markdown: "Heading one\n\nHello bold and italic words.\n\nList item one\n"
ms: 65 | rss MB: 59
--- @mdgate/doc on /tmp/s13-probe/cycle.doc ---
exit status: 0 | signal: null | seconds: 0.2
threw: e | document is encrypted | ms: 5
```

`probe.doc` (the first hand-built file) has no piece table a reader can use, so `doc-codec` refuses it
after reading the streams; `probe3.doc` (A.1) has one, and the three readers read it:

```
$ node /tmp/s13-probe/probe-doc3.mjs
--- doc-codec --- exit 0 null
doc-codec headerFooterStories: [{"section":0,"slot":"oddHeader","blocks":[{"kind":"paragraph","runs":[{"text":"Header text"}]}]},{"section":0,"slot":"oddFooter","blocks":[{"kind":"paragraph","runs":[{"text":"Footer text"}]}]}]
doc-codec sections: 1 blocks: 3
--- word-extractor --- exit 0 null
word-extractor body: "Heading one\nHello bold and italic words.\nList item one\n"
word-extractor headers: "Header text\n"
word-extractor footers: "Footer text\n"
--- @mdgate/doc --- exit 0 null
@mdgate/doc markdown: "Heading one\n\nHello bold and italic words.\n\nList item one\n"
```

### A.11 The three codecs bundled with the repository's own bundler (`node probe-bundle-csp.mjs`)

The entry files (one export each, so the bundle holds only what the reader needs):

```
$ cat /tmp/s13-probe/bundle/odf.entry.mjs /tmp/s13-probe/bundle/rtf.entry.mjs /tmp/s13-probe/bundle/doc.entry.mjs
import { parsePackage, readOdtContent } from '/tmp/s13-probe5/node_modules/odf.js/dist/index.js';
export const read = (bytes) => readOdtContent(parsePackage(bytes));
import { readRtfContent } from '/tmp/s13-probe5/node_modules/rtf-codec/dist/index.js';
export const read = (bytes) => readRtfContent(bytes);
import { readDocContent, isDocBytes } from '/tmp/s13-probe4/node_modules/doc-codec/dist/index.js';
export const read = (bytes) => (isDocBytes(bytes) ? readDocContent(bytes) : undefined);
```

```
$ cd /tmp/s13-probe/bundle && for n in odf rtf doc; do echo "=== $n ==="; "/home/kawai/comparison web/node_modules/.bin/rolldown" "/tmp/s13-probe/bundle/$n.entry.mjs" --format esm --minify --file "/tmp/s13-probe/bundle/$n.bundle.mjs" --platform browser 2>&1 | tail -4; done
=== odf ===
<DIR>/odf.bundle.mjs  chunk │ size: 308.37 kB

✔ rolldown v1.2.13 Finished in 292.11 ms
=== rtf ===
<DIR>/rtf.bundle.mjs  chunk │ size: 591.18 kB

✔ rolldown v1.2.13 Finished in 166.31 ms
=== doc ===
<DIR>/doc.bundle.mjs  chunk │ size: 99.73 kB

✔ rolldown v1.2.13 Finished in 127.45 ms
$ cd /tmp/s13-probe/bundle && wc -c odf.bundle.mjs rtf.bundle.mjs doc.bundle.mjs
308367 odf.bundle.mjs
591184 rtf.bundle.mjs
 99727 doc.bundle.mjs
999278 total
```

What is inside each bundle, and whether each bundle still reads its probe file with code generation
from strings forbidden (what the site's policy does in a browser):

```
$ node /tmp/s13-probe/probe-bundle-csp.mjs
## odf.js bundle
   new Function=0 | Function(=1 | Function=2 | eval(=0 | .constructor(=0 | innerHTML=0 | fetch(=0 | document.=1 | window.=3
## rtf-codec bundle
   new Function=0 | Function(=1 | Function=2 | eval(=0 | .constructor(=0 | innerHTML=0 | fetch(=0 | document.=0 | window.=0
## doc-codec bundle
   new Function=0 | Function(=0 | Function=0 | eval(=0 | .constructor(=0 | innerHTML=0 | fetch(=0 | document.=0 | window.=0
--- child node (no flag) | exit 0 | signal null
odf.js | OK | metadata.title="Probe" sections=1 headerFooterParts=2
rtf-codec | OK | sections=1 diagnostics=3
doc-codec | OK | sections=1 headerFooterStories=2
--- child node --disallow-code-generation-from-strings | exit 0 | signal null
odf.js | OK | metadata.title="Probe" sections=1 headerFooterParts=2
rtf-codec | OK | sections=1 diagnostics=3
doc-codec | OK | sections=1 headerFooterStories=2
```

The one `Function(` call of the `odf.js` and the `rtf-codec` bundle, with 120 characters on each side
of it:

```
$ cd /tmp/s13-probe/bundle && node -e "
const fs=require('fs');
for (const f of ['odf.bundle.mjs','rtf.bundle.mjs','doc.bundle.mjs']) {
  const t=fs.readFileSync(f,'utf8');
  let from=0, n=0;
  for(;;){ const at=t.indexOf('Function(', from); if(at<0) break; n++; console.log(f, '#'+n, JSON.stringify(t.slice(Math.max(0,at-120), at+80))); from=at+9; }
  if(n===0) console.log(f, 'no Function(');
}
"
odf.bundle.mjs #1 "__PURE__*/ i(()=>{if(Ye.jitless||typeof navigator<`u`&&navigator?.userAgent?.includes(`Cloudflare`))return!1;try{return Function(``),!0}catch{return!1}});function y(e){if(ne(e)===!1)return!1;let t=e.c"
rtf.bundle.mjs #1 "@__PURE__*/ i(()=>{if(D.jitless||typeof navigator<`u`&&navigator?.userAgent?.includes(`Cloudflare`))return!1;try{return Function(``),!0}catch{return!1}});function re(e){if(te(e)===!1)return!1;let t=e."
doc.bundle.mjs no Function(
```

It is zod 4's own check for whether code can be generated, inside a `try`/`catch`: with the site's
policy it throws and is caught, and the readers still work (measured above). It is still a
`Function(` call in the built site, which is why 13.3 asks the owner how the rule is read.

### A.12 The patterns in every candidate's own files (`node probe-counts.mjs`)

```
$ node /tmp/s13-probe/probe-counts.mjs
## odf.js 11.2.11 (dist)
   files 170 | bytes 958081
   new Function=0 | eval(=0 | innerHTML=0 | document.=150 | window.=0 | fetch(=0 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## rtf-codec 8.1.31 (dist)
   files 74 | bytes 1110457
   new Function=0 | eval(=0 | innerHTML=0 | document.=18 | window.=0 | fetch(=0 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## doc-codec 6.1.30 (dist)
   files 86 | bytes 529163
   new Function=0 | eval(=0 | innerHTML=0 | document.=59 | window.=4 | fetch(=0 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## officeparser 8.9.0 (dist, every file)
   files 127 | bytes 36442095
   new Function=0 | eval(=0 | innerHTML=0 | document.=2236 | window.=796 | fetch(=283 | child_process=8 | importScripts=3 | XMLHttpRequest=35 | WebSocket=0 | require("http")=0 | require('http')=0
## officeparser 8.9.0 (the one browser bundle)
   files 1 | bytes 6329195
   new Function=0 | eval(=0 | innerHTML=0 | document.=419 | window.=154 | fetch(=56 | child_process=1 | importScripts=1 | XMLHttpRequest=7 | WebSocket=0 | require("http")=0 | require('http')=0
## word-extractor 1.0.4 (lib)
   files 13 | bytes 64651
   new Function=0 | eval(=0 | innerHTML=0 | document.=37 | window.=0 | fetch(=0 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## rtf-parser-wasm 0.4.3
   files 1 | bytes 26657
   new Function=0 | eval(=0 | innerHTML=0 | document.=0 | window.=0 | fetch(=1 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## @jonahschulte/rtf-toolkit 0.5.0
   files 11 | bytes 68859
   new Function=0 | eval(=0 | innerHTML=0 | document.=8 | window.=0 | fetch(=0 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## cfb 1.2.2
   files 5 | bytes 279837
   new Function=0 | eval(=0 | innerHTML=0 | document.=0 | window.=0 | fetch(=0 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## @mdgate/doc 0.6.26
   files 1 | bytes 24829
   new Function=0 | eval(=0 | innerHTML=0 | document.=0 | window.=0 | fetch(=0 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## zod 4.6.6 (rtf-codec dependency)
   files 248 | bytes 2311645
   new Function=8 | eval(=0 | innerHTML=0 | document.=0 | window.=0 | fetch(=0 | child_process=0 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
## document-schema.js 7.16.6 (doc-codec dependency)
   files 78 | bytes 1562537
   new Function=2 | eval(=0 | innerHTML=0 | document.=6 | window.=28 | fetch(=0 | child_process=4 | importScripts=0 | XMLHttpRequest=0 | WebSocket=0 | require("http")=0 | require('http')=0
```

### A.13 The deep and the big RTF file (`node probe-deep.mjs`)

```
$ node /tmp/s13-probe/probe-deep.mjs
=== deep.rtf: 10,000 nested groups, 40,011 bytes ===
rtf-parser: {"error":null,"ms":2924.719496,"rss":83,"paragraphs":0}

=== a plain depth scan (what a nesting limit would do before any parser runs) ===
deepest group depth: 10001 | final depth: 0 | time ms: 1.56

=== officeparser 8.9.0 on deep.rtf (Node entry, 20 s limit) ===
threw: Error | [OfficeParser]: Document nesting depth exceeded the safe limit (possible denial-of-service input)

=== a 5 MB RTF of ordinary paragraphs (size, not nesting) ===
big.rtf bytes: 5000045
rtf-parser: {"error":null,"ms":1407.576002,"rss":323,"paragraphs":84934}
```

**Every timing in this appendix and in the tables of sections 4 and 8 is from the last run of each
probe** (2026-12-08, on an idle machine: load 0.09 to 0.26). An earlier run of the same commands the
same day gave slightly different timings: the two zip refusals 2.3 ms and 18.1 ms, `rtf-parser` on
the deep file 3,993.6 ms and 82 MB, the depth scan 1.98 ms, `rtf-parser` on the 5 MB file 2,045 ms
and 327 MB, `rtf-codec` 8.7 ms, 0.3 ms and 12.0 ms, `rtf-parser-wasm` 2.8 ms and 9.5 ms,
`@jonahschulte/rtf-toolkit` 4.7 ms and 27.2 ms, our own directory walk 0.99 ms, 0.06 ms and 5.80 ms,
`cfb` 2.85 ms, 0.74 ms, 54.02 ms, 32.0 ms and 505.0 ms, `doc-codec` 8 ms, 13 ms, 12 ms and 64 ms, and
`word-extractor` 30 ms, 80 ms, 196 ms and 97 MB. No size, no count and no message differs between the
runs.

### A.14 How old each package is, how many versions it has and who maintains it (round 2, 2026-12-08)

The three columns "first release", "versions" and "maintainers" of the tables of section 4 come from
these two commands. "Versions" is the number of keys in `npm view <package> time --json` minus the
two keys `created` and `modified`.

```
$ for p in doc-codec rtf-codec odf.js document-schema.js cfb word-extractor officeparser rtf-parser-wasm @jonahschulte/rtf-toolkit; do echo "== $p"; npm view $p time.created time.modified maintainers repository.url; npm view $p time --json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('versions:',Object.keys(JSON.parse(s)).length-2))"; done
== doc-codec
time.created = '2026-09-03T05:13:46.978Z'
time.modified = '2026-12-03T02:07:42.377Z'
maintainers = 'jmearman <joseph@mearman.co.uk>'
repository.url = 'git+https://github.com/ExaDev/documents.js.git'
versions: 91
== rtf-codec
time.created = '2026-09-03T05:16:31.843Z'
time.modified = '2026-12-03T02:10:40.364Z'
maintainers = 'jmearman <joseph@mearman.co.uk>'
repository.url = 'git+https://github.com/ExaDev/documents.js.git'
versions: 83
== odf.js
time.created = '2026-07-31T07:58:46.956Z'
time.modified = '2026-12-03T03:03:49.205Z'
maintainers = 'jmearman <joseph@mearman.co.uk>'
repository.url = 'git+https://github.com/ExaDev/documents.js.git'
versions: 235
== document-schema.js
time.created = '2026-08-01T08:25:49.424Z'
time.modified = '2026-12-03T02:04:54.425Z'
maintainers = 'jmearman <joseph@mearman.co.uk>'
repository.url = 'git+https://github.com/ExaDev/documents.js.git'
versions: 134
== cfb
time.created = '2013-09-05T23:26:16.279Z'
time.modified = '2022-06-13T05:49:50.743Z'
maintainers = 'sheetjs <dev@sheetjs.com>'
repository.url = 'git://github.com/SheetJS/js-cfb.git'
versions: 44
== word-extractor
time.created = '2016-01-14T15:51:16.061Z'
time.modified = '2022-06-29T03:10:16.162Z'
maintainers = 'morungos <stuart@morungos.com>'
repository.url = 'git+https://github.com/morungos/node-word-extractor.git'
versions: 13
== officeparser
time.created = '2019-04-15T10:37:25.848Z'
time.modified = '2026-11-18T10:24:13.850Z'
maintainers = 'harshankur <harshankur@outlook.com>'
repository.url = 'git+https://github.com/harshankur/officeParser.git'
versions: 85
== rtf-parser-wasm
time.created = '2024-09-15T16:35:01.575Z'
time.modified = '2026-06-11T08:41:16.402Z'
maintainers = 'dorianb <dorian.beauchesne@icloud.com>'
repository.url = 'git+https://github.com/d0rianb/rtf-parser.git'
versions: 5
== @jonahschulte/rtf-toolkit
time.created = '2025-12-31T03:40:20.857Z'
time.modified = '2026-01-02T06:05:12.337Z'
maintainers = 'jonahschulte <jonah@jonahschulte.com>'
repository.url = 'git+https://github.com/jonahschulte/rtf-toolkit.git'
versions: 5
```

The same two commands for every other candidate of the three tables of section 4, and for the
dependencies of the codec family:

```
$ for p in webodf mammoth rtf-parser rtf-parser-fixes @bacali/rtf-parser @kenyog/rtf-parser rtf2text @iarna/rtf-to-html rtf-parse rtf-stream-parser rtf.js unrtf textract officecrypto-tool @file-viewer/renderer-word @mdgate/doc byte-codec archive-codec fast-xml-parser zod fflate; do echo "== $p"; npm view $p time.created time.modified maintainers repository.url; npm view $p time --json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log('versions:',Object.keys(JSON.parse(s)).length-2))"; done
== webodf
time.created = '2016-09-26T10:24:34.309Z'
time.modified = '2022-06-28T23:35:51.639Z'
maintainers = 'vandenoever <jos@vandenoever.info>'
repository.url = 'git+ssh://git@github.com/kogmbh/WebODF.git'
versions: 2
== mammoth
time.created = '2013-05-06T13:36:08.339Z'
time.modified = '2026-12-05T19:48:15.261Z'
maintainers = 'mwilliamson <mike@zwobble.org>'
repository.url = 'git+https://github.com/mwilliamson/mammoth.js.git'
versions: 103
== rtf-parser
time.created = '2017-01-15T02:38:28.501Z'
time.modified = '2022-06-26T14:38:46.862Z'
maintainers = 'iarna <me@re-becca.org>'
repository.url = 'git+https://github.com/iarna/rtf-parser.git'
versions: 12
== rtf-parser-fixes
time.created = '2025-02-27T15:11:57.360Z'
time.modified = '2025-02-27T15:11:57.753Z'
maintainers = 'pivotdude <egor.corostin@gmail.com>'
repository.url = 'git+https://github.com/iconicompany/rtf-parser-fixes.git'
versions: 1
== @bacali/rtf-parser
time.created = '2020-07-17T15:14:48.579Z'
time.modified = '2022-04-04T17:26:28.187Z'
maintainers = 'bacali <nasreddine.bacali95@gmail.com>'
repository.url = 'git+https://github.com/bacali/rtf-parser.git'
versions: 2
== @kenyog/rtf-parser
time.created = '2018-05-21T14:51:25.309Z'
time.modified = '2022-04-05T23:24:53.305Z'
maintainers = 'kenyog <kenyog.it@gmail.com>'
repository.url = 'git+https://github.com/kenyog/rtf-parser.git'
versions: 4
== rtf2text
time.created = '2018-05-25T16:49:29.359Z'
time.modified = '2022-05-16T07:02:38.012Z'
maintainers = 'haakon <haakon.nessjoen@gmail.com>'
repository.url = 'git+https://github.com/bitfocus/rtf2text.git'
versions: 2
== @iarna/rtf-to-html
time.created = '2017-01-15T04:58:34.047Z'
time.modified = '2022-06-12T19:48:26.070Z'
maintainers = 'iarna <me@re-becca.org>'
repository.url = 'git+https://github.com/iarna/rtf-to-html.git'
versions: 5
== rtf-parse
time.created = '2017-02-26T00:58:50.630Z'
time.modified = '2022-06-26T14:38:45.852Z'
maintainers = 'mlewand <npm@mlewandowski.com>'
repository.url = 'git+https://github.com/mlewand/rtf-parse.git'
versions: 1
== rtf-stream-parser
time.created = '2017-04-10T17:06:30.015Z'
time.modified = '2026-08-10T20:59:46.005Z'
maintainers = 'rossj <ross@mazira.com>'
repository.url = 'git+https://github.com/mazira/rtf-stream-parser.git'
versions: 24
== rtf.js
time.created = '2015-01-02T19:19:48.820Z'
time.modified = '2022-07-16T08:23:43.831Z'
maintainers = [ 'zoehneto <tom@zoehner.net>', 'tbluemel <thomas@reactsoft.com>' ]
repository.url = 'git+https://github.com/tbluemel/rtf.js.git'
versions: 21
== unrtf
time.created = '2014-08-18T14:37:08.277Z'
time.modified = '2022-06-28T05:17:36.056Z'
maintainers = 'walling <bwp@bwp.dk>'
repository.url = 'https://github.com/walling/node-unrtf.git'
versions: 3
== textract
time.created = '2013-04-26T20:20:42.612Z'
time.modified = '2023-08-09T19:43:26.558Z'
maintainers = 'dbashford <dbashford@hotmail.com>'
repository.url = 'git+https://github.com/dbashford/textract.git'
versions: 46
== officecrypto-tool
time.created = '2023-05-27T14:59:53.891Z'
time.modified = '2025-08-20T09:32:53.436Z'
maintainers = 'zurmokeeper <3382272560@qq.com>'
repository.url = 'git+ssh://git@github.com/zurmokeeper/officecrypto-tool.git'
versions: 19
== @file-viewer/renderer-word
time.created = '2026-06-23T06:20:45.806Z'
time.modified = '2026-12-08T02:13:59.549Z'
maintainers = 'wybaby168 <wybaby168@gmail.com>'
repository.url = 'git+https://github.com/flyfish-dev/file-viewer.git'
versions: 64
== @mdgate/doc
time.created = '2026-08-17T11:06:32.347Z'
time.modified = '2026-11-16T06:40:34.450Z'
maintainers = 'asiones <asionesjia@gmail.com>'
repository.url = 'git+https://github.com/mdgate/converters.git'
versions: 38
== byte-codec
time.created = '2026-08-05T14:46:12.235Z'
time.modified = '2026-12-03T02:03:52.766Z'
maintainers = 'jmearman <joseph@mearman.co.uk>'
repository.url = 'git+https://github.com/ExaDev/documents.js.git'
versions: 59
== archive-codec
time.created = '2026-08-17T20:51:54.184Z'
time.modified = '2026-12-03T02:04:44.610Z'
maintainers = 'jmearman <joseph@mearman.co.uk>'
repository.url = 'git+https://github.com/ExaDev/documents.js.git'
versions: 71
== fast-xml-parser
time.created = '2017-01-28T23:53:05.426Z'
time.modified = '2026-11-13T09:55:51.414Z'
maintainers = 'amitgupta <amitgupta.gwl@gmail.com>'
repository.url = 'git+https://github.com/NaturalIntelligence/fast-xml-parser.git'
versions: 203
== zod
time.created = '2020-03-07T21:19:15.387Z'
time.modified = '2026-10-12T16:29:38.042Z'
maintainers = 'colinhacks <colinmcd94@gmail.com>'
repository.url = 'git+https://github.com/colinhacks/zod.git'
versions: 1013
== fflate
time.created = '2020-09-20T19:52:45.868Z'
time.modified = '2026-12-07T05:46:00.346Z'
maintainers = '101arrowz <arjunbarrett@gmail.com>'
repository.url = 'git+https://github.com/101arrowz/fflate.git'
versions: 59
```
