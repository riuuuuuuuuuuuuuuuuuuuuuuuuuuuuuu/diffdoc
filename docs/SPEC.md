# DiffDoc V1 specification

## What this document is

This is **Stage 1 of the roadmap**: the product written down on paper, before any code exists.

The roadmap says *what order we build in*. This document says *exactly what V1 must do*. Together they are the blueprint. Every later stage is checked against this document, and CloudCLI builds from it.

It covers five things:

1. Every change DiffDoc must be able to find, and the exact words it uses to describe it.
2. Every feature V1 must have, as a numbered list so each one can become a build task.
3. The limits, and what the user sees when a limit is hit.
4. What is deliberately out of scope for V1.
5. The answer key: the test files that prove DiffDoc is accurate.

The locked decisions live in the roadmap and are not repeated here. Where this document relies on one, it says so.

---

## 1. The product

DiffDoc answers one question: **what changed between two versions of a file?**

Upload the **old** file, upload the **new** file, click **Compare Files**, and DiffDoc shows exactly what changed.

**V1 formats:** PDF, Word (DOCX and DOC), ODT, RTF, TXT, MD, PNG, JPG/JPEG, WEBP, SVG, and the
**Text & Code** family added in Stage 12 (decision 206): 156 endings and whole names of plain text
and writing, Markdown and prompts, programming, web and markup, data and settings, and shell and
project files, of which 136 are read line by line. ODT, RTF and DOC were added in Stage 13 (decision
208).

**Everything happens on the user's own device.** No upload, no account, no tracking.

---

## 2. The three change types

Every single change DiffDoc reports is exactly one of these three. There is no fourth type.

| Type | Colour | Meaning |
| --- | --- | --- |
| Added | 🟢 Green | Something exists in the new file that wasn't in the old one |
| Removed | 🔴 Red | Something was in the old file and isn't in the new one |
| Modified | 🟡 Yellow | Something existed in both, but is different |

**Moved content is Modified** (locked decision 1). It is never reported as a removal plus an addition.

**Where the colours appear.** Yellow marks a modified change in the change list, the summary counts and the exports. Inside the document itself, a modification is drawn the way the mockup draws it: the old wording struck through in red on the old side, the new wording highlighted in green on the new side. One modified change, two halves of the same picture. Yellow is not painted over body text.

**Colour is never the only signal**, so the result works for colour-blind users:

- In the change list and the exports, each entry carries its type as a symbol as well as a colour: **+** added, **−** removed, **~** modified.
- Inside the document, removed text is struck through and added text is underlined or highlighted, which reads correctly with no colour at all.

---

## 3. The change catalogue

This is the complete list of what DiffDoc can find and the exact label it uses. Nothing outside this list gets reported, and everything on it must be found.

### 3.1 Text in documents

| Label | Type | When it appears |
| --- | --- | --- |
| Paragraph added | Added | A paragraph exists in the new file with no match in the old one |
| Paragraph removed | Removed | A paragraph was in the old file with no match in the new one |
| Text changed | Modified | The same paragraph, with different words. The card shows exactly which words |
| Paragraph moved | Modified | The same paragraph, in a different place |
| Heading added | Added | A new heading |
| Heading removed | Removed | A heading is gone |
| Heading changed | Modified | The heading's words changed |
| Heading moved | Modified | A heading sits somewhere else |
| List item added | Added | A new bullet or numbered item |
| List item removed | Removed | An item is gone |
| List item changed | Modified | The item's words changed |
| List item moved | Modified | The item sits somewhere else, including reordering within the same list |

**The Text & Code family's own labels (Stage 12, decision 206).** A file read by the line reader has
one block per line, so a change names the line it is on. Four labels were added for it, each with
the content type Text and the location "Line N":

| Label | Type | When it appears |
| --- | --- | --- |
| Line added | Added | A line exists in the new file with no match in the old one |
| Line removed | Removed | A line was in the old file and is gone |
| Line changed | Modified | The same line, with different words. The card shows exactly which words |
| Line moved | Modified | The same line, in a different place. The old place and the new place are linked, and it is never an add plus a remove (locked decision 1) |

An empty line that is added or removed is reported too, as "Line added" or "Line removed", marked
Minor, and the Ignore spacing switch hides it; line numbers stay exact. Prose and Markdown keep
"Paragraph added", "Paragraph removed", "Text changed" and "Paragraph moved" exactly as they were.

### 3.2 Formatting

| Label | Type | When it appears |
| --- | --- | --- |
| Formatting changed | Modified | The same words, with different bold, italic, underline, font, size or colour. The card names which property changed |
| Style changed | Modified | The kind of block changed: a paragraph became a heading, a list item became a paragraph, and so on |

Formatting changes can be hidden with one switch (requirement NAV-7), because they are often noise.

### 3.3 Tables

| Label | Type | When it appears |
| --- | --- | --- |
| Table added | Added | A whole new table |
| Table removed | Removed | A table is gone |
| Table row added | Added | A new row in an existing table |
| Table row removed | Removed | A row is gone |
| Table row changed | Modified | A row's contents changed. The card names which cells |
| Table row moved | Modified | A row sits somewhere else in the table |

### 3.4 Images inside documents

| Label | Type | When it appears |
| --- | --- | --- |
| Image added | Added | A picture that wasn't there before |
| Image removed | Removed | A picture is gone |
| Image changed | Modified | The picture in the same place is a different picture |
| Image moved | Modified | The same picture, in a different place |
| Image resized | Modified | The same picture, at a different size |

What "the same place" is depends on the format: in a PDF it is the image's drawn box on its page (Stage 6 decisions 135 and 146); in a Word file, which has no drawn page, it is the picture's place in the story among the text around it (Stage 6 decision 149). ODT, RTF and DOC files follow the Word rule (Stage 13 decision 208).

### 3.5 Pages and layout

| Label | Type | When it appears |
| --- | --- | --- |
| Page added | Added | A new page |
| Page removed | Removed | A page is gone |
| Page moved | Modified | The same page, in a different position. Not reported as the whole document changing (locked decision from the research) |
| Page layout changed | Modified | The same content, sitting in a different position on the page |

A different number of pages is **not** a change of its own. It is already explained by the pages that were added or removed, and reporting it again would double-count. The page count is shown in file details (section 3.11).

**Word sections (Stage 6 decision 150).** A change of a Word section's page orientation or page size is also *Page layout changed*, located by its section ("Section 2") with the old and new values ("Portrait → Landscape", "A4 → US Letter"). A page break or section break, margins and columns are not reported under this label; exact Word page layout stays out (section 9). Sections are paired by order and a section only one file has gets no card, so its content, already reported as text changes, is never counted twice. ODT, RTF and DOC files follow the same rule (Stage 13 decision 208).

**A page added or removed is one change.** The headings, paragraphs and images on it are **not** listed separately. A new twenty-paragraph appendix is one *Page added*, not twenty-one changes, and its card shows what is on the page. Search covers that text, so the new content is still findable. The trade-off is deliberate and worth stating: filtering by Text will not surface a wholly new page, while filtering by Page will. This is the same principle as the repeated header in 3.6 — report the unit the user actually changed.

### 3.6 Headers and footers

| Label | Type | When it appears |
| --- | --- | --- |
| Header added | Added | A header where there was none |
| Header removed | Removed | The header is gone |
| Header changed | Modified | The header's contents changed |
| Footer added | Added | A footer where there was none |
| Footer removed | Removed | The footer is gone |
| Footer changed | Modified | The footer's contents changed |

Page numbers that simply count up are not a change. A footer reading "Page 3 of 10" that becomes "Page 3 of 12" is a change, because the total changed.

**A repeated header or footer is one change, not one per page.** When the same header appears on every page and is edited the same way everywhere, the user made one edit, so DiffDoc reports one change. Its location is the first page it appears on, and the card says it runs throughout. Reporting it per page would turn a one-word edit in a 300-page document into 300 changes. Headers that genuinely differ from page to page — chapter names, section titles — are separate headers and get separate changes.

### 3.7 Document properties

| Label | Type | When it appears |
| --- | --- | --- |
| Document property changed | Modified | Title, author, subject or similar changed. The card names the property |

A different file size is **not** a change. Almost every pair of files differs in size, including pairs whose correct answer is "nothing changed", so reporting it would bury the real changes and fail the leave-alone tests. File size is shown in file details (section 3.11).

### 3.8 Image files

| Label | Type | When it appears |
| --- | --- | --- |
| Area added | Added | A region that was empty or plain now has content |
| Area removed | Removed | A region that had content is now empty or plain |
| Area changed | Modified | A region that had content has different content |
| Image shifted | Modified | The whole picture moved sideways or up and down |
| Image scaled | Modified | The whole picture is larger or smaller |
| Image rotated | Modified | The whole picture is turned |
| Dimensions changed | Modified | Different width or height in pixels |
| Resolution changed | Modified | Different DPI |
| Format changed | Modified | For example PNG became WEBP (allowed by locked decision 6) |
| Metadata changed | Modified | Camera, date or other stored information changed |

Areas are **numbered** (Area 1, Area 2…) in reading order, top to bottom. Each one shows **a small crop from the old and new image** in the change list.

**Dimensions changed and Image scaled do not overlap.** *Dimensions changed* is the plain fact that the canvas is a different pixel size. *Image scaled* means the content sits at a different scale **within its own frame**, which is what alignment had to correct. A picture simply resized from 800×600 to 1024×768 is fully explained by Dimensions changed, so Image scaled is not also reported. Image scaled is for content zoomed or shrunk inside the frame, whether or not the canvas size moved with it.

**The orientation tag is consumed, not reported.** DiffDoc uses it to turn the photo upright before comparing (IMG-2). A photo stored sideways with an orientation tag, and the same photo already rotated with the tag cleared, look identical once corrected, so the right answer is no changes. Orientation never counts as Metadata changed.

**Area positions** are named on a three-by-three grid: top left, top centre, top right, middle left, centre, middle right, bottom left, bottom centre, bottom right.

**A small area keeps its label.** An area whose box is at most **2% of the picture** takes its label from the comparison at the default sensitivity, so the sensitivity slider decides which pixels count as changed and not what a small change is called; a bigger area is labelled by the plain-region rule, where a region that was empty or plain now has content (Area added), a region that had content is now empty or plain (Area removed), and a region that had content has different content (Area changed). Decision 194.

### 3.9 SVG, inside the file

| Label | Type | When it appears |
| --- | --- | --- |
| Element added | Added | A new shape, group or text element |
| Element removed | Removed | An element is gone |
| Element changed | Modified | An element's attributes, styles or geometry changed. The card names exactly which |
| Element moved | Modified | The same element, in a different place in the file or on the canvas |
| Text changed | Modified | Text inside the SVG changed |

An SVG whose elements are in another order inside produces **source changes and no visual changes**. A file that draws the same and is only written another way produces neither: the same drawing, written another way, is not a change (section 10, decision 152). Both answers are shown, and they are allowed to disagree. That is the point of comparing an SVG both ways.

**The count comes from the source comparison.** One edit should read as one change: a fill changed from blue to red is one *Element changed*, not an Element changed plus an Area changed. The picture comparison is a **view** onto that edit — it draws the area boxes so the user can see where it landed, and those boxes are never added to the summary. When the two answers disagree, the picture view says so in plain words ("these look identical", or "3 areas look different"), which is exactly the reordered-source case above.

**The source view on a phone** is **one column, the old side above the new side**, so each side has the whole width of the screen. A word is never broken in the middle to fit ("Vers ion" is never shown), while a long attribute value still wraps, and there is no sideways scroll. An element with nothing in it is written the short way, as `<rect id="background" .../>`. The form of an element is not a change: `<rect .../>` and `<rect ...></rect>` are the same element and give the same card.

### 3.10 Scanned pages

Scanned pages use the same labels as everything else. Two extra markers are added to the change card:

- **Read from a scan.** Shown on every change that came from reading a picture of text.
- **Unsure.** Shown when the reading confidence was low, so the user knows to check it themselves.

### 3.11 File details

Some facts about a file are worth showing but are not changes. They are never counted in the summary, never appear in the change list, and never fail a leave-alone test. They sit in a small **File details** panel on the result screen, which shows the old and new value side by side:

- File name
- File size
- Format
- Page count, for documents
- Dimensions and resolution, for images

The mockup already shows file name and size on each pane. This panel is that idea, extended.

**The Format row of a Text & Code file (Stage 12, decision 206).** For a file of the Text & Code
family the panel shows **the file's own name from the catalogue** (Python, Dockerfile, MD, TXT), not
the reader's format; a mixed pair shows each file's own name ("TXT | Python"), a pasted pair reads
"TXT", and every other format shows what it shows today (PDF, DOCX, PNG, JPG, WEBP, SVG, and since
Stage 13, decision 208, ODT, RTF and DOC). The owner's answer 12.24; the display names are the
owner's answer 12.26.

**What belongs here, and what is a change instead.** A fact goes in File details and is *not* a change when either of these is true:

- **Another change already reports it.** A different page count is already explained by the pages that were added or removed.
- **It differs in almost every pair**, including pairs whose correct answer is "nothing changed". File size does this.

Everything else that differs is a change, even though the panel also shows its before and after values. An image's **dimensions, resolution and format are real changes**: each is meaningful on its own, and none of them fires spuriously. The panel shows the values; the change list makes the same fact navigable, filterable and exportable. That overlap is deliberate, and it is not the double-counting that page count was.

---

## 4. How each change is described

Every change, in every format, carries the same set of fields. This is what the change list, the views, the filters and all four exports are built on.

| Field | What it holds |
| --- | --- |
| Type | Added, Removed or Modified |
| Label | One of the labels in section 3 |
| Location | Where it is, written in the forms below |
| Content type | Text, Formatting, Image, Table, Page, Metadata or SVG element. This is what the content filters use |
| Old value | What was there before, where that makes sense |
| New value | What is there now, where that makes sense |
| Significance | Major or minor. Minor changes are what the "ignore minor differences" switches hide |
| Group | Changes that belong together share a group, so they can be shown as one line |
| Markers | "Read from a scan" and "Unsure", where they apply |

**Text is Text, wherever it lives.** A text edit inside an SVG carries the content type **Text**, not SVG element, so filtering by Text finds it. The SVG element content type is for attribute, style and geometry changes. On the picture side of an SVG comparison, Area changes carry the content type Image, the same as any other picture.

**Counting.** The summary counts **individual changes**. Grouping is a display device in the change list — a group shows as one line with a count beside it — and never changes the numbers in the summary. **Filters never change the summary** (decision 173): it always shows the full totals of the result. The switches and the image slider do change it, because they change what was compared. The list, its count line ("Showing 12 of 40 changes"), "Change N of M", Previous and Next, and Raw Changes follow the filters.

---

## 5. How locations are written

| Where | Written as |
| --- | --- |
| PDF | Page 4 |
| Word, when the page is known | Page 4 |
| Word, when it isn't | Under "2. Timeline" (the nearest heading above) |
| Word, when it isn't and no heading is above | Start of document (Stage 4 decision 39) |
| A Word section, for its page orientation or size (Stage 6 decision 150) | Section 2 |
| ODT, RTF and DOC (Stage 13 decision 208) | The same forms as Word |
| Plain text and Markdown | Line 12 |
| A file read by the line reader (the Text & Code family, Stage 12 decision 206) | Line 12 |
| Headers and footers | Header, page 4 |
| Tables | Table 2, row 5 |
| Image files and SVG pictures | Area 3 · top right |
| Inside an SVG file | The element's path, for example `g#logo › path (2nd)` |
| A header or footer when the page isn't known | `Header`, or `Footer`. Just the one word, with no page number |
| Anything that applies to the whole file | Whole file |

**Whole file** is the right location for every change that has no single spot: image shift, scale and rotation, dimensions, resolution, format and metadata, and document property changes. These changes still carry a location, so nothing in the result is ever left blank.

The on-screen change list shows the short form ("Text changed — Page 4"). The exports carry the full form.

---

## 6. V1 requirements

Each requirement has an ID so it can become a build task and be ticked off. **Must** items are V1. **Nice** items are built only after every Must is done.

### Taking the files in (IN)

| ID | Requirement |
| --- | --- |
| IN-1 | Two upload boxes, Old and New, matching the mockup |
| IN-2 | Click to choose a file, and drag and drop onto either box |
| IN-3 | The real file type is checked by looking inside the file, not by trusting its name |
| IN-4 | The two files are checked against the pairing rules in locked decision 6 before comparing |
| IN-5 | Size and page limits are checked before comparing, never halfway through |
| IN-6 | Each box shows the chosen file's name, size and type, and can be cleared |
| IN-7 | The Compare Files button is only active once both files are chosen |
| IN-8 | A swap control exchanges the old and new file |
| IN-9 | Comparing runs in the background with a progress indicator and a working cancel button |

### Documents (DOC)

| ID | Requirement |
| --- | --- |
| DOC-1 | Compare PDF with PDF, DOCX with DOCX, DOC with DOC, ODT with ODT, RTF with RTF, text with text, Markdown with Markdown. ODT, RTF and DOC are each compared with their own format only (Stage 13 decision 208, the owner's answer 13.1). **Any two Text & Code files may be compared with each other** (Stage 12 decision 206, the owner's answer 12.1): when both files use the same reader that reader is used, and when they would use different readers both are read by the line reader |
| DOC-2 | Find every text change in section 3.1, down to the exact words inside a paragraph |
| DOC-3 | Find moved content and report it as one move with both positions linked |
| DOC-4 | Find the formatting and style changes in section 3.2 |
| DOC-5 | Find the table changes in section 3.3 |
| DOC-6 | Find the image changes in section 3.4 |
| DOC-7 | Find the page changes in section 3.5, including reordered pages |
| DOC-8 | Compare headers and footers separately from the main text (section 3.6) |
| DOC-9 | Compare document properties (section 3.7). File details (section 3.11) are shown but never counted as changes |
| DOC-10 | Rebuild correct reading order from a PDF, including multi-column pages |
| DOC-11 | Treat the document as one continuous story, so text that merely flows onto the next page is not a change |
| DOC-12 | Record a page number on every change in a paged document |

### Images (IMG)

| ID | Requirement |
| --- | --- |
| IMG-1 | Open PNG, JPG/JPEG and WEBP, and compare any of them against any other |
| IMG-2 | Turn photos the right way up using their stored orientation before comparing |
| IMG-3 | Find changed areas, number them, and draw a box around each one |
| IMG-4 | Show a small crop from the old and new image for every area, in the change list |
| IMG-5 | Detect shift, scale and rotation automatically, and report each as a change |
| IMG-6 | Line the two images up using what IMG-5 found, so only real content changes are highlighted |
| IMG-7 | A sensitivity slider, so small pixel noise can be ignored |
| IMG-8 | Compare metadata and report what changed (section 3.8) |

### SVG (SVG)

| ID | Requirement |
| --- | --- |
| SVG-1 | Clean every SVG of scripts and outside references before anything else happens to it |
| SVG-2 | Compare the file's insides and report the changes in section 3.9 |
| SVG-3 | Draw both SVGs as pictures and compare them with the image engine |
| SVG-4 | Show both answers, with a source view for what changed inside the file |

### Scanned pages (OCR)

| ID | Requirement |
| --- | --- |
| OCR-1 | Detect a scanned page automatically. The user never chooses a mode |
| OCR-2 | Read the text in English, keeping each word's position and a confidence score |
| OCR-3 | Feed that text into the same comparer the other formats use |
| OCR-4 | Do not report small reading errors as changes |
| OCR-5 | Mark changes that came from a scan, and mark the ones the reader was unsure about |
| OCR-6 | Handle a scanned file on one side and a normal file on the other |

### The result (RES)

| ID | Requirement |
| --- | --- |
| RES-1 | A summary line in the mockup's wording: "12 changes detected · 6 added · 4 removed · 2 modified" |
| RES-2 | A change list where every entry shows its label and location |
| RES-3 | Every change carries all the fields in section 4 |
| RES-4 | Related changes are grouped, so one repeated edit is one line, not twelve |
| RES-5 | A clear "no differences found" state when the files match |

### Views (VIEW)

| ID | Requirement |
| --- | --- |
| VIEW-1 | Documents: side by side, with the two sides scrolling together |
| VIEW-2 | Documents: redline, showing insertions and deletions in one combined view |
| VIEW-3 | Documents: text view, the plain wording with no formatting |
| VIEW-4 | Documents: raw changes, a plain table of every change |
| VIEW-5 | Pictures (images, PDF pages, SVG): side by side |
| VIEW-6 | Pictures: overlay |
| VIEW-7 | Pictures: slider |
| VIEW-8 | Pictures: fade |
| VIEW-9 | Pictures: flicker |
| VIEW-10 | Withdrawn by decision 130 (the Difference view was removed). The picture views are VIEW-5 to VIEW-9 |
| VIEW-11 | SVG: source view |
| VIEW-12 | Every picture view zooms and pans, and both sides stay in step |
| VIEW-13 | PDF pages can be viewed one page at a time in any of the picture views |
| VIEW-14 | The picture views are offered only where a picture of the content exists: images, SVG and PDF pages. Word (DOCX and DOC), ODT, RTF, text, Markdown and the Text & Code family get the document views only: Side by Side, Redline, Text View and Raw Changes (updated 2026-11-21 to match decision 176 (a); the Text & Code family added 2026-12-07 by decision 206; ODT, RTF and DOC added 2026-12-16 by decision 208) |

### Moving through the changes (NAV)

| ID | Requirement |
| --- | --- |
| NAV-1 | Click any change to jump straight to it, in whichever view is open |
| NAV-2 | Previous and next change buttons |
| NAV-3 | Keyboard shortcuts for previous and next |
| NAV-4 | Search across the changes and the document text |
| NAV-5 | Filter by change type: added, removed, modified |
| NAV-6 | Filter by content type: text, formatting, image, table, page, metadata, SVG element |
| NAV-7 | Switches to ignore minor differences: spacing, capitals, punctuation, formatting-only changes, and small pixel noise |
| NAV-8 | The counts in the summary always match what the current switches and the image slider leave; filters never change the summary, and while a filter is on the list says how many changes it shows ("Showing 12 of 40 changes") (reworded by decision 173) |
| NAV-9 | A change-marker strip beside the scrollbar (Nice) |
| NAV-10 | A custom ignore list for chosen words, dates or codes (Nice) |

### Exports (EXP)

| ID | Requirement |
| --- | --- |
| EXP-1 | JSON: every change the export holds (EXP-7), with all its fields |
| EXP-2 | HTML: a single self-contained file that opens in any browser |
| EXP-3 | PNG: a picture of old, new and the differences |
| EXP-4 | PDF report, opening with a summary page: the files compared, the date, the totals by category, and a link to the first change |
| EXP-5 | The PDF report then lists every change with its location, plus a thumbnail where a picture of the change exists (an image area, a PDF page, a Word picture, an SVG drawing); a text change shows its words |
| EXP-6 | Every export is produced on the user's device |
| EXP-7 | Exports contain exactly what is on screen, including any active filters |

### Privacy and safety (PRV)

| ID | Requirement |
| --- | --- |
| PRV-1 | No file content ever leaves the device in V1 |
| PRV-2 | Everything DiffDoc needs is served from our own site, never from somebody else's |
| PRV-3 | No accounts, and no tracking of what people compare |
| PRV-4 | A visible "Processed on your device" message on the result screen |
| PRV-5 | A privacy page in plain words |
| PRV-6 | Memory is released after each comparison |
| PRV-7 | Damaged, disguised or booby-trapped files are handled safely and never crash the page |
| PRV-8 | SVGs are cleaned before being drawn or shown |

### Speed and reach (PERF)

| ID | Requirement |
| --- | --- |
| PERF-1 | The page never freezes while comparing |
| PERF-2 | The first changes appear before the whole job is finished, on long documents |
| PERF-3 | Long change lists and long documents stay smooth to scroll |
| PERF-4 | Heavy parts load only when the format in hand needs them |
| PERF-5 | Works on current Chrome, Firefox, Safari and Edge, on desktop and phone |

### Look and feel (UI)

| ID | Requirement |
| --- | --- |
| UI-1 | Matches the approved mockup, with the format cards cut down to the V1 formats. Since Stage 12 (decision 206) the "Supported formats" row has four cards: Documents (PDF, DOCX, ODT, RTF, DOC; the last three since Stage 13, decision 208), Text & Code (the six groups of the catalogue), Images (PNG, JPG, JPEG, WEBP) and Vector (SVG); nothing is marked "coming soon" |
| UI-2 | Light and dark mode |
| UI-3 | Works at phone width, with no sideways scrolling of the page |
| UI-4 | Fully usable with a keyboard, with visible focus |
| UI-5 | Works with a screen reader. Colour is never the only signal: symbols in the change list and exports, strikethrough and highlight inside the document (section 2) |
| UI-6 | Friendly loading, empty and error states |
| UI-7 | An About page and a Privacy page |

---

## 7. Limits

These come from locked decision 5. They are checked before a comparison starts, and they all live in one settings file so they can be raised after real testing.

| What | Limit |
| --- | --- |
| Any file | 50 MB |
| PDF and Word | 300 pages |
| ODT, RTF and DOC | the same two limits as Word: any file up to 50 MB, and 300 pages, the larger of the count the file stores and the pages counted from the document's own boundaries (Stage 13 Part F, the owner's answer of 2026-12-08 to 13.4 and the ROADMAP's Stage 13 line; the page messages are the owner's answer of 2026-12-12, 13.20) |
| Scanned pages read by OCR | 50 pages a file. A file with more is refused before any page is read, with "This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages." (Stage 7 Part F, decision 161) |
| Images | 50 megapixels. Larger images are compared at reduced size, and DiffDoc says so |
| Images, ceiling | Above 120 megapixels, an image is refused as "This picture is 400 megapixels. DiffDoc opens pictures up to 120 megapixels.", from its header, before it is decoded (Stage 5 decision 94; the wording of Stage 11 Part B, decision 198 (c)) |
| Text | 2 MB, when both files of the pair are plain TXT files (Stage 12 Part J, round 4, the owner's answer 12.35: it replaces the 10 MB of 12.18) |
| Text and code | 1 MB on both sides for every other text or code pair: a Markdown file, a code file, and the other endings and whole names the plain text reader reads (`.text`, `.rst`, `.adoc`, `.asciidoc`, `.org`, `.tex`, `.bib`, `.mdx` and `.cursorrules`) (Stage 12 Part H, the owner's answer 12.18) |
| Markdown | 1 MB, and 60 seconds of reading (Stage 10 decision 188) |
| Pasted text | 2 MB for each of the two boxes of "Paste text instead" (Stage 12 Part J, round 4, the owner's answer 12.35; the refusal message is the owner's answer 12.22) |
| A very long line | `LIMITS.longLineChars` = 1,000 characters. A line longer than that is drawn shorter, around its change, with a quiet line above the view. **This is a drawing limit and not a refusal**: nothing is checked before a comparison starts (Stage 12, decision 206; the owner's answers 12.32, 12.42 and 12.44) |
| A very big result | `LIMITS.windowRows` = 3,000 rows. A result of more rows than that is drawn as a window (only the rows near the screen); a result of 3,000 rows or fewer is drawn whole. **This is a drawing limit and not a refusal** (Stage 12, decision 206; the owner's answers 12.30 and 12.37) |
| SVG | 10 MB, and at most 100,000 elements. Deeper than 256 levels is refused as unsafe (Stage 6 decision 151) |

**MB means 1,000,000 bytes and KB means 1,000 bytes** everywhere in DiffDoc, in the limits and in
every message. The 50 MB limit is 50,000,000 bytes. Windows counts 1 KB as 1,024 bytes, so a
file's size there reads slightly smaller than it does here; the site's Known limits section says
so in one line.

**Removed on 2026-11-30 (Stage 12 Part H): the row of the warning for a heavy job on a phone.**
The row said "A warning before anything above about 100 pages or 25 megapixels, with Continue and
Cancel". The owner removed that warning on 2026-11-22 (Stage 11 Part G3, decision 204) and the row
was left behind by mistake. There is no phone warning in V1.

---

## 8. What the user is told

Plain, specific, and never blaming the user. Each message says what happened and what to do next.

| Situation | Message |
| --- | --- |
| File too large | "This file is 82 MB. DiffDoc compares files up to 50 MB." |
| A text or code file over its limit | "This file is 1.1 MB. DiffDoc compares files up to 1 MB." (Stage 10 decision 188; the wording of Stage 12 Part H, the owner's answer 12.18: it is the message of a Markdown file, a code file and every other text or code file) |
| Pasted text over its limit | "This text is 2.1 MB. DiffDoc compares pasted text up to 2 MB." (Stage 12 Part H, the owner's answer 12.22: a pasted text is not a file, so it says "text"; the limit is 2 MB since the owner's answer 12.35) |
| A Markdown file the reading of which takes too long | "This Markdown file is too complex for DiffDoc to read, so DiffDoc stopped." (Stage 10 decision 188) |
| Too many pages | "This PDF has 412 pages. DiffDoc compares up to 300 pages." |
| Too many pages in a Word file | "This Word file has 412 pages. DiffDoc compares up to 300 pages." (Stage 4 decision 38) |
| Too many pages in an ODT, RTF or DOC file | "This ODT file has 412 pages. DiffDoc compares up to 300 pages." / "This RTF file has 412 pages. DiffDoc compares up to 300 pages." / "This DOC file has 412 pages. DiffDoc compares up to 300 pages." (Stage 13 Part F, the owner's answer of 2026-12-12, 13.20: N is the file's own count and 300 is read from `LIMITS`) |
| Files can't be paired | "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images, or two SVG files." (Stage 13 Part F, the owner's answer of 2026-12-12, 13.19; it replaces the sentence of Stage 12 Part H, the owner's answer 12.19) |
| Unsupported format | "DiffDoc doesn't support .pptx files. It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files." (Stage 13 Part F, the owner's answer of 2026-12-12, 13.18; it replaces the sentence of Stage 12 Part H, the owner's answer 12.20) |
| Password-protected PDF | "This PDF is password-protected, so DiffDoc can't open it. Remove the password and try again." |
| Password-protected Word file | "This Word file is password-protected, so DiffDoc can't open it. Remove the password and try again." (Stage 4 decision 47) |
| Password-protected ODT file | "This ODT file is password-protected, so DiffDoc can't open it. Remove the password and try again." The package's manifest (`META-INF/manifest.xml`) says which parts are encrypted, so the file is refused before any other part is read (Stage 13 Part F, the owner's answer of 2026-12-12, 13.20) |
| Password-protected DOC file | "This DOC file is password-protected, so DiffDoc can't open it. Remove the password and try again." The file's FIB says it is encrypted, so it is refused before one character of its text is read (Stage 13 Part F, the owner's answer of 2026-12-12, 13.20) |
| A zip that is both a Word file and an ODT package | "This file couldn't be opened safely, so DiffDoc stopped." Refused under every name and ending (Stage 13 Part F, the owner's answer of 2026-12-12, 13.25) |
| Damaged file | "This file is damaged and couldn't be opened." |
| File that can't be opened safely | "This file couldn't be opened safely, so DiffDoc stopped." |
| A picture over 120 megapixels | "This picture is 400 megapixels. DiffDoc opens pictures up to 120 megapixels." The file is refused from its header, before a pixel is decoded (Stage 11 Part B, decision 198 (c)) |
| Identical files | "These two files are identical." |
| No changes found | "No differences found." |
| Notice: a Word file has pictures | Removed in Stage 6 Part G (decision 149): pictures inside Word files are compared. It read "Pictures inside Word files aren't compared yet, so a changed picture will not appear in this list." (Stage 4 decision 64) |
| Notice: a document file has notes, comments or text boxes | "Notes, comments and text boxes inside document files aren't compared." One sentence for every document format (DOCX, DOC, ODT and RTF). Information, not an error (Stage 4 decisions 52 and 64; Stage 13 Part F, the owner's answer of 2026-12-12, 13.22, which replaced the sentence that said "inside Word files") |
| Notice: any PDF result | Removed in Stage 6 Part E (decision 147): pictures and page layout in PDF files are compared. It read "Pictures and page layout in PDF files aren't compared yet, so changes to them will not appear in this list." (Stage 4 decision 83) |
| Notice: a PDF page has no text | Removed in Stage 7 Part F (decision 162): the pages are read from a scan now, so no result says anything about pages without text. It read "Some pages in these files have no text to read, so they may be scans. Those pages aren't compared yet." (Stage 4 decision 83) |
| Too many scanned pages | "This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages." The file is refused before any page is read (Stage 7 Part F, decision 161) |
| Very large image | "This image is larger than 50 megapixels, so it was compared at reduced size. Very small changes may not show." |
| Notice: an animated image | "Only the first frame of an animated image is compared." Information, not an error (Stage 5 decision 91) |
| The browser changes picture data | "This browser changes picture data, so these images can't be compared reliably here. Try another browser." (Stage 5 decision 89) |
| Scanned file | "This file is a scan. DiffDoc read the text from the pages, so a few changes may be reading errors." |
| Cancelled | "Comparison cancelled. Nothing was uploaded." |
| A PDF page can't be drawn for the page views | "This page couldn’t be drawn." Shown in the page pane; a file that can't be read any more shows "DiffDoc couldn't read a file. It may have been changed or moved. Please choose it again." instead (Stage 6 decision 148) |
| A PDF page drawn smaller than its full size (the 4,000 px cap) | "This page was drawn smaller, so very small changes may not show." A quiet line under the page, only on a page the cap made smaller (Stage 10 decision 195) |
| A very long line drawn shorter (the 1,000-character cap) | "This line is very long, so only the part around the change is shown." A quiet line above the view, on a result with a line longer than `LIMITS.longLineChars`; the line is drawn around its change, cut at a token boundary, and a long run with no boundary inside it is cut at the character, around the real change, or after its first `LIMITS.longLineChars` characters when the line has no real change to centre on. The same cut and the same note are in the PNG export and in the PDF report; the JSON and HTML exports keep the whole line (Stage 12, decision 206; the owner's answers 12.32, 12.34, 12.41, 12.42 and 12.44) |
| The syntax colours are off (a pair over 100 KB) | "Colours are off for files over 100 KB, so the view stays fast." A quiet line above the view, when either file of the pair is over 100,000 bytes (Stage 12 Part E4, the owner's answer 12.15) |

**Removed on 2026-11-22 (Stage 11 Part G3, decision 204): the row of a heavy job on a phone.** The
warning for a big comparison on a phone was in the shared language and **was never shown**: nothing
in the site used it (0 uses outside the message file), so the owner removed it from the shared
language and from this section. The phone's slowness is already told in the Known limits of the
About section ("Reading a scanned page on a phone is slow, and a scan of many pages can take a long
time.").

**The wording Stage 12 added outside this table** (decision 206). These are not messages of a
situation; they are the words of the home screen, of the result screen and of the About and Privacy
sections, and each is the owner's:

- **"Paste text instead"** (the disclosure under the two upload boxes), **"Old text"** and **"New
  text"** (the labels of the two boxes) and **"Compare pasted text"** (the button) — the owner's
  answers 12.6 and 12.7 and his wording of 2026-11-28.
- **"Pasted old text"** and **"Pasted new text"** — the names the result screen, the File details
  panel and every export show for a pasted pair (Part F).
- **"Fast. Private. Works with documents, text and code, images and SVG."** — the tagline under the
  "Supported formats" row (the owner's answer 12.23).
- **"It compares PDF and Word (DOCX) files, text and code files (plain text, Markdown, and many
  kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files."** — the About
  section's format sentence (the owner's answer 12.21).
- **"Text and code files are read as UTF-8; in a file saved in another encoding, some letters may
  show as \uFFFD."** — a Known limits line, changed to name the code files too (Part H).
- **"In a very big result, only the part near the screen is drawn, so the browser's own search
  (Ctrl+F) can't find lines further away. Use DiffDoc's search box instead."** — a new Known limits
  line (the owner's answer 12.36).
- **"The syntax colours"**, "To colour the code of a code file." — a fifth tool in the Privacy
  section's list, with its licence served beside it (Part E2).

**The wording Stage 13 Part F added outside this table** (the owner's answers of 2026-12-12). These
are not messages of a situation; they are the words of the About and Privacy sections and of the
Known limits, and each is the owner's:

- **"It compares PDF and Word (DOCX and DOC) files, ODT and RTF files, text and code files (plain
  text, Markdown, and many kinds of code, settings and project files), images (PNG, JPG, WEBP) and
  SVG files."** — the About section's format sentence (the owner's answer 13.21).
- **"In a DOC file, list numbers, merged table cells, text boxes, floating objects, embedded
  objects and macros are not compared."** — a Known limits line in the Word group (the owner's
  answer 13.23).
- **"In an ODT file, embedded objects and macros are not compared."** and **"In an RTF file, list
  numbers and embedded objects are not compared."** — the matching lines 13.23 asks for when a
  reader leaves something out; both were approved by the owner, word for word, on 2026-12-13
  (the owner's answer 13.29).
- **"cfb"**, "which opens DOC files", "Apache-2.0" — a tool in the Privacy section's list: the
  owner's words of 13.23, with cfb's licence served from our own site beside the others.

---

## 9. Out of scope for V1

Naming these now stops them creeping in mid-build.

- **Password-protected PDFs, Word files (DOCX and DOC) and ODT files.** Clear message instead (DOC and ODT since Stage 13, decision 208).
- **Any format outside the V1 formats.** The mockup's extra cards (PSD, RAW, EPUB, PPTX…) are removed. Since Stage 12 (decision 206) the Text & Code family is in V1: 156 endings and whole names, of which 136 are read line by line. Since Stage 13 (decision 208) ODT, RTF and DOC are in V1 too.
- **Word compared with PDF** (locked decision 6).
- **OCR in any language but English** (locked decision 4). The step is built so a language can be added later.
- **Handwriting.**
- **Exact Word page layout.** Needs the server helper, which is a nice-to-have.
- **Accounts, saved comparisons, share links.**
- **Merge, accept and reject, comments.**
- **Three-way comparison, an API, collaboration.**
- **Comparing more than two files at once.**

---

## 10. The answer key

The answer key is a set of file pairs, each with a written list of exactly what DiffDoc should report. It is the only way to tell whether DiffDoc is actually right, and it is run automatically after every change for the rest of the project.

Every pair is stored as three things: the old file, the new file, and the expected list of changes.

Two kinds of pair matter equally:

- **Find-it pairs**, where DiffDoc must report certain changes.
- **Leave-it-alone pairs**, where the right answer is **no changes at all**. These catch false alarms, which are the quickest way to lose a user's trust.

### Text and Markdown

| Pair | What it tests | Expected |
| --- | --- | --- |
| Words edited | Word-level detection | "Hello world" → "Hello everyone": one Text changed, with "world" removed and "everyone" added |
| Paragraph added and removed | Simple add and remove | One Paragraph added, one Paragraph removed |
| Paragraph moved | Move detection | One Paragraph moved, not an add plus a remove |
| List reordered | Moves inside a list | List item moved, one per item that moved |
| Spacing only | Leave it alone | No changes when the "ignore spacing" switch is on |
| Capitals only | Leave it alone | No changes when the "ignore capitals" switch is on |
| Heading became a paragraph | Style change | One Style changed |
| Bold added | Formatting | One Formatting changed, naming bold |

### Word

| Pair | What it tests | Expected |
| --- | --- | --- |
| Text edited | Baseline | Text changed, with the right page or heading |
| Formatting only | Formatting | Formatting changed, and nothing else |
| Table row edited | Tables | Table row changed, naming the cells |
| Table row added | Tables | Table row added |
| Image swapped | Images | Image changed |
| Header edited | Headers | Header changed, not reported as body text |
| Footer page numbers | Leave it alone | No change from the number counting up |
| Section added | Structure | Paragraph added and Heading added, in the right place |
| Document properties | Properties | Document property changed for the title and for the author, at Whole file. Added in Stage 4 (decisions 34, 41) |
| Properties that are not compared | Leave it alone | No changes when only dates, revision number and "last modified by" differ. Added in Stage 4 (decision 41) |
| Image added | Images | Image added, under its heading. Added in Stage 6 Part G (decision 149) |
| Image removed | Images | Image removed, under its heading in the old file. Added in Stage 6 Part G |
| Same picture, new part name | Leave it alone | No changes when the same picture bytes are stored under another media part name. Added in Stage 6 Part G |
| Image resized | Images | Image resized, not Image changed. Added in Stage 6 Part G |

### PDF

| Pair | What it tests | Expected |
| --- | --- | --- |
| Text edited | Baseline | Text changed, with the right page number |
| Text reflowed onto the next page | Leave it alone | No changes. This is the single biggest false-alarm risk |
| Two columns | Reading order | Changes found in the right order, with no scrambling |
| Page added | Pages | One Page added |
| Pages reordered | Page moves | Page moved, not the whole document changing |
| Image swapped on one page | Images | Image changed, on the right page |
| Layout shifted | Layout | Page layout changed |
| Header and footer edited | Headers | Header changed and Footer changed |
| Scanned, text edited | OCR | Text changed, marked as read from a scan |
| Scanned both sides, unchanged | Leave it alone | No changes, despite reading noise |
| Scanned against digital | Mixed | The real change only |
| Page with digital text and a scan (`pdf-26`, added in Stage 7 Part C) | Mixed | One Text changed (the digital text) and one Image changed (the picture). The picture is compared as a picture, so its words are never compared as words |
| Blurred scan with one change (`pdf-27`, added in Stage 7 Part C) | OCR | One Text changed, marked "Unsure" as well as "Read from a scan": the changed word was read with low confidence |
| Scan turned 90 degrees (`pdf-29`, added in Stage 7 Part C) | OCR | The change is found: the page is read in the orientation that reads best |
| Page added to a scan (`pdf-30`, added in Stage 7 Part C) | OCR | Page added, and the text change on the page that changed. The pages are paired by their read text, not by their picture |
| Noisy scan, nothing changed (`pdf-31`, added in Stage 7 Part C) | Leave it alone | No changes, despite heavier noise. Not scored yet: the one card it gives is for the owner to accept |
| Scan with a hidden text layer (`pdf-32`, added in Stage 7 Part C) | OCR | One Text changed, taken from the text layer, and not marked "Read from a scan": the page is not read again and the words are not doubled |
| Real PDF: headings, bullets and a table (`pdf-real-01`, added in Stage 4 Part E; made with ReportLab by someone else) | Paragraphs | Five Text changed: the version line, two bullet items, the table's Follow-up value and one word in the Operational note. Headings, title and bullets are paragraphs of their own, with no bullet glyph; a font size change with the same words is no change |
| Real PDF: LibreOffice export of Word files (`pdf-real-02`, added in Stage 4; made by LibreOffice Writer from DOCX files) | Paragraphs | Eight changes, all on page 1: seven Text changed (the title, the version line, one bullet item, the Investigation sentence, one evidence item, the table's Follow-up cell as a Text changed card and not a table row, and one word in the Operational note) and one Paragraph added. The maker's own key lists six and misses the title and version-line edits. Headings, response targets, the Resolution paragraph, the Outcome and Owner rows, the Reference paragraph, the footer line and page reflow are no change |

### Images

| Pair | What it tests | Expected |
| --- | --- | --- |
| One area edited | Areas | One Area changed, boxed in the right place |
| Several areas edited | Numbering | Each area found and numbered in reading order |
| Object removed | Area removal | One Area removed |
| Re-saved JPG, same picture | Leave it alone | No changes at the default sensitivity |
| Shifted by a known amount | Shift | Image shifted, with the right direction and distance |
| Scaled by a known amount | Scale | Image scaled, with the right percentage |
| Rotated by a known angle | Rotation | Image rotated, with the right angle |
| Shifted, with one real edit | Alignment | Image shifted, plus exactly one Area changed |
| PNG against WEBP, same picture | Cross-format | Format changed only |
| Photo with orientation data | Orientation | No false changes from a sideways photo |
| Different size | Dimensions | Dimensions changed |
| Camera data edited | Metadata | Metadata changed |

### SVG

| Pair | What it tests | Expected |
| --- | --- | --- |
| Colour changed | Attributes | Element changed, naming the fill, plus an Area changed in the picture |
| Shape added | Elements | Element added, plus an Area added |
| Source reordered, looks identical | Both answers | Source changes, and no visual changes |
| Text edited | SVG text | Text changed in the source comparison, and Area changed in the picture comparison. The picture side only ever reports Area labels |
| Shape moved | Position | Element moved |
| Reformatted, same drawing | Written differently | Nothing: the same drawing written another way (the attributes in another order, single quotes, another indentation) is not a change. Added in Stage 6 Part J (decision 152) |
| Style against attribute | Styles | Nothing: a style property equal to the attribute it replaces is not a change (decision 138). Added in Stage 6 Part J (decision 152) |

### Difficult and unsafe files

| Pair | What it tests | Expected |
| --- | --- | --- |
| Damaged PDF | Safety | A clear message, no crash |
| File renamed to the wrong extension | Type checking | Caught by looking inside the file |
| Word file that unpacks to something enormous | Safety | Refused safely |
| SVG with a script inside | Safety | Script stripped, picture still drawn |
| SVG with an outside reference | Safety | The picture and the use that point at another file are stripped whole, nothing is fetched, no change. Added in Stage 6 Part I (decision 151), scored in Part K1 (decision 153) |
| SVG with an entity bomb | Safety | "This file couldn't be opened safely, so DiffDoc stopped." Added in Stage 6 Part I (decision 151) |
| SVG with a huge canvas | Safety | The canvas size is a change in the file, and the picture is drawn at the size decision 8 sets. Added in Stage 6 Part I, scored in Part K1 (decision 153) |
| SVG with HTML inside | Safety | The foreignObject is stripped, no change. Added in Stage 6 Part I (decision 151) |
| File over every limit | Limits | The right message before anything starts |
| Password-protected Word file | Safety | The Word password message, no crash. Added in Stage 4 (decision 47) |
| Word file over the page limit | Limits | "This Word file has 301 pages. DiffDoc compares up to 300 pages.", counting the pages even though the file claims 5. Added in Stage 4 (decisions 38, 50) |
| PDF with too many scanned pages (`pdf-28`, added in Stage 7 Part F) | Limits | "This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages.", before any page is read. Added in Stage 7 Part F (decision 161) |

---

## 11. How accuracy is measured

After every change to the engine, the whole answer key is run and two numbers are reported:

- **Missed changes:** things the answer key lists that DiffDoc didn't find.
- **False alarms:** things DiffDoc reported that the answer key doesn't list.

**Targets for launch:**

- **Zero missed changes** across the whole answer key.
- **Zero false alarms** on every leave-it-alone pair.
- Any difference between DiffDoc's answer and the answer key has to be either fixed or deliberately written into the answer key with a reason.

This is how the promise from the research — no missed changes, no false alarms — stops being a slogan and becomes a number we can check.

---

## 12. The mockup and this spec

The mockup (`docs/mockup.jpg`) is the approved look. It is a sketch of two screens, not a finished design, so it shows less than V1 needs. Where the two disagree, these are the answers.

**Where this spec wins**

| Point | What the mockup shows | The answer |
| --- | --- | --- |
| Format cards | ODT, RTF, PPTX, KEY, EPUB, PSD, AI, INDD, HEIC, RAW, CR3, NEF, TIFF | Cut them to the V1 formats (locked decision 2), and change the tagline with them. Since Stage 12 (decision 206) the row has four cards: Documents (PDF, DOCX, ODT, RTF, DOC), Text & Code (the six groups of the catalogue, drawn from the engine's own table), Images (PNG, JPG, JPEG, WEBP) and Vector (SVG). ODT and RTF, which the mockup shows, and DOC are V1 formats since Stage 13 (decision 208) |
| Redline tab | Not shown | Build it. VIEW-2 requires it |
| Overlay on a Word file | Shown | Overlay is a picture view. It appears for images, SVG and PDF pages, never for Word (DOCX and DOC), ODT, RTF, text, Markdown or the Text & Code family (VIEW-14) |
| The results screen | Only the two panes and the tabs | The change list, previous/next, search, filters, the ignore switches and the "Processed on your device" message are all required and belong on this screen (RES-2, NAV-1 to NAV-8, PRV-4) |
| Privacy link | Only About in the header | Add Privacy beside it (UI-7) |
| Download icons on the panes | A small download icon on the Old Version and New Version pane headers | Left out (Stage 9 plan decision 3, decision 180): they are not in this spec, the two files are already on the user's device, and the one "Export Report" button holds every export |

**Where the mockup wins**

| Point | The answer |
| --- | --- |
| The button reads "Compare Files" | Use that wording everywhere, not "Compare" |
| "12 changes detected · 6 added · 4 removed · 2 modified" | Use that wording for the summary (RES-1) |
| One "Export Report" button | Keep the single button. It opens a short menu with the four exports. The clean look and all four formats both survive |
| Red and green inside the document, yellow only in the counts | Correct. This is now written into section 2 |

**Not actually a disagreement**

The mockup draws "Improve loading speed by 50%" becoming "70%" as the old line struck through and the new line highlighted. That is one **List item changed** record drawn across two panes, which is exactly what section 3.1 describes. The only refinement: DiffDoc marks the words that changed ("50%" → "70%"), not the whole line.

---

## 13. Stage 1 is done when

1. This document is approved.
2. The answer key files exist: old file, new file and expected changes for every pair in section 10.
3. Both are saved in the project, so every build session starts from them.

Stage 2 then takes section 4 of this document and turns it into the shared language the whole engine is built on.

---

## Stage 3 decisions

Answers the user gave during Stage 3 where this spec was silent, numbered as the Stage 3 questions were.

Numbers 3, 6, 7 and 8 are intentionally unused. The list is not renumbered, because code comments refer to these numbers.

- **1. Size message over a limit.** The section 8 wording names the limit that applies (section 7), with the size in whole MB: "This file is 12 MB. DiffDoc compares files up to 2 MB." When rounding would make the size look no bigger than the limit, the size has one decimal, rounded up: "This file is 2.3 MB. DiffDoc compares files up to 2 MB." The 53 MB answer-key message is unchanged.
- **2. Unsupported file with no extension.** The unsupported-format message puts the whole file name where the extension would go. Replaced by decision 27.
- **4. When an edit is the same paragraph.** An old and a new paragraph are the same paragraph edited when at least half the words of the longer of the two are in common, and they sit in the same place relative to the unchanged paragraphs around them. The 50% lives in one named constant. Anything less is a Paragraph removed plus a Paragraph added.
- **5. A paragraph that moved and was edited.** Two changes, never a removal plus an addition (locked decision 1): one Paragraph moved with the old and new location, and one Text changed at the new location listing the exact words. The same half-the-words test decides whether it is the same paragraph.
- **9. Formats not built yet (history).** All format cards stay on the home screen. Until a format's reader is built, comparing it showed one temporary message: "This format isn't supported in this early version yet. Only TXT and MD files can be compared right now." (then decision 81) It was not a section 8 message. Each format's use of it was deleted in the stage that built that format: Markdown, Word and PDF in Stage 4, PNG, JPG and WEBP in Stage 5, SVG in Stage 6 Part K2 (decision 154). The message named the formats that could be compared, so it grew as each reader arrived, and **it went with the last one**: the table in `compare.ts`, the message and its test are gone.
- **10. Line endings.** Windows (CRLF), Unix (LF) and old Mac (CR) line endings are treated the same. Two files that differ only in line endings have no changes, and the result says "No differences found."
- **11. Byte order mark.** A byte order mark at the start of a file is ignored. It is never a change.
- **12. Duplicate paragraphs.** When either of two identical paragraphs could be the removed one (or the added one), the later copy is reported.

Decisions made while building the Stage 3 screens (Part B):

- **13. Header button.** The results header says "New Comparison", as the mockup does. It clears both files and returns to the home screen. The home icon does the same. The back arrow returns to the home screen and keeps both files chosen.
- **14. Tab name.** The first document view's tab says "Side by Side", as the mockup does. The second says "Redline".
- **15. Keyboard shortcuts.** N goes to the next change and P to the previous one (NAV-3). They do nothing while the user is typing or holding Ctrl, Alt or Cmd. In the tab row, the left and right arrows switch tabs, and Home and End go to the first and last tab. The result screen shows "Keys: P previous, N next" beside the Previous and Next buttons.
- **16. Added text is underlined as well as highlighted.** Inside the document, added words have a green highlight and a green underline, so they read correctly with no colour at all (section 2). Removed words are struck through on a red highlight. Only the words that changed are marked, not the spaces around them. A moved paragraph has a double strike at its old place and a double underline at its new place, with a "Moved to Line N" or "Moved from Line N" tag.
- **17. "Processed on your device".** Shown on the result screen (PRV-4) and on the progress panel while a comparison runs.
- **18. When the engine itself fails.** If the comparison breaks inside the engine, which is not a section 8 situation, the page shows the existing section 8 message "This file couldn't be opened safely, so DiffDoc stopped." No new wording is added. A file the browser cannot read at all shows "This file is damaged and couldn't be opened."
- **19. Swap control (IN-8).** A "Swap" button sits between the two upload boxes, under the label "Swap old and new files". It exchanges the old and the new file. It works when at least one file is chosen, and is disabled with no files or while a comparison runs. On a narrow screen the boxes stack and the button sits between them.
- **20. File sizes on screen.** Written as bytes under 1,000, then whole KB, then MB with one decimal. KB means 1,000 bytes and MB means 1,000,000 bytes, as in section 7.
- **21. Where the change list sits.** At 1024 pixels wide and over, the change list is a sidebar to the left of the document and stays in view while the document scrolls. Below 1024 pixels it sits above the document, in its own scrolling box.
- **22. Line numbers.** Every paragraph in the document views shows the line it starts on. In Side by Side each side shows its own file's numbers. In Redline every paragraph the new file has shows its new line number. A paragraph only the old file has (removed, or the old place of a move) shows "old line N" in red italics in a dashed box, never a plain number.
- **23. One change.** The summary says "1 change detected · 1 added · 0 removed · 0 modified" when there is exactly one change. Every other count keeps the RES-1 wording. With no changes, the result screen shows the "no differences found" state (RES-5) without a summary line.
- **24. Side by Side rows.** Rows are lined up by change. An unchanged paragraph, and an edited paragraph's old and new versions, share one row. A removed paragraph has the old side filled and the new side empty; an added paragraph the reverse. A moved paragraph has a row at its old place (old side only) and a row at its new place (new side only). Each side always keeps its own file's order. Between two unchanged paragraphs, removals come before additions. In the rare case where two edits swap places, the edits that cannot share a row without breaking that order each get two rows of their own.

Decisions made in the Stage 3 audit fixes:

- **25. Size checked before reading (IN-5).** A file's size comes from the browser without reading it, so a file over 50 MB is refused before any of its bytes are read. The text, Markdown and SVG limits (2 MB, 1 MB and 10 MB) depend on the real type, which only the first 8 KB are needed to find, so a file over those is refused after reading only those 8 KB. A refused file is never loaded into memory. A zip of 50 MB or less is told apart from its end: a zip lists its files at the end, so DiffDoc reads only its end (the last 65,557 bytes at most, plus the list itself if it starts earlier). A zip that does not hold a Word document is refused without reading the rest. While a chosen file is being read, the home screen shows "Reading file…" (UI-6). A file refused when chosen leaves its box empty.
- **26. Limits named in messages.** Every limit a message names ("300 pages", "50 megapixels", and the MB limits) is read from the limits settings file when the message is made. Raising a limit there changes the message with it (locked decision 5).
- **27. Unsupported types.** Only .txt, .md and .markdown files count as text. A .markdown file is Markdown, the same as .md. Any other file whose bytes are not one of the eight formats is refused with the section 8 message, even when it is text: "DiffDoc doesn't support .csv files. It compares PDF, DOCX, TXT, MD, PNG, JPG, WEBP and SVG." That includes .csv, .json, .html and .log. Extensions are case-insensitive and are shown in lowercase. A file with no extension whose bytes are no known type gets "DiffDoc doesn't support this kind of file. It compares PDF, DOCX, TXT, MD, PNG, JPG, WEBP and SVG." A dot is never shown before a name that is not an extension. A real PDF or image is still recognised from its bytes whatever its name, with or without an extension (IN-3). A file whose extension names one of the eight formats but whose bytes are not that format (text named .pdf, a PowerPoint zip named .docx, binary bytes named .txt) is refused as "This file is damaged and couldn't be opened." Stage 12 changed this (decision 206): .json, .html, .log and the other files of the Text & Code family are now compared by the line reader; .csv and .tsv are still refused (Stage 14).

## Stage 4 decisions

Choices made in Stage 4 where this spec was silent. Numbered on from the Stage 3 list.

- **28. Markdown syntax.** Markdown is read as CommonMark. Bold and italic are formatting (3.2). Everything else keeps the characters the file has, so no edit goes unseen: inline code, links and images keep their source text, and any other block (code, quote, rule, raw HTML, and a table) is one ordinary paragraph of its source lines. Raw HTML is plain text and is never run or drawn. Strikethrough and tables are not read as such in V1.
- **29. A list item's words.** A Markdown list item is its first paragraph, without the bullet or number. More paragraphs or a nested list inside it follow as blocks of their own. Changing a bullet to a number, or changing how deep an item is nested, is not reported.
- **30. Kinds of block.** Every card names the kind of block it is about: Heading moved, List item changed and so on. An edited block is named by its new kind. When an edited or moved block also changed kind, a Style changed card is added; it shares the move's group when there is one.
- **31. Style names.** A Style changed card names the kind of block on each side as "Paragraph", "List item" or "Heading N" with the heading's level. A heading that changes level is a Style changed ("Heading 2" to "Heading 3").
- **32. Formatting changed.** One card per property per stretch of words whose format differs, naming the property and the words ("bold", "deadline"). Only words both versions have are compared. Its old and new values follow decision 37. Formatting changed is Minor (section 4, NAV-7); Style changed is Major.
- **33. Where a block is.** The page when the file knows it, else the line (TXT, Markdown), else the nearest heading above (Word without pages), as section 5 orders them.
- **34. Document properties.** One Document property changed card per property whose value differs, listed before the story's changes. A property stored on one side only is a change.
- **35. The not-built-yet message grows.** Decision 9's temporary message names the formats that can be compared. With Markdown built it reads "Only TXT and MD files can be compared right now." (now decision 81)
- **36. Markdown on the result screen.** Shown as TXT is: the plain wording with line numbers, in Side by Side and Redline. A Style changed or Formatting changed card draws no mark in the document, because the wording is the same; the change list says what changed under the card ("Heading 2 → Paragraph", "Bold changed: “deadline”").

Answers the user gave to the Stage 4 Part A questions:

- **37. Formatting changed values.** One rule for every format. For bold, italic and underline, the old and new values are the block's old and new wording (md-03). For font, size and colour, they are the property's own old and new values, with "automatic" for a colour that is not set (docx-02).
- **38. A Word file over 300 pages.** "This Word file has 412 pages. DiffDoc compares up to 300 pages." The page count comes from `docProps/app.xml` when the file stores it, else from counting page breaks as in decision 42. If neither gives a count, there is no page check, and every other limit still applies.
- **39. Text above the first heading.** In a Word file whose pages are not known, a block with no heading above it is located at "Start of document". This is a small extension of section 5.
- **40. Zip limits.** A Word file is refused as unsafe ("This file couldn't be opened safely, so DiffDoc stopped.") when its zip holds more than 2,000 files, unpacks to more than 200 MB in total, or has a file that unpacks to more than 100 times its packed size once it has passed 20 MB (decision 62; it was 1 MB). The limits live in `limits.ts` with the others (locked decision 5). They are checked against the sizes the zip's file list declares, and again against the real bytes while unpacking; the declared numbers are never trusted alone. Only the parts DiffDoc needs are unpacked.
- **41. Which document properties count.** Title, subject, author, keywords, description and category. Dates, revision numbers and "last modified by" are never compared.
- **42. Word pages.** A Word page number is "the page as Word last laid out the file". It is counted from hard page breaks, section breaks that start a new page, and the last-laid-out page markers Word saves (`w:lastRenderedPageBreak`). A file with none of these has no known pages, and its blocks are located 'Under "heading"' (or decision 39). For a file with no last-laid-out page markers (Word never laid it out), page numbers are a best estimate.
- **43. Known limit: bullets, numbers and nesting.** A list item changing from a bullet to a number, or changing its nesting depth, is not reported, in Markdown or Word. The change list in section 3 is closed, and neither change has a label there.
- **44. Word on the result screen.** Word is shown in Side by Side and Redline like TXT and Markdown, but a row shows its page ("p. 4") where TXT shows a line number, and nothing when the page is not known.

Corrections the user made to the Word plan before Part B (docs/STAGE4_PLAN.md):

- **45. Word page boundaries are never counted twice.** A page boundary is a hard page break (`w:br w:type="page"`), a paragraph with page-break-before, a section break whose next section starts on a new page (next page, even page or odd page), or Word's saved last-laid-out page marker (`w:lastRenderedPageBreak`). A last-laid-out marker that follows any other boundary, with no visible content between them, is the same boundary and is not counted again. Two hard breaks in a row are two boundaries: a blank page is real. Page-break-before on a paragraph already at the top of a page adds no page, as in Word: at the start of the document, or right after another boundary with no paragraph at all between them, not even an empty one. An empty paragraph sits at the top of the page, so a page-break-before after it starts a new page; so does the rest of a paragraph that holds a hard break. A continuous section break does not start a page. The last section's own properties, at the end of the body, are not a break. Breaks inside headers, footers, text boxes and deleted text do not count.
- **46. Every piece of text is read.** Text inside hyperlinks, content controls (`w:sdt`), smart tags, simple fields, inserted text, moved-to text, custom XML and `mc:AlternateContent` is read. Tracked changes are read as if all were accepted: inserted and moved-to text counts; deleted and moved-from text does not. Of `mc:AlternateContent`, only the first `mc:Choice` is read, never `mc:Fallback`. Field codes are never text; a field's result is. PAGE, NUMPAGES and SECTIONPAGES fields become page fields (decision 56). A tab is a tab, a line break (`w:br` with no type, or text wrapping) is a line break, a non-breaking hyphen is "-", a soft hyphen is nothing. A table's paragraphs belong to its cells (decision 54), never to the body.
- **47. Password-protected Word files.** A file named .docx that is a Compound File container (the old Microsoft format, starting D0 CF 11 E0 A1 B1 1A E1) with a stream named EncryptedPackage is refused with "This Word file is password-protected, so DiffDoc can't open it. Remove the password and try again.", the Word version of the section 8 PDF message. Such a container without that stream (an old .doc renamed) is damaged. The same container with another extension keeps the usual unsupported message, because an encrypted spreadsheet looks the same. No password is ever tried. A container is read whole (50 MB at most) to find its directory. Answer-key pair `unsafe-06-docx-password` tests it.
- **48. Safety rules for every XML part read.** Each of these is refused with "This file couldn't be opened safely, so DiffDoc stopped.": a DOCTYPE in any part read; XML nested deeper than 256 levels (`LIMITS.xmlMaxDepth`); two zip entries with the same name (ignoring case) among the parts read.
- **49. How a Word zip is unpacked.** Only fflate's synchronous streaming Inflate is used, never its asynchronous functions, which start workers from blob URLs. Packed data goes in 4 KB at a time; unpacked bytes go through a streaming text decoder straight into the XML parser, so no part is ever one giant string. Every unpacked byte is counted against decision 40's limits and against the size the zip declares for that file, and unpacking stops at the first chunk over any of them.
- **50. Word page count for the 300-page limit (Part B3).** The larger of the page count `docProps/app.xml` claims and the page boundaries counted in the document (decision 45), because app.xml is only the file's own claim.
- **51. Word stays off the website until it is complete.** DOCX stays in the not-built-yet table, and the site keeps saying "Only TXT and MD files can be compared right now." (now decision 81), until all of Part B is done: Word without tables would hide changes. The answer key reads Word through `compareWithUnfinishedReaders`, which the site never uses. (Done: decision 60.)
- **52. Known limit: notes, comments and text boxes.** The spec names no change for footnotes, endnotes, comments or text boxes (section 3, DOC-1 to DOC-12), so V1 does not read them. Their text is never compared.
- **53. Word formatting values.** A run's formatting is resolved from the document defaults, then the paragraph's style, then the character style, then the run itself, later winning. Bold and italic set by both the paragraph style and the character style cancel out, as in Word; the run's own setting always wins. Tracked formatting changes read as accepted. A Formatting changed card for font, size or colour (decision 37) shows "#FF0000" or "automatic" for colour, "11 pt" for size, and the font's name; "default" for a font or size the file does not set. A card covers one stretch of words with one old and one new value. "The font" is the Latin font (w:ascii, else w:hAnsi). A theme font (w:asciiTheme, w:hAnsiTheme), which Word uses instead of a named font given beside it, is turned into the real typeface from `word/theme/theme1.xml` (major or minor, Latin), so a theme font in one file and the same typeface named in the other is no change. Without a theme part it keeps its slot name ("minorHAnsi").

Part B2 (tables, headers and footers):

- **54. Word tables.** A top-level `w:tbl` is one table, `w:tr` its rows, `w:tc` its cells; tables are numbered Table 1, Table 2 and so on in document order, top level only. A cell's text is its paragraphs joined by line breaks, read by decision 46. A gridSpan cell is one cell; a vertical-merge continuation cell is empty. A row marked deleted (`w:trPr` > `w:del`) is dropped and a row marked inserted counts, as if accepted. The first row's cell text names the columns for Table row changed (an empty one is "Column N"), whether or not the file marks it as a header row; columns are counted by cell position. Matching follows decision 4: two tables are the same table when at least half of the cells of the larger one, by text, are in the other, and they sit in the same place relative to the unchanged blocks around them; otherwise Table removed plus Table added. Rows of a matched table: an unchanged row is an anchor; a row in the same place relative to the unchanged rows with at least half the cells of the wider row equal, position by position, is the same row edited (Table row changed, naming each changed cell by column with its old and new text); a row elsewhere is Table row moved with both positions linked, plus a Table row changed in the same group if it was also edited; anything else is Table row removed plus Table row added. Locations are "Table N, row M", the first row being row 1: removed rows use the old numbers, added, changed and moved rows the new ones, and a move links the old position. A table's card values are its rows, cells joined by " | ". Known limit: when the first row has merged cells, a later row's cell can be named after the wrong column.
- **55. Known limits for Word tables.** A whole table that moves is reported as Table removed plus Table added: section 3.3 has no "Table moved" and the list is closed. Formatting changes inside cells are not reported. A table nested inside a cell is part of that cell's text, not compared as a table of its own.
- **56. Word headers, footers and page fields.** Headers and footers are the parts each section points to through `w:headerReference` and `w:footerReference` (default, first, even), read by decision 46 and compared apart from the body (DOC-8). "First" counts only when the section has `w:titlePg`, "even" only when `word/settings.xml` has `w:evenAndOddHeaders`; parts no section uses are ignored. A section with no reference of its own for a kind and variant uses the previous section's, resolved before comparing, so an inherited header is never "added". They are compared by section number, header or footer, and variant; a section only one file has brings its headers in as added or removed. The same edit in several sections is one card, at the first of them (3.6). Labels are Header/Footer added, removed and changed (3.6) with the content type the shared language gives them, Text; a changed card carries the old and new wording and the exact words that changed. Location: "Header, page N" or "Footer, page N" when pages are known, N being the first page of the section, else "Header" or "Footer" (section 5). A default header or footer is marked as running throughout. PAGE, NUMPAGES and SECTIONPAGES fields (`w:fldChar`/`w:instrText` or `w:fldSimple`) become page fields, in the body as well as in headers and footers: what they show is kept for display and never compared. Every other field's cached result is text. Known limit: a table inside a header or footer is compared as plain text, its cells joined by " | ".

Part B3 (properties, page limit, result screen):

- **57. Page fields never show as changed.** A page field compares equal whatever number it shows. When a block or header with page fields is edited, the old side's wording is shown with the new file's numbers in its page fields (the n-th page field of a kind takes the n-th of that kind in the new file), so the numbers never appear in a card's word list and both sides read normally.
- **58. Locations when only one file knows its pages.** Each card uses the location of the side it is about: the new file for added, changed and moved things (a move also links the old file's position), the old file for removed things. So one card can say "Page 2" while another, about the other file, says 'Under "heading"'.
- **59. Empty document properties.** Property values are trimmed, and an empty or whitespace-only value counts the same as no value, because editing tools often write empty elements.
- **60. Word is on the website.** DOCX left the not-built-yet table at the end of Part B. The temporary message now reads "This format isn't supported in this early version yet. Only TXT, MD and DOCX files can be compared right now." (now decision 81) (decision 35's pattern); PDF still gets it. Word paired with PDF, TXT or Markdown gets the pairing message (locked decision 6).
- **61. Word on the result screen.** Side by Side and Redline show Word as decision 44 says: a row shows its page ("p. 4") where TXT shows a line number, and nothing when the page is not known; a block only the old file has says "old p. 4" (or "old") in redline. A table is a grid under a "Table N" line (with "· p. 4" when known): each table row shows "row N", unchanged and edited rows side by side, a changed cell with its old words struck through and its new words highlighted, removed rows on the old side (in redline a dashed box marked "old row N"), added rows on the new side, moved rows at both places marked "Moved to row N" and "Moved from row N". Headers come first and footers last as bands labelled with the card's own location wording ("Header, page 4", or "Header" when pages are not known), with "(section N)" only when the file has more than one section whose headers or footers differ, and "(first page)" or "(even pages)" for those variants. Formatting changed and Style changed draw no mark, as in decision 36. Every card jumps to its block, table row or band (NAV-1, NAV-2); whole-file cards jump nowhere.

Small fixes before Part C:

- **62. Zip ratio floor.** The 100-to-1 compression check of decision 40 starts once an entry has unpacked past 20 MB (`LIMITS.zipRatioAfterBytes`), not 1 MB. A real Word form with thousands of identical empty table cells packs better than 100 to 1, and the 200 MB total cap already bounds what a zip bomb can do. Declared sizes that lie are still caught by "never more than the zip declared", and the answer-key bomb is still refused before anything is unpacked.
- **63. Text View and Raw Changes come in Stage 8.** VIEW-3 and VIEW-4 (locked decision 3) were in no stage of the roadmap, and the result screen has only Side by Side and Redline. They are now the first item of Stage 8: Text View and Raw Changes tabs for every document format, with Raw Changes obeying the filters.
- **64. Honest notices on Word results.** A Word result says what it does not compare, under the summary line and also inside the "No differences found" state, as quiet information (an info icon, never red or yellow). It is never a change, never counted and never in the change list; exports are not affected yet. When either file has a picture (a `w:drawing` with a picture, or a legacy `v:imagedata`, in the body, a header or a footer): "Pictures inside Word files aren't compared yet, so a changed picture will not appear in this list." This one is TEMPORARY: it is removed in Stage 6, when pictures inside Word files are compared (**removed in Stage 6 Part G, 2026-11-06, decision 149**). When either file has a footnote or endnote with text beyond Word's separators, at least one comment, or a text box with text: "Notes, comments and text boxes inside Word files aren't compared." This one is permanent (decision 52). Both lines show when both apply. Neither shows for TXT, Markdown or byte-identical files. Pictures and text boxes are found while reading the body, headers and footers; notes and comments by reading only their own parts, under the same limits and rules (decisions 40, 48, 49).

Part C1 (opening PDF files and reading their text):

- **65. The PDF library and its settings.** pdfjs-dist 6.4.299, pinned exactly, used directly. Its legacy build is used everywhere: it is the same pdf.js with its own polyfills, so the code the tests run in Node 22 is the code browsers run, including browsers without the newest JavaScript (`Promise.try`, `Uint8Array.prototype.toHex`); it has no `eval` or `new Function`. It runs inside our comparison worker: importing its worker module sets `globalThis.pdfjsWorker`, so pdf.js uses its in-thread "fake worker" and starts no worker of its own. It is opened from the bytes we pass with `useWasm: false`, `enableXfa: false`, `disableFontFace: true`, `useSystemFonts: false`, `disableRange: true`, `disableStream: true`, `disableAutoFetch: true`, `isOffscreenCanvasSupported: false`. Version 6 has no `isEvalSupported` option (it never evaluates code), and scripting is not an option of opening a document (it belongs to pdf.js's viewer, which DiffDoc does not use), so neither is set; a test proves a PDF's JavaScript never runs. Only text is read: annotations, links, forms, attachments and scripts are never read or followed. pdf.js is loaded only when a PDF is read (PERF-4): the comparison worker is built as an ES module so pdf.js is a separate file from our own site, fetched only then. The security policy is unchanged.
- **66. Checks before any PDF text is read (IN-5).** A PDF that needs a password gets "This PDF is password-protected, so DiffDoc can't open it. Remove the password and try again."; no password is ever tried. A file pdf.js finds is not a PDF or has a broken structure gets "This file is damaged and couldn't be opened." Any other failure gets "This file couldn't be opened safely, so DiffDoc stopped." A PDF with more pages than `LIMITS.documentPages` gets "This PDF has 412 pages. DiffDoc compares up to 300 pages." before the text of any page is read. The page count is the one pdf.js reports.
- **67. PDF character cap.** A PDF whose text passes `LIMITS.pdfMaxTextCharacters` (20,000,000 characters), counted while reading, is refused with "This file couldn't be opened safely, so DiffDoc stopped."
- **68. PDF text clean-up and lines.** pdf.js's own normalisation is turned off. The ligature characters U+FB00 to U+FB06 become their plain letters ("ﬁ" is "fi"; "ﬅ" and "ﬆ" are "st"), the soft hyphen U+00AD is removed, and text items that are empty or only spaces are dropped; nothing else in the text changes. Items whose baselines are within a fifth of the font size are one line, joined left to right, with a space where the gap is wider than 0.15 of the font size. Each line keeps its text, left edge, baseline, width and font size (the size of most of its characters, decision 88); each page its number, width, height and rotation. Pages are read one at a time and released, the document is destroyed at the end whatever happens (PRV-6), and cancel is checked between pages (IN-9).
- **69. PDF stays off the website until all of Part C is done**, as decision 51 did for Word. The site keeps the temporary message "Only TXT, MD and DOCX files can be compared right now." (now decision 81) for PDF. The answer key reaches the PDF reader only through `compareWithUnfinishedReaders`, and in C1 only the reader's refusals come out of it (damaged, password, page limit); a readable PDF still gets the temporary message there. This makes `unsafe-01-damaged-pdf` pass, so it is scored from C1. (Done: decision 81.)
- **70. Known limits of the PDF reader.** Rotated pages and vertical text are not treated specially: a page's rotation is kept as a number and never corrected for. A page tree that claims fewer pages than it holds is believed: pdf.js reports and reads only the claimed number (a file claiming 5 of 301 pages reads as 5 pages, and the page limit does not see the rest), and DiffDoc does not work around it. pdf.js reads slightly broken files as best it can rather than refusing them. Character maps for some Asian-language PDFs are not served yet, so their text may not read.
- **71. PDF properties.** Title, author, subject and keywords from the Info dictionary, trimmed, an empty value counting as none (decisions 41 and 59). Creator, producer and the dates are never compared, because they differ in almost every pair.

Part C2 (PDF lines into the shared language):

- **72. A PDF page is never skipped silently.** pdf.js reads damaged files as best it can: when it cannot read part of a page it often reads it as empty and only prints a warning. The file is refused with "This file couldn't be opened safely, so DiffDoc stopped." when, while a page is being read, either pdf.js fails to read the page (for example an object of the page sits at a wrong recorded position: "Bad XRef entry"), or it prints a warning that data was lost: "Invalid stream" (a content stream it cannot decode), "Indexing all PDF objects" (it had to rebuild the table of objects in the middle of a page), "ignoring errors during", "FormatError", "Bad XRef", "XRefEntry", "Invalid object ref" or "Unexpected end". The file is not refused, and reads normally, for: a reference to an object that does not exist (the PDF format says that is nothing, so the page is empty); a missing font (pdf.js uses a default font and the text still reads); a wrong table position at the end of the file, which pdf.js rebuilds while opening, before any page is read; a page with no content or no text. Known limit: a compressed stream cut short that pdf.js decodes without a warning can still lose text silently. (When pdf.js's worker module is imported in a browser worker it also posts one "ready" message to the page; the page ignores it.)
- **73. PDF lines, reading order and paragraphs.** Thresholds, all in `readers/pdf/thresholds.ts`: pieces of text whose baselines are within a fifth of the font size are one line, with a space where the gap is wider than 0.15 of the font size; a gap of one font size or more on one baseline splits it into lines of different columns, except after a bullet (decision 88). Text smaller than 85% of a line's font and within 0.6 of its font size above or below its baseline (footnote markers, superscripts, subscripts) joins that line. Reading order cuts a page recursively: first at the widest vertical strip with no text, at least one font size wide, with at least two lines on each side (columns, read left to right); otherwise at the widest step between lines bigger than 1.4 times the normal line step (for example under a full-width title), read top to bottom. The normal line step is measured per font size, as decision 88 says, from steps between 0.8 and 3 times the font size, or taken as 1.25 times the font size when there are not three alike; a reading-order cut and a paragraph break compare a step with the normal step for the upper line's size. Inside a piece, a step bigger than 1.4 times the normal step, a line starting more than one font size right of the line above, a change of font size or a bullet (decision 88) starts a paragraph. Lines join with one space; a line ending in a hyphen after a letter, followed by a line starting in lowercase, joins without the hyphen.
- **74. PDF blocks are plain paragraphs, and PDF formatting is not reported.** Part C guesses no headings or lists from a PDF, and reports no Formatting changed or Style changed for PDF: font names differ between PDF makers and would give false alarms, and no answer-key pair needs it. A known limit.
- **75. PDF headers, footers and page numbers.** A line is a header (or footer) when it sits in the top (or bottom) 10% of the page height and the same text, numbers aside, appears in that band on at least half the pages and on at least two pages. A one-page PDF has none. A number in such a line is the page number when it equals the page's own number, or when the numbers at that spot count up by one from page to page (a file starting at page 5 still works); it becomes a page field, compared as a field and never as a change (decisions 56 and 57). Any other number is text, so "Page 3 of 10" becoming "Page 3 of 12" is a change. The header and footer are the lines on the first page they appear on, given to the Word header and footer comparer as section 1, default variant: an edit repeated on every page is one card at "Header, page N" or "Footer, page N", N being that first page, marked as running throughout.
- **76. One story across PDF pages and columns.** With headers and footers taken out, the last paragraph before a page or column break and the first one after it are joined into one paragraph when either: the next one starts with a lowercase letter, whatever the last one ends with; or the last one does not end with a full stop or similar (. ! ? : ; … closing quote or bracket) and its last line is at least 85% as wide as the widest line at that left edge in the document. Otherwise they stay apart. So: (a) ends with a full stop, next starts in lowercase: joined; (b) ends with a full stop, next starts with a capital: apart; (c) no full stop, the line runs to the end, next starts in lowercase: joined; (d) no full stop, a short line, next starts with a capital: apart; and no full stop with a line that runs to the end joins even before a capital. A hyphen at the break joins as in decision 73. A paragraph's page is the page where it starts. **Changed in Part C2 T3 (owner decision, 2026-11-05):** two paragraphs are never joined across a break when their font sizes differ by more than 10% (`SIZE_CHANGE`, as inside a page, where a size change already starts a paragraph: a heading stands alone). The sizes compared are those of the last line before the break and the first line after it, each as its main size (the size of most of its characters, decision 88) and its largest size; the sizes differ only when both differ (Part C2 round 3, 2026-11-05: a line mostly in smaller inline code, 10 pt in 12 pt text, has a main size of 10 but still text at 12, and must still join). A superscript or footnote marker does not change the main size of a line of text, and a bold run has the same size, so neither stops a join; footnote text at the foot of a page and a heading at the bottom of a page are never joined with the next page. Also never joined: when the next one starts with a lowercase list marker ("a) ", "b. "). Why: on slides, a line without a full stop was joined with the next slide's heading, and differently in old and new, because the 85% test is measured against the widest line in the whole document, so one edited line changed the joins on other pages (`pdf-24`: 7 false alarms, `pdf-25`: 5); and GPL-style list items ("b) Requiring…") at the top of a page were joined as lowercase text. Measured on 12 scratch pairs, false alarms from 52 to 4; the 4 left are a one-word heading replaced (Paragraph removed plus Paragraph added, as in every format) and a paragraph broken by the page at a sentence end, which decision 76 (b) cannot tell from a paragraph break.
- **77. PDF notCompared flags.** The PDF reader sets them. A PDF result carries `notCompared`: "pdfPicturesAndLayout" always (pictures and page layout are not compared yet; **removed in Stage 6 Part E, 2026-11-05**, decision 147: no PDF result carries it now), and "pdfPagesWithoutText" when any page of either file has no readable text, which may be a scan (that page reads as empty and is never reported as a change; **removed in Stage 7 Part F, 2026-11-13**, decision 162: no PDF result carries it now). The flags are never changes and never counted. Their wording is in decision 83. The web app does not read `result.notCompared`: the notices come from the flags in `compare.ts`, and the field is kept as data for the Stage 9 exports. Until Stage 6, a whole new page shows as its paragraphs added, not as one Page added (3.5), and a reordered page as moved paragraphs, not Page moved. (Done: decision 83.)
- **78. A page on every PDF change.** Every PDF card is located "Page N" (section 5, DOC-12), the page where its paragraph starts; headers and footers "Header, page N" and "Footer, page N"; properties (title, author, subject and keywords; decision 71) "Whole file" as for Word.
- **79. Known limits of PDF layout.** A real compound word split at a line end ("well-" / "known") becomes one word ("wellknown"). Headers and footers that vary from page to page (chapter names) stay body text. A column gutter narrower than one font size is not seen. When paragraph gaps line up across columns and a full-width title above them is closer than those gaps, the columns may be read slab by slab. Character maps for some Asian-language PDFs are not served yet, so their text may not read. A page tree that claims fewer pages than it holds is believed (decision 70).

Part C3 (PDF on the website):

- **80. More known limits of PDF reading.** PDF tables are read column by column, as text in reading order, the same way on both sides, so a changed cell shows as one changed paragraph, not a Table row changed. Cells are still read column by column and sometimes interleaved: a column's cells join into one paragraph, a header cell can join the cell under it, and a table split across a page break can join the last column of one page with the first column of the next (pdf-real-01: "Required value Action and due date, if any"). The thresholds in `readers/pdf/thresholds.ts` were tuned on generated PDFs and checked on two real pairs (pdf-real-01 from ReportLab, pdf-real-02 from LibreOffice); no Word or Google Docs export has been tested yet.
- **81. PDF is on the website.** PDF left the not-built-yet table at the end of Part C. The temporary message now reads "This format isn't supported in this early version yet. Only TXT, MD, DOCX and PDF files can be compared right now." (the pattern of decisions 35 and 60); PNG, JPG, WEBP and SVG still get it. PDF paired with Word, TXT or Markdown gets the pairing message (locked decision 6). A PDF pair goes through the normal comparison path.
- **82. PDF on the result screen.** Side by Side and Redline show PDF as decision 61 shows Word: every row shows its page ("p. 4"), the page where its paragraph starts, and a paragraph only the old file has says "old p. 4" in Redline. Headers come first and footers last as the Word bands, labelled with the card's own location ("Header, page 1") followed by "(runs throughout)", because a PDF header or footer is one for the whole file. There are no tables and no picture views for PDF. Every card jumps to its paragraph or band; property cards jump nowhere. Formatting changed and Style changed never occur for PDF (decision 74).
- **83. PDF notices.** Shown as decision 64's notices are (a quiet grey info line under the summary, and inside the "No differences found" state; never a change, never counted, never in the change list). Every PDF result: "Pictures and page layout in PDF files aren't compared yet, so changes to them will not appear in this list." TEMPORARY, **removed in Stage 6 Part E (2026-11-05, decision 147)**: the message, its flag and its place among the quiet notices are gone, and no PDF result shows it. When any page of either file has no text: "Some pages in these files have no text to read, so they may be scans. Those pages aren't compared yet." TEMPORARY, **removed in Stage 7 Part F (2026-11-13, decision 162)**: the message, its flag and its place among the quiet notices are gone, and no PDF result shows it. Both show when both apply; neither for TXT, Markdown, Word or byte-identical files. Word's notices (decision 64) are unchanged.
- **84. The File details panel (3.11).** A quiet panel titled "File details" on the result screen, styled like the notices, shows the old and new file side by side: file name, file size (decision 20 wording), format, and pages for Word and PDF. TXT and Markdown have no page count, so they have no Pages row. Word shows the count decision 50 uses, and "Unknown" when the file does not know its pages; PDF shows the count pdf.js reports. Image dimensions and resolution come with images in Stage 5. The panel sits under the change list, and inside "No differences found"; it is not shown for byte-identical files. It is never a change, never counted, never in the change list and never fails a leave-alone test. It works at phone width and in dark mode. A long file name wraps after "_", "-" and "." first and is broken inside a word only when nothing else fits; this is display only, the text is unchanged.
- **85. Word bands say "(runs throughout)" (3.6).** A Word header or footer band says "(runs throughout)" after its label, as PDF bands do (decision 82), whenever its card does: a default header or footer runs throughout its section. First-page and even-page bands do not say it. This is the only change to the Word screens in Part D.

- **86. Change-list cards say "(runs throughout)" (3.6).** A Header or Footer card (added, removed or changed), for Word and PDF, says "(runs throughout)" after its location in the change list, by the same rule as the bands (decision 85): only when the card's own data says it runs throughout. First-page and even-page cards do not. Display only: the card's data, label and the counts do not change. This is the only change to the change list.
- **87. "(section N)" counts sections (3.6, decision 61).** A section's own first-page or even-page header or footer is not another section. A Word file with one section and a different first-page header shows its bands as "Header (runs throughout)" and "Header (first page)", with no "(section 1)". "(section N)" appears only when two or more sections have headers or footers that differ, as before ("Header, page 2 (section 2) (runs throughout)" is unchanged).
- **88. PDF paragraphs in real files (Stage 4 Part E).** Tuned on `pdf-real-01`, a ReportLab pair made by someone else. Thresholds in `readers/pdf/thresholds.ts`. (a) **Normal line step per font size.** Measured between lines one under the other with the same size and the same left edge. Steps between 0.8 and 3 times the size are sorted and grouped, each group holding steps within 10% of its smallest (`STEP_CLUSTER`); the lowest group with at least three steps gives the normal step (its median), so the wider steps between one-line items or paragraphs never raise it. A size without such a group uses 1.25 times the size. A step bigger than 1.4 times the normal step for the upper line's size starts a paragraph and is where reading order may cut. (b) **Size boundary.** A line's size is the size of most of its characters, not its biggest glyph, so a 12 pt bullet does not change a 10.5 pt line. A line whose size differs from the line above by more than 10% of the upper line's size (`SIZE_CHANGE`) starts a paragraph, so headings, titles and small labels stand alone. They are still plain paragraphs (decision 74): no heading style, no new cards, and a size change alone is never reported. (c) **Bullets.** A line that starts with a bullet starts a paragraph, and the bullet is dropped from its text, as decisions 29 and 43 do for Markdown and Word; the line then starts where its text starts, so a wrapped item's next line continues it. A bullet is (1) a Unicode bullet (• ◦ ▪ ■ □ ● ○ ‣ ⁃ ·) or a private-use bullet (U+F0B7, U+F0A7, U+F076, U+F0D8, as Symbol and Wingdings give them), which counts on its own, in any font (the text's own font included) and whatever its size or gap, as long as it is its own item or, for a Unicode bullet, at the start of an item followed by a space; or (2) a letter (any letter, ZapfDingbats letters like l n u o p q v m included, because the font name is not visible) that is the only character of the first item and passes ALL of these (`BULLET_SIZE`, `BULLET_GAP`, `BULLET_MIN_LINES`, `EDGE_TOLERANCE`): its pdf.js font differs from every other item on the line; its size is 0.85 to 1.35 times the line's text size (the size of most of the other characters), so a drop cap or a footnote letter is not one; the gap to the next item is 0.3 to 2.5 times that text size; and the same character in the same pdf.js font starts at least 2 lines of the document at the same left edge (within 0.5 pt). If any test fails, the letter stays ordinary text. Lines are grouped once every page is read, so that count is over the whole document. pdf.js does not give a font's real name with our settings (decision 65, unchanged), so the font is only told apart, never named (the user's choice, Part E). The stray "l" came from line grouping, not pdf.js: pdf.js gives the bullet first, but the gap after it is over one font size, so it was split off as a line of its own and, being 1.5 pt lower, read after its text; a bullet and its text are now never split. Ideas for later, not built: bold lines as headings, and numbered markers ("1.", "a)") as list items. Known limits: a list with only one lettered bullet (one line starting with that letter in that font at that edge) keeps its letter as text; a lettered bullet in a second column, where it does not start its row, is not counted as starting a line and so keeps its letter as text; a Unicode or private-use bullet glued to its text with no space, in one item, is text; a heading set in the body size, with a normal step, joins the paragraph under it.

## Stage 5 decisions

Choices made in Stage 5 where this spec was silent. Numbered on from the Stage 4 list. The plan is `docs/STAGE5_PLAN.md`; its section numbers are written "plan 3.2".

- **89. Decoding (plan 3.1).** PNG is decoded by our own bundled decoder (`fast-png`), so a PNG gives the same pixels in every browser and in our tests. JPEG and WebP are decoded by the browser: `ImageDecoder` where the browser has it and it gives the picture as RGB (Chromium gives a JPEG with subsampled colour and a lossy WebP as YUV, and converts those up to 71 levels away from what image decoders give), otherwise `createImageBitmap` with the pixels read back from a canvas in strips, so no canvas is ever larger than a strip. The browser is always asked for the values as stored: no orientation applied, no colour conversion, and no premultiplied alpha, wherever its API allows the request. DiffDoc applies the orientation (decision 98) and the colour profile (decision 97) itself. Once per worker, just before the first JPEG or WebP is decoded, it decodes a tiny embedded lossless WebP and a tiny embedded JPEG, both with known pixels, through this same path. If the pixels come back changed (beyond 2 levels per channel for the JPEG, at all for the WebP), the browser is altering picture data (some privacy modes do), and a JPEG or WebP comparison stops with "This browser changes picture data, so these images can't be compared reliably here. Try another browser." (section 8). `jpeg-js` is not used: it missed the plan's speed budget (plan 3.13) by about 3.5 times (5.2 s for a 12 MP pair against 1.5 s), and Rivon chose the browser path.
- **90. Images go on the website at the end of Part E** (the sensitivity slider and its default), not earlier. Until then the production build gives images the not-built-yet message.
- **91. Animated images.** For an animated PNG (APNG) or an animated WebP, only the first frame is compared, and the result shows the notice "Only the first frame of an animated image is compared." (section 8), shown as decision 83's notices are.
- **92. A cropped picture.** When part of the canvas was cut away and the content was not scaled, the only change is Dimensions changed. No Image shifted is reported, even when the cut was on the left or top: the canvas change explains it, as it does a resize (3.8).
- **93. Metadata (plan 3.9).** These stored fields count, each under its standard name: `Make`, `Model`, `LensModel`, `DateTimeOriginal`, `Software`, `ImageDescription`, `Artist`, `Copyright`, `ExposureTime`, `FNumber`, `ISO`, `FocalLength`, `GPS position` (latitude and longitude as one value), the XMP title, description and creator, and the PNG text keys `Title`, `Author`, `Description`, `Copyright` and `Comment`. Nothing else counts: never the orientation (3.8), thumbnails, maker notes, `DateTime` (the modify date), width and height, resolution tags, the colour profile, bit depth, compression, quality or JFIF version. Each changed field is one Metadata changed card. A listed field on one side only is a change, with only the old or only the new value filled. DPI on one side only is not a change (File details shows "Unknown"). Every Metadata changed card is minor, and all of them share one group.
- **94. Size ceiling.** An image above 120 megapixels is refused with "This file couldn't be opened safely, so DiffDoc stopped." (updated 2026-11-21 by decision 198 (c): the message is now "This picture is 400 megapixels. DiffDoc opens pictures up to 120 megapixels.", which names the picture's own size and does not blame the user's photo). Its width and height are read from the file's header (PNG IHDR, JPEG SOF, WebP VP8, VP8L or VP8X) and checked before any pixel is decoded, so a small file that claims a huge picture cannot exhaust memory (PRV-7). The ceiling is in the limits settings file (section 7).
- **95. Strips only one picture covers** after Image shifted, Image scaled or Image rotated are not compared: the move explains them, so a moved picture gets no edge areas. When the canvas sizes differ, a band along both pictures' edges is not compared either (decision 129).
- **96. Two very different pictures.** When the comparison finds more than 300 areas, it shows one Area changed covering everything that changed, instead of the areas one by one.
- **97. Colour and transparency (plan 3.2).** An embedded colour profile made of three curves and a 3 × 3 matrix (sRGB, Display P3, Adobe RGB and the like) is used to convert the pixels to sRGB before comparing, the same way in every browser. Any other profile (lookup tables, CMYK) is ignored, and the stored values are compared as they are. Grayscale becomes RGB by copying the value into all three channels. A palette is expanded with its transparency. 16-bit values become 8-bit as `v × 255 / 65535`, to the nearest. A CMYK JPEG is converted to RGB by the browser's decoder; DiffDoc does not convert it. CMYK JPEG colours are converted by the browser and differ between browsers (up to 136 levels between Chromium and the Node stand-in). Two files compared in the same browser agree. A CMYK file against an RGB file of the same picture may show colour changes. Known limit. Transparency: two pixels are compared blended over white and blended over black, and the larger difference counts, so fully transparent pixels are equal whatever colour they hide, and a change in transparency shows against at least one background. A fully transparent region counts as plain for Area added and Area removed.
- **98. Orientation (plan 3.3).** The orientation tag (EXIF in a JPEG, a PNG `eXIf` chunk or a WebP `EXIF` chunk) is applied to the pixels before anything else, for all eight values, the mirrored ones included. Dimensions in File details, Dimensions changed, area boxes and the views all use the upright picture. The tag is consumed: never in the metadata, never a Metadata changed (3.8).
- **99. Reducing large images (plan 3.4).** An image of more than 50 megapixels (a megapixel is 1,000,000 pixels) is decoded at full size, then reduced by the factor `sqrt(50,000,000 / (width × height))` with an area average, a band of rows at a time, so the full-size and reduced pictures are the only large buffers alive. Each file is reduced on its own. The real size is kept: File details and Dimensions changed show it, and area boxes are given in real pixels. The notice "This image is larger than 50 megapixels…" (section 8) is shown once when either file was reduced.
- **100. The changed-pixel measure (plan 3.6).** After the transparency rule (decision 97), each pixel's difference is the brightness-weighted YIQ distance that `pixelmatch` uses, scaled so that 0 is identical and 1 is black against white: `min(1, sqrt((0.5053 ΔY² + 0.299 ΔI² + 0.1957 ΔQ²) / (0.5053 × 255²)))`, where for sRGB values from 0 to 255 `Y = 0.29889531 R + 0.58662247 G + 0.11448223 B`, `I = 0.59597799 R − 0.27417610 G − 0.32180189 B` and `Q = 0.21147017 R − 0.52261711 G + 0.31114694 B`. So a cut-off of 0.10 means "a tenth of the way from black to white": a grey pixel that got 25.5 levels lighter or darker is exactly at 0.10. Colour shifts are measured on the same scale, and anything further apart than black and white counts as 1.
- **101. Significance of the image file-fact cards.** Format changed, Dimensions changed and Resolution changed are Major. Only Metadata changed is Minor (decision 93). No "ignore minor differences" switch hides them. Rivon chose this in Part B2.
- **102. Neighbourhood tolerance only where a picture was resampled (plan 3.6).** Two pictures of the same size, with nothing resampled, are compared pixel to pixel at the cut-off: a pixel is changed when its difference (decision 100) is over the cut-off, so an edit one pixel wide is found. When the new picture was resampled (brought to the old picture's frame because the canvas sizes differ; in Part D, also moved through the alignment), a pixel counts as changed only when, both ways, it differs by more than the cut-off from every pixel of the 3 × 3 neighbourhood at the same place in the other picture: the old pixel against the new picture's neighbourhood, and the new pixel against the old one's. This removes the one-pixel seams resampling leaves along every edge. Known limit: in a resampled picture, an edit thinner than 3 pixels is not found. The 3 pixels are frame pixels, the old picture's: for a new picture 4 times larger, that is 12 of its own pixels. The matched copies of decision 124 are compared with the same tolerance.
- **103. Area cards are Major.** Area added, Area removed and Area changed are Major. No "ignore minor differences" switch hides them; the sensitivity slider (Part E) decides what counts as changed instead.
- **104. Minimum area size in the smaller picture's pixels.** When the new picture is the smaller one, and is brought up to the old picture's frame, the minimum area size (plan 3.7) is counted in the new picture's own pixels: each of them covers the square of the scale in the old frame. A speck smaller than the new picture's own minimum is not an area.
- **105. Canvases of different shape.** When the two pictures' aspect ratios differ, the new picture is brought to the old picture's frame by the smaller of the two ratios (width to width, height to height), the same on both axes, placed from the top left. The part of the old frame it does not cover is not compared (decision 95). The filter: when the new picture is the larger one and no move is accepted, an area average (box filter, decision 99's), each frame pixel the mean of its footprint (decision 124); otherwise (the new picture smaller, a move accepted, or a frame over the ceiling of decision 124) bilinear sampling.
- **106. JPEG colour in 2 × 2 blocks.** A JPEG usually stores its colour at half the width and half the height (4:2:0), so its colour runs a pixel across saturated edges. When either picture is a JPEG and nothing was resampled, brightness (the Y part of decision 100's measure) is compared pixel by pixel, and colour (the I and Q parts) is compared after averaging each picture over aligned 2 × 2 blocks. PNG and WebP pairs stay pixel to pixel. Known limit: in a JPEG pair, a change of colour alone, with the same brightness, smaller than a 2 × 2 block is weakened, and may not be found.
- **107. Accepting a move (plan 3.8).** The alignment compares brightness copies of at most 1 megapixel. A move is used only when the share of the overlap's pixels that count as changed at the cut-off, through the move (with the 3 × 3 tolerance of decision 102), is at most half the share with no move (the new picture in the old frame by the canvas ratio). A share, not a count: a move that pushes most of the picture out of the overlap would otherwise "halve" the changes of a real edit. No move is also a candidate: when it fits within 1.1 times the trimmed difference of the found move, or the found move is within 0.5 pixels of it at every corner, there is no move, so nothing is resampled for nothing. Pictures under 32 pixels on a side are not aligned. Range: scale 50% to 200%, any turn, a shift up to half the picture. A move is also accepted when the share without the tolerance halves (decision 129).
- **108. Which frame a move is read in (plan 3.8, decisions 92 and 105).** When the canvas sizes differ, the move is read in the frame that leaves its scale nearer 100%: the content resized with the canvas (canvas-ratio frame), or the canvas cut or extended with the content unscaled (crop frame); on a tie, the crop frame. In the crop frame no Image shifted is ever reported, wherever the cut was (decision 92). In the canvas-ratio frame, and when the sizes are equal, the shift is how far the old picture's centre moved, in the old picture's real pixels (decision 99), positive right and down; the scale and turn are about that centre.
- **109. Image shifted, scaled and rotated cards.** Rounded to a whole pixel, percent and degree; a card only when the rounded value is not 0, 100% or 0°. They are Major (as decisions 101 and 103: no "ignore minor differences" switch covers pixels). Order: the file-fact cards (Format, Dimensions, Resolution, Metadata), then Image shifted, Image scaled, Image rotated, then the areas. A half turn is "180° clockwise". In the answer key, a shift's direction is written from the signs of dx and dy ("left and down").
- **110. Refinement (plan 3.8).** Gauss-Newton on a pyramid, on the old copy's edge pixels, leaves out the worst 20% of them at every step. The copy showing the content larger is smoothed more, by the estimated scale, so a sharp edge and the same edge resampled still match. The Fourier-Mellin step tries its three highest turn-and-scale peaks, each turn also with its half-turn twin.
- **111. Known limits of the alignment.** (a) Where two coloured shapes touch, a resampled picture can leave one- or two-pixel specks that the 3 × 3 tolerance cannot match, so a few tiny Area changed cards may follow a correct move (seen on drawn test pictures, not on the answer key). (b) A sparse picture of a few flat shapes can be explained by a move that puts one shape on its new place and pushes another out of the overlap (seen on a 60 × 40 test picture of two boxes, read as a half turn). (c) At 50% the move is within 0.51 old-picture pixels at the corners, against 0.5. (d) Alignment takes 1 to 2.5 s on the development machine against a 0.5 s budget (plan 3.13). (e) Pictures of different sizes are always compared with the 3 × 3 tolerance, so in a pure crop (content not scaled) an edit thinner than 3 pixels is not found, as in a resized picture (decision 102).
- **112. The default sensitivity (plan 3.6, Part E).** The default cut-off is 0.1235, about an eighth of the way from black to white (`SENSITIVITY` in `compare/pictures/settings.ts`). What the code compares: each pixel's difference is stored as the byte round(difference × 255), and a pixel is changed when that byte is more than the cut-off byte, round(cut-off × 255). For 0.1235 that is round(31.49) = byte 31, so a pixel is changed from byte 32 up, that is from a difference of 31.5 / 255 = 0.1235 (rounded to four places). The number and the byte agree: 1.5 × 21 = 31.5. It is 1.5 times the lowest cut-off that gives no pixel card (no area and no move) on every leave-alone image pair (`img-04`, `img-10`, `img-17`, `img-19`, `img-20`, `img-21`) and on three real CC0 photos (a Samsung phone, a Nikon D90 and an Unsplash upload) each re-saved at quality 90 by Pillow and by sharp: 21 / 255, which is 0.0824 (`img-04` needs 21, the Nikon photo 20, the Marmolada photo 14, the phone photo 9). Lower cut-offs gave up to 34 cards on `img-04` and 12 on the Nikon photo. Every find-it image pair is still found at it. "Lowest" means the lowest cut-off byte from which every higher byte also gives nothing; 21 means a pixel changed only from byte 22 up.
- **113. The slider (IMG-7, Part E).** The mockup shows no sensitivity slider, so Rivon chose its place: above the change list, under "Changes", on image results only (also when no area is left, so it can be turned back up). Its ends read "Low" and "High" sensitivity; the cut-off runs from 0.5 at Low to 0.05 at High (`SENSITIVITY_MIN`, `SENSITIVITY_MAX`), and a line under it says "Ignores colour differences under N%". It starts at the default of decision 112. Moving it regroups in the worker from the kept difference map: the move found by the alignment at the first comparison stays, and no picture is decoded or aligned again. The summary counts and the change list follow it (NAV-8).
- **114. What the worker keeps (PRV-6, plan 3.5).** After an image comparison the worker keeps both decoded pictures and the difference map, for the slider only. They are dropped when a new comparison starts (the worker's `releaseKept`), and when the result closes or the comparison is cancelled the page ends the worker (`ComparisonWorker.release`, `cancel`), the one release a browser guarantees. Documents keep nothing.
- **115. The slider stops at 0.05.** Regrouping a 12 MP pair took 130 to 260 ms from 0.5 down to 0.03 in Node, but 0.7 to 1.9 s at 0.02 and below (budget 0.3 s); in Chromium on the dev server it took 0.3 to 0.6 s at 0.044 to 0.039, 1.4 s at 0.035 and 10.9 s at 0.01, because on a noisy picture most of the 12 million pixels then count as changed. So the slider's High end is 0.05 (`SENSITIVITY_MIN`), not 0.01. In the production build in Chromium, three fresh pages each, the 12 MP regroup took 102 to 121 ms at 0.5 and 186 to 269 ms at 0.05 on the first call after a comparison, and 74 to 106 ms and 122 to 173 ms on later calls: all under 0.3 s. Cut-offs below 0.05 are not offered until regrouping is faster (ROADMAP Stage 10).
- **116. Images are on the website.** PNG, JPG and WEBP left the not-built-yet table at the end of Part E, once the slider and the default were settled (decision 90). The temporary message now reads "This format isn't supported in this early version yet. Only TXT, MD, DOCX, PDF, PNG, JPG and WEBP files can be compared right now." SVG still gets it. The development-only `?pictures` side-by-side view stays until Part F replaces it.
- **117. Known limit: an edit over a smooth region (Part E).** An area is called Area added or Area removed when one side of it counts as plain (plan 3.7: at least 95% of its pixels inside the area match the ring's main colour within the cut-off). So an edit made over a smooth region, such as clear sky or a smooth slope, can be labelled Area added or Area removed instead of Area changed, because the old (or new) picture there is almost one colour. The box is still right; only the label differs. Seen on the first edit of `img-real-02`: a hazy patch was pasted over the smooth, dark forest slope of the Nikon photo. At the cut-off of 0.1235 the old pixels there were within the cut-off of the ring colour, so the area was read as Area added, where Area changed was expected (at 0.10 it had been Area changed). The edit was moved onto the textured grass in the foreground, where the old side is not plain, and the pair expects Area changed. The plain-region rule (Part C) was not changed; this is a known limit, not fixed. (Decision 194 changes it for a **small** area, whose label now comes from the comparison at the default sensitivity; a big smooth region, like the clear sky, is labelled as before.) The label also appears off smooth regions, on tiny areas of 3 to 6 changed pixels next to a plain colour: with so few pixels the 95% rule needs every one of them to match the ring's main colour, and one side of a hair strand against a light background can do that (seen on an upscaled portrait before decision 124: one Area removed and one Area added among 41 areas).

- **118. Picture view controls (Part F1, VIEW-12).** The mockup shows no zoom controls, so Rivon chose their place: one slim toolbar row at the top of the picture view, between the view tabs (and the Previous and Next row) and the two panes. It holds Zoom out, the zoom as a percent (screen pixels per new-picture pixel), Zoom in and Reset to fit. One view state `{ scale, x, y }` in the new picture's pixels is shared by both panes: the mouse wheel (the page does not scroll while the pointer is over a pane), drag, two-finger pinch, and, with a pane focused, the keys + and - (zoom), the arrow keys (move) and 0 (fit). The zoom runs from half of fit to 32 screen pixels per picture pixel. The pane's own fit is the default and follows the window.
- **119. Side by Side for pictures (Part F1, plan 3.10).** The old picture is drawn through the move that lines it up with the new one: the accepted alignment of Part D (sent by the worker in the real pictures' pixels) or, when none was accepted, the canvas-ratio frame the comparison used (also for byte-identical files). So the same content point is under the same screen point on both sides, and a shifted, scaled or turned old picture is seen shifted, scaled or turned. Fit to pane fits both pictures together. A pane is as tall as the fitted pictures need at its width, at least 180 px and at most 70% of the window, so the page is never taller than its content. Two columns at every width, as the document view. Boxes are drawn inside each picture's own stage, so they move with it; their border and number label keep their screen size at any zoom.
- **120. Selecting a change in the picture view (NAV-1 to NAV-3, Part F1).** A card, Previous or Next selects its box: drawn thicker on the picture it belongs to (old for Area removed, new otherwise) with its number and symbol, and marked on the other picture at the same place (through the move) with a dashed box carrying the same number. A box out of sight is brought into view: same zoom with the box centred, or, when it is larger than the pane, the zoom at which it fills about four fifths of it. A box already in sight leaves the view alone. A card with no box (a file-fact card) selects nothing on the pictures.
- **121. No Redline for pictures (VIEW-14, Part F1).** A picture result offers the Side by Side tab only. Documents keep the document views: Side by Side, Redline, Text View and Raw Changes (updated 2026-11-21 to match decision 176 (a)).
- **122. Oriented files and memory (PRV-6, Part F1).** A file stored with an orientation tag is shown from a copy of its upright pixels that the worker transfers to the page and the view draws in a canvas at the real size (stretched when the picture was reduced), not loaded as the original file. Other files are loaded from blob URLs of the user's own file. The URLs are made when a result opens and revoked when it closes, when a new result replaces it and when the page goes away; the canvases free their pixels when they unmount. The page holds nothing else of the pictures.
- **123. Known limits (Part F1).** (a) The tall empty page had one cause: the hidden type label in each change row is absolutely placed, and the sticky Changes box, not the list, was its containing block, so rows scrolled out of the list still counted toward the page height (200 area cards made a 25,762 px page). It is fixed for picture results only (a modifier class on the list). A document result with very many changes has the same cause and is not fixed, because documents were not to change in this part. (b) A pane takes touch input (no page scroll while a finger is on it) so a drag can move the picture; the page scrolls from outside the panes. (c) An animated WebP is compared on its first frame but the original file is shown, so it may play in the view.
- **124. Pictures of different sizes: area average and sharpness matching (2026-10-25).** When the canvas sizes differ, no move is accepted (decisions 107 and 108) and the old picture has at most 36,000,000 pixels (`SHARPEN_MAX_FRAME_PIXELS`), the two pictures are matched before the difference map. (1) A larger new picture is brought into the old frame by an area average over each frame pixel's footprint (decision 105), instead of bilinear sampling, which read 4 of every 16 pixels of a picture 4 times larger. A smaller one is sampled up bilinearly, as before. (2) The softness difference is fitted on about 250,000 pixels of brightness at the frame's own resolution, in 128 × 128 tiles spread over the compared part (a small frame in at least 4 × 4 tiles). Only the side with more detail is ever blurred. Per tile, the count of pixels that would be changed at the slider's lowest cut-off (decision 115; brightness only, with decision 102's tolerance) after a blur is divided by the count with none, each plus 1. The fit takes the median over the tiles whose sharper side has at least 2 levels of brightness detail (`SHARPEN_TILE_DETAIL`), whether or not they differ. Sigma, in frame pixels, is searched from 0.3, times 1.2 a step, up to 2 × max(1, frame pixels per new pixel), and used only when the median falls by at least 10%. (3) The sharper side's brightness is blurred once by that sigma: Y changes and I and Q stay as they were. The fit and the blur use the same filter (a Gaussian up to sigma 2, three running boxes above). The copies are kept with the comparison, so the slider gives at every position the areas a fresh comparison gives (decision 113). The worker then holds one old-picture-sized copy more, two when the old side was blurred, dropped as in decision 114. Same-size pairs, moved pictures and frames over the ceiling are compared exactly as before. The result is deterministic. Measured: an AI-upscaled portrait (735 × 915 against 2940 × 3660) went from 41 Area cards to none, and the answer key gained `img-26-upscaled-soft`, `img-27-resized-with-edit` and `img-28-downscaled-soft`. Cost, on the development machine, different-size pairs only: pairs with a 3 to 12.5 MP frame took +0.24 to +1.72 s longer in Node (five pairs; a sixth was 0.36 s faster, within noise) and +0.93 to +4.86 s longer in the production build in Chromium (four pairs; the run-to-run noise there is up to about 1 s) (ROADMAP Stage 10). Memory at the worst case (the old side blurred), peak over idle in Node: 283 MB at a 12 MP frame and 384 MB at 25 MP (sampled; 448 MB by the OS peak); at 36 MP, with the blur forced, 605 MB sampled and 679 MB by the OS peak, which set the ceiling. Known limits: (a) a deliberate blur or sharpening of one region of a different-size pair is not reported at the default sensitivity (the comparison before this decision did not report it either); at 0.05 it is, sometimes in several boxes. (b) A low-contrast edit narrower than about 2.4 new pixels (on a pair 4 times apart) can be lost, because the sharper side is blurred. (c) An edit over about half the voting tiles turns the matching off: the result is then the area average alone, with more noise and nothing hidden. (d) Pictures moved through an accepted move are not covered: a sharp 4x upscale also turned 2° still gives 36 Area cards (ROADMAP Stage 10). (e) Heavily compressed pictures (JPEG quality about 20) can give more areas at the slider's High end than before (59 against 50 on a portrait control). (f) A blur or sharpening of the whole picture on a different-size pair is absorbed by the fit and never reported. (g) An old photo against a copy 4 times smaller, blurred by 1.2 and saved at JPEG quality 50, still gives about 5 Area cards: the JPEG noise dominates, so no blur is fitted (a milder case, `img-28`, is fixed).

- **125. Picture view fixes after review (Part F1, 2026-10-25).** These replace the parts of decisions 119, 120 and 123(a) they name. (a) Selecting a change (replaces the second half of 120): at the fit zoom nothing moves and Reset to fit stays off, since the whole picture is already in both panes. Zoomed in, a box (the box itself, not its label) that is wholly inside the pane leaves the view alone; one partly or wholly outside is moved in at the same zoom by the least that gives it a margin of 16 pixels (less when the pane is hardly larger than the box); one larger than 80% of the pane gets the zoom at which it fills four fifths of it, centred, never below the fit. Both panes always share the one view. (b) Number labels (replaces the label rule of 119): they are drawn over the pane in screen pixels, not inside the picture's stage, so a turned old picture keeps them upright. A label is 17 pixels high and 10 + 7 pixels per character wide. It goes above its box, left edges together, else inside the box's top left corner (only a box at least that big), else below it, and is drawn only when it lies wholly inside the pane and stays at least 2 pixels from every other label; otherwise the box is drawn plain. The selected change has its label first, on both panes (the dashed one stands for its place on the other picture), and when no free place exists it is moved into the pane; but only while its box is at least partly inside the pane. A box wholly out of sight, after a zoom or a pan, has no label, the selected one included, so no label points at nothing. At the fit the whole picture is in the pane, so the selected change always has its label there. It is put first so the rest keep clear of it. The rest are tried largest box first, then in list order. The result depends on the view only: the same view always gives the same labels. (c) A result opens with the page at the top, so the scroll position of the upload screen does not carry over; zoom, Reset and the keys never scroll the page. The page shift reported after pressing zoom could not be reproduced with a real mouse click at window heights 440 to 1000 (see the review notes); what was found is the carried-over scroll (34 px at a 560 px window) and a test-driver click that scrolls its button into view. (d) One column (under 1024 px): a picture result puts the viewer (tabs, Previous and Next, zoom bar, panes) above the change list, and the list is part of the page, not a box with its own scroll, so no card is cut in half. Selecting a change brings the viewer back into view when the pictures are off the screen, and leaves the page alone when they are on it. The cost: a result with 200 cards is a 27,800 px page on a 390 px screen. Desktop (1024 px and over) is unchanged: the list keeps its own scroll box. (e) 123(a) is fixed for every result: the list, not the sticky box, is the containing block of the hidden type labels. Measured once on a pair that was lost, not reproduced since; the change leaves document results looking identical. Still known limits (not changed here): an animated WebP shows its first frame or the original file (123c); one-finger pan works only when zoomed in (123b).

- **126. The other five picture views (Part F2, VIEW-5 to VIEW-10, 2026-10-26).** (Its Difference parts, (h), (i) and the Difference wording in (a), (b), (c) and (j), are history: decision 130 removed the Difference view.) (a) The tab row of a picture result is Side by Side, Overlay, Slider, Fade, Flicker, Difference, in that order, and no Redline (decision 121). It is also shown when a pair has no change, so Difference of such a pair can be opened. Under 1280 px the six tabs wrap into two rows of three; from 1280 px they are one row of six. Each tab is at least 44 px tall. Documents keep Side by Side and Redline. (b) One view state for all six tabs (decisions 118 and 119): zoom, pan, Reset to fit, the selected change and the sensitivity belong to the picture viewer, not to a tab. Switching tabs changes what is drawn, never where. A view the user has not moved follows the fit of the pane it is in, so a single-picture view, whose pane is as wide as the viewer, fits larger than one pane of Side by Side; once the user has zoomed or panned, the same `{ scale, x, y }` is used in every tab. (c) The four views that show both pictures in one pane (Overlay, Slider, Fade, Flicker) and Difference have one pane, with the old picture, the new picture and the boxes as three layers with the same matrices as Side by Side: the old one through the move, the new one as it is. A layer is as large as the pane, so a clip, an opacity or visibility on it never moves a picture. The two pictures stay mounted when the tab changes, so switching among these five is a style change. The file head row (old left, new right) is shown in every view. Every box is drawn on the one stage in the new picture's pixels (a box of the old picture through the move), the selected one thick with its number label by decisions 120 and 125; there is no mirror box, since there is one stage. (d) Overlay: the new picture over the old at 50%, no control (`OVERLAY_BLEND`). (e) Slider: old picture on the left of a vertical divider and new on the right, by a clip of the new layer in the pane's own space (`clip-path: inset`), so zoom and pan do not move the divider. It starts at 50% (`DIVIDER_START`). It is a `role="slider"` handle 44 px wide with the name "Divider between the old picture on the left and the new picture on the right", moved by mouse or touch drag, by Left and Right (1%, Shift 10%), and by Home and End; the pane's own arrow-key panning does not also run. It moves only when the user moves it, and keeps its place when the tab is left and opened again. (f) Fade: one range input, "Fade from old to new", 0 to 100 in steps of 1, starting at 50 (`FADE_START`); the new layer's opacity is the value. At 0 only the old picture shows; at 100 the old layer is hidden, so only the new picture shows even where it is transparent. Its value text reads "Old picture only", "New picture only" or "N% new picture, M% old picture". (g) Flicker: old and new swap by turning the two layers' visibility on and off, once a second (`FLICKER_INTERVAL_MS`), and never faster than twice a second (`FLICKER_MIN_INTERVAL_MS` 500, the floor of the timer), which is a full old-new-old cycle once a second at most. The row has a Pause and Play button and a line saying which picture shows. It starts paused when the system asks for reduced motion (`prefers-reduced-motion: reduce`), otherwise playing from the old picture. The timer exists only while the tab is open: leaving it clears the timer, and coming back starts again from the old picture. A swap decodes and draws nothing. (h) Difference is built in the web app, not taken from the engine, which sends no difference picture (this replaces the engine picture of plan 3.10; no engine change). The first time the tab opens, the old picture is drawn through its move and the new picture as it is, into two canvases of the new picture's size, reduced when above 4,000,000 pixels (`DIFFERENCE_MAX_PIXELS`), and read once. Each pixel's difference is the byte of decision 100 with the transparency rule of decision 97; the pixels the old picture does not fully cover (outside its frame after the move) are set to 0, as decision 95 leaves strips one picture covers out of the comparison. The one-byte-per-pixel map (at most 4 MB) is kept while the viewer is open, so the tab opens at once afterwards, and is drawn at the slider's cut-off: a pixel is shown at its own byte as grey when it is more than the cut-off's byte (decision 112), otherwise black, so brightness is the difference, linearly. No difference is black; an identical pair is all black. The sensitivity slider redraws it without making the map again. While the map is made the pane says "Working out the difference…"; a failure says "The difference couldn't be drawn." (i) Known limits. The browser's own decoder and colour management give the Difference view its pixels, the engine's readers give the comparison its pixels, so a pixel can differ by a few levels between them (decisions 89 and 97); levels under the cut-off are drawn black, and at the slider's High end a JPEG may show faint noise. A picture above 4,000,000 pixels is compared in Difference at a reduced size, so a change of one pixel may be weakened there. The edge pixels of the old picture that are only partly covered are not compared (a seam one pixel wide). Measured in Chromium on the production build, a 12 MP pair (4000 x 3000): a tab switch among the other views took 17 to 42 ms until painted; the first open of Difference 489 to 548 ms; later opens 42 ms; the browser process's memory rose by about 210 to 230 MB when Difference was first opened (decoded copies and canvases for the one pass, not released at once) and did not grow with later switches. Memory limit, measured again after the F2 fix-up (same pair, process tree RSS, three runs): 735 to 778 MB after the comparison, +211 to +212 MB when Difference is first opened, and still +159 to +160 MB after a forced garbage collection (HeapProfiler.collectGarbage), so it is not only lazy collection; the canvases and decoded pictures are let go at the end of the pass, which did not change these numbers. The first open took 0.5 to 0.64 s in five runs on this build (0.5 to 1.0 s in five runs of the build before the fix-up, so 1 s is the worst seen). The cause of the held memory was not traced further. Tried and rejected: decoding each picture to a bitmap at the map's size (`createImageBitmap` with `resizeQuality: 'high'`) and closing it. It cut the rise to +117 to +122 MB and +64 to +71 MB after collection, but it draws differently from the browser's own scaling: on a 12 MP pair 2,782 of about 4,000,000 map pixels changed by up to 18 levels, and on `img-26` (a 4000 x 2252 picture reduced to the map) 41,797 of about 4,000,000 pixels fell on the other side of the default cut-off (177,960 non-black before, 141,397 after), and the first open took 0.7 to 1.6 s. So Difference keeps the browser's own drawing. Two pixels of `img-04-resaved-jpg` are drawn at byte 33 at the default cut-off (31) while the engine reports no change: the engine's own difference at those two pixels (188, 106) and (188, 133) is byte 30, and its largest byte on the whole picture is 30. The cause is the byte, not the minimum area: the browser's displayed pixels (the Difference view) differ from the stored values the engine's reader takes by a few levels there, and the engine measures JPEG colour in blocks (decision 106). Drawn on the build before the fix-up too, so the picture is not a result of the drawing path. Known limit: a JPEG pair the engine reports as unchanged can show a few faint pixels in Difference (`img-04`: 2 pixels at byte 33 at the default cut-off, 530 at the High end where the engine itself finds 29 changes). The cut-off is not raised for it. (j) After the review of F2: the Difference canvas is given its size on every draw (moving the sensitivity slider used to leave it 0 x 0 on `img-10` and `img-02`, a blank pane); the no-change result has one frame round the views, as a result with changes has; the Fade range keeps its 44 px touch height and its keyboard focus ring hugs the range (a ring drawn 12 px in from the top and bottom of the touch box). The views fit the scene, which is the new picture together with the old one through its move, so on a shifted pair the new picture's rectangle leaves an empty strip at the right or the bottom of the pane (`img-05`: 42 of 842 scene pixels wide); that strip is not compared (decision 95) and is not a defect. A fullPage screenshot of img-10 showed an empty pane once; real window resizes (sizes listed) did not, so it is recorded as not reproduced, cause not found. Sizes: 1400x900, 1400x1700, 390x844, 1400x900, on img-10 (upright-pixel sources) and img-02 (file sources), Difference, and on img-10 Overlay and Side by Side: the canvas stayed 800 x 600, the picture was in the pane every time, and 12 repeats of the same fullPage steps on img-10 gave a black pane every time.

- **127. No text selection in a picture pane (Part G1, 2026-10-27).** Reported: on the real portrait pair of decision 124, in Overlay, after moving the picture with the mouse, a faded copy of the old picture sat beside the new one with a hard vertical edge, and at another time a horizontal seam with a darker band ran across the picture. Cause, measured in Chromium 151 on the production build: the matrices were right in every state checked (fit, drags in four directions, wheel, the zoom buttons, Reset to fit, every change card, a round trip through the other five tabs), both pictures sat within 0 pixels of each other, and the drawing matched the two sources blended as the styles say, with software drawing, with `--disable-gpu`, with `--enable-gpu-rasterization` and on a real GPU (NVIDIA GeForce GTX 1650 Ti through D3D12 under WSLg, at device pixel ratios 1, 1.25 and 1.5). What was wrong was the mouse drag. The pane allowed text selection, so a drag started a selection that took in the stage and the old picture; a later drag that began inside the selection became the browser's own drag of the selected content (`dragstart`, then `pointercancel` on the pane). The picture then stopped after the first 10 px step of the drag (every later drag in the sequence, in every direction), and the browser carries an image of the selection with the pointer while it drags. Fix: the panes of every picture view have `user-select: none` (with the `-webkit-` form), so no selection forms there; a select-all made elsewhere no longer takes in the pictures either. Nothing else changed: no matrix, no layer, no opacity. Checked by `tools/browser-checks/picture-drag.mjs` (16 drags in Overlay and in Side by Side on `img-26` and `img-02`: before, 14 drags stopped at 10 px, with 14 `dragstart` and 14 `pointercancel`; after, every drag moved by its whole distance and none of those events fired). Not verified: what the browser drew while it dragged. Its drag image is drawn outside the page, so no page screenshot shows it, and the faded copy with a hard edge and the seam in the report were not seen here. They fit a drag image of the selected old picture, but that is a reading of the report, not a measurement. Rivon's Windows Chromium may also draw through paths not tested here (Windows compositing, Skia Graphite).

- **128. Screen fixes after the real-world tests (Part G3, 2026-10-28).** (a) **Difference note for pictures of different sizes.** (History: removed with the Difference view by decision 130.) When the old and new pictures have different pixel sizes (the upright sizes of decision 98, width or height), the Difference tab shows one quiet line above the picture, in the row Fade and Flicker use for their controls: "The two files have different sizes, so some faint lines along edges may not be real changes." Nothing is shown when the sizes are equal, and in no other tab. It is a note (`role="note"`), read in order by a screen reader, muted text with no colour meaning. It does not cover the pane, the boxes, the labels or the zoom bar, and the pane keeps its height; like the Fade and Flicker rows, it moves the pane down the page by its own height (39 px at 1400 px wide, 82 px at 390 px). Display only: no card, count or map changes. Why: G2 and G3 found that on pairs of different sizes the Difference picture shows edge speckle the comparison does not count (`people-portrait-4x`: 92,989 non-black pixels, no area; G3 `pair2`: 83% of its non-black pixels outside the five real differences). Checked in Chromium on the production build: `people-portrait-4x` (735 x 915 against 2940 x 3660) and G3 `pair3` (609 x 811 against 606 x 813) show it, `app-scrolled` (1280 x 800 both) does not.
  (b) **Move amounts and sizes on the cards.** Image shifted, Image scaled, Image rotated and Dimensions changed keep their label and location ("Whole file", section 5 and RES-2) and add one line under them, where decision 36 puts what a Style changed card changed: "120 px up", "16 px right and 8 px down", "30 px left" (from the signs of dx and dy, decision 109), "125%", "90° clockwise" (the degrees and direction the card carries), and "2048 × 1536 → 1536 × 2048" (the card's old and new values). Selecting one of these cards adds the same words to the Previous and Next line, which a screen reader hears: "Change 1 of 1: Image shifted, 120 px up". The values are the engine's own, already rounded (decision 109); the web app only writes them. Other cards are unchanged, and no card, count or location changes. The location is kept rather than replaced by the amount, because every entry shows its location (RES-2). Checked in Chromium on the production build against the G2 truth: `app-scrolled` "120 px up" (truth: shifted 0, -120), `graphic-pixelart-shift` "16 px right and 8 px down" (truth: 16, 8), `other-food-rot90` "90° clockwise" and "2048 × 1536 → 1536 × 2048" (truth: turned 90° clockwise, 2048 x 1536 to 1536 x 2048; the photo was not viewed).
  (c) **Metadata changed cards as one row.** Section 4 makes grouping a display device ("a group shows as one line with a count beside it", never changing the summary), RES-4 asks for it, and decision 93 puts every Metadata changed card in one group, so the change list shows two or more Metadata changed cards that sit together in one group as one row: "Metadata changed · 9 fields", its location ("Whole file") under it. The row is a button (`aria-expanded`, `aria-controls`) that opens and closes the list of its fields under it; it starts closed. Each field stays its own card and button, reachable with Tab and named for a screen reader ("Modified: Metadata changed Whole file Make"), and every Metadata changed card now names its field under its location, grouped or not. The summary, the card count and "Change N of M" count every field as before; Previous, Next, P and N go through each field in order, and the row opens by itself when they reach one, with that field marked as the current change. A single Metadata changed card is not grouped. **Only Metadata changed is grouped here; the other kinds of grouping (RES-4 in general) stay in Stage 8.** (Kept as recorded: since the audit fix of 2026-11-10 every group is one line with a count, as section 4 says, and decision 152 (c) asks for it; the other groups are the ones the engine already sets, and the summary still counts every card.) Checked in Chromium on the production build: `other-food-rot90` (11 changes: Dimensions changed, one row of 9 fields, Image rotated) and `other-map-road` (6 changes: one row of 5 fields, Area changed); Tab reached all 9 and 5 fields, and P then N walked "Change 1 of 11" to "Change 11 of 11".
- **129. Crop-shifted pictures: a second way to accept a move, and an edge band (Part G4b, 2026-10-28).** Changes decisions 107 and 95. (a) **Decision 107:** a move is also accepted when the changed share without the 3 × 3 tolerance (decision 102), through the move, is at most half the share without the tolerance with no move. The existing rule stays as the other way to accept, and every other check (the still fit, the corners, the scale range) is unchanged. For pictures of the same size the share with no move never has the tolerance, so this never accepts more there. Why: on a crop shifted by a part of a pixel the tolerance already hides most of the offset, so the move cannot halve the share with it. G3's `pair2` (611 x 810 against 612 x 807, the crop shifted 1.5 px right and 1 px down): the aligner found the move within 0.04 px and passed every other check, but the share with the tolerance fell only to 0.74 of its unaligned value (1.056% to 0.782%, most of that the five real differences); without the tolerance it fell to 0.215 (8.885% to 1.909%). (b) **Decision 95:** when the canvas sizes differ, with or without a move, pixels within 4 px of either picture's edge are not compared (never more than 2% of the shorter side of the smaller picture, rounded down, so none below 50 px). Why: a cropped file often keeps a light frame line along the cut, 1 to 3 px wide in G3 (`pair2`: on the old picture's right edge and the new picture's left edge; `pair3`: the old picture's last column), which the comparison reported as thin full-height strips. The band holds for the matched copies of decision 124 too. The answer key is unchanged (0 missed, 0 false alarms) and no expected result changed. Measured (strict: an area found only when it overlaps a true box, with no growth; the same in Node and in Chromium on the production build): `pair2` move accepted, false areas at the default 14 to 0 (3,824 to 0 pixels of false boxes), at Low 10 to 0, at High 46 to 75 by count but 2,793 to 2,774 pixels, with no full-height strip left (before, two strips 193 and 98 px wide spanned four of the five differences, so High found 1 of 5 cleanly; now 5 of 5); `pair3` false areas 16 to 8 at the default and 47 to 31 at High; `pair4` 55 to 37 at High; no difference lost at any sensitivity. Difference on `pair2` (the web view follows the accepted move): 42,489 to 9,443 non-black pixels, 83% to 24% outside the five differences. The 30 scored G2 pairs: the 22 right stay right, no true area lost, false areas the same at the default and Low and 461 to 458 at High (`people-portrait-4x` 12 to 11, `logo-gradient-4x` 22 to 20). A 12 MP pair (median of 5): same-size re-save 1,521 to 1,424 ms, a 1.5 px crop shift 6,102 to 4,901 ms (4 false areas to none); peak memory (median) 229.4 to 230.9 MB and 322.4 to 322.4 MB. Known limits: (a) on a pair of different sizes, a real edit lying wholly inside the edge band is not reported (one just outside it is); (b) the `pair3` rib specks remain (8 false areas at the default: 1 px cactus ribs that bilinear sampling at almost half a pixel softens by about two thirds, decision 111(a)); (c) High still gives many small specks on crop-shifted photos (`pair2` 75, `pair3` 31, `pair4` 37); (d) `pair2` at Low also misses difference 3 (found 4 of 5, unchanged by this decision).
- **130. Difference view removed (Stage 6 Part A, 2026-10-29).** What: the picture result offers five views, Side by Side, Overlay, Slider, Fade and Flicker, in that order, with no Difference tab and no Redline (decision 121). VIEW-10 is withdrawn; its ID is kept so the numbering does not move. Removed from the web app: the Difference tab and its icon, the difference map the web app built (`pictureDifference.ts`, its canvas reduced to 4,000,000 pixels, the map kept between visits), the "Working out the difference…" and "The difference couldn't be drawn." messages, the note for pictures of different sizes, and their tests and styles. Under 1280 px the five tabs wrap into two rows (three, then two); from 1280 px they are one row of five. Why: the owner's decision ("we do not need it"), for a simpler screen; it also showed speckle the comparison does not count on pictures of different sizes and held memory after its first open. Supersedes: decision 126(h) and (i) and the Difference parts of 126(a), (b), (c) and (j), and decision 128(a), which are now history; the six picture views of 126 are five. What stays: the four single-pane views and Side by Side exactly as decisions 118 to 120, 125 and 126(b) to (g) describe them, one shared zoom and pan, the boxes, the sensitivity slider, and the engine unchanged: the engine's own difference map (decision 114) is still kept in the worker for the slider's regroup, and was never used by the view. Stage 6 reuses the five views page by page for PDF pages and SVG (VIEW-13). The tab state was never saved or put in the address, so no old value can ask for Difference.

## Stage 6 decisions

Choices made in Stage 6 where this spec was silent. Numbered on from the Stage 5 list. The plan is `docs/STAGE6_PLAN.md`; its own eight decisions (section 6, approved by the owner on 2026-10-29) are written "plan decision 1". Decisions 131 to 141 were recorded on 2026-10-29. Their measurements come from the Part B spike (`review-shots/s6b.md`) and Part B2 (`review-shots/s6b2.md`), in Playwright's headless Chromium 151.0.7922.34 on the development machine, with the repo's pdf.js 6.4.299. "Renderer peak" is the summed RSS of the Chromium renderer processes, which hold the worker. Decisions 142 to 145 were recorded on 2026-10-31; their measurements come from Part C0 (`review-shots/s6c0.md`), on the same machine and browser, on synthetic scanned PDFs (a 4-core, 8-thread laptop; `navigator.hardwareConcurrency` 8).

- **131. PDF pages are drawn in the comparison worker (plan decision 1, 2026-10-29).** Changes decision 65. pdf.js draws each page with `page.render` into an `OffscreenCanvas` inside our comparison worker, and the pixels are read back with `getImageData`; the page's main thread draws nothing. pdf.js's own helpers expect a page with a DOM, so the reader gives it three factories of its own: (a) a canvas factory that makes `OffscreenCanvas`es; (b) a filter factory that adds no filter (pdf.js's own builds SVG filters in `document`, so transfer functions and high-contrast filters are not drawn); (c) a binary-data factory that loads files with plain `fetch` (pdf.js's own reads `document.baseURI`, which a worker does not have, so without it no font or fallback file loads: "Unable to load font data"). pdf.js's standard fonts (`pdfjs-dist/standard_fonts/`) are served from our own site and passed as `standardFontDataUrl`, so a PDF that does not embed its fonts is drawn with the same fonts everywhere. pdf.js's plain-JavaScript fallbacks for JPEG 2000 and JBIG2 images (`openjpeg_nowasm_fallback.js` and `jbig2_nowasm_fallback.js` in `pdfjs-dist/wasm/`) are served from our own site and found through `wasmUrl`. Without them those images are drawn blank (0 non-white pixels; "JpxError: OpenJPEG failed to initialize", "Jbig2Error: JBig2 failed to initialize"); with them both are drawn exactly (23,886 of 23,886 dark pixels of a 400 x 300 grey test pattern, the same as the Flate copy). The fallbacks contain no `eval` or `new Function` and are loaded by `import()` from our own origin; no `.wasm` file is served, and with `useWasm: true` the policy blocks `WebAssembly.instantiate` and pdf.js falls back the same way. Decision 65's option list changes: `CanvasFactory`, `FilterFactory`, `BinaryDataFactory`, `standardFontDataUrl` and `wasmUrl` are added; `useWasm: false`, `isOffscreenCanvasSupported: false` and the other options stay. "Only text is read" now reads: the text, and the drawn page with its image placements; annotations, links, forms, attachments and scripts are still never read or followed. The security policy text does not change. Measured, one 300-page text file (`pdf-real-01`'s two pages repeated), standard fonts served: 10.5 s at 72 dpi and 22.6 s at 150 dpi in the worker, renderer peak 266 MB and 298 MB. The readback is exact: a 257 x 129 random pattern put and read back differs in 0 bytes, and five solid fills in 0 pixels.
- **132. Pages are matched at 72 dpi and compared at 150 dpi (plan decision 2, 2026-10-29).** Every page of both files is drawn once at 72 dpi for its fingerprint: a hash of its text (without the header and footer bands, decision 133), a hash of the decoded pixels of every image it draws (from `page.getOperatorList`, with each image's place on the page), and a 32 x 32 grey thumbnail (each cell the average of its part of the page). The pixels are then let go; no page is kept. The image hash is of decoded pixels, because pdf.js does not give an image's stored bytes through its public API. Each renderer is stable with itself (the same image gave the same hash every time), but a JPEG is decoded differently in Node and in Chromium, so a hash is only ever compared with one made in the same run. A page is drawn again at 150 dpi, and compared as a picture, only when it needs it: (a) paired pages whose text is equal but whose thumbnail or image hashes differ; (b) paired pages whose text changed, up to the cap of decision 141. Paired pages that are equal in all three are not drawn again. Why the image hash: a thumbnail hardly sees a small picture swap (a 40 x 40 px logo on a US Letter text page: 4 of 1,024 cells changed, by at most 28 grey levels), while the hash changed, and the 150 dpi comparison found the one area (61 x 59 px). Measured, a pair of 300-page text files: fingerprints 13.6 s and 11.3 s in the worker (about 25 s), renderer peak 338 MB; about 94 MB from the first file had not been returned when the second started.
- **133. How pages are paired (plan decision 3, 2026-10-29).** First by text fingerprint, in order, by the longest common run of equal fingerprints, as paragraphs are paired; a page with no text uses its picture fingerprint (thumbnail and image hashes) instead. An equal pair out of order is Page moved (ROADMAP Stage 1, decision 1). Inside each gap between paired runs, the pages left over are paired as edited pages (no page card; their paragraphs are compared as text): (a) when the gap has as many old pages as new, in order, one for one; (b) otherwise, best pair first by containment, the share of a page's 3-word shingles found in the other page (the larger of the two ways), at 0.5 or more (`FOUND`), keeping only pairs that keep their order. Containment is used only for pages of 15 words or more (`MIN_WORDS`); a shorter page has too few shingles to measure. In a gap of unequal size, a pair in which a page has fewer than 15 words (both pages with text) is scored instead by shared words: 2 x shared words / (words in A + words in B), each page's words counted once, lowercase, without punctuation at either end ("week." is "week", Part C2 round 3); such pairs are taken best first after the containment pairs, at 0.5 or more (`SHARED_WORDS`); in a tie the earlier page is paired, so the later copy is the one added or removed (decision 12); a pair that crosses another pair of the gap is dropped. A page with no text is never scored this way (added in Part C2 T1, 2026-11-04, owner-approved: a slide edited next to an inserted slide was Page removed plus two Page added; with the rule, one Page added, and slide 8 paired by shared words at 0.56). A page still without a partner is Page added or Page removed, unless it has 15 words or more and its text is mostly found (containment 0.5 or more) on the other file's pages of 15 words or more left without an equal partner (shorter pages there are not counted): then it is the same text reflowed or edited, with no page card, and its paragraphs are compared as text (decision 76). A blank page (no text) that is added or removed is Page added or Page removed, as `pdf-15` expects, even when it is the only difference (owner decision, 2026-11-04). (Changed in Part C2, 2026-11-04, approved by the owner: this replaces pairing by the Jaccard index of shingles at 0.5 or more, which made reflowed and short pages into Page removed plus Page added. Measured on 30-page text pairs built from the GPL-3 text, pages of about 140 words, the added pages from the Apache-2.0 and MPL-2.0 texts: every page reflowed, the last 40% of its text moved to the next page, scored 0.984 to 1.000 against the other file's pages left over; truly added or removed pages 0.000 to 0.044 (0.015 to 0.161 against the whole other file). The pairing gave 30 pairs and no card on the reflowed pair, the 5 pages added and 2 removed exactly, and 1 page added and nothing else on a page inserted with every later page reflowed.) A page's text for pairing leaves out the header and footer bands (decision 75), so "Page 3 of 4" against "Page 4 of 5" does not make two equal pages unequal. Measured on a sketch (with the Jaccard rule): a 5-page file with page 3 edited paired 3 with 3 at 0.764, the best other score 0.424, nothing added or removed; `pdf-04` gave Page added 3; `pdf-05` Page moved 4 to 2; a file with "Page N of M" footers and a page inserted gave Page added 3 and nothing else. Known limit: the containment margin was measured on synthetic pairs only, not on real files.
- **134. One Page layout changed per page (plan decision 4, 2026-10-29).** A paired page whose text is the same words in the same order but whose drawing differs outside its image rectangles gets one Page layout changed card, located "Page N", however many areas the picture comparison finds on it. The header and footer bands are found by decision 75 and taken out of the story by decision 76; in the picture comparison each page-number line's strip is masked (the full page width, from the line's top to 0.3 of its font size below the baseline, padded 3 px), so a changed page number is not a layout change. Measured: on a file with "Page N of M" footers and a page inserted, the four matched pages gave 1, 1, 2 and 2 areas without the mask (the changed digits, 10 x 14 px) and 0, 0, 0 and 0 with it.
- **135. Image added, removed, moved and resized in PDF and Word (plan decision 5, 2026-10-29).** Besides Image changed, PDF and Word results report Image added, Image removed, Image moved and Image resized (3.4, DOC-6). In a PDF, an image's place is its drawn box on the 72 dpi page, as decision 142 says (changed in Part C2, 2026-11-02; before, its place came from the operator list's transform).
- **136. Word page layout, and Word pictures DiffDoc cannot open (plan decision 6, 2026-10-29).** A change of page orientation or page size in a Word section is Page layout changed, located by its section ("Section 2"), with the old and new values ("Portrait → Landscape"). Pictures inside a Word file that the picture readers cannot open (EMF, WMF, TIFF) are compared by their bytes only: Image changed when the bytes differ. A known limit.
- **137. SVG is cleaned in the worker and drawn from a blob (plan decision 7, 2026-10-29).** The SVG is cleaned in the comparison worker by our own allow-list over our own XML parser (decision 48's rules: no DOCTYPE, depth at most 256), not by DOMPurify or `DOMParser`, which do not run in a Web Worker. The page draws the cleaned text, never the user's file, in an `<img>` from a blob URL; an SVG drawn as an image runs no script and fetches nothing. `img-src 'self' data: blob:` already allows it, so the security policy does not change. The library line in `packages/engine/README.md` is updated when the SVG reader is built.
- **138. SVG drawing size, and the same look written differently (plan decision 8, 2026-10-29).** An SVG is drawn at its own size (its viewBox, or its width and height), with the longer side at most 4,000 px and at least 512 px, white behind transparent parts, both sides at the same size. A style property equal to the attribute it replaces (`fill="red"` against `style="fill:red"`) is not a change.
- **139. How drawn pages are tested (Part B, 2026-10-29).** Node engine tests assert areas, cards, pairing, and hashes made in the same run only. They never assert exact pixels or thumbnail values, and never compare a page drawn in Node with a stored browser drawing. Every Stage 6 Part also gets a short Chromium check (`tools/browser-checks/`), run before the Part is signed off. Why: Node and Chromium never draw identical pixels. On `pdf-01` to `pdf-08` (37 pages, old and new) no page was identical: with standard fonts served, at most 0.05% of pixels differed on text pages (largest byte 2 to 64) and 2.60% on the JPEG page at 150 dpi (3.58% at 72 dpi), because Chromium decodes JPEG with its own decoder; without the fonts, up to 14.34% (largest byte 255). But `comparePictures` at the default sensitivity, a Node page against the Chromium page at 150 dpi with fonts served, gave 0 areas on all 37 pages, and Chromium drew every one of the 37 pages byte-identical to itself. Both sides of a real comparison are drawn by the same renderer.
- **140. The security policy is also sent as an HTTP header (Part B2, 2026-10-29).** The host sends the Content-Security-Policy as an HTTP header on every response (the page, the worker script, every asset), and the built page keeps it as a meta tag too. Why: a meta tag reaches the page, but not the comparison worker, which takes its policy only from its own script's HTTP response. Proved in Chromium on the production build, inside its own comparison worker after a real comparison: with the meta tag only, `WebAssembly.compile` compiled, `eval("1")` and `new Function("return 1")()` both returned 1, and a `fetch` to another origin (a local server on another port) reached it and read status 200; with the header, the same four gave CompileError, EvalError, EvalError and "TypeError: Failed to fetch", and the other server got no request. A worker the page makes from a `blob:` URL takes the page's policy even with the meta tag only (all four blocked, no request). Part B's reading that the header blocked WebAssembly but `eval` still returned "1" was the probe: Playwright's `evaluate` is a DevTools evaluation, which Chromium lets evaluate strings by default (CDP `Runtime.evaluate`, `allowUnsafeEvalBlockedByCSP` true unless set); WebAssembly and `fetch` are not covered by that. Run after a timer, or with that flag set to false, the same probe gives EvalError. With the header on, a text pair, a picture pair and a PDF pair compare as before, with no console error and no policy violation; pictures still draw from blob URLs. Where it is set: one policy text, `apps/web/csp.ts`, used for the meta tag and for the `vite preview` header; `apps/web/public/_headers` (copied into `dist/`) holds the same text for the host; `scripts/csp-header.test.mjs` (in `npm run check`) fails if they differ or a response lacks the header, and `tools/browser-checks/csp-header.mjs` checks the worker in Chromium. The dev server sends no policy, because its hot reload needs inline scripts. The policy text does not change. Deployment (ROADMAP Stage 11) must send the header; a host that cannot send it is not allowed.
- **141. At most 50 changed pages are drawn (Part B2, 2026-10-29).** (Kept as recorded. Not built: after Part E nothing draws a text-changed page again, so the cap has nothing to redraw; Part F revisits it, decision 147 (o).) For a PDF pair, at most 50 paired pages whose text changed (decision 132(b)) are drawn again at 150 dpi and compared as pictures. The rest are listed as "changed, not drawn", with one plain note. Why: a 300-page pair with every page changed would take about 4 to 6 minutes: fingerprints about 25 s in the worker, 150 dpi redraws 2 x 22.6 s, and the picture comparisons 0.5 to 0.9 s per page (measured in Node).
- **142. One render per page (Part C0, 2026-10-31).** Changes decision 132: the images of a page come from its drawing, not from `page.getOperatorList`. A page is drawn once at 72 dpi with the render option `recordImages`, and its images (decoded pixels, position, size) are read from `page.imageCoordinates` and `page.objs`. pdf.js's own `getOperatorList` plus `render` decodes every image twice (the two use different cache keys: `getOperatorList` adds the `OPLIST` rendering-intent flag), which is why the Part B2 scan numbers were about twice too slow. If a page's drawn image boxes do not match the images found in `page.objs` (an image shared across pages, an inline image, an image mask, anything unexpected), that page falls back to the slow path (`getOperatorList`, then `render`), which is always correct. A page with more than one image takes the slow path too (Part C1): the drawn boxes come in drawing order and `page.objs` in the order pdf.js resolved the images, so they cannot be matched one to one. An image's place is its box on the 72 dpi drawing, in points from the top left; on the slow path it is the same recorded box when every drawn image recorded one, otherwise the image's matrix on the page. The flow relies on pdf.js's internal image id prefixes (`img_` and `mask_`), which are not public API, so `pdfjs-dist` is pinned to the exact installed version (no caret), and a test fails if the assumption breaks. Old and new are always read with the same decoder path and the same options; a test checks it. Browser-decoded and pdf.js-decoded pixels differ slightly (a colour JPEG: 6.6% of values, by up to 4 levels), so a hash is only compared with one made in the same run (decision 132). Measured, 100 pages of each synthetic scan, against the operator list plus render: grey JPEG 44.0 to 20.4 s, A4 grey 86.8 to 42.8 s, A4 colour 65.2 to 38.5 s, 1-bit CCITT 23.2 to 12.6 s; the same image hashes and the same thumbnail on every page checked, the fallback used on pages 2 to 5 of the mixed test file (an image shared by pages 1 to 3, which pdf.js keeps for the whole document from the second page that uses it, an inline image, an image mask) and on no scan page.
- **143. Image hash (Part C0, 2026-10-31).** Decoded pixels are hashed with a fast 64-bit non-cryptographic hash instead of SHA-256 (about 18% faster over the whole read). The trade-off, plainly: a pair of images crafted on purpose could give the same hash, and the change between them would be hidden; an accidental clash is about 1 in 10^19. Old and new hashes are always made in the same run by the same renderer. Two other ideas were rejected. Hashing a reduced copy (a 256 x 256 box average) misses lossless changes: on a 1-bit CCITT page, two pixel columns swapped inside one cell and one black pixel moved by 1 px were both missed at 256, 128 and 64. Skipping the render for pages that are only one image is rejected: its thumbnail, made from the decoded image, does not equal the one from the drawn page (31 to 41% of the 1,024 cells differ, by up to 20 grey levels), so the two kinds of page could not be compared.
- **144. Pages are read by several workers (Part C0, 2026-10-31).** The pages of a pair are read by several workers: 4 by default, or fewer if `navigator.hardwareConcurrency` is lower, and 2 when the images are large (colour or big scans), to hold the renderer's memory down. Large means a decoded image of 16 MB or more on the first, middle or last page of either file (`LARGE_IMAGE_BYTES`); those pages are read first and not read again (Part C2). The page reading takes the files as Blobs (the Files the user chose): each page worker reads its own bytes and hands them to pdf.js without a copy, the comparison worker holds no file during page reading, and a worker closes a file before it opens the other one (Part C2). Measured in Part C2 (2026-11-02, the same machine and browser, the files given as disk-backed Files): a colour scan pair with 2 workers peaked at 838, 885 and 905 MB (3 runs; the page 4 MB, the comparison worker 3 MB, each page worker 120 to 134 MB of V8 heap and buffers), taking 97 to 116 s with the machine loaded (load average 1.6 to 3.2, swap 311 to 734 MB); the grey scan pair with 4 workers peaked at 656 MB. Before Part C2, the same colour pair with 2 workers peaked at 1048 to 1106 MB, the files held also by the page and the comparison worker. Measured in Part C0, 300-page pairs, time in the workers (median of 3): a colour scan pair with 4 workers 53 s at a renderer peak of 1.26 GB, with 2 workers 61 s at 917 MB; a grey scan pair with 4 workers 49 s at 731 MB. Measured on the real app (2026-11-05, Chromium on Linux, the security policy sent as a header, 2 workers, the colour scan pair, 3 runs): renderer peak 1008, 991 and 993 MiB, from a base of 204 MiB (the page keeps the file bytes it read when the files were chosen, about 84 MB, plus about 20 MB of app); the same harness on the test page gave 889 MiB (base 101 MiB). Figures called MB in these docs are MiB (1,048,576 bytes), read from `/proc` VmRSS. `isOffscreenCanvasSupported` stays false: true made 1-bit scans 3.3 times slower and doubled the memory, and pdf.js applies it to the whole document.
- **145. Time promise for big PDFs (Part C0, 2026-10-31).** A 300-page text PDF pair: about 25 s. A 300-page scan pair: reading the pages took 60 to 80 s (median 67 s) for the grey scan pair with 4 workers in Part C2 (2026-11-02, 3 interleaved runs, peak 665 to 675 MB; Part C0's own flow took 63 to 86 s, median 67 s, in the same session), 126 to 181 s with 1 worker (peak 285 to 289 MB), and 56 to 116 s for the colour scan pair with 2 workers, depending on machine load (peak 838 to 905 MB with the files passed as Blobs); a 300-page text pair against itself took 21 to 29 s with 1 worker and 12 to 19 s with 4; with the 150 dpi redraws and the picture compares: **measured in Part E (2026-11-05, decision 147)**, replacing the estimate of "about 2 to 3 minutes": on the real app in Chromium (the built site, the policy header on, the same harness as decision 144's real-app runs), a 300-page scan pair is not drawn again at all (its pages have no text, decision 146), so its time is the page reading: 39 s for the grey scan pair (renderer peak 798 MiB) and 72 s for the colour scan pair (1018 MiB), one run each; the worst text case, 300 text pages each with its own picture re-encoded, took 48 to 53 s with the small chart (renderer peak 731 to 732 MiB, 3 runs) and 80 to 86 s with a full-page picture on every page (1045 to 1046 MiB, 3 runs), the page cards showing after 6 to 16 s. Long runs show progress ("Reading page 120 of 300") with a Cancel button, and the page-level results (Page added, Page removed, Page moved) are shown before the picture compares finish (built in Part E, decision 147).
- **146. PDF images on paired pages (Part D, 2026-11-05).** Builds decision 135 for PDF. For each pair of pages (decision 133, a moved page too), the images of the two fingerprints (decision 132: each image's drawn box on the 72 dpi page, decisions 135 and 142, and the fast hash of its decoded pixels, decision 143) are matched in four steps (`compare/pageImages.ts`): (1) the same hash at the same place is the same image, no card; (2) the same hash elsewhere, nearest first, is one Image resized when the width or height differs, else one Image moved (old and new page linked, locked decision 1), and never also Image changed; (3) an old and a new image left over whose boxes overlap, the largest overlap first, are a suspect: both pages are drawn again at 150 dpi (decision 132), each image's own box is cut out of its page, and the two cut-outs are compared by the picture comparison as it is (Stage 5, default sensitivity, or the one in the options); any area makes one Image changed, however many areas there are; no area means the same picture (a re-encoded image), so Image resized or Image moved if its box changed, else no card; (4) images still left over are Image removed (located at the old page) and Image added. Every card is located "Page N" (the new page, except Image removed), content type Image, Major. Image cards are listed among the story's cards by page. **Place tolerance: 2 pt** (`POSITION_TOLERANCE_PT`): two boxes are the same place when x, y, width and height each differ by at most 2 pt. Why above 1 pt: Chromium and Node 24+ give pdf.js's recorded image corners as Float16 and Node 22 as Float32; on A4 and US Letter pages the same box then differs by up to 0.3 pt in place and 0.4 pt in size (measured on 20,000 random boxes); a test rounds the corners both ways and gets the same answer for boxes moved by 0 to 0.7 pt (no change), 50 and 100 pt (moved) and scaled by 150% (resized). **Pages without text are left out** (owner decision, 2026-11-05): when either page of a pair has no text outside its header and footer bands, its images give no card, because such a page may be a scan, which the notice of decision 83 already says is not compared yet (Stage 7). **No cap** (owner decision, 2026-11-05): only pages with a suspect are drawn again, and decision 141's cap of 50 stays for Part E's redraws of text-changed pages. Pages are drawn in the comparison worker after the page workers have finished, one pair at a time; the pdf.js documents are opened only when a page has a suspect, and closed before the result. Answer key: `pdf-06` (6 areas inside the chart, one Image changed), `pdf-16` to `pdf-19` and `pdf-22` added and scored, all five written by the answer-key generator's own PDF writer (`build_pdf` in `tools/answer-key/generate.py`, pictures encoded by Pillow), none by third-party PDF software (owner decision, 2026-11-05); `pdf-19` (the chart's JPEG at quality 88, decoded and encoded again at quality 90) gives 0 areas, so no card. Known limits: (a) a lossless picture of flat graphics re-encoded as JPEG gives false areas (the bar chart stored losslessly against JPEG quality 90: 17 one-pixel seams along the bar edges at the default sensitivity), so one false Image changed; the same weakness as Stage 5's flat-graphics recompression (ROADMAP Stage 10); (b) a picture-only page (no text) gets no image cards until Stage 7; (c) a re-encoded picture moved to a place where its boxes no longer overlap is Image removed plus Image added, because only identical hashes are matched apart; (d) a real move or resize of 2 pt or less (in x, y, width or height) is not reported, by design of the tolerance; on pages over about 2,000 pt on a side, Float16 rounding can approach the tolerance; (e) an image drawn under or over text is cut out with that text, so a text edit on top of a picture can also give Image changed; (f) the 2-pt place is in the page's drawn coordinates: a page whose rotation changed moves every image (decision 70); (g) every redrawn suspect page costs two 150 dpi drawings and one picture comparison of the cut-outs (Node 22, 5 runs, median: `pdf-06` 933 ms, `pdf-22` 366 ms, `pdf-19` 106 ms; pairs with no suspect 0 ms); (h) worst case with no cap, **measured in Node only** (2026-11-05, Node 22, one machine): 300 text pages each with the answer key's chart (400 x 250 px drawn 300 x 187.5 pt), every chart re-encoded (JPEG quality 88 to 90): page reading 18.6 s, then the Part D step 42.0, 55.0 and 58.1 s over 3 runs (600 redraws, 0 cards). Not measured in Chromium; with Chromium's 150 dpi drawing about 2.3 times Node's (decision 131's figures), an **estimate** of about 1.5 to 2.5 minutes in all for that pair, inside decision 145's "about 2 to 3 minutes". Larger pictures cost more: 300 pages each with a full-page picture would mean cut-outs of about 2.2 MP, at 0.5 to 0.9 s per comparison (decision 141's figure), so about 2.5 to 4.5 minutes for the Part D step alone, an **estimate** that would break decision 145's figure (**measured in Chromium in Part E, decision 147 (g): 80 to 86 s in all for the full-page case and 48 to 53 s for the chart case, inside 3 minutes**); and decision 145 counts Part E's capped redraws on top. Pages without text (scans) are never redrawn, so scan pairs are not affected; (i) **open gap:** decision 145 says the page-level cards (Page added, Page removed, Page moved) are shown before the picture compares finish; this is not built: the whole result, image cards included, arrives at once. Part E builds it (owner decision, 2026-11-05); **built in Part E, decision 147 (f)**. Cost on the 300-page colour scan pair (C300): none; its pages have no text, so the files are not opened again (measured in Node: the Part D step took 0.05 to 0.74 ms over 5 runs, no drawing, no memory change).
- **147. PDF Page layout changed, the notice removed, early page cards (Part E, 2026-11-05).** Builds decision 134 (plan decision 4, option a) in `compare/pageLayout.ts`, run with decision 146's images in one drawing per pair (`compare/pageImages.ts`, `pagePictureCards`). (a) **Which pairs:** a pair of pages (decision 133) is looked at only when it is paired in order (a moved page's card is Page moved; added and removed pages are not pairs), both pages have text outside their header and footer bands (a page without text may be a scan, left to Stage 7, as decision 146 leaves its images), the two fingerprints' text is equal character for character (header and footer lines are not in it, decision 76), and no other card is on either page: no story card located on its new page (or on its old page, for a removed or moved paragraph) and no image card of decision 146. (b) **The check:** a page size differing by more than the tolerance in width or height, or another rotation, is one card with nothing drawn; equal thumbnails and equal image hashes are the same drawing, nothing drawn (decision 132); otherwise both pages are drawn at 150 dpi, and on both the same strips are painted white: every header and footer line of either page (the rectangles kept by the page reading, all band lines, not only page numbers: this changes decision 134's mask, which named page-number lines only, because an edited header would otherwise give a card on every page), across the whole page in the line's direction, placed on the drawing through the page's own drawing transform (so rotated pages and pages whose box does not start at 0, 0 are masked right), and every image box of either page. Byte-equal after masking: no card. Otherwise the picture comparison as it is, at the sensitivity: any area, or a whole-page move it accepts, is one card. (c) **The card:** Page layout changed, Modified, content type Page, Major, located "Page N" at the new page, listed among the story's cards by page, first among its page's picture cards. A card found by drawing has no old or new value and no group. A page size or rotation change (owner decision, 2026-11-05) carries the old and new size as drawn, in whole points, as its old and new value ("595 × 842 pt", and ", turned 90°" when the page is stored turned; no paper names such as "A4"), shown as one line under its location like decision 128(b): "595 × 842 pt → 612 × 792 pt"; and every page whose size changed the same way shares one group (section 4, Group: `page-size: <old> → <new>`), so Stage 8 can show them as one line. Display only: the counts and the locations do not change. A page size change gives one card per page (decision 134), so a 300-page A4 file saved as US Letter gives 300 cards, in one group; `pdf-20` (2 pages) gives two. (d) **Tolerance: 2 pt** (`LAYOUT_TOLERANCE_PT`, the same as decision 146's place tolerance): each mask is that much larger on every side, and two page sizes within it are the same paper. Why: Chromium and Node 24+ give pdf.js's recorded image corners as Float16 and Node 22 as Float32 (up to 0.3 pt in place, 0.4 pt in size, decision 146), and an image's drawn edge is anti-aliased over about one pixel more (0.5 pt at 150 dpi); 2 pt covers the whole drawn image in both, and both pages are masked alike, so the same PDF gives the same answer in Node 22 and in Chromium. A4 is written 595.276 x 841.89 by some programs and 595 x 842 by others; A4 against US Letter differs by 17 and 50 pt. (e) **The notice removed:** the `pdfPicturesAndLayout` flag, `MESSAGES.pdfPicturesAndLayoutNotCompared` and its place among the quiet notices (`INFO_NOTICES`) are deleted (decisions 77 and 83); "Some pages in these files have no text to read…" stays until Stage 7. (f) **Early page cards (decision 145, owner decision 2026-11-05):** when a PDF pair has pages to draw, the result so far (properties, headers and footers, page cards and the story's text cards; no image or Page layout changed card yet, and never "No differences found") is sent to the screen before any page is drawn, with a progress line under the summary, "Checking pictures and page layout: 3 of 12 pages done" (`MESSAGES.checkingPictures`, counting the page pairs to draw), and a thin bar; with no card so far the screen shows the progress line where the tick would be. The whole result replaces it in place; the summary counts are the whole result's, and a selected card stays selected at its new place. Leaving the result (Back, Home, New Comparison) stops the drawing. A failure while the pages are drawn goes back to the upload screen with the section 8 message. A pair with nothing to draw shows only the whole result, as before. The final result is the same as without the early step. (g) **Measured in Chromium** (2026-11-05, the real app, built site, header on, Playwright's Chromium 1234 on the development machine, 4-core laptop, 3.9 GB RAM; peaks summed VmRSS of the renderer processes from `/proc`, MiB): 300 text pages each with its own 400 x 250 px chart re-encoded (JPEG quality 88 to 90): 47.6, 51.7 and 53.4 s, page cards after 6.4 to 10.6 s, renderer peak 731 to 732 MiB, 0 cards; the same with a full-page picture (1240 x 1754 px, drawn 595 x 842 pt, text on top) on every page: 79.9, 85.0 and 86.1 s, page cards after 15.0 to 16.1 s, peak 1045 to 1046 MiB, 0 cards; the grey scan pair (A300) 38.7 s, peak 798 MiB, and the colour scan pair (C300) 71.9 s, peak 1018 MiB, one run each, no page drawn again. What decision 141's cap would cost on scan pages, which the app never draws again (a check page with the engine's page reader and picture comparison in a Chromium worker): 50 page pairs drawn at 150 dpi and compared, 23.6 to 26.6 s for the grey pair (draw 17.2 to 19.7 s, compare 5.4 to 5.9 s, peak 350 to 385 MiB) and 24.2 to 24.9 s for the colour pair (peak 779 to 780 MiB), 2 runs each, 0 areas on all 50 pages. Node 22 on the same machine was slower: 96 s (chart) and 323 s (full page). Answer key: `pdf-07` (one card, Page 1) scored; `pdf-20-page-size-changed` added (A4 to US Letter, 2 pages, a Page layout changed at Page 1 and at Page 2) and scored; `pdf-21` gives no layout card on the later pages; `pdf-08`, `pdf-14` and `pdf-19` give none. Known behaviour and limits: (h) **a font or size change with the same words is Page layout changed** (owner decision, 2026-11-05): the drawing differs, it is a visible change, and nothing else reports it; decision 74 was about font names, and this compares the drawing, not names, so decision 74 still gives no Formatting changed. The limit: the same document re-saved by another PDF maker can draw its text differently (other fonts, other glyph placement) and give Page layout changed cards; (i) an edited header or footer, or "Page N of M" totals, can make many pages need drawing at 150 dpi (103 of 300 in the measured case; 0 cards, but the time); (j) a layout change inside a masked strip (beside a header line, or under an image box) is not seen; (k) a change of 2 pt or less in page size is not reported; (l) a page whose story card sits on it (a paragraph that starts there) gets no layout card even if the paragraph also moved; (m) the cards jump nowhere in the views until Part F's page views (built in Part F, decision 148 (d)); (o) **decision 141's cap is not built**: after Part E nothing draws a text-changed page again (a page with a text card gets no layout card, decision 147 (a)), so the cap has nothing to limit; no code is kept for it, and Part F revisits it with the page views; (n) **the 1373 MiB case, investigated (owner request, 2026-11-05):** 300 pages with the same text on every page and their own chart, every chart re-encoded, one page inserted after page 150 (new file 299 chart pages plus the insert). The first run's 1373 MiB renderer peak (3235 MiB for all of Chromium) was the measuring harness, not the app: it took a full-page screenshot of the result screen, which with two cards shows the whole 300-page Side by Side view, a page 110,824 px tall. Without the screenshot, 2 runs: renderer peak 783 and 784 MiB while the pages were drawn, 576 to 578 MiB before the result, 744 to 751 MiB 5 s after it; without the insert (no card, so no Side by Side view while drawing) 672 MiB. The extra 110 MiB is the Side by Side view of 300 pages on screen during the drawing and after it: held by the screen as shown, not by the engine, so nothing was changed. Every page is drawn because every chart was re-encoded (299 suspect images), not because of a footer: the pair has none. With the same charts (no re-encode): nothing drawn, no early step, 30.8 s, peak 574 MiB (the page reading); with a "Page N of 300" footer, so the numbers after the insert change: 103 page pairs drawn (the others' thumbnails did not change), 96.8 s, early cards after 27.8 s, peak 654 MiB, 0 layout cards; with a footer that never changes: nothing drawn, 30.5 s, peak 577 MiB. Time: these follow-up runs were made with the machine about 4 times slower than the runs in (g) (the same 50-page scan redraw took 97 s against 24 to 27 s), so only their ratios count: the insert pair took 257 and 273 s with its early cards after 28 and 32 s, against 232 s and 29 s for the same pair without the insert in the same session, about 1.1 to 1.2 times; on the faster machine earlier (with the screenshot) it took 79.6 s, early cards after 6.5 s. The plan's 1 GB line (`docs/STAGE6_PLAN.md`, Part B): this case peaks at 784 MiB, under it; over it on the renderer are the full-page-picture worst case (1045 to 1046 MiB) and the colour scan pair C300 (1018 MiB, about 1000 MiB since Part C2), both recorded in ROADMAP Stage 10.
- **148. PDF page views (Stage 6 Part F, VIEW-13, 2026-11-06).** Owner decisions, 2026-11-06 (all six the recommended options). Changes decision 82's "no picture views for PDF". (a) **The tab row:** one row, as the mockup sets Overlay beside the text tabs: Side by Side and Redline (the text, decision 82), then Pages (the two pages drawn side by side), Overlay, Slider, Fade and Flicker, the five picture views of decisions 118 to 120, 125, 126(b) to (g) and 130, for one page at a time. Four tabs a row, then three, until 1440 px, where the seven fit one row; each tab at least 44 px tall; under 480 px the tab icons are left out so the names fit at 390 px with no sideways scroll. The arrow keys, Home and End move along the row. Word, TXT and Markdown keep the document views only (VIEW-14; updated 2026-11-21 to match decision 176 (a): Side by Side, Redline, Text View and Raw Changes); image results are unchanged. A PDF with nothing changed has no text views (RES-5) but shows the five page tabs, opening on Pages, as a picture pair with nothing changed opens its views (decision 126(a); confirmed by the owner, 2026-11-06). (b) **The page picker:** a row above the zoom bar, shown only in the five page views: Previous page, a native list named "Page, N in all" with every entry, "M of N", and Next page, each at least 44 px tall. Only the entry shown is drawn (the one the views open on, (d), or the one the user or a card picks), never the others, so a 300-page file is a list of 300 entries and one drawn pair. An entry with changes says how many in words ("Page 2 · 1 change"), so colour is never the signal. The entries are the new pages in order with the old page paired with each (decision 133), and every old page with no partner where it was, by the Page removed card's rule (`pageRows`, `compare/pages.ts`). Names: "Page 5", "Page 7 (old page 6)", "Page 3 (only in the new file)", "Old page 4 (only in the old file)". (c) **A page only one file has, and a moved page:** Pages shows the page and, in the other pane, "No old page: this page was added." (or "No new page: this page was removed."); the four one-pane views show that page alone with the note "This page is only in the new file." (or old), and their controls (divider, fade, flicker) are not shown. A moved page shows its old page beside its new page. `PictureViewer` takes an optional `missing` side for this; nothing else in it changed. (d) **Opening page and cards (NAV-1):** the page views open on the first entry with a change, else the first, until the user picks one. In a page view a card takes the picker to its page: a page card to its page (the old page for Page removed), a text card to the page its paragraph starts on as the text views show it ("p. 4", the old page for a removed paragraph), with no box, a header or footer card to its page, an image card to its page with its image box selected (decision 120), and a Page layout changed card to its page with the whole new page as its box, since the card says "somewhere on this page". In a text view an image card or a Page layout changed card, which the text views cannot show, opens Pages at its page; any other card stays in the text view. A property card goes nowhere. The image boxes come from the worker beside the cards (`pdfPages.boxes`: the card's index, its side, its page and its box in pixels of the 150 dpi page), never in them: the cards, counts and answer key are unchanged. Each box is numbered with its card's place in the list and named "Change N, Image changed" for a screen reader. Image moved and Image resized have a box on each page (owner decision, 2026-11-06): the image's old place on the old page and its new place on the new page, both sent by the worker. Selected, the new page's box is drawn thick and the old page shows the same number dashed at its own (old) place; in the one-pane views both places are on the one page, the new one thick and the old one dashed. Not selected, each page shows its own box with the card's number. The cards and counts are unchanged. (e) **Drawing:** at 150 dpi (`REDRAW_SCALE`), the size the engine compared at (decisions 132, 146, 147), in the comparison worker (decision 131), on request (`draw` message, `ComparisonWorker.drawPages`). The page keeps only the Files the user chose (owner decision, the memory conflict: references to the files on disk, not their bytes; the Stage 10 fix that drops `Chosen.input.bytes` is not blocked). For each entry shown the worker reads the old File, opens it, draws its page and closes it, then does the same with the new File, and transfers the two pictures to the page; it keeps nothing. The page shows them through the upright-pixel canvases of decision 122. **No cap on the page size** (checked 2026-11-06): the drawing (`drawPage` in `readers/pdf/pages.ts`, the same one decisions 146 and 147 use for their redraws) makes a canvas of the page's full size at 150 dpi, and no limit in `model/limits.ts` or pdf.js option caps it. A US Letter or A4 page is about 2.2 MP (8.7 MB of pixels a side); an A0 page (2384 x 3370 pt) would be 4967 x 7022 px, 34.9 MP, about 140 MB of pixels a side, about 280 MB for the two pages shown, plus the same while the worker draws them. Not measured; a cap on the longer side is a Stage 10 item (ROADMAP). Choosing another entry drops the pictures shown before it is drawn; closing the result, Back, Home and New Comparison drop them, and a page still being drawn then ends the worker (PRV-6). While the pictures and layout are still checked (decision 147 (f)) the page views say "The pages can be viewed when the pictures and page layout are checked." and draw nothing. A file that cannot be read any more shows its refusal message in the pane (`MESSAGES.fileUnreadable`); any other failure "This page couldn’t be drawn." (section 8). These texts and the one-sided page notes of (c) are `MESSAGES.pagesWaiting`, `drawingPage`, `pageNotDrawn`, `noOldPage`, `noNewPage`, `onlyInNewFile` and `onlyInOldFile` (owner decision, 2026-11-06). The two pages are placed at one scale, top left on top left, with no move. (f) **Measured in Chromium** (2026-11-06, the real app, built site, header on, Playwright's Chromium, development machine; renderer memory is the summed VmRSS of the renderer processes, MiB, 1.5 s after each entry is drawn): `pdf-06` page 2 drawn in all five views, 1240 x 1755 px each side, the Image changed box shown, no console or page error, no policy violation, no request outside our origin; at 390 px no sideways scroll and every tab 44 px tall; dark mode the same. 20 different entries in turn on a 24-page text pair with a chart on every page (the chart changed on even pages): 315, 349, 384, 298, 333, 368, 286, 320, 355, 289, 325, 360, 296, 331, 367, 299, 334, 369, 308, 339 (the 20th 24 MiB above the first), each drawn in 87 to 236 ms; 308 after Back. On the colour scan pair C300 (no cards, so no boxes): 926, 935, 933, 950, 916, 1016, 878, 902, 936, 886, 919, 869, 902, 935, 885, 918, 868, 902, 935, 885 (the 20th 41 MiB below the first), each drawn in 420 to 923 ms; 852 after Back. One C300 reading, 1016 MiB, is at the plan's 1 GB line. In Node a C300 page opens in 82 to 589 ms and draws at 150 dpi in 1.24 to 1.47 s. Again on the final build after the follow-up (2026-11-06, machine slower: C300's result 90.4 s against 67.1 s): the 24-page pair 295 to 373, the 20th 78 MiB above the first (on a peak of the same sawtooth), draws 111 to 545 ms, 242 after Back; C300 861 to 1016, the 20th 22 MiB above the first, draws 695 to 1713 ms, 828 after Back.

- **149. Word pictures (Stage 6 Part G, 2026-11-06).** Builds decision 135 for Word and decision 136's bytes-only rule; removes the picture notice of decision 64 (section 8). Owner decisions, 2026-11-06 (the four design questions, each the recommended option, and the ten defaults below, all approved as written). (a) **Reading.** Every `a:blip` of a `w:drawing` (`r:embed`, else `r:link`) and every VML `v:imagedata` (`r:id` or `o:relid`), in the body, in table cells, in headers and in footers, is a picture; one inside a text box, a footnote, an endnote, a comment or `mc:Fallback` is not (decisions 46, 52). Its bytes come through the relationships of the part it is in (`readers/docx/pictures.ts`), unpacked under decisions 40, 48 and 49; a part used by several pictures is unpacked once. Its display size is the drawing's `wp:extent` (EMU, 12,700 to the point) or the width and height in the VML shape's style, in points; a picture whose file says no size has none (0 by 0) and is compared at its own pixel size. It is a `DocumentImage` block that follows the text of its paragraph in the story; a picture in a table cell follows its table. (b) **Place, moved and unchanged (question 1).** A picture's place is its place in the story: pictures are lined up together with the paragraphs, headings, list items and tables around them by the same longest-common-run alignment as the text (`compare/docImages.ts`), each picture keyed by a hash of its bytes (checked byte by byte). The same bytes lined up: no card, or Image resized when the display width or height differs by more than **0.5 pt** (`RESIZE_TOLERANCE_PT`; Word stores exact units, so this only absorbs rounding). The same bytes left over in another place: Image moved, the old and new places linked (locked decision 1); moved and shown at another size is **one Image resized**, never both, as decision 146 does. The same bytes are never decoded: identical bytes are the same picture whatever the part name or relationship id. Pictures left over in the same gap are paired in order. (c) **Bytes and display size both different (owner question, 2026-11-06; the accepted-move rule below approved by the owner for Word, 2026-11-06).** Two PNG, JPEG or WebP pictures paired in a gap are decoded by the Stage 5 readers (colour and orientation as decisions 97 and 98), each reduced to its display size at **150 dpi**, never enlarged, then both to the smaller of the two sizes, and compared by the picture comparison as it is, at the default sensitivity or the one in the options (question 4: display size). Any area, or a move of the content inside the picture that the alignment accepts (the content shifted, scaled or turned within the picture: the comparison then gives no area but the pictures differ), is **one Image changed, and no Image resized beside it**, whatever the display sizes; the card says the picture is different, and a new size is part of that. No area and no move (a re-encoded picture): **Image resized** when the display size differs by more than 0.5 pt, else no card. Any other pair is compared by its bytes only: the bytes differ, so **one Image changed**, and no Image resized beside it. (d) **Left over:** Image removed (located in the old file, decision 58) and Image added. Every card has content type Image, Major, and sits among the text cards in story order. (e) **Location (question 2):** section 5 as for a block: "Page N" when the file's pages are known (decisions 42, 45), else Under "heading", else Start of document; a picture in a table cell "Table N, row M" (the table numbered as decision 54, the row counted from 1 with deleted rows dropped); a picture in a header or footer "Header, page N" or "Header" (and Footer), as decision 56 locates its band. The catalogue lets the five Image labels use the table-row, header and footer forms (they are section 5 forms already). (f) **Headers and footers:** compared by band (section, kind and variant, decision 56) with the same steps and no text; the same change in several sections, as with one header part used by several sections, is one card, at the first of them (default 7). A header or footer with pictures and no text gets no Header or Footer added, removed or changed card for its empty text. (g) **Formats (defaults 1, 2):** PNG, JPEG and WebP, told apart by their bytes, are decoded; EMF, WMF, TIFF, GIF, BMP and every other type are compared by their bytes only (decision 136). Newer Word stores an SVG picture with a PNG copy: the PNG copy (`a:blip r:embed`) is compared and the SVG part (`asvg:svgBlip`) is not read. (h) **Linked pictures (default 3):** a picture whose relationship is `TargetMode="External"` is never fetched or opened; the link's text stands in for its bytes under the bytes-only rule (Image changed when the link text differs, added or removed like any other picture). A picture both linked and embedded uses its embedded bytes. (i) **Limits (default 4):** each picture part is unpacked under decision 40's zip limits; a PNG, JPEG or WebP whose header says it is over 120 megapixels refuses the whole Word file with "This file couldn't be opened safely, so DiffDoc stopped." (decision 94; **updated 2026-11-21 by decision 198 (c): the message is now "This picture is 400 megapixels. DiffDoc opens pictures up to 120 megapixels."**) while the file is read, before anything is decoded; over 50 megapixels it is reduced by the reader as decision 99 says, with no notice, since Word pictures are always compared at display size. The 50 MB file limit applies to the Word file as a whole, pictures included. (j) **Damaged pictures (default 5):** a PNG, JPEG or WebP that cannot be decoded (or whose header cannot be read) is compared by its bytes only; the file is not refused. Any other refusal while decoding (for example decision 89's "This browser changes picture data") refuses that file. (k) **Not compared, known limits (default 6):** crop and recolour settings on a picture (the same bytes cropped differently is no change); charts, SmartArt and drawn shapes, which have no picture bytes; pictures in text boxes, footnotes, endnotes and comments (decision 52); a change to the SVG part of an SVG picture alone; a picture inside a drawing group gets the group's display size; a floating picture's position offset is not compared (question 1). (l) **Memory and cancel (default 8):** pictures are decoded one pair at a time and let go after; Cancel is checked between pictures and inside the picture comparison. Identical files decode nothing. (m) **Views (question 3):** Side by Side and Redline show each picture as one row at its place in the story, with a placeholder, "Picture · 300 × 188 pt" (whole points), and the format when it is compared by bytes only ("Picture (EMF) · …"); a picture in a table cell is a row after its table. Marks as for paragraphs: added highlighted, removed struck through, a changed or resized picture struck through on the old side and highlighted on the new side (in Redline the old placeholder, then the new), a moved one with "Moved to" and "Moved from". A header or footer band shows its pictures' placeholders after its text. An image card jumps to its row or band (NAV-1). No picture bytes reach the page; no picture views for Word (VIEW-14). (n) **Measured in Chromium** (2026-11-06, built site with the security header, Playwright's Chromium, development machine, 8 cores; renderer peak is the summed VmRSS of the renderer processes, sampled every 200 ms, MiB; `tools/browser-checks/word-pictures.mjs --measure`): 50 pictures of about 2 MB each make a 99 MB Word file, over the 50 MB file limit (locked decision 5), so it is refused before comparing ("This file is 99 MB. DiffDoc compares files up to 50 MB."). Within the limit, every picture changed (JPEG quality 90, shown at 432 × 288 pt, compared at 900 × 600 px): 23 pictures of 2200 × 1600 px, about 2.0 MB each (45.7 MB files), 41.0 and 37.3 s to the result, peak 569 and 553 MiB; 50 pictures of 1500 × 1150 px, about 0.9 MB each (46.1 MB files), 58.4 and 84.2 s, peak 532 and 521 MiB; 23 and 50 Image changed cards, no console or page error. Where the time goes was not measured. Follow-up (2026-11-06, same set-up): the 23-picture pair again 44.7 s, peak 563 MiB, and the 50-picture pair 76.6 s, peak 519 MiB; 200 pictures of 360 × 270 px, about 50 KB each (10.0 MB files), shown at 144 × 108 pt, 100 of them changed: 39.0 and 38.0 s, peak 238 and 239 MiB, 100 Image changed cards (an earlier run with about 20 KB pictures: 31.4 s, 199 MiB), so about 0.4 s per changed pair even for small pictures; 50 identical pictures of about 0.9 MB (46.1 MB files, one paragraph edited): 1.8, 2.3 and 2.2 s, peak 421 MiB, one Text changed card. That nothing is decoded for identical bytes is shown by the engine test (a counting decoder gets 0 calls), not measured in the browser. (o) **Cancel and progress (follow-up, 2026-11-06).** Cancel in the middle of the picture step (18 s into the 23-picture pair) ends the comparison worker, shows "Comparison cancelled. Nothing was uploaded." on the start screen with Compare Files, with no console or page error, no policy violation and no outside request; renderer memory 208 MiB with the files chosen, 533 MiB just before Cancel, 245 MiB 3 s after (`word-pictures.mjs`). Before the follow-up the progress looked frozen during the picture step ("Comparing your files…" at 20% to the step's end). **Progress line (owner decision, 2026-11-06):** during the picture step the line says "Comparing pictures: 7 of 23 done" (`MESSAGES.comparingPictures`, in the style of decision 147's "Checking pictures and page layout: N of M pages done"), and the bar moves one step per pair from 0.2 to 0.3, the two values the engine already reported before and after the step; it never goes back. Only pairs that are decoded and compared count: identical bytes, bytes-only pairs and a pair already compared in another band (one header part in several sections, now compared once) do not. When no pair needs comparing there is no line. The worker sends `word-pictures-progress` (the first and last counts always, the ones between at most every 100 ms). Measured in Chromium on the 23-picture pair, read every 3 s: 1, 4, 7, 9, 13, 16 of 23 done, bar 20, 22, 23, 24, 26, 27%; Cancel at 18 s still ends the worker (209 MiB with the files chosen, 498 MiB before Cancel, 246 MiB 3 s after), no error. Nothing else about the step changed. Answer key: `docx-05` scored, `docx-11` to `docx-14` added and scored.

- **150. Word structural layout (Stage 6 Part H, 2026-11-06).** Builds plan decision 6 / decision 136: a change of a Word section's page orientation or page size is **Page layout changed**, located by its section ("Section 2"), with old and new values ("Portrait → Landscape"). Owner decisions, 2026-11-06 (the six design questions of `docs/STAGE6_PLAN.md` Part H, each the recommended option, all approved as written; recorded here). (a) **What counts.** Only `w:pgSz`'s `w:w` and `w:h` and the orientation they imply. `w:pgMar` (margins) and `w:orient` are read and bounded but never reported; columns, tables (already compared in Stage 4, decision 54), breaks and exact page layout are out. Exact Word page layout still needs the server helper (ROADMAP Stage 10, out of scope for V1). (b) **Pairing and breaks.** Sections are paired by order, index to index; only overlapping pairs are compared. A section only one file has gets **no card**: its text, headings and breaks are already reported by the Stage 4 comparer, so a second card would double-count (decision 45). A hard page break or a section break added or removed gets **no card**: decisions 42 and 45 count breaks only to assign page numbers, the resulting reflow is already reported as text changes, and 3.5 says a different page count is not a change of its own. (c) **Views (NAV-1).** Side by Side and Redline draw no mark for the card and it jumps nowhere: `compare/sectionLayout.ts` builds a card with no view ref, so `buildWordView` gives it an undefined target, as whole-file cards have (decisions 36 and 61). Word keeps the document views only (VIEW-14). (d) **The same layout, no false card.** Orientation is derived from `w:w > w:h`; `w:orient` (present or absent, "portrait" or "landscape") is read but never changes the answer, so a landscape section written with `w:orient` absent but width greater than height, and one written with `w:orient="landscape"`, are equal. The reader walks `w:sectPr` by element name, so the order of `w:pgSz`/`w:pgMar` and of their attributes is irrelevant: the same layout written in a different XML order gives no card. (e) **Size tolerance.** Exact twips, no tolerance: Word stores integer units, so any real difference in `w:w`/`w:h` is a change. Every number is bounded (`MAX_TWIPS` = 1,000,000, about 694 in, far above any real page): a missing, non-numeric, negative or absurd value becomes undefined, so that section has no valid page size and never crashes (Stage 4 safety, decisions 40 and 48). A section with no valid size in **either** file gives no card; when exactly one file has a valid size, the pair is one Page layout changed card with "not set" for the side that sets none (the earlier silent skip was a silent miss, fixed in the Part H follow-up). (f) **The card and its location.** Modified, Major, content type Page, one card per paired changed section, no grouping, old and new values ("Portrait → Landscape", "A4 → US Letter", or both, "A4 Portrait → US Letter Landscape"; when exactly one side sets a size the valid side names its whole layout, "A4 Portrait", and the other reads "not set"), located **Section N** (N counted from 1). Section 5 gains this new Word location form, the SPEC decision plan decision 6 said it needed. Known limits: a `w:orient` that contradicts the dimensions is a known limit (orientation comes from the dimensions); a section with no valid `w:pgSz` in either file gives no card by design (there is nothing to compare); margins are read but not compared; only hand-built Word files were checked (LibreOffice is not installed), as in Part G. Answer key: `docx-15-orientation`, `docx-16-page-size`, `docx-17-layout-reordered`, `docx-18-layout-invalid` (both sides without a valid size) and `docx-19-page-size-not-set` (only one side with a valid size) added and scored. Engine: `compare/sectionLayout.ts`, `SectionLayout` in `model/document.ts`, `w:pgSz`/`w:pgMar` in `readers/docx/body.ts`.
- **151. SVG cleaning and reading (Stage 6 Part I, 2026-11-09).** Builds plan decision 7 / decision 137: the SVG is cleaned in the comparison worker by our own allow-list over our own XML parser, before anything else happens to it (SVG-1). Owner decisions, 2026-11-09 (the eleven design questions of `docs/STAGE6_PLAN.md` Part I, each the recommended option, all approved as written; recorded here). (a) **What is cleaned.** An element that is not on the allow-list is dropped, and everything inside it with it: `script`, `foreignObject`, `iframe`, `object`, `embed`, `audio`, `video`, the animation elements (`animate`, `animateTransform`, `animateMotion`, `set`), `handler` and `listener` go this way, and so does any other element the list does not name. The list holds the elements that draw something (the shapes, the text, `image`, the gradients, `pattern`, `marker`, `clipPath`, `mask`, `filter` and its `fe*` primitives) and the ones that hold other elements (`g`, `defs`, `symbol`, `use`, `switch`, `a`), so that what is inside them is not lost with them. An attribute that is not on the allow-list is dropped, and so is every `on...` attribute whatever it is called. A `href` or `xlink:href` that is not a reference to something in the same file (`#fragment`) and not a `data:image/png`, `data:image/jpeg` or `data:image/webp` URL is dropped; an element that can only draw what it references (`image`, `use`, `feImage`) is dropped **whole** as well (decision 153 (j)), and any other element stays, so the file still draws what it drew; a `data:image/svg+xml` is dropped too, because it can carry a script. A `style` attribute and a `<style>` element keep their CSS, but only the safe parts of it: a declaration that points outside the file (a `url(` that is not a fragment), that runs code (`expression(`, `javascript:`, `behavior:`, `-moz-binding`) or that names another file (`@import`) goes, whole, and the declarations that are safe stay, so decision 138's rule (a style property equal to the attribute it replaces is not a change) still holds. An `@import` is dropped from a `<style>` element; a style attribute cannot hold one. Comments, processing instructions and `<metadata>` are dropped; `<title>` and `<desc>` are kept, because they are the file's own words and a change in them is a real source change. (b) **The rules of the parser.** The same rules every XML file DiffDoc reads follows (Stage 4 decision 48), now in `readers/xml.ts`, which the Word reader shares: for the Word reader a DOCTYPE anywhere is refused as unsafe, so no entity is ever defined and an entity bomb cannot be expanded; nesting deeper than `LIMITS.xmlMaxDepth` (256) is refused as unsafe; XML that is not well-formed is damaged. **This changes decision 137's "no DOCTYPE" rule, for SVG files only.** A DOCTYPE that has **no internal subset** (no `[ ... ]`), such as `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">`, is now accepted and ignored when the file is an SVG: a real SVG file often names the SVG 1.1 DTD, and nothing is ever fetched (the parser reads the DOCTYPE as text, drops it, and the cleaned file has no DOCTYPE in it at all). A DOCTYPE that **has an internal subset** is refused as unsafe, whatever entities it defines, because that is where entities are defined. The Word reader and every other XML reader are exactly as they were: any DOCTYPE in a Word part is still unsafe (decision 48). A new limit joins them: at most `LIMITS.svgMaxElements` (100,000) elements in one file, more is refused as unsafe, so a file of half a million tiny shapes cannot take the page with it. The 10 MB SVG limit (section 7) is unchanged and is checked at the front desk before the file is read. (c) **The messages.** A file that cannot be opened is refused with one of the two section 8 messages that already exist: XML that is not well-formed, or a file whose root is not an `<svg>`, is **damaged** ("This file is damaged and couldn't be opened."); a DOCTYPE with an internal subset, nesting deeper than the limit or more elements than the limit is **unsafe** ("This file couldn't be opened safely, so DiffDoc stopped."). An entity reference that XML does not define is not well-formed XML, so it is damaged. No new message is added. (d) **The model.** `SvgModel` (`model/picture.ts`) keeps its element tree exactly as it was (tag, id, attributes, text, children), so Part J matches elements by id, then by path, then by content without changing the model; it gains `cleaned` (the cleaned SVG as text, which the page draws from a blob URL, never the user's file) and `size` (the SVG's own size in user units: its viewBox, or its width and height), and `picture` becomes optional until Part K draws it. The tree's text is the file's text with runs of whitespace made one space, because that is what SVG shows; the cleaned text keeps the characters as they were written, so the drawing does not change. (e) **The comparison.** An SVG pair is read and cleaned, but nothing is compared yet: Part J compares the insides of the files (SVG-2) and Part K the pictures (SVG-3). Until then the result carries the two files' details and no cards, and it does not say "No differences found." SVG stayed in `NOT_BUILT_YET` until Part K, so the site did not offer it; the answer key reached the reader through `compareWithUnfinishedReaders`. (f) **The front desk.** A DOCTYPE with an internal subset (the entities of an entity bomb) is still an SVG file, so the front desk recognises it and the reader refuses it as unsafe; before this the file was called damaged at the door. (g) **The answer key.** `unsafe-04-svg-with-script` is scored (the script and the `onload` are gone from the cleaned text, and the file is read), `unsafe-11-svg-entity-bomb` is scored (the unsafe message) and `unsafe-13-svg-foreign-object` is scored (the foreignObject is stripped, so the two files are the same). `unsafe-10-svg-external-reference` and `unsafe-12-svg-huge-canvas` are made but not scored yet: "drawn, and no request leaves the page" and "drawn at the capped size" can only be checked when the SVG is drawn, in Part K. **Both are scored in Part K1 (decision 153);** the browser check that shows no request leaves the page is Part K2's. Known limits: the cleaner knows the elements and attributes of SVG 1.1 and the common SVG 2 ones; an SVG that uses an element outside that list loses it, and with it whatever is inside it; an outside `href` or `xlink:href` is dropped, so a link that changes from one outside address to another is not seen: both sides end up with no `href` at all (and an `image`, a `use` or an `feImage` that pointed outside the file is gone altogether, decision 153 (i)); only UTF-8 files are read (a UTF-16 SVG is refused by the front desk); the drawing size (decision 8) is applied from Part K1 on (decision 153). Engine: `readers/svg/read.ts`, `readers/svg/clean.ts`, `readers/xml.ts`, `SvgModel` in `model/picture.ts`, the SVG branch in `compare.ts`.

- **152. SVG inside the file (Stage 6 Part J, 2026-11-09).** Builds SVG-2 (SPEC 3.9): the insides of two SVG files are compared, element by element, and the change cards of section 3.9 are written. Owner decisions, 2026-11-09: the fifteen design questions of `docs/STAGE6_PLAN.md` Part J, each with the recommended option, and afterwards the matching order was refined by the owner and approved (see (b)). (a) **What is compared.** The two cleaned element trees (decision 151): what the cleaner removed is never compared, so the comparison sees the drawing the files hold and not the words they were written with. The labels are the five of section 3.9: Element added, Element removed, Element changed, Element moved and Text changed. (b) **How elements are matched**, in this order: **id, exact content, path, similarity.** (1) *Id*: an element with an id matches the element with the same id in the other file; a file that uses the same id twice pairs its copies up in the order they appear, so the later copy is the one reported. (2) *Exact content*: an element that is still free matches an element with the same tag, the same own text and the same attributes, compared as a set, so the order the attributes are written in is not part of the match. (3) *Path*: an element that is still free matches the element with the same tag in the same place among its same-tag siblings, when the two are the same element. (4) *Similarity*: what is left over is paired with what is left over, gap by gap (the gap between two matched elements on one side is the gap between the same two on the other side), when the two are the same element. **Two elements left over are the same element when they have the same tag and either they are alike or their own text differs.** Two elements are *alike* when they have the same tag and at least half of the attributes of the element with fewer attributes are named the same **and hold the same value in both** (a half counted as a whole number, so one attribute out of one never has to match and one out of three does). The place attributes (`x`, `y`, `cx`, `cy`, `x1`, `y1`, `x2`, `y2`, `dx`, `dy`, `points`) and the `transform` are not counted on either side of that fraction, so a moved or turned element can still pair. Two elements with no attributes outside the place ones are alike when their own text is the same. **Elements of a different tag are never alike and never paired.** A difference in the own text never makes two elements different elements: it is a Text changed card (section 3.9). So two unrelated elements of the same tag whose attributes are all different are one Element removed and one Element added, never one Element changed. The plan puts path before content; the built order matches exact content before path, because an element inserted before an unchanged sibling would otherwise give a false Element changed plus a wrong Element added. This is the owner's approved reading of the plan. (c) **The cards.** *Element added* and *Element removed*: one card for the element, located in the file that has it (a removed element is located in the old file), with the element written out as the file writes it: its start tag with its attributes, and its own text. A whole group is one card: its children are not listed again, so nothing is counted twice. *Element changed*: one card for the element, naming every property that differs. The properties of an element are its attributes and its style declarations read as one list, the style over the attributes, so a style property equal to the attribute it replaces (`fill="red"` against `style="fill:red"`) is not a change (decision 138), and the order the attributes are written in is not a change. *Element moved*: one card for the element, in two kinds. A move **on the canvas** (a change in `x`, `y`, `cx`, `cy`, `x1`, `y1`, `x2`, `y2`, `dx`, `dy`, `points` or in the `translate()` of a `transform`) shows the old and the new place ("cx=300 cy=80" to "cx=300 cy=160"). **Known limit:** only those attributes and the `translate()` of a `transform` count as the place on the canvas, so an element whose position is carried only by its `d` attribute (a path) or by a rotate or a scale, and that moves, is reported as Element changed, not as Element moved. A move **in the file** (an element that broke the order of its siblings) shows the old and the new place in the file ("child 2 of g#logo" to "child 4 of g#logo"). The two kinds are separate cards, and they share a group with the Element changed card of the same element, so the change list shows one line, as a paragraph that moved and was edited does in the document comparer. An element that moves and changes is never one card that hides the other half. *Text changed*: one card, content type Text, for the text of a `text`, `tspan`, `textPath`, `title`, `desc` or `style` element, with the old and the new text and the words that changed. The text of a style element is its CSS. The whitespace is the text as SVG shows it (the reader has already made the runs of whitespace one space), so the indentation of the file is never a change. (d) **Namespaces.** The elements are compared by their local name, and the namespace declarations (`xmlns` and `xmlns:*`) are never compared, so a file that names the SVG namespace and one that does not give no change, and a change of prefix alone is not a change. (e) **The location.** The path from the root's children down to the element: `g#logo › rect#badge`. An element with an id is written as its tag and its id; an element without one is written as its tag, with its place among its same-tag siblings when it is not the first of them (`g#logo › path (2nd)`), as section 5's example shows. The root of the file is not a step: a change to the root `svg` itself is at "svg". (f) **The values.** Element added and Element removed show the element written out. Element changed shows the old and the new value of the first property that changed, and its detail names every property that changed. Element moved shows the old and the new place. Text changed shows the old and the new text. (g) **Significance.** Every element change is Major. A text change that is only spacing, capitals or punctuation is Minor, as in the document comparer, so the ignore-minor switch can hide it. (h) **The root element.** The root `svg` is compared like any other element, so a change to its width, height or viewBox is one Element changed at "svg". The size is also in the File details panel (section 3.11), which is a panel and not a change. (i) **The worst case.** The children are lined up with hash maps and the order is found with a longest increasing run, never with a table over all the pairs, so the work grows with the number of elements and not with its square. A gap of more than 200 unmatched children is not paired by how alike the elements are. The cancel signal is checked between every element and every level, as the other comparers do. Measured: two files of 100,000 elements (the reader's cap, `LIMITS.svgMaxElements`) are read in about 1.9 s each and compared in about 1.5 s. (j) **The answer key.** The source side of `svg-01` to `svg-05` is scored, and two new pairs are made and scored: `svg-06-reformatted` (the same drawing written another way: the attributes in another order, single quotes, another indentation: nothing) and `svg-07-style-vs-attribute` (`fill="red"` becomes `style="fill:red"`: nothing, decision 138). The picture side of the SVG pairs is not scored until Part K. SVG stayed in `NOT_BUILT_YET` until Part K, so the site did not offer it. Engine: `compare/svg.ts`, the SVG branch in `compare.ts`.

- **153. SVG drawn as a picture (Stage 6 Part K1, 2026-11-09).** Builds SVG-3 (SPEC 3.9) and the drawing of decision 137: the two cleaned SVGs are drawn as pictures and compared with the picture engine, and the areas are a view onto the source changes, never counted. Owner decisions, 2026-11-09 (the eight design questions of `docs/STAGE6_PLAN.md` Part K, answered in one go; recorded here). Part K is split by the owner: **K1** is the engine and the drawing (this decision), **K2** is the views, the source view, and SVG on the site. SVG stayed in `NOT_BUILT_YET` until K2, so the site did not offer it and no browser check of the site was run.
  - (a) **The drawing.** The **cleaned text** of each side, never the user's file, with the root's size set to the size the drawing is made at. The page draws that text in an `<img>` from a blob URL and reads the pixels back from a canvas (decision 137): an SVG drawn as an image runs no script and fetches nothing, a second wall behind the cleaner. **White is behind the transparent parts**, so two drawings are compared the way the picture engine compares two pictures.
  - (b) **The size (decision 8).** The canvas at its own size, with **the longer side at most 4,000 px and at least 512 px** (the owner's reading of decision 8): a small SVG is drawn bigger, so there is something to compare (a 400 × 300 file is drawn at 512 × 384), and a canvas too big is scaled down, so a file cannot ask for a canvas no machine could hold (100,000 × 100,000 is drawn at 4,000 × 4,000). The canvas is the size the file's own `width` and `height` ask for; a file that names no size of its own is drawn at its `viewBox`, and a file that names neither is drawn at the browser's default size for an image (300 × 150).
  - (c) **One size for both sides.** Both sides are drawn at **the old file's canvas**, with the cap and the floor applied. A change of the canvas size is therefore a change in the file (the source comparison reports it, decision 152 (h)) and not a change in the picture: the two drawings are the same picture, and the picture view says they look identical.
  - (d) **The two steps.** The comparison returns the source result and the drawing the page has to make (`pictureDraw`: the cleaned text of each side, the size, and the mapping of each side). The page draws both sides and sends the pixels to the worker in a second request (`svg-pictures`); the worker compares them with the picture engine and answers with the areas and the plain-words line (`svg-areas`).
  - (e) **The answer key runs in Node, where there is no `<img>`.** The answer key draws with **sharp** (librsvg), in `readers/svg/draw.node.ts`: a Node-only stand-in for the page's drawing, the same way `readers/raster/sharp-decoder.node.ts` stands in for the browser's picture decoders. The two drawings are not the same pixels (librsvg and the browser draw text with different fonts), so the answer key checks the areas by **box overlap and grid position**, never by exact pixels (decision 139's test strategy). What is counted is always the source comparison.
  - (f) **The boxes are in the file's own units.** An area's box is in the file's units (the `viewBox`'s units, or the canvas's own pixels when the file has no `viewBox`), not in the drawn pixels, so a box means the same thing whatever size the drawing was made at. The mapping between the two is the SVG's own `viewBox` mapping, the one the browser applies when it draws the file (`preserveAspectRatio` included).
  - (g) **The areas are never counted.** They are in `pictureView.areas` and never in `changes` (SPEC 3.9). The count comes from the source comparison, and the two answers are allowed to disagree.
  - (h) **The plain-words line.** A MESSAGES entry in the engine: `MESSAGES.svgLooksIdentical` ("These look identical.") when the two drawings have no area between them, and `MESSAGES.svgAreasDiffer(n)` ("1 area looks different.", "3 areas look different.") when they have. The line is in `pictureView.note`; it is not a notice and it is never counted.
  - (i) **When a side cannot be drawn.** The `<img>` fails to load, or the drawing takes longer than 10 seconds: **the source cards still show**, the picture view says `MESSAGES.svgNotDrawn` ("This picture couldn't be drawn."), and there are no areas. The comparison is not refused.
  - (j) **The cleaner: an element that can only draw what it references.** This **changes decision 151 (a)**. A `href` or `xlink:href` that points outside the file is dropped as before, but an element that can only draw what it references (`image`, `use`, `feImage`) is now dropped **whole**, because without its reference it draws nothing; any other element (a link, for one) keeps its contents and loses the reference. The drawing is the same either way, and the file compares equal to the file without the reference: `unsafe-10` is scored with no change. **Known limit, stated plainly:** an `image`, a `use` or an `feImage` whose reference points outside the file is removed whole, **so adding or removing one is not reported**.
  - (k) **The answer key.** The picture areas of `svg-01` to `svg-04` are scored (`pictureAreas`: the area's label, its place on the 3 × 3 grid and its box, checked by overlap), `svg-05`'s picture side stays unscored (OQ-14), and `unsafe-10` and `unsafe-12` are scored. **`unsafe-12`'s expected.json changed**, the one existing expected.json that did: the canvas size is a change in the file (two Element changed cards, the root and the background rectangle, decision 152 (h)), and its picture side is `[]`, because both sides are drawn at the old file's canvas and the two drawings are the same.
  - (l) **Checked, and known limits.** The drawing was checked in Chromium on its own (`tools/browser-checks/svg-drawing.mjs`, not the site): the browser's areas are the same as Node's in number, label and place on the grid for every SVG pair, the boxes overlap, and no request leaves the page. **The site refused SVG** (it stayed in `NOT_BUILT_YET` until Part K2), so no browser check of the site was run and nothing was shown. The picture is drawn by the browser, so text uses the browser's fonts and the drawing can differ between browsers; Node's drawing (librsvg) is not the browser's, so an area's box can move a little between them (`svg-04`: the changed digit is at x 357 in Node and at x 348 in the browser); the picture areas are a view and are never counted; a 4,000 × 4,000 drawing is 16 megapixels and takes a moment to compare. Engine: `compare/svgPictures.ts`, `readers/svg/draw.node.ts`, the SVG branch in `compare.ts`, the `svg-pictures` request in the worker, and the page's drawing in `apps/web/src/svgDrawing.ts`.
- **154. SVG on the site (Stage 6 Part K2, 2026-11-10).** Builds VIEW-11 (the source view) and puts SVG on the website: SVG leaves `NOT_BUILT_YET`, and the temporary message, the table and its test are deleted with it. Owner decisions, 2026-11-10 (ten design questions answered in one go, each the recommended option; recorded here).
  - (a) **The tab row.** Six tabs in one row: **Source**, Side by Side, Overlay, Slider, Fade, Flicker. The result opens on **Source**, because the count comes from the source comparison (SPEC 3.9). There is no Redline (VIEW-14) and no sensitivity slider (see (j)).
  - (b) **The source view's text.** The **cleaned elements, one per line**: the elements of the cleaned tree, each written out as the file writes it (its name and its attributes), indented as the file nests them, with the element's own text after the tag. It is always what was compared, and it is shown as text and never run. The user's own file text is not shown: it can hold a script the cleaner has removed (PRV-8).
  - (c) **Both sides.** Old on the left, new on the right, like the document Side by Side, so a change can be read on both sides. The rows are the elements of the two files, lined up: an element of both files is one row, an element only one file has is a row with one side.
  - (d) **The marks.** Section 2's rule: on the old side the changed wording is struck through in red, on the new side it is highlighted in green. The **attribute that changed is marked on its own** (the old value struck, the new value highlighted), so the rest of the element stays plain; an element only one file has is marked as a whole (struck through on the old side, highlighted on the new side); a moved element is marked on both sides with the other place in words ("Moved to child 4 of g#logo"). The words of a text change are marked as they are in a document. Nothing is painted yellow over the text.
  - (e) **A card click.** The card opens the **source view** (if it is not open) on the element the card names: the row is marked and scrolled to. The picture views are not touched: the areas are a view of their own, and no engine mapping says which area belongs to which element.
  - (f) **The picture areas.** The areas are **numbered boxes on the picture**, as an image result has: an area's box is in the file's own units (decision 153 (f)) and is mapped onto the drawing. Clicking a box picks it and names it in a quiet line under the picture. The boxes are never in the change list and never counted.
  - (g) **The plain-words line.** In the **picture views, above the picture**, in the quiet note row those views use: "These look identical." or "3 areas look different." (decision 153 (h)), and "This picture couldn't be drawn." when a side cannot be drawn. The source view has no line.
  - (h) **Nothing changed.** Two files that are byte for byte the same show only "These two files are identical." and **no views** (there is nothing to draw). A file written differently but drawing the same shows all six tabs, opening on Source.
  - (i) **The phone and dark mode.** Nothing special for SVG: the SVG tab rules (the six tabs are three a row, so two rows of three below 1280 px and one row of six from 1280 px, each at least 44 px tall, no sideways scroll at 390 px), the source view scrolls as text, and dark mode uses the site's own colours, with the red strike and the green highlight still readable.
  - (j) **No sensitivity slider.** The slider changes what an image comparison counts; the SVG areas are never counted, so it would have nothing to say.

  What was built. **The engine's source view:** `compare/svg.ts` now gives the change cards **and** the source view (`model/svgView.ts` holds its shape). The view is built by the comparer that matched the elements, so it can never disagree with the change list: each line knows its element's place in the file (the section 5 form), its name, its attributes, its own text, the words that changed, the properties that changed, and the indexes of the cards that touch it. The rows are in the order of the file (the root first, then its children). **The site's views:** `apps/web/src/SvgSourceView.tsx` (the source view), `apps/web/src/svgViews.ts` (the drawing, the area boxes, the row a card is about), `Result.tsx` (the tab row, the card click, the plain-words line, the picking of an area) and `PictureView.tsx` (a box that can be picked: the pane does not take the pointer from it, so the click reaches it). The picture on screen is **the cleaned file itself**, drawn by the browser as an image, so it stays sharp at any zoom; the pixels the picture engine compared are let go as soon as it has compared them, and the blob URLs go when the result goes (PRV-6). **SVG leaves `NOT_BUILT_YET`:** the table in `compare.ts`, the temporary message `MESSAGES.notBuiltYet` and its test are deleted, and `compareWithUnfinishedReaders` goes with them, because every format the front desk accepts has a reader now: `compareFiles` is the one way in, and the answer key runs the same way the site does. **The answer key: no `expected.json` changed**, and all 108 scored pairs are at 0 missed and 0 false alarms. **The tests:** the engine's source view (five new tests in `compare/svg.test.ts`), the site's screen tests (`apps/web/src/SvgResult.test.tsx`, eleven tests) and the browser check `tools/browser-checks/svg-site.mjs`, which puts every SVG pair of the answer key through the built site.
  - **Known limits, and what was not checked.** The picture is the browser's drawing, so its text uses the browser's fonts and the answer key's drawing (librsvg) puts a text area's box a little elsewhere: `svg-04`'s changed digit is at x 357 in Node and at x 348 in the browser, so the browser's box is checked by overlap (decision 139). The source view shows the **cleaned** tree, so it inherits the cleaner's limits (decision 151): an element the cleaner does not know is not in it. The source view's rows are the elements of the two files as the comparer matched them, so an element that was matched by how alike it is (and not by its id) may be paired with an element the user would call a different one. The picture views of an SVG were checked in Chromium only (Firefox and Safari were not checked, as in the other parts of Stage 6), and a 4,000 x 4,000 pair was measured once in Chromium: the source answer is on screen after about 1.7 s, the picture after about 2.7 s, and the renderer goes from 121 MiB to about 553 MiB while the two 16-megapixel drawings are compared.

---

## Stage 7 decisions

Stage 7 reads the scanned pages (the ROADMAP's Stage 7). The decisions are written as the parts
are built: Part E's are 155 to 158 here; Part C's, Part D's and Part F's follow.

- **155. The markers on the cards (Stage 7 Part E, 2026-11-13).** SPEC 3.10's two markers are shown as **words**, wherever the card is: in the change list and in the views. They are MESSAGES entries, `MESSAGES.markerReadFromScan` ("Read from a scan") and `MESSAGES.markerUnsure` ("Unsure"), and the `Marker` type of the card is derived from them (`model/change.ts`), so the card and the site always say the same thing.
  - (a) **In the change list**, the markers of a card are on their own line under its location, as small tags. Colour is never the only signal (UI-5).
  - (b) **A card marked "Unsure" says why**, in one short line under the markers: `MESSAGES.unsureReason`, "This part of the scan was hard to read." One line for every reason the engine can give (a word read with low confidence, a word one side did not read): what the user needs to know is that the reading was hard there, not which rule behind it.
  - (c) **In the views** (Side by Side and Redline), the markers are on the paragraph the card is about, as tags before the text, so a reader of the document sees that the change came from a reading.
  - (d) The markers are **never counted** and never change a card's label, type, location or values.
- **156. How long the reading may take, said before it starts (Stage 7 Part E, decision 14, 2026-11-13).** Before the scanned pages are read, the site says how long the reading may take: `MESSAGES.readingMayTake(n)`, "Reading 4 scanned pages may take about 1 minute." It is shown **only when there are scanned pages to read**, and it is the only thing the user is told before the reading starts.
  - (a) **The figure: 13.5 s a scanned page** (`SECONDS_PER_SCANNED_PAGE`, `model/messages.ts`). **How it was measured:** Stage 7 Part B (`review-shots/s7b.md`), Chromium 151 on the built site with the policy as a header: two files of 50 scanned pages each (100 pages of about 480 words), read at 300 dpi in grey, one page at a time: 1,351,052 ms of reading, 13.5 s a page. It is the dense case, so the time the site says is an upper bound and never a promise that is too small. The minutes are the figure times the number of pages, rounded up, and never less than a minute.
  - (b) **For the time to be known before the reading starts, the number of scanned pages must be known before it starts.** So the count is found by a **quick pass**: before the pages are read, each page of each file is asked **whether it has text of its own** and nothing else: no drawing, no fingerprint, no image hashing. The pages with no text (the scanned ones, decision 2) are counted, and the count goes to the site. **Then the pages are read as they always were** (Stage 7 Part C2b): a page with no text of its own is read from a picture of itself, in the page worker, at 300 dpi in grey, and the pool's one engine reads the pictures one at a time (decision 9), so **the reading overlaps the reading of the pages**, as it did in Part C2b, and the picture is still let go as soon as it has been read.
  - (c) **What the quick pass costs:** the text of every page is asked twice, once by the quick pass and once by the reading of the pages. Measured on a 300-page text PDF (Node 22): the quick pass **1.8 s** against **29.6 s** for the full reading of the pages (6 %). The quick pass asks nothing of the pages but their text, so a pair of digital files pays it too.
  - (d) **Measured on the built site** (Stage 7 Part E follow-up, `tools/browser-checks/ocr-site.mjs`, Chromium 151, the development machine): the time to the result of `pdf-09` (2 scanned pages) and `pdf-30` (7 scanned pages), three runs each, before the quick pass (the reading as a step of its own) and after it. **Before:** `pdf-09` 10.0, 10.1, 9.6 s; `pdf-30` 18.7, 19.2, 17.2 s. **After:** `pdf-09` 9.1, 8.2, 8.3 s; `pdf-30` 18.2, 15.5, 17.7 s. Run against each other, alternately, four runs each: the quick pass 14.8, 18.0, 15.7, 13.9 s against 16.0, 18.8, 15.0, 15.5 s without it; and against the code of Part C2b (the reading overlapping the reading of the pages, as before) three runs each: 16.3, 15.6, 15.6 s against 16.1, 19.1, 15.6 s. **The reading is as fast as it was in Part C2b again** (the spread of the runs is about 2 s). **The machine is slower today than when the Part C2b report was written**: the same code took 9.1 s for `pdf-09` today against 5.9 s then, and 18.2 s for `pdf-30` against 10.9 s then, so most of the "18 to 30 s" was the machine's load and not the order of the steps.
- **157. The progress line counts the pages (Stage 7 Part E, decision 14, 2026-11-13).** While the scanned pages are read, the progress line is **"Reading pages: N of M"** (`MESSAGES.readingScans`), M being the number of scanned pages to read, in the style of "Reading page N of M (old file)". **Cancel always works**: the Cancel button ends the comparison worker, and with it the reading (the reading engine's own worker is inside it).
  - (a) **The bar follows the reading** (Stage 7 Part E follow-up): the reading is most of the time, so the bar is most of the bar. The quick pass takes **0.05** of it, and each scanned page read moves the bar by an **equal share**, up to **0.95**; the text comparison takes the rest. The share is capped so that the bar is **never past the half while the first scanned page is being read**: the reading is most of the time, but the bar must not look nearly full while the first page of it is still to be read. A pair with no scanned pages is unchanged: the reading of the pages takes 0.8 of the bar, as before.
  - (b) The line of the reading takes the place of the line of the pages once the reading has started, so the line does not flicker between the two.
- **158. The temporary notice about pages without text (Stage 7 Part E, decision 83, 2026-11-13).** The notice of decision 83 ("Some pages in these files have no text to read, so they may be scans. Those pages aren't compared yet.") is **gone from the site**: the pages are read from a scan now, so the site never shows it. The message and its flag stay in the engine until Stage 7 Part F, which changes the answer key's `pdf-15`, the one pair that expects this notice. **No `expected.json` changed in Part E.**
- **159. The reading engine, its licence and the policy (Stage 7 Part B, decision 1, 2026-11-10).** The scanned pages are read by **Tesseract.js 7.0.0** with the standard English model (`eng.traineddata.gz`, 10.9 MB), both Apache-2.0. The engine, the core and the model are served **from our own site** under `/tesseract/`, never from a CDN (tesseract.js's own defaults point at jsDelivr, so `corePath`, `workerPath` and `langPath` are ours). The model is **fetched on demand**: the engine is made when the first scanned page is read, so a user who compares two digital PDFs never downloads the core (3.9 MB) or the model (10.9 MB). The three licence files are served next to the files they cover, and their texts are in `docs/STAGE7_PLAN.md` section 8. The engine runs in the **page-reading worker** (decision 9): one engine for the whole pool, so only one copy of the core and the model is in memory, and the workers take turns with it; each 300 dpi page picture is let go as soon as it has been read. The security policy gains `script-src 'self' 'wasm-unsafe-eval'`, because a browser refuses to compile WebAssembly under a policy that does not allow it; everything still comes from our own origin, and no file content leaves the device (PRV-1 to PRV-3). Nothing is fetched from a CDN and no cloud OCR is used, of any kind.
- **160. The rules of the reading (Stage 7 Parts C and D, decisions 2, 3, 15 to 21).** A page of a PDF is a **scanned page when it has no text of its own** (OCR-1); a page with both text and a picture is not read, and its picture is compared as a picture (SPEC decision 146). The words of a scanned page come out of the picture with **the place each word sits on the page** (in points: the reader's box is in pixels at 300 dpi and is turned by 72 / 300) and **a confidence from 0 to 1** (OCR-2). The cut-offs are **40 % and 70 %** (`READING_CUTOFFS`): a word read under 40 % is **dropped from the text**, but only after the words are grouped into lines and paragraphs, so it keeps its place in the layout and can never split a paragraph; a word under 70 % is kept, and any change that touches it, or a place where a word was dropped on either side, is marked **"Unsure"**. **A word one side read and the other did not is a change, marked "Unsure"**, never a plain Text added or Text removed. The **speck rule**: a word is a mark of the scan, not a word, only when its box is under 8 px high **and** under 8 px wide (at 300 dpi) **and** it has no letter or digit; measured on the seven scanned pairs, 26 of the 30 specks are caught and none of the 689 real words is dropped. The **letters rule**: two paragraphs whose letters are the same and only the spaces differ are the same, when at least one side was read from a scan; the **split rule**: one paragraph is also compared with itself and the next one joined, under the same condition. The **look-alike list** is cut to single characters: `O`/`0`, `l`/`1`/`I`, `S`/`5`, `B`/`8`, and a missing or an extra dot or comma; a dot or a comma between two digits is never a look-alike, and a change from one digit to another digit is never hidden. The **pages of two scans are paired by their read text**, in order, when they share at least half of their words (a scanned page with under 10 words is paired by its place in that order); digital pages are paired exactly as before. A **turned page** is read as it lies, and if the median confidence of its words is under 70 % it is read again in the other three orientations, and the reading with the best median wins.
- **161. The limit of 50 scanned pages a file, and the refusal (Stage 7 Part F, decision 5, 2026-11-13).** A file with **more than 50 scanned pages** (`LIMITS.scannedPages`) is **refused before any page is drawn or read**, with the message the owner approved: **"This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages."** (`MESSAGES.tooManyScannedPages`). The count is found by the quick pass of decision 156 (each page is asked whether it has text of its own, and nothing else), so the file is refused before the reading engine is asked for its files: **no `/tesseract/` file is fetched for a refused file.** The limit is **per file**, so a pair of two 50-page scans is compared (100 pages read). The old file is checked first, so the same pair always refuses the same side. The answer key's `pdf-28-too-many-scanned-pages` (51 scanned pages in each file) is scored: the refusal, its wording and its side.
- **162. The temporary notice about pages without text is gone from the engine too (Stage 7 Part F, decision 83, 2026-11-13).** `MESSAGES.pdfPagesWithoutText`, the `pdfPagesWithoutText` flag (`NotCompared`) and the place the notice had in the result are **deleted**: the pages are read from a scan now, so no result says anything about pages without text. The answer key's `pdf-15-blank-page-added` is the one pair that expected this notice; its `expected.json` changes by **removing that one notice** (and the note that mentions it), and **no other `expected.json` changed**.
- **163. The known limits on the About page (Stage 7 Part F, 2026-11-13).** The known limits of reading scanned pages (`docs/STAGE7_PLAN.md` section 7) are written for the user in plain words, one line each, as `MESSAGES.knownLimits`, and shown on the site's **About** section (`#about`), under the heading "What DiffDoc does not compare yet". The numbers in the lines come from `LIMITS`, so raising a limit changes the line with it (locked decision 5). They are information, never a change, never counted and never on a result screen.
- **164. The About page says what a user can act on (Stage 7 polish, 2026-11-14).** The heading of the site's **About** section (`#about`) is **"Known limits"** (it was "What DiffDoc does not compare yet", decision 163): the lines are not all about what is left out, and the shorter heading fits every line under it. The two internal notes are **off the site**: "Firefox and Safari have not been checked yet. Only Chromium was." and "A phone reads the pages more slowly than a laptop. It has not been measured yet." They are notes for us and not things a user of the site can act on, so they are lines of the **ROADMAP's Stage 10** instead. The known limits are a list of groups of plain lines (**22 lines in 4 groups** at this decision); the numbers in them come from `LIMITS` (locked decision 5). They are information, never a change, never counted and never on a result screen.
- **165. The lines of a scanned page: the words decide, not the gap (Stage 7 polish, 2026-11-14).** On a page read from a scan, **the words say where a paragraph ends, not the gap between the lines**. The cause: the reader gives the **height of the ink**, not the size of the font, so the step of a scan is about twice the size the layout works with, and the step is never measured for a scan (each page has its own size, so no size ever has the three steps the measurement needs, and the usual 1.25 times the size is far too small). Every line break in a scan therefore looked like a paragraph gap. The rule: **a line that does not end a sentence and the next line that starts in lower case are one paragraph**, whatever the gap between them is (decision 76's first clause, used inside a piece as well as across a page or column break). A line that ends with a full stop still ends its paragraph, and a heading still stands alone (the line under it starts with a capital). **A digital page is unchanged**: the gap decides there, as before. This is the case of `pdf-30` page 1, where one sentence ("The deck surface was walked from the north end to the south end and checked for cracks.") was two paragraphs ("...checked for" and "cracks.") on both sides; it is one paragraph now. **No `expected.json` changed**, and every pair of the answer key stays at 0 missed changes and 0 false alarms.
- **166. The Compare Files button after a refusal of the whole pair (Stage 7 polish, 2026-11-14).** When a pair is refused as a whole (the front desk, or the engine: "This PDF has 51 scanned pages. DiffDoc reads up to 50 scanned pages."), the **Compare Files button is off**: it is disabled and it looks off (the site's own disabled style), and it stays off **until a file is removed or changed**, as after the 50 MB refusal. The same pair would be refused again, so pressing the button again would only repeat the message. The message of the refusal stays on the screen. A cancelled or failed comparison leaves the button as it was.

## Stage 8 decisions

Stage 8 makes the results smart and easy to move through (the ROADMAP's Stage 8). The decisions are
written as the parts are built; Part C1's is 167 here, Part C2's are 168 and 169, Part C3's is 170,
and Part D's are 171 (the switches on the screen) and 172 (the progress line and Cancel, and the
image slider's hidden line). Part E's are 173 (the filters), 174 (the row of a repeated swap) and 175 (Raw Changes).

- **167. The repeated-replacement group (Stage 8 Part C1, plan decision 2, 2026-11-14).** Two or more **Modified text-bearing cards whose whole change is the same words removed and the same words added** share one group: the group of the repeated swap. The rules, as built:
  - (a) **The text-bearing cards** are **Text changed** (SPEC 3.1, and the text of an element inside an SVG in 3.9, and the text of a scanned page), **Heading changed** and **List item changed** (3.1), **Header changed** and **Footer changed** (3.6), and **Table row changed** (3.3, through the cells that differ).
  - (b) **The words are exact and case-sensitive**, and the spacing between them does not matter. "Q4" to "Q1" and "q4" to "Q1" are **two different swaps**, and so are two swaps whose words are in a different order.
  - (c) **A card that is already in a group keeps that group** (a move and its edit, a table row that moved and was edited, an SVG element that moved and changed). Such a card is never in a swap group.
  - (d) **A card whose change is more than the swap is not in the group of the plain swaps**: a card with the swap and another edit beside it has other words removed and added, so it is a different change. **Two cards share a group only when their whole change is identical** (the same words removed and the same words added): two cards with exactly the same mixture of the swap and another edit do share a group, and that group is not the group of the plain swaps.
  - (e) **A swap that happens once is not a group**: two or more cards are needed. A card that only added words or only removed them is not a replacement, so it is never grouped.
  - (f) **The words of a card** are the words its own comparison found: the card's word list for the text cards, and the words of each changed cell, in order, for a table row.
  - (g) **The group is set in the engine** (`compare/repeated.ts`, a last pass over the cards in `compare.ts`), for every format, so the Stage 9 exports carry it. The group is named after the swap ("swap: Q4 → Q1"). The row the change list shows for a group is Part E of the plan (decision 3).
  - (h) **The summary still counts every card** (SPEC section 4): a group is a display device, and grouping never changes the numbers.
  - **The answer key:** `text-07-hundred-changes`, `text-08-repeated-swap`, `text-11-lookalike-swaps`, `docx-20-repeated-swap` and `pdf-33-repeated-swap` are scored (122 pairs, 0 missed changes and 0 false alarms). **No `expected.json` changed**, and the plain-text golden file (`compare/txt-golden.json`) is unchanged, so no old text pair gained a group.
  - **Known limits:** the order of the words matters; a table row whose two changed cells carry the same swap counts that swap twice and so shares no group with a plain swap; **two cards share a group only when their whole change is identical**, so a card with the swap plus another edit is not grouped with the plain swaps, but two cards with exactly the same whole change (the swap and the same other edit) are grouped together.
  - **One old pair gains a group:** `pdf-real-02` gains one swap group (OLD → NEW, its title and version lines), accepted by the owner 2026-11-14. Its `expected.json` names no group, so the answer key scores it exactly as before, and the group is a display device (h).
- **168. The formatting-only switch (Stage 8 Part C2, plan decision 5, 2026-11-14).** The new engine option is **`ignoreFormatting`** (`compare/options.ts`). With it on, **no Formatting changed card is reported** (SPEC 3.2): a word whose font, size, colour, bold, italic or underline changed is not a change any more, and the summary counts what is shown.
  - (a) **A Style changed card stays.** It is Major (a heading that became a paragraph, or a heading that changed level, is not a formatting-only change), so the switch never hides it.
  - (b) **Where it reaches:** the Formatting changed cards are written by the text comparer (`compare/text.ts`, `styleAndFormatting`), so the switch hides the formatting of the body of a document, of a heading and of a list item. **Formatting inside a table cell is not reported at all** (decision 55), and **an SVG has no Formatting changed card** (its Element changed card names a property of an element, SPEC 3.9), so the switch changes nothing there.
  - (c) **The other switches are unchanged.** Ignore spacing, Ignore capitals and Ignore punctuation keep their names and their meaning.
  - (d) **The answer key:** `md-04-formatting-only` and `docx-21-formatting-only` are scored with the switch on (both are leave-alone pairs: nothing is reported). **No `expected.json` changed**, and every other scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
- **169. Punctuation between digits is never ignored (Stage 8 Part C2, plan decision 6, 2026-11-14).** With **Ignore punctuation** on, **a `.` or a `,` that sits between two digits is kept**: "1.5" against "15" and "1,000" against "1000" are still changes, because the mark is part of the number. Every other mark is dropped, as before (`compare/options.ts`, `normalizeText`).
  - (a) **The same idea as the reading's look-alike rule** (decision 19): a dot or a comma between two digits is never a thing a reader confused.
  - (b) **The change is Major, not Minor.** The test for Minor (`onlyMinorDifferences`) uses the same normalising, so "1.5" against "15" is a real change of a number and not a change of punctuation.
  - (c) **The rule counts at the token level too.** The card's word diff compares the words one by one, and a mark on its own is a word of its own. A dot that became a comma between two digits is therefore a change in the words as well: the card marks the mark that went and the mark that came ("1.5" against "1,5" marks the "." gone and the "," new). The digits around the mark are the same, so the number itself is not marked (`compare/words.ts`).
  - (d) **The rule reaches every text-bearing comparer**, because they all read the text through the same normalising: the body of a document, the headers and the footers, the cells of a table, the text of an SVG and the text of a scanned page.
  - (e) **The answer key:** `text-13-punctuation-between-digits` is scored with the switch on (the two digit changes are found, the plain punctuation noise is not), and `text-09-punctuation-only` is scored as a leave-alone pair. **No `expected.json` changed**, and every other scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
- **170. The comparison again from the kept files (Stage 8 Part C3, plan decision 7, 2026-11-14).** After a document or SVG comparison (TXT, MD, Word, PDF, SVG), **the worker keeps the two files as it read them**, and a `recompare` request compares them again with other options. **Nothing is read again and no scanned page is read again** (the reading engine is not called). The answer is exactly what a fresh comparison of the same files with those options gives: the same cards, words, values, significance, markers, groups, notices and summary, and the same views.
  - (a) **What is kept** (`compare.ts`, `onRecompare`): both files as read (a scanned page's words with them), a PDF pair's page fingerprints, and what the pictures showed once they were decoded (Word pictures) or drawn (PDF pages), by sensitivity. None of it depends on the switches. The pairing of PDF pages, the story, the headers and footers, the tables, the SVG elements and the groups are made again for each comparison, because they depend on the options. A Word picture pair or a PDF page pair that the first comparison decoded or drew is not decoded or drawn again. A page pair it did not draw is drawn when the new options need it.
  - (b) **The hidden counts.** The answer also carries, for each switch that is on (Ignore spacing, Ignore capitals, Ignore punctuation, Ignore formatting-only), **the number of change cards of the comparison with that one switch turned off and every other option as it is, less the number of change cards of the comparison with the options as given**. A switch that is off has no entry. Each count is one more comparison from the kept files. **A hidden count is never below 0**: a difference below 0 is reported as 0, because a switch never hides a negative number of changes.
  - (c) **Only the latest answer is used.** A newer `recompare` replaces an older one: the older call resolves `dropped`, and its answer is never used, whether it arrives before or after the newer one (`worker/client.ts`, by request id).
  - (d) **Released (PRV-6)** on the next comparison (the worker drops them when the new request arrives), on **Cancel of a first comparison** (the worker running it is ended; the files of the comparison before it were already let go when it started) and on **New Comparison** (the result closes, and the worker that holds them is ended). After a release a `recompare` resolves `dropped` and nothing is sent.
  - (e) **Cancel of a comparison again is not a release.** It stops waiting for that `recompare` (it resolves `dropped` and its answer is never used), **the kept files stay** and the result shown before it stays in place, so the switches still work. The worker is not ended, so the comparison again it was running still runs to its end (a known limit, plan section 7).
  - (f) **Images are not part of it**: they keep their difference map for the slider, as before (decision 113).
  - (g) **The first comparison's result is unchanged**: every scored pair gives the same result before and after this part, and **no `expected.json` changed** (129 pairs scored, 0 missed changes and 0 false alarms). The switches are still not on the screen: the site still passes `{}` (Part D).
- **171. The switches on the screen (Stage 8 Part D1, plan decisions 4, 5 and 12, 2026-11-15).** The **Ignore row** sits in the change-list column, under "Changes" and above the list (plan decision 12). Nothing was added to the header or the tab row.
  - (a) **Which switches a format has** (plan decision 5): **TXT and PDF** show Ignore spacing, Ignore capitals and Ignore punctuation; **MD and Word** show those three and Ignore formatting-only; **SVG** shows the three text switches. A **picture has no switch**: it keeps the sensitivity slider as it was (the image hidden line is Part D2). A PDF has no formatting switch, because it never reports Formatting changed (decision 74).
  - (b) **Every switch is off at the start of every comparison** (plan decision 5). The switches belong to one result: when a new comparison's result arrives, they are all off again.
  - (c) **A switch asks the engine to compare the same files again** (SPEC decision 170): the screen never reads a file. The result shown stays until the new one comes, and only the latest answer is used (decision 170 (c)).
  - (d) **The summary follows the switches** (plan decision 4), because a switch changes what was compared, as the image slider does (decision 113). The counts are the engine's; the screen never counts.
  - (e) **The hidden line.** Under the row, one entry for each switch that is on: **"9 changes hidden by Ignore spacing · Show them"**, and "Show them" turns that switch off. A switch that hides nothing says **"Ignore capitals hides nothing here."** The counts are the engine's hidden counts (decision 170 (b)); the screen never counts. A switch that is on is never tucked away: the row stays on the screen even when the switch hides every change, so the user can turn it off again.
  - (f) **The keyboard.** Each switch is a real checkbox, so Tab reaches it and Space turns it. The switches stay mounted while the comparison again runs, so the focus never jumps.
  - (g) **The wording** is in `model/messages.ts`: `MESSAGES.switchName`, `MESSAGES.hiddenChanges` and `MESSAGES.switchHidesNothing`.
  - (h) **Known limits.** An SVG's reader already makes the runs of whitespace in a text one space, so **Ignore spacing hides nothing in an SVG**: the line says so. The switches are off while a PDF's pages are still drawn, because the comparison is not finished. A comparison again that fails puts the switch back where it was. The progress line and Cancel for a comparison again, and the hidden line of the image slider, are Part D2.
  - (i) **The answer key is untouched**: no `expected.json` changed, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
  - Decision 172 changes (a), (f) and (h): an SVG has no Ignore spacing switch, the switches show the state of the result on screen while a comparison again runs, and the progress line, Cancel and the image hidden line are here.
- **172. The progress line and Cancel for a comparison again, and the image slider's hidden line (Stage 8 Part D2, plan decision 8, 2026-11-15).**
  - (a) **The progress line.** While the files are compared again, a line sits above the Ignore row, in the change-list column: **"Comparing again with Ignore spacing on…"**, a **Cancel** button, and the note **"The result is not updated yet."** It names what was asked for, so a click on a switch is never silent: the switches that differ from the result on screen are named, each one "on" or "off", in the order of the row. The line is outside the Ignore row's fieldset, so its Cancel button is never disabled with the switches.
  - (b) **The switches always show the state of the result on screen.** They change only when the new result comes, together with the list, the summary and the hidden line. A switch is never shown as on while the result on screen was compared without it.
  - (c) **Fast clicks add up.** A click while a comparison again runs asks for the result's state plus every change asked for since, and **only the latest answer is used** (decision 170 (c)). An older answer that comes late is never used.
  - (d) **A click on the same switch while it is pending takes that change back out of the request.** A click on any other switch asks for the opposite of what the result on screen has (a switch that is on in the result is asked for off, one that is off is asked for on). **If nothing is left asked, it is the same as Cancel**: the worker stops waiting for the answer, and the result on screen stays.
  - (e) **Cancel of a comparison again** is not a release (decision 170 (e)): the worker stops waiting for it, **the files it kept stay and the switches still work**, and the result on screen and its switches stay as they are. A comparison again that fails or that is refused does the same.
  - (f) **An SVG has no Ignore spacing switch.** Its reader already makes the runs of whitespace in a text one space, so the switch would always hide nothing (decision 171 (h)). The on-screen name of the formatting switch is **"Ignore formatting"**; the engine option is still `ignoreFormatting`.
  - (g) **The image slider's hidden line.** Below the default cut-off, the line under the slider says **"N changes hidden at this sensitivity · Show them"**, and "Show them" puts the slider back to the default (the result of the default comparison is on screen again). **Nothing is shown at the default or above it.** The count is the engine's: the worker sends it with the regrouped result, and the screen never counts.
  - (h) **The engine change.** The answer to a `regroup` request now carries the hidden count (`worker/protocol.ts`, `worker/client.ts`, `worker/handler.ts`): the number of changes the default cut-off found, less the number this cut-off shows, never below 0. Nothing else in the engine changed, and no comparison, card, summary, view or notice changed.
  - (i) **An empty list with something hidden is not "no differences".** When the list is empty **and something is hidden** (a switch that hides changes, or the image slider below the default cut-off), the screen shows **no tick** and **not "No differences found."**: it says **"No changes shown at this sensitivity."** for an image, and **"No changes shown with these switches on."** for a document or an SVG. The hidden line and its "Show them" stay as they are. The tick and the engine's verdict are shown only when nothing is hidden.
  - (j) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
- **173. The filters (Stage 8 Part E1, plan decision 4, 2026-11-15).** The change list can be cut down by change type and by content type (NAV-5, NAV-6). This rewords NAV-8 and SPEC section 4: **the summary never follows a filter**.
  - (a) **The controls.** Three toggles, **"+ Added", "− Removed" and "~ Modified"**, all on at the start, and a **"Content" menu** of checkboxes that lists **only the content types this result has**, each with its count ("Text (100)"). Each toggle is a real button with `aria-pressed` (Tab reaches it, Space and Enter turn it); each menu entry is a real checkbox (Space turns it, and Enter does too). The menu is a disclosure (`details`), opened and closed with Enter or Space. A toggle that is off is dashed, muted and struck through, so its state is never colour alone.
  - (b) **Placement** (plan decision 12): in the change-list column, under "Changes": the toggles and the Content menu, then the Ignore row (or the image slider), then the list. The search box of Part F will go above them. Nothing was added to the header or the tab row.
  - (c) **The summary at the top always shows the full totals and never changes with a filter.** It follows the switches and the image slider (decisions 171 (d) and 113), because they change what was compared. **The list, "Change N of M", Previous, Next, N and P follow the filters.** While any filter is on, a line under the filters says **"Showing 12 of 40 changes · Show all"**; "Show all" turns every filter back on. The 40 is the number of changes of the result on screen (after the switches and the slider).
  - (d) **The views still draw every mark**: the document views, the PDF pages and the picture views are not filtered. **The current change is only ever one that is shown**: when a filter hides the current change, the current change moves to **the nearest shown one in the list** (the later one when two are as near), and to none when nothing is shown.
  - (e) **The safety line.** When the filters hide every change, the list says **"No changes match the filters · Show all"**, with **no tick and never "No differences found."** (the rule of decision 172 (i)): the files differ, and the changes are only hidden. There is no Previous and Next bar then.
  - (f) **When the filters show.** On every result (documents, PDF, images and SVG) that has at least one change before the filters, and **while any filter is on**, so a filter that is on is never tucked away (the owner's rule, the same as the switches). A filter is on when a type is off, or when a content type this result has is off.
  - (g) **Reset and keep.** The filters are all on at the start of every comparison (a new comparison is a new result screen). **A comparison again (a switch or the slider) keeps them as they are**, and the counts follow the new result. **A content type that leaves the result keeps its setting**, and is the same when it comes back (`docx-21`: Formatting off, Ignore formatting on and off again: Formatting is still off).
  - (h) **Groups.** A group shows only its cards that pass the filters, and a group with one card left is a card of its own (decision 174 (d) for the swap group).
  - (i) **The wording** is in `model/messages.ts`: `MESSAGES.contentFilter`, `MESSAGES.contentCount`, `MESSAGES.showingChanges`, `MESSAGES.showAll` and `MESSAGES.noChangesMatchFilters`. Nothing in the engine changed beyond the wording.
  - (j) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
- **174. The row of a repeated swap (Stage 8 Part E2, plan decision 3, 2026-11-15).** The cards that share a swap group (decision 167) show in the change list as **one row**, like the Metadata rows (decision 128 (c)).
  - (a) **What the row says.** Its label names the label its cards carry and the number of places: **"~ Text changed · 12 places"**. When the cards carry different labels (`docx-20`: the header, the body and a table cell), **the row names each label, in list order**: "Header changed, Text changed, Table row changed · 3 places" (the owner's choice of 2026-11-15: no new label, and no label that names only one of the kinds). Under it, **the swap in words** ("“Q4” → “Q1”"), then **the first place** (the location of its first card). The swap is the engine's own (`swapOf`, with the options the result on screen was compared with), never made up by the screen.
  - (b) **It opens and closes.** The row is a real button with `aria-expanded` and `aria-controls`; open, it lists every place as a card of its own. **A click on the closed row opens it and jumps to the first place**; a click on the open row closes it. **Previous, Next, N and P walk every place** in the group, and the row opens when they reach one.
  - (c) **The markers are never hidden inside a closed row.** If any card in the group is marked "Read from a scan" or "Unsure", **the row shows that marker too** (and, for "Unsure", its one-line reason), open or closed. The other groups (a move and its edit, the Metadata fields, an SVG element) show the markers of their cards on their row in the same way.
  - (d) **With the filters** (decision 173): the row holds only its cards that pass the filters, its count is of those, and its first place is the first of those. **If only one card is left, it shows as a plain card**, not a group.
  - (e) **A card already in another group** (a move and its style change) is not also in a swap group: the engine already keeps that rule (decision 167 (c)) and it is unchanged.
  - (f) **The summary still counts every card** (SPEC section 4): the row is a display device.
  - (g) **The engine:** `isSwapGroup` (whether a group is the group of a swap) and the existing `swapOf` are exported from `compare/repeated.ts` for the screen; the name of a swap group is unchanged ("swap: Q4 → Q1"), and no card, group, count or view changed. **The wording** is `MESSAGES.groupPlaces` and `MESSAGES.swapWords` (`model/messages.ts`).
  - (h) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
- **175. Raw Changes (Stage 8 Part E3, plan decision 1, VIEW-4, 2026-11-15).** A document result (PDF, Word, TXT, MD) has a **Raw Changes** tab: a plain table of the changes. Images and SVG keep the tabs they have.
  - (a) **The tab row** (the owner's choice of 2026-11-15): the text tabs stay together, then the picture tabs, as decision 148 orders a PDF ("the text views first"). TXT, MD and Word: **Side by Side, Redline, Raw Changes**. PDF: **Side by Side, Redline, Raw Changes, Pages, Overlay, Slider, Fade, Flicker**. In Part F, **Text View goes right after Redline**: Side by Side, Redline, Text View, Raw Changes, then the picture tabs. A PDF with nothing changed still shows only its page tabs (RES-5, decision 148 (a)).
  - (b) **The table.** One row per change, **in list order** (a group's cards where its row is in the list): **symbol and type, label, location, content type, old value, new value, markers**. Real table markup: `table`, a hidden `caption`, `thead`, and `th scope="col"` for every column. A value the card does not carry is a dash, read as "none".
  - (c) **It shows exactly the changes the filters and the switches leave** (decisions 173 and 171), and **a swap group shows as its separate rows** (one row per change).
  - (d) **A row click, or Enter on a focused row** (every row is reachable with Tab), makes that change the current one, in the list and in the views, and **goes back to the view the user was on before** Raw Changes (Side by Side when Raw Changes was the first view opened). The current change is marked in the table too.
  - (e) **On a phone** the table scrolls sideways **inside its own box** (a region the keyboard can reach and scroll); **the page never scrolls sideways**. A value wraps and is never cut (only the old and new values may break inside a word); the full value is also its title.
  - (f) **When the filters hide every change**, the table says the same safety line as the list, "No changes match the filters · Show all" (decision 173 (e)); when a switch hides every change it says "No changes shown with these switches on." (decision 172 (i)).
  - (g) **Nothing in the engine changed.** The values are the cards' own; the screen never counts. The answer key is untouched: no `expected.json` changed, the plain-text golden file is untouched, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
- **176. Text View (Stage 8 Part F, plan decision 1, VIEW-3, 2026-11-15).** A document result (PDF, Word, TXT, MD) has a **Text View** tab: one column of the new file's plain wording. Images and SVG keep the tabs they have.
  - (a) **The tab row** (decision 175 (a)): TXT, MD and Word: **Side by Side, Redline, Text View, Raw Changes**. PDF: **Side by Side, Redline, Text View, Raw Changes, Pages, Overlay, Slider, Fade, Flicker**, five to a row (three on a phone); this replaces the four-then-eight layout of decisions 148 (a) and 175, which no longer fits nine tabs. A PDF with nothing changed still shows only its page tabs.
  - (b) **What it shows.** The new file's wording, in order, in a plain monospace face with no formatting (no heading sizes, no bold); the changed words marked as in Redline (old words struck through in red, new words highlighted in green; an added paragraph highlighted; a moved one with "Moved from Line 12"); the line numbers (TXT, MD) or the page ("p. 4", PDF and Word when the page is known) in the gutter. **Something only the old file has** (a paragraph, a table, a table row, a header or footer) is **one struck line in its place**, with the first words of the old wording cut at about 60 characters with "…" (the owner's answer of 2026-11-15): "− removed (old line 12): The silver tower behind the square…". **The old place of a moved paragraph or row** is one line saying where it went: "moved to line 30: The patient orchard…". The full old wording stays in Side by Side and Redline.
  - (c) **Tables, headers, footers, pictures** (the owner's answer of 2026-11-15): a table is its name ("Table 1") and **one line per row, its cells joined by " | "** with the row number in the gutter ("row 2"); **headers and footers are lines of their own**, headers at the top and footers at the bottom, each with its label ("Header (runs throughout)"), as Redline places them; **pictures are left out**. When the current change has no line in Text View (a Word picture, a document property), a quiet line says "This change is not in Text View." (a PDF picture or page layout card opens Pages, as from any text view, decision 148 (d)).
  - (d) **Moving through it**: the change list, Previous, Next, N and P jump to the current change's line and mark it, the same line ids as Side by Side and Redline, and **the current change stays when the tab changes**. Every change of `text-07` can be jumped to in it, the removed ones too. **It draws every mark**: the filters change only which change is current (decision 173 (d)). **The places of a swap group are all marked** (decision 174).
  - (e) **Built on the screen** from the rows the worker already makes for Side by Side and Redline (PERF-1), so it can never disagree with them; it adds no change and counts nothing. It follows the switches like the other views.
  - (f) **The view link of a swap card (Part F0).** The repeated-replacement pass (decision 167) copies a card to give it its group, and the copy lost the card's place in the document views. A Word or PDF card of a swap then had no place in any text view: `docx-20` showed its paragraph and table apart in Side by Side (the gap reported after Part E), Redline drew them as removed and added, and nothing could jump to them. The copy now keeps the place (`compare/repeated.ts`). The other places that copy a card were checked: `compare/text.ts` (the move and its Style or Formatting changed card, the move and its edit) and `compare/svg.ts` (an element moved and changed) copy before the place is set, and the SVG source view finds its rows by the card's index, so neither lost anything. No card, group, count or `expected.json` changed: a dump of every scored pair's cards (`tools/dump-cards.mjs`) before and after is the same, and only the views of `docx-20`, `pdf-33` and `pdf-real-02` changed.
  - (g) **The wording** is in `model/messages.ts`: `MESSAGES.textViewRemoved`, `textViewMovedTo`, `textViewMovedFrom` and `textViewAbsent`. The answer key is untouched: no `expected.json` changed, the plain-text golden file is untouched, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
- **177. The search (Stage 8 Part F, plan decision 9, NAV-4, 2026-11-15).** Every result with a change list has a **search box**, one labelled text box (`role="search"`) in the change-list column above the filters (plan decision 12: the search box, the toggles and the Content menu, the Ignore row, the list).
  - (a) **How it reads the text.** Plain text, not case-sensitive, no patterns: every character is taken as itself. Spaces at the ends are left out.
  - (b) **The changes it finds**: a card whose label, location (and old location), old or new value, or any text of its detail (words, cells, property, style, element name) holds the text. **A Page added or Page removed card stands for what is on its page** (SPEC 3.5): the text of the paragraphs and table cells of that page finds it (`pdf-04`). Pixels are never searched.
  - (c) **The places in the text**: every place in the text of **both files** as the views draw it: paragraphs, headings, list items, table cells, **headers and footers** (a Word picture's placeholder is not text), a scanned page's read text (it is the page's text in the views), a page added or removed, and the **SVG source** (each element's name, attributes and text). A result with no text (an image) has no places.
  - (d) **What it shows**: under the box, "**3 changes · 7 places in the text**" (an image result: "3 changes"). The list shows only the changes the search **and** the filters both leave; "Change N of M", Previous, Next, N and P follow it, and Raw Changes too. **The summary at the top never moves.** A current change the search hides moves to the nearest shown one, as with the filters (decision 173 (d)). The places are **marked in the open view** with a blue outline (never yellow, which is never painted over body text, SPEC section 2), in Side by Side, Redline, Text View and the SVG Source; Side by Side and the SVG Source draw both files, so they mark every place, and Redline and Text View mark the places they draw.
  - (e) **The keys**: **Enter** goes to the next place and **Shift+Enter** to the previous one, in the open view, wrapping round; the place gone to is filled. From a view with no text (Raw Changes, a picture view), Enter first opens Side by Side (an SVG's Source). **Esc** clears the box. **N and P never fire while the cursor is in the box** (or any input): typing "n" or "p" is search text only. The `/` key and Esc leaving the box are Part G.
  - (f) **The safety lines**: when no change and no place matches, the list (and Raw Changes) says "**Nothing matches “xyz” · Clear**", with no tick and never "No differences found."; when no change matches but the text does, it says so plainly: "No change matches “xyz”. It is in 7 places in the text: Enter goes to them. · Clear". When the search finds changes that the filters hide, the filters' line shows (decision 173 (e)).
  - (g) **Kept and cleared**: a new comparison clears it (a new result screen); a comparison again from a switch or the slider keeps it, and the counts follow the new result.
  - (h) **Known limits**: a place that runs across a marked word and an unmarked one (part of a changed word run and part not) is counted but marked only in pieces; a PDF paragraph broken over a page the reader did not join is two texts, so a phrase across the break is not found (plan section 7).
  - (i) **The wording** is in `model/messages.ts`: `MESSAGES.searchLabel`, `searchFound`, `searchNothing`, `searchOnlyText` and `searchClear`. Nothing in the engine changed beyond the wording. The answer key is untouched: no `expected.json` changed, the plain-text golden file is untouched, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
- **178. Navigation, the open fixes and every view jumping (Stage 8 Part G, plan decision 10, NAV-1 to NAV-4, 2026-11-15).**
  - (a) **The keys.** `/` puts the cursor in the search box (the `/` is not typed); **Esc in the box clears it and leaves it**, so N and P work again at once. The Keys hint reads "Keys: P previous, N next, / search", and the box carries `aria-keyshortcuts="/"`. **N, P and `/` never fire while the cursor is in any text box or input** (the search box, a switch, a Content entry) **or with Ctrl, Alt or Cmd held**. This completes decision 15 and decision 177 (e).
  - (b) **One order everywhere.** Previous, Next, N, P, "Change N of M" and Raw Changes all follow **the order the list shows** (a group's cards together, where its row is), not the engine's card order. On `text-11` (a scattered swap group) Next goes down the list one by one. "Nearest shown" (decisions 173 (d) and 177 (d)) is measured in the same order.
  - (c) **One "Show all".** When the filters hide every change, the safety line "No changes match the filters · Show all" keeps its button and the "Showing 0 of N changes" line is not shown. When the search hides every change, its own line ("Nothing matches …" · Clear) shows and the "Showing" line keeps its "Show all" while a filter is on. Raw Changes keeps its own safety line (decision 175 (f), the owner's choice of 2026-11-15).
  - (d) **A hidden current change comes back** (the owner's answer of 2026-11-15, for the search and the filters alike). When the search or a filter hides the current change, it is kept, and the current change is the nearest shown one (none when nothing is shown). **When it is shown again, the search is cleared or Show all is chosen, the same change is current again, unless the user picked or stepped to another change meanwhile** (a card, Previous, Next, N, P, a row of Raw Changes): then the user's choice stays. A comparison again or a PDF's whole result finds the kept change at its new place. Typing "budget n" on `text-08` hides every change for a moment and "budget" brings the same current change back.
  - (e) **A change of spacing is visible** (the owner's answer of 2026-11-15: both). A changed run of spaces is drawn with a sign per character, **"·" a space, "→" a tab, "↵" a line break**, struck through in red on the old side and highlighted in green on the new side, as a changed word is, in Side by Side, Redline, Text View and every other place the words are drawn; a screen reader hears it in words ("3 spaces added", "1 space and 1 tab removed"). **A line, table row, header or footer whose only change is spacing has the tag "Spacing changed"**, so the change is never colour or shape alone. The engine already sent the spaces as their own word parts; nothing in the engine changed. The wording is `MESSAGES.spacingChanged` and `MESSAGES.spacingWords`.
  - (f) **Every view jumps** (plan decision 10). Side by Side, Redline, Text View and the SVG source scroll the current change into sight and mark it; **Raw Changes now brings the current change's row into sight too**; the picture views mark the current change's box and bring it into sight (decision 120); a PDF's page views open the change's page (decision 148). Every one keeps the current change when the tab changes. A step from an SVG picture view opens Source on the change (decision 154).
  - (g) **On one column (a phone), a jump keeps the page on the change.** The change list is a box of its own above the view there; its card is brought into sight inside that box only, so the page stays on the change in the view. Before, the card's scroll moved the page back up to the list after every step (found by the walk check). The desktop is unchanged.
  - (h) **Long lists stay quick.** A card of the list, a line of Text View and a row of Side by Side and Redline are drawn again only when they change, so a step redraws the rows it leaves and reaches, not every row. Nothing on the screen changed.
  - (i) **The walk check** (`tools/browser-checks/walk.mjs`): text-07's 100 changes walked with N and back with P in Side by Side, Redline, Text View and Raw Changes (every step counted, marked and on screen), with Modified off and with Ignore spacing on; one pair of each format end to end in every tab (PDF, Word, TXT, MD, SVG, PNG, JPG, WEBP, a scanned PDF); and the Stage 8 "done when" (text-10, text-12, text-13 with their switch and img-35 with the slider, each with its hidden line). Desktop and 390 px, on the built site with the policy header: 450 checks, 0 failed.
  - (j) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored). No engine behaviour changed; the engine's only edit is the wording of (e).
- **179. Stage 8 is done (2026-11-15).** Parts B to G are built (plan `docs/STAGE8_PLAN.md`, decisions 167 to 178). The ROADMAP "done when" holds: the 100-change file is walked end to end in every view (decision 178 (i)), and no switch hides a real change by accident: `text-10` (Ignore spacing), `text-12` (Ignore capitals), `text-13` (Ignore punctuation) and `img-35` (the slider) are at 0 missed changes and 0 false alarms with their switch, and the hidden line names what is hidden on screen for each. Final counts: 129 pairs scored, 0 missed changes, 0 false alarms; `npm run eval:slow` passes. What is not fully done is listed in `review-shots/s8g.md` and in the plan's section 7.

## Stage 9 decisions

Stage 9 makes the exports (the ROADMAP's Stage 9). The plan is `docs/STAGE9_PLAN.md`; its decisions
(section 6, approved by the owner on 2026-11-15, with decision 14 holding the owner's answers to the
plan's open points) are written "plan decision 1". The decisions here are written as the parts are
built: Part B's is 180 and Part C's is 181.

- **180. The export model, the JSON export and the Export Report button (Stage 9 Part B, plan decisions 1, 2, 3, 4, 9, 11 and 14, 2026-11-15).**
  - (a) **One export model** (`apps/web/src/export/model.ts`): one plain object made from the result on screen and the screen's own state at the moment an export is chosen: the list order (a group's cards together, decision 178 (b)), the filters, the search, the switches that are on and their hidden counts, the image slider's cut-off and what it hides, and the clock. Every export is drawn from it. It holds the changes **the list shows** (EXP-7), in list order, the summary with the **full totals** (decision 173: the summary never follows a filter), and "Showing 12 of 40 changes" while a filter or the search is on.
  - (b) **The wording of a card is one module** (`apps/web/src/cardText.ts`): the symbol, the location line, the detail line, the markers, the "Unsure" line and a group's row. The change list and the exports both use it, so they cannot word a card differently; it moved out of `Result.tsx` word for word, and nothing on the screen changed (every web test passed unchanged). The rows of the list and their order moved to `listRows.ts` the same way.
  - (c) **The "Left out of this export" block** sits at the top of every export, never at the end. It names each type filter that is on ("Modified changes are left out by a filter."), each content filter that is on ("Formatting changes are left out by the Content filter."), the search ("Only the changes that match the search “Q1” are included."), each switch that is on with its hidden count, in the Ignore row's own words ("9 changes hidden by Ignore spacing.", "Ignore capitals hides nothing here."), and the slider's cut-off when it is not the default ("Sensitivity set to ignore colour differences under 30%: 2 changes hidden at this sensitivity."). With nothing left out it says "Every change is included." (`MESSAGES.leftOutTitle`, `everyChangeIncluded`, `leftOutType`, `leftOutContent`, `leftOutSearch`, `leftOutSwitch`, `leftOutSensitivity`).
  - (d) **The date** (plan decision 14 (a)): the time the export was made, and "Compared at" with the time the result on screen was made (the first comparison, or the last comparison again) when the two differ to the minute. Both in local time with the UTC offset: `2026-11-15T22:00:00+01:00` in the JSON, `2026-11-15 22:00 (UTC+01:00)` for a reader.
  - (e) **The JSON export** (EXP-1, plan decision 4) is the model as it is, in this order: `format` ("diffdoc-result"), `version` (1), `files`, `leftOut`, `date`, `settings` (the switches of the format with on or off, the slider's cut-off and default, the filters that are off, the search), `summary`, `shown`, `hidden` (each switch that is on with its count; the slider's count), `notices` (as on screen: when a switch or the slider hides every change, "No differences found." is said the way the screen says it, decision 172 (i)), `notCompared`, `changes` and `groups`. Each change: its number in the list, symbol, type, label, location (its parts and its written form, SPEC section 5's full form), the location line as the list writes it, the old location of a move, content type, old and new value, significance, group, markers, the "Unsure" line, the detail line and the card's own detail **with no pixels** (an area keeps its box; its crops are left out). A group is listed as the list shows it: a group of which the export holds two or more cards, with its row's words and its cards' numbers.
  - (f) **The save step** (`export/save.ts`): a Blob and a link with `download`, clicked, the Blob's URL released 10 s later; nothing is sent anywhere (EXP-6). The file name is `diffdoc-<new file name>-<local date>.<extension>`: the new file's name without its extension, cut to 60 characters, any of `< > : " / \ | ? *` and the control characters made "-", spaces and dots at the ends dropped.
  - (g) **The Export Report button** (plan decision 2) is at the right of the result head, as the mockup draws it, with "Processed on your device" under it, on every result ("No differences found" too). It opens a disclosure list (`aria-expanded`, Esc closes it and gives the focus back, a click elsewhere closes it) of **the exports that are built** (Part B: JSON). On a phone (640 px and under) the button is full width under the summary and the list opens under it, pushing the content down. It is off, with the reason in words under it, while the files are compared again ("Export is off while the files are compared again.") or a PDF's pages are still drawn ("Export is off until the pictures and page layout are checked.").
  - (h) **The privacy line** (plan decision 9) is at the menu's foot: "Exports hold the words and pictures of your files. They are made on your device." **The location line**, "This export includes location data from your pictures.", shows only when the export holds a Metadata changed card whose field is "GPS position", after the filters and the search (plan decision 14 (b)): when a filter or the search hides that card, there is no line.
  - (i) **The mockup's download icons on the two panes are left out** (plan decision 3): a row of section 12.
  - (j) **The golden files** (plan decision 11): ten JSON exports of eight answer-key pairs in `apps/web/src/export/golden/` (`text-07-hundred-changes`, also with Modified off and with the search "tower", `md-03-bold-added`, `docx-20-repeated-swap`, `pdf-06-image-swapped`, `pdf-09-scanned-text-edited`, `img-02-several-areas-edited`, `img-12-camera-data-edited`, `svg-08-moved-and-changed`), written once from the model with a fixed clock and **not yet accepted by the owner**; once accepted they are protected like an `expected.json`. `export/model.test.ts` checks nine of them in Node with the real engine and never rewrites one; the scan's (pdf-09) is checked by `scripts/export-golden-scan.test.mjs` in Node's own test runner, as the engine's scan tests are. `ExportMenu.test.tsx` checks that the JSON the screen saves is the golden file, with a filter and with a search on, and the browser check `tools/browser-checks/exports.mjs` checks the JSON the built site saves against the screen and against the golden files.
  - (k) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored). Nothing in the engine changed beyond the wording.
- **181. The HTML export (Stage 9 Part C, plan decisions 5, 10, 11 and 15, 2026-11-16).**
  - (a) **One self-contained file** (`apps/web/src/export/html.ts`), made from the export model (decision 180 (a)) and the views the result already has (`export/htmlViews.ts`). In this order: the files compared and the date ("Exported at …", and "Compared at …" when it differs, plan decision 14 (a)); the **"Left out of this export" block at the top** (decision 180 (c)); the summary with the full totals; "Showing 12 of 40 changes"; the notices as on screen; the change list in list order (a group is an open `details` row with its cards, an area carries its crops); then **one view per format**: Side by Side for TXT, MD, Word and a PDF's text (the screen's rows, with the words drawn as text: struck red and highlighted green, the spacing signs "·", "→" and "↵", "Moved to", the tables, the headers and the footers); the old and new pictures with their numbered boxes for an image pair; the Source rows and the two drawings for an SVG; the **page pairs that hold a picture or a page layout change** for a PDF (the changes the text views cannot show, decision 148 (d)); then the File details and the privacy line. Light and dark by `prefers-color-scheme`, with the colour rule of section 2 (green, red and yellow only in the list and the counts; a symbol always).
  - (b) **Every change in the list is a plain `#` link** to its place in the view, so jumping works with no script; a change the view does not show (a property, a whole-file fact) is plain text, not a link. The view is **not filtered** (as on screen, decision 173 (d)); only the list follows the filters and the search. The search's place marks are not in the file (the "Left out" block names the search).
  - (c) **The file can run nothing** (plan decision 5): a Content-Security-Policy inside it (`default-src 'none'; img-src data:; style-src 'unsafe-inline'`), right after the charset; **no JavaScript at all** (no `<script>`, no event attribute, no `javascript:` link); every piece of file text and every file name written through one escape function (`esc`) as text and never as markup; every picture **re-drawn by the browser as PNG data** (never the user's original bytes, so no hidden metadata rides along), and a `src` written only when it is a PNG data URL (`pngSrc`). Every attribute value the file holds is made from numbers and fixed words, except `alt` and `title`, which go through `esc` too.
  - (d) **The page pictures are at most 1,200 px on their longer side, and one file holds at most 50 page pairs with pictures** (plan decision 15, the owner's answer of 2026-11-16): the first 50 changed pages in list order. The pages that are left out **keep their changes in the list, with their location**, and are not links (there is no picture to jump to). The "Left out" block at the top says how many: "Page pictures are shown for the first 50 changed pages; the other 250 are listed without a picture." (`MESSAGES.leftOutPagePictures`). The pictures of an image pair and of an SVG drawing stay at 2,000 px (plan decision 10). Part E2's PDF report thumbnails follow the same rule unless its own measurements show it needs less.
  - (e) **The pictures are encoded at once** (`toDataURL`): the canvas's asynchronous encoders (`toBlob`, `convertToBlob`) wait for an idle moment of the page and gave up waiting only after 1 s each on the result screen (measured in Part C: the 400 crops of a 200-area pair took 203 s that way, and 0.6 s this way).
  - (f) **The measured worst cases** (plan decision 10; the built site, Chromium, `tools/browser-checks/export-measure.mjs`; the renderer's summed VmRSS): text-07 (100 changes) 0.2 s, 0.16 MB, 171 MiB peak; 300 text pages with a word changed on each (300 cards) 0.4 s, 1.56 MB, 360 MiB peak; 200 areas (400 crops) 0.4 s, 0.42 MB, 267 MiB peak; **300 pages with every page's layout changed 17.2 s, 28.81 MB, 685 MiB peak** (before the cap and the 1,200 px: 133.1 s, 227 MB, 2,408 MiB peak). All under the 30 s and 1 GB lines of plan decision 10.
  - (g) **The tests**: `apps/web/src/HtmlExport.test.tsx` (the file's list is the screen's list, with a filter and a search on, with a group, an SVG group and a detail line; the safety test of plan decision 11 (b) with the fixtures, a file name made of markup and the answer key's `unsafe-04-svg-with-script` read only) and `apps/web/src/PagePictures.test.tsx` (the 1,200 px, the cap at 50 with 60 changed pages, the "Left out" line with the real count, and the pages left out keeping their changes in the list). The browser check `tools/browser-checks/exports.mjs` opens every saved HTML file under the strict policy: no request, no script, no dialog, no console error, no policy violation, every link a `#` link to a place in the file, every picture PNG data and drawn, no page picture over 1,200 px and no other picture over 2,000 px; it also runs the 300-changed-pages pair and checks the 50 page pairs, the 300 changes in the list and the "Left out" line. **1,814 checks, 0 failed.**
  - (h) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten golden JSON files are unchanged, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored). Nothing in the engine changed beyond the wording of the "Left out" line.
- **182. The PNG export (Stage 9 Part D, plan decisions 6, 10, 11 and 14 (e), 2026-11-16).**
  - (a) **One picture, made from the export model** (decision 180 (a)) and the views the result already has. `export/pngViews.ts` says what the picture holds: the pairs of pictures, the key of the changes that are shown as boxes, and the changed places of the documents. `export/pngLayout.ts` says where every line, picture and numbered box goes, as plain data (a list of drawing steps), so a test can say what the picture would draw without a canvas. `export/pngDraw.ts` draws it.
  - (b) **What it holds** (plan decision 6): the **"Left out of this export" block at the top** (decision 180 (c)); for an **image or an SVG** the old and the new side by side with the numbered boxes as on screen, and a **key under them** (the symbol, the label and the location of each change that is shown); for a **PDF** the page pairs of the changes the text views cannot show (the same set the HTML export draws, decision 181 (d)) and the other changes as the changed places; for **TXT, MD and Word** the changed places side by side, the old words struck through in red and the new words highlighted in green, drawn by our own code. The colour rule of section 2 holds: the old words are struck in red on the old side, the new words are highlighted in green on the new side, the symbol of a change carries its type as well as its colour, and yellow is never painted over body text. **A table row's cells are separated as the Text View separates them** ("Q4 | 1,400"), so a row never reads as one number ("Q41,400"): the one place that joins the cells is `cardText.ts` (`tableRowWords`), which the HTML export and the PDF report use too.
  - (c) **The limits** (plan decision 6): a picture inside the PNG is at most **4,000 px on its longer side**, and the whole PNG is at most **16 megapixels**. A picture that would be taller stops and says how many changes are not in it: **"and 24 more changes: see the PDF or HTML export"** (`MESSAGES.pngMoreChanges`), at the top (in the "Left out" block) and at the foot. The changes that do not fit keep their place in the list of the export; only the picture leaves them out.
  - (d) **The drawing is off the page's main thread** where the browser allows it: a worker draws the picture on an OffscreenCanvas (`export/pngWorker.ts`), and the page draws it itself where there is no worker. Every picture is drawn again by the browser, never the user's own bytes, so no hidden metadata rides along; the pixels are let go as soon as the picture is made (PRV-6).
  - (e) **The menu** lists PNG after JSON and HTML. The button is off, with the reason in words ("Export is off until the drawings are ready."), while an SVG's two drawings are not ready: they are drawn as soon as the result opens, and an export made before they are ready would hold no picture.
  - (f) **The tests**: `apps/web/src/export/pngLayout.test.ts` (the layout against the export model, on the answer key's own pairs with the real engine: the cut-off line of text-07 at the top and at the foot, the three boxes of img-02 where the screen draws them, the old words struck and the new words highlighted, the "Left out" block with a filter and with a search on, and docx-20's table row read as "Q4 | 1,400" and "Q1 | 1,400") and `apps/web/src/HtmlExport.test.tsx` (the same row in the HTML export). The browser check `tools/browser-checks/exports.mjs` decodes every saved PNG, checks that it is within 16 megapixels and that its numbered boxes are where the screen draws them (the middle of the box within 2 px, the width within 5 px, the stroke of a box being the same on both sides); it runs one pair of drawn shapes and **two pairs of real photographs** (`img-35-noise-and-small-edit` and `img-34-real-market`), the answer key's own pairs, and no pair is added.
  - (g) **The measured worst cases** (plan decision 10; the built site, Chromium, `tools/browser-checks/export-measure.mjs`; the renderer's summed VmRSS): text-07 (100 changes) 0.5 s, 1.51 MB, 237 MiB peak; 300 pages with a word changed on each (300 cards) 0.9 s, 3.03 MB, 541 MiB; 200 areas 0.5 s, 1.48 MB, 309 MiB; 300 pages with every page's layout changed 1.8 s, 1.22 MB, 555 MiB; the 50-megapixel pair 1.5-2.3 s, 0.08 MB, **1,139 MiB peak**. The last one is over the 1 GB line of plan decision 10: the result on screen already holds 987 MiB before the export (the engine keeps both decoded pictures for the slider), the JSON export of the same pair stays at 988 MiB, and the PNG export without the picture stays at 995 MiB, so the export's own share is the ~150 MiB the browser spends on decoding the 50-megapixel picture a second time (Chromium does not cache an image that large). **The owner accepted this on 2026-11-16**: the line is crossed by the comparison of a 50-megapixel pair and not by the export, and the memory is written down in the ROADMAP's Stage 10. The other four are far under both lines.
  - (h) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored). The engine changed only in the wording (the PNG's name, its hint, the cut-off line and the reason the button is off while an SVG's drawings are drawn).
- **183. The PDF report's maker and the font (Stage 9 Part E1, plan decisions 7 and 14 (c), 2026-11-16).**
  - (a) **The maker**: jsPDF **4.2.1**, pinned exactly (`"jspdf": "4.2.1"`, no range), **loaded only when a PDF is made** (a dynamic import, PERF-4), so a comparison that is never exported never fetches it. `apps/web/src/export/pdf.ts` (the maker: the pages, the lines, the words, the pictures), `pdfFont.ts` (the font) and `pdfText.ts` (the text the font does not hold). The pages are A4 and every position is in points.
  - (b) **The font**: **Noto Sans Regular**, one TTF file (431,364 bytes; Latin, Greek and Cyrillic), from the **official Noto fonts release on GitHub** (the notofonts organisation, `notofonts/latin-greek-cyrillic`, the `NotoSans-v2.015` release), under the **SIL Open Font License**. It is fetched by `scripts/fetch-pdf-font.mjs`, which checks the SHA-256 of the release and of both files it takes out of it; it is **not in the repository**; the site serves it from **our own origin** (`/fonts/NotoSans-Regular.ttf`); and its **OFL licence is served in full next to it** (`/fonts/OFL-NotoSans.txt`), as the OCR model's licence is.
  - (c) **The text the font does not hold** (Chinese, Japanese, Arabic, Hindi, and the arrows the Text View uses) is **drawn by the browser into a small picture** and put in the PDF, so it stays readable. **The known limit (plan decision 7 (c)):** such text is a picture in the PDF, so **it cannot be selected or searched there**; the HTML export keeps it as real text. A device with no font for the script shows the fallback it has.
  - (d) **The three checks of plan decision 7.** (1) **The build check**: `scripts/check-build.mjs` fails the build if `html2canvas`, `dompurify`, `canvg` or `core-js` is in the built site. The build points jsPDF's imports of them at a stub (`apps/web/src/export/pdfExtras.ts`), and the check looks for the libraries' own code and for any import of them (jsPDF's own words, the names of its options, are not a library). **core-js is the one exception:** the site's PDF reader (pdf.js, Stage 6) has carried a copy of it inside its worker since Stage 6, before the PDF report existed, so the check looks for it in the PDF report's own chunk. **`npm audit`: 0 vulnerabilities** (jspdf and every dependency of it). (2) **The browser check** `tools/browser-checks/pdf-maker.mjs`: the PDF is made under the policy **unchanged** (the header equals the meta tag equals the one text of `apps/web/csp.ts`), with **no eval** (a probe in the page after a timer, and a DevTools evaluation with Chromium's `allowUnsafeEvalBlockedByCSP` off, as decision 140 did), **no request outside our origin** and **no console or page error**: **33 checks, 0 failed**. It also reads the report back with pdf.js: the Latin, the Greek and the Cyrillic lines are real text in it, the four other scripts are pictures in it, and the table row reads "Q4 | 1,400". (3) **The known limit** is recorded in (c).
  - (e) **The sizes**: the font file is **431,364 bytes**, and it adds **45,684 bytes** to the sample report (169,276 bytes with it, 123,592 without it): jsPDF embeds only the glyphs the report uses.
  - (f) **The sample report** (`review-shots/s9e1/sample.pdf`, with a picture of every page beside it): a line in Latin, Greek, Cyrillic, Chinese, Japanese, Arabic and Hindi; a change of each kind (added, removed, modified, moved) with the screen's own wording; a table row that reads **"Q4 | 1,400"** (the one place that joins the cells, `cardText.ts`); and a picture card with the crops of a real photograph (`img-34-real-market`).
  - (g) **Part E1 is a spike**: the maker is exercised by a page of its own (`apps/web/pdf-maker.html`), which **Part E2 removes** when the PDF report comes to the Export Report menu. **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored). **Nothing in the engine changed.**
- **184. The PDF report (Stage 9 Part E2a, plan decisions 1, 7, 8, 10, 14 (d), 15 and 16, 2026-11-16).**
  - (a) **The report** (`apps/web/src/export/pdf.ts` draws it, `export/pdfReport.ts` says what it holds, `export/pdfViews.ts` gives it the words and the pictures). It is made from the export model (decision 180 (a)), so it cannot disagree with the screen. It has **a summary page**: the files compared, the time the report was made and the time the comparison was made (when it is another), the notices as on screen, the **"Left out of this export" block at the top** (decision 180 (c)), **the totals by change type and by content type** (plan decision 14 (d): the change type totals are the screen's summary line, the content type totals are the Content menu's own counts, so both are the full totals and never a filter's, decision 173), and **a link to the first change** (decision 8): the link is a real link inside the PDF, and it goes to the page the first change's entry is on. Then **every change the list shows, in list order**: its number, its symbol and its label, its location, its markers ("Unsure", "Read from a scan"), its group (a group's row with its cards, as the list shows it), its words and its values, and **a thumbnail only where a picture of the change exists** (decision 8).
  - (b) **The thumbnails** (decision 8): an **image area** has its old and new crop; a **PDF page, picture or page layout card** has the page pair with the change's box on it; an **SVG pair** has **the two drawings once, after the list of the changes** (the owner's answer of 2026-11-16: the SVG's picture areas are not change cards, so there is no change to attach a crop to). **At most 50 page pairs are drawn** (plan decision 15 (b)): the first 50 changed pages in list order; the pages left out keep their changes in the list, with their location, and the "Left out" block at the top says how many are without a picture. **A Word picture card has no picture in the report** (the owner's answer of 2026-11-16): the engine does not give the page the picture's pixels and no engine change was made in Part E2a, so the report says so in words on the card: "The picture is not shown in this report; open the comparison in DiffDoc to see it." A reader is never left guessing.
  - (c) **The fixes of the E1 sample** (the owner's list of 2026-11-16, and their second round of 2026-11-16). (1) **A small gap between the struck old words and the highlighted new words**, so "world" and "everyone" do not touch (`PDF_WORD_GAP`, 3 points). The PNG export has no such problem: it draws the old and the new in two columns, so the two words never meet. (2) **A moved paragraph prints its text once**, not "text → text". (3) **The full stop of a right-to-left sentence stays at the end of the sentence**: a character that carries no direction of its own (a full stop, a comma, a bracket, a space) stays in the run it follows, so the full stop of an Arabic sentence is drawn with the Arabic words (`export/pdfFont.ts`). (4) **A table row's cells are joined the Text View's way** ("Q4 | 1,400"), the one place that joins them (`cardText.ts`, `tableRowWords`), so a row never reads as one number. (5) **The arrow of the screen's own wording is written as the word "to"** in the report's location lines and in a group's swap ("Line 265 to Line 23", "“Q4” to “Q1”"): the report's font has no glyph for the arrow, and a word is real text, so it can be selected, searched and read aloud, and the browser check can prove that a moved card's line shows both places and the word that joins them. (6) **A character the font cannot draw (the arrows) is drawn as a picture of its own**, the way the E1 sample drew it (`export/pdfFont.ts`), so it is visible: it cannot join a text run, or the run would come out with a hole in it. (7) **A card whose words are marked says what changed once**: the report writes the old and the new value only for a card that has **no marked words** (a metadata, a property or a formatting change), and there it writes "old → new" with the arrow drawn as a picture.
  - (d) **The menu** lists "PDF report" after PNG. The report is made on the user's own device (EXP-6) and saved with the browser's own download (`diffdoc-<new file name>-<date>.pdf`, decision 180 (f)). **A slow export says how far it is and can be stopped** (plan decision 10): after about a second the line "Making the PDF report: 40 of 100 changes" and a **Cancel** button appear; Cancel stops the report and **nothing is saved**.
  - (e) **The E1 spike is gone**: the page (`apps/web/pdf-maker.html`), its entry in the build, the sample report (`export/pdfSample.ts`) and its check (`tools/browser-checks/pdf-maker.mjs`) are removed; the built site carries no `pdf-maker.html`. The maker and the font are unchanged (decision 183).
  - (f) **The tests**: `apps/web/src/export/pdfReport.test.ts` (the plan of the report on the answer key's own pairs, with the real engine: the summary page's lines, the totals, the "Left out" block, the link to the first change, the changes in list order, the group's row, the moved text once, the table row, the arrow as the word "to" and the old and the new value only for a card without marked words) and `apps/web/src/export/pdfFont.test.ts` (the full stop of a right-to-left sentence, the sign of a change as real text, and the arrow as a picture of its own). The browser check `tools/browser-checks/exports.mjs` **reads the saved PDF back with pdf.js** and checks that **its text says, in order, what the screen's list says**, that **every moved card shows both places and the word "to"**, that **its summary is the summary on screen**, that **its link to the first change points at that change's entry**, and that the markers and a group's swap are in it: on `text-07` (and with Modified off and with a search), `pdf-09` (its "Read from a scan" marker), `docx-20` (its group) and `img-34` (a real photograph).
  - (g) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored). **The engine changed only in the wording** (the report's own lines, the progress line and the Cancel).
- **185. The stage is done (Stage 9 Part F, plan decisions 10, 11, 15 and 19, 2026-11-16 and 2026-11-17).**
  - (a) **Every export says how far it is and can be stopped** (plan decision 10). The screen gives every export the same two things (`export/run.ts`): how to say how far it is, and whether it was stopped. The **HTML export** counts its pictures ("Making the HTML export: 50 of 100 pictures"), the **PNG export** counts its pictures too ("Making the PNG export: 3 of 6 pictures"), the **PDF report** counts its changes ("Making the PDF report: 40 of 100 changes", decision 184 (d)), and the **JSON export** is over before the line appears (it takes 0.2 s). The line and the **Cancel** appear after about a second, as before (the report's line says "Making the PDF report…", not "Making the PDF report export…": the owner's wording of 2026-11-17). **A stopped export saves nothing**: the HTML export stops drawing its pictures, the PNG export stops before it draws and ends the worker that draws, and the report stops drawing its changes. The Cancel of the HTML and the PNG exports is new in this part: only the report had one.
  - (b) **The measured worst cases** (plan decision 10), the four exports on the five pairs, on the built site in Chromium (`tools/browser-checks/export-measure.mjs`, run on 2026-11-16 on an idle machine; the renderer's summed VmRSS from `/proc`; the times are from the click on the export to the saved file):

    | Pair | Cards | JSON | HTML | PNG | PDF report |
    | --- | --- | --- | --- | --- | --- |
    | `text-07` (100 changes) | 100 | 0.2 s, 0.06 MB, 168 MiB | 0.2 s, 0.16 MB, 165 MiB | 0.6 s, 1.51 MB, 237 MiB | 0.5 s, 0.06 MB, 195 MiB |
    | `export-300-pages-text` (a word changed on each of 300 pages) | 300 | 0.2 s, 0.32 MB, 369 MiB | 0.2 s, 1.56 MB, 381 MiB | 1.0 s, 3.03 MB, 444 MiB | 0.7 s, 0.12 MB, 509 MiB |
    | `export-300-pages-size` (300 Page layout changed) | 300 | 0.2 s, 0.16 MB, 374 MiB | 17.2 s, 28.81 MB, 763 MiB | 1.8 s, 1.22 MB, 808 MiB | **23.1 s**, 11.80 MB, 671 MiB |
    | `export-200-areas` (200 areas) | 200 | 0.1 s, 0.11 MB, 231 MiB | 1.7 s, 0.42 MB, 266 MiB | 0.4 s, 1.48 MB, 315 MiB | 0.8 s, 0.07 MB, 270 MiB |
    | `export-50-megapixels` (50 megapixels) | 3 | 0.1 s, 0.00 MB, 988 MiB | 1.1 s, 0.19 MB, 1039 MiB | 0.8 s, 0.08 MB, 1150 MiB | 0.4 s, 0.05 MB, 1011 MiB |

    **The 50-megapixel picture pair is over the 1 GB line in every export** (the HTML 1,039 MiB, the PNG 1,150 MiB, the report 1,011 MiB), but **the comparison holds 988 MiB before any export**: the line is crossed by the comparison and not by the export (the owner's acceptance of 2026-11-16, decision 182 (g)). Every other number is far under both lines of decision 10 (the slowest is 23.1 s and 763 MiB).
  - (c) **The Cancel frees the memory** (plan decision 10). Measured on the slowest export of each kind (`export-measure.mjs --cancel`): the renderer's memory before the export, its peak, and the memory 3 s and 15 s after the Cancel. **The JSON export (0.2 s) and the PNG export (1.8 s) are over before the Cancel can be pressed**: there is nothing to stop, and the file is saved as usual. The **HTML export of the 300 changed pages pair** was stopped half-way (9.3 s, "Making the HTML export: 50 of 100 pictures"): **nothing was saved**, and the memory went 276 -> peak 488 -> 454 MiB at 3 s -> **285 MiB at 15 s**, back to where it started. The **PDF report of the same pair** was stopped half-way (18.1 s, "Making the PDF report: 164 of 301 changes"): **nothing was saved**, and the memory went 364 -> peak 614 -> 553 MiB at 3 s -> **322 MiB at 15 s**, below where it started.

    **The line and the Cancel of the report appear after about a second** (measured: **1.4 s**, with the line "Making the PDF report: 3 of 301 changes"). The report lets the page **breathe between the pictures** (it waits for the next frame, at most 50 ms), so the page is never held for long at a time: the line and the Cancel can appear while the report is made.
  - (d) **The walk over every format** (plan decision 11): one pair of each format and the four exports of each, in three states (nothing left out, a type filter on, a switch or the slider on), on a desktop (1400 px) and a phone (390 px), in light and in dark: TXT (`text-07`), MD (`md-03`), Word (`docx-20`), PDF (`pdf-06`), a scanned PDF (`pdf-09`), PNG (`img-02` and the answer key's own market photograph as a PNG), JPG (`img-12`, `img-35` and `img-34`, all real photographs), WEBP (`img-09` and the same photograph as a WEBP) and SVG (`svg-08`). The four exports are made in each state and each is compared with the screen: the JSON's counts and its list, the HTML's list (opened under the strict policy), the PNG's size and its numbered boxes, and the PDF report's text (read back with pdf.js). The **"Left out of this export" block** at the top of each export names what the screen hides (the filter, the switch and its count, the slider's cut-off and its count).
  - (e) **The page pictures of the report are JPEG** (the owner's answer of 2026-11-17, plan decision 19). The report's time was measured first, picture by picture: of the 179.6 s the report of the 300 changed pages pair took, **130.6 s was jsPDF's `addImage`** (it decodes a PNG and encodes it again), 7.2 s was the browser's PNG encoding of the picture and 7.0 s was drawing the page. **The page pictures are now JPEG at quality 0.85, made by the browser's own canvas** (`export/pdfViews.ts`), so jsPDF only copies the bytes: the report of that pair takes **23.1 s** (and the file is 11.80 MB instead of 15.56 MB). **The area crops and the SVG drawings stay PNG**: they are few and small, and their lines stay sharp. The pictures are the same size and the same place on the page; only the encoding is different.
  - (f) **Two faults the walk found, both fixed** (no engine change in either). (1) **An SVG's picture URLs were let go while the picture view was still loading them**: the URLs of the picture that was on screen were revoked as soon as a new result came (a comparison again), and the browser failed the loads that were still going ("net::ERR_FILE_NOT_FOUND" in the console). They are now let go **when the picture is off the screen** (`svgViews.ts`), so the images have loaded by then. (2) **The Ignore switches never worked for a PDF pair**: a PDF's result is replaced when its pages are drawn (Stage 6 Part E), and the switches belonged to the result object, so they were dropped and the switch did nothing. The switches (and the slider) now belong to **the comparison** (the App counts the comparisons, and the Result takes that number), so they work for a PDF pair as they do for the others.
  - (g) **The tests**: `apps/web/src/export/progress.test.tsx` (the HTML export counts its pictures, stops when it is cancelled, and the PNG export gives nothing back when it is cancelled), `apps/web/src/export/cancel.test.tsx` (the Cancel is there while the export is made, it stops it, and **nothing is saved**), `apps/web/src/IgnoreRow.test.tsx` (the switches work when the result object is replaced), and the browser check `tools/browser-checks/exports.mjs` (the walk of (d)).
  - (h) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored). `npm run eval:slow` passes.

## Stage 10 decisions

Stage 10 makes the privacy proof, the safety suite, the speed and the memory wins, and the wrong
image labels at Low (the ROADMAP's Stage 10). The plan is `docs/STAGE10_PLAN.md`; its decisions
(section 6, approved by the owner on 2026-11-17) are written "plan decision 1". The decisions here
are written as the parts are built: Part B's is 186.

- **186. The privacy proof (Stage 10 Part B, plan decision 3, the owner's decision of 2026-11-17).**
  - (a) **The proof is a check, not a promise** (`tools/browser-checks/privacy.mjs`): the built site, served by `vite preview` (the policy as a header), with every request watched (the page's and the workers'). **The request check**: one pair of every format (TXT `text-07`, MD `md-03`, Word `docx-20`, PDF `pdf-06`, a scanned PDF `pdf-09`, PNG `img-02`, JPG `img-12`, WEBP `img-09`, SVG `svg-08`) goes through a real comparison and all four exports. The check **fails if any request leaves our origin**, **if any request is not a GET or carries a body** (nothing of the user's file goes out), and **if the policy reports a violation**; it also says which tools each format asked for, so a check that never loaded a format cannot pass quietly. The list of URLs asked for is printed, grouped by origin: pdf.js and its worker module, the standard fonts, the reading engine and its English model, jsPDF and the report's Noto Sans font all came from our own origin.
  - (b) **The check fails when it should** (the self-test): a deliberate request to another origin inside the test page makes the check fail. In the site's own page the policy stops the request and reports the attempt; the same detector is then run on a context whose policy is switched off, where the request really does leave our origin, so the origin rule itself is proved and not only the violation rule.
  - (c) **The cold offline proof is a clear-message proof** (the owner's decision of 2026-11-17): a fresh context with an empty cache, the network turned off right after the first page load and before any comparison, and every format compared and exported. **There is no offline cache in V1**, so every step ends in the clear message, and the proof passes only when every step ends either OK or in **exactly** `MESSAGES.partNotLoaded` on screen, inside the check's existing limits. It fails on any other message, on "the screen said nothing", on a page error and on a hang. A second run (the network down with the cache working) names the tools that fail when the tools are the thing that is cold.
  - (d) **The clear message** (`MESSAGES.partNotLoaded`): "DiffDoc couldn't load a part it needs. Check your internet connection and try again. Your files were not sent anywhere." It is shown when a file of ours could not be loaded: the comparison worker, the page worker, pdf.js and its worker module, the standard fonts and the wasm fallbacks pdf.js fetches itself, the reading engine with its core and its English model, jsPDF and the report's font. **It is found where the tool is loaded** (the worker's error event, the dynamic import rejecting, the fetch failing, the reading engine not being made) and **never by looking at the user's file**: a damaged file still gets `MESSAGES.damaged`, and an engine failure that is not a load failure still gets `MESSAGES.unsafe`. It covers comparisons and all four exports, and **nothing fails silently**: a failed export says so under the Export Report button.
  - (d') **A worker says that it is ready** (the owner's question of 2026-11-17): the comparison worker and the page worker each post `{ type: 'ready' }` as soon as their module has run. **A worker that fails before that could not load** (its script did not arrive), so the message is `MESSAGES.partNotLoaded`; **a worker that fails after it is the old case** (the engine broke, so `MESSAGES.unsafe`), even when no progress message was sent yet. The old guess ("the worker had said something") is gone: a crash right after the worker came up is no longer called a missing file.
  - (e) **The "How to check this yourself" text** (`MESSAGES.howToCheckYourself`) is final and makes no promise about working offline: "How to check this yourself. Open your browser's Network tab (in the developer tools) and compare two files. Every request goes to DiffDoc's own site, only to load its tools; none of them sends your file." It is shown nowhere until Stage 11 builds the Privacy page.
  - (f) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and every scored pair stays at 0 missed changes and 0 false alarms (129 pairs scored).
  - (g) **The tests**: `apps/web/src/Home.test.tsx` (a load failure gives the new message, an engine failure that is not a load failure keeps `MESSAGES.unsafe`, and a damaged file still gives `MESSAGES.damaged`), `apps/web/src/ExportFailure.test.tsx` (an export that cannot be made says so on the screen and saves nothing), `packages/engine/src/worker/worker.test.ts` (a worker that fails before it is ready is a load failure, and a worker that is ready and breaks is not) and `packages/engine/src/readers/pdf/pagePool.test.ts` (the same for the page worker).
- **187. The Markdown nesting limit (Stage 10 Part C, plan decision 4 and the owner's answer 1 of 2026-11-17).**
  - (a) **The limit.** `LIMITS.mdMaxDepth` is **256**, in `limits.ts` beside the XML one. A Markdown file that nests deeper than this is refused as unsafe: **"This file couldn't be opened safely, so DiffDoc stopped."** No new message is added.
  - (b) **Why a limit and not a fix in our own code.** The CommonMark parser (`mdast-util-from-markdown`, over micromark) reads the content of a block once for every level of nesting, so the time and the memory it needs grow with the depth times the size of the file. The profile of a file nested 1,000 levels deep (the measurements are in `review-shots/s10-c1.md`) puts **60 %** of the time in the parser and **35 %** in the garbage the parser makes, and **0.0 %** in DiffDoc's own code, so there is nothing of ours to make linear: the answer is a limit.
  - (c) **The count runs before the parser.** `readers/md/nesting.ts` counts the nesting in one pass over the text and the reader refuses the file **before the parser sees it**: the count is the '>' markers at the start of a line (the blockquotes, up to three spaces of indentation before them) and the list markers in a row at the start of a line together with the list items that are still open from the lines above (the lists). The lines of a fenced code block are plain text and are not counted. The count stops as soon as the depth is over the limit. A file nested 1,000 levels deep and 10 MB long is refused in **32 ms**.
  - (d) **The answer key.** `unsafe-18-md-deep-nesting` (1,000 levels, in the repository) and `unsafe-19-md-deep-nesting-at-limit` (the same nesting as near 10 MB as it fits, built on demand by `scripts/build-hostile-files.mjs`) are scored: both are refused with the unsafe message. No existing `expected.json` changed, and the 129 pairs of Stage 9 are still at 0 missed changes and 0 false alarms.
  - (e) **What this decision does not settle, and what settles it.** The worst **allowed** file (256 levels deep, repeated to about 10 MB) does **not** finish inside the 120 s of the Node time limit: the parser runs out of memory. The limit stops the deep file; it does not make a big file with the deepest allowed nesting safe. The measurements, the three shapes of that file and the options for a fix are in `review-shots/s10-c1.md`. **The owner's decision of 2026-11-20: the limits of decision 188 settle it for the user** — a Markdown file is compared up to 1 MB and its reading is stopped after 60 seconds, so no file of that shape reaches the parser — and **no further work is done**.
- **188. The Markdown limits (Stage 10 Part C4, the owner's decision of 2026-11-18).**
  - (a) **The size limit.** `LIMITS.mdBytes` is **1,000,000** (1 MB), in `limits.ts` beside the text one. A Markdown file over it is refused **at the front desk, before any byte of it is parsed**, with the size message of section 8: "This file is 1.1 MB. DiffDoc compares files up to 1 MB." **A text file is still compared up to 10 MB**: `LIMITS.textBytes` is unchanged, and the front desk's format limit now names the limit that applies (`intake/intake.ts`).
  - (b) **Why 1 MB, and not 10, 5 or 2 MB.** The measurements of `review-shots/s10-c1b.md` (the load is written next to every number there) chose it. Ordinary Markdown is SAFE (Node and the built site, inside 120 s and 1 GB) at **1 MB only**: at 2 MB the site holds 1,484 MiB and at 5 MB 2,390 MiB, both over the 1 GB line, and at 10 MB the result never comes (the site held 2,733 MiB at 121.9 s). The worst case of the file, 1 MB of "[a]", is **not** SAFE even at 1 MB: over 120 s in Node, and the result never comes on the site (120.5 s). The size limit alone therefore does not make the site safe, which is why the reading limit below is part of this decision.
  - (c) **The reading limit.** `LIMITS.mdReadSeconds` is **60**. If **reading one Markdown file** (the parser stage) takes longer than that, DiffDoc stops it and says: **"This Markdown file is too complex for DiffDoc to read, so DiffDoc stopped."** The limit is for the reading of a Markdown file **only**: no other format and no other stage of a comparison has a time limit.
  - (d) **How it is enforced.** The CommonMark parser cannot be interrupted from inside, so the reading is timed **from the outside**. The comparison worker says when it starts and when it stops reading a Markdown file (`onMarkdownReading` in `compare.ts`, the `md-reading` message of the worker protocol), and **the page ends the worker after 60 s**, the same way Cancel ends it (`worker/client.ts`), and shows the message. The kept files are let go and the next comparison works. **In Node** (the answer key) the comparison of a Markdown pair runs in a **worker thread** with the same 60 s limit (`compare/markdownLimit.node.ts`), so the answer key scores the limit the way the site behaves.
  - (e) **The answer key.** Four new pairs: `md-05-just-over-limit` (1,000,001 bytes: refused for its size), `md-06-too-complex-links` (1 MB of "[a]": the reading limit), `md-07-too-complex-nesting` (1 MB of the depth-8 block of the measurements: the reading limit) and `md-08-one-mb` (1 MB of ordinary Markdown: read and compared, with the one changed word found). The two pairs that wait for the limit are in `scored-slow.json`, the other two in `scored.json`. **Two `expected.json` files changed**, both with the owner's approval: `unsafe-17-md-over-limit` and `unsafe-19-md-deep-nesting-at-limit` are now refused for their size (the Markdown limit is 1 MB, so the size check fires before the nesting count) and say "This file is 10 MB. DiffDoc compares files up to 1 MB." `unsafe-18-md-deep-nesting` (1,000 levels, 511,500 bytes, under 1 MB) is still refused as unsafe by the nesting limit of decision 187. No other `expected.json` changed, and the 158 pairs of `scored.json` are still at 0 missed changes and 0 false alarms.
  - (f) **The measured behaviour of the built site** (`tools/browser-checks/markdown-limit.mjs`, the load during the run was 0.46): a megabyte of ordinary Markdown against a megabyte gives its result in **9,220 ms** with a renderer peak of **534 MiB** (base 118); a megabyte of "[a]" is stopped after **60,851 ms** with the message, and the peak is **714 MiB** (base 485, the 1 GB line); and a small text pair compares fine right after, in the same page.
  - (g) **What this decision does not settle.** The reading of a Markdown file may still use hundreds of megabytes before the 60 s are up (714 MiB for the "[a]" file, of which the CommonMark parser's own work is the greater part), so the memory of a Markdown file that is stopped is not the memory of a small refusal. The Known limits of the site's Part F say what the user is told: "Markdown files are compared up to 1 MB."
- **189. The browser safety check (Stage 10 Part C2 and Part C4, the owner's decision of 2026-11-18).**
  - (a) **The check.** `tools/browser-checks/safety.mjs` puts every scored `unsafe-*` pair of the answer key, and `pdf-28`, through the **built site** in Chromium: the screen must give the answer key's answer (the exact message, or the correct cards), the result or the message within 120,000 ms, the renderer's summed VmRSS under the line (base + 60 MiB for a refusal, 1 GB for a comparison), no dialog, no request outside our own origin, no policy violation, no console message, no page error, and the page must still work afterwards (a small text pair is compared right after, in the same context).
  - (b) **All 41 pairs are OK** (2026-11-18, the load was 0.44 to 0.61 during the run; the raw output is `review-shots/s10-c4-safety.txt`). The check exits 0.
  - (c) **The SVG with too many elements.** `unsafe-38-svg-too-many-elements` (100,001 elements) used to hold **250 MiB** for its refusal, 76 MiB over the line of a refusal (Part C2's finding). The elements are now **counted before the cleaner builds its tree** (`readers/svg/count.ts`): one pass over the text counts the tags that open an element, skipping the comments, the CDATA sections, the processing instructions, the DOCTYPE and the closing tags, so the count is never higher than the number of elements the parser finds and a valid SVG file with at most 100,000 elements is never refused by it. The file is refused before any tree is built, and the refusal now holds **153 MiB** (base 116), inside the line.
  - (d) **The self-test.** The check has a `--self-test` mode, which expects a message that is deliberately wrong for every pair, and fails it. Nothing in the repository was changed for the self-test.
  - (e) **What the check does not cover.** The new Markdown pairs of decision 188 are not in the check: the check's set is the 41 pairs the owner named. The memory of a **stopped** Markdown reading is measured by `tools/browser-checks/markdown-limit.mjs` instead (714 MiB for a megabyte of "[a]"), and it is over the line of a small refusal.
- **190. The speed of the comparison again (Stage 10 Part D, 2026-11-18).**
  - (a) **The hidden counts are computed in the same pass, and a switch that hides nothing costs nothing.** The hidden count of a switch is the number of cards the comparison with that switch off gives, less the cards shown (decision 170 (b)). Before this part, every switch that was on cost **one whole comparison** of the two documents again. Now the engine first asks whether the two option sets see the same two documents **the same way** (`sameUnder` in `compare.ts`): the story's blocks, the tables' cells, the headers and footers, and a PDF pair's pages are lined up the same way under both. When they are, the comparison with that switch off gives **the same cards**, so the switch hides nothing (the count is 0) and **no second comparison is made**. The check is exact and conservative: when it cannot say that the two are the same, the comparison is made as before. For the spacing switch the keys themselves are not compared but the **relation** between them is (a table's row separators become spaces, so the keys of a table differ even when the blocks are lined up the same way, and the alignment uses the relation). The **formatting switch** is left out: it changes the cards themselves (the Formatting changed cards), not the keys, so it still costs one comparison.
  - (b) **The measured cost** (the built site in Chromium, `tools/browser-checks/speed-measure.mjs`; the load is written next to every number in `review-shots/s10-d1.md`; the same pairs before and after). A **300-page Word pair** (15,300 paragraphs and a 5,000-row table): the first comparison 27.6 s → **16.4 s**; one text switch on 20.5 s → **7.6 s**; all three text switches on 38.2 s → **11.4 s**; all four switches on 34.1 s → **14.3 s**. A **300-page PDF pair**: the first comparison 25.1 s → **24.3 s**; one switch on 6.5 s → **2.2 s**; all three on 11.9 s → **2.5 s**. The re-compare now costs **at most what the first comparison costs**, and it does not cost one comparison per switch that is on.
  - (c) **What the target was, what it is, and what the owner decided.** The target of Part D (a 300-page Word re-compare under 10 s) is **met for the PDF pair (2.5 s) and for a Word pair with one switch on (7.6 s)**, and **missed for the Word pair with all the switches on (11.4 s for the three text switches, 14.3 s with the formatting switch as well)**. The reason is measured and not hidden: of the 11.4 s, the engine's own share is about 6 s (the comparison again and the checks) and the rest is the page drawing the result's document view (137,928 nodes for that pair; the first comparison pays it too). The formatting switch's own comparison is 5.4 s of the 14.3 s; it is the one thing left that costs a whole comparison. **The owner decided on 2026-11-19: the target is accepted as measured** (7.6 s for one switch, 11.4 s for three, 14.3 s for all four, on the 300-page Word pair), and **the two bigger changes are not to be started**: the formatting switch's comparison is not counted in the same pass, and the document view is not drawn again only where it changed.
  - (d) **The formatting analysis is quicker** (a speed change with the same cards): `styleAndFormatting` now writes no Formatting changed card when the two blocks carry the **same runs with the same words and the same format** (`sameFormatting` in `compare/text.ts`), which is the case for every block of a document whose formatting did not change. The cards, the counts and the order are the same; the answer key says so (0 missed changes, 0 false alarms).
  - (e) **An older comparison again stops.** A newer one, or a Cancel, stops the **work** in the worker and not only the waiting (decision 170 (e)). The worker holds the comparison again that is running and aborts it when a newer request arrives or when the page sends the new `stop` request; the files it kept **stay**, so the switches still work (decision 170 (e)). The engine lets the other messages in between the comparisons of the hidden counts, so the stop is seen before the next one starts. Measured on the 300-page Word pair: a second switch flipped 1 s into a comparison again — the answer came in **35.5 s → 14.8 s**, and the renderer's CPU in the 20 s after it **13.69 s → 6.59 s**; a Cancel 1 s in — the wait ended after 3.6 s → 3.3 s, and the renderer's CPU in the 20 s after it **18.53 s → 11.73 s**. The work that is left is the comparison that was already running: the text comparison of a document is one piece of work and is not cut in half.
  - (e') **The comparison itself can be stopped (the owner's request of 2026-11-19).** The long loops of one comparison now ask, every so many rows or blocks, whether the comparison was stopped, and end with the stop failure if it was: the alignment of the blocks (`align.ts`, every row of its table), the text comparer (`text.ts`, the anchors, the moves, the edits and the added and removed), the table rows (`tables.ts`) and the word diff (`words.ts`, every change). The check costs a boolean read and **nothing** when nobody presses Cancel: the alignment of 15,300 blocks takes **16.3 ms without a stop and 15.0 ms with a stop that never comes** (the same machine, the same input), and a normal comparison of the 300-page Word pair takes the same time as before (the first comparison 4,164 to 4,333 ms before and 4,176 to 4,595 ms after, Node 22.23.2, the load 0.6 to 1.1). The results do not change: `npm run eval` is 0 missed changes and 0 false alarms, and the picture views' and text comparer's tests are unchanged.
  - (e'') **What the stop cannot do yet, and why.** The target (the old work ends within 1 s of the Cancel) is **not met**: the renderer's CPU in the 20 s after a Cancel is **11.45 s** (of it **8.65 s in the worker**), against 11.73 s before the checks (the same run, the same pair). The reason is the shape of the worker: **it is one thread**, and the text comparison of a document is **one piece of work** (the alignment's table of rows is built in one go), so the worker cannot read the `stop` request while it is in the middle of it — the request waits in its queue until the comparison ends. The checks of (e') are the machinery that stops the comparison the moment it yields; for them to fire, the comparison has to **yield** (to let the worker's other messages in), and that means the comparers become asynchronous (the alignment, the text comparer, the tables, the pages and the document view), which touches 77 call sites in the tests alone. **The owner decides whether that change is made**; it is not made here.
  - (e''') **After a Cancel the screen is free at once** (the owner's decision of 2026-11-19). The wait ends at once, the files that were kept stay, and the switches still work. **The comparison already running in the worker ends on its own** (up to about 10 s on a 300-page file), **because the worker does one job at a time**. The owner accepted this on 2026-11-19: **the worker is not restarted and the comparers are not rewritten.** The numbers are in `review-shots/s10-d1.md`, section 5a.
  - (f) **The flaky picture views test** (`apps/web/src/Result.test.tsx`, "the labels stay clear at every zoom") no longer looks at the same zoom twice: the eight steps in, the fit and the four steps below it are the same views as the eight steps in and the twelve steps down were (a step out undoes the step in), so the repeated work is gone and **every zoom is still looked at** (the test now says so: it reads the zoom of the picture at every step and says that there are thirteen different views). Over five runs: **13.3 to 17.3 s → 8.6 to 9.6 s** (the load was 0.83 to 5.77; the 60 s limit is not raised and no test is skipped).
  - (g) **The stress suite measures a PDF case warm** (the owner's decision of 2026-11-18, the fix of `review-shots/s10-c4.md` OPEN FOR THE OWNER 1): the browser mode compares the small valid PDF pair (`pdf-01`) first, in the same page, and takes the base after it, so what the case costs is the file's own cost and not the PDF machinery's first time (about 75 MiB, whatever the file). The case that failed before, `pdf-flip-x170.pdf` (the same bytes: SHA-256 `ac15f845…`), is now **ok**: 1.4 s, peak 187 MiB against a base of 165 MiB, inside the line of a refusal (base + 60 MiB). No line and no limit moved, and nothing else in the suite changed.
  - (h) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and the 158 pairs of `scored.json` are still at 0 missed changes and 0 false alarms. **The tests**: `packages/engine/src/compare/recompare.test.ts` (the hidden counts and the cards of every combination of switches on every pair that uses a switch are what the definition gives; a comparison again that is stopped ends at once and the next one works), `packages/engine/src/compare/align.test.ts` (the alignment stops at the next row and gives the same matches as the plain version), `packages/engine/src/worker/recompare.test.ts` (a Cancel stops the work, a newer comparison again stops the older work, and the switches still work after both), and the browser check `tools/browser-checks/switches.mjs` (172 checks, 0 failed).
  - (h') **The shortcut is proved on every pair** (the owner's request of 2026-11-19): `scripts/check-switch-shortcut.mjs` (a hand-run check, not part of the hook) goes through **every pair of the answer key that is text, Markdown, Word or PDF** (78 of them) and **every combination of the switches** (all sixteen), and says that the hidden counts and the cards of the comparison again are **exactly** what the definition gives (a fresh comparison with that one switch off, less the cards shown, never below 0). The result: **78 pairs, 1,248 combinations, 0 differences** (the raw output is `review-shots/s10-d1-shortcut-proof.txt`). The pairs that wait for the reading limit (`md-06`, `md-07`, scored by `npm run eval:slow`) are left out and the script says so; the pairs that are refused keep no files, so there is no comparison again to check.
  - (i) **The measure tool** (`tools/browser-checks/speed-measure.mjs`) and the pairs it uses (`tools/browser-checks/make-speed-pairs.ts`, which builds the 300-page Word and PDF pairs on demand; they are too big for the repository).

- **191. The speed of the picture engine (Stage 10 Part D2, 2026-11-19).**
  - (a) **What was changed.** Six changes in the picture engine, each of them the same arithmetic as before, so every picture gives the same areas, the same cards, the same counts and the same order: **the grouping of the changed areas merges with smaller cells and skips the blobs that are already one area** (`group.ts`: the cells are as small as the merge distance instead of four times it, and a blob that is already in the same area as another is not compared with it again); **the JPEG's difference map looks the alpha up instead of dividing it** and does not work out the block's edges again for every pixel (`measure.ts`, `chromaBlockMap`); **the alpha is looked up in a table** (`model/level.ts`, `OVER_255`) everywhere the picture engine reads it (`measure.ts`, `match.ts`, `align.ts`) — the table holds the very numbers `level / 255` gives; **the colour conversion of a picture with a profile writes through a plain byte view and does its three channels without a function call** (`readers/raster/icc.ts`); **the pixels of a decoded picture are written through a plain byte view** (`readers/raster/convert.ts`); **the checksum of a PNG's zlib stream is computed while the stream is unpacked**, when the data is still in the cache, and not in a second pass over it (`readers/png/read.ts`).
  - (b) **The results are the same.** `scripts/check-picture-identical.mjs` (a hand-run check, not part of the hook) compares the engine of this checkout with the engine of a worktree of master (`git worktree add /tmp/dd-master master`) on **every picture pair of the answer key and of the tool's pairs** (50 of them) **at every slider position the checks use** (every fifth step of the whole range, 21 positions, plus the default): **50 pairs, 22 positions each, 974 comparisons, 0 differences**. The cards and the areas are deep-equal, not only the counts.
  - (c) **How the numbers were measured.** The machine's speed changes by a factor of two between sessions, so the before and the after are measured **in one process**: the old engine (from the worktree) and the new one, the same pair, the order changing every round, the median of the rounds (`scripts/measure-picture-ab.mjs`). The site's numbers are measured the same way: the built site of master and the built site of this branch, in turn (`tools/browser-checks/speed-measure.mjs --pictures`). The load is written next to every number in `review-shots/s10-d2.md`.
  - (d) **The 50 megapixel PNG (the target: a 50 MP pair under 12 s, the Stage 5 plan's 3.13).** **MISSED.** In Node the reading of the two files of `img-22` is **19,311 ms → 18,168 ms** (the A/B, five rounds, the load 0.99) and the comparison **4,691 ms → 3,550 ms**; on the built site the first comparison is **28.4, 24.0 and 27.4 s → 25.9, 28.1 and 18.3 s**. The profile says where the time goes: **the reduction of the picture to 50 megapixels is about half of the reading** (about 7 s for the two files of 50.8 MP), the unpacking of the PNG's zlib stream about 2.3 s, `fast-png`'s own work about 2.2 s, the samples to RGBA about 1.8 s and the checksum about 0.65 s. **The reduction is ours and is the largest single cost**, but a faster one that gives the same pixels was not found (the arithmetic of the box filter is exact, in whole numbers, and every change of it changes a pixel).
  - (e) **The alignment (the target: 0.5 s for a 12 MP pair).** **MISSED.** In Node the alignment of a 12 MP pair is **1,029 ms → 1,058 ms** (the A/B, seven rounds, the load 0.74): the changes do not touch it. The profile: **the smoothing of the copies for the refinement 617 ms, the brightness copies 467 ms, the edge points 190 ms**, the rest about 250 ms. The copies are smoothed once per candidate move, and the plan's own note (Stage 5 Part D) says that sharing one pyramid between the candidates showed no clear gain against the machine's noise.
  - (f) **The 12 MP pair from the file drop to the result (the target: under 3 s).** **MISSED.** On the built site the first comparison is **4.0, 4.6 and 3.6 s → 4.8, 5.1 and 4.1 s** (the load 0.72): the engine's share is smaller (the comparison in Node **1,914 ms → 1,782 ms**, the A/B, seven rounds), but the site also draws the two pictures and the result, and that part is not the engine's.
  - (g) **`img-22`, the 50 MP pair (the target: under 12 s).** **MISSED.** On the built site the first comparison is **28.4, 24.0 and 27.4 s → 25.9, 28.1 and 18.3 s** (the median 27.4 s → 25.9 s), and the renderer's peak is 1374 to 1387 MiB → 1376 to 1577 MiB. In Node `npm run eval:slow` scores the pair in **22.0 s** (the ROADMAP's 33.1 s on 2026-10-24). The reading of the two PNGs is most of it, and the reading is the reduction and the PNG's own unpacking (d).
  - (h) **The slider's floor of 0.05.** The target in the files is the **regroup budget of 0.3 s** (the Stage 5 plan's 3.13); **how far below 0.05 the slider should go is not in any file** ("no target in the files"), so the floor is **not changed** here: that is the owner's decision (decision 113 and 115 name the range). The regroup is quicker now where it was slowest: for a noisy photograph (`img-real-01`, 9 MP) the regroup at 0.02 is **2,527 to 2,567 ms → 1,564 to 2,631 ms** and at 0.01 **7,168 to 9,404 ms → 5,440 to 6,554 ms** (the A/B, the load 0.66), and on the built site the slider's round trip is 0.04 to 0.20 s for a 12 MP pair and 0.53 to 1.28 s for the 50 MP pair.
  - (i) **Decision 124's area average and sharpness matching** (the added time was +0.24 to +2.5 s a pair; the files name no number, only "make the copy and the blur faster (or skip the blur where no pixel differs) and the ceiling can rise"). **NOT CHANGED.** The frame's own cost is measured: **441 ms → 461 ms** (`img-26`), **127 ms → 140 ms** (`img-27`) and **722 ms → 724 ms** (`img-28`) (the A/B, five rounds, the load 0.48). The cost is the copy of the new picture into the old frame and the blur of the sharper side; neither was made faster in this part.
  - (j) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and the 158 pairs of `scored.json` are still at 0 missed changes and 0 false alarms; `npm run eval:slow` passes (3 pairs, 0 / 0).
  - (k) **The owner's decision of 2026-11-19: the picture times are accepted as measured.** A **12 MP pair** takes **about 4 to 5 s** on the site (the target was under 3 s) and a **50 MP pair** takes **about 18 to 28 s** (the target was under 12 s). **No new decoder is built in V1**: the picture is decoded by the browser's own decoder and the PNG's own unpacking, and nothing else is tried. **The times are checked again in the Stage 11 phone test** (the plan's section 8.2), where a 12 MP photo pair is timed by hand on a phone against the target of 3 s. The times of this decision are the ones of (d) to (i) above, measured on the built site in Chromium with the load written next to every number (`review-shots/s10-d2.md`).

- **192. The memory (Stage 10 Part E, plan decision 6, 2026-11-19).**
  - (a) **The memory after a Cancel, with the forced collection and without it.** The check `tools/browser-checks/pdf-pages.mjs` measures it (the 300-page text pair of `make-pdfs.ts`): the renderer's memory before the read, at the peak, 3 s after the Cancel and 15 s after it, **and now the same reading again after the garbage is collected** (Chromium is started with `--js-flags=--expose-gc` and `gc()` is called in the page and in every worker that is still alive before each reading). **The bound is the one of the check, unchanged: `base + max(60, 0.2 x (peak - base))`, 161 to 162 MB on this pair.** The numbers (five runs each, the load 0.39 to 0.51 with the collection and 0.75 to 1.09 without):

    | | the base | the peak | 3 s after | 15 s after | the bound |
    | --- | --- | --- | --- | --- | --- |
    | **with** the forced collection | 101 to 102 MB | 310 to 328 MB | 184 to 187 MB | **151 to 164 MB** (the raw reading 184 to 187 MB) | 161 to 162 MB |
    | **without** it | 101 to 102 MB | 307 to 324 MB | 184 to 189 MB | **184 to 190 MB** | 161 to 162 MB |

    **The forced collection is what tells the two apart: the memory the browser has not collected yet is about 25 MB, and the rest of the difference from the bound is gone.** Without it the reading is over the bound in every run (by 22 to 28 MB); with it, the reading is inside the bound in most runs (one run of five was 3 MB over it). **The bound was not lowered, and the check's line is judged on the forced reading** (plan decision 6 (1)).
  - (b) **What holds the memory.** The probe `tools/browser-checks/memory-probe.mjs` (a hand-run tool) answers it: after the Cancel, **the page's own heap holds nothing** (a heap snapshot of the page: 0 MB of objects, the biggest by name 93 kB), **every worker is gone** (only the page can be asked to collect), and **Chromium's own purge of the JavaScript memory changes nothing** (`Memory.forciblyPurgeJavaScriptMemory`: 630 MB before and after). **The memory is the renderer's own, and it comes back by itself**: on the 300-page text pair it is 181 MB at 15 s and **121 MB at 30 s** (the base is 101 MB), and the whole of it goes away when the page is closed (0 MB). **There is no holder in DiffDoc's code to fix**, and the search was fair (the heap snapshot, the purge, the time series, the workers).
  - (c) **The colour scan pair.** The pair of 2026-11-05 (300 colour pages, about 500 MiB above the starting point 15 s after a Cancel) **is refused by the site now**: a file with more than 50 scanned pages is refused before it is read (decision 161). **The biggest colour scan pair the site still reads was built for this part** (50 pages of 2480 x 3508 colour JPEG, 7.2 MB a file) and measured the same way (three runs each, the load 0.15 and 0.34): **about 520 to 545 MB above the base stays after the Cancel**, with or without the forced collection (**603 to 629 MB** with it and **621 to 644 MB** without it, 15 s after the Cancel; the base is about 101 MB). It comes back slowly (595 to 633 MB at 60 s). **The holder is the same as in (b): the renderer's own memory, not one JavaScript object** (the page's heap snapshot is empty, the purge changes nothing, and closing the page takes it all away).
  - (d) **The page does not keep a PDF pair's bytes.** The first fix the ROADMAP names for the 300-page PDF renderer: **the page let go of the bytes it read when the files were chosen** (`readChosen`, `Chosen.input.bytes`), and the comparison worker reads the files themselves, as it always did (Stage 6 Part C2). **The bytes are let go when the comparison starts** (after the front desk's checks and the "are the two files the same?" test, which are the only things that need them), so **it costs no time**. The size on screen comes from the File itself (`file.size`), not from the bytes; the two files that are the same keep their bytes, because that path sends the bytes to the worker. **When the same pair is compared again, the bytes are read again** (the files are still there), so the switches, the exports and a Cancel work as before. The measurement (a 300-page pair with a full-page picture on every page, 45.4 MB a file, so the page's copy was 90.8 MB; the built site of master and the built site of this branch, four runs each, the load 0.54 to 2.87 and 0.92 to 2.83):

    | | the peak | after the comparison | **after the forced collection** | the comparison |
    | --- | --- | --- | --- | --- |
    | before | 1179 to 1219 MiB | 857 to 859 MiB | **851 to 857 MiB** | 24.9 to 28.7 s |
    | after | 1165 to 1210 MiB | 815 to 903 MiB | **726 to 810 MiB** | 26.4 to 35.0 s |

    **The page's copy of the two files is gone: 88 MB less after the forced collection (855 MiB → 767 MiB, the median), which is the size of the two files.** **The peak does not change** (about 1190 MiB both ways, inside the run-to-run spread of ±20 MiB): the peak happens while the pages are drawn, and the browser gives the freed pages back only when the garbage is collected.
  - (e) **The 50 megapixel picture pair, measured again** (decision 182 (g); the owner's acceptance of 2026-11-16 stands). The built site, three runs (the load 1.10): the first comparison **20.4, 21.6 and 21.1 s**, the renderer's peak **1356, 1470 and 1386 MiB**, and the memory after the comparison **861 to 938 MiB**, which is **994 to 998 MiB after the forced collection** (the 988 MiB of decision 182 (g)). **The holder is the engine's two decoded pictures, which the sensitivity slider needs** (the engine keeps both so the slider can move), and nothing was changed. **Nothing is promised that is not measured.**
  - (f) **The checks.** The check `tools/browser-checks/pdf-pages.mjs` **could not run at all**: since Stage 9 Part E1 gave the app's Vite config its own entry (the app's page), the check's build of its own harness page failed. The check now builds **its own page** (the same config, the same worker, the same pdf.js files), which is a fix and not a change to what the check asks. **The check's bound is untouched.** The two hand-run tools of this part are `tools/browser-checks/memory-probe.mjs` (where the memory after a Cancel is held) and `tools/browser-checks/measure-pdf-bytes.mjs` (the page's copy of a pair's bytes). The browser check `tools/browser-checks/svg-site.mjs` **fails in its loop, not in its screenshot step**: the new pair `unsafe-36-svg-over-limit` (added by Stage 10 Part C1) is refused at the front desk, so the Compare Files button is off and the check's click times out (the site is right, the check reads the wrong place: the answer is on the home screen, not in a comparison). **The check was not changed**; the owner decides.
  - (f') **The owner's decision of 2026-11-19: the memory after a Cancel is accepted as the browser's own memory.** With the garbage collection forced the reading is **151 to 164 MB** against the **161 to 162 MB** bound (four runs of five inside it, one 3 MB over); without it, 184 to 190 MB. **The bound is not changed** (it is the check's own, `base + max(60, 0.2 x (peak - base))`), and the check's line is judged on the forced reading. **What holds the rest is not ours**: the page's own heap after the Cancel holds nothing (a heap snapshot: 0 MB of objects), every worker is gone, Chromium's own purge of the JavaScript memory changes nothing, and the renderer's memory comes back by itself (about 121 MB at 30 s, the base is 101 MB). Nothing is changed in the code because there is no holder in DiffDoc's code to change, and **nothing is promised that is not measured**.
  - (g) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and the 158 pairs of `scored.json` are still at 0 missed changes and 0 false alarms.

- **193. The cap on a drawn PDF page, the A0 pair, and the small items (Stage 10 Part E2, plan decision 11, 2026-11-19).**
  - (a) **The cap.** A PDF page drawn for the **views** and for the **picture comparison** is at most **4,000 px on its longer side** (Stage 10 Part E2, plan decision 11), the same rule the SVG drawing and the PNG export already use (`PAGE_DRAW_MAX` in `readers/pdf/draw.ts`, beside `SVG_DRAW_MAX` and the export's own limit). **The cap is the page's own scale**: the page is drawn at 150 dpi as before, and a page whose longer side would be over 4,000 px is drawn smaller (`cappedScale`, `drawCapped` in `readers/pdf/pages.ts`). The scale is the page's own, so the crop of a picture and the box of a change on the page views are at the scale the page was drawn at (`pageDrawScale` in `compare/pageImages.ts`; the page views' boxes come from it in `compare.ts`).
  - (b) **The cap does not touch the reading of a scanned page.** The OCR draws a scanned page at **300 dpi** (`OCR_DPI` in `readers/pdf/ocr.ts`; `drawGrey` in `readers/pdf/pages.ts` and in `readers/pdf/read.ts`), and that drawing is **not capped**: a scanned page is read at 300 dpi whatever its size, as before (it has its own limit: 50 scanned pages a file, decision 161). The test `readers/pdf/drawCap.test.ts` proves it: a page 2,000 points high is drawn **4,000 px high at most** for the views, and **8,334 px high at 300 dpi** for the reading.
  - (c) **The A0 pair.** A new scored pair, `pdf-a0-small-change`: one page of **A0 size (841 x 1189 mm, 2,384 x 3,370 points)** with a chart on it, and a new page whose chart has a small change: **a square of 48 points, about 2% of the page's width**. The page is drawn at **2,830 x 4,000 px** (the cap), and **the change is found**: the pair gives one **Image changed** card on Page 1. The pair is in the repository (10.8 KB and 11.4 KB) and in `scored.json`, so the hook checks it forever. **The cap was not changed for it, and the pair was not weakened.**
  - (d) **The measured effect** (the built site in Chromium, `tools/browser-checks/measure-pdf-bytes.mjs`, three runs each, the load 0.33 to 1.80):

    | | the peak | the comparison |
    | --- | --- | --- |
    | **the A0 pair, before the cap** | 546, 534, 528 MiB | 4.5, 3.7, 3.3 s |
    | **the A0 pair, with the cap** | **301, 305, 301 MiB** | **2.0, 2.6, 2.9 s** |
    | **the 300-page PDF pair, before the cap** | 1217, 1199, 1182 MiB | 26.2, 25.5, 23.4 s |
    | **the 300-page PDF pair, with the cap** | 1207, 1174, 1179 MiB | 29.0, 23.4, 25.6 s |

    **The A0 pair's peak is 227 to 245 MiB lower with the cap, and its comparison is about a second quicker. The 300-page pair does not move**: its pages are A4, so they are under the cap and are drawn as before.
  - (e) **The second press: a file that cannot be read.** The page reads a PDF pair's files again when the same pair is compared again (decision 192 (d)), so a file that was changed, moved or deleted on the disk in between cannot be read. That ends in **`MESSAGES.fileUnreadable`** on the screen, naming the file: **"DiffDoc couldn't read a file. It may have been changed or moved. Please choose it again."** (the message Stage 6 Part C2 made for the same failure, already used when a page worker cannot read a file). It is not the damaged-file message, and the page is not stuck: the Compare Files button is back, so the file can be chosen again. The test `apps/web/src/Home.test.tsx` covers it (a File whose read fails).
  - (f) **The SVG site check reads the refusal on the home screen.** A pair the front desk refuses (a file over a limit, so it is never loaded) has its answer on the home screen and its Compare Files button off. The check `tools/browser-checks/svg-site.mjs` now reads that answer instead of clicking a button that is off: it checks the answer key's exact message and that the button is off, and goes on to the next pair. **It still fails when it should**: a wrong expected message fails it, and a pair that should be compared but cannot fails it (both proved by hand, in `review-shots/s10-e2.md`). The full run: **151 ok, 0 failed**.
  - (g) **The answer key is untouched**: no existing `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and the **159 pairs** of `scored.json` (the A0 pair is the 159th) are at 0 missed changes and 0 false alarms.
  - (h) **What this decision does not settle.** **The page view does not say that the page was drawn smaller.** The plan asks for it (plan decision 11), and the SVG drawing has no such wording to copy, so no wording is written here: the owner's words are needed, and the line is proposed in `review-shots/s10-e2.md` (FOR THE OWNER). Until then, a page bigger than 4,000 px is drawn smaller and the site does not say so.

- **194. The label of a small picture area (Stage 10 Part F, plan decision 7, 2026-11-19).** Changes decisions 96 and 117 for a **small** area.
  - (a) **The plain-region rule keeps deciding for a big region.** An area whose box is **more than 2% of the compared picture** is labelled as before: the ring's colour at the slider's cut-off (decision 96, section 3.8). So an edit over clear sky or a smooth slope still reads **Area added** or **Area removed** at the Low end of the slider, which is the known limit of decision 117.
  - (b) **A small area keeps the label it has at the default sensitivity.** An area whose box is **at most 2% of the compared picture** (2% = `SMALL_AREA_SHARE` in `compare/pictures/settings.ts`, the one place the limit is written) takes its label from the **comparison at the default cut-off (0.1235, decision 112)**: the slider then decides **which pixels count as changed and which areas there are, and not what a small change is called**. The label is taken from the base area with the largest overlap (`baseKind` in `compare/pictures/group.ts`); an area that only shows at a tighter slider position (no base area touches it) keeps the label the slider's cut-off gives it.
  - (c) **Why.** At the Low end of the slider the cut-off is 0.5, so almost any side of a small area is within the cut-off of the ring's colour, and the plain-region rule reads a real edit as **Area added** or **Area removed**. The three scratch pairs of the real-world tests (G2) showed it: `people-group-retouch` (a smoothed box on a group photo) read **Area removed**, `nature-waterfall-removed` (a clone-stamped box on a waterfall) and `other-map-road` (a red road drawn on a 1906 map) read **Area added**, where the truth is **Area changed** in all three. The boxes were right; only the label was wrong. Reading the two sides' own structure at the default sensitivity, where the ring's colour is the background's colour and the cut-off is the default one, keeps the label right at every slider position.
  - (d) **The size, measured.** The size that counts as "small" is **2%**, and it was measured, not guessed. The three G2 areas are **0.10%, 0.46% and 1.54%** of their picture (the box in the compared frame: 56 x 57 of 2048 x 1536, 215 x 200 of 3801 x 2455, 482 x 228 of 2415 x 2948). The answer key's own picture areas that keep the plain-region rule's label at Low are **2.28% and up** (`img-08-shifted-with-edit`, 99 x 99 of 800 x 600), and the big smooth regions where the rule is right are larger still (the clear sky of the new pair, 500 x 300 of 1920 x 1280 = 6.1%). **2% sits between the two groups**, so the three G2 areas are small areas and the big regions are untouched.
  - (e) **The new scored pairs.** Four pairs, all from photographs cleared for the repository (`answer-key/CREDITS.md`), all scored at Low: `img-36-real-group-retouch` (a smoothed box on a group photo, **Area changed**), `img-37-real-waterfall-clone` (a clone-stamped box on a waterfall, **Area changed**), `img-38-real-map-road` (a red road drawn on a 1906 map, **Area changed**) and `img-39-real-clear-sky` (a dark patch over clear sky, **Area added**, the rule's own case). The three G2 pairs read **Area removed** and **Area added** before this decision and **Area changed** after it; the clear-sky pair reads **Area added** before and after.
  - (f) **The answer key.** No existing `expected.json` changed, the plain-text golden file is untouched, the ten accepted golden JSON files are unchanged, and the **163 pairs** of `scored.json` (the four new pairs are the 160th to the 163rd) are at 0 missed changes and 0 false alarms. `npm run eval:slow` passes.
  - (g) **What else changed, and what did not.** The change of a label at a slider position other than the default is the only difference: the areas, their boxes and their number are the same everywhere, and **no pair's result at the default sensitivity changed**. `scripts/check-picture-identical.mjs` against master: **50 pairs, 22 positions each, 974 comparisons, 52 differences**, every one of them a label of a small area at a slider position other than the default, and every one of them **toward the answer key's own label** (for example `img-31-real-table` read Area added at 13 positions and reads Area changed, which is what the pair expects). The differences are listed in `review-shots/s10-f1.md`. **The plain-region rule is not changed for a big region**, so the known limit of decision 117 stands.
  - (h) **The owner's decision of 2026-11-20: this rule is approved.** A small area (its box at most **2%** of the compared picture) keeps the label it has at the default sensitivity, and a big area keeps the plain-region rule at the slider's cut-off. **The limit stays at 2%**, and the big recoloured rectangles of `img-01`, `img-08`, `img-18` and `img-22` that read **Area removed** at the Low end of the slider **stay as they are** (decision 195 (b) holds the whole of it).

- **195. Stage 10 is done (2026-11-20).**
  - (a) **The parts of the stage, one line each, with the decision that holds it.** **B** the
    privacy proof (decision 186); **C** the safety suite (decisions 187, 188 and 189); **D** the
    speed (decisions 190 and 191); **E** the memory (decisions 192 and 193); **F** the labels at
    Low, the Known limits, the wording and the docs (decisions 194 and 195). There was no Part A:
    the stage had five parts, B to F (`docs/STAGE10_PLAN.md`, plan decision 8). **The optional
    server helper was not built in V1** (plan decision 2), and the engine's other accuracy misses
    stay as the Known limits of (d).
  - (b) **The owner's decision of 2026-11-20: the rule of decision 194 is approved.** A small
    area (its box at most **2%** of the compared picture) **keeps the label it has at the default
    sensitivity**, and a big area **keeps the plain-region rule** at the slider's cut-off. **The
    limit stays at 2%**: the big recoloured rectangles of `img-01`, `img-08`, `img-18` and
    `img-22` (2.28% to 7.8% of their pictures) that read **Area removed** at the Low end of the
    slider **stay as they are**, and the answer key expects that. Raising the limit above 7.8%
    would fix those four and would take the rule's own case (the clear sky, which reads Area added)
    with it.
  - (c) **A page drawn smaller than its full size says so** (plan decision 11, and the wording the
    owner approved; the proposal is in `review-shots/s10-e2.md`, section 9, item 1):
    **`MESSAGES.pageDrawnSmaller`**, "This page was drawn smaller, so very small changes may not
    show." The **engine** says which page was drawn smaller: the drawing of a page carries it
    (`DrawnPage.smaller` in `readers/pdf/pages.ts`, and `oldSmaller` and `newSmaller` in the
    `draw` answer of the worker protocol), so the page never works it out for itself. The **page
    view** shows the line **under the page**, in the same quiet style as the other quiet lines
    (`MESSAGES.pagesWaiting`), in all five page views. **Only a page the 4,000 px cap made smaller
    says it**; a page that fits says nothing. The reading of a scanned page is not touched (it
    draws at 300 dpi, decision 193 (b)).
  - (d) **The nine new Known limits lines** (plan decisions 9, 10 and 12, and the owner's answer of
    2026-11-17 to the sixth question of `review-shots/s10-c0.md`). They are one short line each,
    in plain words, **no line written twice**, and **every number comes from `LIMITS`** (locked
    decision 5), so raising a limit changes the line with it. The nine lines, as they show:

    > A picture that was saved again can show areas that did not really change, for example where text was drawn again or a plain colour was saved in a new way.
    > A small real change in a picture can be missed. Move the sensitivity slider to find it.
    > When a picture was moved and is a different sharpness, the result can show many small areas instead of the change.
    > DiffDoc does not show where the lines and pages fall in a Word file.
    > Files over the limits are not compared: a file up to 50 MB, a PDF or Word file up to 300 pages, a picture up to 50 megapixels, text up to 10 MB and SVG up to 10 MB.
    > Markdown files are compared up to 1 MB.
    > Reading a scanned page on a phone is slow, and a scan of many pages can take a long time.
    > Text files are read as UTF-8; in a file saved in another encoding, some letters may show as �.
    > Sizes use 1 KB = 1,000 bytes, as macOS, Android and iPhone do. Windows counts 1 KB as 1,024 bytes, so it shows a slightly smaller number for the same file.

    The list is now **23 lines** (the 14 of the reading of scanned pages, decision 163, and these
    nine). The Word layout line is written **once** (plan decision 12). The last line is the
    owner's own wording (plan decision 9), and the UTF-8 line is the owner's own wording too.
  - (e) **The two SPEC lines of `docs/STAGE10_PLAN.md` section 8.1 are reworded, as the owner
    approved.** **Section 7's paragraph** now reads: "**MB means 1,000,000 bytes and KB means
    1,000 bytes** everywhere in DiffDoc, in the limits and in every message. The 50 MB limit is
    50,000,000 bytes. Windows counts 1 KB as 1,024 bytes, so a file's size there reads slightly
    smaller than it does here; the site's Known limits section says so in one line." **Decision
    164's last sentence** (the plan calls it decision 163, but the sentence is in decision 164)
    now reads: "The known limits are a list of plain lines (**23 lines** at this decision); the
    numbers in them come from `LIMITS` (locked decision 5). They are information, never a change,
    never counted and never on a result screen." **Section 8's table** has a row for the page
    drawn smaller.
  - (f) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is
    untouched, the ten accepted golden JSON files are unchanged, and the **163 pairs** of
    `scored.json` are at 0 missed changes and 0 false alarms. `npm run eval:slow` passes. The
    **tests** are `packages/engine/src/model/messages.test.ts` (the nine lines, the numbers from
    `LIMITS`, and no line written twice), `packages/engine/src/readers/pdf/drawCap.test.ts` (a page
    over the cap says it was drawn smaller, a page that fits does not) and
    `apps/web/src/PdfPageViews.test.tsx` (the quiet line under a capped page, and nothing under a
    page that fits).
  - (g) **The docs**: the ROADMAP's Stage 10 is **done**, with what it did and the owner's
    decisions; the ROADMAP's Stage 11 has **everything Stage 10 hands over** (the phone stopwatch
    test, the "How to check this yourself" text, the report's font in the launch steps, the stress
    suite before a release, and the after-Cancel memory reading); `docs/STAGE10_PLAN.md`'s state
    line says the stage is done; and `CLAUDE.md` is up to date.
  - (h) **What Stage 10 hands to Stage 11.** (1) The **phone stopwatch test** (the plan's section
    8.2): a 12 MP photo pair, a switch re-compare on a long document, a 1 MB Markdown file
    (**well under 60 s**, the reading limit of decision 188) and the reading of a scan, each timed
    twice on the owner's own phone, with the figures in the report. (2) The **"How to check this
    yourself"** text (`MESSAGES.howToCheckYourself`), final and not shown anywhere yet: Stage 11
    builds the Privacy page that shows it. (3) **`node scripts/fetch-pdf-font.mjs`** in the launch
    steps: the report's Noto Sans font is not in the repository, and a release needs it. (4) The
    **stress suite before a release** (`node tools/stress/run.mjs --mode node` and `--mode
    browser`), which is not part of `npm run check`. (5) The **after-Cancel memory reading** of
    `tools/browser-checks/pdf-pages.mjs`: the owner accepted it as the browser's own memory
    (decision 192 (f')), and **if it fails once, it is run again**; the bound is never raised.

## Stage 11 decisions

Stage 11 is the last stage of V1: test it, polish it and launch it (the ROADMAP's Stage 11). The
plan is `docs/STAGE11_PLAN.md`; the owner's answers of 2026-11-20 are its section 10. The
decisions here are written as the parts are built: Part A's is 196.

- **196. The baseline and the release checklist (Stage 11 Part A, 2026-11-21).**
  - (a) **The release checklist** (`docs/RELEASE_CHECKLIST.md`, new): every command a release of
    DiffDoc needs, in the order it needs them, with what each one must say to pass. **Every
    command in it exists in the repository today** (each one was checked before it was written
    down): `npm run check`, `npm run eval:slow`, `node scripts/fetch-pdf-font.mjs`, `node
    scripts/fetch-ocr-model.mjs`, `npm run build`, `node scripts/check-release.mjs`, the eighteen
    browser checks, the stress suite in both modes, the after-Cancel memory reading, and the
    owner's phone test. It is run **by hand, one command at a time, on an idle machine, with the
    load written next to every number** (the lesson of decision 191 (e)). **A command that fails
    is written down as it failed**; no bound is raised, no wait is lengthened and no check is
    skipped.
  - (b) **The release check** (`scripts/check-release.mjs`, new): the built site must hold the
    report's font, the reading model and **both licences beside them**:
    `dist/fonts/NotoSans-Regular.ttf`, `dist/fonts/OFL-NotoSans.txt`,
    `dist/tesseract/eng.traineddata.gz` and `dist/tesseract/LICENSE.tessdata`. The check **FAILS
    (exit 1)** with a plain message naming what is missing and **printing the four paths it
    looked for**; it also fails when a file is empty or is not the bytes the fetch scripts
    checked (the SHA-256 is the fetch script's own, so the check cannot drift from it). The build
    itself only **warns** when a fetched file is missing, so this check is the gate that keeps a
    site without them from being deployed (the owner's decision of 2026-11-20, plan section 10
    item 2). **It is run by hand and by the deploy build (Part H), and it is not in `npm run
    check`**: a developer's local build may still only warn.
  - (c) **The baseline of the day, with its key numbers** (the whole table is in
    `review-shots/s11-a.md`). `npm run check`: **163 pairs, 0 missed changes, 0 false alarms**
    (4 min 59 s). `npm run eval:slow`: **3 slow pairs, 0 / 0** (2 min 21 s). The stress suite:
    **168 cases, 0 FAIL** in Node mode (5 min 27 s) and **56 cases, 0 FAIL** in browser mode
    (1 min 57 s), the seed **20261118** printed with both. The browser checks that passed:
    `safety` (41 pairs, all `OK`), `privacy` (**130 checks**, the cold offline proof 45 of 45 steps
    in the clear message), `svg-site` (**151 ok, 0 failed**), `ocr-site`, `walk` (**450 checks**),
    `switches`, `page-views`, `picture-drag`, `slider-focus`, `csp-header`, `markdown-limit`,
    `svg-drawing`, `decoders`, and the exports check (**7,046 checks, all passed**, about an hour).
  - (d) **The four checks that failed, written down and not fixed** (FOR THE OWNER in the
    report). `filters.mjs` (4 lines), `word-pictures.mjs` (1 line) and `word-layout.mjs` (1 line):
    the checks expect a result to have the tabs of Stage 8 Part E, and the site shows the **Text
    View** tab as well (Stage 8 Part F). `text-view-search.mjs`: the check crashed with a
    `TimeoutError` at its line 145, clicking a change in the list that it found but that was
    **not visible**. `pdf-pages.mjs`, **twice**
    (the owner's rule: run again when it fails once): the renderer's memory at 15 s after a Cancel
    was **184 to 189 MB** against the bound of **161 to 162 MB**, and **three of the six readings**
    were over it (in the two runs of the check); **with the forced collection it was 155 to 171
    MB**, and the same three readings were over it (166, 164 and 171 MB). **No bound was raised,
    no check was skipped and no code was changed.** (Corrected 2026-11-21: this line said before
    that the forced numbers were "155 to 159 MB, inside the bound in every run", which the
    readings in `review-shots/s11-a.md` section 5.5 do not say.)
  - (e) **The exports check's hang rate on `md-03-bold-added`**, measured for Part D's brief: **0
    hung in 20 runs** (10 on master, 10 on this branch; the same code both times), each run
    **746 to 760 s** and **452 checks, all passed**. The measurement's own outer limit was 1,200 s
    (a healthy run of this pair takes about 750 s); **no assertion of the check was changed**. The
    hang of Stage 10 Part F2 did not happen in these runs: the check's own wait for the picture
    pane is 60 s and it goes on after it (`tools/browser-checks/exports.mjs:487`), so a document
    result that never has a picture pane costs 60 s and no more. **The rate is a number, not a
    proof that the hang is gone.**
  - (f) **What this part did not touch**: no `expected.json` changed, the plain-text golden file
    and the ten accepted golden JSON files are unchanged, the **163 pairs** are at 0 / 0, and **no
    line of the site's code changed** (`apps/web/src`, `packages/engine/src`, `apps/web/csp.ts`,
    `apps/web/public/_headers`, `apps/web/vite.config.ts` and `apps/web/src/export/golden` are
    as they were on master). The report is `review-shots/s11-a.md`.
- **197. The repaired checks, and the reading at 30 s (Stage 11 Part D, 2026-11-21).**
  - (a) **The scope of the part, changed by the owner (2026-11-21).** The exports check **did not
    come back**: **0 hung in 20 runs** (decision 196 (e)), so Part D is **not** the exports check
    that hangs any more. It is **the four checks of the baseline that failed** (decision 196 (d)),
    with the owner's rule for each: a stale expectation is brought up to date with the SPEC, a
    fault in the site is fixed in the site, and a fault in a check is **written down and left for
    the owner**.
  - (b) **The three stale tab expectations, brought up to date with decision 176 (a).** The tab
    row of a document result is decided by decision 176 (a): "TXT, MD and Word: **Side by Side,
    Redline, Text View, Raw Changes**. PDF: **Side by Side, Redline, Text View, Raw Changes,
    Pages, Overlay, Slider, Fade, Flicker**, five to a row (three on a phone)". The three checks
    expected the tabs of Stage 8 Part E, before the Text View (decision 175 (a) and decision 176):
    `tools/browser-checks/filters.mjs:209` (the PDF of `pdf-33`),
    `tools/browser-checks/word-pictures.mjs:184` and
    `tools/browser-checks/word-layout.mjs:84` (the Word result). **Only the expected tab list was
    changed**; **no assertion was removed, no wait was lengthened and no check was skipped**, and
    the number of checks each runs is the same. The three checks, run whole: **`filters.mjs` 194
    ok and 0 failed, `word-layout.mjs` 16 ok and 0 failed, `word-pictures.mjs` 31 ok and 0
    failed**. The decision is quoted in a comment next to each expectation.
  - (c) **VIEW-14 and the tab lines of decisions 121 and 148, brought up to date with decision
    176 (a)** (the owner's approval of 2026-11-21). **Nothing else in them changed.** The row
    reads now: "VIEW-14 | The picture views are offered only where a picture of the content
    exists: images, SVG and PDF pages. Word, text and Markdown get the document views only: **Side
    by Side, Redline, Text View and Raw Changes (updated 2026-11-21 to match decision 176 (a))**";
    decision 121 reads now: "A picture result offers the Side by Side tab only. **Documents keep
    the document views: Side by Side, Redline, Text View and Raw Changes (updated 2026-11-21 to
    match decision 176 (a))**"; and decision 148 (a) reads now: "Word, TXT and Markdown **keep
    the document views only (VIEW-14; updated 2026-11-21 to match decision 176 (a): Side by Side,
    Redline, Text View and Raw Changes)**". **The meaning of VIEW-14 is unchanged**: the picture
    views are for pictures only.
  - (d) **The search check (`tools/browser-checks/text-view-search.mjs`): the site is right, and
    the check is fixed** (the owner's approval of 2026-11-21). The check crashed with a
    `TimeoutError` at its line 145, clicking the second change of `text-08` in the change list.
    **The element was not visible because it is inside the group's own list, and the check had
    closed that group a moment earlier**: the group's row opens by itself when the current change
    is one of its places (decision 174 (b): "Previous, Next, N and P walk every place in the
    group, and the row opens when they reach one"), and the current change comes back when the
    search is shown again (decision 178), so the row was already open when the check clicked it,
    and a click on an open row closes it (decision 174 (b)). The card the check then wanted to
    click was inside the closed row (`<ol hidden>`), so it had no box and could not be clicked.
    **A user can see and click that change**: the row shows it as one of the group's twelve
    places, and clicking the row opens the group and jumps to the first place. **The step is now
    this**: the row's state is waited for with the check's own 30 s wait (no longer wait is
    added); **if the row is open the place inside it is clicked at once, and only a row that is
    still closed is opened first**. **No assertion was removed and the number of checks did not go
    down**: the check, run whole, is **192 ok and 0 failed** (the same count as in Stage 8 Part F),
    on a desktop and a phone, in light and dark. **No line of the site's code changed**; the
    finding, the screenshot and the readings are in `review-shots/s11-d.md` section 3.
  - (e) **The after-Cancel reading is judged at 30 s** (the owner's decision of 2026-11-21), and
    **the bound is not changed**: `base + max(60, 0.2 x (peak - base))`. The check
    (`tools/browser-checks/pdf-pages.mjs`) now **also takes a reading at 30 s after the Cancel**,
    with the forced collection; **the 3 s and the 15 s readings are still printed**, so the way
    the memory comes back is written down. **The reason**: the renderer gives the memory back by
    itself at about 30 s (decision 192: "the renderer's memory comes back by itself (181 MB at
    15 s, 121 MB at 30 s)"). Three runs, nine readings: the **30 s readings are 120 to 122 MB**
    against bounds of **161 to 162 MB** (all nine inside the bound), while the **15 s readings
    were 185 to 191 MB** without the forced collection and **120 to 171 MB** with it, and **three
    of the nine were over the bound** (165, 171 and 163 MB). All three runs of the whole check
    ended with **75 ok and 0 failed**.
  - (f) **The false sentence of decision 196 (d) is corrected.** It said that with the forced
    collection the reading was "155 to 159 MB, inside the bound in every run". **The lines of the
    baseline say 157, 166, 155, 159, 164 and 171 MB**, so **three of the six readings were over
    the bound** (166, 164 and 171 MB). The sentence is corrected in decision 196 (d), in
    `review-shots/s11-a.md` section 5.5, in the plan's state line and in CLAUDE.md.
  - (g) **The release checklist** (`docs/RELEASE_CHECKLIST.md`): the after-Cancel reading is
    **judged at 30 s** and **is run again if it fails once**; **the exports check takes about an
    hour** (7,046 checks in 53 minutes on 2026-11-21) and is given a longer command limit; **the
    stress suite's browser mode needs `PLAYWRIGHT`** (step 0) and fails at once without it. **The
    one open item of the first run of this part is closed**: the search check passes now (192 ok
    and 0 failed), so it is no longer named as an open item.
  - (h) **What this part did not touch**: **no `expected.json` changed**, the plain-text golden
    file and the ten accepted golden JSON files are unchanged, the **163 scored pairs are at 0 /
    0**, and **no line of the site's code changed** (`apps/web/src` and `packages/engine/src` are
    as they were on master). The report is `review-shots/s11-d.md`.
- **198. The Known limits in four groups, and the one limits line (Stage 11 Part B, 2026-11-21).**
  - (a) **The Known limits are four groups** (the owner's answer of 2026-11-20, plan section 10
    item 8: **Option A**). The lines of decision 195 (d) are drawn under four short headings,
    each one a native `<details>`/`<summary>`, **closed by default**: **Scanned pages** (15
    lines), **Pictures** (3), **Files and sizes** (3) and **Word** (1). The shape is in the
    shared language: `MESSAGES.knownLimitGroups` is a list of `{ heading, lines }`, and
    `MESSAGES.knownLimits` is **derived** from it, so the two can never disagree. **No line is
    lost and none is written twice**: 22 lines, each one in exactly one group, and every number
    still comes from `LIMITS` (locked decision 5), so raising a limit changes the line with it.
    The test raises every limit the lines hold and says that the lines change with them.
  - (b) **The one limits line** (the owner's answer of 2026-11-20, plan section 10 item 8: the
    proposal of the plan's section 7). It reads, word for word:
    > **Files over the limits are not compared: any file up to 50 MB, a PDF or Word file up to 300
    > pages, a picture up to 50 megapixels, a plain text file up to 10 MB and an SVG file up to
    > 10 MB. Markdown files are compared up to 1 MB.**
    One bullet of two sentences: the owner's own Markdown sentence is kept word for word, and the
    separate "Markdown files are compared up to 1 MB." line is gone (it is the second sentence of
    this one), so the section has **22 lines** and not 23.
  - (c) **The 120 megapixel message** (the owner's answer of 2026-11-20, plan section 10 item 6:
    the message is approved). A picture over the ceiling is refused with **"This picture is X
    megapixels. DiffDoc opens pictures up to 120 megapixels."** (X from the file, rounded the way
    the size messages round: whole megapixels, and one decimal rounded up when the whole number
    would not show that the picture is over the ceiling; and 120 from
    `LIMITS.imageCeilingMegapixels`, never typed) and **not** with the unsafe message, which
    blames the user's own photo. **A picture that is damaged keeps the damaged message, and a
    picture that is hostile (a zip bomb, an entity bomb, a deep nesting) keeps the unsafe
    message, exactly as before.** The change is in `MESSAGES.pictureTooLarge`
    (`packages/engine/src/model/messages.ts`), `pictureTooLarge` in
    `packages/engine/src/readers/refusal.ts` and `checkCeiling` in
    `packages/engine/src/readers/raster/size.ts`, and it is in the site.
    **The three answer-key pairs that expected the unsafe message for a picture over the
    ceiling** (`unsafe-08-pixel-bomb`, `unsafe-29-jpg-pixel-bomb` and `unsafe-32-webp-pixel-bomb`,
    each a small file whose header claims 20000 x 20000 pixels, 400 megapixels) **now expect the
    new message**: **the owner's decision of 2026-11-21 pre-approves changing the message of these
    three pairs and nothing else in them**, and the answer key's generator
    (`tools/answer-key/generate.py`, `msg_picture_too_large`) writes the same message, so the
    files and the generator agree. Each pair is still **a refusal of the new file**, with the
    same notes and the same decisions. `npm run eval`: **163 pairs, 0 missed changes, 0 false
    alarms**. The browser safety check: **41 pairs, all OK**, and the three pixel bombs show the
    new message on the screen (`tools/browser-checks/safety.mjs`).
  - (d) **What this part did**: `packages/engine/src/model/messages.ts` (the groups, the one
    limits line, the 120 MP message), `packages/engine/src/model/messages.test.ts` (the four
    groups, the 22 lines, no line twice, every number from `LIMITS`),
    `packages/engine/src/readers/refusal.ts` and `packages/engine/src/readers/raster/size.ts`
    (the 120 MP refusal) with `packages/engine/src/readers/raster/size.test.ts` (over the
    ceiling, the new message; exactly 120 MP, no change; a damaged picture, the damaged message)
    and the five engine tests that said the ceiling was refused as unsafe
    (`compare/docImages.test.ts`, `compare/images.test.ts`, `readers/png/read.test.ts`,
    `readers/jpg/read.test.ts` and `readers/webp/read.test.ts`),
    `apps/web/src/Home.tsx` (the four headings, each one a `<details>`, closed by default,
    keyboard-usable), `apps/web/src/Home.test.tsx`, `apps/web/src/styles.css`, the SPEC (this
    decision, section 7's ceiling row, section 8's message table, and decisions 94 and 149 (i)),
    the ROADMAP, the plan, CLAUDE.md and the report. **The only `expected.json` that changed are
    the three the owner pre-approved**, and in them **only the message**; the plain-text golden
    file and the ten accepted golden JSON files are unchanged, and the **163 scored pairs are at
    0 / 0**. The **decoders check** now expects the answer key's exact message for a refused file
    (`tools/browser-checks/decoders.mjs`), where it had expected the labels "unsafe" or
    "damaged": that is stronger, and it passes.
  - (e) **The section on the page.** The closed section is **239 px** on a desktop of 1400 px and
    **239 px** on a phone of 390 px (it was **1,417 px** and **2,151 px** before this decision);
    with **Scanned pages** open it is **753 px** on the desktop and **1,242 px** on the phone. The
    screenshots are in `review-shots/s11-b/`, and the report is `review-shots/s11-b.md`.

- **199. The About and Privacy sections (Stage 11 Part C, 2026-11-21).**
  - (a) **The two sections are sections of the home screen** (the plan's Part C: **no router and no
    new page**, they are sections like the current `#about`). The top bar's **About** link goes to
    `#about` and its **Privacy** link to `#privacy`, and **both sections exist**: before this
    decision the Privacy link went nowhere (`apps/web/src/App.tsx:102`).
  - (b) **The About section** says, in the site's own words: **what DiffDoc does** (an old file, a
    new file, **Compare Files**, and exactly what changed), **the eight formats** (PDF, Word
    (DOCX), plain text (TXT), Markdown (MD), PNG, JPG, WEBP and SVG), **what it costs** (nothing,
    no account), and then the **Known limits** of decision 198. The Known limits are **drawn from
    `MESSAGES.knownLimitGroups`**, not copied: the four headings and the **22 lines** are the ones
    of decision 198, every line is in exactly one place on the page, and **no line is written
    twice**. The heading of the section is now **"About DiffDoc"** (it was "Known limits"), and the
    Known limits are under it.
  - (c) **The Privacy section**, in this order: **the promise in plain words** ("Your files are
    not uploaded. The comparison happens in your own browser, on your own device. There is no
    account, and nothing about what you compare is tracked."), **`MESSAGES.howToCheckYourself`
    word for word** (its first showing on screen; the text of decision 186 (e) is unchanged), **the
    tools DiffDoc loads from its own site and what each is for**, each with **the licence served
    beside it**, and **one line about the internet**.
  - (d) **The tools and their licences.** Four tools and **nine licence links**, and every link is
    a real file on the built site (all nine answer **200** with their content):

    | The tool | What it is for | The licences served beside it |
    | --- | --- | --- |
    | The PDF reader | To read a PDF's pages and words. | `/pdfjs/wasm/LICENSE_PDFJS_JBIG2` (the reader's own Apache 2.0 notice), `/pdfjs/wasm/LICENSE_OPENJPEG`, `/pdfjs/wasm/LICENSE_JBIG2` |
    | The standard fonts for the PDF reader | So a PDF that has no fonts of its own looks the same everywhere. | `/pdfjs/standard_fonts/LICENSE_FOXIT`, `/pdfjs/standard_fonts/LICENSE_LIBERATION` |
    | The reading engine and its English model | To read the words on a scanned page. | `/tesseract/LICENSE.tesseract.js.md`, `/tesseract/LICENSE.tesseract.js-core`, `/tesseract/LICENSE.tessdata` |
    | The font for the PDF report | So the PDF report reads the same everywhere. | `/fonts/OFL-NotoSans.txt` |

    The files are the ones the build already served (decisions 131, 159 and 183): the PDF reader's
    files under `/pdfjs/`, the reading engine's files under `/tesseract/` and the report's font
    under `/fonts/`. **Nothing was added to the build and no served file changed.** Every link
    opens in a new tab, so the two chosen files are not lost.
  - (e) **No promise about working offline** (the owner's decision of 2026-11-17: there is no
    offline cache in V1). The section says: **"DiffDoc needs the internet to load its tools, and
    your files are still never sent anywhere."** The test says that no sentence of the page
    promises that DiffDoc works offline, or works without a connection.
  - (f) **The one developer sentence is gone.** The **Scanned pages** line of decision 163 said
    "the page workers take turns with it", which is a thing a user cannot act on. It says the same
    thing in plain words now. Before:
    > The reading runs one page at a time, so it is slower than a reading on a server would be.
    > Only one reading engine runs at a time, so the page workers take turns with it.

    After:
    > The reading runs one page at a time, so it is slower than a reading on a server would be.
    > Only one scanned page is read at a time.

    **Every other Known limits line stays as it is** (22 lines in 4 groups, decision 198).
  - (g) **The answer key is untouched**: no `expected.json` changed, the plain-text golden file is
    untouched, the ten accepted golden JSON files are unchanged, and the **163 scored pairs are at
    0 missed changes and 0 false alarms** (`npm run eval`). **No result screen changed** (decision
    164: the Known limits are information, never a change, never counted and never on a result
    screen).
  - (h) **The tests.** `apps/web/src/Home.test.tsx`: the top bar's About and Privacy links both go
    to a section that exists; the "How to check this yourself" text is shown word for word (a
    paragraph of its own); every line of `MESSAGES.knownLimits` is on the page exactly once; no
    sentence of the page promises that DiffDoc works offline; the About section says what DiffDoc
    does, the eight formats and what it costs; every licence link is a file of our own site and
    opens in a new tab. `packages/engine/src/model/messages.test.ts`: no Known limits line is in
    developer words.
  - (i) **The checks.** `npm run eval`: **163 pairs, 0 missed changes, 0 false alarms**. The
    privacy check (`tools/browser-checks/privacy.mjs`): **130 checks, all passed** (every format
    compared and exported, every request from our own origin, the self-test, and the cold offline
    proof with 45 of 45 steps ending in the clear message). The security header check
    (`tools/browser-checks/csp-header.mjs`): **35 checks, 0 failed**.
  - (j) **The sections on the page.** The **About** section is **501 px** on a desktop of 1400 px
    and **582 px** on a phone of 390 px, closed (539 px and 1,029 px with **Scanned pages** open);
    the **Privacy** section is **745 px** and **989 px**. The screenshots are in
    `review-shots/s11-c/`, and the report is `review-shots/s11-c.md`.
  - (k) **What this part did**: `packages/engine/src/model/messages.ts` (the one changed Known
    limits line, and the words of the two sections, with `LoadedTool`), 
    `packages/engine/src/model/messages.test.ts`, `apps/web/src/Home.tsx` (the two sections),
    `apps/web/src/Home.test.tsx`, `apps/web/src/styles.css`, the SPEC (this decision), the
    ROADMAP, the plan, CLAUDE.md and the report. **No file of the answer key, of the golden files,
    of the policy (`apps/web/csp.ts`, `apps/web/public/_headers`), of the build
    (`apps/web/vite.config.ts`) and no result screen changed.**

- **200. The browsers (Firefox and WebKit (not real Safari)) and the phone fixes (Stage 11 Part E,
  2026-11-21).**
  - (a) **The browsers the site is tried in.** The owner's answer of 2026-11-20 (the plan's section
    10, item 5): the owner has **no Mac and no iPhone**, so **Safari is checked only through
    Playwright's WebKit**, and **every report, every document and every table of this part calls it
    "WebKit (not real Safari)"**. **No line of the site, of the plan, of the SPEC or of a report
    says "Safari" on its own.** The phones are the owner's **two Android phones**: a **Motorola Edge
    50 Pro** (the fast one) and an older **Moto G60** (the slow one), **both timed**.
  - (b) **The `--browser` option of the browser checks.** Seven checks take
    `--browser chromium|firefox|webkit` (**chromium** is the default), the way
    `tools/browser-checks/ocr-spike.mjs` already took one: `walk.mjs`, `exports.mjs`, `switches.mjs`,
    `svg-site.mjs`, `ocr-site.mjs`, `picture-drag.mjs` and `slider-focus.mjs`. **Nothing else in
    those seven checks changed**, and the full `exports.mjs` run stays Chromium; Firefox and WebKit
    run it with `--only` and a few pairs per format.
  - (c) **The picture pane's drag starts no text selection in any browser** (the first real bug
    this part found). In **WebKit** a drag in a picture pane started a text selection that ran on
    into the text outside the pane, so dragging a picture left the change list highlighted (393
    characters selected in the measured case; the pane's own `user-select: none` was not enough,
    and WebKit honours `-webkit-user-select` but still starts the selection). The **default of the
    pointer down is prevented** in the pane (`apps/web/src/PictureView.tsx`, `ZoomPane`), and the
    pane is **focused by hand** (`focus({ preventScroll: true })`), because the default that would
    focus it is prevented too. The picture still moves by the whole distance, the pane still takes
    the focus, and the text elsewhere on the page can still be selected. **Chromium and Firefox
    are unchanged by the fix** (they never started that selection), and all three are checked
    again.
  - (c2) **The export is off while the picture on screen is from an older comparison** (the second
    real bug this part found). With an **SVG result**, the files are compared again (a switch is
    turned on). The drawing is made in a `useEffect`, so the render that comes with the new result
    still holds the **old** picture, and the export's off-state (decision 2: "an export made before
    the drawings are ready would hold no picture, so the button is off until they are") was off for
    that one render only. An export made in that moment would have named the **areas of the old
    comparison** over the **drawings of the new one**. The picture on screen and the draw it was
    made from are now **kept together** (`apps/web/src/svgViews.ts`, `useSvgPicture`), and **while
    they do not match the picture counts as being drawn**, so the export stays off until the new
    drawings are ready.
  - (d) **The iOS long-press callout** is off on the picture panes and on the pictures in them
    (`-webkit-touch-callout: none` in `apps/web/src/styles.css`), so a long press on a picture does
    not open the system callout. **This is not tested on a real iPhone**: the owner has none, and no
    Mac, so **no real Safari and no real iPhone is ever run**.
  - (e) **A phone's result page has ONE scroll** (the page's own), not a scroll box inside the
    scrolling page. Before this part, the change list on a phone was a box with its own scroll
    (`max-height: 40vh` and `overflow-y: auto`), so a **TXT result** on a phone had two scrolls.
    Under 1024 px the list is now part of the page (`max-height: none; overflow-y: visible`), as it
    already was for a picture result (decision 125 (d)). **The desktop is unchanged**: the list
    keeps its own scroll box there (decision 21). The check line is in `walk.mjs`:
    **"the page has one scroll, not a scroll box inside it"**, and it runs on the phone of every
    pair the walk visits.
  - (f) **The owner's phone test is written down** (`docs/PHONE_TEST.md`): which page to open (the
    built site on the owner's own computer, reached from the phone on the same Wi-Fi, with the exact
    command and how to find the computer's address; **or Part H's preview link** when the phone
    cannot reach the computer), which files to use (each named, and how to build the two that are
    made on demand), what to tap, **what to time with a stopwatch** (the 12 MP photo pair, the 1 MB
    Markdown file, the scanned PDF page and the export), **each item twice on each phone**, and a
    **blank table to fill in** for each phone, with the browser and its version written down.
    **Nothing is measured on the phones by the developers.**
  - (g) **What the runs in Firefox and WebKit showed, and what was written down.** Every difference
    is in `review-shots/s11-e.md`, line for line. **Two differences are the check's own doing, not
    the site's**, and both are written down as such: (i) **Playwright's own screenshot helper**
    inserts an inline `<style>` element into the page before a screenshot, and **WebKit** reports it
    against the site's policy (`style-src-elem inline`) while **Chromium and Firefox do not**;
    the site's own code never inserts a style element, and the page has **no policy violation and
    no console error** before any screenshot (measured). (ii) **Firefox asks every page for a
    favicon**, and the **HTML export's own strict policy** (`img-src data:`) blocks it, so the
    export's check line reports a policy violation and a console error in Firefox; the exported file
    itself makes **no request** and runs nothing (the request is Firefox's, and it is refused
    before it leaves). **Neither is a site bug**, and neither is hidden.
  - (h) **The site is unchanged where it did not have to change**: the answer key, the golden
    files, the policy (`apps/web/csp.ts`, `apps/web/public/_headers`), the build
    (`apps/web/vite.config.ts`) and the **result screens** are as they were. The site's changes are
    the picture pane's pointer down (`apps/web/src/PictureView.tsx`), the SVG drawing's own draw
    (`apps/web/src/svgViews.ts`), the two CSS rules (`apps/web/src/styles.css`), and the checks'
    `--browser` option.

- **201. The keyboard, the screen reader and the colours (Stage 11 Part F, 2026-11-22).**
  - (a) **The keyboard walk** (`tools/browser-checks/keyboard.mjs`, with
    `--browser chromium|firefox|webkit`): the built site is walked with **Tab and Shift+Tab only**,
    on the **home screen** and on **three result screens** (a document, a picture and an SVG pair),
    **plus the export menu open**, on a **desktop (1400 px)** and on a **phone (390 px)**. For
    **every stop** the walk prints the element's **role** and its **name**, and whether its **focus
    ring is visible**. The ring is **measured, not assumed**: the outline and the box-shadow of the
    element, of its ancestors, of its children and of its siblings are read before the walk and
    again at the stop, and only a ring **the focus itself brought** counts (a card's own shadow is
    not a focus ring). It fails on **a control that Tab never reaches**, **a focus that goes to
    something hidden**, **a stop with no visible ring** and **a focus trap**. The run is
    **70 checks in each of the three browsers, all passed**. The three browsers end the walk in
    different ways, and both are written down: **Chromium** takes the focus out of the page when
    it runs past the last control, and **Firefox** keeps it on the last control; **Firefox also
    makes a scrollable box focusable** (a stop the site's own list does not hold, and it is allowed
    for, because the browser does it, not the site).
  - (b) **The names and the colours** (`tools/browser-checks/a11y.mjs`, with
    `--browser chromium|firefox|webkit`): **axe-core 4.14.1** (a **development dependency** of the
    repository, **never part of the built site**) runs on the same screens, in the **light colour
    scheme and in the dark one**, and **every violation is printed**: the rule, how serious it is,
    and which elements break it. **No rule is turned off.** The result: **0 violations** in all
    three browsers, on all four screens, in both colours. **Four real faults were found and fixed**:
    1. **The upload buttons' names did not hold the words on the buttons** (`label-content-name-
       mismatch`, serious). The name was "Old version: click to upload or drag and drop" and the
       words on the button were "Click to upload or drag and drop" and "Old file (previous
       version)". The name now **starts with the words that are on the button** (WCAG 2.5.3, label
       in name), and the two lines of the button are separated by a space in the text, so a screen
       reader reads "Click to upload or drag and drop Old file (previous version)" and not
       "dropOld".
    2. **A change box had a name but no role** (`aria-prohibited-attr`, serious): the box in a
       picture view is a `div` with an `aria-label`, which ARIA does not allow. The box now has
       **`role="img"`**, so a screen reader calls it "Area 1, modified".
    3. **Seven colours were under the contrast rule of 4.5:1** (`color-contrast`, serious): the
       change list's symbols, the filter buttons' symbols, the picture labels, the "New Version"
       and "Old Version" titles, the "Processed on your device" line, the licence links, the active
       tab and the SVG source view's code. The type's colour is now used for **borders, underlines
       and marks** (where a colour is the signal), and **a darker colour of the same hue** is used
       for **text on the type's tint** (`--green-text`, `--red-text`, `--yellow-text`, and the
       blues `--link`, `--primary-on-tint` and `--code`). Every pair is written down with its ratio
       in `review-shots/s11-f.md`.
    4. **WebKit (not real Safari) paints no box-shadow on a form control that has the browser's own
       look**, so the **Ignore switches, the content checkboxes and the sensitivity slider had no
       focus ring at all** there (the walk found it: 3 of 18 controls on the document screen, 1 of 22
       on the picture screen). Those controls now draw their ring with an **`outline`**, which every
       browser paints, in the same colour and width as the ring everywhere else.
  - (c) **The live regions.** Every `aria-live`, `role="status"` and `role="alert"` element of the
    site is listed in `review-shots/s11-f.md`, with **what it announces and when**. **Two of them
    fired too often, and both are fixed**: the **search's status line** changed on **every
    keypress** (the line on the screen is at once, as before, and a **live region beside it says
    the count once the typing has stopped**, after 700 ms), and the **PDF's picture progress** fired
    on **every tick** (the line on the screen keeps its exact count, and the live region beside it
    moves in **steps of about a tenth of the work**). **The other live regions fire on a user
    action** (a change is made current, a filter is turned on, an area is picked, an export is
    made, a notice appears) and are left as they are.
  - (d) **The symbol of a change in a picture** (the owner's answer of 2026-11-20, the plan's
    section 10, item 4). **Every change box now carries the symbol of its type** — "**+**" (added),
    "**−**" (removed), "**~**" (modified), the ones the summary counts use — **drawn inside the
    box**, in the box's own colour on the type's tint, in a badge that is **at most 14 screen
    pixels** and **never bigger than the box**, so it covers **no more of the picture than the box
    already marks**. The **number** of the change stays beside the box, as it was. The badge's
    contrast is **measured** (6.3:1, 7.1:1 and 6.1:1 in the light colour scheme; 7.9:1, 5.5:1 and
    8.5:1 in the dark one, every one of them over 4.5:1). The **exports carry the same symbol**:
    the **PNG export** draws it inside its box and the **HTML export** writes it into it, so the
    four exports still match the screen. The **ghost** box (the selected change's place on the
    other side) is not a change of its own and has no symbol.
  - (e) **The forced-colours mode.** With Chromium's own high contrast mode
    (`page.emulateMedia({ forcedColors: 'active' })`), **every control of the site loses its focus
    ring**: the site draws its rings with `box-shadow`, which that mode takes away. The list of
    every control that loses its ring or its border, with a screenshot of each screen, is in
    `review-shots/s11-f.md` and in `tools/browser-checks/forced-colours.mjs`. **Nothing is fixed
    here**: the ROADMAP's Stage 11 gives the forced-colours mode's rings to **Part G**, and this
    part only writes them down.
  - (f) **The owner's NVDA test** is written down (`docs/NVDA_TEST.md`): how to install **NVDA**
    (free, from **nvaccess.org**), how to start and stop it (the keys), and what to listen for on
    the **home screen**, a **result screen**, the **change list**, the **filters**, the **export
    menu**, a **scanned PDF** (the "Unsure" marks) and the **progress line**, each with "what you
    should hear" in plain words and a **box to tick**. **Nothing in it is tested by the
    developers**: the reader is **NVDA on the owner's own Windows PC**, and there is **no Mac and no
    iPhone** here, so **no other reader is used or mentioned anywhere**.
  - (g) **What this part did not touch**: **no `expected.json` changed**, the plain-text golden
    file and the ten accepted golden JSON files are **unchanged**, the **policy**
    (`apps/web/csp.ts`, `apps/web/public/_headers`), the **build** (`apps/web/vite.config.ts`) and
    the **answer key** are as they were, and the **163 scored pairs are at 0 / 0**.

- **202. The polish: the forced-colours rings, the dark mode, the one Known limits line, and the
  ROADMAP's "Later" list (Stage 11 Part G1, 2026-11-22).**
  - (a) **The exports after Part F.** The PNG and the HTML exports carry the symbol of a change
    inside its box (decision 201 (d)), and the check `tools/browser-checks/exports.mjs` was run in
    Chromium on **every picture pair** (`img-02`, `img-09`, `img-12`, `img-34`, `img-35`),
    **every SVG pair** (`svg-08`) and **the scanned PDF pair** (`pdf-09`): **2404**, **484** and
    **456** checks, **all passed**. The run found **one real fault**, which Part F had brought in:
    the badge of the symbol in the **PNG export** was at least 8 px wide, so in a box that is only a
    few pixels wide (a small edit in a big photograph) it was **bigger than the box** and it **hid
    the box's own stroke**; the box was then not a box in the export, and the check said so. The
    badge is now **never bigger than the box and never over its stroke**
    (`apps/web/src/export/pngDraw.ts`: `pngSymbolSide`), and a box too small to hold one gets **no
    badge** (the key under the pictures says the type of every change anyway). The **HTML export**
    had the same fault in the making: its badge was a fixed 14 px, so it hung over a small box; it
    is now **1.4% of the picture's width** (a container query unit, so it is the same size against
    its box in every window) and it is **written only when the box can hold it**
    (`apps/web/src/export/html.ts`: `symbolFits`). **The rule of decision 201 (d) holds in the
    exports too: the badge covers no more of the picture than the box already marks.**
  - (b) **The forced-colours mode's rings.** In Chromium's own high contrast mode
    (`page.emulateMedia({ forcedColors: 'active' })`), **every control of the site now keeps its
    focus ring**: the site draws it with an `outline` of 3 px in the system's own `Highlight`
    colour, in a `@media (forced-colors: active)` rule (`apps/web/src/styles.css`). The rule is
    `!important`, because the site's own rules set `outline: none` on the controls whose ring is a
    box-shadow. The check `tools/browser-checks/forced-colours.mjs` **now fails when a control has
    no ring** (it only listed them before), and it says so: **3 checks, all passed** (the home
    screen 19 controls, a document result 19, a picture result 23). The controls **without a border
    of their own** are still listed and are not a fault: a link has no border by design, and the
    mode paints it in the system's own colours.
  - (c) **Two faults of the check itself, found and fixed** (the check is strengthened, never
    weakened): it measured the ring of the control **by its place in a longer list**, so the control
    it measured was not always the control it named; and it counted the controls **inside a closed
    `<details>`** (the content menu), which are on no screen and cannot be focused. The menus are
    now opened before the walk, and the ring is measured on the element that is listed.
  - (d) **The keyboard walk** (`tools/browser-checks/keyboard.mjs`): **70 checks in each of the three
    browsers, all passed**. The walk now **waits for the Export Report button to be on** before it
    starts: the button is off while an SVG's drawings are made, and in Firefox and WebKit the button
    came on **during** the walk, so the walk reached a control that was not in the list it compares
    the stops with. The wait is a wait for a state, not a longer wait for anything else.
  - (e) **The names and the colours** (`tools/browser-checks/a11y.mjs`, axe-core 4.14.1):
    **32 checks in each of the three browsers, all passed, 0 violations**, in the light colour
    scheme and in the dark one.
  - (f) **The dark mode walk** (`tools/browser-checks/dark-mode.mjs`, new): **every screen of the
    site in the dark colour scheme, on a desktop (1400 px) and on a phone (390 px)**: the home
    screen (with each Known limits heading open once), the About and Privacy sections, a document
    result (Side by Side, Redline, Text View and Raw Changes), the filters, the export menu open, a
    picture result (all five picture tabs), the SVG source view and the SVG's drawings, a PDF's page
    views, a refusal and the progress line: **21 screens in each of the two sizes, 126 checks, all
    passed**, in **Chromium, Firefox and WebKit (not real Safari)**, and the same walk in the light
    colour scheme (84 checks, all passed).
  - (g) **The contrast of every text colour is measured by the check itself**, not only by axe-core:
    the colours are blended through the alpha of the backgrounds, the background of a text is the
    colour of the nearest ancestor that has one, and a text that is drawn over a picture is measured
    against the **worst pixel** of that picture in the screenshot. The rule is **4.5:1 for text and
    3:1 for large text** (24 px, or 18.7 px and bold). The walk found **one real fault**: the
    **Compare Files button** in the dark mode had **white words on the dark mode's blue**
    (#3b7bff), which is **3.84:1**. The button now uses a blue of its own (**`--primary-solid`**:
    #1463ff in the light colour scheme, **4.89:1** with white, and **#1d4ed8 in the dark one**,
    **6.41:1** with white), and the same blue is used for the **current search hit**. The dark
    mode's own `--primary` (#3b7bff) stays the blue of the site's marks and icons, where it passes
    the 3:1 rule of a border. **No other colour was under the rule**, and **no colour outside the
    site's own palette was used**.
  - (h) **The one Known limits line** (the owner's review of Part C): the Scanned pages line said
    the same thing twice ("The reading runs one page at a time, so it is slower than a reading on a
    server would be. Only one scanned page is read at a time."). It is **one sentence** now:
    > **Scanned pages are read one at a time, so reading is slower than it would be on a server.**
    **Every other Known limits line stays as it is** (22 lines in 4 groups, decision 198), and the
    test says that the line is there once and that nothing says it twice any more.
  - (i) **The ROADMAP's "Later" list.** The two items of the ROADMAP's "Wording, pictures" are **not
    in V1** (the owner's answer of 2026-11-20, the plan's section 10 item 6) and are now in **the
    ROADMAP's list of what comes after V1**, each with the reason: **(a)** a crop that shows only
    "Dimensions changed" (the cut is a change of the picture's metadata and not of its pixels, so
    the engine has nothing to compare, and saying more would need a new label and a new card), and
    **(b)** a warm colour grade under the cut-off that shows "No differences found." (the cut-off is
    the user's own setting, and the verdict must stay the one the accuracy promise is about). The
    ROADMAP's **iOS long-press callout** is marked **fixed, not tested on a real iPhone**, and the
    **nested scroll on a phone** is marked **fixed (Part E)**.
  - (j) **What this part did not touch**: **no `expected.json` changed**, the plain-text golden file
    and the ten accepted golden JSON files are **unchanged**, the **policy**
    (`apps/web/csp.ts`, `apps/web/public/_headers`) and the **build** (`apps/web/vite.config.ts`)
    are **unchanged**, **no result screen was redesigned**, and the **163 scored pairs are at 0 / 0**
    (`npm run eval`).

- **203. The mockup side by side, every state of section 8, and the stray tiles (Stage 11 Part G2,
  2026-11-22).**
  - (a) **The mockup comparison writes the differences down and changes nothing.** The built site
    was taken at the mockup's own size (1024 px), in the light colour scheme, in the state the
    mockup shows (the home screen, and a Word result in Side by Side), and each screen was put
    beside the mockup's own crop (`docs/mockup.jpg` is 1024 × 1536: the home screen on top, the
    result screen below). The mockup's own document was built for the comparison
    (`tools/browser-checks/make-mockup-pair.py`), with a real photograph inside it. **Twenty
    differences are written down, numbered, with the decision quoted for each one that was a
    decision on purpose** (`review-shots/s11-g2.md` section 1.2). **No screen was redesigned** and
    **no difference was fixed**: the owner names the ones to fix.
  - (b) **Every state the SPEC's section 8 names has its screen written down.**
    `tools/browser-checks/states.mjs` produces each one on the built site and says the exact text
    on the screen: **thirty states, all OK** (the table is `review-shots/s11-g2.md` section 2, with
    a screenshot of each in `review-shots/s11-g2/states/`). The states that could not be produced
    on purpose are written down too: **"This browser changes picture data…"** (the browser's own
    decoder changes the picture data; Chromium, Firefox and WebKit all pass the self-test here) and
    **"This page couldn't be drawn."** (no file in the answer key brings it about).
  - (c) **One state of section 8 is missing from the site.** The row of section 8 for a heavy job
    on a phone (a warning and a Continue / Cancel) was in the shared language
    (`MESSAGES.heavyOnPhone`) and **nothing in the site shows it** (0 uses outside the message
    file). The ROADMAP's locked decision 5 has the phone warning (above about 100 pages or 25
    megapixels) among the limits. **Nothing was built for it in this part**: it is written down for
    the owner. **The owner removed it in decision 204**, because it was never shown.
  - (d) **The stray tiles are traced (the ROADMAP's Stage 11 known issue: "1 to 2 stray tiles at
    some fractional ratios between two pictures' sizes").** The cause is **the sharpness fit's
    search** (decision 124): the fit's score is the **median over the voting tiles**, and when the
    softening shows in only some of them the median sits at exactly 1, so the search stopped after
    two steps without a gain — **before the sigma that clears the tiles** (measured: sigma 0.3 and
    0.36 gave a median of 1; sigma 0.98 clears them). The picture was then compared without any
    matching, and the softening of the resampling showed up as the tiles. **The area average is not
    the fault** (measured: a step edge lands where the box filter puts it, a flat picture stays
    flat, the energy is kept).
  - (e) **The fix: the search goes over the whole range and the best score wins**
    (`packages/engine/src/compare/pictures/match.ts`). The cap, the median, the gain and the
    refinement either side of the best sigma are all as they were; **only the stopping rule
    changes**. **The measured pair (a real photograph at 960 × 720 and the same photograph at 1.5
    times its size): 13 tiles before, 0 after** (the screenshots are
    `review-shots/s11-g2/stray-tiles-site-before.png` and `...-after.png`; on the site: "14 changes
    detected" before, "1 change detected" after). **No scored pair changes**: `npm run eval` is
    **163 pairs, 0 missed changes, 0 false alarms**, and `node scripts/check-picture-identical.mjs`
    is **55 pairs, 22 positions each, 1084 comparisons, 0 differences**. The new test
    (`packages/engine/src/compare/pictures/match.test.ts`) **fails on master's code** and passes on
    this branch.
  - (f) **What is still open.** At small sizes **two tiles are still reported** (16 before the fix,
    2 after). Their cause is **not the softness**: a **sharp line lands between two frame pixels**,
    so the resampling moved it by half a pixel, and **no blur removes that**. Removing it would
    mean changing the picture comparison's core (decision 102's tolerance and decision 95's
    frame), **which is the owner's call**; **nothing was changed for it in this part**. The
    answer key's own pairs were never affected: every different-size pair of the answer key uses a
    whole-number ratio (0.5, 0.25, 4), which is why the fault was never seen there.
  - (g) **What this part did not touch**: **no `expected.json` changed**, the plain-text golden file
    and the ten accepted golden JSON files are **unchanged**, the **policy**
    (`apps/web/csp.ts`, `apps/web/public/_headers`) and the **build** (`apps/web/vite.config.ts`)
    are **unchanged**, **no screen was redesigned**, **no state was added to the site**, and the
    **163 scored pairs are at 0 / 0**.
- **204. The owner's picks from the mockup list (Stage 11 Part G3, 2026-11-22).**
  - (a) **The two badges have the mockup's own tints again** (the owner's item 7 of
    `review-shots/s11-g2.md` section 1.2). The mockup's OLD VERSION badge is `#ffc9c8` and its
    NEW VERSION badge `#a6e5c8`; the site had `#fde8e8` and `#e3f6ea`. **The badges have their own
    tints now** (`--red-badge` and `--green-badge` in `apps/web/src/styles.css`): the tints of the
    changed words, of the marks and of the filters are **not** touched. **The ink on them is the
    type's own colour as text on a tint** (`--red-text` and `--green-text`), so the measured
    contrasts are:

    | The badge | Before (light) | After (light) | Before (dark) | After (dark) |
    | --- | --- | --- | --- | --- |
    | OLD VERSION | `#dc2626` on `#fde8e8` = **4.11:1** | `#991b1b` on `#ffc9c8` = **5.71:1** | `#f87171` on `#3a1d24` = 5.50:1 | `#f87171` on `#4d222a` = **4.81:1** |
    | NEW VERSION | `#16a34a` on `#e3f6ea` = **2.92:1** | `#166534` on `#a6e5c8` = **4.98:1** | `#4ade80` on `#15322a` = 7.92:1 | `#4ade80` on `#1d4636` = **6.08:1** |

    **The two tints of the light scheme were under the 4.5:1 rule before this change** (4.11:1 and
    2.92:1); they pass it now, in the light scheme and in the dark one. The dark mode has its own
    tints (`#4d222a` and `#1d4636`), the mockup being a light design.
  - (b) **The headline is heavier and a little bigger** (the owner's item 8). The mockup's headline
    and the site's own were **measured** at 1024 px, the same way, from the screenshots
    (`tools/browser-checks/mockup.mjs`):

    | | The mockup | The site before | The site after |
    | --- | --- | --- | --- |
    | The height of the ascender | 33 px | 34 px | 38 px |
    | The x-height | 23 px | 24 px | 28 px |
    | The width of a stroke | 7 px | 7 px | **8 px** |
    | The stroke against the ascender | 0.212 | 0.206 | **0.211** |
    | The width of the line | 369 px | 457 px | 491 px |

    **The site's headline was already a little taller than the mockup's before this change**, and
    its strokes were the mockup's own 7 px; what the measurement shows is that the site uses the
    **system font** (PRV-2), whose letters are wider than the mockup's design font, so the width
    cannot be matched (369 px against 491 px). **The weight is what could be matched, and it is**:
    the ink is now 8 px, and the stroke is 0.211 of the ascender, the mockup's own 0.212. The
    heavier ink is a **stroke of 0.015em in the text's own colour** (`-webkit-text-stroke`), which
    needs no font of its own; the size is one step up (`clamp(2rem, 5vw, 2.8rem)` to
    `clamp(2rem, 5vw, 3rem)`, 44.8 px to 48 px at 1024 px). **The headline is one line at 390 px**
    (32 px, 330 px of the 350 px the page gives it) and the page has no sideways scroll.
  - (c) **The top bar of the home screen is the mockup's order** (the owner's item 1): the **moon
    button first, then About, then Privacy**. The order on screen is the order in the page, so it
    is also the order the keyboard walks (Tab reaches the moon, then About, then Privacy). **The
    result screen's top bar is unchanged** (Home, New Comparison, then the moon), as the owner
    asked.
  - (d) **The Compare Files button is drawn solid blue before the files are chosen** (the owner's
    item 3), as the mockup draws it. **It is still a real disabled button**: the `disabled`
    attribute is there, so a click and an Enter do nothing and a screen reader still hears that it
    is unavailable (IN-7). **Only the look changed**: the 55% opacity is gone
    (`.compare-button:disabled { cursor: not-allowed; }`). The words are white on the button's own
    blue, `--primary-solid`: **4.93:1 in the light scheme and 6.70:1 in the dark one**.
  - (e) **The warning for a heavy job on a phone is gone** (the owner's fifth pick). It was in the
    shared language (`MESSAGES.heavyOnPhone`) and **nothing in the site ever showed it** (0 uses
    outside the message file), so it is **removed from the shared language and from section 8**,
    with a note under the table saying when it went. The phone's slowness is already told in the
    Known limits of the About section.
  - (f) **The tests**: the badges' contrast in both colour schemes, the Compare Files button's
    contrast and its solid look, the headline's rule (`apps/web/src/styles.test.ts`); the button
    off until both files are chosen and the top bar's order (`apps/web/src/Home.test.tsx`); the
    message gone from the shared language and from the spec
    (`packages/engine/src/model/messages.test.ts`). A new browser check
    (`tools/browser-checks/home-shots.mjs`) measures the same things in the built site, in a real
    browser, and takes the four shots of the home screen: **41 checks in each of the three
    browsers**.
  - (g) **What this part did not touch**: **no `expected.json` changed**, the plain-text golden
    file and the ten accepted golden JSON files are **unchanged**, the **policy**
    (`apps/web/csp.ts`, `apps/web/public/_headers`) and the **build** (`apps/web/vite.config.ts`)
    are **unchanged**, **no result screen was changed**, and the **163 scored pairs are at 0 / 0**.
- **205. The deploy build, the check in CI and the guide for the owner (Stage 11 Part H1,
  2026-11-22).**
  - (a) **The deploy build** (`netlify.toml`, new, at the root of the repository). The host is
    **Netlify** (the owner's answer of 2026-11-20, the plan's section 10 item 1). The build
    command does, **in this order**: `npm ci --include=dev`, `node scripts/fetch-pdf-font.mjs`,
    `node scripts/fetch-ocr-model.mjs`, `npm run build`, and **`node scripts/check-release.mjs`**.
    The folder to publish is **`apps/web/dist`**; the Node version is **pinned**
    (`NODE_VERSION = "22.23.2"`, the version the repo uses: `package.json` asks for `>=22.18`
    and the development machine runs v22.23.2). The last command is the gate the owner asked
    for: **the deploy build FAILS (exit 1) when the report's font, the reading model or either
    licence is missing, so a site without them is never deployed**. A developer's local build
    may still only warn.
  - (b) **The proof that the deploy build works** (done on 2026-11-22, in a clean copy of the
    repository made with `git worktree`, which was removed afterwards): the **exact build
    command of `netlify.toml`** ran there and **ended with exit 0**, printing the four fetched
    files with their sizes. It was then run again **with the font's fetch made to fail** (a
    wrong path in the temporary copy, **not committed**): the build **ended with exit 1**, and
    the release check named the missing files (`fonts/NotoSans-Regular.ttf is missing (the font
    of the PDF report (Noto Sans Regular))` and the licence beside it) and printed the four
    paths it looked for. **The built site holds `_headers` at its root** (Vite copies
    `apps/web/public/_headers` into the build), so the host sends the policy as an HTTP header
    from it. **The header file is used AS IT IS**: the policy is not written a second time
    anywhere.
  - (c) **The check in CI** (`.github/workflows/`, new). **`check.yml`**: on **every push and
    every pull request**, `npm ci --include=dev`, **the two fetches**, and **`npm run check`**
    (the typecheck, the engine and web tests, and the answer key), with the same Node version as
    the deploy build. **`nightly.yml`**: on a **schedule (once a night, 02:00 IST)** and by hand
    (`workflow_dispatch`), the site is built, **Playwright's Chromium** is installed, the two
    files the checks need are made on demand, and the **stress suite in Node mode** and **the
    browser checks of the release checklist in Chromium** are run, one after another. **Neither
    workflow needs a secret and neither uses one.**
  - (c2) **What GitHub's machine sees, proved** (2026-11-23, in a clean copy of the repository
    made with `git worktree`, which was removed afterwards). **The exact steps of `check.yml`
    were run there, and the check FAILED without the two fetches**: three of the engine's tests
    cannot read a scanned page without the reading model, and each of them ended in "This file
    couldn't be opened safely, so DiffDoc stopped." — `packages/engine/src/compare/recompare.test.ts:80`
    ("pdf-30: the comparison again reads no scanned page again"), and two more in
    `packages/engine/src/readers/pdf/ocr-rules.test.ts` ("the real engine reads a page that was
    turned in the orientation that reads best", and "the real engine reads the scanned page:
    Tuesday on the old side, Thursday on the new side, every box inside the page"). The file it
    needed is **`answer-key/.cache/ocr/eng.traineddata.gz`**, the reading model, and the engine
    says so itself: `packages/engine/src/readers/pdf/ocr.node.ts:28` throws "The English OCR
    model is missing (...): run "node scripts/fetch-ocr-model.mjs" first." **The two fetch
    steps were therefore added to `check.yml`, before `npm run check`** (the nightly had them
    already, before the build), and **the same run then passed**: **843 tests, 843 pass, 0
    fail**, the three that had failed now passing, and the answer key ending with "Missed
    changes: 0   False alarms: 0   (163 pairs scored)".
  - (c3) **The only places a check reaches outside the machine** are the two fetched files' own
    sources, and nothing else. `scripts/fetch-ocr-model.mjs:70` fetches the model and its
    licence (`https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz` and
    `https://raw.githubusercontent.com/tesseract-ocr/tessdata/4.0.0/COPYING`), and
    `scripts/fetch-pdf-font.mjs:115` fetches the Noto Sans release
    (`https://github.com/notofonts/latin-greek-cyrillic/releases/download/NotoSans-v2.015/NotoSans-v2.015.zip`).
    Those two fetches are also made **by the check itself** when the files are not cached:
    `scripts/eval.mjs:78` and `scripts/export-golden-scan.test.mjs:23` both call
    `ensureOcrModel()`, the fetch script's own function, so they reach **the same two URLs and no
    other**. **The engine never downloads a model from a CDN**: in Node it reads the model from
    the cache folder with `langPath` pointing at it and `cacheMethod: 'none'`
    (`packages/engine/src/readers/pdf/ocr.node.ts:32`), and pdf.js's own fonts are read from
    `node_modules` as a local path (`packages/engine/src/readers/pdf/pdfjs-assets.node.ts:11`).
    The browser's own fetches (`packages/engine/src/readers/pdf/ocr.browser.ts:109`,
    `apps/web/src/export/pdfFont.ts:183`) ask for **our own site's** files, and they are not run
    by `npm run check` at all. `npm ci` reaches the npm registry, which is the install itself.
  - (d) **What the nightly run does not run, and why**, is written down plainly: **not**
    `pdf-pages.mjs` (its bound is about the memory of the machine that runs it, and the owner's
    rule is that it is judged on the release machine and run again if it fails once), **not** the
    Firefox and WebKit (not real Safari) runs (the release gate is Chromium; the other two
    browsers are the coverage the ROADMAP asks for and are run by hand), **not** the stress
    suite's browser mode (the Node mode is every case), **not** `npm run eval:slow` (not a
    browser check; one of its three pairs is over 50 megapixels) and **not** the owner's phone
    test (it is the owner's, on his own two Android phones).
  - (e) **The guide for the owner** (`docs/NETLIFY_SETUP.md`, new): the steps in plain words,
    with **what he will see on each screen**: making the free Netlify account by signing in with
    GitHub, **Add new site** and **Import an existing project**, choosing the `diffdoc`
    repository, **checking that Netlify read `netlify.toml`** (what to type if it did not), the
    deploy and **where the site's address is**, **where the deploy previews are** (one per
    branch and per pull request), and **sending the site's address back** so the live checks of
    Part H2 can be run against the real site. It also says how to see in GitHub that the check
    workflow ran (the **Actions** tab, the green tick). **No step asks him for a password, a
    token or a key, and nothing in this repository holds one.**
  - (f) **What this part did not touch**: **no `expected.json` changed**, the plain-text golden
    file and the ten accepted golden JSON files are **unchanged**, **the policy**
    (`apps/web/csp.ts`, `apps/web/public/_headers`) and **the build** (`apps/web/vite.config.ts`)
    are **unchanged**, **no result screen was changed**, **no site's code was changed at all**
    (the part adds files and documentation only), and the **163 scored pairs are at 0 / 0**.

- **206. Text & Code: the new family, the change to locked decision 6, the limits, the views of a
  big result, the exports, the wording and the answer key (Stage 12, 2026-12-07).**
  Stage 12 is the first of the four new-format stages (the owner's order of 2026-11-24). Its plan
  is `docs/STAGE12_PLAN.md`; the owner's answers are its section 1a, **12.1 to 12.44**, and every
  item below names the answer it comes from. The stage report is `review-shots/s12.md`. The parts
  are A the plan, B the red GitHub check and the measurement, C the recognition rules, D the line
  reader, E the views and the syntax colours, F Paste text, G the homepage, H the limits and the
  wording, I the answer key, J the safety, K the exports and the checks, and L this decision.

  - (a) **The Text & Code family** (the owner's decisions 1 to 6 of 2026-11-24; the plan's section
    4; Part C). **Which file types.** One table holds every ending and every whole name, each
    exactly once: `packages/engine/src/intake/codeFormats.ts`, **156 entries** (**126 endings, 28
    whole names, 2 name patterns**), in the **six groups** of the home page: Plain text and writing
    **13**, Markdown, prompts and instructions **12**, Programming **59**, Web and markup **22**,
    Data, settings and API **20**, Shell and project files **30**. The three classes of the plan's
    section 4: **(1) 11 entries**, exactly as they were; **(2) 9 entries**, recognised by their
    ending and read by the TXT reader; **(3) 136 entries**, read by the **line reader**. The
    readers: **TXT 11, Markdown 9, line 136**. **The front desk looks at the ending first and at
    the whole name second**; a name never overrides an ending, so `CMakeLists.txt` is a `.txt` file
    and `package.json` is a `.json` file; the endings are matched in lower case and **the whole
    names ignore upper and lower case** (12.8: `dockerfile`, `Dockerfile` and `DOCKERFILE` are one
    name). A file whose bytes are not text is refused as **damaged**; a file of the family is read
    only when its first 8 KB hold no NUL byte. **CSV and TSV are not in Stage 12** (they are Stage
    14, with the cell-by-cell engine), **SVG stays in Vector**, and **Images and Vector stay
    exactly as they are** (the owner's decision 3).
    **How they are read: UTF-8, and nothing else.** The line reader
    (`packages/engine/src/readers/code/read.ts`) decodes the bytes as UTF-8, turns CRLF and CR into
    `\n`, drops a byte order mark, splits on `\n` and makes **one block per line, every line kept
    (the empty ones too)**, with the line's own number as the block's place, so a change names the
    line it is on (the finding of the plan's probe 7: read as prose, a word changed on line 12 said
    "Line 11"). The Known limits line says so: **"Text and code files are read as UTF-8; in a file
    saved in another encoding, some letters may show as \uFFFD."** **Nothing in the family is ever
    run, evaluated, imported or drawn as markup**: no `eval`, no `new Function`, no `innerHTML`
    anywhere in the engine or the site, and the security policy forbids them in the browser too.
    **HTML is read line by line and is never parsed and never drawn** (PRV-7). The JSON path engine
    and the XML element engine are **not** in Stage 12 (12.4); they are in the ROADMAP's "Later"
    list.
    **The display names** (12.24, 12.26). The rule, in one sentence: **a format is shown by the
    name it is usually known by, written the way its own project writes it (Bash, Zsh, fish,
    Markdown, Text), and a format with no name of its own is shown as its ending in upper case, the
    way the site names the other formats (TXT, LOG, PDF, DOCX, MD, PNG, WEBP, SVG).** The owner
    approved **all 33 changes** of the table of every name, with the reviewer's fix that two endings
    of one format carry one name (`.text` is "TXT" like `.txt`, `.markdown` is "MD" like `.md`),
    and the entries the reviewer was not sure about and that are not among the 33 keep the name
    they had. The type a chosen file is shown with is **the file's own name from the catalogue**
    (12.24), in the **upload box**, in the **File details panel** of the result screen and in the
    **HTML export**; a **mixed pair shows each file's own name** (a `.txt` with a `.py` reads
    "TXT | Python") and a **pasted pair reads "TXT"**. The JSON export keeps the engine's own format
    ("code", "txt", "md").
    **The labels the line reader gives** (12.3, 12.11). Four new labels in `CATALOGUE`
    (`packages/engine/src/model/catalogue.ts`), each with the content type **Text** and the location
    **"Line N"**:

    | Label | Type | When it appears |
    | --- | --- | --- |
    | Line added | Added | A line exists in the new file with no match in the old one |
    | Line removed | Removed | A line was in the old file and is gone |
    | Line changed | Modified | The same line, with different words. The card shows exactly which words |
    | Line moved | Modified | The same line, in a different place. The old place and the new place are linked, and it is never an add plus a remove (locked decision 1) |

    **An empty line that is added or removed IS reported**, as "Line added" or "Line removed",
    marked **Minor**, and **Ignore spacing hides it** (12.9); line numbers stay exact. **The
    pairing of two lines is the Stage 3 rule, kept for code** (12.12): a line that shares less than
    half its words with the old line stays "Line removed" plus "Line added". **A code result gets
    the same three switches as a `.txt` result** (12.10): Ignore spacing, Ignore capitals, Ignore
    punctuation, and no Ignore formatting (the line reader never reports Formatting changed). **The
    views** of a Text & Code result are the document views, **Side by Side, Redline, Text View and
    Raw Changes**: there is **no new "Code" tab** (12.5), the changed words inside the changed line
    are marked as they are everywhere else (12.2), and the **syntax colours** go inside the views
    that already exist (12.14).

  - (b) **The change to locked decision 6 (12.1).** The old rule, word for word, as the ROADMAP's
    locked decision 6 read it:

    > **6. What can be compared with what.** The V1 rules:
    > - Documents are compared with the **same format**: PDF with PDF, Word with Word, TXT with TXT,
    >   MD with MD.
    > - **Raster images can be compared with each other** (PNG, JPG/JPEG, WEBP in any mix), because
    >   they all become plain pixels inside DiffDoc. This is reliable and adds no complexity. A
    >   format switch is simply reported as "Format changed".
    > - SVG is compared with SVG.
    > - **Word ↔ PDF is not in V1.** A PDF and a Word file describe the same content very
    >   differently, so the comparison would show many false changes. That breaks our accuracy
    >   promise. It moves to "Later".

    **The new rule, the owner's answer 12.1 of 2026-11-24, word for word:**

    > **ANY two Text & Code files may be compared (.txt with .py, .md with .js). RULE: when both
    > files use the same reader, that reader is used; when the two files would use DIFFERENT
    > readers (for example .txt = the TXT reader and .py = the line reader, or .md = the Markdown
    > reader and .txt), BOTH files are read by the line reader.**

    The rule is in **one function**, `pairReader` (`packages/engine/src/intake/codeFormats.ts`),
    which takes the two files' readers and gives the reader of the pair (`a === b ? a : 'line'`).
    What it means in practice: `.txt` and `.py`, `.md` and `.txt`, `.json` and `.txt` are all read
    by the **line reader on both sides**; `.py` and `.js` keep the line reader; `.txt` and `.rst`
    keep the **TXT reader**; `.md` and `.markdown` keep the **Markdown reader**. The rest of locked
    decision 6 is unchanged: raster images with each other in any mix, SVG with SVG, and **no Word
    against PDF**. The refusal message was reworded to name only what the engine really compares
    (12.19), and **one** answer-key pair and **one** constant of the generator changed with it
    (12.25: `answer-key/pairs/unsafe-02-wrong-extension/expected.json` and the generator's
    `MSG_CANT_PAIR`, and nothing else in the answer key).

  - (c) **The limits** (12.15, 12.18, 12.32, 12.35, 12.37). Every number is read from `LIMITS`
    (`packages/engine/src/model/limits.ts`) and MB means 1,000,000 bytes:

    | What | The limit | The answer it comes from |
    | --- | --- | --- |
    | Two plain TXT files | **2 MB each** (`LIMITS.textBytes` = 2,000,000; it replaces the 10 MB of 12.18) | 12.35 |
    | Pasted text | **2 MB** (the two texts become two plain `.txt` files, so they keep the text limit; a pasted text has its own message, 12.22) | 12.35 |
    | Every other text or code pair | **1 MB on both sides** (`LIMITS.codeBytes` = 1,000,000): a Markdown file, a code file, the other endings the TXT reader reads (`.text`, `.rst`, `.adoc`, `.asciidoc`, `.org`, `.tex`, `.bib`, `.mdx`) and the whole name `.cursorrules`. **The ending decides**, so `CMakeLists.txt` is a `.txt` file and keeps the 2 MB | 12.15, 12.18 |
    | Markdown | 1 MB and 60 seconds of reading (decision 188, unchanged) | unchanged |
    | A very long line | **`LIMITS.longLineChars` = 1,000 characters**: a line longer than that is drawn shorter | 12.32 |
    | A very big result | **`LIMITS.windowRows` = 3,000 rows**: a result of more than 3,000 lines is drawn as a window, a result of 3,000 lines or fewer is drawn whole | 12.30, 12.37 |
    | The syntax colours | drawn only when **BOTH files of the pair are 100 KB or less**, 100 KB meaning **100,000 bytes** (the site's own rule); the number is `COLOURS_MAX_BYTES` in `apps/web/src/codeSize.ts`, which is in the site and not in `LIMITS` | 12.15 |

    The heaviest case of the window is a **coloured** file (both files 100 KB or less): a coloured
    file of 3,000 lines was measured at **641 MiB**, and a coloured file of 5,000 short lines would
    be about 950 MiB, at the 1 GB line, so 3,000 keeps the worst case well under it (12.37). The
    home screen's one limits line reads, with every number from `LIMITS`:
    "Files over the limits are not compared: any file up to 50 MB, a PDF or Word file up to 300
    pages, a picture up to 50 megapixels and an SVG file up to 10 MB. Two TXT files are compared up
    to 2 MB each; every other text or code file is compared up to 1 MB."

  - (d) **The views of a big result.**
    - **The window** (12.30, 12.37). Above `LIMITS.windowRows` (3,000 rows) the document views draw
      **only the rows near the screen** (the rows in view plus a margin of 120 rows, and two spacer
      rows keep the height of the document); **every smaller result is drawn whole, exactly as
      before**, so the browser's own Ctrl+F finds a line in a small file as it does now. Some rows
      are drawn whatever the screen shows: the row of the current change (so a jump to a change
      still works) and the rows that hold the search text (so the search's places are still on the
      screen). **The exports hold every change of the result, not only the ones inside the
      window.** The Known limits line for it is the owner's, word for word (12.36): "In a very big
      result, only the part near the screen is drawn, so the browser's own search (Ctrl+F) can't
      find lines further away. Use DiffDoc's search box instead."
    - **The long-line cut** (12.32, 12.34, 12.41, 12.42, 12.44), in **one place for the rules**,
      `apps/web/src/shortLine.ts`, which the screen (Side by Side, Redline, Text View and the Raw
      Changes values), the PNG export and the PDF report all call. **The note above the view is
      word for word: "This line is very long, so only the part around the change is shown."** The
      rule as it is built: a line longer than `LIMITS.longLineChars` is drawn shorter, around its
      change, cut at a token boundary, with an ellipsis at each cut (12.32); **a long run of letters
      with no boundary inside it is cut at the character, around the real change** (12.42: the place
      where a removed part and the added part after it first differ, the common prefix of the two,
      and not the start of the token; about `LIMITS.longLineChars` characters, centred on it); and
      **a long run with no boundary on a line that has no real change to centre on** (a line that
      was added, removed or left unchanged) **is cut at the character after the first
      `LIMITS.longLineChars` characters of the run**, with an ellipsis and the same note (12.44).
      The marking does not change: the parts the engine marks removed or added stay struck or
      highlighted, and only their length is cut. A line that is cut correctly by the token cut comes
      out exactly as it did, and a line at or under `LIMITS.longLineChars` is not changed at all.
      **The JSON export and the HTML export are not changed: they hold the whole line** (12.34,
      12.41, 12.42, 12.44).
    - **The trim** (12.31). Before the word diff of two blocks, the **common start and the common
      end are taken off** (cut back to a token boundary) and only the middle is diffed; the two
      parts are put back together. **The cards are exactly the same** as before, for every text,
      Markdown, code and Word pair of the answer key and every combination of the switches (the
      proof is the hand-run script `scripts/check-trim-same.mjs`).

  - (e) **The exports.**
    - **The code face in the HTML export** (12.38). The Side by Side (and the changed places it
      draws) of a **code result** is drawn in the **system's own monospace font**, as the screen
      draws it, with **no font file** and with the export's own policy exactly as it was. **Every
      other result keeps the face it has today** (a TXT, MD, Word, PDF, image or SVG export is
      byte for byte the same as before, apart from its date line).
    - **The long word in the PDF report** (12.39). The report **breaks a word that is wider than
      the line** at the character, with nothing lost and nothing doubled, onto as many lines as it
      needs, so the whole line is in the report and can be seen. 12.41 then **narrows this for the
      PDF report only**: a very long line is shortened around its change, in the same way the screen
      and the PNG export shorten it, with the **same code** (`apps/web/src/shortLine.ts`), the
      **same limit** (`LIMITS.longLineChars`) and the **same note**; a long word still breaks at the
      character inside the part that is shown.
    - **Both sides of a moved card in the PNG export** (12.40). The PNG export draws **the old place
      and the new place** of a moved card, the way the screen's Side by Side does, each with its
      own note in the screen's own words: "Moved to Line N" and "Moved from Line N" (the engine's
      own messages `MESSAGES.svgMovedTo` and `MESSAGES.svgMovedFrom`, which carry exactly those
      words; no new wording).
    - **The note above each cut change** (12.43). The PDF report keeps **the note above each change
      whose line is cut**, exactly as round 3 built it; the note is **not** moved to the top of the
      report.

  - (f) **Every new or changed user message, word for word, as `messages.ts` has it now.** The
    grep:

    ```
    $ grep -n "lineDrawnShorter:\|fileTooLarge:\|pastedTextTooLarge:\|cannotPair:\|unsupportedFormat:\|unsupportedKind:\|coloursOff:\|aboutFormats:\|pasteInstead:\|pasteOldLabel:\|pasteNewLabel:\|pasteCompare:\|pastedOldName:\|pastedNewName:\|^const COMPARES\|Text and code files are read as UTF-8\|In a very big result\|Files over the limits are not compared\|name: 'The syntax colours'" packages/engine/src/model/messages.ts
    17:const COMPARES = 'It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files.';
    113:        `Files over the limits are not compared: any file up to ${LIMITS.anyFileBytes / MB} MB, a PDF or Word file up to ${LIMITS.documentPages} pages, a picture up to ${LIMITS.imageMegapixels} megapixels and an SVG file up to ${LIMITS.svgBytes / MB} MB. Two TXT files are compared up to ${LIMITS.textBytes / MB} MB each; every other text or code file is compared up to ${LIMITS.codeBytes / MB} MB.`,
    117:        'Text and code files are read as UTF-8; in a file saved in another encoding, some letters may show as \uFFFD.',
    122:        'In a very big result, only the part near the screen is drawn, so the browser\'s own search (Ctrl+F) can\'t find lines further away. Use DiffDoc\'s search box instead.',
    140:  lineDrawnShorter: 'This line is very long, so only the part around the change is shown.',
    142:  fileTooLarge: (bytes: number, limitBytes: number) =>
    149:  pastedTextTooLarge: (bytes: number, limitBytes: number) =>
    162:  cannotPair:
    165:  unsupportedFormat: (extension: string) => `DiffDoc doesn't support .${extension} files. ${COMPARES}` as const,
    167:  unsupportedKind: `DiffDoc doesn't support this kind of file. ${COMPARES}` as const,
    235:  coloursOff: 'Colours are off for files over 100 KB, so the view stays fast.' as const,
    501:  aboutFormats: 'It compares PDF and Word (DOCX) files, text and code files (plain text, Markdown, and many kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files.' as const,
    514:  pasteInstead: 'Paste text instead' as const,
    515:  pasteOldLabel: 'Old text' as const,
    516:  pasteNewLabel: 'New text' as const,
    517:  pasteCompare: 'Compare pasted text' as const,
    523:  pastedOldName: 'Pasted old text' as const,
    524:  pastedNewName: 'Pasted new text' as const,
    571:        name: 'The syntax colours',
    ```

    The words, one by one:
    - **The "it compares" sentence** (12.20), `COMPARES`: **"It compares PDF and Word files, text and
      code files, images (PNG, JPG, WEBP) and SVG files."** It is carried by every unsupported-format
      message: "DiffDoc doesn't support .pptx files. It compares PDF and Word files, text and code
      files, images (PNG, JPG, WEBP) and SVG files." and "DiffDoc doesn't support this kind of file.
      It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files."
    - **The pairing refusal** (12.19), `cannotPair`: **"These two files can't be compared with each
      other. Choose two PDF files, two Word files, two text or code files, two images, or two SVG
      files."**
    - **A file over its limit**, `fileTooLarge`, the same function as before with the number read
      from `LIMITS`: **"This file is 1.1 MB. DiffDoc compares files up to 1 MB."** (12.18; the 2 MB
      case reads "This file is 2.1 MB. DiffDoc compares files up to 2 MB." since 12.35).
    - **Pasted text over its limit** (12.22), `pastedTextTooLarge`, new: **"This text is 2.1 MB.
      DiffDoc compares pasted text up to 2 MB."** (2 MB since 12.35; it was 10 MB at 12.18).
    - **The quiet line of the syntax colours** (12.15), `coloursOff`, new: **"Colours are off for
      files over 100 KB, so the view stays fast."**
    - **The quiet line of a very long line** (12.32), `lineDrawnShorter`, new: **"This line is very
      long, so only the part around the change is shown."**
    - **The About section's format sentence** (12.21), `aboutFormats`, changed: **"It compares PDF
      and Word (DOCX) files, text and code files (plain text, Markdown, and many kinds of code,
      settings and project files), images (PNG, JPG, WEBP) and SVG files."**
    - **The words of "Paste text instead"** (12.6 and the owner's wording of 2026-11-28), new:
      `pasteInstead` **"Paste text instead"**, `pasteOldLabel` **"Old text"**, `pasteNewLabel`
      **"New text"**, `pasteCompare` **"Compare pasted text"**.
    - **The names of a pasted pair** (Part F), new: `pastedOldName` **"Pasted old text"** and
      `pastedNewName` **"Pasted new text"**; they are shown on the result screen, in File details
      and in every export.
    - **The tagline** (12.23), in `apps/web/src/Home.tsx:863`, changed: **"Fast. Private. Works with
      documents, text and code, images and SVG."**
    - **The one Known limits line** (12.18 and 12.35), changed: **"Files over the limits are not
      compared: any file up to 50 MB, a PDF or Word file up to 300 pages, a picture up to 50
      megapixels and an SVG file up to 10 MB. Two TXT files are compared up to 2 MB each; every
      other text or code file is compared up to 1 MB."**
    - **The Known limits line about the encoding** (Part H), changed: **"Text and code files are read
      as UTF-8; in a file saved in another encoding, some letters may show as \uFFFD."**
    - **The Known limits line for a very big result** (12.36), new: **"In a very big result, only the
      part near the screen is drawn, so the browser's own search (Ctrl+F) can't find lines further
      away. Use DiffDoc's search box instead."**
    - **The Privacy section's list of tools** (Part E2), one tool added: **"The syntax colours"**,
      "To colour the code of a code file.", with the licence
      `licences/refractor-LICENSE.txt` served beside it.

  - (g) **The answer key.**
    - **Part I added 25 pairs** (18 find-it and 7 leave-alone), the Text & Code family of the plan's
      section 11: `txt-14-prose-paragraph-split`, `txt-15-crlf-vs-lf`,
      `md-09-prompt-file-edited`, `md-10-readme-same-content`, `code-01-js-word-changed`,
      `code-02-py-indent-changed`, `code-03-line-added`, `code-04-line-removed`,
      `code-05-function-moved`, `code-06-tab-vs-spaces`, `web-01-css-rule-changed`,
      `web-02-html-tag-changed`, `web-03-xml-attribute-changed`, `web-04-html-words-only`,
      `data-01-json-value-changed`, `data-02-yaml-value-changed`, `data-03-toml-value-changed`,
      `data-04-package-json-same`, `shell-01-sh-line-changed`, `shell-02-dockerfile-line-changed`,
      `shell-03-makefile-same`, `mix-01-txt-vs-py`, `mix-02-md-vs-txt`, `mix-03-json-vs-txt` and
      `mix-04-py-vs-js`. The four mixed pairs are scored with the two names they have, and say
      which reader each side is read by.
    - **Part J added 4 safety pairs**: `unsafe-41-binary-named-py` (a binary file named `.py`,
      refused as damaged and never decoded as text), `unsafe-43-deep-json` and `unsafe-44-deep-xml`
      (a JSON and an XML file nested 10,000 levels deep, in the normal form, one level a line,
      20,003 and 20,004 lines, read like any other file because the line reader has no recursion)
      and `unsafe-45-script-file` (a harmless script: the only thing it would do if it were ever run
      is create one marker file, and `scripts/safety-marker.test.mjs` proves the marker file does
      not exist after the comparison). **The fifth pair of the plan's section 11,
      `unsafe-42-huge-single-line`, is measured only** (`review-shots/s12-j.md`): its expected
      answer is the owner's decision and nothing of it is committed.
    - **The counts now**, from the files themselves:

      ```
      $ python3 -c "
      import json
      d=json.load(open('answer-key/index.json'))
      from collections import Counter
      print('pairs:', d['pairCount'], dict(Counter(p['kind'] for p in d['pairs'])))
      print('specSection:', d['specSection'])
      print('scored:', len(json.load(open('answer-key/scored.json'))['pairs']))
      print('slow:', len(json.load(open('answer-key/scored-slow.json'))['pairs']))"
      pairs: 196 {'find-it': 116, 'leave-alone': 32, 'safety': 48}
      specSection: SPEC.md section 10 (79 of the 196 pairs); the other 117 are in no section 10 row
      scored: 192
      slow: 3
      ```

      **196 pairs** (116 find-it, 32 leave-alone, 48 safety), **192 scored** by `npm run eval` and
      **3 more** by `npm run eval:slow` (`img-22-over-50mp`, `md-06-too-complex-links`,
      `md-07-too-complex-nesting`); one pair, `pdf-31-scanned-noise-only`, is not scored yet.
      `npm run eval`: **192 pairs, 0 missed changes, 0 false alarms**. The `expected.json` files that
      changed in Stage 12 are the ones the owner approved: `unsafe-02-wrong-extension` (the pairing
      refusal of 12.19, 12.25), and `unsafe-14-txt-over-limit` and `unsafe-17-md-over-limit` (the
      number of 12.35, and nothing else in them).

  - (h) **What stays open.** **A table cell over `LIMITS.longLineChars` is not cut** (Part K, round
    5): a table cell is still drawn whole, in every view. A cell is not a line, and 12.44 speaks of
    lines; cutting cells would need its own rule. It is in the ROADMAP's "Later" list.

- **207. The three time-bound web tests are left out of the LOCAL pre-commit hook (Stage 12,
  2026-12-08).** The owner's decision, word for word: "Two time-bound web tests fail on most local
  commit runs on the owner's PC (11 of 12 attempts in Part L round 2) and always pass on GitHub:
  apps/web/src/window.test.tsx: "a result of exactly LIMITS.windowRows lines is drawn whole, and
  one line more is a window (12.37)"; apps/web/src/IgnoreRow.test.tsx: "every switch is off at the
  start of every comparison". The owner decided: the LOCAL pre-commit hook leaves out exactly these
  two tests, by their full names. Nothing else changes: The other tests in those two files still
  run in the hook. The tests themselves are not changed, and their timeouts and waits are not
  changed. npm run check, run by hand, still runs all 473 web tests. GitHub's Check
  (.github/workflows/check.yml) and the Nightly are NOT changed and still run both tests. No branch
  is merged until GitHub's Check is green." The reason is the measured one: **11 of 12 local
  attempts failed in Part L round 2**, and both tests always passed on GitHub.

  **The owner's answer of round 2 (2026-12-08), word for word:** "The local hook ALSO leaves out the
  third test, by its full name: apps/web/src/IgnoreRow.test.tsx: "the switches work when the result
  object is replaced (a PDF whose pages are drawn)". Same reason as the other two: it uses the same
  one-second waitFor, and it blocked attempt 1 of round 1 (load 1.13). Nothing else changes. The
  test itself is not changed. npm run check by hand, GitHub's Check and the Nightly still run all
  three." And: ".github/workflows/check.yml: correct ONLY the comment at line 8, so that it says
  the hook runs the same steps but leaves out the three time-bound web tests of decision 207, and
  that this Check runs everything. Not one step, command or other line of the workflow changes."
  The reason is the measured one: that third test **blocked attempt 1 of round 1 at load 1.13**,
  where the assertion at its line 150 ended "expected false to be true" while the screen still
  said "Export is off while the files are compared again."; it passed in the four web runs made
  before that attempt and on attempt 2 at load 0.45.

  The hook leaves the three out with Vitest's own `-t` (a pattern that matches every full name
  except those three), prints one line saying which three it left out and that GitHub's Check runs
  them, and still blocks the commit when the typecheck, the engine tests, the other web tests or
  the answer key fail. The hook is still never bypassed.

  Since 13.32 (2026-12-13), every wait in apps/web/src/IgnoreRow.test.tsx is 10 s.

  Since 14.68 (2026-12-25), the local hook runs no web test; GitHub's Check runs them on every push.

  Since 14.72 (2026-12-27), the local hook's engine tests leave out one test by its whole name, "two files of 100,000 elements are compared in a sane time" (`packages/engine/src/compare/svg.test.ts`); `npm run check` by hand and GitHub's Check still run it, and the test and its bound do not change.

- **208. ODT, RTF and DOC: the three formats, their readers, the front desk's rules, the wording, the
  answer key, the safety and the WebKit window fix (Stage 13, 2026-12-16).**
  Stage 13 is the second of the four new-format stages (the owner's order of 2026-11-24). Its plan is
  `docs/STAGE13_PLAN.md`; the owner's answers are its sections 1a and 1b, **13.1 to 13.41**, and every
  item below names the answer it comes from. The stage report is `review-shots/s13.md`. The parts are
  A the plan, B the front desk and the shared language, C the ODT reader, D the RTF reader, E the DOC
  reader, F the site, G the limits and the wording, H the answer key, I the safety, J the checks, I2
  the release check's search and the WebKit window fix, and K this decision. The one commit
  number below is of the public repository of 2026-12-16; every number written before that day is of
  the private archive `diffdoc-old`. The older lines of sections 1 to 12 name the three formats since
  13.39; a line that records what a stage did on its day stays as it is, and where it names only the
  formats of that day, this decision is the later one.

  - (a) **The formats and the pairing** (13.1, 13.7). DiffDoc compares **ODT with ODT, RTF with RTF
    and DOC with DOC**, and none of the three with any other format: an ODT with a DOCX and a DOC with
    a DOCX are refused with the pairing message. The rule is the one function `canPair`
    (`packages/engine/src/intake/intake.ts`), and locked decision 6 grows by these three pairs and by
    nothing else. **There is no new label**: the three formats give the labels, the content types and
    the locations a Word file gives, and `packages/engine/src/model/catalogue.ts` did not change in the
    stage.

  - (b) **The readers** (13.2, 13.6, 13.15). All three are our own code, and each gives the Word
    reader's document model, with the headers and the footers kept apart from the body.
    - **ODT** (`packages/engine/src/readers/odt/`): on the package reader and the XML parser the Word
      reader already uses. It reads `META-INF/manifest.xml` first (for the password), then `mimetype`,
      `styles.xml`, `content.xml`, `meta.xml` and the pictures the frames point at. A script part, a
      macro module and an embedded object's own document are never unpacked.
    - **RTF** (`packages/engine/src/readers/rtf/`): our own byte lexer and one walk over the groups.
      The text is decoded through the code page the file declares (code pages 437 and 850 by our own
      tables). `\object`, `\objdata`, a field's code, a `\password` group and every unknown `{\*\...}`
      group are skipped, and a picture's bytes are never text.
    - **DOC** (`packages/engine/src/readers/doc/`): our own reader on **`cfb` 1.2.2**, the only new
      dependency of the stage, pinned exactly in `packages/engine/package.json`. **Our own check runs
      on the raw bytes before `cfb` is given them** (`inspectContainer`,
      `packages/engine/src/intake/cfb.ts`): the header, the number of directory entries and every
      sector chain; a test proves that `cfb` is never called on a container that fails it. Only four
      streams are ever read: `WordDocument`, the table stream the file names, `Data` and
      `\x05SummaryInformation`.

  - (c) **The limits** (13.4, 13.5). Every number is read from `LIMITS`.

    | What | The limit | The answer it comes from |
    | --- | --- | --- |
    | Any ODT, RTF or DOC file | 50 MB (`LIMITS.anyFileBytes`), as for Word | the ROADMAP's Stage 13 line |
    | Pages | 300 (`LIMITS.documentPages`): the larger of the count the file stores and the pages counted from the document's own boundaries | 13.4 |
    | How deep an RTF's groups may nest | `LIMITS.rtfMaxDepth` = 256 | 13.5 |
    | The streams and storages of one DOC container | `LIMITS.cfbEntries` = 2,000 | 13.5 |
    | An ODT package | the zip and XML limits a Word file already has; no new limit | 13.5 |

  - (d) **The front desk's rules** (13.24 to 13.26, 13.30, 13.31, 13.33;
    `packages/engine/src/intake/intake.ts`).

    | The file | The answer | From |
    | --- | --- | --- |
    | An ODT, an RTF or a DOC under its own ending | read | 13.24 (the ending decides) |
    | The same bytes under an ending outside the three | the answer that name gave before the stage; never read as ODT, RTF or DOC | 13.24 |
    | A zip that is both a Word file and an ODT package | `MESSAGES.unsafe`, under every name and ending | 13.25 |
    | A name ending in `.odt`, `.rtf` or `.doc` on bytes that are something else (a Word file, a PDF or a picture too) | `MESSAGES.damaged` | 13.26 |
    | An RTF named `.rtf` that nests deeper than the limit | `MESSAGES.unsafe` | 13.30 |
    | A Text & Code name on bytes that start with the zip signature and hold no NUL byte in the first 8,192 bytes | `MESSAGES.damaged` | 13.31 |
    | A container named `.doc` whose sector chain cycles, or with more entries than the limit | `MESSAGES.unsafe` | 13.33 |
    | A container named `.doc` with no `WordDocument` stream | `MESSAGES.damaged` | 13.33 |

    Two tests hold the rules: `misnamedFiles.test.ts` (29 files, 841 ordered pairs) and
    `unsupportedPaths.test.ts`, whose search of 169 names against 28 kinds of bytes through both ways
    in, **9,464 answers**, finds **0** compared names that are answered "DiffDoc doesn't support".

  - (e) **The approved wording** (13.18 to 13.23, 13.27 to 13.29), word for word, with its entry in
    `packages/engine/src/model/messages.ts`:
    - 13.18, the constant `COMPARES`, carried by `MESSAGES.unsupportedFormat` and
      `MESSAGES.unsupportedKind`: **"It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and
      code files, images (PNG, JPG, WEBP) and SVG files."**
    - 13.19, `MESSAGES.cannotPair`: **"These two files can't be compared with each other. Choose two
      files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images,
      or two SVG files."**
    - 13.20, `MESSAGES.passwordProtectedOdt` and `MESSAGES.passwordProtectedDoc`: **"This ODT file is
      password-protected, so DiffDoc can't open it. Remove the password and try again."** and the same
      sentence with "DOC". RTF has no password feature of its own and has no message. The page
      messages are `MESSAGES.tooManyPagesOdt`, `MESSAGES.tooManyPagesRtf` and
      `MESSAGES.tooManyPagesDoc`: **"This ODT file has 301 pages. DiffDoc compares up to 300 pages."**,
      and the same sentence with "RTF" and "DOC".
    - 13.21, `MESSAGES.aboutFormats`: **"It compares PDF and Word (DOCX and DOC) files, ODT and RTF
      files, text and code files (plain text, Markdown, and many kinds of code, settings and project
      files), images (PNG, JPG, WEBP) and SVG files."**
    - 13.22, `MESSAGES.wordNotesNotCompared`: **"Notes, comments and text boxes inside document files
      aren't compared."**
    - 13.23, in the Word group of `MESSAGES.knownLimitGroups`: **"In a DOC file, list numbers, merged
      table cells, text boxes, floating objects, embedded objects and macros are not compared."**; and
      in `MESSAGES.loadedTools`, the Privacy section's list: **"cfb"**, **"which opens DOC files"**,
      **"Apache-2.0"**, with the licence served from our own site
      (`apps/web/public/licences/cfb-LICENSE.txt`).
    - 13.27, the one limits line, in the "Files and sizes" group of `MESSAGES.knownLimitGroups`:
      **"Files over the limits are not compared: any file up to 50 MB, a PDF, Word (DOCX or DOC), ODT or
      RTF file up to 300 pages, a picture up to 50 megapixels and an SVG file up to 10 MB. Two TXT files
      are compared up to 2 MB each; every other text or code file is compared up to 1 MB."**
    - 13.28, the Documents card of the home screen (`FORMAT_CARDS` in `apps/web/src/Home.tsx`, not a
      `MESSAGES` entry): **"PDF DOCX ODT RTF DOC"**, without "and more".
    - 13.29, in the Word group of `MESSAGES.knownLimitGroups`: **"In an ODT file, embedded objects and
      macros are not compared."** and **"In an RTF file, list numbers and embedded objects are not
      compared."**

    The Known limits are now **26 lines** in the same four groups (15, 3, 4 and 4).

  - (f) **The site** (13.8, 13.10). A result of the three formats is drawn as a Word result: Side by
    Side, Redline, Text View and Raw Changes, the Ignore row with its four switches (Ignore formatting
    included), the page count in File details, and the four exports. The PDF report's note that a
    picture card holds no picture covers the three formats too.

  - (g) **The answer key** (13.9, 13.17). Part H added **87 pairs** (37 find-it, 13 leave-alone, 37
    safety): **18 ODT, 14 RTF, 14 DOC, 16 hostile** (`unsafe-46` to `unsafe-61`) and **25 misnamed**.
    `tools/answer-key/generate.py` writes the DOC containers byte by byte itself, so the files the
    reader is checked on do not come from `cfb`. `npm run eval` also checks the 25 misnamed pairs
    against `misnamedFiles.test.ts`, line for line. Counted from the files on 2026-12-16: **283 pairs**
    (153 find-it, 45 leave-alone, 85 safety), **279 scored** by `npm run eval` at **0 missed changes
    and 0 false alarms**, **3 more** by `npm run eval:slow` at 0 and 0, and one pair,
    `pdf-31-scanned-noise-only`, not scored yet. One `expected.json` that existed before the stage
    changed, and only its message: `unsafe-02-wrong-extension` (the sentence of 13.19).

  - (h) **The safety proofs.** Nothing in the three formats is ever run.
    `scripts/safety-marker.test.mjs` compares the three pairs that carry a payload (a script part in
    an ODT, an object in an RTF, a macro storage in a DOC) and proves that the payload's marker file is
    never created and that no child process starts. The sixteen hostile pairs are read or refused with
    the answer key's answer, the slowest in 403.5 ms; the browser safety check passed its 61 pairs and
    the stress suite its 188 cases (`review-shots/s13-i/s13-i.md`).
    **The release check's allow-list** (13.3, 13.34): `scripts/check-release.mjs` searches the built
    site for `new Function`, `Function(`, `eval(` and `innerHTML`. Today's **26 matches**, all in
    libraries, are written in the check: **seven files** by their stable names, each with its exact
    count. A match in any other file, or a count that grows, fails the check, and the deploy build and
    the Nightly both run it. The security policy did not change.

  - (i) **The WebKit window fix** (13.35). On a result drawn as a window, a jump to a change far down
    left the change off the screen in WebKit. There were two causes, both in the site's own code: the
    two spacers got their new height only after the layout had been read, so the page was laid out too
    short for a moment and WebKit moved the scroll (`apps/web/src/window.tsx`); and Redline never found
    its rows, so it kept a guessed height of 26 px a row (`apps/web/src/Result.tsx`). Both are fixed,
    and the change is on the screen in the three browsers, in Side by Side, Redline and Text View, on a
    desktop and a phone. `tools/browser-checks/walk.mjs` has a line for it that fails on the old code
    in WebKit. The measurements are in `review-shots/s13-i2.md`.
    - **13.36: the owner accepts Redline's measured row height.** In Chromium and Firefox the page of
      such a result is taller than before in Redline (82,214 to 93,734 px of scroll on a desktop,
      87,720 to 156,840 px on a phone), and the change lands at the same place on the screen. There is
      no path for one browser only.
    - **13.37: two time-bound web tests are left as they are**: the slider test of `Result.test.tsx`
      ("sits above the change list, and moving it changes the summary counts and the list", a 1 s wait)
      and the picture views test ("at the fit the selected change has its number on both sides, and the
      labels stay clear at every zoom", 60 s). Each timed out once on the owner's PC in Part I2. They
      are acted on only if they block a commit or fail on GitHub's Check.

  - (j) **The tests**, from `npm run check` on 2026-12-16: **1,016 engine and script tests, 1,016 pass,
    0 fail**; **34 web test files, 473 web tests, 473 pass**. GitHub's Check passed on the same code
    (`d7ed6f8`).

  - (k) **What stays open.**
    - **The four answer-key pairs made with LibreOffice** (13.16) are not made: `soffice` is not
      installed on the owner's PC. So no check has read an ODT, RTF or DOC file that a real office program
      wrote.
    - **A table cell over `LIMITS.longLineChars` is not cut** (Stage 12), and the tables of the three
      formats are the same.
    - **Stage 11's Part H2 (the live checks), Part I (the launch), the owner's phone test and the
      owner's NVDA test** all come after Stage 15.

  - (l) **`npm audit` is clean** (13.15, 13.38). `npm audit fix`, never `--force`, updated two packages
    in `package-lock.json` on 2026-12-16 and nothing else: **`dompurify` 3.4.18 to 3.5.1** and **`semver`
    7.8.5 to 7.8.6**. `npm audit` then says "found 0 vulnerabilities". `dompurify` is an optional extra of
    jsPDF and `semver` comes with `sharp`, a development tool; no `package.json` changed. The build check
    proves that neither `dompurify` nor `sharp` is in the built site, and the built site is the same, byte
    for byte, before and after (49 files).

  - (m) **Round 3 of Part K** (13.40, 13.41).
    - **13.40: two web tests wait 10 s instead of the default 1 s.** The condition of 13.37 happened: the
      slider test of `Result.test.tsx` and "text-07: the view follows a switch, and the current line is
      still marked" of `TextView.test.tsx` each blocked a commit, so each of their `waitFor` calls has
      `{ timeout: 10_000 }` and nothing else in them changed; the picture views test (60 s) is as it was.
    - **13.41: three stale doc lines are brought up to date.** `tools/browser-checks/README.md` no longer
      describes the removed `pdf-maker.mjs`, locked decision 5 in the ROADMAP and in CLAUDE.md no longer
      promises the phone warning that decision 204 removed, and the comparers row of
      `packages/engine/README.md` names the comparers that are built.
