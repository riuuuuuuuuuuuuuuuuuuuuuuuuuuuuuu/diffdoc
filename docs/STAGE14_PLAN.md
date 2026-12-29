# Stage 14 plan: Spreadsheets (XLSX, XLS, ODS, CSV, TSV)

**State (2026-12-29): Parts A to D are done and merged (master a13c60f); Part E is done on claude/s14-e; Part F is done on claude/s14-f; Part G is in two steps, G1 (the comparer, on claude/s14-g, under review; its round 2, the fixes of the reviewer's several edits at once and the owner's answer 14.85, and the fixes of that round's own review, is on the same branch) and G2 (the formats turned on), and G2 is next.** The plan itself was written on branch
`claude/s14-plan` from `origin/claude/s13-k` (`85fc348`); what each part built is in that part's
report. Every probe was run in `/tmp`
(`/tmp/s14-probe`, outside the repository, with its own `node_modules`); the raw output is in
appendix A and the whole files are copied into `review-shots/s14-plan/`. The real files the probes
read were downloaded from public places (the Apache POI test data and the LibreOffice core
repository, and three public data files); every address is in appendix A.1.

**Stage 14 is the third of four new-format stages** (the owner's order of 2026-11-24): Stage 12
Text & Code (done, SPEC decision 206), Stage 13 more Documents (done, SPEC decision 208), **Stage 14
spreadsheets (XLSX, XLS, ODS, CSV, TSV) with a cell-by-cell engine**, Stage 15 presentations (PPTX,
ODP). **Stage 11's Part H2 (the live checks), Part I (the launch), the owner's phone test and the
owner's NVDA test all come after Stage 15.**

**What this plan does not do.** It decides nothing. Every open question is in section 12, numbered
14.1 upwards, each with options and a recommendation, and the recommended option is always first.
The shared language (labels, content types, location forms) may not grow without the owner, so
every new name in this plan is a question, never a proposal already made in code.

---

## 1. The owner's decisions so far, word for word, with their source

**1.1 The ROADMAP's Stage 14 line** (`docs/ROADMAP.md`, "Stage 14. Spreadsheets"), word for word:

> **XLSX, XLS, ODS, CSV and TSV, with a cell-by-cell engine.** A spreadsheet is compared cell by
> cell: the cells that changed, where they are, what they held and what they hold now. CSV and TSV
> are **not** in Stage 12 for this reason. The plan is written when the stage starts.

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

**1.3 What the same decisions settle for Stage 14.** From the ROADMAP's line: the five formats are
XLSX, XLS, ODS, CSV and TSV; the comparison is **cell by cell** and a change says **where the cell
is, what it held and what it holds now**; CSV and TSV are read as spreadsheets and not as lines of
text (which is why they were left out of Stage 12); and the stage is planned when it starts, which
is now. From the order of 2026-11-24: Stage 14 comes after Stage 13 and before Stage 15; **Images
and Vector are not touched**; **only formats DiffDoc really compares are ever shown on the home
page**, so a Spreadsheets card (or a change to the Documents card) may only appear when the readers
are built; and the launch items wait until after Stage 15.

**1.4 What earlier decisions already say about these formats, word for word.**

- `docs/SPEC.md`, "Stage 3 decisions" 27, last sentence: "Stage 12 changed this (decision 206):
  .json, .html, .log and the other files of the Text & Code family are now compared by the line
  reader; **.csv and .tsv are still refused (Stage 14)**."
- `docs/STAGE12_PLAN.md`, section 4: "**CSV and TSV are not in Stage 12** (they are Stage 14, with
  the cell-by-cell engine). **SVG stays in Vector** and is not touched."
- `docs/STAGE13_PLAN.md`, section 14: "**XLSX, XLS, ODS, CSV and TSV** are Stage 14 (with the
  cell-by-cell engine). **PPTX and ODP** are Stage 15."
- `docs/ROADMAP.md`, "What we're deliberately not taking": "Extra formats (PowerPoint, Excel, CSV,
  folders, emails)." That line is the research list of what DiffDoc does not copy from other tools;
  the owner's order of 2026-11-24 and the ROADMAP's own Stage 14 line put Excel and CSV into V1
  after it, and the Stage 12 plan says so in section 1a. **Nothing in this plan reopens it.**

**1.5 What is still the owner's to decide.** Everything in section 12: the labels, content types
and location forms a spreadsheet needs; the pairing rule; the readers and whether any library is
used; the limits; the views; the switches; the wording; how the answer key's files are made; and
whether `.xlsm` is read. **The owner answered 14.1 to 14.85 on 2026-12-16, 2026-12-17, 2026-12-18, 2026-12-19, 2026-12-24, 2026-12-25, 2026-12-27, 2026-12-28 and 2026-12-29 (section 1a); no question is open.**

---

## 1a. The owner's answers of 2026-12-16

Word for word, as the owner gave them:

- 14.1 to 14.32: the owner accepted every recommended option, the one marked (Recommended) in section 12, including the recommended option of every sub-question (14.5: the formula is compared as the tokens the file stores; 14.11: the ending decides the format and the bytes decide the delimiter; 14.20: the same window as the document views for a big sheet).
- 14.33: the fix of 14.15 (a sector chain may end in the file's last, partial sector and nowhere else) applies to DOC files as well as XLS files, because the same container check (packages/engine/src/intake/cfb.ts, inspectContainer) guards both. Each is proved by a test on a real file. A chain that ends in a partial sector that is NOT the file's last one, and every other hostile shape of 13.33, stays refused exactly as today.
- 14.34 14.1 and 14.3 disagreed on rows; the owner chose one card per row. A whole row added, removed or moved is one card with the existing labels "Table row added", "Table row removed" and "Table row moved", at the location `Sheet "Sales", row 12`; it counts as one change, as a row of a Word table does. A column added or removed, and a sheet added or removed, stay as 14.3 says: a group of "Cell added" or "Cell removed" cards (down the column, or under the sheet's name). Every card about a sheet's cells or rows has the content type "Cell".
- 14.35 A change of a cell's formatting only (bold, fill colour, font, number format such as 1000 against 1,000) is a "Formatting changed" card at the cell's location, with the content type Formatting, Minor, and hidden by "Ignore formatting", as in a Word file. "Cell changed" is for the value and the formula only; its detail holds no number format.
- 14.36 One cell-limit message serves both limits (sheetCells and fileCells are both 1,000,000, so a sheet over the limit is always a file over the limit): "This spreadsheet has N cells. DiffDoc compares spreadsheets up to 1,000,000 cells." (14.25). A file with too many sheets gets: "This spreadsheet has 250 sheets. DiffDoc compares spreadsheets up to 200 sheets." (N and the limit read from the file and from LIMITS.sheetCount).
- 14.37 The real Apache POI file ex45698-22488.xls is not committed. The generator builds an equivalent workbook whose stream ends in the file's last, partial sector (Part J); the real file stays a proof run from /tmp.
- 14.38 The four changes held back in Part B are approved, and each happens in the part that turns that format on, as a message-only change shown in that part's report: (1) the XLSX password message (package.test.ts:153's expected text changes then); (2) the sentences of 14.22, 14.23 and 14.24 on the site (the six answer-key messages change then); (3) the misnamed rule (13.26's "damaged") for the five endings (misnamed-19-doc-xls changes then); (4) the misnamed matrix grows with Part J's pairs.
- 14.39 The commit hook is not changed. A slow web test that blocks a commit is retried after 5 minutes, as now.
- 14.40 A "Formatting changed" card may name two more properties: "number format" and "fill colour", for a cell's number format (1000 against 1,000) and its fill colour (14.35). The other names (bold, italic, underline, font, size, colour) are unchanged.
- 14.41 14.19 is changed: the cell limit counts cells only. "This spreadsheet has N cells" names the cells the file really holds. The shared-string table has a cap of its own, 1,000,000 entries (LIMITS, its own name); a file over it is refused with the existing unsafe message ("This file couldn't be opened safely, so DiffDoc stopped."), checked before the table is kept. No new wording.
- 14.42 The reader also reads the workbook's document properties (docProps/core.xml: title, subject, author and the others the Word reader reads), so they are compared as for a Word file (SPEC 3.11). docProps/app.xml is still never unpacked.
- 14.43 The 1904 date system is handled: the reader records whether each file uses the 1900 or the 1904 date system (workbookPr date1904), and two date cells are compared as the same day on the calendar, so a 1904 file against a 1900 file shows neither a false date change nor a missed one. A number that is not shown as a date is never shifted. The stored value is still shown as the file stores it.
- 14.44 14.43 is made exact: two date cells are compared by their day and their time, to the millisecond (the finest step a spreadsheet stores), after the 1904 shift. Mon 9:00 against Mon 17:00 is a change; the same moment in a 1900 file and a 1904 file is not. The stored value is still shown as the file stores it.
- 14.45 In an ODS file, a cell that holds a value and has no style of its own takes the default cell style its row or its column names (table:default-cell-style-name), so a whole-column or whole-row format, and a change to it, is read. An empty cell never becomes a cell this way, so a formatted column does not turn a million empty cells into cells.
- 14.46 A repeated row or cell that holds a value or a format counts as its cells times its repeats. The 822-byte repeat bomb of A.8 (1,073,741,824 cells) is refused with the cell message and nothing kept; the same shape with empty cells is read.
- 14.47 An ODS file has no category property: title, subject, author, keywords and description are read, as for ODT.
- 14.48 In an ODS file, an empty cell that has only a format counts as a cell only inside the sheet's data area: the rectangle from A1 to the last row and the last column that hold a value. Formatted empty cells beyond it are dropped, like the trailing empty run, so a sheet coloured as a whole is read. A format on empty cells outside the data area is not shown, and a Known limits line will say so (Part I).
- 14.49 In an XLS file, a font is compared by what it is, not by its number: a font property whose value equals the workbook's default font (font 0) is not written, whatever index the XF names. Two files that store the same default font under different numbers give the same cells.
- 14.50 An XLS file's document properties are read from the same summary-information stream(s), with the same code, as the DOC reader reads them; no other stream than those and Workbook is ever taken out.
- 14.51 A workbook saved by Excel 95 or older (a BIFF5 or older BOF, or a stream named Book) is refused with: "This XLS file was saved by Excel 95 or older, which DiffDoc doesn't read. Save it again as a newer XLS or XLSX and try again."
- 14.52 14.49's rule holds for all three readers alike: in XLSX, XLS and ODS a format property is written only when it differs from the workbook's own default (the look of a cell that nothing styles), so two cells that look the same give the same format, whatever style or font record they name. 14.45 stays: a row or column default that differs from the workbook's default is still shown on the cells that hold a value.
- 14.53 An empty cell whose format sets nothing after 14.49 and 14.52 is not a cell, as everywhere else (so FormulaEvalTestData.xls keeps 4,694 cells).
- 14.54 In XLS, the font a cell is compared with is the font of the default cell XF (the first XF that is a cell XF), as 14.52 says, and not font 0; 14.49's "font 0" means that font. XLS and XLSX use the same default.
- 14.55 When an XLS sheet names the same cell twice, the model holds one cell at that place: the last value written (with its formula) and the last format written. An empty record never removes a value.
- 14.56 Each workbook keeps its own default look beside its cells, and a cell says also what it turns off in that default, so Part G compares what two cells really look like and not only how each differs from its own file's default. "General" is the same as no number format, and "not bold" and "not italic" are the same as not set, unless the default is bold or italic. How a changed default is shown is decided in Part G.
- 14.57 In an XLSX, a theme colour and an indexed colour are read as the real colour, "#RRGGBB", with the tint applied. For this the reader also opens the workbook's theme part, for its colours only.
- 14.58 "Automatic" (no colour written) and black (#000000) are the same colour for a text and for a border, because they look the same. A fill is not changed by this: no fill is not black.
- 14.59 14.55 holds for an XLSX too: one cell at one place, the last value written (with its formula) and the last format written, and an empty record never removes a value.
- 14.60 An ODS cell style is resolved as LibreOffice shows it: a style that names no parent, or one that is not there, stands on "Default", and the family's default style gives only its font name and its size.
- 14.61 The extra theme colours of an XLS (the XFEXT records) are not read, as LibreOffice does not read them; a Known limits line will say so (Part I). A format that only a row or a column of an XLS or an XLSX names, on an empty cell the file does not write, is not shown either (14.45), and a Known limits line will say so too (Part I).
- 14.62 In an XLSX, a cell that shares its formula with another cell keeps its own full formula: the shared text with its relative references moved to the cell, as Excel and LibreOffice show it. Nothing is calculated.
- 14.63 An XLS formula is read as text, as Excel shows it ("SUM(A1:A5)"), with the names of its sheets and of its defined names and with the values of its arrays. This replaces the part of 14.5 that compares an XLS formula as its tokens. Nothing is calculated.
- 14.64 Two number format codes that show every value the same way are the same number format. The built-in codes and a code with no locale tag are read in their English (United States) form, so the built-in formats 14 and 22 are "m/d/yyyy" and "m/d/yyyy h:mm", as Excel and LibreOffice show them. Any two codes that can show one value differently stay different.
- 14.65 The border of a merged range is read as LibreOffice shows it: its left and top sides from its top-left cell, its right side from its top-right cell and its bottom side from its bottom-left cell.
- 14.66 An ODS cell whose styles name no font size is 10 pt, as LibreOffice shows it. An ODS value cell with no style of its own, whose row and column both name a default cell style, takes the two together, as LibreOffice shows them.
- 14.67 The number format an ODS formula borrows from the cells it uses, and the look a program gives to the output of a pivot table, are not read; a Known limits line will say so for each (Part I).
- 14.68 14.39 is changed: the check that runs before a commit on the owner's computer runs the typecheck, the engine and script tests and the answer key, and no web test. GitHub's Check runs everything on every push, and nothing is merged until it is green.
- 14.69 A formula that uses another workbook is read with that workbook's file name, as Excel shows it ("[Budget2026.xlsx]Sheet1!A1"), so a changed link is a change of the formula. The folder is not read, and a Known limits line will say so (Part I). The linked file is never opened.
- 14.70 14.66's last sentence is corrected: when the row and the column both name a default cell style, LibreOffice shows the row's style alone, and so does DiffDoc.
- 14.71 A date in an ODS that names no date format is read with no number format, although LibreOffice shows it in a format of its own; the date itself is compared as always. A Known limits line will say so (Part I).
- 14.72 The time-bound test "two files of 100,000 elements are compared in a sane time" (svg.test.ts) is left out of the check that runs before a commit on the owner's computer. GitHub's Check still runs it on every push. The test and its bound do not change.
- 14.73 A formula of an XLS that cannot be read with certainty is compared by the codes the file stores, and a Known limits line will say so (Part I).
- 14.74 A CSV or a TSV has no sheet, so the place of a change names none: "Cell B7", "Row 12", "Column C".
- 14.75 When the first line of a CSV or a TSV is "sep=" and one character, it is an instruction and not data, as in Excel: that character is the separator, and row 1 is the line after it.
- 14.76 When a CSV or a TSV has no "sep=" line, its separator is chosen from its first 100 lines that are not blank, not from the first one alone, so a title or a comment above the table does not decide it.
- 14.77 The copy of a linked workbook's sheet that LibreOffice keeps hidden inside an ODS is not read, because LibreOffice never shows it as a sheet. The formula that uses the link and its result are compared as always.
- 14.78 A whole row, column or sheet that is added, removed or moved is one change with a label of its own: "Row added", "Row removed", "Row moved", "Column added", "Column removed", "Column moved", "Sheet added", "Sheet removed", "Sheet moved". Each counts as 1. This replaces 14.34, and the part of 14.3 that reports a column or a sheet as a group of cells.
- 14.79 A sheet whose tab got another name is "Sheet renamed", and a sheet that stands at another place among the tabs is "Sheet moved", one change each. The cells inside are still compared.
- 14.80 Changes of one kind that touch many cells at once are one line in the change list that can be opened, for example "Cell changed · 300 places": the results one edit recalculated, the same formatting given to many cells, the rows a sort moved. Every change is still there and still counted.
- 14.81 A change of the whole file's standard look (its default font, for example) is one "Formatting changed" for the whole file. A cell that changed in another way still gets its own.
- 14.82 A change shows a date as a date ("2026-12-24", with the time only when there is one) and not as the number the file stores. This replaces the last sentence of 14.43 and of 14.44.
- 14.83 A change of a cell's border or alignment alone is a "Formatting changed" too, Minor, and hidden by "Ignore formatting". The names of 14.40 grow by "border" and "alignment".
- 14.84 Two numbers are the same when they are the same at 15 digits, as in Excel. A number and the same characters stored as a text are different, and the change says which one is the text.
- 14.85 A value typed in a column that was empty is "Cell added". "Column added" is for a real new column: one put between others, or one with a heading and values, or one at least half full. The same for removed.

Each answer as section 12 recommends it, copied and not reworded:

- 14.1: **Option A (recommended): the three cell labels only, "Cell added", "Cell removed", "Cell changed"**, and the existing "Table row added / removed / moved" reused for rows. Cost: the smallest change to the catalogue; a row insert reads as a table row, and columns and sheets need their own answer (14.3).
- 14.2: **Option A (recommended): `SheetModel`**, with `Workbook`, `Sheet`, `SheetCell` and `CellFormat` as its parts, in `packages/engine/src/model/sheet.ts`. Cost: one new file; the name says what it is.
- 14.3: **Option A (recommended): three labels ("Cell added", "Cell removed", "Cell changed"), one new location form (a cell), and one new content type "Cell"**, with rows, columns and sheets reported through the same three labels (a row insert is a run of Cell added cards in one group, a column insert the same down a column, a new sheet a group under its own sheet name). Cost: the smallest change; a row insert shows as one grouped line with a count, as the repeated-swap group does today.
- 14.4: **Option A (recommended): `Sheet "Sales", cell B7`**, and `Sheet "Sales", row 12`, `Sheet "Sales", column C`, `Sheet "Sales"` for a sheet's own change. Cost: one new location kind with a sheet name and an A1 reference; it matches the SPEC's own written forms ("Table 2, row 5").
- 14.5: **Option A (recommended): one card, "Cell changed"**, whose detail names the old and the new formula when the formula differs and the old and the new value when the value differs; a cell whose formula and value both changed is still one card. Cost: no new label; the card must show both parts clearly. And a sub-question: how a formula is compared. **Recommended: as the tokens the file stores** (XLSX and ODS store the formula as text, so the text is compared after the file's own normalisation; an XLS stores tokens, which are compared as they are). Cost: a formula written another way (absolute against relative references) may read as a change; the alternative, a formula renderer for BIFF tokens, is a large piece of code.
- 14.6: **Option A (recommended): it is a change**, reported as "Cell changed" with the detail saying the formula is the same and the stored value differs. Cost: a file recalculated by another program shows changes the user may not expect; the Known limits line of 14.26 says so.
- 14.7: **Option A (recommended): compare the rows by position inside that gap, and say so in a Known limits line.** Cost: a row inserted in such a sheet shows as every cell below it changing (measured: 500,050 changed cells for one inserted row).
- 14.8: **Option A (recommended): the two endings join the spreadsheet formats; nothing leaves the Text & Code family** (neither ending is in `codeFormats.ts` today, measured). Cost: none beyond the reader.
- 14.9: **Option A (recommended): the first row is row 1 and is never special**; a card's column name comes from the first row only when both files have one, as `columnNames` does for a table. Cost: a file whose header was renamed shows a "Cell changed" in row 1 like any other row.
- 14.10: **Option A (recommended): UTF-8 as today, plus the byte order marks that name another encoding (UTF-16LE, UTF-16BE); no guessing.** Cost: a Windows-1252 file without a mark shows replacement characters (measured: 4 in a 33-byte file), which the Known limits line already covers for text files.
- 14.11: **Option A (recommended): each format with its own**: XLSX with XLSX, XLS with XLS, ODS with ODS, CSV with CSV, TSV with TSV, as Stage 13 decided for ODT, RTF and DOC (13.1). Cost: a CSV and a TSV of the same table cannot be compared. And a sub-question: does the **ending** or the **bytes** decide the format? **Recommended: the ending decides the format (as Stage 13's 13.24 decided) and the bytes decide the delimiter**, so a tab-separated file named `.csv` is a CSV read with a tab delimiter (measured on a real file).
- 14.12: **Option A (recommended): one sentence per format, as for ODT, RTF and DOC**: "This XLSX file is password-protected, so DiffDoc can't open it. Remove the password and try again." The XLSX check is the `EncryptedPackage` stream the `.docx` check already uses; the XLS check is a `FILEPASS` record read before any cell. Cost: five sentences (or one with the format's name filled in).
- 14.13: **Option A (recommended): still refused as unsupported**, because the ROADMAP names five formats and `.xlsb` cannot be read by our reader. Cost: a user with a `.xlsm` file is refused, although the reader could read it.
- 14.14: **Option A (recommended): pictures in sheets are not compared in this stage**, and a Known limits line says so, as for the things a DOC file leaves out (13.23). Cost: a changed picture in a sheet is not reported.
- 14.15: **Option A (recommended): a chain may end in the file's last, partial sector and nowhere else**, and a test proves it on the real file. Cost: one narrow exception in the walk, and a test that the exception cannot be used to loop.
- 14.16: **Option A (recommended): no new dependency.** Four readers of our own code on `fflate`, `saxes`, `cfb` 1.2.2 and `TextDecoder`. Cost: the most code to write and test; measured 1 to 5 seconds for a million cells and no new bytes in the built site.
- 14.17: **Option A (recommended): 1,000,000 cells in one sheet and 1,000,000 cells in one file.** Measured: 1,000,000 cells read in 5.4 s with 268 MB; 5,000,000 cells take 24.9 s and 943 MB, at the 1 GB line.
- 14.18: **Option A (recommended): 200 sheets.** Measured: 500 sheets read in 233 ms and 127 MB; the zip limit of 2,000 entries already bounds the parts.
- 14.19: **Option A (recommended): the entries of the shared-string table count towards the cell limit of 14.17.** Cost: a file with a big table and few cells is refused when the table alone is over the limit.
- 14.20: **Option A (recommended): the four document views, with Side by Side and Redline drawn as grids** (the old sheet beside the new sheet, changed cells marked as the mockup marks changed words), Text View as one line per row, Raw Changes as today, and a sheet picker above the grid when the workbook has more than one sheet. Cost: a new grid component and a window for big sheets. And a sub-question: what is shown when a sheet is bigger than the screen can hold? **Recommended: the same window the document views use for a big result** (`LIMITS.windowRows` = 3,000 rows, drawn around the screen).
- 14.21: **Option A (recommended): a fifth card, "Spreadsheets", whose line reads "XLSX XLS ODS CSV TSV"**, shown only when the readers are built. Cost: changes a locked decision and the row's layout (four cards become five on a phone).
- 14.22: **Option A (recommended):** "It compares PDF, Word (DOCX and DOC), ODT and RTF files, spreadsheets (XLSX, XLS, ODS, CSV and TSV), text and code files, images (PNG, JPG, WEBP) and SVG files."
- 14.23: **Option A (recommended):** "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two spreadsheets, two text or code files, two images, or two SVG files."
- 14.24: **Option A (recommended):** "It compares PDF and Word (DOCX and DOC) files, ODT and RTF files, spreadsheets (XLSX, XLS, ODS, CSV and TSV), text and code files (plain text, Markdown, and many kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files."
- 14.25: **Option A (recommended):** "This spreadsheet has 1,200,000 cells. DiffDoc compares spreadsheets up to 1,000,000 cells."
- 14.26: Options: **A (recommended): the group with the lines above**, worded as the owner approves; B: the lines joined to the existing "Files and sizes" group; C: no new lines (the group is not added), at the cost of the site not saying what it leaves out.
- 14.27: **Option A (recommended): they apply to text cells only**, as they do to text everywhere else; a number, a date, a boolean, an error or a formula is never hidden by them. Cost: none; it is the existing rule.
- 14.28: **Option A (recommended): no switch of its own.** "Ignore formatting" already hides a change that is only a number format. Cost: none.
- 14.29: **Option A (recommended): the list of section 11.1 as it is**, with the three pairs that need an answer (a recalculated cached value, a CSV against a TSV, a sheet's order in the file) made only after 14.6, 14.11 and 14.13 are answered.
- 14.30: **Option A (recommended): commit a handful of them as pairs** (for example the fake zip `deep-data.xlsx` as a safety pair and the partial-sector workbook as a leave-alone pair), after their licences are checked and recorded in `answer-key/CREDITS.md`. Cost: a licence check per file, and files that are not reproducible by the generator.
- 14.31: **Option A (recommended): the owner installs LibreOffice himself and the four "real producer" pairs of section 11.2 are made and committed as files**; nothing in the repository calls it. Cost: the owner's time.
- 14.32: **Option A (recommended): the change list and the changed cells, as the exports do for text today**: the HTML export draws the changed cells as a small table, the PNG draws the changed places side by side, the PDF report lists every change with its location and values, and no export draws a whole grid. Cost: the least work and the same shape as the other formats.

---

## 2. What exists today, checked in the code (2026-12-16)

### 2.1 How a document is taken in, read and compared

| Step | What it does | Where |
| --- | --- | --- |
| The one entry point | `compareFiles(oldFile, newFile, options, hooks)` | `packages/engine/src/compare.ts:456` |
| The front desk | the size check first, then the type from the bytes, then the pairing | `packages/engine/src/intake/intake.ts:151`, `:285`, `:340` |
| The type from the bytes | the signature of each binary format, then the ending for text; a zip is told apart from its file list at the end | `packages/engine/src/intake/detect.ts:78`; `packages/engine/src/intake/zip.ts:33`, `:123` |
| The endings a name may carry | `EXTENSIONS`, one list per format; the code family has its own table | `packages/engine/src/intake/intake.ts:37`-`:41`; `packages/engine/src/intake/codeFormats.ts` |
| The pairing | `canPair`: raster with raster, otherwise the same format; the Text & Code rule is applied before it | `packages/engine/src/intake/intake.ts:61`, `:348` |
| The formats the model knows | `DOCUMENT_FORMATS = ['pdf', 'docx', 'txt', 'md', 'code', 'odt', 'rtf', 'doc']`, `RASTER_FORMATS`, `'svg'` | `packages/engine/src/model/file.ts:8`-`:14` |
| The readers of a document | `DOCUMENT_READERS` | `packages/engine/src/compare.ts:376`-`:388` |
| The package (the zip) | `openPackage`: the file list first, the three zip limits before anything is unpacked, fflate's synchronous streaming `Inflate`, 4,096 packed bytes at a time, every unpacked byte counted | `packages/engine/src/readers/docx/package.ts:44`, `:27`, `:50`-`:56`, `:91` |
| One XML part | unpacked straight into `saxes` through a streaming `TextDecoder`; no part is ever held as one string | `packages/engine/src/readers/docx/xml.ts:22`; `packages/engine/src/readers/xml.ts:50` |
| The XML safety rules | a DOCTYPE is refused as unsafe, nesting over `LIMITS.xmlMaxDepth` (256) is refused as unsafe, XML that is not well-formed is damaged | `packages/engine/src/readers/xml.ts:53`-`:62` |
| Open Packaging | `relationships(pkg, part)`: the part's `_rels` file, each target resolved, and a link outside the file (`TargetMode External`) kept as text and never opened | `packages/engine/src/readers/docx/opc.ts:45`-`:67` |
| The container of a Word 97-2003 file | our own bounds on the raw bytes (`inspectContainer`), then `cfb` 1.2.2; only the streams the reader names are taken out | `packages/engine/src/intake/cfb.ts:111`; `packages/engine/src/readers/doc/container.ts:71` |
| The comparers | `compareDocuments` and the comparers under `packages/engine/src/compare/` work on the shared language only | `packages/engine/src/compare.ts:532` |
| The alignment | `align(a, b, signal)`: the longest run of equal keys in order, with the common start taken first and the table kept in blocks of rows | `packages/engine/src/compare/align.ts:71` |
| The rows of a table | `compareTableRows`: rows matched exactly are anchors, the rest fall in gaps; in a gap two rows are the same row edited when at least half the cells agree | `packages/engine/src/compare/tables.ts:80`-`:196` |
| The views | `buildDocumentView` (TXT, Markdown, code) and `buildWordView` (Word, ODT, RTF, DOC, PDF) | `packages/engine/src/view/document.ts`, `packages/engine/src/view/word.ts`; `packages/engine/src/worker/handler.ts:90`-`:97` |

### 2.2 The shared language a spreadsheet would have to grow

Every label DiffDoc can write is a key of `CATALOGUE`, and each key fixes the change type, the
content types it may carry and the location forms it may use
(`packages/engine/src/model/catalogue.ts:37`-`:114`). The card type is built from that table, so a
label that is not there, a wrong content type or a wrong location form does not compile
(`packages/engine/src/model/change.ts:113`-`:124`).

- **Labels today** (54 keys, counted by running `Object.keys(CATALOGUE)`): Paragraph, Heading, List item, Line (the Stage 12 family), Text
  changed, Formatting changed, Style changed, Table and Table row (added, removed, changed, moved),
  Image (added, removed, changed, moved, resized), Page (added, removed, moved, layout changed),
  Header and Footer (added, removed, changed), Document property changed, Area (added, removed,
  changed), Image shifted, scaled, rotated, Dimensions changed, Resolution changed, Format changed,
  Metadata changed, Element (added, removed, changed, moved).
- **Content types today** (7): `Text`, `Formatting`, `Image`, `Table`, `Page`, `Metadata`,
  `SVG element` (`packages/engine/src/model/catalogue.ts:14`).
- **Location forms today** (11): `page`, `line`, `underHeading`, `startOfDocument`, `header`,
  `footer`, `tableRow`, `area`, `svgElement`, `wholeFile`, `section`
  (`packages/engine/src/model/catalogue.ts:18`-`:20`), written by `formatLocation`
  (`packages/engine/src/model/location.ts:57`).
- **The rules the project keeps**: `CLAUDE.md` says "never add a label, field or location form the
  spec does not describe", and SPEC section 3 says "Nothing outside this list gets reported".
  **So every new label, content type and location form in section 3 is a question for the owner.**

### 2.3 What the front desk answers today for the five formats (measured)

`node /tmp/s14-probe/probe-frontdesk.mjs`, run against the repository's own `intake.ts` and
`detect.ts`; the raw output is in appendix A.2 and in `review-shots/s14-plan/frontdesk-output.txt`.

```
=== detectFormat (the bytes and the name) ===
csv (iris.csv, 3858 bytes) -> 2.55 ms          {"supported":false}
tsv (08_gap-every-five-years.tsv, 81932 bytes) -> 0.09 ms   {"supported":false}
xlsx (SampleSS.xlsx, 9112 bytes) -> 1.40 ms     {"supported":false}
xls (Simple.xls, 13824 bytes) -> 0.06 ms       {"supported":false}
ods (SampleSS.ods, 20391 bytes) -> 0.21 ms     {"supported":false}
xlsm (SimpleMacro.xlsm, 13796 bytes) -> 0.08 ms  {"supported":false}

=== checkFiles (the pair) ===
csv + csv   -> old: DiffDoc doesn't support .csv files. It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.
tsv + tsv   -> old: DiffDoc doesn't support .tsv files. ...
xlsx + xlsx -> old: DiffDoc doesn't support .xlsx files. ...
xls + xls   -> old: DiffDoc doesn't support .xls files. ...
ods + ods   -> old: DiffDoc doesn't support .ods files. ...
xlsm + xlsm -> old: DiffDoc doesn't support .xlsm files. ...

=== the same bytes under other names ===
csv bytes named .txt  -> accepted as txt
csv bytes named .py   -> accepted as code
xls bytes named .doc  -> old: This file is damaged and couldn't be opened.
ods bytes named .odt  -> old: This file is damaged and couldn't be opened.
xlsx bytes named .csv -> old: DiffDoc doesn't support .csv files. ...
xlsx bytes with no ending -> old: DiffDoc doesn't support this kind of file. ...
xls bytes with no ending  -> old: DiffDoc doesn't support this kind of file. ...
```

**So today all five formats are refused as unsupported**, and a CSV renamed `.txt` or `.py` is read
by the TXT reader or the line reader as text. The Stage 13 rule (13.24 and 13.26) is already at
work for the neighbours: a `.doc` name on XLS bytes and an `.odt` name on ODS bytes are answered
"damaged".

### 2.4 What the site does with a document result

| What | Where |
| --- | --- |
| The tabs of a document result: Side by Side, Redline, Text View, Raw Changes | `apps/web/src/Result.tsx:63`-`:64`, `:1089` |
| The Ignore row per format | `apps/web/src/Result.tsx:226`-`:236` |
| The four cards of the home screen; the Documents card's line reads "PDF DOCX ODT RTF DOC" | `apps/web/src/Home.tsx:110`-`:115` |
| The four exports, all drawn from one export model | `apps/web/src/export/model.ts`, `html.ts`, `pngLayout.ts`, `pdfReport.ts`, `json.ts` |
| Text View: one column of plain wording, a table row is one line of cells joined by `CELL_SEPARATOR` | `apps/web/src/TextView.tsx`, `apps/web/src/cardText.ts` |
| The release check's allow-list of the four forbidden patterns in the built site | `scripts/check-release.mjs` (SPEC decision 208 (h)) |

### 2.5 The limits and the Known limits

`packages/engine/src/model/limits.ts` holds every limit in one place: `anyFileBytes` 50,000,000;
`documentPages` 300; `zipEntries` 2,000; `zipUnpackedBytes` 200,000,000; `zipCompressionRatio`
100 once past `zipRatioAfterBytes` 20,000,000; `xmlMaxDepth` 256; `rtfMaxDepth` 256; `cfbEntries`
2,000; `textBytes` 2,000,000; `mdBytes` and `codeBytes` 1,000,000; `longLineChars` 1,000;
`windowRows` 3,000; `svgBytes` 10,000,000; `svgMaxElements` 100,000. The site's Known limits are
**26 lines in four groups** (Scanned pages 15, Pictures 3, Files and sizes 4, Word 4), measured by
running `MESSAGES.knownLimitGroups` (appendix A.2). **No limit in this plan is added to that file;
the numbers in section 8 are questions.**

---

## 3. What a spreadsheet change IS

### 3.1 The shape of a spreadsheet in the shared language

Today the shared language has `DocumentModel` (a story of blocks, headers, footers, pages), an
`ImageModel` and an `SvgModel` (`packages/engine/src/model/document.ts:155`,
`packages/engine/src/model/picture.ts`). A spreadsheet needs a model of its own, and this plan
proposes its shape (the names are the plan's; the owner approves or changes them in question 14.2):

- a **workbook**: the file's properties, its sheets in file order, and the file details;
- a **sheet**: its name, its position, its used range (the smallest rectangle that holds a cell
  that is not empty), and its cells;
- a **cell**: its row and column (1-based), its **value** (the text a user sees, the number, the
  boolean, the error or the date as stored), its **formula** as written (text or tokens, never
  evaluated), and its **format** (number format, bold, italic, font, size, colour, fill, border,
  alignment), each read from the file's own style tables.

**A cell that is empty and has no format is not a cell**: the used range is what the file really
holds, so a sheet that only grew at the bottom does not report a million empty rows.

### 3.2 The cards a spreadsheet comparison would write

Each row says what the change is, which label it would carry, which content type and location form
it needs, and whether that exists today. **Every "new" is a question in section 12; none is
decided here.**

| The change | Label today? | Content type | Location form | New? |
| --- | --- | --- | --- | --- |
| A cell that was empty now holds something | none | Text (a text cell), or a new type | a cell | **new label** "Cell added" + **new location** |
| A cell that held something is now empty | none | as above | a cell | **new label** "Cell removed" + **new location** |
| A cell's value changed | "Text changed" exists, but it is a paragraph's words; "Table row changed" names the cells of a row | Text, or a new type | a cell | **new label** "Cell changed" + **new location** |
| A cell's formula changed (same or different value) | none | Text, or a new type | a cell | **new label** "Formula changed", or a detail on "Cell changed" (question 14.5) |
| A cell's format changed (bold, colour, number format, border, alignment) | "Formatting changed" exists (properties: bold, italic, underline, font, size, colour) | Formatting | a cell | **new location**; the label can be reused; the property list would grow (number format, fill, border, alignment) |
| A row was inserted | "Table row added" exists (content type Table, location "Table 2, row 5") | Table, or a new type | a sheet and a row | **new location** at least; a new label "Row added" is cleaner |
| A row was deleted | "Table row removed" exists | as above | as above | as above |
| A row moved to another place | "Table row moved" exists | as above | as above | as above |
| A column was inserted, deleted or moved | **none** | Table, or a new type | a sheet and a column | **new labels** "Column added", "Column removed", "Column moved" + **new location** |
| A sheet was added or removed | **none** (a page is the nearest, but a sheet is not a page) | a new type, or Page | a sheet | **new labels** "Sheet added", "Sheet removed" + **new location** |
| A sheet was renamed | **none** | as above | a sheet | **new label** "Sheet renamed" |
| A sheet moved to another position | **none** | as above | a sheet | **new label** "Sheet moved" |
| The workbook's title, author, subject changed | "Document property changed" exists | Metadata | Whole file | reuse as it is |
| A picture inside a sheet changed | "Image added / removed / changed / moved / resized" exist | Image | a cell or a sheet | reuse, with a **new location**; whether pictures in sheets are compared at all is question 14.14 |

**Counted plainly: a cell-by-cell comparison needs at least 3 new labels (Cell added, Cell removed,
Cell changed), 10 more for rows, columns and sheets (Row added, removed, moved; Column added,
removed, moved; Sheet added, removed, renamed, moved), and 1 to 4 new location forms (cell, sheet,
row, column).** The smallest change to the shared language that still answers the ROADMAP's
sentence ("the cells that changed, where they are, what they held and what they hold now") is **3
new labels and 1 new location form**; that is option A of question 14.3.

### 3.3 The location of a cell, a row, a column and a sheet

The SPEC writes every location in words: "Page 4", "Table 2, row 5", "Area 3 · top right",
`g#logo › path (2nd)` (SPEC section 5; `packages/engine/src/model/location.ts:57`). A spreadsheet
has four places a change can sit, and the plan proposes these written forms (question 14.4):

| Place | Proposed written form (the plan's own, to be approved) | The alternative a spreadsheet user knows |
| --- | --- | --- |
| A cell | `Sheet "Sales", cell B7` | `Sales!B7` |
| A row | `Sheet "Sales", row 12` | `Sales!12` |
| A column | `Sheet "Sales", column C` | `Sales!C` |
| A sheet | `Sheet "Sales"` (a sheet's own change) | `Sales` |
| The whole file | `Whole file` (exists today) | |

A sheet's **name** is what a user sees in the tab, so the name is the location; when two sheets of
one file have the same name (a file can hold them), the second gets its position as well: `Sheet
"Sales" (2nd)`. The cell's address is the A1 form (column letters, row number), which every
spreadsheet program writes the same way.

### 3.4 What a card shows

SPEC section 4 fixes the fields of every card: type, label, location, content type, old value, new
value, significance, group and markers. For a cell change the plan proposes:

- **Old value and new value**: what the cell held and what it holds, as the user sees it (the
  number as stored, the text, the date, the error).
- **Detail**: the formula, when the cell has one (old and new, as written), and the number format
  when it differs.
- **Significance**: Major, except a change that is only spacing, capitals or punctuation inside a
  text cell (Minor, as the text comparer decides today).
- **Group**: the cards of one row or one column insert share a group, so the list shows one line
  with a count, as the repeated-swap group does (SPEC section 4, `compare/repeated.ts`).

### 3.5 What is NOT compared (the plan's proposal; each line is a Known limits line, question 14.26)

Charts and chart data, pivot tables and their caches, conditional formatting, data validation,
comments and notes, merged cells (a merged cell is read as one cell in its top-left corner), hidden
rows and columns (read as ordinary rows and columns, not hidden), print areas and page setup, sheet
protection and workbook protection, defined names, macros, embedded objects, ActiveX and form
controls, and external links (the formula text is read and the outside file is never opened).
**Whether a formula's stored value that differs between the two files is a change is question
14.6**, and the plan's recommendation there is that it is one.

---

## 4. How a row or column insert is told apart from many cell changes

### 4.1 The problem, measured

A sheet of 50,000 rows and 20 columns with **one row inserted in the middle**: comparing cell by
cell by position reports **every cell below the insert as changed** (measured: 500,050 changed
cells for one inserted row, `probe-compare-cost.mjs`). That is the false-alarm the accuracy promise
cannot allow. The same problem holds for a column insert.

### 4.2 The algorithm, in plain words

1. **The used range.** Each sheet's cells are read into rows and columns inside the smallest
   rectangle that holds a cell that is not empty. Nothing outside it exists.
2. **Row keys.** Every row gets a key: its cells' values joined with a separator that cannot occur
   in a value (the comparer's own key is `cells.join('\u0000')`,
   `packages/engine/src/compare/tables.ts:90`). A row's key is what "the same row" means.
3. **Anchors.** A row is an anchor when its key occurs **exactly once in the old sheet and exactly
   once in the new sheet**. The anchors are then kept in the order they appear on both sides (the
   longest increasing run of new positions, by old position). Everything between two anchors is a
   **gap**: the old rows and the new rows that no anchor pairs.
4. **Inside a gap.** When the gap is small (the plan proposes **the product of its two sides at
   most 400,000**, a budget 200 rows a side stays well under), the gap is lined up with the
   engine's own `align` (`packages/engine/src/compare/align.ts:71`), which is exact. When a gap is
   bigger, the rows are paired by position and the cells compared, and the rows left over on one
   side are a Row added or a Row removed. A gap that big means the two sheets share no unique row
   there (rows repeat, or the sheet was sorted another way), and question 14.7 asks what to do
   then.
5. **A row that moved.** An old row whose key is found in another gap is a Row moved, with both
   places linked, never an add plus a remove (locked decision 1).
6. **Columns.** The same steps run once per sheet on **column keys** (a column's values down the
   paired rows), so a column insert is one Column added and not 10,000 cell changes.
7. **Cells.** For every paired row and paired column, the two cells are compared: a difference is
   one Cell changed (or Cell added / Cell removed when one side is empty).

### 4.3 The measured cost on big sheets

All measured in Node 22.23.2 on this machine (`probe-align.mjs`, `probe-align2.mjs`,
`probe-compare-cost.mjs`; raw output in appendix A.7 and in `review-shots/s14-plan/`).

| What was measured | Rows × columns | Time | Memory (peak RSS) |
| --- | --- | --- | --- |
| The engine's `align` on row keys, one row inserted at the top | 100,000 × 20 | **262 ms** | 262 MB |
| The engine's `align`, one row inserted in the middle | 100,000 × 20 | **142 ms** | 291 MB |
| The anchor alignment, one row inserted at the top | 100,000 × 20 | **379 ms** | 252 MB |
| The anchor alignment, one row inserted in the middle | 50,000 × 20 | **216 ms** | 158 MB |
| The engine's `align`, **all rows in the opposite order** | 20,000 × 20 | **2,392 ms** | 345 MB |
| The anchor alignment, all rows in the opposite order | 20,000 × 20 | **48 ms**, 1 anchor | 304 MB |
| The engine's `align`, rows that repeat (97 distinct keys) | 20,000 × 20 | **5,494 ms** | 179 MB |
| The engine's `align`, rows that repeat (97 distinct keys) | 50,000 × 20 | **61,858 ms** | 334 MB |
| The anchor alignment, rows that repeat | 50,000 × 20 | **67 ms, 0 anchors** (one gap of 50,001 rows) | 334 MB |
| The whole comparison (keys, anchors, cell pass), rows all different | 50,000 × 20 (1,000,000 cells) | **1,055 ms** (build 572, keys 164, align 148, cells 171) | 199 MB |
| The whole comparison, rows all different | 250,000 × 20 (5,000,000 cells) | **6,841 ms** | 584 MB |

**What the numbers say.**

- A sheet whose rows are all different (an id column, as most real sheets have) is cheap: a
  million cells compare in about a second and 200 MB, and the engine's own `align` is fast enough
  for it (the inserted row is filtered out before the table is built, which is why 100,000 rows
  take 262 ms and not minutes).
- The engine's `align` is **O(n × m)** when every key is shared but the order is not: 20,000 rows
  in the opposite order took 2.4 s, and 50,000 rows whose keys repeat took **62 s**. The anchor
  alignment answers the same two cases in 48 ms and 67 ms, because it never builds the table.
- The anchor alignment has a weak spot of its own: when no row is unique (rows repeat), it finds
  no anchor, and the whole sheet becomes one gap. Pairing by position then reports a row insert as
  every cell below it changing (measured: 500,050 changed cells). **That case is question 14.7.**

### 4.4 The bound this plan proposes

The engine's `align` inside a gap is exact but quadratic, so the plan proposes a **budget**: a gap
is lined up exactly only when `old rows × new rows` is at most **400,000** (20,000 × 20, which
measured 2.4 s in the worst order; a gap of 632 × 632 is the same size and is reached in
milliseconds). Above the budget the positional fallback is used and the result says so in one
Known limits line (question 14.7). The cancel signal is checked between rows, as `align` already
does (`packages/engine/src/compare/align.ts:101`).

---

## 5. CSV and TSV

### 5.1 Where they are today, and what moves

Measured (appendix A.2): `.csv` and `.tsv` are **not** in `codeFormats.ts` (a search of the file
finds neither word), the front desk refuses both with "DiffDoc doesn't support .csv files. …", and
a CSV renamed `.txt` or `.py` is read as text. **So nothing moves out of the Text & Code family:
the two endings are added to the spreadsheet formats instead** (question 14.8).

### 5.2 The delimiter

The plan proposes: **the bytes decide the delimiter, and the ending is the default when the bytes
are ambiguous.** A guess counts the delimiter characters (`,` `;` tab `|`) outside quotes on the
first line that is not empty and takes the one that splits it into the most fields; when the count
is zero for all four, a `.tsv` name means tab and anything else means comma.

Measured on real files (`probe-csv.mjs`, appendix A.6):

| File | Bytes | Ending | Guessed | Rows × cells read by our own parser |
| --- | --- | --- | --- | --- |
| `iris.csv` | 3,858 | `.csv` | comma | 151 × 755 |
| `2014_apple_stock.csv` | 5,488 | `.csv` | comma | 241 × 482 |
| `08_gap-every-five-years.tsv` | 81,932 | `.tsv` | tab | 1,705 × 10,230 |
| `fdo48621_broken_quotes.csv` (LibreOffice's own test file for broken quotes) | 3,971 | `.csv` | comma | 74 × 386 |
| `testTdf82254-csv-bom.csv` (**tab-separated, with a UTF-8 byte order mark**) | 63 | `.csv` | **tab** | 3 × 9 |
| `numberformat.csv` (a quoted field with a comma inside) | 97 | `.csv` | comma | 3 × 7 |
| `tdf150452.csv` (one column) | 31,992 | `.csv` | comma | 3,999 × 3,999 |

The last-but-two row is the reason the bytes must decide: a real file named `.csv` that is
tab-separated.

### 5.3 Quoting, line endings and the header row

- **Quoting**: the RFC 4180 rules: a field may be wrapped in double quotes, a quote inside a
  quoted field is written twice, and a quoted field may hold the delimiter and a line break. A file
  that breaks the rules is read leniently: **measured on LibreOffice's broken-quotes file, our own
  parser reads 74 rows and 386 cells; `csv-parse` refuses the file ("Invalid Closing Quote"); and
  `papaparse` reads 69 rows and reports 49 errors.** Lenient is what a comparison needs: a file a
  spreadsheet program opens must not be refused.
- **Line endings**: CRLF, LF and CR are one line break, as the TXT reader already decides
  (`packages/engine/src/readers/txt/read.ts:12`-`:14`).
- **A header row**: a CSV has no mark that says the first row is a header. The plan proposes that
  **the first row is row 1 and is never treated specially** (question 14.9); the column names shown
  on a card come from the first row only when the comparison is of two files that both have one,
  exactly as `columnNames` does for a table today (`packages/engine/src/compare/tables.ts:62`).

### 5.4 Encodings

The TXT reader's `decodeText` reads **UTF-8 only**, drops a byte order mark and turns CRLF and CR
into LF (`packages/engine/src/readers/txt/read.ts:12`-`:14`). Measured on a 33-byte Windows-1252 CSV:
decoded as UTF-8 it holds **4 replacement characters (U+FFFD)**; `TextDecoder('windows-1252')` and
`TextDecoder('iso-8859-1')` both read it correctly (`"café"`, `"naïve €5 — ok"`). The site's Known
limits already say "Text and code files are read as UTF-8; in a file saved in another encoding,
some letters may show as U+FFFD."

The plan proposes for CSV and TSV: **UTF-8 as today, plus the byte order marks that name another
encoding** (UTF-16LE and UTF-16BE are told apart by their mark, as the Word package reader already
does, `packages/engine/src/readers/docx/xml.ts:28`), and **no guessing**: a file in Windows-1252
without a mark is read as UTF-8 and the Known limits line covers it. Reading a non-UTF-8 file as
UTF-8 is a real risk of false changes between two files saved in different code pages, so
question 14.10 asks whether to fall back to Windows-1252 when the bytes are not valid UTF-8.

### 5.5 How CSV and TSV pair

Locked decision 6 says a document is compared with the same format, and Stage 13's answer (13.1)
kept that rule for ODT, RTF and DOC. The plan proposes the same rule here: **CSV with CSV, TSV with
TSV, XLSX with XLSX, XLS with XLS, ODS with ODS** (question 14.11), with the alternative of letting
CSV and TSV pair with each other, because both are one sheet of text cells and a user who exports
the same table twice means the same thing. **CSV against XLSX is not proposed**: a spreadsheet
file carries formulas, formats and several sheets that a CSV cannot hold, so the same data in the
two formats would report thousands of formatting changes, which is the reason "Word against PDF" is
not in V1.

### 5.6 What the front desk answers after the stage (the plan's proposal)

| The file | Today's answer (measured) | After the stage (proposed) |
| --- | --- | --- |
| `.csv`, `.tsv`, `.xlsx`, `.xls`, `.ods` on bytes of that format | "DiffDoc doesn't support .X files. …" | accepted; paired by question 14.11 |
| a name claiming one of the five on bytes that are not that format | "DiffDoc doesn't support .X files. …" (for the five) or "This file is damaged and couldn't be opened." (for `.doc`/`.odt` names, measured) | "This file is damaged and couldn't be opened." (the Stage 13 rule, 13.26) |
| spreadsheet bytes under a name with no ending | "DiffDoc doesn't support this kind of file. …" | unchanged (the ending decides, as Stage 13's 13.24 decided) |
| an XLSX that is a Compound File container holding `EncryptedPackage` | "DiffDoc doesn't support .xlsx files. …" | a password message (question 14.12); the check already exists for `.docx` (`packages/engine/src/intake/intake.ts:122`) |
| an XLS container with no `Workbook` stream | "DiffDoc doesn't support .xls files. …" | "This file is damaged and couldn't be opened." |
| an XLS container whose chain cycles or whose directory is over `LIMITS.cfbEntries` | "DiffDoc doesn't support .xls files. …" | "This file couldn't be opened safely, so DiffDoc stopped." (the Stage 13 rule, 13.33) |
| `.xlsm`, `.xlsb`, `.xltx`, `.xlt`, `.xlw` | "DiffDoc doesn't support .X files. …" | question 14.13 (the plan recommends: still refused, because the ROADMAP names five formats) |

---

## 6. The readers, one per format

Every reader below was written as a **probe** in `/tmp` (nothing in the repository), on the
package reader, the XML parser and the container reader the engine already ships. The numbers are
from real files; the raw output is in appendix A.3 to A.5.

### 6.1 XLSX: our own reader on the package reader and XML parser we already ship

**What the probe reads** (`probe-own-xlsx.mjs`): `xl/workbook.xml` for the sheets and the date
system, `xl/_rels/workbook.xml.rels` through the engine's own `relationships()` for which part
each sheet is, `xl/sharedStrings.xml` for the shared string table, `xl/styles.xml` for the number
formats and the style table, and each sheet part for the cells (the reference, the type, the style
index, the value, the formula and an inline string). **Nothing else is unpacked.**

**Measured on real files:**

| File (where it comes from) | Bytes | What the probe read | Time | Peak RSS |
| --- | --- | --- | --- | --- |
| `SampleSS.xlsx` (Apache POI test data) | 9,112 | 3 sheets, 15 cells (11 strings, 4 numbers), 1 formula, 11 shared strings | 22.2 ms | 82.7 MB |
| `50755_workday_formula_example.xlsx` (POI) | 7,928 | 1 sheet, 8 cells, 2 formulas (both shared formulas) | 17.8 ms | 82.4 MB |
| `LIBRE_OFFICE-116306-0.xlsx` (POI, written by LibreOffice) | 2,859,963 | 2 sheets, **664,571 cells** (96,302 strings, 568,269 numbers), 21,243 shared strings, 28 style records | **3,097 ms** | 105 MB |
| `58325_db.xlsx` (POI) | 2,698,159 | 2 sheets, 1 cell; the package holds `xl/embeddings/Microsoft_Excel_Worksheet1.xlsx` and three `oleObject*.bin`, **none of them read** | 28.3 ms | 87.7 MB |
| `MissingPathExternal.xlsx` (LibreOffice core) | 99,592 | 3 sheets, 8,399 cells, 94 formulas and 4,001 shared-formula cells; `xl/externalLinks/*` present, **never read** | 184.3 ms | 89.6 MB |
| `XlStartupExternal.xlsx` (LibreOffice core, **Strict Open XML**) | 11,076 | 1 sheet `Invoice_sample`, 57 cells, 54 formulas such as `TRIM([1]!SplitsItems($A1,",",COLUMN()-1))` with the cached value `#NAME?` | 24.2 ms | 82.4 MB |
| `activex_checkbox.xlsx` (LibreOffice core) | 12,433 | 1 sheet, 0 cells; `xl/activeX/*` present, **never read** | 12.9 ms | 82.4 MB |
| `button-form-control.xlsx` (LibreOffice core) | 11,190 | 1 sheet, 0 cells; `xl/ctrlProps/ctrlProp1.xml` present | 18.5 ms | 82.4 MB |
| `ProtecteSheet1234Pass.xlsx` (LibreOffice core) | 7,768 | 1 sheet, 1 cell (the sheet's password protection is not read) | 13.9 ms | 81.7 MB |
| `SimpleMacro.xlsm` (POI) | 13,796 | 3 sheets, 1 cell; `xl/vbaProject.bin` present, **never read** | 15.2 ms | 82.0 MB |
| `deep-data.xlsx` (POI; **not a zip**: 17 local headers, no central directory) | 964,835 | refused by the package reader before anything is unpacked | 1.0 ms | 82 MB |

**Two facts the probe found that the reader must handle.**

- **Strict Open XML.** `XlStartupExternal.xlsx` uses the Strict namespaces
  (`http://purl.oclc.org/ooxml/spreadsheetml/main` and
  `http://purl.oclc.org/ooxml/officeDocument/relationships`) instead of the Transitional ones. The
  probe matches elements by their local name, so it reads the file; a reader that compared the
  namespace URI would find no sheet. **Both relationship types must be accepted when a sheet part
  is looked for.**
- **What a cell holds.** A formula cell holds the formula as written and the cached value the file
  stored. The probe read `DDE("cmd","/c calc","a1")` and `'file:///etc/passwd'!A1` as formula text
  (`gen/xlsx-dde.xlsx`, appendix A.8): **nothing is evaluated and no address is opened.**

**Keeping the cells costs memory** (measured on the 664,571-cell file): a `Map` of objects,
**139 MB heap and 255 MB peak**; plain arrays of the same fields, **116 MB and 224 MB**; a compact
store (numbers in one array, shared strings by index), **81 MB and 249 MB**.

### 6.2 ODS: our own reader on the same package reader and XML parser

**What the probe reads** (`probe-own-ods.mjs`): `content.xml` for the tables, the rows and the
cells (with `table:number-rows-repeated`, `table:number-columns-repeated`, `office:value-type`,
`office:value`, `table:formula` and the `text:p` shown text), `styles.xml` for the cell styles and
the number formats, and `meta.xml` for the properties.

**Measured on real files:**

| File (where it comes from) | Bytes | What the probe read | Time |
| --- | --- | --- | --- |
| `SampleSS.ods` (Apache POI) | 20,391 | 3 tables, 11 strings, 4 floats, 1 formula, 17,408 declared cells (17,393 of them empty), **3,145,728 declared rows** | 53.6 ms |
| `document_with_two_images.ods` (LibreOffice core) | 221,281 | 1 table, 1 cell, two pictures in `Pictures/` (never read) | 50.8 ms |
| `cachedValue.ods` (LibreOffice core) | 9,433 | 3 tables, 19 formulas, floats, percentages, currencies, dates, booleans and times, **1,048,579 declared rows** | 59.9 ms |
| `change-tracking.ods` (LibreOffice core) | 9,782 | 1 table, 2 string cells, 19 cell styles | 33.5 ms |
| `basic-cell-content.ods` (LibreOffice core) | 10,552 | 1 table, 9 strings and 2 floats, **1,048,576 declared rows** | 46.2 ms |

**The repeat bomb is real, not theoretical.** LibreOffice writes the whole sheet height as one
repeated empty row: three of the five real files declare 1,048,576 rows or more. A reader that
expanded `table:number-rows-repeated` would allocate 3,145,728 rows for a 20 KB file. **The probe
counts the repeats and never expands them** (it reads a repeat as "this row, N times", and a
trailing run of empty repeats is dropped). A hand-made bomb (822 bytes: one row repeated 1,048,576
times, one cell repeated 1,024 times and one 16,383 times) is read in **8.5 ms** with no growth of
memory (appendix A.5).

### 6.3 XLS: our own reader on `cfb` 1.2.2, the container reader Stage 13 already ships

**What the probe reads** (`probe-own-xls.mjs`): the container is checked by our own
`inspectContainer` first, then opened with `cfb`; **only the `Workbook` stream is taken out**; the
BIFF8 records are walked: `BOUNDSHEET` for the sheets, `SST` with its `CONTINUE` records for the
shared strings, and the cell records `LABELSST`, `LABEL`, `RK`, `MULRK`, `NUMBER`, `FORMULA`,
`BOOLERR`, `BLANK` and `MULBLANK`. A formula is kept as its stored tokens and its cached result;
**no formula is turned into text and none is evaluated** (the plan leaves open whether a formula is
compared as its tokens or as a rendered text, question 14.5).

**Measured on real files:**

| File (Apache POI test data) | Bytes | What the probe read | Time | Peak RSS |
| --- | --- | --- | --- | --- |
| `Simple.xls` | 13,824 | 3 sheets, 1 cell | 9.0 ms | 73.3 MB |
| `FormulaEvalTestData.xls` | 178,176 | 4 sheets, 4,953 cells, 1,416 formulas, 1,249 shared strings (1 `CONTINUE`); the container also holds `Module1`, `_VBA_PROJECT` and `__SRP_*` (macro streams), **never taken out** | 37.9 ms | 81.1 MB |
| `SimpleMacro.xls` | 30,720 | 3 sheets, 1 cell; macro streams present, never taken out | 9.2 ms | 73.5 MB |
| `Basic_Expense_Template_2011.xls` | 2,638,848 | 4 sheets, 7,517 cells, 1,366 formulas, 5,487 blank cells | 267.9 ms | 169 MB |
| `ex45698-22488.xls` | 4,746,305 | 7 sheets, **325,380 cells**, 20,271 shared strings (32 `CONTINUE` records) | 962.6 ms | 332 MB |

**A real file the Stage 13 container check refuses.** `inspectContainer` answers
`{"kind":"unreadable","reason":"chain"}` for `ex45698-22488.xls`, a real 4.7 MB workbook that
`cfb` and SheetJS both read. The cause is measured: the file is 4,745,793 bytes after its header,
which is 9,269 whole sectors **and 65 bytes of a 9,270th**, and its FAT points at sector 9,269; the
check's `offset(n)` refuses any sector that does not fit whole
(`packages/engine/src/intake/cfb.ts:118`), so the walk fails. **The XLS part must measure how often
real workbooks end in a partial sector and decide what the bound should do** (question 14.15); the
safe rule is that a chain may end in the file's last, partial sector and nowhere else.

**`FILEPASS`** (record 0x002F, a password-protected workbook) is in none of the five real files
(measured), and three of them carry `SUPBOOK` and `EXTERNSHEET` records (links to other
workbooks), which the reader must skip. A workbook with `FILEPASS` must be refused with a password
message before any cell is read (question 14.12).

### 6.4 CSV and TSV: our own parser

The probe's parser is a state machine over the characters (quoted fields, doubled quotes, the
delimiter, and CR, LF or CRLF as a row break). **Measured** (`probe-csv.mjs`):

| File | Our parser | `papaparse` 5.7.2 | `csv-parse` 7.0.3 |
| --- | --- | --- | --- |
| `iris.csv` (3,858 bytes) | 151 rows, 755 cells, **1.2 ms** | 152 rows (an extra empty row), 5.1 ms | 151 rows, 29.6 ms |
| `08_gap-every-five-years.tsv` (81,932 bytes) | 1,705 rows, 10,230 cells, **9.8 ms** | 1,706 rows, 7.7 ms | 1,705 rows, 69.5 ms |
| `fdo48621_broken_quotes.csv` | 74 rows, 386 cells, **0.5 ms** | 69 rows, **49 errors**, 2.7 ms | **refused**: "Invalid Closing Quote" |
| a generated file of 1,000,020 cells (9,621,604 bytes) | **419 ms**, 605 MB peak | 304 ms | 2,995 ms |

### 6.5 What the plan recommends for the readers

**No new dependency.** Every format is read by our own code on what the engine already ships:
`fflate` (the package reader), `saxes` (the XML parser), `cfb` 1.2.2 (the container) and
`TextDecoder` (CSV and TSV). Section 7 has the measurements behind that.

---

## 7. The libraries (the library question)

Every candidate was installed in `/tmp/s14-probe` (one project per candidate, so `npm audit` reports
that candidate's own tree) and measured. The raw output is in appendix A.9 to A.11 and in
`review-shots/s14-plan/`.

### 7.1 The candidates, measured

| Candidate | Version | Licence | Unpacked size | First release | Versions | Maintainers | Last release | `npm audit` | In a worker? | `eval(` / `new Function` / `Function(` / `innerHTML` | Bundle (rolldown 1.2.13, esm, minified, browser) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **`xlsx` on npm** (SheetJS) | 0.18.5 | Apache-2.0 | 7,499,035 bytes | 2013-12-06 | 171 | `sheetjs <dev@sheetjs.com>` (one) | **2022-03-24** | **1 high**: Prototype Pollution (GHSA-4r6h-8v6p-xvw6) and ReDoS (GHSA-5pgg-2g8v-p4x9), **"No fix available"** | yes (it ran in Node, which has no `document`) | own files 0 / 0 / 0 / 6; **bundle 0 / 0 / 0 / 0**, 40 `document.` | **322,494 bytes** |
| **`xlsx` from SheetJS's own CDN** | 0.20.3 | Apache-2.0 | 8,076,339 bytes | as above | not on npm | as above | not on npm (the tarball is 2,409,319 bytes, sha256 `8dc73fc3…99fe8`) | **0 vulnerabilities** | yes | own files 0 / 0 / 0 / 6; **bundle 0 / 0 / 0 / 0**, 40 `document.` | **352,702 bytes** |
| `@e965/xlsx` (a fork that republishes SheetJS on npm) | 0.20.3 | Apache-2.0 | 8,077,540 bytes | 2023-08-07 | 6 | `e965 <rulaitisk@gmail.com>` (one) | 2024-07-19 | 0 vulnerabilities | yes | as the CDN version | **352,673 bytes** |
| `node-xlsx` (bundles SheetJS, no dependencies) | 0.25.0 | Apache-2.0 | 2,662,940 bytes | 2013-04-22 | 42 | `mgcrea <olivier@mg-crea.com>` (one) | 2026-11-09 | 0 vulnerabilities | yes | bundle 0 / 0 / 0 / **1 `innerHTML`** | **808,045 bytes** |
| `exceljs` | 4.4.0 | MIT | 21,825,509 bytes | 2014-12-09 | 166 | two (`guyonroche`, `siemienik`) | the `latest` tag is 4.4.0; the newest version published is `4.4.1-prerelease.0`, 2024-12-20 | **3 advisories**: `glob` (moderate), `unzipper` (**high**, Zip Slip), `uuid` (moderate); the fix needs `--force` and would install exceljs 1.7.0 | yes | own files 0 / **4** / 103 / 0; **bundle 0 / 0 / 11 / 0** (`Function("return this")()`, `Function(""+e)`, `Function("r","regeneratorRuntime = r")`) | **932,626 bytes** |
| `papaparse` | 5.7.2 | MIT | 555,700 bytes | 2014-11-19 | 52 | two (`mholt`, `pokoli`) | 2026-12-14 | 0 vulnerabilities | yes | own files 0 / 0 / 42 / 0; **bundle 0 / 0 / 1 / 0** (the one match is the property name `dynamicTypingFunction`) | **19,552 bytes** |
| `csv-parse` | 7.0.3 | MIT | 1,610,302 bytes | 2013-10-25 | 150 | one (`david <david@adaltas.com>`) | 2026-09-25 | 0 vulnerabilities | yes | bundle 0 / 0 / 0 / 0 | **30,451 bytes** |
| `d3-dsv` | 3.0.2 | ISC | 27,988 bytes | 2015-06-05 | 40 | two (`mbostock`, `recifs`) | 2026-11-03 | 0 vulnerabilities | yes | bundle 0 / 0 / **1** / 0: it builds its row parser with `Function("d","return {"+…)` | 2,466 bytes |
| `xlsx-populate` (metadata only; not installed or probed) | 1.21.0 | MIT | 15,112,553 bytes | 2015-03-01 | 48 | one (`dtjohnson <dave@dtjohnson.net>`) | 2020-03-01 | not measured | not measured | not measured | not measured |
| **No new library: our own readers** on `fflate` 0.8.3, `saxes` 6.0.0, `cfb` 1.2.2 and `TextDecoder` | already installed | already served | 0 new bytes | n/a | n/a | n/a | n/a | 0 (the repository's own `npm audit` is clean, SPEC decision 208 (l)) | yes (they are what the Word reader uses) | 0 / 0 / 0 / 0 (our own code) | 0 new bytes |

### 7.2 The npm package "xlsx" and SheetJS's own versions are not the same thing

Read from SheetJS's own documentation, **https://docs.sheetjs.com/docs/getting-started/installation/frameworks/**
(page footer: "Last updated on Aug 3, 2026"):

- "Older releases are technically available on the public npm registry as xlsx, but the registry is
  out of date. The latest version on that registry is 0.18.5. This is a known registry bug."
- "The SheetJS CDN https://cdn.sheetjs.com/ is the authoritative source for SheetJS modules."
- "For general stability, making a local copy of SheetJS modules ("vendoring") is strongly
  recommended. Vendoring decouples projects from SheetJS infrastructure."
- About Snyk's report: "The issue is resolved in version 0.19.3" and "Snyk is falsely reporting
  vulnerabilities. It is a bug in the Snyk tooling."

**Measured here:** `npm view xlsx version` gives **0.18.5**, published **2022-03-24**, 171 versions
in all; `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` answers 200 (2,409,319 bytes), while
0.21.0, 0.21.1, 0.21.2 and 0.22.0 answer 404. **`npm audit` on the npm package reports 1 high
severity vulnerability with "No fix available"** (the registry has nothing newer to offer);
`npm audit` on the CDN tarball reports **0 vulnerabilities**.

**What that means for DiffDoc.** The npm package is the one `npm ci` can install from the registry
and it carries an unfixable advisory; the fixed version is only on a vendor's own server, which
would make the project's install depend on that server (and the project's rule is that the only
places a check reaches outside the machine are the two fetched files of the deploy build,
SPEC decision 205). The fork `@e965/xlsx` publishes the same 0.20.3 code on npm (its bundle is
352,673 bytes against the CDN's 352,702), from one maintainer who is not SheetJS.

### 7.3 What SheetJS can and cannot do for this stage (measured)

| File | Our own reader | `xlsx` 0.18.5 (npm) | `xlsx` 0.20.3 (CDN) | `node-xlsx` | `exceljs` |
| --- | --- | --- | --- | --- | --- |
| `SampleSS.xlsx` (9,112 B) | **22 ms** | 72.8 ms | 72.5 ms | 216 ms | 466 ms |
| `LIBRE_OFFICE-116306-0.xlsx` (2.86 MB, 664,571 cells) | **3,097 ms** | 6,109 ms | 11,884 ms | 4,114 ms | 5,280 ms |
| `58325_db.xlsx` (2.70 MB) | **28 ms** | 215 ms | 264 ms | 503 ms | 1,109 ms |
| `Simple.xls` (13,824 B) | **9 ms** | 99 ms | 80 ms | 326 ms | **fails** (not a zip) |
| `FormulaEvalTestData.xls` (178,176 B) | **38 ms** | 347 ms | 324 ms | 457 ms | **fails** |
| `ex45698-22488.xls` (4.75 MB, 325,323 cells) | **963 ms** (our container check refuses it today) | 3,177 ms | 3,313 ms | 1,690 ms | **fails** |
| `SampleSS.ods` (20,391 B) | **54 ms** | 134 ms | 142 ms | 222 ms | reads 0 sheets |
| `deep-data.xlsx` (964,835 B, not a zip) | **refused in 1 ms** | **20,674 ms**, then "Unsupported ZIP file" | **20,567 ms** | **33,059 ms** | refused in 409 ms |

**The decisive measurement: SheetJS's style reading.** A comparison needs each cell's format, and
SheetJS only gives it with `cellStyles: true`:

| Generated file | `xlsx` 0.20.3, default options | `cellFormula: true` | `cellNF: true` | **`cellStyles: true`** | Our own reader (styles read from `styles.xml` once) |
| --- | --- | --- | --- | --- | --- |
| 200,000 cells (1.07 MB) | 1,378 ms | 1,272 ms | 1,169 ms | **19,138 ms** | **1,099 ms** |
| 1,000,000 cells (5.44 MB) | 8,936 ms | not measured | not measured | **106,926 ms** | **5,446 ms** |

With `cellStyles: true` SheetJS is **14 to 20 times slower** on the same files (measured on
200,000 cells: 19.1 s against 1.2 s; on 1,000,000 cells: 107 s against 8.9 s). Our own reader
resolves the style index of each cell against a style table read once, so the same files take
1.1 s and 5.4 s.

**Three more measured facts about SheetJS.**

- It reads XLSX, XLS and ODS with one call, and its ODS reading prints "ODS number format may be
  incorrect: value()=0" on a real file.
- It does not refuse the fake zip quickly: 20 seconds on a 964 KB file that our front desk refuses
  in 1 ms.
- Its bundle holds no `eval(`, `new Function`, `Function(` or `innerHTML`, so it would pass the
  release check; `node-xlsx`'s bundle holds **one `innerHTML`** and `exceljs`'s holds **11
  `Function(` calls**, both of which the release check (SPEC decision 208 (h)) would fail.

### 7.4 The recommendation per format

| Format | Recommendation | Why (measured) |
| --- | --- | --- |
| **XLSX** | **Our own reader** on the package reader, the XML parser and the OPC relationships we already ship | 664,571 real cells in 3.1 s against SheetJS's 6.1 to 11.9 s; styles at no extra cost against SheetJS's 14 to 20 times slower `cellStyles`; the npm package carries an unfixable high advisory and is from 2022; the fixed version is only on a vendor's server; 0 new bytes in the built site and no new licence to serve |
| **ODS** | **Our own reader** on the same package reader and XML parser | five real files read in 34 to 60 ms; the repeat bomb answered in 8.5 ms because repeats are never expanded; SheetJS's ODS number-format warning and its 20 s on a fake zip are avoided |
| **XLS** | **Our own reader on `cfb` 1.2.2** (already a dependency, pinned exactly) | 325,380 real cells in 963 ms against SheetJS's 3.2 s; only the `Workbook` stream is taken out, so macro streams are never read; the container bound must be re-measured because the Stage 13 check refuses one real file (question 14.15) |
| **CSV and TSV** | **Our own parser** | 1,000,020 cells in 419 ms; it reads LibreOffice's broken-quotes file that `csv-parse` refuses; no new dependency and no licence to serve. `papaparse` 5.7.2 (MIT, 19,552 bytes, 0 vulnerabilities, a clean bundle) is the alternative if the owner wants a library: it is 1.4 times faster on a clean file but reports 49 errors on the broken-quotes file and adds an empty row |

**What the recommendation costs.** Four readers of our own code (the XLSX and ODS walkers are the
bulk, the XLS record walk is the most intricate, the CSV parser is small), each with its own tests
and its own hostile pairs. What it buys: no dependency on a package that is four years old on npm
with an unfixable advisory, no dependency on a vendor's CDN, the safety rules of the existing
package reader and XML parser (the three zip limits, the DOCTYPE and depth rules), and a reader
whose speed is measured at 1 to 5 seconds for a million cells.

**Question 14.16 asks the owner to choose**, with these options: A, no new dependency (recommended);
B, SheetJS 0.20.3 vendored from the CDN tarball (0 audit findings, 352,702 bytes, but a tarball from
a vendor's server and 14 to 20 times slower with styles); C, `@e965/xlsx` 0.20.3 from npm (the same
code from a third-party maintainer); D, `papaparse` for CSV and TSV only.

---

## 8. Nothing is ever run, and the limits

### 8.1 The rule, as Stage 12 wrote it

A file is read and nothing else: it is never executed, never evaluated, never imported and never
drawn as markup; no `eval`, no `new Function`, no `innerHTML` anywhere in the engine or the site;
and the security policy forbids them in the browser too (`docs/STAGE12_PLAN.md` section 6; SPEC
decision 208 (b) for ODT, RTF and DOC).

### 8.2 What each format can carry, and how it is kept from running (measured)

| What | Where it lives | How it is kept from running | Measured |
| --- | --- | --- | --- |
| **A formula** | `<f>` in an XLSX sheet; `FORMULA` in an XLS sheet; `table:formula` in an ODS cell | the formula is read as text or tokens and the file's **cached value** is read beside it; nothing is ever calculated | a hand-made XLSX with `DDE("cmd","/c calc","a1")` and `'file:///etc/passwd'!A1` was read as two formula strings in 19 ms (`gen/xlsx-dde.xlsx`) |
| **A macro in an XLSX or XLSM** | `xl/vbaProject.bin` | the reader asks the package for five kinds of part only (workbook, its relationships, shared strings, styles, sheets); every other part is never unpacked | `SimpleMacro.xlsm`: the part is in the zip, the probe read 5,386 unpacked bytes of the file's 32,365 and no macro part |
| **A macro in an XLS** | the container's `Module1`, `_VBA_PROJECT`, `__SRP_*` and `dir` streams | only the `Workbook` stream is taken out of the container | `FormulaEvalTestData.xls` and `SimpleMacro.xls`: the streams are listed by `cfb` and never read |
| **An outside link** | `xl/externalLinks/*` and a relationship with `TargetMode="External"`; `SUPBOOK` and `EXTERNSHEET` records in an XLS | the relationship's target is kept as text and never opened (the engine's `relationships()` already does this); the external-link parts are never unpacked | `MissingPathExternal.xlsx` and `XlStartupExternal.xlsx`: both hold an external-link part, and the probe's unpacked-byte count covers only the parts it asked for |
| **An embedded object** | `xl/embeddings/*`, `ObjectReplacements/*` in an ODS | never unpacked | `58325_db.xlsx` holds an embedded workbook and three OLE objects; the probe read 8,174 bytes of its 3,512,937 declared |
| **ActiveX and form controls** | `xl/activeX/*`, `xl/ctrlProps/*` | never unpacked | `activex_checkbox.xlsx` and `button-form-control.xlsx` read with 0 cells and no control part |
| **A picture in a sheet** | `xl/media/*`, `Pictures/*` in an ODS | not read in this stage (question 14.14) | `document_with_two_images.ods`: two pictures in the package, 14,111 bytes read |
| **A DDE link** | a formula, or a `DDE` record in an XLS | a formula is text; the record is skipped | as the formula row above |

### 8.3 The hostile shapes, measured

| Shape | What the plan's readers do | Measured |
| --- | --- | --- |
| **A zip bomb** (an entry that declares 250,000,000 unpacked bytes) | the package reader refuses it before anything is unpacked, with the existing unsafe message | **0.74 ms**, "This file couldn't be opened safely, so DiffDoc stopped." |
| **Deep XML** (300 nested elements in a sheet part) | the XML parser's depth rule (256) refuses it | **16 ms**, the same unsafe message |
| **A zip that is not a zip** (17 local headers, no central directory) | the file list is not found, so the file is damaged; the front desk never reaches a reader | the front desk refuses in **1.04 ms**; SheetJS spends **20.6 s** on the same file |
| **A huge declared dimension** (`<dimension ref="A1:XFD1048576"/>`, one cell) | the dimension is ignored; the cells are what the file holds | read in **12.8 ms**, 1 cell |
| **An ODS repeat bomb** (1,048,576 rows × 17,407 cells declared in 822 bytes) | repeats are counted and never expanded | read in **8.5 ms**, no growth of memory |
| **A huge shared-string table** (1,000,000 entries, one cell) | would be read whole by a reader that resolves `t="s"` cells | **3,288 ms and 275 MB** for a 2.8 MB file: the table must be counted against the cell limit |
| **A hostile XLS container** (a FAT that cycles, more than `LIMITS.cfbEntries` entries) | our own `inspectContainer` runs on the raw bytes before `cfb` is given them | Stage 13 measured the same shapes (appendix A.9 of `docs/STAGE13_PLAN.md`); **the check also refuses one real workbook** (section 6.3) |

### 8.4 The limits this plan proposes (questions 14.17 to 14.19)

| Limit | Proposed | The measurement behind it |
| --- | --- | --- |
| Cells in one sheet | **`LIMITS.sheetCells` = 1,000,000** | reading and keeping a generated sheet: 200,000 cells 1.1 s / 161 MB; **1,000,000 cells 5.4 s / 268 MB**; 2,000,000 cells 10.1 s / 532 MB; **5,000,000 cells 24.9 s / 943 MB** (at the 1 GB line the project uses) |
| Cells in one file (all sheets) | **`LIMITS.fileCells` = 1,000,000** | as above; a pair of 1,000,000-cell files holds about 2,000,000 cells, and the measured comparison of a 1,000,000-cell pair peaked at 199 MB |
| Shared strings | counted as cells | 1,000,000 entries with one cell: 3.3 s and 275 MB |
| Sheets in one file | **`LIMITS.sheetCount` = 200** | 500 sheets (504 zip entries, under `zipEntries` = 2,000) read in 233 ms and 127 MB; the number is a readability bound, not a safety one |
| Rows and columns | bounded by the cells | the biggest real file read here has 19,411 rows and 664,571 cells |
| File size | 50 MB, unchanged | the 27.5 MB file of 5,000,000 cells reads in 24.9 s |
| The zip limits | unchanged (`zipEntries` 2,000, `zipUnpackedBytes` 200,000,000, ratio 100 after 20 MB) | the 5,000,000-cell file declares 167,628,176 unpacked bytes, under the limit |
| The XML depth | unchanged (256) | measured above |
| The container entries | unchanged (`cfbEntries` 2,000) | Stage 13's measurement |
| A password-protected file | refused before anything is read | no real encrypted spreadsheet was available to measure; the mechanism is the one `.docx` already uses (`packages/engine/src/intake/intake.ts:122`) |

---

## 9. The views, the exports and the home screen

### 9.1 The mockup

`docs/mockup.jpg` shows two screens: the home screen (two upload boxes, "Compare Files", four
format cards) and a result screen for a Word file with the tabs **Side by Side, Overlay, Text View,
Raw Changes** and two panes that scroll together. **The mockup shows no spreadsheet and no grid.**
Everything below is therefore either a reuse of what exists or a question.

### 9.2 What a spreadsheet result would show (the plan's proposal)

| View | What it would be for a sheet | Status |
| --- | --- | --- |
| **Side by Side** | the old sheet and the new sheet as two grids, rows lined up as the comparer lined them up, changed cells marked as the mockup marks changed words (old value struck through in red on the old side, new value highlighted in green on the new side), a row only one side has drawn on that side alone | the mockup's own drawing of a modification, applied to cells; **the grid itself is not in the mockup** (question 14.20) |
| **Redline** | one grid of the new sheet with the changed cells marked the same way, and a removed row shown as a struck line in its place | reuse of VIEW-2 |
| **Text View** | one column of plain wording, one line per sheet row, cells joined as the Text View joins a table row today (`CELL_SEPARATOR`, "Q4 \| 1,400"), the row number in the gutter, the sheet name as a heading line | reuse of VIEW-3 |
| **Raw Changes** | the same table of every change as today | reuse of VIEW-4, no change |
| A **Grid view** with both sheets, or a third pane | not proposed | question 14.20 |

A sheet with many sheets in it: the tabs of a document result are one row; a workbook with several
sheets needs a way to pick the sheet (a sheet picker above the grid, as the PDF page picker works
today, `apps/web/src/PagePicker.tsx`). That is part of question 14.20.

### 9.3 The exports

All four exports are drawn from one export model (`apps/web/src/export/model.ts`), so they carry a
new format with no change of shape. What each would show:

- **JSON**: every change with its fields, as today (EXP-1).
- **HTML**: the "Left out" block, the summary, the change list and the view: for a sheet, the
  Side by Side grid as an HTML table (a table is what an HTML export can hold without script).
- **PNG**: the changed places side by side, as it draws them for TXT, MD and Word today
  (`apps/web/src/export/pngLayout.ts`): a changed cell's old value struck in red beside its new
  value highlighted in green, with the same 16-megapixel cap.
- **PDF report**: the summary page and then every change with its location and its words
  (`apps/web/src/export/pdfReport.ts`).

**No export would draw a whole grid**; a grid of a million cells cannot be a picture, and the
exports say what they left out.

### 9.4 The home screen

The owner's decision 4 of 2026-11-24 fixes **four cards: Documents, Text & Code, Images, Vector**.
A spreadsheet is none of the four, so either a **fifth card, "Spreadsheets" (XLSX XLS ODS CSV
TSV)**, is added, or the formats join a card that exists. **That changes a locked decision and is
question 14.21.** The card may only appear when the readers are built: nothing is ever marked
"coming soon".

### 9.5 The wording

Every sentence below is a **question** (14.22 to 14.26); none is written into code by this plan.

| What | The sentence this plan proposes (the owner's to approve or change) |
| --- | --- |
| The "it compares" sentence (`COMPARES`, used by every unsupported-format message) | "It compares PDF, Word (DOCX and DOC), ODT and RTF files, spreadsheets (XLSX, XLS, ODS, CSV and TSV), text and code files, images (PNG, JPG, WEBP) and SVG files." |
| The pairing refusal (`cannotPair`) | "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two spreadsheets, two text or code files, two images, or two SVG files." |
| The About section's format sentence (`aboutFormats`) | "It compares PDF and Word (DOCX and DOC) files, ODT and RTF files, spreadsheets (XLSX, XLS, ODS, CSV and TSV), text and code files (plain text, Markdown, and many kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files." |
| A file over the cell limit | "This spreadsheet has 1,200,000 cells. DiffDoc compares spreadsheets up to 1,000,000 cells." |
| A password-protected spreadsheet | "This XLSX file is password-protected, so DiffDoc can't open it. Remove the password and try again." (one sentence per format, as for ODT, RTF and DOC) |
| A Known limits group | a fifth group, "Spreadsheets", with the lines of question 14.26: what is not compared (charts, pivot tables, conditional formatting, data validation, comments, merged cells, protection, defined names, macros, embedded objects, controls, outside links), and the two lines below |
| A Known limits line on formulas | "Formulas are never calculated: DiffDoc compares the formula as written and the value the file stored, so a value that another program recalculated differently can show as a change." |
| A Known limits line on the big-gap fallback | "When two sheets share no row in the same order, DiffDoc compares the rows by position, so a row added or removed there can show as many cell changes." |

---

## 10. The switches

Today a document result has up to four switches: Ignore spacing, Ignore capitals, Ignore
punctuation and Ignore formatting (`apps/web/src/Result.tsx:226`-`:236`). For a sheet the plan
proposes:

| Switch | What it would hide for a sheet | Status |
| --- | --- | --- |
| **Ignore spacing** | a text cell whose only change is spacing (the empty-cell case included, as Stage 12 decided for an empty line, 12.9) | reuse; question 14.27 asks whether the three text switches apply to cells at all |
| **Ignore capitals** | a text cell whose only change is capitals | reuse |
| **Ignore punctuation** | a text cell whose only change is punctuation; a dot or comma between two digits is never ignored (SPEC decision 206) | reuse |
| **Ignore formatting** | a cell whose only change is its format (bold, colour, number format, border, alignment) | reuse; the card is "Formatting changed" |
| **Ignore number formatting** | a cell whose stored number is the same and whose number format differs (1000 against 1,000) | **not proposed**: with Ignore formatting on, such a change is already hidden; a switch of its own would only matter when the formats differ but the values look different. Question 14.28 |

**What the switches do not touch:** a changed formula, a changed number, a changed date, a changed
error, a changed boolean, or a changed text. Those are never "minor".

---

## 11. The answer key

**Every existing pair stays at 0 missed changes and 0 false alarms, and no existing `expected.json`
changes.** The Text & Code path is not touched (the two endings are added, not moved), and the
prose path stays protected by `packages/engine/src/compare/txt-golden.json`.

### 11.1 The pairs this plan proposes (question 14.29)

| Format | Find-it | Leave-alone | Safety |
| --- | --- | --- | --- |
| **XLSX** | `xlsx-01-cell-changed` (a number), `xlsx-02-text-cell-changed` (with the words), `xlsx-03-cell-added`, `xlsx-04-cell-removed`, `xlsx-05-formula-changed` (same value), `xlsx-06-formula-and-value-changed`, `xlsx-07-row-inserted` (one Row added and no cell changes below it), `xlsx-08-row-removed`, `xlsx-09-row-moved`, `xlsx-10-column-inserted`, `xlsx-11-column-removed`, `xlsx-12-sheet-added`, `xlsx-13-sheet-removed`, `xlsx-14-sheet-renamed`, `xlsx-15-sheet-moved`, `xlsx-16-bold-added` (Formatting changed), `xlsx-17-number-format-changed`, `xlsx-18-properties` (title and author), `xlsx-19-shared-formula`, `xlsx-20-inline-string`, `xlsx-21-error-cell` (`#NAME?`), `xlsx-22-date-cell` | `xlsx-23-rezipped` (the same parts packed again, another order and compression), `xlsx-24-recalculated` (the same formulas, another cached value where the formula is the same: question 14.6), `xlsx-25-empty-rows-at-the-bottom` (a sheet that only grew at the bottom), `xlsx-26-sheet-reordered-only-in-the-file` (the same sheets in another order in the file, if the owner decides order is not a change), `xlsx-27-properties-ignored` (only dates differ), `xlsx-28-strict-namespaces` (the same sheet in Strict Open XML) | `unsafe-62-xlsx-zip-bomb`, `unsafe-63-xlsx-deep-xml`, `unsafe-64-xlsx-not-a-zip` (the real `deep-data.xlsx` shape), `unsafe-65-xlsx-huge-dimension`, `unsafe-66-xlsx-huge-shared-strings`, `unsafe-67-xlsx-macro` (a `vbaProject.bin`, with the marker-file proof), `unsafe-68-xlsx-dde-formula`, `unsafe-69-xlsx-external-link`, `unsafe-70-xlsx-embedded-object`, `unsafe-71-xlsx-activex`, `unsafe-72-xlsx-too-many-cells`, `unsafe-73-xlsx-renamed` (an ODS named `.xlsx`), `unsafe-74-xlsx-password` |
| **ODS** | `ods-01-cell-changed`, `ods-02-cell-added`, `ods-03-cell-removed`, `ods-04-formula-changed`, `ods-05-row-inserted`, `ods-06-row-removed`, `ods-07-column-inserted`, `ods-08-sheet-added`, `ods-09-sheet-renamed`, `ods-10-format-changed`, `ods-11-properties`, `ods-12-date-cell`, `ods-13-percentage-cell`, `ods-14-currency-cell` | `ods-15-rezipped`, `ods-16-repeated-empty-rows` (the same data with LibreOffice's 1,048,576-row tail written differently), `ods-17-properties-ignored` | `unsafe-75-ods-repeat-bomb`, `unsafe-76-ods-deep-xml`, `unsafe-77-ods-script-part` (a `Basic/` macro folder, with the marker-file proof), `unsafe-78-ods-embedded-object`, `unsafe-79-ods-renamed` (an XLSX named `.ods`) |
| **XLS** | `xls-01-cell-changed`, `xls-02-cell-added`, `xls-03-cell-removed`, `xls-04-formula-changed`, `xls-05-row-inserted`, `xls-06-row-removed`, `xls-07-column-inserted`, `xls-08-sheet-added`, `xls-09-sheet-renamed`, `xls-10-format-changed`, `xls-11-properties` (SummaryInformation), `xls-12-rk-number` (an RK-encoded number), `xls-13-shared-strings-continue` (strings split across `CONTINUE` records) | `xls-14-same-content-new-container`, `xls-15-properties-ignored`, `xls-16-partial-last-sector` (the real shape of `ex45698-22488.xls`) | `unsafe-80-xls-fat-cycle`, `unsafe-81-xls-many-streams`, `unsafe-82-xls-not-a-workbook` (a container with no `Workbook` stream), `unsafe-83-xls-macro-storage` (with the marker-file proof), `unsafe-84-xls-password` (a `FILEPASS` record), `unsafe-85-xls-external-book` (a `SUPBOOK` to another file) |
| **CSV and TSV** | `csv-01-cell-changed`, `csv-02-row-added`, `csv-03-row-removed`, `csv-04-column-added`, `csv-05-quoted-field-changed` (a field with a comma inside), `csv-06-quoted-newline` (a field with a line break inside), `tsv-01-cell-changed`, `tsv-02-row-added`, `mix-05-csv-and-tsv` (only if question 14.11 allows it) | `csv-07-crlf-vs-lf`, `csv-08-reordered-quotes` (the same fields quoted another way), `csv-09-bom` (one file with a byte order mark, one without), `csv-10-tab-separated-csv` (the real `testTdf82254-csv-bom.csv` shape), `csv-11-trailing-newline` (one file ends with a line break, the other does not) | `unsafe-86-csv-broken-quotes` (the real LibreOffice file: read, not refused), `unsafe-87-csv-binary-named-csv` (binary bytes named `.csv`), `unsafe-88-csv-too-many-cells`, `unsafe-89-csv-huge-field` |

That is **58 find-it, 17 leave-alone and 28 safety pairs: 103 pairs** (the count changes with the
owner's answers to 14.6, 14.11 and 14.13).

### 11.2 How the files are made

1. **By code in `tools/answer-key/generate.py`, as every other pair is made today, with no new
   Python dependency.** The generator already writes zip packages (`zipfile` is in the standard
   library and is already imported, `tools/answer-key/generate.py:22`), so an XLSX and an ODS are
   written as zips of XML parts by the generator itself; a CSV or TSV is text; **an XLS container
   is written byte by byte by the generator, as Stage 13 decided for DOC (13.17)**: the header, the
   FAT, the directory and the mini-FAT, with the `Workbook` stream's records. The reason is the
   same: the reader uses `cfb`, so a file written by `cfb` would be checked by the library that
   wrote it, and only hand-written bytes can make the hostile containers.
2. **By a real office program.** LibreOffice is **not installed** on this machine (`soffice` is not
   found; `docs/ROADMAP.md`, "Later", and SPEC decision 208 (k) say so), and the owner installs it
   himself. The plan proposes the same four "real producer" pairs as Stage 13 asked for, made by
   the owner or by a part once it is installed:

   | Pair | Made by | What it proves |
   | --- | --- | --- |
   | `real-05-xlsx-from-libreoffice` | two source sheets converted with `--convert-to xlsx` | a real XLSX's styles, shared strings and relationships are read |
   | `real-06-ods-from-libreoffice` | `--convert-to ods` | a real ODS's automatic styles and repeated rows are read |
   | `real-07-xls-from-libreoffice` | `--convert-to xls:"MS Excel 97"` | a real XLS's `SST` continuations, `RK` numbers and `XF` records are read |
   | `real-08-xlsx-resaved` (leave-alone) | one XLSX converted to XLSX again | a re-save that changes only the zip and the dates is not a change |

   The files LibreOffice writes are committed as files, and `generate.py` never calls LibreOffice,
   so the answer key stays re-runnable on a machine with no office program.
3. **Real files from public places.** The probes of this plan read 25 real files from the Apache
   POI test data and the LibreOffice core repository (appendix A.1). A handful of them could be
   committed as pairs (for example `deep-data.xlsx` as `unsafe-64`, `ex45698-22488.xls` as
   `xls-16`), with their licences checked first; that is question 14.30.

### 11.3 What the answer key must prove before a part is signed off

`npm run eval` scores every pair in `answer-key/scored.json`, and the pair list only grows. The
Stage 14 parts add their names to that list and to `scripts/eval.mjs`'s `READ` list, so no pair is
left "not scored yet". The three pairs that need the owner's answer (a recalculated cached value,
a CSV against a TSV, a sheet's order in the file) are not made until it is given.

---

## 12. Questions for the owner

Each question names what it asks about, gives its options with the recommended one first, and says
what each option costs. **Nothing is decided in this plan.** The numbers are the plan's own
measurements; they are in the sections named.

**14.1 The labels of a cell change.** A cell-by-cell comparison needs labels the catalogue does not
have (section 3.2). How many new labels may the shared language grow by?

- **Option A (recommended): the three cell labels only, "Cell added", "Cell removed", "Cell
  changed"**, and the existing "Table row added / removed / moved" reused for rows. Cost: the
  smallest change to the catalogue; a row insert reads as a table row, and columns and sheets need
  their own answer (14.3).
- Option B: **three cell labels and three row labels** ("Row added", "Row removed", "Row moved"),
  so a spreadsheet's rows are not called a table's rows. Cost: three more labels, and the row
  location form of 14.4.
- Option C: **the full set of section 3.2** (cells, rows, columns and sheets: 13 labels). Cost: the
  largest change to the shared language, and the most wording to write and test.
- Option D: **no new label at all**: every cell change is a "Table row changed" naming the cells
  that differ, as SPEC 3.3 does for a table row. Cost: a single changed cell in a 10,000-row sheet
  is a card about the whole row, and the ROADMAP's "the cells that changed, where they are" is not
  met.

**14.2 The name of the spreadsheet's model in the shared language.** A spreadsheet needs a model of
its own (section 3.1), next to `DocumentModel`, `ImageModel` and `SvgModel`.

- **Option A (recommended): `SheetModel`**, with `Workbook`, `Sheet`, `SheetCell` and
  `CellFormat` as its parts, in `packages/engine/src/model/sheet.ts`. Cost: one new file; the name
  says what it is.
- Option B: `SpreadsheetModel`, `Spreadsheet`, `Sheet`, `Cell`. Cost: the same, with a longer name.
- Option C: put the cells into `DocumentModel` as a new kind of block. Cost: every comparer and
  every view that walks the story must learn to skip it; the risk of touching the Word and text
  paths is high.

**14.3 The smallest change to the shared language, or the full set.** This follows from 14.1 and
14.4.

- **Option A (recommended): three labels ("Cell added", "Cell removed", "Cell changed"), one new
  location form (a cell), and one new content type "Cell"**, with rows, columns and sheets reported
  through the same three labels (a row insert is a run of Cell added cards in one group, a column
  insert the same down a column, a new sheet a group under its own sheet name). Cost: the smallest
  change; a row insert shows as one grouped line with a count, as the repeated-swap group does
  today.
- Option B: the full set of labels and location forms of section 3.2 (cells, rows, columns,
  sheets). Cost: 13 labels and 4 location forms; every one needs wording, a card shape and tests.
- Option C: three labels and the cell location, and **no new content type** (a text cell is
  `Text`, a number cell is `Table`). Cost: the content filter shows spreadsheets under "Table",
  which tells the user little.

**14.4 The written form of a cell's location.** (Section 3.3.)

- **Option A (recommended): `Sheet "Sales", cell B7`**, and `Sheet "Sales", row 12`,
  `Sheet "Sales", column C`, `Sheet "Sales"` for a sheet's own change. Cost: one new location kind
  with a sheet name and an A1 reference; it matches the SPEC's own written forms ("Table 2, row 5").
- Option B: **`Sales!B7`**, the form a spreadsheet program shows. Cost: shorter and familiar to
  spreadsheet users, but unlike every other location form in the SPEC, and a sheet name holding a
  `!` needs quoting rules.
- Option C: `Sheet 2, cell B7` (the sheet by its position, as tables are numbered). Cost: no
  quoting, but a sheet's name is what the user sees in its tab, and a rename would change every
  location.

**14.5 A formula that changed, against a value that changed.** (Sections 3.2 and 6.3.)

- **Option A (recommended): one card, "Cell changed"**, whose detail names the old and the new
  formula when the formula differs and the old and the new value when the value differs; a cell
  whose formula and value both changed is still one card. Cost: no new label; the card must show
  both parts clearly.
- Option B: **two labels, "Formula changed" and "Value changed"**; a cell whose formula and its
  value both changed gives two cards in one group. Cost: two more labels and a rule for the group.
- Option C: "Cell changed" for the value, and **"Formula changed" only when the formula differs and
  the value is the same**. Cost: one more label; a recalculated file would show a formula change
  wherever the value also changed.
- And a sub-question: how a formula is compared. **Recommended: as the tokens the file stores**
  (XLSX and ODS store the formula as text, so the text is compared after the file's own
  normalisation; an XLS stores tokens, which are compared as they are). Cost: a formula written
  another way (absolute against relative references) may read as a change; the alternative, a
  formula renderer for BIFF tokens, is a large piece of code.

**14.6 A formula whose cached value differs between the two files.** Two files with the same
formula but different stored results (one recalculated, one not).

- **Option A (recommended): it is a change**, reported as "Cell changed" with the detail saying the
  formula is the same and the stored value differs. Cost: a file recalculated by another program
  shows changes the user may not expect; the Known limits line of 14.26 says so.
- Option B: it is **not** a change: only the formula is compared, and the cached value is shown but
  never compared. Cost: a real change of a value that came from a recalculation outside the file
  (a link to another workbook, a volatile function) is missed, which breaks the accuracy promise.
- Option C: it is a change but marked Minor, so a switch hides it. Cost: a third meaning for
  "Minor", and a switch to explain.

**14.7 Two sheets that share no row in the same order.** (Section 4.) When no row is unique on
both sides, or the rows are sorted another way, the anchor alignment finds nothing and the engine's
exact alignment is too slow (measured: 62 s for 50,000 rows).

- **Option A (recommended): compare the rows by position inside that gap, and say so in a Known
  limits line.** Cost: a row inserted in such a sheet shows as every cell below it changing
  (measured: 500,050 changed cells for one inserted row).
- Option B: **line the gap up exactly whatever its size**, and refuse a file whose rows would take
  more than a fixed time (the Markdown reading limit is the precedent: 60 seconds). Cost: a big
  sorted-again sheet is refused or makes the user wait.
- Option C: **align by columns first and by a hash of several neighbouring rows**, so a shifted
  block is found even when rows repeat. Cost: more code and a new alignment to prove; it still
  fails when rows repeat with no distinguishing neighbourhood.

**14.8 CSV and TSV at the front desk.** (Section 5.1.)

- **Option A (recommended): the two endings join the spreadsheet formats; nothing leaves the Text &
  Code family** (neither ending is in `codeFormats.ts` today, measured). Cost: none beyond the
  reader.
- Option B: CSV and TSV stay in the Text & Code family and are read by the line reader as well,
  with the spreadsheet reader used only for XLSX, XLS and ODS. Cost: the same file compared two
  ways gives two different answers, which the site cannot explain.

**14.9 The first row of a CSV.**

- **Option A (recommended): the first row is row 1 and is never special**; a card's column name
  comes from the first row only when both files have one, as `columnNames` does for a table.
  Cost: a file whose header was renamed shows a "Cell changed" in row 1 like any other row.
- Option B: **the first row is always a header**: it names the columns and is never reported as a
  change. Cost: a file without a header loses its first row of data, and a changed header is
  invisible.
- Option C: guess per file (all text in the first row, numbers below). Cost: a guess that can
  differ between the two files of one pair, which makes the comparison inconsistent.

**14.10 The encoding of a CSV or TSV.** (Section 5.4.)

- **Option A (recommended): UTF-8 as today, plus the byte order marks that name another encoding
  (UTF-16LE, UTF-16BE); no guessing.** Cost: a Windows-1252 file without a mark shows replacement
  characters (measured: 4 in a 33-byte file), which the Known limits line already covers for text
  files.
- Option B: **fall back to Windows-1252 when the bytes are not valid UTF-8**. Cost: a file that is
  genuinely broken UTF-8 is read as Windows-1252 instead of showing replacement characters; two
  files saved in different code pages compare correctly only if both fall back.
- Option C: ask the user which encoding to use. Cost: a new control on the home screen, against
  "simple outside".

**14.11 Which spreadsheet files may be compared with which.** (Section 5.5.)

- **Option A (recommended): each format with its own**: XLSX with XLSX, XLS with XLS, ODS with ODS,
  CSV with CSV, TSV with TSV, as Stage 13 decided for ODT, RTF and DOC (13.1). Cost: a CSV and a
  TSV of the same table cannot be compared.
- Option B: **CSV and TSV may also be compared with each other** (both are one sheet of text
  cells; the delimiter is read from the bytes). Cost: one more pairing rule and one more pair in
  the answer key.
- Option C: **any two spreadsheet files may be compared**, as any two Text & Code files may
  (decision 206). Cost: a CSV against an XLSX would report every formula, format and sheet as a
  change; the accuracy promise is at risk until it is measured.
- And a sub-question: does the **ending** or the **bytes** decide the format? **Recommended: the
  ending decides the format (as Stage 13's 13.24 decided) and the bytes decide the delimiter**, so a
  tab-separated file named `.csv` is a CSV read with a tab delimiter (measured on a real file).

**14.12 A password-protected spreadsheet.**

- **Option A (recommended): one sentence per format, as for ODT, RTF and DOC**: "This XLSX file is
  password-protected, so DiffDoc can't open it. Remove the password and try again." The XLSX check
  is the `EncryptedPackage` stream the `.docx` check already uses; the XLS check is a `FILEPASS`
  record read before any cell. Cost: five sentences (or one with the format's name filled in).
- Option B: one sentence for all five formats: "This spreadsheet is password-protected, so DiffDoc
  can't open it. Remove the password and try again." Cost: a wording that does not name the file's
  format, unlike the existing ones.
- Option C: no message of its own; the file is answered as damaged. Cost: the user is not told why.

**14.13 The endings beyond the five.** `.xlsm` (a macro-enabled workbook, the same package as XLSX
with a `vbaProject.bin`), `.xlsb` (a binary workbook), `.xltx` and `.xlt` (templates), `.xlw`.

- **Option A (recommended): still refused as unsupported**, because the ROADMAP names five formats
  and `.xlsb` cannot be read by our reader. Cost: a user with a `.xlsm` file is refused, although
  the reader could read it.
- Option B: **`.xlsm` is accepted and read exactly like XLSX** (the macro part is never unpacked,
  measured). Cost: the home screen's card must name XLSM, and the format list grows beyond the
  ROADMAP's five.
- Option C: accept `.xlsm`, `.xltx` and `.xlt` (all are the same package), and refuse `.xlsb`.
  Cost: as B, with three more names.

**14.14 The pictures inside a sheet.** A sheet can hold pictures (`xl/media/*` in an XLSX,
`Pictures/*` in an ODS; measured on `document_with_two_images.ods`).

- **Option A (recommended): pictures in sheets are not compared in this stage**, and a Known limits
  line says so, as for the things a DOC file leaves out (13.23). Cost: a changed picture in a sheet
  is not reported.
- Option B: **compared with the image engine**, as pictures in Word files are (decision 149), with
  the existing Image labels and a new location. Cost: drawing and comparing sheet pictures is a
  stage of its own.

**14.15 The bound on an XLS container.** (Section 6.3.) The Stage 13 container check refuses a real
4.7 MB workbook because the file ends 65 bytes into its last sector and the FAT points at that
sector.

- **Option A (recommended): a chain may end in the file's last, partial sector and nowhere else**,
  and a test proves it on the real file. Cost: one narrow exception in the walk, and a test that
  the exception cannot be used to loop.
- Option B: keep the check as it is, and refuse such a file as unsafe. Cost: real workbooks are
  refused (one of the five measured; how common it is was not measured).
- Option C: read the container with a different walk for XLS only. Cost: a second container walk to
  maintain and to prove.

**14.16 The library question.** (Section 7.)

- **Option A (recommended): no new dependency.** Four readers of our own code on `fflate`, `saxes`,
  `cfb` 1.2.2 and `TextDecoder`. Cost: the most code to write and test; measured 1 to 5 seconds for
  a million cells and no new bytes in the built site.
- Option B: **SheetJS 0.20.3, vendored from its own CDN tarball** (0 audit findings, 352,702 bytes
  in the bundle, no forbidden pattern). Cost: the install depends on a vendor's server or on a
  vendored tarball in the repository; `cellStyles: true` is 14 to 20 times slower (measured 107 s
  for a million cells); the XLS container bound and the fake-zip case (20 s) are its own.
- Option C: **`@e965/xlsx` 0.20.3 from npm** (the same code, from one maintainer who is not
  SheetJS; 0 audit findings). Cost: as B, plus a third-party publisher.
- Option D: **`papaparse` 5.7.2 for CSV and TSV only** (MIT, 19,552 bytes, 0 audit findings, a
  clean bundle), and our own readers for the three binary formats. Cost: one new dependency and its
  licence to serve; it reports 49 errors on LibreOffice's broken-quotes file.

**14.17 The cell limits.** (Section 8.4.)

- **Option A (recommended): 1,000,000 cells in one sheet and 1,000,000 cells in one file.**
  Measured: 1,000,000 cells read in 5.4 s with 268 MB; 5,000,000 cells take 24.9 s and 943 MB, at
  the 1 GB line.
- Option B: 500,000 cells in one file. Cost: about 2.7 s and 200 MB a file; a real 664,571-cell
  file (measured) would be refused.
- Option C: 2,000,000 cells in one file. Cost: 10.1 s and 532 MB a file, and a pair near the 1 GB
  line.
- Option D: no cell limit, only the 50 MB file limit. Cost: the 27.5 MB file of 5,000,000 cells
  (24.9 s, 943 MB) shows what happens.

**14.18 The number of sheets in one file.**

- **Option A (recommended): 200 sheets.** Measured: 500 sheets read in 233 ms and 127 MB; the zip
  limit of 2,000 entries already bounds the parts.
- Option B: no limit of its own (the zip entry limit is the bound). Cost: a file with 1,900 sheets
  would be read and compared sheet by sheet, which is slow rather than unsafe.
- Option C: 50 sheets. Cost: a workbook with a sheet a month and a summary is refused.

**14.19 The shared-string table.** (Section 8.4.) A file can hold a huge table of shared strings
that no cell uses (measured: 1,000,000 entries, 3.3 s and 275 MB, for a file with one cell).

- **Option A (recommended): the entries of the shared-string table count towards the cell limit of
  14.17.** Cost: a file with a big table and few cells is refused when the table alone is over the
  limit.
- Option B: a limit of its own (for example 1,000,000 entries). Cost: one more limit to explain.
- Option C: read only the entries the cells use. Cost: the reader must index the table first, which
  needs the same memory.

**14.20 The views of a spreadsheet result.** (Section 9.2.) The mockup shows no spreadsheet.

- **Option A (recommended): the four document views, with Side by Side and Redline drawn as grids**
  (the old sheet beside the new sheet, changed cells marked as the mockup marks changed words), Text
  View as one line per row, Raw Changes as today, and a sheet picker above the grid when the
  workbook has more than one sheet. Cost: a new grid component and a window for big sheets.
- Option B: the four views, with the sheet drawn as **text rows only** (no grid): Side by Side
  shows the rows as lines of cells joined by " | ". Cost: no grid to build; a spreadsheet is drawn
  like a table in a Word file, which is less useful for a user who thinks in cells.
- Option C: a **new "Grid" tab** beside the four views, the four views staying as they are for
  documents. Cost: a fifth tab and a second way to show the same changes.
- And a sub-question: what is shown when a sheet is bigger than the screen can hold?
  **Recommended: the same window the document views use for a big result** (`LIMITS.windowRows` =
  3,000 rows, drawn around the screen).

**14.21 The home screen's card.** (Section 9.4.) The owner's decision 4 of 2026-11-24 fixes four
cards.

- **Option A (recommended): a fifth card, "Spreadsheets", whose line reads "XLSX XLS ODS CSV TSV"**,
  shown only when the readers are built. Cost: changes a locked decision and the row's layout
  (four cards become five on a phone).
- Option B: the five formats join the **Documents** card (its line becomes "PDF DOCX ODT RTF DOC
  XLSX XLS ODS CSV TSV"). Cost: the line is long on a phone and mixes word-processing with
  spreadsheets.
- Option C: the five formats join the **Text & Code** card's groups. Cost: a spreadsheet is not
  text or code, and CSV and TSV would sit beside files they no longer share a reader with.

**14.22 The "it compares" sentence** (`COMPARES`, used by every unsupported-format message; the
owner's 13.18 is the current one):

- **Option A (recommended):** "It compares PDF, Word (DOCX and DOC), ODT and RTF files,
  spreadsheets (XLSX, XLS, ODS, CSV and TSV), text and code files, images (PNG, JPG, WEBP) and SVG
  files."
- Option B: the same with the five formats written out without the word "spreadsheets": "It
  compares PDF, Word (DOCX and DOC), ODT, RTF, XLSX, XLS, ODS, CSV and TSV files, text and code
  files, images (PNG, JPG, WEBP) and SVG files."
- Option C: leave it as it is until the readers are built. Cost: the message would not name
  formats the site compares.

**14.23 The pairing refusal** (`cannotPair`; the owner's 13.19 is the current one):

- **Option A (recommended):** "These two files can't be compared with each other. Choose two files
  of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two spreadsheets, two text or code files,
  two images, or two SVG files."
- Option B: name the formats: "… two PDF, DOCX, DOC, ODT, RTF, XLSX, XLS, ODS, CSV or TSV files,
  two text or code files, two images, or two SVG files."
- Option C: leave it as it is.

**14.24 The About section's format sentence** (`aboutFormats`; the owner's 13.21 is the current
one):

- **Option A (recommended):** "It compares PDF and Word (DOCX and DOC) files, ODT and RTF files,
  spreadsheets (XLSX, XLS, ODS, CSV and TSV), text and code files (plain text, Markdown, and many
  kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files."
- Option B: the same with "XLSX, XLS, ODS, CSV and TSV files" in place of "spreadsheets (…)".
- Option C: leave it as it is.

**14.25 The message of a file over the cell limit** (the number is read from `LIMITS`, as every
other limit message does):

- **Option A (recommended):** "This spreadsheet has 1,200,000 cells. DiffDoc compares spreadsheets
  up to 1,000,000 cells."
- Option B: one message per format: "This XLSX file has 1,200,000 cells. DiffDoc compares files up
  to 1,000,000 cells."
- Option C: the existing size message only ("This file is 27 MB. DiffDoc compares files up to 50
  MB."). Cost: a 27 MB file under 50 MB would be refused without saying why.

**14.26 The Known limits lines for spreadsheets.** A fifth group, "Spreadsheets", beside the four
that exist (26 lines today). The plan proposes these lines; every one is the owner's to approve or
change:

- "In a spreadsheet, charts, pivot tables, conditional formatting, data validation, comments,
  merged cells, hidden rows and columns, sheet protection and defined names are not compared."
- "In a spreadsheet, macros, embedded objects, controls and links to other files are never run or
  opened."
- "Formulas are never calculated: DiffDoc compares the formula as written and the value the file
  stored, so a value another program recalculated can show as a change."
- "When two sheets share no row in the same order, DiffDoc compares the rows by position, so a row
  added or removed there can show as many cell changes." (only if 14.7's option A is taken)
- "CSV and TSV files are read as UTF-8; in a file saved in another encoding, some letters may show
  as U+FFFD." (only if 14.10's option A is taken; the text line already says this for text and code
  files)

Options: **A (recommended): the group with the lines above**, worded as the owner approves;
B: the lines joined to the existing "Files and sizes" group; C: no new lines (the group is not
added), at the cost of the site not saying what it leaves out.

**14.27 The three text switches for cells** (Ignore spacing, Ignore capitals, Ignore punctuation).

- **Option A (recommended): they apply to text cells only**, as they do to text everywhere else; a
  number, a date, a boolean, an error or a formula is never hidden by them. Cost: none; it is the
  existing rule.
- Option B: they apply to cells and to **formulas as text** (a formula written with another
  spacing is not a change). Cost: a formula's spacing is part of the formula; a real edit could be
  hidden.
- Option C: a spreadsheet result has **no switches**. Cost: a file saved again with different
  spacing in its text cells shows changes the user cannot hide.

**14.28 "Ignore number formatting"** (1000 against 1,000, or a date shown another way with the same
stored value).

- **Option A (recommended): no switch of its own.** "Ignore formatting" already hides a change that
  is only a number format. Cost: none.
- Option B: a fifth switch, "Ignore number formatting", that hides a number-format change even when
  Ignore formatting is off. Cost: one more switch on the row and one more meaning to explain.

**14.29 The answer key's pairs.** (Section 11.1: 103 pairs, 58 find-it, 17 leave-alone, 28 safety.)

- **Option A (recommended): the list of section 11.1 as it is**, with the three pairs that need an
  answer (a recalculated cached value, a CSV against a TSV, a sheet's order in the file) made only
  after 14.6, 14.11 and 14.13 are answered.
- Option B: a smaller first list (the cell, row, column and sheet pairs of each format, and the
  safety pairs), with the rest added as the parts are built. Cost: fewer pairs at the start, and a
  later decision for the rest.
- Option C: the list plus the pairs that come from real files (14.30).

**14.30 Real files from public places in the answer key.** The probes read 25 real files from the
Apache POI test data and the LibreOffice core repository (appendix A.1).

- **Option A (recommended): commit a handful of them as pairs** (for example the fake zip
  `deep-data.xlsx` as a safety pair and the partial-sector workbook as a leave-alone pair), after
  their licences are checked and recorded in `answer-key/CREDITS.md`. Cost: a licence check per
  file, and files that are not reproducible by the generator.
- Option B: no real file is committed; every pair is made by the generator. Cost: the readers are
  checked only on files the generator writes, which is the risk Stage 13 recorded.

**14.31 The pairs made with a real office program.** LibreOffice is not installed (`soffice` is not
found on this machine).

- **Option A (recommended): the owner installs LibreOffice himself and the four "real producer"
  pairs of section 11.2 are made and committed as files**; nothing in the repository calls it.
  Cost: the owner's time.
- Option B: no pair from a real office program in this stage. Cost: the readers are checked only on
  hand-built files, as Stage 13's four open pairs still are.
- Option C: the developers install LibreOffice. Cost: not proposed: the project's rule is that the
  owner installs it and no password is ever asked for or typed (13.16).

**14.32 What the exports show for a sheet.** (Section 9.3.)

- **Option A (recommended): the change list and the changed cells, as the exports do for text
  today**: the HTML export draws the changed cells as a small table, the PNG draws the changed
  places side by side, the PDF report lists every change with its location and values, and no
  export draws a whole grid. Cost: the least work and the same shape as the other formats.
- Option B: the HTML export also draws **the whole sheet as a table** (up to a size). Cost: a big
  file makes a very large export.
- Option C: the exports draw a **picture of the grid** around each change. Cost: a drawing
  component of its own and the 16-megapixel cap to respect.

---

## 13. Risks

- **No file from a real producer was measured end to end.** The probes read 25 real files from two
  public repositories, but every reader is a probe in `/tmp`, not the engine's; and no file written
  by Microsoft Excel was measured (the Apache POI and LibreOffice files are what was available).
  The first thing each reader part must do is read a file from a real producer (question 14.31).
- **The shared language must grow** (labels, a location form, a content type) for the first time
  since Stage 12. Every label, content type and location form is a question; a wrong answer here is
  expensive to undo, because the card type is built from the catalogue.
- **A cell-by-cell comparison on a big sheet is a new kind of work for the engine.** The measured
  costs (1,000,000 cells: 5.4 s to read, about 1 s to compare, 268 MB) are within the project's
  bounds, but a sheet whose rows repeat is the weak spot of the alignment (question 14.7), and the
  engine's own `align` took 62 s on one such sheet.
- **The Stage 13 container check refuses a real workbook** (section 6.3). Until 14.15 is answered
  and built, an XLS reader on `inspectContainer` would refuse real files.
- **An XLS reader is the most intricate of the four.** The BIFF8 records, the `SST` with its
  `CONTINUE` records and the `RK` encodings are all needed; the probe read five real files, but a
  real producer writes records the probe does not know (`EXTERNSHEET`, `SUPBOOK`, `PRECISION`,
  charts, drawings).
- **Formula tokens in an XLS file are not text.** Comparing a formula as it is stored works for
  XLSX and ODS (text) and for XLS (tokens), but the two forms cannot be compared with each other,
  which is one more reason the pairing rule keeps the formats apart (14.11).
- **A spreadsheet can hold far more than cells**: charts, pivot tables, conditional formatting,
  data validation, comments, macros, controls, embedded objects and outside links. Every one is
  left out, and every one needs a Known limits line (14.26); a user who compares two budgets that
  differ only in a chart will see "No differences found."
- **A recalculated file** (the same formulas, another cached value) can show many changes; the
  answer to 14.6 decides whether that is right.
- **The ODS repeat attributes are a real memory risk** if a reader ever expands them: three of the
  five real ODS files declare a million rows or more.
- **The CSV delimiter guess can be wrong** for a file whose first line has no delimiter (a title
  line) or mixed delimiters. The rule of 14.11's sub-question (the ending decides the format, the
  bytes decide the delimiter) makes the failure a wrong delimiter rather than a refusal, and a
  Known limits line can say so.
- **A library would bring its own risks** (section 7): the npm package is four years old with an
  unfixable advisory; the fixed version lives on a vendor's server; `exceljs` carries three
  advisories and 11 `Function(` calls in its bundle; `node-xlsx` carries an `innerHTML`; `d3-dsv`
  builds code from strings. The recommendation avoids all of them at the cost of writing four
  readers.
- **The answer key's files made by the generator may not look like real files**, so 0 / 0 on them
  does not prove the readers are right on a real workbook (the risk Stage 13 recorded).
- **The local pre-commit hook leaves three time-bound web tests out** (SPEC decision 207); they
  always pass on GitHub. If one of them blocks a Stage 14 commit, the rule is Stage 12's: retry on
  an idle machine and report it; never change a test, a timeout, a wait or a bound.

---

## 14. The parts

Rules for every part (as in Stages 8 to 13): its own branch from the last accepted one, its own
commits through the pre-commit hook, its own report in `review-shots/`. It runs `npm run check` and
the browser checks for what it touched, runs the sync command, and stops. **No part starts the
next. No existing `expected.json` changes. A part that cannot meet its done-when stops and tells the
owner rather than lowering a bound or weakening a check.** **No part after A starts before the
owner has answered section 12.**

### Part A: the plan (this document)

**Goal:** the plan for Stage 14, with every fact measured.

**Files touched:** `docs/STAGE14_PLAN.md` (new).

**Done when:** the plan exists; the owner's decisions of section 1 are in it word for word with
their source; every probe is in it with its raw output (appendix A and
`review-shots/s14-plan/`); and the questions of section 12 are answered by the owner and written
into the plan as a section 1a, as Stage 12's and Stage 13's plans do.

### Part B: the front desk and the shared language

**Goal:** DiffDoc knows the five formats from their bytes and names, and the shared language can
carry a spreadsheet.

- The types from the bytes: XLSX by the package (`xl/workbook.xml` in the file list), ODS by the
  package's first `mimetype` entry, XLS by the container signature and a `Workbook` (or `Book`)
  stream whose first record is a BIFF `BOF`, CSV and TSV by their endings.
- The endings, the pairing rule of 14.11's answer, the detection rule of 14.11's sub-question, the
  limits of 14.17 to 14.19, and the password refusals of 14.12.
- The shared language: the labels, the location form and the content type of 14.1 to 14.4, with the
  card type growing with the catalogue, and `packages/engine/src/model/sheet.ts`.
- The wording of 14.22 to 14.25, approved by the owner before it goes on the site.
- The tests: a file of each format is recognised under its own ending; every other ending keeps
  today's exact answer (the matrix of `packages/engine/src/intake/misnamedFiles.test.ts` grows by
  the new endings, and its old lines do not change); no existing pair's answer changes.

**Done when:** each of the five formats is recognised from its bytes and refused when its bytes are
another format; the pairing rule is in one function; the new limits are in `LIMITS`; `npm run
check` is green.

### Part C: the XLSX reader

**Goal:** an XLSX pair is read into the shared language.

- The reader of 14.16's answer, in `packages/engine/src/readers/xlsx/`: the package reader, the XML
  parser and the OPC relationships already shipped; the sheets through the relationships (both the
  Transitional and the Strict relationship types), the shared strings, the styles and number
  formats, and the cells (value, formula as written, cached value, style index, merged cells as one
  cell in the top-left corner).
- The bounds: the three zip limits, the XML depth, the cell limits, the shared-string count.
- The tests: the real files of this plan and their answers; the zip limits; the XML rules; a macro
  part, an outside link, an embedded object, an ActiveX part and a DDE formula are never unpacked
  or run (with the marker-file proof of Stage 12's `unsafe-45`).

**Done when:** the reader reads the plan's real XLSX files with the numbers of section 6.1, refuses
the hostile shapes of section 8.3 with the existing messages, and never unpacks a part it does not
name (a test counts the parts unpacked, as `Package.unpacked` allows today).

### Part D: the ODS reader

**Goal:** an ODS pair is read into the shared language.

- The reader in `packages/engine/src/readers/ods/`: `content.xml` for the tables, rows and cells,
  `styles.xml` for the cell styles and number formats, `meta.xml` for the properties.
- The repeats: `table:number-rows-repeated` and `table:number-columns-repeated` are counted and
  never expanded; a trailing run of empty repeats is dropped; a repeat that would exceed the cell
  limit is refused.
- The tests: the plan's real ODS files; the repeat bomb; a `Basic/` macro folder and an
  `ObjectReplacements/` part are never unpacked.

**Done when:** the five real ODS files read with the numbers of section 6.2, the repeat bomb is
answered in milliseconds, and no part outside the reader's list is unpacked.

### Part E: the XLS reader

**Goal:** an XLS pair is read into the shared language.

- The reader of 14.16's answer, in `packages/engine/src/readers/xls/`: our own bounds on the raw
  bytes (with 14.15's answer), then `cfb` 1.2.2, then **only** the `Workbook` stream; the BIFF8
  records for the sheets, the shared strings (with `CONTINUE`), the cells and the formats; a
  `FILEPASS` record refuses the file before any cell is read; `SUPBOOK` and `EXTERNSHEET` are
  skipped.
- The tests: the plan's real XLS files and their answers; the hostile containers of Stage 13's
  list; a macro storage is never taken out of the container; the real partial-sector workbook of
  section 6.3 is read (or refused, as 14.15 decides).

**Done when:** the five real files read with the numbers of section 6.3, a test proves `cfb` is
never called on a container that fails our own check (as the DOC reader's test does), and no stream
other than `Workbook` is taken out.

### Part F: the CSV and TSV reader

**Goal:** a CSV or TSV pair is read into the shared language.

- The parser of section 6.4 (RFC 4180 quoting, lenient on a broken quote, CR, LF and CRLF as a row
  break), the delimiter rule of 14.11's sub-question, the encoding rule of 14.10's answer, the
  header rule of 14.9's answer.
- The tests: the plan's real CSV and TSV files (including the tab-separated `.csv` and the
  broken-quotes file), the generated million-cell file, and the safety pairs.

**Done when:** the seven real files read with the numbers of section 5.2, and the parser's speed on
a million cells is measured in the part's report.

### Part G: the comparer (cells, rows, columns, sheets)

**Goal:** two workbooks are compared cell by cell, and a row or column insert is one change.

- The alignment of section 4: the used range, the row keys, the anchors, the gaps, the budget and
  the fallback of 14.7's answer; the column alignment; the cell pass.
- The cards of section 3.2 with the answers to 14.1 to 14.6; the groups; the significance; the
  switches of section 10.
- The tests: the alignment's answers on the measured cases (one row inserted at the top, in the
  middle, a sorted-again sheet, a sheet of repeated rows), the cost on a million cells, and the
  cancel signal.

**Done when:** a row insert in a sheet of unique rows gives one Row added (or one group) and no
cell changes below it; the measured costs of section 4.3 are reproduced in the part's report; and
no existing pair's answer changes.

**Notes from Part E** (to settle there; no decision in them):

- A formula must be compared by its place, so an inserted row does not make every formula below it
  a change.
- A number saved with 15 digits against 17.
- An empty text against an empty cell.
- How a changed default look is shown (14.56).
- `sameLook` takes the two cells' values (14.64).
- The cells of a sheet are not always in row order (a merged range's new top-left cell may come
  after a cell of its row).

**Notes from Part F** (to settle there; no decision in them):

- The separator of each file is chosen from that file's own bytes (14.76), so the two files of one
  pair can be read with different separators: one file holds a comma or a semicolon in its text
  as often as the separator and the other has not (the made files m07, m18 and m25 and a TSV of
  one column of text with commas, of the Part F report's round 2, where the rule of 14.76 chooses
  the wrong separator).
- Every value of a CSV or a TSV is text (14.9), so "1" against "1.0" and "02/01/2025" against
  "2025-01-02" are changes of text.
- The reader has no column limit: one line of a million fields is one row of a million columns,
  and a cell may hold the whole file (LibreOffice cuts a cell at 65,535 characters). The reviewer's
  answer of 2026-12-27: no limit in the reader, for the columns or for the size of a cell; a sheet
  of a million columns must not hang the comparer.
- A value that repeats is one object shared by its cells, so a comparer must not change a cell's
  value in place.
- An expected answer built from LibreOffice's reading of a CSV differs from the reader's in these
  kinds (the Part F report and its round 2): a field with spaces and a quote that never closes,
  the "sep=" line, the cut at 65,535 characters, and a stray quote that LibreOffice carries on to
  the next fields of its line, where the reader keeps it inside its own field. LibreOffice's
  joining of lines at a quote it cannot pair is the reader's rule since round 2 (a stray quote and
  then a line break). One line break at the end of a quoted cell: LibreOffice 26.2.7.3 cuts it
  (sc/source/ui/docshell/impex.cxx, "some dodgy CSVs have a trailing linefeed in each token"), read
  through cell.String as well as getDataArray, and the reviewer's LibreOffice, read through
  cell.String, keeps it, as the reader does.

**Notes from Part G1 for G2** (to settle there; no decision in them):

- The separators of a CSV pair (the first note from Part F above):
  when the two files of a CSV pair are read with different separators, try both files with each of the two and take the reading in which the most rows are the same.
- Nothing calls `compareSheets` yet (`packages/engine/src/compare/sheets.ts`): G2 joins it to
  `compare.ts` and the worker, with the cancel signal (the comparer checks it in every long loop),
  the hidden counts of the switches and the kept files of a comparison again (decision 170).
- The speed of the comparer alone on eleven cases of a million cells, three runs each, each run
  started when a fixed piece of work took 1.3 s or less on the machine (`review-shots/s14-g.md`):
  every run is under 30 s (the slowest 14.50 s); every value of one column changed is over the 5 s
  aim in all three runs (6.81, 6.04 and 5.28 s); one row of a million columns, a million rows of one
  column and a million formulas with a row inserted at the top peak at 1,211 to 1,350 MiB, over the
  1 GB aim, of which the process holds 225 to 423 MiB before the comparison starts (the two models
  and Node itself). The comparer alone was measured, not the readers or the worker.
- The cancel: the comparer looks at the signal at least every 8,192 cells, lines, tokens or cards
  in each long loop, and every 65,536 comparisons in its sorts. In three runs of the eleven cases
  and of a sheet whose every number changed, every time over 1 s between two looks held a pause of
  the garbage collector of nearly its length, and outside the pauses the longest time between two
  looks was 686 ms, on a slow minute of the machine; a single pause was up to 6,118.23 ms, and
  nothing can look at the signal during it. Of 120 cancels at ten moments of each case, one stopped
  2,000.7 ms late (`review-shots/s14-g.md`).
- The known kind: the first row taken out of a sheet of two or three rows can give other cards,
  because the columns lose their header and half or a third of their values with it and can then
  be paired another way (4 of the 2,000 random rows taken out in the last run of the random
  proof, `review-shots/s14-g.md`).
- Several edits at once (G1's round 2, `compare/sheetEdits.test.ts`): of 10,000 tables with a
  heading row, each with rows removed and added, quantities edited, and by the seed a row moved, a
  column added or removed and a row typed at the end, 9,943 give exactly the cards the edits make
  (99.28% with 10 rows, 99.04% with 40 and 99.97% with 200), and so do 10,000 of 10,000 tables
  sorted again with one quantity edited. Every wrong answer is of one kind: a row removed and a row
  added that hold at least half of the same typed values, one of them held by no other row (a city,
  yes or no, and a quantity no other row has), which rule 2a of the review of 2026-12-29 reads as
  one row moved with its other cells changed (`review-shots/s14-g-round2.md`).
- What LibreOffice changes when it saves a file again (the real files of G1): it drops the
  author and writes a new date (a Document property changed card), computes `NOW()`, `TODAY()`,
  `INDIRECT` and the like again, turns a reference past column IV of an XLS into `#REF!`, writes an
  error or a boolean constant as a formula, writes the number formats an ODS formula borrows, and
  writes `_xlfn.` before some function names, which the XLS reader keeps
  (`FormulaEvalTestData.xls`: `_xlfn.ERROR.TYPE`); since G1's round 2 the comparison reads `_xlfn.`
  and `_xlws.` before a function's name as no part of the formula.
- `TAX2026` in an XLSX formula is read as the cell in column 13,570, as Excel reads it, and in an
  XLS or an ODS as a name. The owner's answer of 2026-12-29: TAX2026 is a cell in Excel, so no name
  can be written like that.
- A row or a column added or removed that holds only spaces or punctuation is Minor and is hidden
  by the switch that leaves it empty; one that holds nothing at all is Minor and is hidden by Ignore
  spacing alone (12.9).

### Part H: the views, the exports and the home screen

**Goal:** a spreadsheet result is drawn, exported and listed on the home screen.

- The views of 14.20's answer: the grid, the marks, the sheet picker, the window for a big sheet;
  Text View and Raw Changes as they are.
- The exports of 14.32's answer.
- The home screen's card of 14.21's answer, shown only when the readers are built.
- The Ignore row of section 10, the File details panel (the sheet count and the cell count), the
  browser checks (the walk, the exports check, the privacy proof, the states check, the safety
  check).

**Done when:** a spreadsheet result shows the four views and jumps to a change in each; the four
exports carry the same changes as the screen; the privacy check sees no request leave the origin.

**Notes from Part F** (to settle there; no decision in them):

- A cell of a CSV or a TSV may hold the whole file, and the reader has no limit on the size of a
  cell (the reviewer's answer of 2026-12-27): how a very long cell is drawn.
- The reader has no column limit (the reviewer's answer of 2026-12-27): a sheet of a million columns
  must not hang the page.

**Notes from Part G1** (to settle there; no decision in them):

- `compareSheets` gives the pairing as plain data beside the cards (`WorkbookPairing`: the sheets
  paired, and for each pair its rows and its columns as runs, lines added, lines removed, the last
  line each side lined up and the lines paired by their place), for the grid that shows the two
  sheets side by side. Since G1's round 2 the pairing of an axis also names the last pair of lines
  lined up that are not moved (`lined`, past which a line moves as that line did, rule 3a of the
  review of 2026-12-29) and the columns past it read as cells (`asCells`, 14.85).
- The group ids are written `sheet N · ` and what the group is (`row 6 moved and changed`, `rows
  moved`, `columns moved`, `results recalculated`, `same change 1`, `same formatting 1`, `rowAdded
  4`).
- A Row or Column added or removed card's value is the line's values joined with " | ", the cells
  with no value left out; a line with no value has no value on its card.
- The Cell changed detail holds the kind of each value, the words of a text that became another
  text, and the old formula, the new formula and the old formula rewritten through the pairing.
- A Sheet moved card holds the old and the new place among the tabs.
- The words "Border" and "Alignment" in the web's list of property words were added only so that
  the site compiles; no spreadsheet card reaches the site in G1.
- The values of a Formatting changed card on a cell are the words of `lookValue`
  (`compare/sheetLook.ts`: "bold" and "not bold", "italic" and "not italic", a colour as its code):
  they reach the site as they are.
- The whole file's Formatting changed card (14.81) has an empty detail text.
- The order of the cards: the sheets in the new file's order, a removed sheet at its old place, and
  in each sheet its own card, its columns and then its rows one by one.

### Part I: the limits and the wording

**Goal:** the limits of 14.17 to 14.19 are in `LIMITS`, and the wording of 14.22 to 14.26 is on the
site, word for word as the owner approved it.

**Done when:** every limit message reads its number from `LIMITS`; the Known limits group is the
owner's; the tests that say "no line is written twice" and "every number comes from LIMITS" still
pass.

**Notes from Part E** (no decision in them): every Known limits line promised so far, with its
number.

- 14.6: a stored value that differs between the two files is a change, also when the formula is the
  same (the line of 14.26).
- 14.7: the rows inside a gap the alignment cannot match are compared by their position.
- 14.10: a CSV or TSV in another encoding with no byte order mark (the line that already covers
  text files).
- 14.14: the pictures in a sheet are not compared.
- 14.26: what section 3.5 lists as not compared.
- 14.48: a format on empty ODS cells outside the sheet's data area is not shown.
- 14.61: the extra theme colours of an XLS (the XFEXT records) are not read.
- 14.61: a format that only a row or a column of an XLS or an XLSX names, on an empty cell the file
  does not write, is not shown.
- 14.67: the number format an ODS formula borrows from the cells it uses is not read.
- 14.67: the look a program gives to the output of a pivot table is not read.
- 14.69: the folder of a linked workbook is not read.
- 14.71: a date in an ODS that names no date format is read with no number format.
- 14.73: a formula of an XLS that cannot be read with certainty is compared by the codes the file stores.

**Notes from Part F** (no decision in them): what a Known limits line could say about CSV and TSV.

- The separator is chosen from the first 100 lines that are not blank, unless the first line is
  "sep=" and one character (14.75, 14.76): the one that stands the same number of times on the
  most of those lines wins when it does on 60% of them, and otherwise the first line decides, so a
  file whose lines hold a comma or a semicolon in their text as often as the separator may be read
  with the wrong separator.
- A file that starts with a UTF-32 byte order mark is read as UTF-16 (14.10 names UTF-8 and
  UTF-16 alone).
- The cell limit of a CSV or a TSV is checked against `LIMITS.sheetCells` and `LIMITS.fileCells`,
  and its message is `MESSAGES.spreadsheetTooManyCells` with the file's real number, so it reads
  its number from `LIMITS`.

**Notes from Part G1** (no decision in them): what a Known limits line could say about the
comparison of spreadsheets.

- Taking out the first row of a sheet of two or three rows may pair the columns another way.
- A row removed and a row added elsewhere that hold at least half of the same values, one of them
  held by no other row, are read as one row moved with its other cells changed.
- The rows (or the columns) of a gap whose values are each held by more than 64 lines are paired by
  their place (14.7).
- Two numbers are the same when they are the same at 15 digits (14.84), and a number is the same as
  a date that stores it.
- What LibreOffice changes when it saves a file again (the note about LibreOffice's saves among
  the notes from Part G1 under Part G) shows as changes when its copy is compared with the file it
  was saved from.

### Part J: the answer key

**Goal:** the pairs of 14.29's answer are made, scored and at 0 / 0.

- `tools/answer-key/generate.py` writes the XLSX, ODS, CSV and TSV pairs itself (a zip of XML parts,
  text), and writes the XLS container's bytes itself (the header, the FAT, the directory and the
  mini-FAT), with no new Python package.
- `answer-key/scored.json` and the `READ` list of `scripts/eval.mjs` grow by the new names.
- The real files of 14.30's answer and the LibreOffice pairs of 14.31's answer, when they exist.

**Done when:** `npm run eval` scores the new pairs at 0 missed changes and 0 false alarms, and no
existing `expected.json` changed.

### Part K: the safety

**Goal:** the hostile pairs are read or refused with the answer key's answer, and nothing is ever
run.

- The safety pairs of section 11.1; the marker-file proof for a macro in each of the three binary
  formats; the browser safety check and the stress suite learn the new formats.
- The release check (`scripts/check-release.mjs`) is run on the built site: with the recommendation
  of 14.16's option A there is no new library, so the allow-list of 26 matches must not change.

**Done when:** every safety pair answers as the answer key says, the slowest in a measured time;
`scripts/safety-marker.test.mjs` proves no marker file was created and no child process started;
the release check passes.

### Part L: the SPEC, the ROADMAP, CLAUDE.md and the report

**Goal:** the stage is written down where the project keeps its decisions.

- A SPEC decision for Stage 14 (the number after 208), the ROADMAP's Stage 14 line, `CLAUDE.md`,
  `packages/engine/README.md` (the reader libraries table and the comparers row), and the stage
  report in `review-shots/s14.md`.

**Done when:** every doc line that names the formats of an earlier day is brought up to date, the
historical lines stay as they are, and the report holds the final counts.

---

## 15. The open items carried into Stage 14

1. **A table cell over `LIMITS.longLineChars` is not cut** (Stage 12 Part K, round 5; the ROADMAP's
   "Later" list). A spreadsheet's cell is not a line either, and nothing in this stage changes it;
   a very long cell in a sheet would be drawn whole, as a table cell is today. That is a question
   for the views part (14.20's sub-question covers the window, not the long cell), and the plan
   does not decide it.
2. **Stage 11 Part H2 (the live checks), Part I (the launch), the owner's phone test and the
   owner's NVDA test all come after Stage 15** (the owner's decision of 2026-11-24).
3. **The four answer-key pairs made with LibreOffice** (`real-01` to `real-04`, Stage 13's 13.16)
   are still not made; `soffice` is not installed. Stage 14's own four pairs (14.31) wait on the
   same thing.
4. **The IgnoreRow one-second waits** (SPEC decision 207): the local pre-commit hook leaves out
   three time-bound web tests by their full names. They are only looked at again if they keep
   blocking a Stage 14 commit; the tests, their timeouts and their waits are not changed.
5. **The docs' references to old commit numbers** (the history was rewritten on 2026-12-16): every
   commit number written before that day points to the private archive `diffdoc-old`. This plan
   names only commits of the public repository (`85fc348`, the head of `claude/s13-k`).

---

## 16. What is NOT in Stage 14

- **PPTX and ODP** are Stage 15. **EPUB, EML, MSG and XPS** are "later, maybe". **PST, INDD, PUB,
  PAGES, KEY, NUMBERS, MOBI and AZW3** are not planned.
- **Images and Vector stay exactly as they are** (the owner's decision 3 of 2026-11-24).
- **A spreadsheet compared with a document** (a CSV against a Word table, an XLSX against a PDF)
  stays out, as "Word against PDF" does (locked decision 6).
- **The optional server helper** stays out (locked decision 7).
- **The JSON path engine and the XML element engine** stay in "Later".
- **Calculating a formula** stays out for good: DiffDoc reads what the file stored.
- **No new label, content type or location form** unless the owner answers 14.1 to 14.4 with one.
- **No existing `expected.json` changes**, and **the protected files never change**
  (`packages/engine/src/compare/txt-golden.json`, `apps/web/src/export/golden`, `apps/web/csp.ts`,
  `apps/web/public/_headers`, `apps/web/vite.config.ts`).
- **No change to any test, timeout, wait or bound** to make a check pass.
- **No dependency is added** unless the owner answers 14.16 with option B, C or D.

---

## Appendix A: the raw output of every probe

Every command was run on the development machine on 2026-12-16, in `/tmp/s14-probe` (outside the
repository, with its own `node_modules`). Node was 22.23.2 and npm 10.9.8. The whole output files
and the probe scripts are copied into `review-shots/s14-plan/` under the names given in each
section. The load average was 0.60 when the probes started and 0.00 when they ended
(`/proc/loadavg`, both readings in A.12); it was not read between the probes.

### A.1 The real files the probes read, and where they came from

```
$ cd /tmp/s14-probe/real && ls -l
-rw-rw-r-- 1 kawai kawai    7928 Dec 16 08:35 50755_workday_formula_example.xlsx
-rw-rw-r-- 1 kawai kawai 2698159 Dec 16 08:35 58325_db.xlsx
-rw-rw-r-- 1 kawai kawai 2638848 Dec 16 08:35 Basic_Expense_Template_2011.xls
-rw-rw-r-- 1 kawai kawai  178176 Dec 16 08:35 FormulaEvalTestData.xls
-rw-rw-r-- 1 kawai kawai 2859963 Dec 16 08:35 LIBRE_OFFICE-116306-0.xlsx
-rw-rw-r-- 1 kawai kawai   20391 Dec 16 08:35 SampleSS.ods
-rw-rw-r-- 1 kawai kawai    9112 Dec 16 08:35 SampleSS.xlsx
-rw-rw-r-- 1 kawai kawai   13824 Dec 16 08:35 Simple.xls
-rw-rw-r-- 1 kawai kawai   30720 Dec 16 08:35 SimpleMacro.xls
-rw-rw-r-- 1 kawai kawai   13796 Dec 16 08:35 SimpleMacro.xlsm
-rw-rw-r-- 1 kawai kawai  964835 Dec 16 08:35 deep-data.xlsx
-rw-rw-r-- 1 kawai kawai 4746305 Dec 16 08:35 ex45698-22488.xls
-rw-rw-r-- 1 kawai kawai   81932 Dec 16 08:37 08_gap-every-five-years.tsv
-rw-rw-r-- 1 kawai kawai    5488 Dec 16 08:37 2014_apple_stock.csv
-rw-rw-r-- 1 kawai kawai  221281 Dec 16 08:37 document_with_two_images.ods
-rw-rw-r-- 1 kawai kawai    3858 Dec 16 08:37 iris.csv
$ ls -l real/lo
-rw-rw-r-- 1 kawai kawai  99592 Dec 16 08:36 MissingPathExternal.xlsx
-rw-rw-r-- 1 kawai kawai   7768 Dec 16 08:36 ProtecteSheet1234Pass.xlsx
-rw-rw-r-- 1 kawai kawai  11076 Dec 16 08:36 XlStartupExternal.xlsx
-rw-rw-r-- 1 kawai kawai  12433 Dec 16 08:36 activex_checkbox.xlsx
-rw-rw-r-- 1 kawai kawai  11190 Dec 16 08:36 button-form-control.xlsx
-rw-rw-r-- 1 kawai kawai  10552 Dec 16 08:36 basic-cell-content.ods
-rw-rw-r-- 1 kawai kawai   9433 Dec 16 08:36 cachedValue.ods
-rw-rw-r-- 1 kawai kawai   9782 Dec 16 08:36 change-tracking.ods
-rw-rw-r-- 1 kawai kawai   3971 Dec 16 08:36 fdo48621_broken_quotes.csv
-rw-rw-r-- 1 kawai kawai     97 Dec 16 08:36 numberformat.csv
-rw-rw-r-- 1 kawai kawai  31992 Dec 16 08:36 tdf150452.csv
-rw-rw-r-- 1 kawai kawai     63 Dec 16 08:36 testTdf82254-csv-bom.csv
```

Where each file comes from (every address was fetched on 2026-12-16 and answered 200):

- Apache POI test data, `https://raw.githubusercontent.com/apache/poi/trunk/test-data/spreadsheet/<name>`:
  `SampleSS.xlsx`, `50755_workday_formula_example.xlsx`, `deep-data.xlsx`,
  `LIBRE_OFFICE-116306-0.xlsx`, `58325_db.xlsx`, `Simple.xls`, `SimpleMacro.xls`,
  `FormulaEvalTestData.xls`, `Basic_Expense_Template_2011.xls`, `ex45698-22488.xls`,
  `SampleSS.ods`, `SimpleMacro.xlsm`. The directory listing came from
  `https://api.github.com/repos/apache/poi/contents/test-data/spreadsheet` (836 entries: 419
  `.xls`, 353 `.xlsx`, 14 `.xlsm`, 11 `.xlsb`, 1 `.ods`).
- LibreOffice core, `https://raw.githubusercontent.com/LibreOffice/core/master/sc/qa/unit/data/<path>`:
  `ods/cachedValue.ods`, `ods/change-tracking.ods`, `ods/basic-cell-content.ods`,
  `ods/document_with_two_images.ods`, `csv/fdo48621_broken_quotes.csv`, `csv/tdf150452.csv`,
  `csv/testTdf82254-csv-bom.csv`, `csv/numberformat.csv`, `xlsx/ProtecteSheet1234Pass.xlsx`,
  `xlsx/MissingPathExternal.xlsx`, `xlsx/XlStartupExternal.xlsx`, `xlsx/activex_checkbox.xlsx`,
  `xlsx/button-form-control.xlsx`. The directory listing came from
  `https://api.github.com/repos/LibreOffice/core/contents/sc/qa/unit/data/ods` (301 `.ods` files,
  4,844,640 bytes in all) and `.../csv` (9 files).
- Three public data files: `https://raw.githubusercontent.com/mwaskom/seaborn-data/master/iris.csv`,
  `https://raw.githubusercontent.com/plotly/datasets/master/2014_apple_stock.csv` and
  `https://raw.githubusercontent.com/jennybc/gapminder/main/data-raw/08_gap-every-five-years.tsv`.
- The SheetJS test-file repository (`https://github.com/SheetJS/test_files`) could not be used: the
  GitHub API answered `{"message":"Repository access blocked","block":{"reason":"private_information"}}`.

The files the probes **made** are in `/tmp/s14-probe/gen/` and are not committed: `sheet-200k.xlsx`,
`sheet-1m.xlsx`, `sheet-2m.xlsx` and `sheet-5m.xlsx` (`gen/make-xlsx.py`); `xlsx-huge-dimension.xlsx`
and `ods-repeat-bomb.ods` (`gen/make-hostile.py`); and `xlsx-500-sheets.xlsx`, `xlsx-1m-sst.xlsx`,
`xlsx-dde.xlsx`, `xlsx-deep-xml.xlsx`, `xlsx-zip-bomb.xlsx`, `big.csv` and `cp1252.csv`
(`review-shots/s14-plan/gen-other-files.py`, which holds the three generators that were one-off
commands in the session).

### A.2 The front desk today, and the Known limits (raw)

`review-shots/s14-plan/frontdesk-output.txt` holds the whole output of
`node /tmp/s14-probe/probe-frontdesk.mjs`; its three parts are quoted in section 2.3. The Known
limits were counted with the engine's own messages:

```
$ cd "/home/kawai/comparison web" && node -e "
import('./packages/engine/src/model/messages.ts').then(({MESSAGES})=>{
  const g=MESSAGES.knownLimitGroups;
  console.log('groups',g.length,'total lines',g.reduce((a,x)=>a+x.lines.length,0));
  for(const x of g) console.log(' -',x.heading, x.lines.length);
});"
groups 4 total lines 26
 - Scanned pages 15
 - Pictures 3
 - Files and sizes 4
 - Word 4
```

### A.3 The XLSX probe (our own reader)

`review-shots/s14-plan/own-xlsx-output.txt` (the run after the attribute fix) and
`probe-own-xlsx.mjs`. The command:

```
$ for f in real/SampleSS.xlsx real/50755_workday_formula_example.xlsx real/LIBRE_OFFICE-116306-0.xlsx \
    real/lo/MissingPathExternal.xlsx real/SimpleMacro.xlsm; do node probe-own-xlsx.mjs "$f"; done
```

One line of the output (the 664,571-cell file), in full:

```
{"file":"real/LIBRE_OFFICE-116306-0.xlsx","bytes":2859963,"zipEntries":18,"declaredUnpacked":28111929,
 "interestingParts":[],"externalRelationships":[],"sheetNames":["Documents Per Project","Documents Analysis"],
 "date1904":false,"sharedStrings":21243,"numFmts":1,"cellXfs":28,"fonts":7,"sheetParts":2,"cells":664571,
 "formulas":0,"sharedFormulaCells":0,"strings":96302,"inlineStrings":0,"numbers":568269,"booleans":0,"errors":0,
 "styled":6852,"merged":0,"rows":5522,"emptyStyled":1648,"unpackedBytesRead":19035063,"msOpen":1.3,
 "msSharedStrings":214.1,"msTotal":3097,"keep":"none","keptCells":0,"peakRssMB":105.2,"heapUsedMB":14.8,
 "sample":[{"sheet":"Documents Per Project","ref":"A1","t":"s","value":"Project ID","style":"7"},
           {"sheet":"Documents Per Project","ref":"B1","t":"s","value":"IA Project Number","style":"7"},
           {"sheet":"Documents Per Project","ref":"C1","t":"s","value":"Project Name","style":"7"}]}
```

Keeping the cells (the same file, three stores):

```
$ node probe-own-xlsx.mjs real/LIBRE_OFFICE-116306-0.xlsx map
{"cells":664571,"keep":"map","keptCells":664571,"msTotal":4486.8,"peakRssMB":254.7,"heapUsedMB":139.2}
$ node probe-own-xlsx.mjs real/LIBRE_OFFICE-116306-0.xlsx columns
{"cells":664571,"keep":"columns","keptCells":664571,"msTotal":4474.8,"peakRssMB":223.8,"heapUsedMB":116.4}
$ node probe-own-xlsx.mjs real/LIBRE_OFFICE-116306-0.xlsx compact
{"cells":664571,"keep":"compact","keptCells":664571,"msTotal":4017.8,"peakRssMB":248.6,"heapUsedMB":81.3}
```

The Strict Open XML file, read after the attribute fix:

```
$ node probe-own-xlsx.mjs real/lo/XlStartupExternal.xlsx
{"sheetNames":["Invoice_sample"],"sheetParts":1,"cells":57,"formulas":54,
 "interestingParts":["xl/externalLinks/externalLink1.xml","xl/externalLinks/_rels/externalLink1.xml.rels"],
 "externalRelationships":[],"unpackedBytesRead":13127,"msTotal":24.2,
 "sample":[{"sheet":"Invoice_sample","ref":"A1","t":"s","value":"CUSTNUMBER,INVOICENUMBER,INVOICEDATE,..."},
           {"sheet":"Invoice_sample","ref":"B1","t":"e","value":"#NAME?","formula":"TRIM([1]!SplitsItems($A1,\",\",COLUMN()-1))"},
           {"sheet":"Invoice_sample","ref":"C1","t":"e","value":"#NAME?","formula":"TRIM([1]!SplitsItems($A1,\",\",COLUMN()-1))"}]}
```

The workbook of that file, to show the Strict namespaces:

```
workbook:xmlns=http://purl.oclc.org/ooxml/spreadsheetml/main xmlns:r=http://purl.oclc.org/ooxml/officeDocument/relationships ...
sheet:name=Invoice_sample sheetId=1 r:id=rId1
externalReferences:
externalReference:r:id=rId2
--- rels ---
Id=rId3 Type=http://purl.oclc.org/ooxml/officeDocument/relationships/theme Target=theme/theme1.xml
Id=rId2 Type=http://purl.oclc.org/ooxml/officeDocument/relationships/externalLink Target=externalLinks/externalLink1.xml
Id=rId1 Type=http://purl.oclc.org/ooxml/officeDocument/relationships/worksheet Target=worksheets/sheet1.xml
```

### A.4 The ODS probe (our own reader)

`review-shots/s14-plan/own-ods-output.txt` and `probe-own-ods.mjs`. The command:

```
$ for f in real/SampleSS.ods real/document_with_two_images.ods real/lo/cachedValue.ods \
    real/lo/change-tracking.ods real/lo/basic-cell-content.ods; do node probe-own-ods.mjs "$f"; done
```

Two lines of the output, in full:

```
{"file":"real/SampleSS.ods","bytes":20391,"zipEntries":17,"mimetype":"application/vnd.oasis.opendocument.spreadsheet",
 "interestingParts":[],"tables":3,"tableNames":["First Sheet","Sheet Number 2","Sheet3"],"rowsDeclared":3145728,
 "cellsDeclared":17408,"cellsExpanded":17408,"formulas":1,"floats":4,"strings":11,"dates":0,"booleans":0,
 "percentages":0,"currencies":0,"times":0,"emptyCells":17393,"coveredCells":0,"cappedRepeats":0,"textParagraphs":15,
 "styleCount":5,"dataStyleCount":33,"meta":{"title":"Sample Spreadsheet","subject":"Spreadsheet for testing",
 "description":"This is a sample spreadsheet, for use when testing things","creator":"Nick Burch"},
 "unpackedBytesRead":30797,"msContent":35.6,"msTotal":53.6,"peakRssMB":82.7,"heapUsedMB":9.6,
 "sample":[{"type":"string","text":"Test spreadsheet"},{"type":"string","text":"2nd row"},
           {"type":"string","text":"2nd row 2nd column"}]}

{"file":"real/lo/cachedValue.ods","bytes":9433,"zipEntries":16,"mimetype":"application/vnd.oasis.opendocument.spreadsheet",
 "tables":3,"tableNames":["inherited_Numbr_Format","volatile","matrix_error"],"rowsDeclared":1048579,"cellsDeclared":54,
 "formulas":19,"floats":16,"strings":0,"dates":6,"booleans":2,"percentages":4,"currencies":2,"times":2,"emptyCells":22,
 "msContent":43.2,"msTotal":59.9,"peakRssMB":82.6,"heapUsedMB":9.3,
 "sample":[{"type":"float","value":"1","style":"ce1","text":"1.00"},{"type":"percentage","value":"2","style":"ce2","text":"200.00%"},
           {"type":"currency","value":"3","style":"ce3","text":"$3.00"}]}
```

### A.5 The XLS probe (our own reader on cfb)

`review-shots/s14-plan/own-xls-output.txt` and `probe-own-xls.mjs`. The command:

```
$ for f in real/Simple.xls real/FormulaEvalTestData.xls real/SimpleMacro.xls \
    real/Basic_Expense_Template_2011.xls real/ex45698-22488.xls; do node probe-own-xls.mjs "$f"; done
```

Two lines of the output, in full:

```
{"file":"real/FormulaEvalTestData.xls","bytes":178176,"inspectVerdict":{"kind":"other"},
 "streamNames":["Workbook","Module1","__SRP_2","__SRP_3","ThisWorkbook","Sheet1","Sheet2","Sheet3","Sheet4","_VBA_PROJECT","dir","__SRP_0"],
 "workbookBytes":158487,"records":5847,"sstRecords":1,"sharedStrings":1249,
 "sheetNames":["EverythingTests","FinanceLibTests","StatsLibTests","misc"],"cells":4953,"formulas":1416,"strings":1508,
 "numbers":1130,"booleans":163,"errors":302,"blanks":434,"rows":876,"styled":0,
 "sample":[{"sheet":"EverythingTests","row":5,"col":0,"kind":"string","value":"DATA SECTION"},
           {"sheet":"EverythingTests","row":5,"col":1,"kind":"string","value":"INTEGRAL"},
           {"sheet":"EverythingTests","row":5,"col":2,"kind":"string","value":"DOUBLE"}],
 "msInspect":2.3,"msOpen":25.1,"msSst":4.8,"msTotal":37.9,"peakRssMB":81.1,"heapUsedMB":15.9}

{"file":"real/ex45698-22488.xls","bytes":4746305,"inspectVerdict":{"kind":"unreadable","reason":"chain"},
 "streamNames":["Workbook"],"workbookBytes":4707390,"records":320884,"sstRecords":32,"sharedStrings":20271,
 "sheetNames":["Informations","Codification","Stations Météo","ND","Table des PITD du AAAA-MM-JJ","Table PITD Simplifiée","Table commune simplifiée"],
 "cells":325380,"formulas":0,"strings":239241,"numbers":5239,"booleans":0,"errors":0,"blanks":80900,"rows":19411,
 "msInspect":6.6,"msOpen":630.3,"msSst":87.5,"msTotal":962.6,"peakRssMB":332.4,"heapUsedMB":113.9}
```

Why the container check refuses that file (the last sector is partial):

```
$ node -e "... (the script in section 6.3) ..."
sector size 512 file bytes 4746305 header 512
full sectors that fit: 9269 | bytes after header: 4745793 | remainder 65
largest sector referenced by the FAT: 9269 | sectors that do not fit in the file: [ 9269 ] count 1
file holds full sectors 0.. 9268
```

`FILEPASS` and the outside-workbook records in the five real files:

```
real/Simple.xls records 600 FILEPASS 0 SUPBOOK 0 EXTERNSHEET 0
real/FormulaEvalTestData.xls records 5847 FILEPASS 0 SUPBOOK 2 EXTERNSHEET 1
real/SimpleMacro.xls records 388 FILEPASS 0 SUPBOOK 0 EXTERNSHEET 0
real/Basic_Expense_Template_2011.xls records 3783 FILEPASS 0 SUPBOOK 1 EXTERNSHEET 1
real/ex45698-22488.xls records 320884 FILEPASS 0 SUPBOOK 1 EXTERNSHEET 7
```

### A.6 The CSV and TSV probe

`review-shots/s14-plan/csv-output.txt`, `csv-output2.txt` and `probe-csv.mjs`. The command:

```
$ node probe-csv.mjs real/iris.csv real/2014_apple_stock.csv real/08_gap-every-five-years.tsv \
    real/lo/fdo48621_broken_quotes.csv real/lo/testTdf82254-csv-bom.csv real/lo/numberformat.csv real/lo/tdf150452.csv
$ node probe-csv.mjs real/iris.csv real/08_gap-every-five-years.tsv real/lo/fdo48621_broken_quotes.csv gen/big.csv gen/cp1252.csv
```

Three lines of the output:

```
{"file":"real/lo/fdo48621_broken_quotes.csv","bytes":3971,"hasBom":false,"guessedDelimiter":",",
 "own":{"rows":74,"cells":386,"ms":0.5,"firstRow":["i80358"]},
 "papaparse":{"rows":69,"cells":368,"errors":49,"ms":2.7},
 "csvParse":{"error":"Invalid Closing Quote: got \" \" at line 2 instead of delimiter, record delimiter,","ms":null},
 "peakRssMB":70.7}

{"file":"real/lo/testTdf82254-csv-bom.csv","bytes":63,"hasBom":true,"guessedDelimiter":"tab",
 "own":{"rows":3,"cells":9,"ms":1.4,"firstRow":["col1","col2","col3"]},"papaparse":{"rows":4,"cells":12,"errors":0,"ms":1.1},
 "csvParse":{"rows":3,"cells":9,"ms":1},"peakRssMB":70.7}

{"file":"gen/big.csv","bytes":9621604,"hasBom":false,"guessedDelimiter":",",
 "own":{"rows":50001,"cells":1000020,"ms":419.2,"firstRow":["col0","col1","col2","col3"]},
 "papaparse":{"rows":50002,"cells":1000021,"errors":0,"ms":304.4},
 "csvParse":{"rows":50001,"cells":1000020,"ms":2995.2},"peakRssMB":605.4}
```

The encoding of a Windows-1252 file:

```
$ node -e "... (the script in section 5.4) ..."
bytes 33
utf-8      : "name,note\r\ncaf�,\"na�ve �5 � ok\"\r\n" replacement chars 4
windows-1252: "name,note\r\ncafé,\"naïve €5 — ok\"\r\n"
iso-8859-1 : "name,note\r\ncafé,\"naïve €5 — ok\"\r\n"
```

### A.7 The alignment probes

`review-shots/s14-plan/align-output.txt`, `align2-output.txt`, `compare-cost-output.txt` and the
three scripts. The commands:

```
$ node --max-old-space-size=4096 probe-align.mjs
$ node --max-old-space-size=4096 probe-align2.mjs
$ node --max-old-space-size=6144 probe-compare-cost.mjs 50000 20 unique
$ node --max-old-space-size=6144 probe-compare-cost.mjs 250000 20 unique
$ node --max-old-space-size=6144 probe-compare-cost.mjs 50000 20 repeated engine
$ node --max-old-space-size=6144 probe-compare-cost.mjs 20000 20 repeated engine
```

The output of `probe-align2.mjs`, in full:

```
{"case":"a row inserted at the top","rows":5000,"anchors":5000,"msAnchor":29.3,"rssAfterAnchorMB":79.5,"msEngineAlign":15,"engineMatches":5000,"rssAfterEngineMB":80.1}
{"case":"a row inserted at the top","rows":20000,"anchors":20000,"msAnchor":72.6,"rssAfterAnchorMB":123,"msEngineAlign":29.1,"engineMatches":20000,"rssAfterEngineMB":126.8}
{"case":"a row inserted at the top","rows":50000,"anchors":50000,"msAnchor":215.5,"rssAfterAnchorMB":157.8,"msEngineAlign":99.8,"engineMatches":50000,"rssAfterEngineMB":168.8}
{"case":"a row inserted at the top","rows":100000,"anchors":100000,"msAnchor":378.6,"rssAfterAnchorMB":252,"msEngineAlign":262.2,"engineMatches":100000,"rssAfterEngineMB":262.3}
{"case":"a row inserted in the middle","rows":100000,"anchors":100000,"msAnchor":326.6,"rssAfterAnchorMB":274.3,"msEngineAlign":142.4,"engineMatches":100000,"rssAfterEngineMB":290.9}
{"case":"the rows sorted the other way round","rows":20000,"anchors":1,"msAnchor":47.8,"rssAfterAnchorMB":304.4,"msEngineAlign":2392.2,"engineMatches":1,"rssAfterEngineMB":344.5}
```

The output of the three `probe-compare-cost.mjs` runs, in full:

```
{"shape":"unique","rows":50000,"cols":20,"cells":1000000,"msBuild":571.6,"msKeys":164.4,"msAnchorAlign":147.7,
 "msCells":170.9,"msTotal":1054.6,"anchors":49899,"gaps":102,"biggestGap":1,"pairedRows":101,"addedRows":102,
 "removedRows":101,"changedCells":101,"msEngineAlign":null,"engineMatches":null,"peakRssMB":199.2,"heapUsedMB":99.8}
{"shape":"unique","rows":250000,"cols":20,"cells":5000000,"msBuild":3724,"msKeys":890.6,"msAnchorAlign":2180.6,
 "msCells":45.7,"msTotal":6841,"anchors":249498,"gaps":503,"biggestGap":1,"pairedRows":502,"addedRows":503,
 "removedRows":502,"changedCells":502,"msEngineAlign":null,"engineMatches":null,"peakRssMB":584.3,"heapUsedMB":489.7}
{"shape":"repeated","rows":50000,"cols":20,"cells":1000000,"msBuild":826.7,"msKeys":130,"msAnchorAlign":67.4,
 "msCells":29.6,"msTotal":1053.7,"anchors":0,"gaps":1,"biggestGap":50001,"pairedRows":50000,"addedRows":50001,
 "removedRows":50000,"changedCells":500050,"msEngineAlign":61857.6,"engineMatches":49899,"peakRssMB":334.4,"heapUsedMB":101.7}
{"shape":"repeated","rows":20000,"cols":20,"cells":400000,"msBuild":284.7,"msKeys":58.6,"msAnchorAlign":24.2,
 "msCells":18.2,"msTotal":385.7,"anchors":0,"gaps":1,"biggestGap":20001,"pairedRows":20000,"addedRows":20001,
 "removedRows":20000,"changedCells":200021,"msEngineAlign":5493.9,"engineMatches":19959,"peakRssMB":179.3,"heapUsedMB":48.2}
```

### A.8 The hostile shapes

`review-shots/s14-plan/safety-output.txt` holds the last two; the others are in the sections above.

```
$ node -e "... openPackage on the zip bomb and parsePart on the deep sheet ..."
zip bomb refused in 0.74 ms -> ReadRefusal | This file couldn't be opened safely, so DiffDoc stopped.
deep XML refused in 16.01 ms -> ReadRefusal | This file couldn't be opened safely, so DiffDoc stopped.

$ node probe-own-ods.mjs gen/ods-repeat-bomb.ods
{"file":"gen/ods-repeat-bomb.ods","bytes":822,"zipEntries":3,"mimetype":"application/vnd.oasis.opendocument.spreadsheet",
 "tables":1,"tableNames":["Bomb"],"rowsDeclared":1048576,"cellsDeclared":17407,"cellsExpanded":17407,"floats":1024,
 "emptyCells":16383,"msContent":8.5,"msTotal":8.6,"peakRssMB":81.9,"heapUsedMB":9.1}

$ node probe-own-xlsx.mjs gen/xlsx-huge-dimension.xlsx
{"file":"gen/xlsx-huge-dimension.xlsx","bytes":1540,"zipEntries":5,"declaredUnpacked":1635,"sheetNames":["Sheet1"],
 "sheetParts":1,"cells":1,"inlineStrings":1,"msTotal":12.8,"sample":[{"sheet":"Sheet1","ref":"XFD1048576","t":"inlineStr","value":"last cell"}]}

$ node probe-own-xlsx.mjs gen/xlsx-dde.xlsx
{"cells":3,"formulas":2,"unpackedBytesRead":1198,"msTotal":19.4,
 "sample":[{"sheet":"Sheet1","ref":"A1","t":"str","value":"launched","formula":"DDE(\"cmd\",\"/c calc\",\"a1\")"},
           {"sheet":"Sheet1","ref":"B1","t":"str","value":"outside","formula":"'file:///etc/passwd'!A1"},
           {"sheet":"Sheet1","ref":"C1","t":"s","value":"an ordinary string"}]}

$ node -e "... the front desk on the fake zip and on the two hostile files ..."
gen/xlsx-deep-xml.xlsx 1.57 ms {"kind":"refused","file":"old","message":"DiffDoc doesn't support .xlsx files. It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files."}
gen/xlsx-zip-bomb.xlsx 0.11 ms {"kind":"refused","file":"old","message":"DiffDoc doesn't support .xlsx files. ..."}
```

### A.9 The libraries: `npm audit`, the four patterns and the bundles

`review-shots/s14-plan/audit-output.txt`, `patterns-output.txt` and `bundles-output.txt`. The
commands:

```
$ /tmp/s14-probe/audit.sh          # one project per candidate, then npm audit in each
$ node count-patterns.mjs "xlsx 0.18.5 (npm)=..." "xlsx 0.20.3 (SheetJS CDN)=..." ...
$ ./entries.sh                     # rolldown 1.2.13 --format esm --minify --platform browser, one entry per candidate
```

`npm audit`, in full for the three that matter:

```
================ xlsx (npm registry, 0.18.5) ================
xlsx  *
Severity: high
Prototype Pollution in sheetJS - https://github.com/advisories/GHSA-4r6h-8v6p-xvw6
SheetJS Regular Expression Denial of Service (ReDoS) - https://github.com/advisories/GHSA-5pgg-2g8v-p4x9
No fix available
node_modules/xlsx
1 high severity vulnerability

================ xlsx (SheetJS CDN tarball, 0.20.3) ================
found 0 vulnerabilities

================ exceljs 4.4.0 ================
glob  <=14.0.5   Severity: moderate   (GHSA-c6wh-w8c3-cv3g)   fix available via `npm audit fix --force`
unzipper  <=0.12.4   Severity: high   (GHSA-2756-j7rr-9464, Zip Slip)   fix available via `npm audit fix --force`
uuid  <11.1.1   Severity: moderate   (GHSA-w5hq-g745-h8pq)   fix available via `npm audit fix --force`
Will install exceljs@1.7.0, which is a breaking change
```

`npm view` for each candidate (the columns of section 7.1):

```
$ for p in xlsx exceljs xlsx-populate node-xlsx @e965/xlsx papaparse csv-parse d3-dsv cfb fflate saxes; do npm view "$p" time --json | ...; done
xlsx          created 2013-12-06T19:57:24.042Z | versions 171 | latest 0.18.5 2022-03-24T14:23:09.623Z
exceljs       created 2014-12-09T21:26:09.392Z | versions 166 | latest 4.4.1-prerelease.0 2024-12-20T09:47:36.994Z
node-xlsx     created 2013-04-22T15:43:24.980Z | versions 42  | latest 0.25.0 2026-11-09T14:27:45.986Z
@e965/xlsx    created 2023-08-07T11:55:20.167Z | versions 6   | latest 0.20.3 2024-07-19T00:56:04.420Z
papaparse     created 2014-11-19T00:27:01.754Z | versions 52  | latest 5.7.2 2026-12-14T08:37:21.245Z
csv-parse     created 2013-10-25T15:18:24.152Z | versions 150 | latest 7.0.3 2026-09-25T12:16:18.480Z
d3-dsv        created 2015-06-05T16:28:53.023Z | versions 40  | latest 3.0.2 2026-11-03T05:51:47.763Z
cfb           created 2013-09-05T23:26:16.279Z | versions 44  | latest 1.2.2 2022-04-06T06:59:33.572Z
fflate        created 2020-09-20T19:52:45.868Z | versions 59  | latest 0.8.4 2026-12-07T05:46:00.168Z
saxes         created 2018-07-23T15:19:39.440Z | versions 30  | latest 6.0.0 2021-11-07T19:06:31.264Z
```

The patterns over each package's own `.js`, `.mjs` and `.cjs` files:

```
## xlsx 0.18.5 (npm)          js/mjs/cjs files: 12 | whole folder: 26 files, 7499035 bytes
eval(=0  new Function=0  Function(=0  innerHTML=6  document.=354  window.=15  fetch(=0  child_process=0  importScripts=3
## xlsx 0.20.3 (SheetJS CDN)  js/mjs/cjs files: 12 | whole folder: 26 files, 8076339 bytes
eval(=0  new Function=0  Function(=0  innerHTML=6  document.=354  window.=15  fetch(=0  child_process=0  importScripts=3
## @e965/xlsx 0.20.3          js/mjs/cjs files: 12 | whole folder: 26 files, 8077540 bytes
eval(=0  new Function=0  Function(=0  innerHTML=6  document.=354  window.=15  fetch(=0  child_process=0  importScripts=3
## node-xlsx 0.25.0           js/mjs/cjs files: 6  | whole folder: 15 files, 2662940 bytes
eval(=0  new Function=0  Function(=0  innerHTML=2  document.=116  window.=0
## exceljs 4.4.0              js/mjs/cjs files: 336 | whole folder: 519 files, 21825509 bytes
eval(=0  new Function=4  Function(=103  innerHTML=0  document.=109  window.=19  importScripts=6
## papaparse 5.7.2            js/mjs/cjs files: 9  | whole folder: 27 files, 555700 bytes
eval(=0  new Function=0  Function(=42  innerHTML=0  document.=2  window.=2  child_process=1 (its own tests folder)
## csv-parse 7.0.3            js/mjs/cjs files: 21 | whole folder: 33 files, 1610302 bytes
eval(=0  new Function=0  Function(=12  innerHTML=0  document.=0  window.=0
## d3-dsv 3.0.2               js/mjs/cjs files: 7  | whole folder: 10 files, 27988 bytes
eval(=0  new Function=4  Function(=4  innerHTML=0  document.=0  window.=0
```

The bundles (rolldown 1.2.13, `--format esm --minify --platform browser`), with the four patterns
counted in each bundle:

```
=== xlsx-npm-read.mjs ===   bundle bytes: 322494   eval(=0 new Function=0 Function(=0 innerHTML=0 document.=40
=== xlsx-npm-named.mjs ===  bundle bytes: 322465   eval(=0 new Function=0 Function(=0 innerHTML=0 document.=40
=== xlsx-cdn-read.mjs ===   bundle bytes: 352702   eval(=0 new Function=0 Function(=0 innerHTML=0 document.=40
=== xlsx-cdn-named.mjs ===  bundle bytes: 352673   eval(=0 new Function=0 Function(=0 innerHTML=0 document.=40
=== e965-read.mjs ===       bundle bytes: 352673   eval(=0 new Function=0 Function(=0 innerHTML=0 document.=40
=== node-xlsx-read.mjs ===  bundle bytes: 808045   eval(=0 new Function=0 Function(=0 innerHTML=1 document.=40
=== exceljs-read.mjs ===    bundle bytes: 932626   eval(=0 new Function=0 Function(=11 innerHTML=0 document.=19 window.=4 importScripts=2
=== papaparse-read.mjs ===  bundle bytes: 19552    eval(=0 new Function=0 Function(=1 innerHTML=0 XMLHttpRequest=1
=== csv-parse-read.mjs ===  bundle bytes: 30451    eval(=0 new Function=0 Function(=0 innerHTML=0
=== d3-dsv-read.mjs ===     bundle bytes: 2466     eval(=0 new Function=0 Function(=1 innerHTML=0
```

The `Function(` calls in the `exceljs` and `d3-dsv` bundles, and the one in `papaparse`:

```
exceljs:  "|n(typeof e==`object`&&e)||function(){return this}()||this||Function(`return this`)()}).call(this)})"
          "p,0,e)},d.setImmediate=function(e){typeof e!=`function`&&(e=Function(``+e));for(var t=Array(argument"
          "typeof globalThis==`object`?globalThis.regeneratorRuntime=r:Function(`r`,`regeneratorRuntime = r`)(r"
d3-dsv:   "var e={},t={},n=34,r=10,i=13;function a(e){return Function(`d`,`return {`+e.map(function(e"
papaparse:"namicTyping[t]===void 0&&(e.dynamicTyping[t]=e.dynamicTypingFunction(t)),!0===(e.dynamicTyping[t]||e"
```

### A.10 The speed of every candidate on the real files

`review-shots/s14-plan/libs-speed-output.txt`, `exceljs-speed-output.txt`, `big-sheetjs-output.txt`
and the scripts `probe-one.mjs`, `probe-libs.sh`, `probe-exceljs.sh`. The command:

```
$ ./probe-libs.sh        # one process per (library, file), node --max-old-space-size=4096 probe-one.mjs <lib> <file>
$ ./probe-exceljs.sh     # the same for exceljs
```

The rows of section 7.3's table are these lines (one process each; `ms` is the read and the walk
over every cell, `peakMB` the process's peak resident memory):

```
{"lib":"xlsx-npm","file":"real/SampleSS.xlsx","bytes":9112,"version":"0.18.5","sheets":3,"cells":15,"formulas":1,"ms":72.8,"peakMB":61.4}
{"lib":"xlsx-cdn","file":"real/SampleSS.xlsx","bytes":9112,"version":"0.20.3","sheets":3,"cells":15,"formulas":1,"ms":72.5,"peakMB":62.2}
{"lib":"node-xlsx","file":"real/SampleSS.xlsx","bytes":9112,"sheets":3,"cells":15,"ms":216.4,"peakMB":80}
{"lib":"exceljs","file":"real/SampleSS.xlsx","bytes":9112,"sheets":3,"cells":15,"formulas":1,"ms":466.1,"peakMB":76}
{"lib":"xlsx-npm","file":"real/LIBRE_OFFICE-116306-0.xlsx","bytes":2859963,"cells":664571,"strings":96302,"numbers":566621,"ms":6109.3,"peakMB":282.5}
{"lib":"xlsx-cdn","file":"real/LIBRE_OFFICE-116306-0.xlsx","bytes":2859963,"cells":664571,"ms":11884.3,"peakMB":288.4}
{"lib":"node-xlsx","file":"real/LIBRE_OFFICE-116306-0.xlsx","bytes":2859963,"cells":679823,"ms":4114,"peakMB":226.6}
{"lib":"exceljs","file":"real/LIBRE_OFFICE-116306-0.xlsx","bytes":2859963,"cells":662923,"ms":5279.8,"peakMB":386.8}
{"lib":"xlsx-npm","file":"real/ex45698-22488.xls","bytes":4746305,"cells":325323,"ms":3176.8,"peakMB":398.5}
{"lib":"xlsx-cdn","file":"real/ex45698-22488.xls","bytes":4746305,"cells":325323,"ms":3312.5,"peakMB":399.8}
{"lib":"node-xlsx","file":"real/ex45698-22488.xls","bytes":4746305,"cells":324888,"ms":1689.6,"peakMB":252.6}
{"lib":"xlsx-npm","file":"real/SampleSS.ods","bytes":20391,"sheets":3,"cells":15,"formulas":1,"ms":133.7,"peakMB":62.7}
{"lib":"xlsx-cdn","file":"real/SampleSS.ods","bytes":20391,"sheets":3,"cells":15,"formulas":1,"ms":142,"peakMB":63.4}
{"lib":"xlsx-npm","file":"real/deep-data.xlsx","bytes":964835,"ms":19673.9,"ok":false,"error":"Unsupported ZIP file","peakMB":73.7}
{"lib":"xlsx-cdn","file":"real/deep-data.xlsx","bytes":964835,"ms":20566.7,"ok":false,"error":"Unsupported ZIP file","peakMB":74.5}
{"lib":"node-xlsx","file":"real/deep-data.xlsx","bytes":964835,"ms":33058.6,"ok":false,"error":"Unsupported ZIP file","peakMB":88.3}
{"lib":"exceljs","file":"real/deep-data.xlsx","bytes":964835,"ms":409.1,"ok":false,"error":"Corrupted zip: can't find end of central directory","peakMB":77.4}
{"lib":"exceljs","file":"real/Simple.xls","bytes":13824,"ms":580.5,"ok":false,"error":"Can't find end of central directory : is this a zip file ?","peakMB":73.5}
{"lib":"exceljs","file":"real/SampleSS.ods","bytes":20391,"sheets":0,"cells":0,"ms":579.8,"ok":true,"peakMB":76}
```

`node-xlsx` printed one warning on the ODS file, as the SheetJS builds do: "ODS number format may
be incorrect: value()=0".

### A.11 SheetJS's options, and the limits measurements

`review-shots/s14-plan/sheetjs-opts-output.txt`, `sheetjs-variants-output.txt`,
`big-xlsx-output.txt` and `limits-output.txt`.

```
$ for o in none cellFormula cellNF cellStyles cellDates; do node probe-sheetjs-opts.mjs gen/sheet-200k.xlsx $o; done
{"file":"gen/sheet-200k.xlsx","option":"none","ms":1182.4,"peakMB":128.4}
{"file":"gen/sheet-200k.xlsx","option":"cellFormula","ms":1271.8,"peakMB":129.2}
{"file":"gen/sheet-200k.xlsx","option":"cellNF","ms":1169.2,"peakMB":130.6}
{"file":"gen/sheet-200k.xlsx","option":"cellStyles","ms":19137.9,"peakMB":130.5}
{"file":"gen/sheet-200k.xlsx","option":"cellDates","ms":1022.7,"peakMB":129.8}

$ for f in gen/sheet-200k.xlsx gen/sheet-1m.xlsx; do for v in default dense styles dense+styles; do node probe-sheetjs-variants.mjs "$f" "$v"; done; done
{"file":"gen/sheet-200k.xlsx","variant":"default","cells":200000,"ms":1377.6,"peakMB":159.3,"heapUsedMB":65.8}
{"file":"gen/sheet-200k.xlsx","variant":"dense","cells":0,"ms":1058,"peakMB":131.7,"heapUsedMB":42.3}
{"file":"gen/sheet-200k.xlsx","variant":"styles","cells":200000,"ms":20603,"peakMB":156.4,"heapUsedMB":57.2}
{"file":"gen/sheet-200k.xlsx","variant":"dense+styles","cells":0,"ms":19529.6,"peakMB":130.2,"heapUsedMB":38.2}
{"file":"gen/sheet-1m.xlsx","variant":"default","cells":1000000,"ms":8936.2,"peakMB":401.8,"heapUsedMB":215.8}
{"file":"gen/sheet-1m.xlsx","variant":"dense","cells":0,"ms":5150.1,"peakMB":283.5,"heapUsedMB":123.4}
{"file":"gen/sheet-1m.xlsx","variant":"styles","cells":1000000,"ms":106925.8,"peakMB":404.5,"heapUsedMB":206.2}
{"file":"gen/sheet-1m.xlsx","variant":"dense+styles","cells":0,"ms":96415.5,"peakMB":293.8,"heapUsedMB":128.5}

$ for f in gen/sheet-200k.xlsx gen/sheet-1m.xlsx gen/sheet-2m.xlsx gen/sheet-5m.xlsx; do node probe-own-xlsx.mjs "$f" compact; done
{"bytes":1073931,"declaredUnpacked":6364202,"cells":200000,"msTotal":1099.2,"peakRssMB":160.8,"heapUsedMB":39.7}
{"bytes":5439104,"declaredUnpacked":32720355,"cells":1000000,"msTotal":5446,"peakRssMB":267.9,"heapUsedMB":148.7}
{"bytes":10888497,"declaredUnpacked":65671643,"cells":2000000,"msTotal":10066.2,"peakRssMB":531.7,"heapUsedMB":221.7}
{"bytes":27551777,"declaredUnpacked":167628176,"cells":5000000,"msTotal":24867.2,"peakRssMB":943.3,"heapUsedMB":800.5}

$ node probe-own-xlsx.mjs gen/xlsx-500-sheets.xlsx compact
{"bytes":153509,"zipEntries":504,"declaredUnpacked":275392,"sheets":500,"cells":500,"sharedStrings":0,"msTotal":232.9,"peakRssMB":126.6,"heapUsedMB":9.8}
$ node probe-own-xlsx.mjs gen/xlsx-1m-sst.xlsx compact
{"bytes":2848086,"zipEntries":6,"declaredUnpacked":83890757,"sheets":1,"cells":1,"sharedStrings":1000000,"msTotal":3288.2,"peakRssMB":274.5,"heapUsedMB":163.7}
```

### A.12 The environment

```
$ node --version && npm --version
v22.23.2
10.9.8
$ cd "/home/kawai/comparison web" && ./node_modules/.bin/rolldown --version
rolldown v1.2.13
$ cat /proc/loadavg        (while the probes ran, at several moments)
0.60 0.19 0.39 2/356 346882
$ git log --oneline -3     (the branch this plan is written on)
85fc348 Stage 13 Part K round 3: two web tests wait 10 s (13.40: the slider test and the Text View switch test), and three stale doc lines (13.41: the removed pdf-maker check, the removed phone warning, the comparers that are built)
2930975 Stage 13 Part K round 2: the older lines name ODT, RTF and DOC (13.39: the SPEC, the ROADMAP, CLAUDE.md, the plan's state line and the engine's README brought up to date with decision 208; the npm audit item closed by 13.38)
3fb987c Stage 13 Part K round 2: npm audit is clean (13.38: npm audit fix takes dompurify from 3.4.18 to 3.5.1 and semver from 7.8.5 to 7.8.6 in the lockfile; no package.json changed, and the built site is the same byte for byte)
```
